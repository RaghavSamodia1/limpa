-- Server rules for accounts, ratings and friends, run against a local Postgres by test/server-sql.js.
-- Each check raises an error when it fails, so the first failure stops the run with its message.
\set ON_ERROR_STOP on
set client_min_messages = warning;

create function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAIL: %', what; end if; raise notice 'PASS %', what; end $$;
create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), false); end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'asha@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'bholi@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'chintu@example.com'),
  ('00000000-0000-0000-0000-00000000000d', 'dev@example.com');
grant execute on function pg_temp.ok(boolean, text), pg_temp.as_user(uuid) to authenticated, anon;

-- ---------------------------------------------------------------- phones act as "authenticated" from here on
set role authenticated;
set client_min_messages = notice;

-- no profile yet
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(my_profile() is null, 'signed in without a profile: my_profile is null');

-- direct table access is denied
do $$ begin perform 1 from profiles; raise exception 'FAIL: read profiles directly';
exception when insufficient_privilege then raise notice 'PASS tables are closed to phones'; end $$;
do $$ begin insert into profiles (id, username, friend_code) values (auth.uid(), 'x', 'X'); raise exception 'FAIL: wrote profiles directly';
exception when insufficient_privilege then raise notice 'PASS tables cannot be written directly'; end $$;
do $$ begin perform _apply_reports('x'); raise exception 'FAIL: helper callable';
exception when insufficient_privilege then raise notice 'PASS helpers are not callable'; end $$;

-- claiming a name: 18+, allowed names, unique (any case)
do $$ begin perform claim_profile('Asha', '🍳', false, 'v1'); raise exception 'FAIL: under-18 account';
exception when invalid_parameter_value then raise notice 'PASS an account needs the 18+ confirmation'; end $$;
do $$ begin perform claim_profile('ab', '🍳', true, 'v1'); raise exception 'FAIL: short name';
exception when invalid_parameter_value then raise notice 'PASS too short a name is refused'; end $$;
do $$ begin perform claim_profile('Chutiya9', '🍳', true, 'v1'); raise exception 'FAIL: rude name';
exception when invalid_parameter_value then raise notice 'PASS a rude name is refused'; end $$;
select pg_temp.ok((claim_profile('Asha', '🍳', true, 'v1')->>'rating')::int = 1200, 'Asha gets a profile at 1200');
select pg_temp.ok(length(my_profile()->>'friend_code') = 6, 'a 6 character friend code');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin perform claim_profile('ASHA', '🥞', true, 'v1'); raise exception 'FAIL: duplicate name';
exception when unique_violation then raise notice 'PASS names are unique, any case'; end $$;
select claim_profile('Bholi', '🥞', true, 'v1');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); select claim_profile('Chintu', '☕', true, 'v1');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d'); select claim_profile('Dev', '🥐', true, 'v1');

-- anon (signed out) cannot call anything
reset role; set role anon;
do $$ begin perform my_profile(); raise exception 'FAIL: anon call';
exception when insufficient_privilege then raise notice 'PASS signed-out phones cannot call the server'; end $$;
reset role; set role authenticated;

-- ---------------------------------------------------------------- friends
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(request_friend('nobody_here') = 'not_found', 'unknown name: not found');
select pg_temp.ok(request_friend('asha') = 'self', 'cannot add yourself');
select pg_temp.ok(request_friend('bholi') = 'requested', 'Asha asks Bholi');
select pg_temp.ok(request_friend('Bholi') = 'pending', 'asking again: still pending');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok(jsonb_array_length(heartbeat()->'requests') = 1, 'Bholi sees one request');
select pg_temp.ok(respond_friend('Asha', true) = 'accepted', 'Bholi accepts');
-- friend code works, and two people asking each other become friends
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare code text; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a'); code := my_profile()->>'friend_code';
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  perform pg_temp.ok(request_friend(lower(code)) = 'requested', 'Chintu adds Asha by friend code');
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(request_friend('chintu') = 'accepted', 'asking back accepts');

-- presence, rooms and invites
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b'); select heartbeat('playing', '482913');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select (f->>'online')::boolean and f->>'status' = 'playing' and f->>'room' = '482913'
                     from jsonb_array_elements(heartbeat()->'friends') f where f->>'username' = 'Bholi'), 'Asha sees Bholi online, playing in room 482913');
