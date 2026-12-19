-- Invite notices (19 Dec 2026): a friend's invite reaches a phone even when the app is closed.
-- The store apps give the server a push token (Apple's or Google's) for the signed-in account; when someone invites a
-- friend, the sender's phone asks supabase/functions/push, which claims the invite here (once) and sends the notice to
-- every phone of the friend. Run this in the SQL editor before deploying that function (docs/store/build.md, step 0c).

create table if not exists public.push_tokens (
  token      text primary key check (length(token) between 16 and 4096),
  user_id    uuid not null references public.profiles (id) on delete cascade,   -- deleting an account drops its phones
  platform   text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated, public;

-- an invite is announced once, however often the sender's phone asks
alter table public.invites add column if not exists pushed boolean not null default false;

-- this phone, signed in as me, wants invite notices (a phone that changes account moves with it)
create or replace function public.save_push_token(p_token text, p_platform text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me();
begin
  if p_token is null or length(p_token) not between 16 and 4096 or p_platform not in ('ios', 'android') then return 'bad_token'; end if;
  insert into push_tokens (token, user_id, platform) values (p_token, u, p_platform)
    on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  -- a person rarely has more than a few phones; keep the 5 most recent
  delete from push_tokens where user_id = u and token not in (select token from push_tokens where user_id = u order by updated_at desc limit 5);
  return 'saved';
end $$;

-- signing out on this phone
create or replace function public.drop_push_token(p_token text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._me();
begin
  delete from push_tokens where token = p_token and user_id = u;
  return 'dropped';
end $$;

-- for the push function only (service role): the newest unannounced invite from p_sender to p_username in the last
-- two minutes, marked as announced, with the sender's name, the room and the friend's phones; null if there is none
create or replace function public.claim_invite_push(p_sender uuid, p_username text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t uuid := public._find(p_username); r text; i bigint;
begin
  if t is null then return null; end if;
  select id, room into i, r from invites where sender = p_sender and recipient = t and not pushed and created_at > now() - interval '2 minutes'
    order by id desc limit 1 for update;
  if i is null then return null; end if;
  update invites set pushed = true where id = i;
  return jsonb_build_object('room', r, 'from', (select username from profiles where id = p_sender),
    'tokens', coalesce((select jsonb_agg(jsonb_build_object('token', token, 'platform', platform)) from push_tokens where user_id = t), '[]'::jsonb));
end $$;

-- for the push function only: Apple or Google said these phones are gone
create or replace function public.forget_push_tokens(p_tokens text[]) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from push_tokens where token = any(p_tokens);
$$;

revoke all on function public.save_push_token(text, text) from public, anon;
grant execute on function public.save_push_token(text, text) to authenticated;
revoke all on function public.drop_push_token(text) from public, anon;
grant execute on function public.drop_push_token(text) to authenticated;
revoke all on function public.claim_invite_push(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_invite_push(uuid, text) to service_role;
revoke all on function public.forget_push_tokens(text[]) from public, anon, authenticated;
grant execute on function public.forget_push_tokens(text[]) to service_role;

-- "Download my data" also lists the phones that get invite notices (not the tokens themselves)
create or replace function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'not signed in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('email', email, 'phone', phone, 'created_at', created_at) from auth.users where id = u),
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
        from duos d join profiles p on p.id = case when d.a = u then d.b else d.a end where d.a = u or d.b = u), '[]'::jsonb),
    'notification_devices', coalesce((select jsonb_agg(jsonb_build_object('platform', platform, 'since', created_at, 'updated', updated_at)) from push_tokens where user_id = u), '[]'::jsonb));
end $$;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
