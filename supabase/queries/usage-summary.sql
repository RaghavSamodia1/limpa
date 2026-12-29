-- Limpa usage summary. Supabase > SQL Editor > New query: paste all of this, then Run.
-- Online games: both phones count a game, so the guest's copy is left out and each game counts once.
-- Purchases: only the three product ids. Before 1.1.1 the app also counted its own App Store receipt (named
-- io.github.raghavsamodia1.limpa) as a purchase; those rows are left out.
select substr(label, 4) as "What",
  coalesce(sum(n) filter (where day >= current_date - 6), 0) as "Last 7 days",
  sum(n) as "All time",
  coalesce(sum(n) filter (where platform = 'ios'), 0) as "iPhone",
  coalesce(sum(n) filter (where platform = 'android'), 0) as "Android app",
  coalesce(sum(n) filter (where platform = 'web'), 0) as "Website"
from (
  select day, platform, n, case
    when name = 'install'                                  then '01 New phones (first open)'
    when name = 'day'                                      then '02 Active phones, added up by day'
    when name = 'open'                                     then '04 App opens'
    when name = 'game_start' and key like 'computer.%'     then '05 Games vs computer'
    when name = 'game_start' and key like 'pass.%'         then '06 Games on one phone'
    when name = 'game_start' and key like 'host.%'         then '07 Online games'
    when name = 'game_end' and key not like 'guest.%'      then '09 Games finished'
    when name = 'game_quit' and key <> 'guest'             then '11 Games quit midway'
    when name = 'room_join' and key like 'failed%'         then '13 Online joins that failed'
    when name = 'room_join' and key like 'gaveup%'         then '13 Online joins given up (new count)'
    when name = 'room_join'                                then '12 Online joins'
    when name = 'signup'                                   then '14 New accounts'
    when name = 'signin'                                   then '15 Sign-ins'
    when name = 'howto'                                    then '16 How to play opened'
    when name = 'purchase' and key in ('supporter_pack', 'tip_small', 'tip_large') then '17 Purchases and tips'
    when name = 'error'                                    then '18 Errors'
    when name = 'screen' and key = 'ask.signin'            then '19 Sign-in asks shown (from 1.1.1)'
    when name = 'screen' and key = 'ask.signin.yes'        then '20 Sign-in asks: tapped Sign in'
    when name = 'screen' and key = 'ask.rating'            then '21 Rating windows asked for (Apple may not show them)'
    when name = 'screen' and key in ('share.menu', 'share.settings') then '24 Share the app opened (from 1.1.1)'
    when name = 'screen' and key = 'ask.share'             then '25 Share asks shown after a win'
    when name = 'screen' and key ~ '^share\.[a-z]+\.(sent|whatsapp|copy)$' then '26 Invites sent (share sheet, WhatsApp or copied)'
    when name = 'screen' and key like 'arrive.%'           then '27 Visits through a shared link or the QR code'
    when name = 'screen' and key = 'getapp.menu'           then '29 Website on iPhone: tapped Get the iPhone app'
    when name = 'screen' and key = 'guide.team'            then '30 First-game guide started (from 1.1.1)'
    when name = 'screen' and key = 'guide.throw'           then '31 First-game guide: reached "End your turn with a throw"'
    when name = 'screen' and key = 'guide.deck'            then '32 First-game guide: reached the extra deck tip'
    when name = 'screen' and key like 'guide.skip.%'       then '33 First-game guide skipped'
    when name = 'screen' and key = 'guide.hints'           then '34 New player help turned on from the guide'
  end as label
  from usage_daily
  union all   -- lines that count some of the same rows a second way
  select day, platform, n, case
    when name = 'day' and key = '1'                        then '03 Came back the next day'
    when name = 'game_start' and key like '%.ranked' and key not like 'guest.%' then '08 Ranked games (part of 05-07)'
    when name = 'game_end' and key like 'computer.%.win'   then '10 Wins vs computer'
    when name = 'signin' and key like '%.ask'              then '22 Sign-ins that came from the ask (part of 15)'
    when name = 'signin' and (key like '%.apple%' or key like '%.google%') then '23 Sign-ins with Apple or Google (part of 15, from 1.1.1)'
    when name = 'install' and key like 'from.%'            then '28 New phones that came through a share (part of 01)'
  end
  from usage_daily
) x
where label is not null
group by label order by label;
