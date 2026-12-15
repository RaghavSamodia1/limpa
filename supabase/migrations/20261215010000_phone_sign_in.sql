-- Sign in with a phone number (15 Dec 2026): codes by text or WhatsApp, sent by Supabase Auth through Twilio Verify.
-- Phone accounts live in auth.users like email ones (auth.users.phone, no email). The only server change is that
-- "Download my data" now includes the phone number too. Run this before switching phone sign-in on
-- (vault/Launch.md, "Codes by text or WhatsApp").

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
        from duos d join profiles p on p.id = case when d.a = u then d.b else d.a end where d.a = u or d.b = u), '[]'::jsonb));
end $$;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
