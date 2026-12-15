-- Limpa's Breakfast: anonymous usage counts (15 Dec 2026).
-- Run once in the Supabase SQL editor after the earlier migrations. Safe to run again.
--
-- Raghav, 15 Dec 2026: "Add basic tracking and use metrics logging". What arrives is only daily counts, never events
-- about a person: each phone adds up what happened today ("3 games started against Smart computers", "1 app open") and
-- sends the totals with its platform and app version. No account id, device id, name, IP address or time of day is
-- stored, so a row can't be traced to anyone. Phones that switch it off in Settings send nothing (js/metrics.js).
--
-- Anyone may add counts (the app is free to play without an account), so log_usage checks every name, size and number.
-- Nobody can read the table through the API: look at it in the dashboard (Table editor > usage_by_day) or SQL editor.

create table if not exists public.usage_daily (
  day      date   not null,                 -- the phone's own date when it was counted
  name     text   not null,                 -- what happened: see the list in log_usage
  key      text   not null default '',      -- its detail, like 'computer.smart.win' or a screen name
  platform text   not null,                 -- ios, android or web
  version  text   not null,                 -- LIMPA_VERSION, like 1.0.0
  n        bigint not null default 0,
  primary key (day, name, key, platform, version)
);
alter table public.usage_daily enable row level security;
revoke all on public.usage_daily from anon, authenticated, public;

-- p_counts: {"name|key": count, ...} for one day. Returns how many entries were stored (the rest were not allowed).
create or replace function public.log_usage(p_day date, p_platform text, p_version text, p_counts jsonb)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare e record; nm text; k text; c bigint; stored int := 0;
begin
  if p_day is null or p_day < current_date - 7 or p_day > current_date + 1 then return 0; end if;   -- phones keep at most a week
  if p_platform not in ('ios', 'android', 'web') then return 0; end if;
  if p_version is null or p_version !~ '^[0-9]{1,3}(\.[0-9]{1,3}){0,3}$' then return 0; end if;
  if p_counts is null or jsonb_typeof(p_counts) <> 'object' then return 0; end if;
  if (select count(*) from jsonb_object_keys(p_counts)) > 120 then return 0; end if;
  for e in select * from jsonb_each(p_counts) loop
    nm := split_part(e.key, '|', 1);
    k := substr(e.key, length(nm) + 2);
    if nm not in ('install', 'day', 'open', 'game_start', 'game_end', 'game_minutes', 'game_quit', 'game_resume',
                  'room_host', 'room_join', 'signin', 'signup', 'screen', 'howto', 'purchase', 'error') then continue; end if;
    if length(k) > 80 or k ~ '[^A-Za-z0-9 ._:/<>+()-]' then continue; end if;
    if jsonb_typeof(e.value) <> 'number' then continue; end if;
    c := floor((e.value)::text::numeric);
    if c < 1 or c > 500 then continue; end if;
    insert into public.usage_daily as u (day, name, key, platform, version, n) values (p_day, nm, k, p_platform, p_version, c)
      on conflict (day, name, key, platform, version) do update set n = u.n + excluded.n;
    stored := stored + 1;
  end loop;
  return stored;
end $$;
revoke all on function public.log_usage(date, text, text, jsonb) from public;
grant execute on function public.log_usage(date, text, text, jsonb) to anon, authenticated;

-- One row a day for the dashboard. Retention: a phone sends 'day' once on each day it is used, keyed by how many days
-- since it first opened, so day-1 retention for the phones that started on D = 'day' key '1' on D+1 / 'install' on D.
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
  sum(n) filter (where name = 'room_join' and key <> 'failed')          as room_joins,
  sum(n) filter (where name = 'room_join' and key = 'failed')           as room_joins_failed,
  sum(n) filter (where name = 'signup')                                 as new_accounts,
  sum(n) filter (where name = 'signin')                                 as sign_ins,
  sum(n) filter (where name = 'purchase')                               as purchases,
  sum(n) filter (where name = 'error')                                  as errors,
  sum(n) filter (where platform = 'ios' and name = 'day')               as ios_phones,
  sum(n) filter (where platform = 'android' and name = 'day')           as android_phones,
  sum(n) filter (where platform = 'web' and name = 'day')               as web_visitors
from public.usage_daily group by day order by day desc;
revoke all on public.usage_by_day from anon, authenticated, public;
