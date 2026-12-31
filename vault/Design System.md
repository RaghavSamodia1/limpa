# Design system: "Sunrise" (one theme; was "Morning")

Raghav, 5 Nov 2026: "redesign the UI, more modern, less casino; only one theme; hold yourself in the highest regard."

## Sunrise (Raghav, 4 Dec 2026: "looks vibe coded, the colours aren't fun"; picked from mock-ups: "I like the gradients, remove some buttons and their borders, reduce borders")
- **Gradients carry the look:** a peach-to-rose sky behind everything (`--sky`), an apricot table with a soft light, team-tinted gradient mats, gradient main buttons (`--grad-go`, saffron to raspberry), gradient selected chips (`--grad-ink`), gradient card backs (raspberry).
- **Almost no borders:** buttons, chips, name pills, mats, toggles, inputs, lists and the dock have none; edges come from soft warm shadows (`--e1..3`, tinted brown, not grey) and frosted white (`--glass`). Drop targets are a soft tint, not a dashed line. Cards keep a near-invisible hairline plus a shadow (white on the table needs an edge).
- **Fewer buttons:** "Join with a room code" became a link ("Have a code? Join"); "X is thinking" is plain text, not a box.
- Contrast: main text 11.9:1 on the sky's darkest end, secondary 5.7 to 7.0:1, white on the main button 4.5:1 or more.
- **Whole UI, not just colour** (Raghav: "not enough, just changes the colours; the whole UI to match"):
  - Top bar: one frosted capsule (menu, scoreboard, help); the scoreboard is two halves with an italic "vs", scores in Fraunces; your team's half is tinted.
  - Other players: avatar chips (emoji in a team-coloured ring); whose turn it is glows (`@keyframes glow`) and turns dark.
  - Centre: the piles sit on a soft sun (`.mid::before`, radial gradient); stack count and timer chips use the dark gradient.
  - Mats: 28 px corners, team-tinted gradient glass; the empty discard spot is a soft inset, not a dashed box.
  - Cards: rounder corners (.36em), warm white gradient face, warm shadow; selected card = white gap + saffron ring + rose glow. Card back: raspberry gradient with sun rays and a gold sun carrying the "L".
  - Buttons: all pills; dock "is thinking" shows that player's avatar and a dot trail.
  - Sheets: menus, results and rules rise as rounded sheets with a grabber, over a raspberry-tinted blur.
  - Main menu: the card fan rises in front of a sun with a horizon line; "Breakfast" in the button gradient.
  - New game: team cards in a team-tinted gradient, team name in Fraunces in the team colour, avatars in team rings.
- **Cards** (Raghav: "make the cards better"): number cards show the big suit centred on a soft round glow (`.cc::before`); aces get a thin ring and glow; court cards an italic Fraunces letter in a framed panel with a warm light; Jokers a violet gradient face with a gradient star; red is #C8243C; corner ranks weight 800.
- **Suits as the game's icons** (Raghav: "use icons of the suits more often"): each team has an emblem, Bhujia ♦ and Kachori ♣ (`TEAM_SUIT`, `teamSuit()` in app.js): score chips, mat labels, team cards (new game, online room), results, pass-the-phone. The main menu shows ♠ ♥ ♣ ♦ under the wordmark; menu screens carry a faint scatter of suits (SVG tile on `.room`); sheet headings get a suit bullet in turn; screen titles a suit; the room code is framed in suits; the computer "thinks" by cycling through the four suits; an empty mat shows its team's ♣.
- **Fit fixes** (Raghav, 5 Dec 2026: "the circles outsize the cards, find more issues and fix"; checked with `tools/check-screens.js` on 320 to 430 px phones):
  - Glows and rings behind suits are capped to their space (`min(1.25em,86%)`, `aspect-ratio:1`), never past the card.
  - `.game{isolation:isolate}`: the 3D table and hand stay under sheets; flying cards sit below sheets too (`.fly` z-index 40).
  - 320 px wide: tighter scoreboard so "Kachori" fits. Short screens (<= 620 px tall): player pills a little higher and the top mat lower, so its label clears them.
  - Online room: an empty seat reads "Open seat".