select pg_temp.ok(invite_friend('Bholi', '123456') = 'sent', 'Asha invites Bholi');
select pg_temp.ok(invite_friend('Bholi', '123456') = 'slow_down', 'a second invite right away waits');
select pg_temp.ok(invite_friend('Dev', '123456') = 'not_friends', 'only friends can be invited');
select pg_temp.ok(invite_friend('Chintu', 'abc') = 'bad_room', 'room codes are 6 digits');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((heartbeat()->'invites'->0->>'room') = '123456', 'Bholi receives the invite');
select pg_temp.ok(dismiss_invite((heartbeat()->'invites'->0->>'id')::bigint) = 'dismissed' and jsonb_array_length(heartbeat()->'invites') = 0, 'Bholi dismisses it');
select update_profile(null, null, false);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select not (f->>'online')::boolean and f->>'room' is null
                     from jsonb_array_elements(heartbeat()->'friends') f where f->>'username' = 'Bholi'), 'hidden presence: Bholi shows offline');

-- block and report
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.ok(request_friend('Chintu') = 'requested', 'Dev asks Chintu');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(block_user('Dev') = 'blocked', 'Chintu blocks Dev');
select pg_temp.ok(jsonb_array_length(heartbeat()->'requests') = 0, 'the request is gone');
select pg_temp.ok(report_user('Dev', 'rude name') = 'reported', 'Chintu reports the name');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.ok(request_friend('Chintu') = 'not_found', 'blocked: Chintu looks unknown to Dev');

-- ---------------------------------------------------------------- ratings
-- against the computer: Asha + Expert partner (1350 average) beat two Experts (1500): 40 * (1 - 0.2973) = +28
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(report_game('game1', 'computer', '[{"uid":"00000000-0000-0000-0000-00000000000a"},{"bot":true,"level":"expert"},{"bot":true,"level":"expert"},{"bot":true,"level":"expert"}]', 0, 30, 600)->>'delta' = '28',
                  'a win over Experts with an Expert partner: +28');
select pg_temp.ok(report_game('game1', 'computer', '[{"uid":"00000000-0000-0000-0000-00000000000a"},{"bot":true,"level":"expert"},{"bot":true,"level":"expert"},{"bot":true,"level":"expert"}]', 0, 30, 600)->>'status' = 'duplicate',
                  'the same game twice is ignored');
select pg_temp.ok(report_game('game2', 'computer', '[{"uid":"00000000-0000-0000-0000-00000000000a"},{"bot":true,"level":"easy"},{"bot":true,"level":"easy"},{"bot":true,"level":"easy"}]', 0, 4, 30)->>'status' = 'too_short',
                  'a 4 turn game is not rated');
-- a loss to Easy players: 1228 + 900 = 1064 vs 900: E = 0.7206, 40 * (0 - 0.7206) = -29
select pg_temp.ok(report_game('game3', 'computer', '[{"uid":"00000000-0000-0000-0000-00000000000a"},{"bot":true,"level":"easy"},{"bot":true,"level":"easy"},{"bot":true,"level":"easy"}]', 1, 20, 400)->>'delta' = '-29',
                  'a loss to Easy players: -29');
do $$ begin perform report_game('game4', 'computer', '[{"uid":"00000000-0000-0000-0000-00000000000b"},{"bot":true},{"bot":true},{"bot":true}]', 0, 20, 400); raise exception 'FAIL: reported for someone else';
exception when invalid_parameter_value then raise notice 'PASS you can only report games you sat in'; end $$;

-- online: Asha + Bholi (team 0) beat Chintu + a computer (team 1). Asha's report waits for the other team.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(report_game('room1', 'online', '[{"uid":"00000000-0000-0000-0000-00000000000a"},{"uid":"00000000-0000-0000-0000-00000000000c"},{"uid":"00000000-0000-0000-0000-00000000000b"},{"bot":true,"level":"smart"}]', 0, 30, 900)->>'status' = 'waiting',
                  'an online win waits for the other team to confirm');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(report_game('room1', 'online', '[{"uid":"00000000-0000-0000-0000-00000000000a"},{"uid":"00000000-0000-0000-0000-00000000000c"},{"uid":"00000000-0000-0000-0000-00000000000b"},{"bot":true,"level":"smart"}]', 0, 30, 900)->>'status' = 'rated',
                  'the other team confirms: rated');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select count(*) from jsonb_array_elements(rating_history()) ) = 3, 'Asha has 3 rated games');
