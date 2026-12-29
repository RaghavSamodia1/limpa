-- Limpa Canasta: online joins a friend gave up on (29 Dec 2026). Safe to run again.
-- From this version a friend who cancels a join, or closes the page, before getting in is counted as
-- 'gaveup.<what the screen said>.<how long>' ('gaveup.waiting.30-60s', 'gaveup.answer.1-2min.closed', ...): no web join
-- had left any trace, success or failure. They are not joins, so the view leaves them out of room_joins and counts them
-- in a new last column.
create or replace view public.usage_by_day with (security_invoker = true) as
select day,
  sum(n) filter (where name = 'install')                                as installs,
  sum(n) filter (where name = 'day')                                    as active_phones,
  sum(n) filter (where name = 'open')                                   as app_opens,
  sum(n) filter (where name = 'game_start')                             as games_started,
  sum(n) filter (where name = 'game_end')                               as games_finished,
  sum(n) filter (where name = 'game_quit')                              as games_quit,
  sum(n) filter (where name = 'game_start' and key like 'computer.%')   as vs_computer,
  sum(n) filter (where name = 'game_start' and key like 'pass.%')       as pass_and_play,
  sum(n) filter (where name = 'room_host')                              as rooms_opened,
  sum(n) filter (where name = 'room_join' and key not like 'failed%' and key not like 'gaveup%') as room_joins,
  sum(n) filter (where name = 'room_join' and key like 'failed%')           as room_joins_failed,
  sum(n) filter (where name = 'signup')                                 as new_accounts,
  sum(n) filter (where name = 'signin')                                 as sign_ins,
  sum(n) filter (where name = 'purchase')                               as purchases,
  sum(n) filter (where name = 'error')                                  as errors,
  sum(n) filter (where platform = 'ios' and name = 'day')               as ios_phones,
  sum(n) filter (where platform = 'android' and name = 'day')           as android_phones,
  sum(n) filter (where platform = 'web' and name = 'day')               as web_visitors,
  sum(n) filter (where name = 'room_join' and key like 'gaveup%')       as room_joins_given_up
from public.usage_daily group by day order by day desc;
revoke all on public.usage_by_day from anon, authenticated, public;
