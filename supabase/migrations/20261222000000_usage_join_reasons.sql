-- Limpa Canasta: online joins in the usage counts say why they failed (22 Dec 2026). Safe to run again.
-- From 1.1.1 a failed join is counted as 'failed.<reason>' ('failed.not-found', 'failed.timeout.dialing', ...) and a
-- join the browser can't place as direct or relay as 'unknown' (those were not counted before). The dashboard view
-- now treats every 'failed...' key as a failure; the old plain 'failed' rows still count.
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
  sum(n) filter (where name = 'room_join' and key not like 'failed%')          as room_joins,
  sum(n) filter (where name = 'room_join' and key like 'failed%')           as room_joins_failed,
  sum(n) filter (where name = 'signup')                                 as new_accounts,
  sum(n) filter (where name = 'signin')                                 as sign_ins,
  sum(n) filter (where name = 'purchase')                               as purchases,
  sum(n) filter (where name = 'error')                                  as errors,
  sum(n) filter (where platform = 'ios' and name = 'day')               as ios_phones,
  sum(n) filter (where platform = 'android' and name = 'day')           as android_phones,
  sum(n) filter (where platform = 'web' and name = 'day')               as web_visitors
from public.usage_daily group by day order by day desc;
revoke all on public.usage_by_day from anon, authenticated, public;