-- a claimed win the other team disputes never counts
select pg_temp.ok(report_game('room2', 'online', '[{"uid":"00000000-0000-0000-0000-00000000000a"},{"uid":"00000000-0000-0000-0000-00000000000c"},{"bot":true,"level":"smart"},{"bot":true,"level":"smart"}]', 0, 30, 900)->>'status' = 'waiting', 'o2: Asha claims a win');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(report_game('room2', 'online', '[{"uid":"00000000-0000-0000-0000-00000000000a"},{"uid":"00000000-0000-0000-0000-00000000000c"},{"bot":true,"level":"smart"},{"bot":true,"level":"smart"}]', 1, 30, 900)->>'status' = 'waiting', 'o2: Chintu says his team won: neither is rated');

-- leaderboard
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(jsonb_array_length(leaderboard('all')) = 2, 'leaderboard lists players with rated games');
select pg_temp.ok((leaderboard('all')->0->>'rating')::int >= (leaderboard('all')->1->>'rating')::int, 'sorted by rating');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(leaderboard('all')) x where x->>'username' = 'Chintu'), 'blocked players are hidden from each other');
select pg_temp.ok(jsonb_array_length(leaderboard('friends')) = 0, 'Dev has no friends on the board');

-- ---------------------------------------------------------------- duos (20261213000000_ranked_duos.sql)
-- room1: Asha + Bholi were teammates with accounts, so the pair got a duo rating when Chintu confirmed.
-- Duo 1200 vs Chintu (1200) + Smart (1200) = 1200: 40 * (1 - 0.5) = +20
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(jsonb_array_length(my_duos()) = 1 and my_duos()->0->>'partner' = 'Bholi', 'Asha has one duo, with Bholi');
select pg_temp.ok((my_duos()->0->>'rating')::int = 1220 and (my_duos()->0->>'games')::int = 1, 'the duo won its first game: 1220');
select pg_temp.ok(jsonb_array_length(duo_leaderboard('all')) = 1 and duo_leaderboard('all')->0->>'names' = 'Asha & Bholi', 'duo leaderboard lists Asha & Bholi');
select pg_temp.ok((duo_leaderboard('all')->0->>'me')::boolean, 'Asha sees the duo as hers');
-- Bholi reports the same game later: her own rating moves, the duo is not rated twice
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select r->>'status' = 'rated' and r->'duo'->>'partner' = 'Asha' and (r->'duo'->>'rating')::int = 1220
                     from (select report_game('room1', 'online', '[{"uid":"00000000-0000-0000-0000-00000000000a"},{"uid":"00000000-0000-0000-0000-00000000000c"},{"uid":"00000000-0000-0000-0000-00000000000b"},{"bot":true,"level":"smart"}]', 0, 30, 900) as r) t), 'Bholi''s report is rated and names the duo');
select pg_temp.ok((my_duos()->0->>'games')::int = 1, 'a duo is rated once per game');
select pg_temp.ok(jsonb_array_length(duo_leaderboard('friends')) = 1, 'Bholi sees her duo on the friends board');
-- Chintu played with a computer: no duo for him, and duo boards are readable
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok(jsonb_array_length(my_duos()) = 0, 'a computer partner makes no duo');
select pg_temp.ok(jsonb_array_length(duo_leaderboard('friends')) = 1, 'Chintu sees his friend Asha''s duo on the friends board');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.ok(jsonb_array_length(duo_leaderboard('friends')) = 0, 'Dev has no duos among friends');
do $$ begin perform _apply_duo(null::game_reports); raise exception 'FAIL: duo helper callable';
exception when insufficient_privilege then raise notice 'PASS duo helpers are not callable'; end $$;
do $$ begin perform 1 from duos; raise exception 'FAIL: read duos directly';
exception when insufficient_privilege then raise notice 'PASS the duos table is closed to phones'; end $$;

