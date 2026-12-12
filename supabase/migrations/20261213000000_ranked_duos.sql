-- Limpa's Breakfast: duo ratings and a tighter limit on unconfirmed games (13 Dec 2026).
-- Run once in the Supabase SQL editor after 20261212000000_accounts_ratings_friends.sql. Safe to run again.
--
-- A duo is two accounts who play on the same team. When both teammates have accounts in a rated online game, the
-- pair gets its own rating, worked out the same way as a player's (Elo, start 1200, K 40 for the first 20 games, then
-- 20). The other side counts as their duo rating when they are a duo too, else the average of their seats.
-- Same security model as before: row level security on, no policies, no grants; only the functions below touch these.

-- ---------------------------------------------------------------- tables
create table if not exists public.duos (
  a          uuid not null references public.profiles (id) on delete cascade,   -- the smaller id of the pair
  b          uuid not null references public.profiles (id) on delete cascade,
  rating     int  not null default 1200,
  peak       int  not null default 1200,
  games      int  not null default 0,
  wins       int  not null default 0,
  updated_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
create index if not exists duos_rating on public.duos (rating desc);
create index if not exists duos_b on public.duos (b);

-- each duo is rated once per game, whichever teammate's report is applied first
create table if not exists public.duo_games (
  game_id    text not null,
  a          uuid not null,
  b          uuid not null,
  before     int  not null,
  after      int  not null,
  created_at timestamptz not null default now(),
  primary key (game_id, a, b),
  foreign key (a, b) references public.duos (a, b) on delete cascade
);

do $$ declare t text; begin
  foreach t in array array['duos', 'duo_games'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- rating a game
-- The other team's strength for a duo: their duo rating when both are accounts that already have one, else the
-- average of their two seats.
create or replace function public._side_rating(seats jsonb, team int) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select coalesce(
    (select d.rating::numeric from duos d
      where seats->team->>'uid' is not null and seats->(team + 2)->>'uid' is not null
        and d.a = least((seats->team->>'uid')::uuid, (seats->(team + 2)->>'uid')::uuid)
        and d.b = greatest((seats->team->>'uid')::uuid, (seats->(team + 2)->>'uid')::uuid)),
    (public._seat_rating(seats->team) + public._seat_rating(seats->(team + 2))) / 2.0)
$$;

-- Rates the duo of report r, once per game. Only online games where both teammates are accounts.
create or replace function public._apply_duo(r game_reports) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare x uuid; y uuid; da uuid; db uuid; mine numeric; theirs numeric; s numeric; e numeric; k int; d int; old int;
begin
  if r.kind <> 'online' then return; end if;
  x := (r.seats->r.team->>'uid')::uuid; y := (r.seats->(r.team + 2)->>'uid')::uuid;
  if x is null or y is null or x = y then return; end if;
  da := least(x, y); db := greatest(x, y);
  if not exists (select 1 from profiles where id = da) or not exists (select 1 from profiles where id = db) then return; end if;
  insert into duos (a, b) values (da, db) on conflict do nothing;
  -- lock the pair first, so two teammates' reports landing together rate it once
  select rating, case when games < 20 then 40 else 20 end into old, k from duos where a = da and b = db for update;
  if exists (select 1 from duo_games where game_id = r.game_id and a = da and b = db) then return; end if;
  mine := old; theirs := public._side_rating(r.seats, 1 - r.team);
  s := case when r.winner is null then 0.5 when r.winner = r.team then 1 else 0 end;
  e := 1 / (1 + power(10, (theirs - mine) / 400.0));
  d := round(k * (s - e));
  update duos set rating = rating + d, peak = greatest(peak, rating + d), games = games + 1, wins = wins + (s = 1)::int, updated_at = now()
   where a = da and b = db;
  insert into duo_games (game_id, a, b, before, after) values (r.game_id, da, db, old, old + d);
end $$;

-- as before, plus the duo once a teammate's report is applied
create or replace function public._apply_reports(p_game text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r game_reports; i int; mine numeric; theirs numeric; s numeric; e numeric; k int; d int; old int; opp uuid[];
begin
  for r in select * from game_reports where game_id = p_game and not applied order by created_at for update loop
    opp := array(select (r.seats->j->>'uid')::uuid from generate_series(0, 3) j
                  where j % 2 <> r.team and r.seats->j->>'uid' is not null);
    if cardinality(opp) > 0 and not exists (
         select 1 from game_reports o where o.game_id = r.game_id and o.user_id = any (opp) and o.team <> r.team
            and o.winner is not distinct from r.winner) then
      continue;                                    -- wait for the other team to confirm
    end if;
    mine := 0; theirs := 0;
    for i in 0..3 loop
      if i % 2 = r.team then mine := mine + public._seat_rating(r.seats->i); else theirs := theirs + public._seat_rating(r.seats->i); end if;
    end loop;
    mine := mine / 2; theirs := theirs / 2;
    s := case when r.winner is null then 0.5 when r.winner = r.team then 1 else 0 end;
    e := 1 / (1 + power(10, (theirs - mine) / 400.0));
    select rating, case when games < 20 then 40 else 20 end into old, k from profiles where id = r.user_id;
    d := round(k * (s - e));
    update profiles set rating = rating + d, peak = greatest(peak, rating + d), games = games + 1, wins = wins + (s = 1)::int where id = r.user_id;
    insert into rating_history (user_id, game_id, before, after) values (r.user_id, r.game_id, old, old + d);
    update game_reports set applied = true, delta = d where game_id = r.game_id and user_id = r.user_id;
    perform public._apply_duo(r);
  end loop;
end $$;

-- As before, with two changes: the 40 a day limit now covers every game nobody on the other team can confirm (online
-- games against computers or guests too, not only games against the computer), and the answer carries the duo's
-- rating when the game rated one.
create or replace function public.report_game(p_game text, p_kind text, p_seats jsonb, p_winner int, p_turns int, p_secs int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me(); me int := null; n int := 0; i int; r game_reports; mate uuid; dg duo_games; unconfirmed boolean;
begin
  if p_kind not in ('computer', 'online') then raise exception 'bad kind' using errcode = '22023'; end if;
  if jsonb_typeof(p_seats) <> 'array' or jsonb_array_length(p_seats) <> 4 then raise exception 'bad seats' using errcode = '22023'; end if;
  if p_winner is not null and p_winner not in (0, 1) then raise exception 'bad winner' using errcode = '22023'; end if;
  for i in 0..3 loop
    if p_seats->i->>'uid' = u::text then me := i; n := n + 1; end if;
    if p_seats->i->>'uid' is not null and p_seats->i->>'uid' !~ '^[0-9a-f-]{36}$' then raise exception 'bad seats' using errcode = '22023'; end if;
  end loop;
  if n <> 1 then raise exception 'you are not in this game' using errcode = '22023'; end if;
  if p_kind = 'computer' and exists (select 1 from generate_series(0, 3) j where j <> me and p_seats->j->>'uid' is not null) then
    raise exception 'bad seats' using errcode = '22023';
  end if;
  -- a real game: at least 8 turns and 2 minutes, and a fair number a day of games nobody else can confirm
  if p_turns < 8 or p_secs < 120 then return jsonb_build_object('status', 'too_short'); end if;
  unconfirmed := not exists (select 1 from generate_series(0, 3) j where j % 2 <> me % 2 and p_seats->j->>'uid' is not null);
  if unconfirmed and (select count(*) from game_reports g where g.user_id = u and g.created_at > now() - interval '1 day'
        and not exists (select 1 from generate_series(0, 3) j where j % 2 <> g.team and g.seats->j->>'uid' is not null)) >= 40 then
    return jsonb_build_object('status', 'daily_limit');
  end if;
  insert into game_reports (game_id, user_id, kind, team, seats, winner, turns, secs)
    values (p_game, u, p_kind, me % 2, p_seats, p_winner, p_turns, p_secs) on conflict do nothing;
  if not found then return jsonb_build_object('status', 'duplicate'); end if;
  perform public._apply_reports(p_game);
  select * into r from game_reports where game_id = p_game and user_id = u;
  mate := nullif(p_seats->((me + 2) % 4)->>'uid', '')::uuid;
  if mate is not null then
    select * into dg from duo_games where game_id = p_game and a = least(u, mate) and b = greatest(u, mate);
  end if;
  return jsonb_build_object('status', case when r.applied then 'rated' else 'waiting' end, 'delta', r.delta,
                            'rating', (select rating from profiles where id = u))
      || case when dg.game_id is null then '{}'::jsonb else jsonb_build_object('duo', jsonb_build_object(
           'partner', (select username from profiles where id = mate), 'delta', dg.after - dg.before, 'rating', dg.after)) end;
end $$;

-- ---------------------------------------------------------------- reading duo ratings
-- the best duos; 'friends' = duos with you or one of your friends in them
create or replace function public.duo_leaderboard(p_scope text default 'all', p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._me();
begin
  return coalesce((select jsonb_agg(x order by (x->>'rating')::int desc, x->>'names') from (
    select jsonb_build_object(
             'names', pa.username || ' & ' || pb.username,
             'a', jsonb_build_object('username', pa.username, 'avatar', pa.avatar),
             'b', jsonb_build_object('username', pb.username, 'avatar', pb.avatar),
             'rating', d.rating, 'games', d.games, 'wins', d.wins, 'me', u in (d.a, d.b),
             'rank', (select count(*) + 1 from duos q where q.rating > d.rating and q.games > 0)) as x
      from duos d join profiles pa on pa.id = d.a join profiles pb on pb.id = d.b
     where d.games > 0 and not public._blocked(u, d.a) and not public._blocked(u, d.b)
       and (p_scope <> 'friends' or u in (d.a, d.b) or public._friends(u, d.a) or public._friends(u, d.b))
     order by d.rating desc, pa.username, pb.username
     limit least(greatest(p_limit, 1), 200)) t), '[]'::jsonb);
end $$;

-- your duos, best first
create or replace function public.my_duos() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._me();
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
             'partner', p.username, 'avatar', p.avatar, 'rating', d.rating, 'peak', d.peak, 'games', d.games, 'wins', d.wins,
             'rank', (select count(*) + 1 from duos q where q.rating > d.rating and q.games > 0))
           order by d.rating desc, p.username)
      from duos d join profiles p on p.id = case when d.a = u then d.b else d.a end
     where (d.a = u or d.b = u) and d.games > 0), '[]'::jsonb);
end $$;

-- your data export now includes your duos
create or replace function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('email', email, 'created_at', created_at) from auth.users where id = u),
    'profile', (select to_jsonb(p) - 'id' from profiles p where id = u),
    'privacy', (select to_jsonb(s) - 'id' from profiles_private s where id = u),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('username', p.username, 'status', l.status, 'since', l.created_at))
        from friend_links l join profiles p on p.id = case when l.a = u then l.b else l.a end where l.a = u or l.b = u), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(p.username) from blocks b join profiles p on p.id = b.blocked where b.blocker = u), '[]'::jsonb),
    'reports_you_made', coalesce((select jsonb_agg(jsonb_build_object('username', username, 'reason', reason, 'at', created_at)) from user_reports where reporter = u), '[]'::jsonb),
    'games', coalesce((select jsonb_agg(to_jsonb(g) - 'user_id' order by created_at) from game_reports g where user_id = u), '[]'::jsonb),
    'rating_history', coalesce((select jsonb_agg(to_jsonb(h) - 'user_id' - 'id' order by created_at) from rating_history h where user_id = u), '[]'::jsonb),
    'duos', coalesce((select jsonb_agg(jsonb_build_object('partner', p.username, 'rating', d.rating, 'peak', d.peak, 'games', d.games, 'wins', d.wins,
                                                         'history', coalesce((select jsonb_agg(jsonb_build_object('game_id', g.game_id, 'before', g.before, 'after', g.after, 'at', g.created_at) order by g.created_at)
                                                                              from duo_games g where g.a = d.a and g.b = d.b), '[]'::jsonb)))
        from duos d join profiles p on p.id = case when d.a = u then d.b else d.a end where d.a = u or d.b = u), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- who may call what
do $$ declare f text; begin
  foreach f in array array['_side_rating(jsonb,int)', '_apply_duo(public.game_reports)', '_apply_reports(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['report_game(text,text,jsonb,int,int,int)', 'duo_leaderboard(text,int)', 'my_duos()', 'export_my_data()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
