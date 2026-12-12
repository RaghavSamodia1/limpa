-- Limpa's Breakfast: accounts, ratings, friends, invites (launch, 15 Dec 2026).
-- Run once in the Supabase SQL editor (or `supabase db push`).
--
-- Security model: phones never touch tables directly. Every table has row level security on with no policies (deny all)
-- and no grants to anon/authenticated; everything goes through the SECURITY DEFINER functions below, which check
-- auth.uid() themselves. Ratings are worked out here, on the server, from game reports; a phone cannot set a rating.

-- ---------------------------------------------------------------- tables
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text not null,
  avatar      text not null default '🥞',
  friend_code text not null unique,
  rating      int  not null default 1200,
  peak        int  not null default 1200,
  games       int  not null default 0,
  wins        int  not null default 0,
  created_at  timestamptz not null default now()
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

-- what only the owner (and these functions) ever see
create table if not exists public.profiles_private (
  id               uuid primary key references public.profiles (id) on delete cascade,
  age_confirmed_at timestamptz not null,            -- "I am 18 or older" (accounts are 18+, see vault/Launch.md)
  terms_version    text not null,                   -- privacy policy + terms version accepted
  consent_at       timestamptz not null,
  show_online      boolean not null default true,   -- friends can see when you are online
  last_seen        timestamptz,
  status           text not null default 'online',  -- online | playing
  room             text                             -- open room code, shown to friends so they can join
);

create table if not exists public.friend_links (
  a            uuid not null references public.profiles (id) on delete cascade,
  b            uuid not null references public.profiles (id) on delete cascade,
  requested_by uuid not null references public.profiles (id) on delete cascade,
  status       text not null check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);

create table if not exists public.blocks (
  blocker    uuid not null references public.profiles (id) on delete cascade,
  blocked    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);

create table if not exists public.user_reports (
  id         bigint generated always as identity primary key,
  reporter   uuid not null references public.profiles (id) on delete cascade,
  reported   uuid not null references public.profiles (id) on delete cascade,
  reason     text not null,
  username   text not null,                         -- the name as it was when reported
  created_at timestamptz not null default now()
);

create table if not exists public.invites (
  id         bigint generated always as identity primary key,
  sender     uuid not null references public.profiles (id) on delete cascade,
  recipient  uuid not null references public.profiles (id) on delete cascade,
  room       text not null check (room ~ '^[0-9]{6}$'),
  created_at timestamptz not null default now()
);

-- one row per account per game: what that player's phone says happened
create table if not exists public.game_reports (
  game_id    text not null check (length(game_id) between 4 and 64),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('computer', 'online')),
  team       int  not null check (team in (0, 1)),
  seats      jsonb not null,                        -- [{uid, bot, level}] x4, seat i plays for team i % 2
  winner     int  check (winner in (0, 1)),         -- null = a draw
  turns      int  not null,
  secs       int  not null,
  applied    boolean not null default false,
  delta      int,
  created_at timestamptz not null default now(),
  primary key (game_id, user_id)
);

create table if not exists public.rating_history (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  game_id    text not null,
  before     int  not null,
  after      int  not null,
  created_at timestamptz not null default now()
);
create index if not exists rating_history_user on public.rating_history (user_id, created_at desc);