-- games nobody on the other team can confirm: 40 a day, online ones against computers included
do $$ declare i int; begin
  for i in 1..40 loop perform report_game('dev' || i, 'computer', '[{"uid":"00000000-0000-0000-0000-00000000000d"},{"bot":true},{"bot":true},{"bot":true}]', 0, 20, 400); end loop;
end $$;
select pg_temp.ok(report_game('devroom', 'online', '[{"uid":"00000000-0000-0000-0000-00000000000d"},{"bot":true},{"bot":true},{"bot":true}]', 0, 20, 400)->>'status' = 'daily_limit',
                  'the 41st unconfirmed game in a day is not rated, online or not');

-- ---------------------------------------------------------------- your data
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok(export_my_data()->'account'->>'email' = 'asha@example.com', 'export includes the email');
select pg_temp.ok(export_my_data()->'account' ? 'phone', 'export has the phone number field (phone sign-in)');
select pg_temp.ok(jsonb_array_length(export_my_data()->'friends') = 2, 'export lists friends');
select pg_temp.ok(jsonb_array_length(export_my_data()->'rating_history') = 3, 'export lists rating history');
select pg_temp.ok(jsonb_array_length(export_my_data()->'duos') = 1 and jsonb_array_length(export_my_data()->'duos'->0->'history') = 1, 'export lists duos and their games');
select pg_temp.ok(delete_my_account() = 'deleted', 'Asha deletes her account');
select pg_temp.ok(my_profile() is null, 'her profile is gone');
reset role;
select pg_temp.ok(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a'), 'sign in record gone');
select pg_temp.ok(not exists (select 1 from friend_links where a = '00000000-0000-0000-0000-00000000000a' or b = '00000000-0000-0000-0000-00000000000a'), 'friend links gone');
select pg_temp.ok(not exists (select 1 from game_reports where seats::text like '%00000000-0000-0000-0000-00000000000a%'), 'her id is gone from other players'' games');
select pg_temp.ok(not exists (select 1 from rating_history where user_id = '00000000-0000-0000-0000-00000000000a'), 'rating history gone');
select pg_temp.ok(not exists (select 1 from duos where a = '00000000-0000-0000-0000-00000000000a' or b = '00000000-0000-0000-0000-00000000000a')
                  and not exists (select 1 from duo_games where a = '00000000-0000-0000-0000-00000000000a' or b = '00000000-0000-0000-0000-00000000000a'), 'her duos are gone');
-- ---------------------------------------------------------------- usage counts (20261215000000_usage_counts.sql)
set role anon;
select pg_temp.ok(log_usage(current_date, 'ios', '1.0.0', '{"open|": 2, "game_start|computer.smart.practice": 1, "screen|settings": 3}') = 3, 'a phone sends its daily counts');
select pg_temp.ok(log_usage(current_date, 'ios', '1.0.0', '{"open|": 1, "made_up|x": 5, "screen|<script>\"": 1, "error|x": 0, "game_end|y": 9999, "howto|": "7"}') = 1, 'unknown names, odd keys, zero, huge and non-number counts are dropped');
select pg_temp.ok(log_usage(current_date - 30, 'ios', '1.0.0', '{"open|": 1}') = 0, 'counts older than a week are refused');
select pg_temp.ok(log_usage(current_date, 'windows', '1.0.0', '{"open|": 1}') = 0 and log_usage(current_date, 'web', 'v1', '{"open|": 1}') = 0, 'unknown platforms and versions are refused');
do $$ begin perform 1 from usage_daily; raise exception 'FAIL: phones can read usage counts';
exception when insufficient_privilege then raise notice 'PASS phones cannot read usage counts'; end $$;
do $$ begin perform 1 from usage_by_day; raise exception 'FAIL: phones can read the usage summary';
exception when insufficient_privilege then raise notice 'PASS phones cannot read the usage summary'; end $$;
reset role;
select pg_temp.ok((select n from usage_daily where name = 'open' and platform = 'ios') = 3, 'counts for the same day add up');
select pg_temp.ok((select app_opens from usage_by_day where day = current_date) = 3 and (select vs_computer from usage_by_day where day = current_date) = 1, 'the daily summary adds them up');
\echo ALL SERVER CHECKS PASSED