- **Extra deck** (Raghav, 7 Dec 2026: "move the extra pile out of the team's play area"): a tab on the mat's top edge, right side (`.xdeck`: a tiny tilted card back plus "Extra deck"), opposite the team label; the mat holds only melds. On screens up to 360 px wide the label moves to the left edge so the two never meet. It keeps the `dstack` class, so claimed cards still fly from it.
- **Button icons** (Raghav: "play icons are bad"): new filled icons, "Play on this phone" = two fanned cards with a heart cut out (`#i-cards`), "Play online with friends" = two friends (`#i-friends`), a softer play triangle (`#i-play`); on big buttons each sits in a round chip (white 22% on the gradient, the accent colour on a light button).
- **Player pictures** (Raghav, 7 Dec 2026: "profile icons are not fun"): drawn breakfast characters with faces (`js/avatars.js`): pancake stack, fried egg, chai kulhad, croissant, waffle, donut, samosa, cookie, teapot, honey pot; an empty seat is a plate. Each sits on its own soft gradient circle; faces vary (smile, grin, wink, calm) with blush cheeks. Still stored and sent as the emoji (`AVATARS` in app.js), so profiles, rooms and records keep working; `avaArt()` draws them, and any other emoji falls back to text. Small chips zoom in (scale 1.28).
- **App icon** (`tools/make-icon.js` renders icons/icon-512, 192, 180, `assets/icon-only.png` and Android's two adaptive layers `assets/icon-foreground.png` / `icon-background.png`, from SVG; `npm run store:assets` then makes every native size). Since 19 Dec 2026 (Raghav: "icon is very bad", "it should say limpa"; picked option 2 of three illustrated drafts after rejecting four flat ones as "very basic"): deep raspberry with faint rays and a morning glow, a fan of three cards (the raspberry Limpa back, A♠, K♥) and "Limpa" in gold Fraunces. Before that Android's adaptive icon was still Capacitor's default blue logo. Theme colour #FFE3C4; the loading screen is the icon on peach.
- Mock-ups of other directions (Masala Chai, Sunny Diner, Midnight Paratha) were shown first; Sunrise is the warm one with the gradients turned up.

## Direction
A calm, warm, modern tabletop for a breakfast-named family game. **Removed casino cues:** green felt, wooden rim and planks, spotlight gradients, gold/yellow glows and pulsing rings, glossy candy buttons with thick bottom edges, 3D extruded logo, emoji everywhere, red patterned card backs with a coin logo, three colour themes.
**Kept:** the table metaphor (now a flat, light surface with a gentle tilt), big readable cards, one action row, the hand fan.

## Audience rules (older players)
- Body text at least 16 px; key text (scores, buttons, card indices) 15 to 22 px bold.
- Contrast: main text 15:1, secondary text about 7:1 (`--ink-2` on paper 6.9). White text never sits on the orange accent (3.3:1). Cards get a hairline border and a soft shadow, because white on the table is only 1.3:1.
- Touch targets: main buttons at least 48 px tall; icon buttons 44 px.
- State is never colour alone: selected cards lift **and** get a ring; switches move **and** change colour; the current player's name pill turns dark.
- Motion is short (120 to 400 ms) and off with reduced motion. Card flights ease in from rest and settle (`cubic-bezier(.3,.2,.2,1)`, 400 ms), start on the frame after the render, and animate only transform and opacity (the shadow is a box-shadow on the card, never a `filter`). A curve that front-loads the travel looks like a jump on a phone.

## Tokens (`css/style.css :root`)
| Token | Value | Use |
|---|---|---|
| `--paper` | #F6F2EA | app background, dock sheet |
| `--table` / `--table-2` | #EAE2D3 / #E3D9C7 | table surface |
| `--surface` | #FFFFFF | cards, chips, sheets |
| `--ink` / `--ink-2` / `--ink-3` | #211A15 / #5B5148 / #857A6F | text; ink-3 only for non-essential hints |
| `--line` / `--line-2` | #E0D7C8 / #CFC3B1 | hairlines, outlines |
| `--accent` | #D9731C | selection rings, the glowing top card, focus, timer |
| `--good` / `--bad` / `--wild` | #2B7448 / #B3261E / #6447BF | valid meld, errors, wildcards |
| `--t0` / `--t1` | #B4570F / #1C6B66 | teams (Bhujia saffron, Kachori teal); soft tints for mats and chips |
| `--back` | #2C231C | card backs (espresso), cream monogram |
| radii | 8 / 12 / 16 / 24 | chips / buttons / panels / sheets |
| elevation | `--e1` `--e2` `--e3` | hairline lift / floating / sheets |

## Type
- **Figtree** for everything (400 / 500 / 700 / 800): large x-height, open shapes, plain numerals. Atkinson Hyperlegible was tried first and dropped: its slashed zero made scores read "Bhujia Ø" and tens "1Ø".
- **Eczar** (since 21 Dec 2026; was Fraunces) for the wordmark (800), headings, the winner line, the court-card letters and the "L" on card backs (600). Rosetta drew it for Indian printing, which suits a family game from Indian breakfasts; it has no italic, so nothing is set in italics any more. Its own line metrics are very tall (room for Devanagari), so its `@font-face` trims them (`ascent-override:95%; descent-override:30%; line-gap-override:0%`) or headings clip and lines sit too far apart. `tools/make-icon.js` keeps Fraunces for the approved icon (the files stay in `fonts/` for it).

## Components
- **Buttons:** primary = ink with white text (Draw card, Throw, Play); secondary = white with outline (Take pile, New meld, Return, Help); positive = green (Place ✓ when the meld is valid, resume a room); danger = solid red for End game, outlined red text for Quit / Leave / Close room. Disabled = paper with readable grey text (#6F655B), no shadow.
- **Cards:** white, hairline border, soft shadow. Corner index (rank over suit) in the left strip, big suit bottom right. Aces show one large suit. Courts show a framed serif letter. Jokers (redrawn 15 Dec 2026) are a jester: the hat (sprite `s-JX`) in the strip with JOKER in violet, the jester (`s-JK`: hat, face, collar) in a violet court-style frame; earlier they were violet with a star. Wildcards in melds carry a violet `=7` tag; extra-deck cards an orange dot.
- **Card back:** espresso with fine diagonal lines, an inner cream frame and an italic serif "L".
- **Table:** flat warm surface with a gentle tilt (14°, flattening to 6° when crowded). Team mats are softly tinted with a solid team label.
- **Top bar:** round icon buttons, white score chips with a team dot (your team tinted).
- **Seat names:** white pills with a team dot; dark pill for whoever's turn it is.
- **Dock:** paper sheet with a hairline top; view switcher as a segmented control.
- **Settings:** list rows with real switches (label left, switch right). Toasts: dark snackbars (red for errors, green for good news). At most two at once; the same text again extends the one on screen; each stays max(2.4 s, or 4 s for errors, 1.2 s + 45 ms a letter).
- **App icon:** see Sunrise above (`tools/make-icon.js`).
- **Layout details:** the three name pills sit in one row under the top bar; the other players' face-down fans are kept in place but not drawn (cards still fly from that side); score chips are two lines (team name over score) so 3-digit scores never truncate; the All view tightens mats, piles and extra decks so an iPhone SE fits every meld.
- **Card shape:** every card is 1 : 1.4 (hand cards 1 : 1.42). `--mh` is computed once on `:root`, so any rule that changes `--mw` must also set `--mh:calc(var(--mw)*1.4)`; forgetting it stretched the piles to 1 : 2.1 in the single-mat views (fixed, guarded by `test/layout.js`).
- **Loading screen** (`#splash` in index.html, styled inline so it shows before anything else loads): the sun rises behind a fan of three cards, then the wordmark ("Limpa Canasta" since 1.1.1) and three dots; shown at least 1.1 s, fades out. 
- **Game over** (`.fin` in the results sheet): win = sun rises behind the fan, paper confetti falls once in the team/accent colours, totals count up; lose = sun sets, the fan folds, greyer sky, a kind line ("Good game. Next one is yours."); draw = sun on the horizon. Plays once per game (`UI.modal.seen`), never with reduced motion. Calm on purpose: no flashing, no coins.
- **Table motion:** cards already in melds slide (and resize) to their new place when a meld is added (same view only, at most 48 cards); a card that lands settles (scale 1.06 to 1, 180 ms); a score that changes bounces once; on a view switch the mats ease in (opacity, 260 ms).
- **Smoothness rules** (Raghav, 3 Dec 2026: "make it smooth, remove animation breaks"; measured with `tools/measure-smoothness.js`, 40 s of play at 4x CPU slowdown):
  - Every redraw rebuilds the page, so anything that animates must survive it: cards glide from where they *visually* are (the snapshot reads screen positions, mid-animation included); a view switch glides the cards (it used to fade the whole table from 25% every turn, a blink); a mat that newly appears fades in from 0; the old top card slides into the pile row.
  - Pulses (`breathe`) take `animation-delay: var(--sync12/14)`, set from one clock at each redraw, so they continue mid-beat instead of restarting.
  - Messages (`#toast`) keep their element across redraws and animate in once from code; a sheet pops only when it opens.
  - `fitMelds` reuses the last size when a mat's melds and size are unchanged (most moves).
  - Flying cards are drawn outside the table, so a clone takes the landing card's computed `font-size` and `--mw/--mh/--strip/--sw` (it used to fly with an oversized index and pips and shrink on landing: Raghav's recording, 4 Dec). No bounce on landing.
  - On a view switch, a mat that stays on screen slides to its new place and its cards glide inside it (the mat's move is subtracted from each card's), all started after every landing spot is measured; a mat's edge stops clipping while its cards glide (`.zone.settling`, until the last glide finishes).
  - Before -> after: teleporting cards 44 -> 0, freezes over 100 ms 28 -> 15, long-task time 5.5 s -> 3.2 s per 30 s, restarted pulses/messages on every move -> none.
- **Icons:** one hand-drawn stroke set in `index.html` (`#i-…` symbols), used through `<svg class="ic"><use href="#i-…"/></svg>`.

## Added for the launch (12 Dec 2026)
- Fonts are bundled in `fonts/` (Figtree variable 300-900, Eczar 600 and 800 (was Fraunces 600 and 600 italic, kept for the icon), Latin only) and declared at the top of `css/style.css`. No Google Fonts request: works offline in the store apps and sends no player's address to Google.
- New icons in `index.html`: cpu, gear, trophy, bell, mail, shield, plus, check, x, out, trash, down, doc, heart, lock, restore.
- Rank chip colours `.rank.r0` (Beginner) to `.r7` (Grandmaster), warm to deep.
- Online dot `.odot.on` (green), `.odot.busy` (in a game, amber).
- Looks: card backs Berry (default), Espresso, Indigo, Leaf, Saffron; tables Peach (default), Mint, Sky, Rose. Each is a pair of CSS variables (`--back/--back-2`, `--table/--table-2`).
- Privacy pages (`css/legal.css`) follow the same paper, ink and Eczar headings (Fraunces before 21 Dec 2026), with a dark version.

## Added 13 Dec 2026 (Ranked / Practice, duos, glitch fixes)
- **Trap:** `.screen>:where(:not(.room)){position:relative;z-index:2}` must stay inside `:where()`. Written as `.screen>*:not(.room)` it outweighed every one-class rule, so the menu's top bar (`position:absolute`) dropped into the flow and floated mid-screen on iPhones (Raghav's screenshot, 12 Dec). Any part that sets its own `position` now wins.
- Ranked / Practice is a two-way `.segs.two` (trophy on Ranked) above the skill picker; guests in a room see a plain `.matchline`. In a ranked game a trophy replaces "vs" between the scores (`.scorebar .vs.rk`).
- Duos draw two pictures overlapped (`.ava2`) where one would sit: Duos leaderboard tab, Your duos on the profile.
- ~~New game table height is `100svh` minus the bar, both pickers and Play~~ (replaced the same day, see below: the sum missed the two-line note and scrolled).
- The pinned "you" row on the leaderboard is solid and sticks to the bottom of the list (72 px up when the invite banner shows); unranked shows "–", not a rank.
- Menu bar fits 320 px phones: the chip shrinks with an ellipsis, buttons keep 42 px.
- **New game fills, never scrolls:** `.ntable` is `flex:1 1 0` (276 to 500 px) with `container-type:size`; `@container (max-height:400px)` and `(max-height:320px)` shrink the avatars (50 / 42 px), names, Person/Computer switches and the team plate. `@media (max-height:700px)` tightens the pickers on short phones. Only 320 x 568 phones still scroll a little.
- **Menu on short phones** (`max-height:700px`): smaller card fan (`zoom:.74`), wordmark and blurb. With an invite banner, `.screen.menu::after` (the 84 px spacer every other screen keeps) is off and the links row is hidden behind the banner.
- **Status bar strip `#sbar`** (in `index.html`, before `#app`): fixed, `top:0`, as tall as `env(safe-area-inset-top)`, painted with the same `--sky` gradient as the page, `z-index:8` (above screens, below sheets 50, the invite banner 60 and the offline bar 80), hidden in a game. Why: iOS 26 blurs content in a band under the status bar of a home-screen web app; a fixed element touching the top edge is meant to make WebKit use a hard edge instead. Unconfirmed on device (13 Dec). If it does not help, the fallback is to start the menu bar below the band (about safe area + 25 pt).
- **Screen background lives on `#app`** (sky gradient + faint suit pattern, 100% of the app's height) and `.screen>.room` is hidden. The `.room` layer inside a scrolling screen covered only the first screen-height, so a long Settings page showed a hard seam where it ended. The game keeps its own `.game .room`. `#sbar` paints the same two layers so it matches.
- **Looks** (`js/shop.js`): `.lookbox` white card; `.lk-prev` preview (table gradient from `--t1/--t2`, four `.lk-back` fanned with `--i`); `.looks` is `repeat(5,minmax(0,1fr))` with no scroller, so the chosen ring (`box-shadow` 4.5 px accent) is never clipped; `.lk-lock` a 20 px white badge on the swatch's corner.
- **How to play** (`howtoHTML` in `js/app.js`): `.modal.howto` is a fixed-height flex sheet (`min(88dvh,720px)`); `#howPager` scroll-snaps one `.ht-page` per width; every page opens with a 196 px `.ht-art` panel (150 px with `zoom:.8` on phones under 760 px tall) in the table gradient. Cards come from `cardHTML` with the `tc` look and no `data-cid` (so card flights ignore them); sizes via `.ht-cards` `--mw/--mh/--strip`. Points is a scoreboard (`.ht-pt`: coloured value pill, name, note). Footer `.ht-dots` grow the current dot to 22 px. The page index is `UI.modal.page`; `render()` puts the pager back on it after every redraw.

## Added 13 Dec 2026 (polish round)
- Suits: drawn, in the `index.html` sprite (`#s-S`, `#s-H`, `#s-D`, `#s-C`, 100×100 boxes), used by `suitSvg()` in cards and the menu row, and as CSS masks for the How to play bullets. Size with `font-size`; `.sg` is 0.8em, the ace 0.66em within 72% of its space.
- Pile cards: `--pw` (pile card width) sets their text (0.367) and index strip (0.417); the big Pile view only changes `--pw`.
- Motion rules and checks: [[Polish Checklist]].
- `--ink-3` (fine print, captions) is #6E4D3B since the glass redesign (30 Dec 2026): 4.5:1 even on the pinkest bottom of the sky. It was #805C47 (3.9:1 there, measured by check 15) and before that #9A735C (3.5:1 on the peach).
- Layers: screens < invite banner (45) < sheets (50) < toasts (60) < offline bar (80).
- Suit masks for CSS decorations: `--mS`, `--mH`, `--mD`, `--mC` on `:root` (same paths as the sprite). Colour a box and mask it: `background:<colour>; mask:var(--mD) center/contain no-repeat` (add `-webkit-mask`). `--suits4` is a ♠♥♣♦ strip in ink and red for the thinking dots and the room code.
- `tools/check-screens.js` also reports text under WCAG AA contrast (4.5:1, large text 3:1) against its nearest solid background, and any see-through label with an edge running under it (it samples points inside the label and compares what lies behind each, including shapes drawn by a parent's `::before`/`::after`), plus axe-core's accessibility rules when axe-core is installed.

## Store screenshots
- Look: deep raspberry radial (#C8325E→#7E1A47→#4A0F2E, as the icon) with faint rays; gold uppercase kicker (#FFD58A); cream Eczar headline, gold (no longer italic) for the key word; the screen in a dark phone frame with a 9:41 status bar and island; 3–4 playing cards and food avatars floating at the edges.
- Captures swap in a stylesheet with a 54px top safe area, so screen titles sit below the island like on a real iPhone.
- Keep decor on the frame's outer edge: it must never cover a button, score or label (check each screen after moving anything in `DECOR`).
- Seven shots: Game, Online room, New game, **Table rules** (3 v 3 with Card points on, the sheet scrolled just far enough to show the five card values), Leaderboard, Friends, Profile. The first kicker says "The team card game" (not "2 v 2").

## Promo artwork (21 Dec 2026, Raghav: "make additional assets for app store banners and all")
Same world as the screenshots: raspberry with rays, cream and gold Eczar, real phones with the app, cards and breakfast characters.
- Wide (`promoWide`): three phones fanned (menu in front, a game and New game turned behind) on one side, the words on the other: icon and gold kicker, the name on two lines, the line "Grab a partner, build melds together and outscore the other team.", and chips (4 or 6 players · Play offline · Online with friends). The words take the room the fan leaves, sized to fit both ways, and are centred on their real height (`midY`) so chips that wrap stay inside. Decor never crosses the words.
- Tall and square (`promoTall`): the words centred on top, the phones rising from the bottom edge.
- Crops: the Facebook cover keeps 14% clear at each side (phones crop it) and drops the chips; the X header puts the phones left, under the profile picture, and the words right.
- No words at all on the App Store event pictures and Play promotional content: the stores lay their own title over them.
- Promoted purchases (1024 square, no words or prices, as Apple asks): a fan of the five card backs (Supporter pack), a big chai with a biscuit (Chai tip), a breakfast spread of characters (Breakfast tip).
- The link preview is also the site's `icons/og.jpg` (og:image in `index.html`); `tools/build-www.js` leaves it out of the apps.
- Product page **Header** (3840 × 1646, 21:9, PNG only) and **Search Results** (3840 × 2560, 3:2) for iOS 27's App Store (`headerHTML`, `searchHTML`). Apple keeps only a centred safe area on phones (`PAGE_SAFE`: header 1646 × 661 at 1097, 493; search 2168 × 1030 at 836, 765), so the hero sits inside it and smaller decor fills the rest. Header: the A K Q fan with card backs behind and a pair of characters each side (one per team); search results: the game, Table rules and New game in three phones. No words: Apple asks for one clear idea, no prices, logos or links, and shows the app's name itself.

## Added 21 Dec 2026 (table rules, 3v3, micro-motion)
- New game table: felt in the table colour inside a 6 px rim of the chosen card back (`var(--back)`), a soft bevel (`::before`) and a dashed stitched line (`::after`); partner lines at half strength; the team plate in the middle is a double-bordered card. Seat chips are light (`#FFF8F1`, inset line), the computer icon in `--wild`, the person icon in the accent; names on white with a team-tinted outline.
- 6 seats: `.ntable.n6` with `.tri` (two crossing triangles in the team colours) and positions t, tl, tr, bl, br, b.
- Rules card (`.rulecard`): a place card with a mini seat-dot table (`.rc-mini`), the title (display face) and one line; amber double edge when not classic. One line on 4-inch phones.
- Table rules sheet (`.modal.house`): option cards (`.hs-opt`), steppers (`.stp`, the number bumps), going-out tiles (`.hs-tiles`: gold for pure), a switch row, "Classic" tags (`.hs-cl`).
- Micro-motion (`FX` in `js/app.js`): `.fx-thumb` (the selected pill slides from the old option, 300 ms), `fx-sw` (switch spring, diamond on the on-track), `fx-pop` (chips and steppers), `fx-in` (screen entry stagger, at most 12 items), `fx-seat` (New game seats), `.n.up`/`.n.down` (score bump). All off under `prefers-reduced-motion` and the app's Reduce motion.

## Card stock (21 Dec 2026, Raghav: "Unslop this whole app and ui")
The last section of `css/style.css` (it starts with the plan in a comment). The app read as made by a machine: soft pills everywhere, a glow under every button, an icon in front of every row, grey capital labels, italic serif. The idea now is printed card stock: what a box of playing cards and its scorepad would look like.
- Surfaces: `--stock` #FFFBF5 for panels and sheets, `--hair` (ink at 8.5%) for the rules between rows, `--e1`/`--e2` a hairline ring plus a short shadow (no blurry halos). Sheets have 24 px corners on stock.
- Buttons are card-shaped: 13 px corners (big 15, small 11), a darker pressed bottom edge (inset) instead of a coloured glow, `--grad-go` raspberry #C0264F to #A91D45; ghost buttons on stock; no circle behind a button's icon. Pickers (`.segs`) 14 px with 10 px segments.
- Lists (`.rows`): one stock panel ruled by hairlines; the leading icon on a row is hidden (`.rows .row>.ic:first-child`), the words carry it. The leaderboard (`.lboard`) and friends (`.flist`) are one ruled panel each; your own row has an accent bar.
- Section headings (`.soc .sh`, `.modal h3`, How to play's `h4`): Eczar 600, 18 px, sentence case, with a small suit before them that turns ♠ ♥ ♣ ♦ down the page (masks `--mS` `--mH` `--mC` `--mD`).
- Profile numbers (`.stats4`) are one scorepad strip, the figures in Eczar 800.
- Copy: no tagline under the menu's wordmark, no note that repeats its row's label ("Draw timer (60 s)", not a note saying 60 seconds).
- Screens with a back action use the standard top bar (`.topbar`: back arrow, title, spacer), Join included.

## Dark mode (22 Dec 2026, Raghav: "also add a dark mode")
- **Choice:** Settings > Appearance: Light, Dark or Automatic (the default: follows the phone, and switches live when the phone does). Saved as `limpa.theme`. `index.html` sets `<html data-theme>` before the first frame; `Theme` in `js/app.js` keeps it current.
- **Tokens:** `:root[data-theme=dark]` near the top of `css/style.css` redefines the colour tokens: warm browns for paper, surfaces and felt (`--paper #1F140F`, `--surface #33231C`, `--stock #2E1F18`, `--table #4A2B1D → #2C1911`), light ink (`--ink #F7EADF`), brighter accent and team colours. Rules use tokens, not written-in colours: `--cream`/`--cream-2` (the cream panels), `--hi-rgb` (the white glass layers, as `rgba(var(--hi-rgb),a)`), `--sh-rgb` (shadows), `--stock-rgb`. **A new rule must use these, or it stays light at night.** The few colours that can't be tokens are in the "dark: what tokens don't cover" block at the end.
- **Cards stay paper** (a little dimmer, `#F4ECE3`), so they read as real cards on the dark felt. Table Looks each have a night felt (`d` in `js/shop.js` TABLES).
- **The sun at night:** the glow behind the menu's cards (`.fan3::before`) and the loading screen's sun are rose at night (`#E8608A` fading to plum), not the morning's beige and apricot: Raghav, 31 Dec 2026, "The dark mode has a beige glow in the background". The rose matches "Canasta" in the night wordmark and the night pools.
- **Launch:** the store app's launch screen and web view stay peach (`#FFE3C4`); the loading screen opens in that colour and a night sky fades in, so there's no hard cut. A dark launch screen would need new splash images (Open Items 30).
- **Status bar:** `@capacitor/status-bar` gives light text on the dark app in the store apps; the browser bar follows `theme-color`. `color-scheme` is "dark" only when ours is, so Chrome's forced dark never applies.
- **Checks:** `node tools/check-screens.js --dark` runs every layout and contrast check on a phone in dark mode; `node test/theme.js` covers the switch.

## Glass (30 Dec 2026, Raghav: "Do a liquid glass redesign and merge")
The last section of `css/style.css` (its plan is the comment at its top). The controls are panes of clear glass lying over the morning table: they blur and brighten what is under them, catch a line of light along their top edge and float on a soft shadow. The things on the table stay solid: playing cards, the felt, the seat chips on New game's table, pictures.
- **Recipe (tokens):** a tint (`--gl` .34 clear glass for buttons and chips, `--gl-2` .62 for panes with fine print, `--gl-3` .86 for bars, tips and sheets; by night .58 / .74 / .94) + `--gl-spec` (the light caught in a pane's top-left corner, on clear glass and panes but not in sheets or the game) + `--gl-fx` (`blur(22px) saturate(180%)`) + `--gl-e` (= `--gl-edge`, the light rim, a soft glow inside the top edge and a bright line on the bottom edge, + `--gl-sh`, a hairline and the floating shadow). Night has its own values (warm brown tint, a dim warm rim). `--gl-sheen` is the light on tinted glass (raspberry, green, ink); `--gl-lens` the chosen part of a picker.
- **Shapes:** capsules for everything you press (buttons, pickers, chips, the game's top bar), round icon buttons, panes with 22 px corners, sheets 30 px (the card-stock corners of 21 Dec are replaced).
- **Sky:** the same morning gradient and suits, plus three soft pools of light (`--pools`: apricot left, rose right, lilac at the bottom; rose, plum and violet at night: the night's left pool was ember until 31 Dec, which turned brown on the dark sky). Their colours are light, so they tint the sky without darkening it. The top band has no pool, so `#sbar` still matches.
- **Where glass is:** the menu bar's chip and icons, back buttons, ghost buttons, pickers (`.segs` is a glass groove, the chosen part a dark glass lens: dark so the choice reads at a glance), chips, lists and panes (`.rows`, leaderboard, friends, profile numbers, codes, rules card), the first-game tip, the invite banner, inputs, the game's top bar, view switcher, hint, name pills (nearly solid, the table's edge runs under them), the dock (the hand lies on a glass pane), toasts (dark glass) and sheets.
- **What blurs:** bars, buttons, pickers, the invite banner, the pinned leaderboard row and sheets: things that something moves under. In a game only the top bar and the view switcher blur; the name pills, the hint and the first-game tip are solid panes in the glass colour with the glass rim (a see-through plate would show the table's lines under its words). Lists and panes inside a scrolling screen, the dock and its buttons are thick tinted glass without a blur: a blur would barely show there, and it costs frames (`tools/measure-smoothness.js`: 4.4% of frames dropped with a blur on all of them, 3.2% before the glass, the same as before with only the two). Panes in a scrolling list would also redraw their blur on every scroll frame on Android phones.
- **Sheets:** the page dims behind (`.ov` no longer blurs) and the sheet is thick glass with a 30 px blur. A pane inside a sheet is a plain lighter tint (`--pane-in`), never blur inside a blur.
- **When glass can't be:** with the phone's "reduce transparency" (`prefers-reduced-transparency`), or a browser without `backdrop-filter`, every tint is near solid (.97) and nothing blurs, sheets and toasts included (their blurs are tokens too: `--gl-fx-sheet`, `--gl-fx-toast`). Rims, pickers' grooves and the hud's round buttons use `--gl-ring`, `--gl-top` and `--gl-btn`, which are dimmer at night.
- **Colours fixed with it (check 15):** `--ink-3` is #6E4D3B by day (#805C47 was 3.9:1 on the pinkest bottom of the sky); the Gold rank chip is darker (white was 4.2:1); green buttons are darker under the sheen; "Canasta" in the wordmark is #E0577F at night (the card-back raspberry was 2:1); the invite banner's shadow is lighter (it shaded the list above it).
- **Check 15** in `tools/check-screens.js`: words over glass, a gradient or the bare sky can't be judged from CSS colours (check 7 skips them), so it hides every word, takes a picture and compares each word's colour with the pixels really under it (the least readable 5% count; covered words, words cut off with "…" and disabled controls are left out). Check 11 counts thick frosted glass (blur ≥ 16 px, tint ≥ .85) as solid.