-- deny all direct access: only the functions below read and write
do $$ declare t text; begin
  foreach t in array array['profiles','profiles_private','friend_links','blocks','user_reports','invites','game_reports','rating_history'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- helpers (not callable by phones)
create or replace function public._me() returns uuid language plpgsql stable set search_path = public, pg_temp as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not exists (select 1 from profiles where id = u) then raise exception 'no profile yet' using errcode = 'P0002'; end if;
  return u;
end $$;

-- usernames: 3-16 letters, digits or _, starting with a letter; a short list of words that are never allowed
create or replace function public._name_ok(n text) returns boolean language sql immutable as $$
  select n ~ '^[A-Za-z][A-Za-z0-9_]{2,15}$'
     and lower(n) !~ '(fuck|shit|bitch|cunt|dick|pussy|nigg|fag|slut|whore|rape|nazi|hitler|chutiya|bhenchod|behenchod|madarchod|gaand|lund|randi|bsdk|mc_|bc_|admin|limpa_?team|moderator|support)'
$$;

create or replace function public._find(handle text) returns uuid language sql stable set search_path = public, pg_temp as $$
  select id from profiles where lower(username) = lower(trim(handle)) or friend_code = upper(trim(handle))
   order by (lower(username) = lower(trim(handle))) desc limit 1
$$;

create or replace function public._blocked(x uuid, y uuid) returns boolean language sql stable set search_path = public, pg_temp as $$
  select exists (select 1 from blocks where (blocker = x and blocked = y) or (blocker = y and blocked = x))
$$;

create or replace function public._friends(x uuid, y uuid) returns boolean language sql stable set search_path = public, pg_temp as $$
  select exists (select 1 from friend_links where a = least(x, y) and b = greatest(x, y) and status = 'accepted')
$$;

-- computer players' fixed ratings, so games against them move yours like games against a person of that strength
create or replace function public._bot_rating(level text) returns int language sql immutable as $$
  select case level when 'easy' then 900 when 'smart' then 1200 else 1500 end
$$;

-- ---------------------------------------------------------------- profile
create or replace function public.claim_profile(p_username text, p_avatar text, p_age_ok boolean, p_terms text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid(); code text; tries int := 0;
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if exists (select 1 from profiles where id = u) then return public.my_profile(); end if;
  if not coalesce(p_age_ok, false) then raise exception 'accounts are for people aged 18 or older' using errcode = '22023'; end if;
  if not public._name_ok(p_username) then raise exception 'name not allowed' using errcode = '22023'; end if;
  if exists (select 1 from profiles where lower(username) = lower(p_username)) then raise exception 'name taken' using errcode = '23505'; end if;
  loop
    code := (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') from generate_series(1, 6));
    exit when not exists (select 1 from profiles where friend_code = code);
    tries := tries + 1; if tries > 20 then raise exception 'try again'; end if;
  end loop;
  insert into profiles (id, username, avatar, friend_code) values (u, p_username, left(coalesce(p_avatar, '🥞'), 8), code);
  insert into profiles_private (id, age_confirmed_at, terms_version, consent_at, last_seen) values (u, now(), left(p_terms, 32), now(), now());
  return public.my_profile();
end $$;

create or replace function public.my_profile() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid(); r jsonb;
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select jsonb_build_object('username', p.username, 'avatar', p.avatar, 'friend_code', p.friend_code, 'rating', p.rating, 'peak', p.peak,
           'games', p.games, 'wins', p.wins, 'created_at', p.created_at, 'show_online', s.show_online, 'terms_version', s.terms_version,
           'rank', (select count(*) + 1 from profiles q where q.rating > p.rating and q.games > 0))
    into r from profiles p join profiles_private s on s.id = p.id where p.id = u;
  return r;   -- null: signed in but no profile yet (show the "pick a name" step)
end $$;

create or replace function public.update_profile(p_username text default null, p_avatar text default null, p_show_online boolean default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me();
begin
  if p_username is not null and p_username <> (select username from profiles where id = u) then
    if not public._name_ok(p_username) then raise exception 'name not allowed' using errcode = '22023'; end if;
    if exists (select 1 from profiles where lower(username) = lower(p_username) and id <> u) then raise exception 'name taken' using errcode = '23505'; end if;
    update profiles set username = p_username where id = u;
  end if;
  if p_avatar is not null then update profiles set avatar = left(p_avatar, 8) where id = u; end if;
  if p_show_online is not null then update profiles_private set show_online = p_show_online where id = u; end if;
  return public.my_profile();
end $$;

-- ---------------------------------------------------------------- friends
create or replace function public.request_friend(p_handle text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me(); t uuid := public._find(p_handle); l friend_links;
begin
  if t is null then return 'not_found'; end if;
  if t = u then return 'self'; end if;
  if public._blocked(u, t) then return 'not_found'; end if;     -- a block looks like an unknown name, both ways
  select * into l from friend_links where a = least(u, t) and b = greatest(u, t);
  if found then
    if l.status = 'accepted' then return 'already'; end if;
    if l.requested_by = t then update friend_links set status = 'accepted' where a = l.a and b = l.b; return 'accepted'; end if;
    return 'pending';
  end if;
  if (select count(*) from friend_links where requested_by = u and status = 'pending' and created_at > now() - interval '1 day') >= 30 then
    return 'slow_down';
  end if;
  insert into friend_links (a, b, requested_by, status) values (least(u, t), greatest(u, t), u, 'pending');
  return 'requested';
end $$;

create or replace function public.respond_friend(p_username text, p_accept boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me(); t uuid := public._find(p_username);
begin
  if t is null then return 'not_found'; end if;
  if p_accept then
    update friend_links set status = 'accepted' where a = least(u, t) and b = greatest(u, t) and requested_by = t and status = 'pending';
    return case when found then 'accepted' else 'not_found' end;
  end if;
  delete from friend_links where a = least(u, t) and b = greatest(u, t) and status = 'pending';
  return 'declined';
end $$;

create or replace function public.remove_friend(p_username text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me(); t uuid := public._find(p_username);
begin
  delete from friend_links where a = least(u, t) and b = greatest(u, t);
  return 'removed';
end $$;

create or replace function public.block_user(p_username text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me(); t uuid := public._find(p_username);
begin
  if t is null or t = u then return 'not_found'; end if;
  insert into blocks (blocker, blocked) values (u, t) on conflict do nothing;
  delete from friend_links where a = least(u, t) and b = greatest(u, t);
  delete from invites where (sender = u and recipient = t) or (sender = t and recipient = u);
  return 'blocked';
end $$;

create or replace function public.unblock_user(p_username text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me(); t uuid := public._find(p_username);
begin
  delete from blocks where blocker = u and blocked = t;
  return 'unblocked';
end $$;

create or replace function public.report_user(p_username text, p_reason text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me(); t uuid := public._find(p_username);
begin
  if t is null or t = u then return 'not_found'; end if;
  if (select count(*) from user_reports where reporter = u and created_at > now() - interval '1 day') >= 10 then return 'slow_down'; end if;
  insert into user_reports (reporter, reported, reason, username) values (u, t, left(coalesce(p_reason, 'name'), 200), (select username from profiles where id = t));
  return 'reported';
end $$;

-- ---------------------------------------------------------------- presence, invites, inbox: one call every ~20 s
create or replace function public.heartbeat(p_status text default 'online', p_room text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me();
begin
  update profiles_private set last_seen = now(), status = case when p_status in ('online', 'playing') then p_status else 'online' end,
    room = case when p_room ~ '^[0-9]{6}$' then p_room end where id = u;
  delete from invites where created_at < now() - interval '1 day';
  return jsonb_build_object(
    'friends', coalesce((select jsonb_agg(f order by f->>'online' desc, f->>'username') from (
        select jsonb_build_object('username', p.username, 'avatar', p.avatar, 'rating', p.rating,
                 'online', s.show_online and s.last_seen > now() - interval '75 seconds',
                 'status', case when s.show_online and s.last_seen > now() - interval '75 seconds' then s.status else 'offline' end,
                 'room', case when s.show_online and s.last_seen > now() - interval '75 seconds' then s.room end) as f
          from friend_links l join profiles p on p.id = case when l.a = u then l.b else l.a end
          join profiles_private s on s.id = p.id
         where (l.a = u or l.b = u) and l.status = 'accepted') x), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('username', p.username, 'avatar', p.avatar, 'rating', p.rating))
          from friend_links l join profiles p on p.id = l.requested_by
         where (l.a = u or l.b = u) and l.status = 'pending' and l.requested_by <> u), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(p.username)
          from friend_links l join profiles p on p.id = case when l.a = u then l.b else l.a end
         where (l.a = u or l.b = u) and l.status = 'pending' and l.requested_by = u), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'username', p.username, 'avatar', p.avatar, 'room', i.room, 'at', i.created_at) order by i.created_at desc)
          from invites i join profiles p on p.id = i.sender
         where i.recipient = u and i.created_at > now() - interval '10 minutes'), '[]'::jsonb));
end $$;

create or replace function public.invite_friend(p_username text, p_room text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me(); t uuid := public._find(p_username);
begin
  if t is null or not public._friends(u, t) or public._blocked(u, t) then return 'not_friends'; end if;
  if p_room !~ '^[0-9]{6}$' then return 'bad_room'; end if;
  if exists (select 1 from invites where sender = u and recipient = t and created_at > now() - interval '20 seconds') then return 'slow_down'; end if;
  insert into invites (sender, recipient, room) values (u, t, p_room);
  return 'sent';
end $$;

create or replace function public.dismiss_invite(p_id bigint) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me();
begin
  delete from invites where id = p_id and recipient = u;
  return 'dismissed';
end $$;

-- ---------------------------------------------------------------- ratings
-- Elo, as in chess: expected score E = 1 / (1 + 10^((them - us) / 400)), new = old + K (score - E), K = 40 for your first
-- 20 games, then 20. A team's strength is the average of its two seats (an account's rating, a computer's fixed
-- rating, 1200 for a guest without an account).
-- Each phone reports its own game. A report changes only its sender's rating. When the other team has accounts, the
-- report waits until one of them reports the same winner, so nobody can claim a win over real people that did not happen.
create or replace function public._seat_rating(seat jsonb) returns int language sql stable set search_path = public, pg_temp as $$
  select case
    when seat->>'uid' is not null then coalesce((select rating from profiles where id = (seat->>'uid')::uuid), 1200)
    when coalesce((seat->>'bot')::boolean, false) then public._bot_rating(seat->>'level')
    else 1200 end
$$;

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
  end loop;
end $$;

create or replace function public.report_game(p_game text, p_kind text, p_seats jsonb, p_winner int, p_turns int, p_secs int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me(); me int := null; n int := 0; i int; r game_reports;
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
  -- a real game: at least 8 turns and 2 minutes, and a fair number of rated games against the computer a day
  if p_turns < 8 or p_secs < 120 then return jsonb_build_object('status', 'too_short'); end if;
  if p_kind = 'computer' and (select count(*) from game_reports where user_id = u and kind = 'computer' and created_at > now() - interval '1 day') >= 40 then
    return jsonb_build_object('status', 'daily_limit');
  end if;
  insert into game_reports (game_id, user_id, kind, team, seats, winner, turns, secs)
    values (p_game, u, p_kind, me % 2, p_seats, p_winner, p_turns, p_secs) on conflict do nothing;
  if not found then return jsonb_build_object('status', 'duplicate'); end if;
  perform public._apply_reports(p_game);
  select * into r from game_reports where game_id = p_game and user_id = u;
  return jsonb_build_object('status', case when r.applied then 'rated' else 'waiting' end, 'delta', r.delta,
                            'rating', (select rating from profiles where id = u));
end $$;

create or replace function public.leaderboard(p_scope text default 'all', p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._me();
begin
  return coalesce((select jsonb_agg(x order by (x->>'rating')::int desc, x->>'username') from (
    select jsonb_build_object('username', p.username, 'avatar', p.avatar, 'rating', p.rating, 'games', p.games, 'wins', p.wins, 'me', p.id = u,
             'rank', (select count(*) + 1 from profiles q where q.rating > p.rating and q.games > 0)) as x
      from profiles p
     where p.games > 0 and not public._blocked(u, p.id)
       and (p_scope <> 'friends' or p.id = u or public._friends(u, p.id))
     order by p.rating desc, p.username
     limit least(greatest(p_limit, 1), 200)) t), '[]'::jsonb);
end $$;

create or replace function public.rating_history(p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._me();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('before', before, 'after', after, 'at', created_at) order by created_at)
    from (select * from rating_history where user_id = u order by created_at desc limit least(greatest(p_limit, 1), 200)) h), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- your data: export and delete (GDPR, DPDP, Apple 5.1.1(v))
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
    'rating_history', coalesce((select jsonb_agg(to_jsonb(h) - 'user_id' - 'id' order by created_at) from rating_history h where user_id = u), '[]'::jsonb));
end $$;

-- deletes the sign in record; everything else goes with it (on delete cascade)
create or replace function public.delete_my_account() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  -- other players' game reports keep a seat for you: replace your id there with nothing
  update game_reports set seats = (
      select jsonb_agg(case when e->>'uid' = u::text then e - 'uid' else e end order by o) from jsonb_array_elements(seats) with ordinality as x(e, o))
   where seats::text like '%' || u::text || '%';
  delete from auth.users where id = u;
  return 'deleted';
end $$;

-- ---------------------------------------------------------------- who may call what
do $$ declare f text; begin
  -- helpers: nobody from outside
  foreach f in array array['_me()', '_name_ok(text)', '_find(text)', '_blocked(uuid,uuid)', '_friends(uuid,uuid)', '_bot_rating(text)',
                           '_seat_rating(jsonb)', '_apply_reports(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  -- the app's calls: signed-in people only
  foreach f in array array['claim_profile(text,text,boolean,text)', 'my_profile()', 'update_profile(text,text,boolean)',
                           'request_friend(text)', 'respond_friend(text,boolean)', 'remove_friend(text)', 'block_user(text)', 'unblock_user(text)',
                           'report_user(text,text)', 'heartbeat(text,text)', 'invite_friend(text,text)', 'dismiss_invite(bigint)',
                           'report_game(text,text,jsonb,int,int,int)', 'leaderboard(text,int)', 'rating_history(int)',
                           'export_my_data()', 'delete_my_account()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
