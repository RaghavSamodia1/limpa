# Architecture
Static site, no build step. `index.html`, `css/style.css`, `js/engine.js` (rules + bots), `js/gamelog.js` (game records), `js/avatars.js` (players' pictures), `js/bot-worker.js` (computer thinking thread), `js/app.js` (UI), `tools/analyze-games.js` (studies records), `tools/audit-bots.js` (counts odd-looking computer moves), `tools/measure-smoothness.js` (counts animation breaks in a live game), `tools/check-screens.js` (layout problems on five phone sizes), `tools/make-icon.js` (renders the app icons), `js/net.js` (PeerJS transport), `js/vendor/peerjs.min.js`, `sw.js` (service worker), `manifest.webmanifest`, `icons/`, `fonts/` (Figtree and Fraunces, bundled; no Google Fonts).
Accounts and store: `js/config.js` (version, Supabase URL and publishable key, support email; project `fwwbrbnlgivhpcsminkk`), `js/account.js` (talks to Supabase; `?demo` uses a pretend server), `js/social.js` (sign in, profile, leaderboard, friends, settings, privacy screens), `js/shop.js` (looks and the Supporter pack), `privacy.html` + `terms.html` (+ `css/legal.css`, `js/legal.js`), `supabase/migrations/` (the server), `capacitor.config.json` + `tools/build-www.js` (store apps), `docs/store/` (listing, privacy answers, build guide).

## UI (`js/app.js`)
- DOM is rebuilt on every `render()`. Card motion is done by diffing positions: `snapshot()` before, `playFlights()` after (clones fly; hand cards glide via Web Animations `translate`).
- Table is CSS 3D: `.stage` (perspective) and `.plane` (rotateX tilt, adaptive). `metrics()` sizes the hand and dock; `fitMelds()` shrinks melds to fit a mat or grows them into spare room.
- Turn stages: `draw` / `play` / `watch` (`stageOf`). One play step: New meld and Throw are both on screen.
- Views (chips): Your melds / Their melds / Pile / All. Defaults: draw = Pile, play = Your melds, watch = All. `UI.peek` holds an explicit choice and resets when the stage changes.
- No instruction panel. Only exceptions show a line: suggestion (if New player help is on), must-use card, last turn, lost connection, extra-deck reminder.
- Settings live in localStorage `limpa.*`. Hints are off by default (setting "New player help").
- Install: menu button "Add to home screen" (`beforeinstallprompt` or iOS steps).

## Service worker
Network-first. **Bump the `CACHE` name in `sw.js` on every release** (now `limpa-v31`); `index.html` reloads once on update. Stale caches caused "it's still the same" reports before.

## Tests (`test/`)
`engine-smoke.js` (cards conserved, games end), `bot-eval.js` (parallel head-to-head, reports win rate, how games end, pure vs impure meld counts, pile cards taken per side), `bot-tune.js`, `bot-memory.js` (table memory is exact; hand reading never peeks), `wild-rule.js` (computers keep wildcards out of pure melds without a solid reason), `no-peek.js` (computer moves never depend on hidden cards), `pickup-ui.js` (browser: taking the pile, the glowing card, refusals), `bot-thread.js` (browser over http: computers think off the page thread), `records.js` (browser: a whole game is recorded, no names, and replays exactly), `layout.js` (browser: every card keeps a 1 : 1.4 shape in every view), `online-rooms.js` (two real browsers over the PeerJS broker, 28 checks), `server-sql.js` (the Supabase schema on a throwaway local Postgres, about 60 checks), `accounts-ui.js` (browser: sign in, leaderboard, friends, settings, privacy pages, delete, looks and purchases with a stand-in store plugin, Android back button).

## Computer thinking
`scheduleBot()` asks `Brain.think()`: over http(s) a pool of Web Workers (`js/bot-worker.js`, imports engine.js; `BOT_THREADS` = cores - 1, at most 4) with `expertMs = BOT_THINK_MS` (1200). With 2+ threads: worker 0 `prepare`s (returns the move, or the options to search), every worker `run`s the options on its own deals, `E.pickLine` pools the totals; with 1 thread it does the whole move (`think`); the move is played after the usual pause or the think, whichever is later. `UI.botJob` tracks a pending move; `stopBot()` cancels it (quit, seat changes). From `file://` (tests) or if the worker fails, it thinks on the page thread with the engine default (300 ms). `fitMelds()` sizes meld cards with a binary search (about 9 layout passes, was up to 50). `test/bot-thread.js` serves the site over http and checks the page never blocks more than 250 ms while four Experts play.

## Engine performance
`clone()` is a structural copy that shares card objects and meld card lists (never edited in place; `claimDeck` makes new card objects). `apply()` snapshots only right before a meld (the only moves that can be refused after changing the state). Checked move-for-move identical to the old JSON copy on 84 seeded games; about 4x faster. **Never edit a card object or a meld's `slots`/`cards` array in place**, replace them.

## Accounts, ratings, friends (`js/account.js`, `js/social.js`, `supabase/migrations/`)
- Supabase over plain `fetch` (no SDK): email code sign in (`/auth/v1/otp`, `/auth/v1/verify` type `email`, refresh token), then `/rest/v1/rpc/<fn>`. Session and profile in localStorage `limpa.acct.*`. Empty `supabaseUrl` = accounts off, the app is offline-only as before.
- The database has row level security on every table and **no** policies or grants for the app's roles: everything goes through `security definer` functions (claim_profile, heartbeat, report_game, leaderboard, export_my_data, delete_my_account, ...). Helpers `_*` cannot be called from outside.
- Elo on the server: start 1200, K 40 for the first 20 games then 20, a team is the average of its two seats, bots count as Easy 900 / Smart 1200 / Expert 1500, a guest without an account 1200. Each phone reports its own game; a report only moves its sender's rating. Online results wait until a player on the other team reports the same winner. Games under 8 turns or 2 minutes, and more than 40 computer games a day, are not rated.
- Rated: online games, and games on one phone with exactly one person. Ranks: Toast <1000, Poha, Upma, Paratha 1200, Dosa, Chole Bhature, Thali 1600, Grand Thali 1800+.
- Presence: `heartbeat` every 20 s returns friends (with online / in a game / room), requests and invites. Invites expire after a day; one per friend every 20 s.
- Screens are `Social.screens[UI.screen]`; app.js sends clicks to `Social.act` first and draws `Social.overlay()` (the invite banner). Social.act passes `shop*` actions to `Shop.act`.
- Account ids travel with players in online rooms (`uid` in hello and lobby seats, checked with `UID_RE`) so both sides can report the same game.

## Store apps (`capacitor.config.json`, `js/shop.js`)
- Capacitor 9 wraps `www/` (made by `tools/build-www.js` from the site files). `ios/` and `android/` are generated on Raghav's machines (`docs/store/build.md`).
- Purchases: cordova-plugin-purchase v13 (`window.CdvPurchase`, set up after `deviceready`). No receipt server: approved purchases are granted and finished on the phone; the "supporter" flag is local and Restore purchases rebuilds it. The web build sells nothing.
- Looks are CSS variables (`--back`, `--back-2`, `--table`, `--table-2`) set on `:root` by `Shop.apply()`.
- Android back button (`@capacitor/app`): closes a sheet, else the top bar's back, in a game opens the game menu, on the main menu leaves the app.
