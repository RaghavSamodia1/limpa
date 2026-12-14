# UX decisions and why
| Decision | Why |
|---|---|
| 3D tilted table (now gentle, 14°), one light theme | Started from Raghav's reference screenshot; redesigned 5 Nov 2026 to be modern and less casino, one theme only ([[Design System]]) |
| Player avatars removed from the table, names only | Tester: logos in the way, and a 3-player version is planned |
| Staged 3-step turns were **dropped** | Testers: too many steps, and Throw jumped to the pile then needed a second tap. Now one play step |
| Default view per stage (Pile / Your melds / All) | The whole table at once shrank everything ("worse, everything smaller") |
| Centre stack count visible | Tester asked for it, despite the earlier "remove all numbers" request |
| No instruction panel | Raghav: remove it, reduce text |
| Suggestions off unless "New player help" | Tester: remove suggestions unless someone is new |
| Wildcards auto-placed | Raghav: stop asking where to put the Joker |
| Extra-deck reminder shown until an extra-deck card is melded | Players forgot to use it |
| Idle button row shows "X is thinking…" | Wasted space complaint |
| Hand cards glide (FLIP), no whole-table fade | "Animation not smooth, cards snapping" |
| Card flights start on the next frame and ease in from rest (.3,.2,.2,1, 400 ms) | "Card played to the middle is very choppy" (jump then creep) |
| Install button + PWA | Raghav wants it on the home screen |

## Principles from Raghav
Big, simple, older-player friendly. Minimal text. Use the space. Don't regress size: check screenshots at 390x844 and 393x852 before claiming a layout is better.

## Open design questions
Portrait vs landscape; screen-reader description of the 3D table; 3-player mode (see [[Open Items]]).
| Wildcards always auto-place, even when dragged (drop spot ignored) | Raghav: "cards should auto place, I shouldn't tell where in the meld it goes"; a drag to a slightly wrong spot was refused (2♥ onto 5♥4♥3♥★A♥) |
| Meld cards between 32 and 80 px (28 px in All) | Raghav: cards started too big (one meld ballooned to ~150 px and overflowed) then got too small |
| New game is a table: four seats around a felt, partners across, each seat a big picture button, a name field and a Person/Computer switch; one skill picker; Play pinned at the bottom | Raghav, 12 Dec: "make this screen better" (sent a screenshot of the old list of rows). The table shows who partners whom at a glance |
| Accounts are optional; signing in is one email, one 6-digit code, then a name and picture | Play must never wait on a sign in; codes work inside the store apps with no web redirect and no password to forget |
| Accounts are 18+; anyone can play without one | India's DPDP Act needs verifiable parental consent for under-18s; no account = no personal data leaves the phone |
| Rank titles are breakfasts (Toast up to Grand Thali), with the Elo number beside them; "new" until 5 rated games | Chess-style rating as Raghav asked, in the game's own voice; the number for players who care |
| The menu's top bar: your chip (picture, name, rank), then Leaderboard, Friends (with a count of requests and invites) and Settings | One place for everything account-related, out of the way of the two Play buttons |
| A friend's invite shows as a banner at the bottom with Join, gone after 45 s; never over a game, the friends screen or a room | Quick invites without covering the top bar or interrupting a game |
| Every game is Ranked or Practice, picked on New game (and by the host in a room; guests see which). Ranked: rated, no move help (Help button and suggestions off), leaving part way or a new deal counts as a loss, switching a seat to the computer turns it into practice. Practice: never rated, help allowed. Ranked is the default once signed in | Raghav, 12 Dec: "add option to play ranked, practice matches". Practising must never cost rating, and a rated game must be your own play |
| Against the computer, Ranked needs an account and exactly one person at the table; signed out, Ranked takes you to sign in and brings you back with Ranked picked | Two people on one phone cannot be checked, and a rating needs an account |
| No headings over the New game pickers; the note under each says what it is ("Computer: plans turns ahead"). The table shrinks to leave room | With the Ranked / Practice switch added, the skill picker hid under the Play bar on an iPhone 15 |
| Duos: two friends on the same team in a ranked online game, both signed in, get a pair rating of their own, apart from each player's. Leaderboard has a third tab, Duos; the profile lists Your duos; the result shows the duo's change under yours | Raghav, 12 Dec: "also have duo/team ranking". A pair that plays together is a team worth ranking; teams that change every game are not |
| Looks (card back, table colour) live in Settings; locked ones show a lock and say where to get them | The Supporter pack is looks only, so the game is the same for everyone |
| New game and the menu never scroll on a phone 360 x 640 or bigger. New game: the table takes whatever height is left after the bar, both pickers and Play, and its seats get smaller when that is short. Menu: while a friend's invite shows, the banner covers the two small links (Have a code? / How to play) instead of pushing the page into a scroll | Raghav, 13 Dec: "make sure there is no scroll on this screen". A scrolled screen hides its title under the status bar, and the invite only lasts 45 s |
| Two or more people on one phone: the note under Ranked / Practice says "N people sharing this phone: practice only." on one line; the old "pass it on" line under Play is dropped while that note shows | One clear line instead of two notes saying the same thing |
| Settings row notes fit one line on a 360 px phone ("Your rating and friends go too", "Bought the pack before? Get it back") | Raghav, 13 Dec: "the content is 2 lines of text make it one line" |
| No game recording: no switch, no Send games; old records are cleared from phones | Raghav, 13 Dec: "record games and share is no longer needed". Less to explain in the privacy policy, nothing personal-looking kept on the phone |
| Looks: a preview of your card back fanned on your table colour, then two swatch rows on one 5-column grid with the chosen name on the right; locked swatches carry a small lock badge; same white card as the other Settings groups | Raghav, 13 Dec: "looks is wierd rn". Seeing the pair together is the point of choosing them |
| How to play is a sheet of swipeable pages: six with a picture panel drawn from the game's own cards and 3 or 4 short lines each (teams, a turn, melds, wildcards, points, extra deck and going out), then every rule as text. Back · dots · Next, arrow keys, swipe; your page survives the table redrawing under it | Raghav, 13 Dec: "make a better how to play currently its just text". Pictures teach the shapes of melds faster than words; the text page keeps every detail for reference |
| Quit, Leave (guest), Close room (host) and New deal ask first while a game is on: what happens ("can't be picked up again", "the computer plays your seat", "ends for everyone in room N", "new cards are dealt"), plus a red line in a ranked game that it counts as a loss. Keep playing is the main button and goes straight back to the table. A finished game quits at once | Raghav, 13 Dec: "Add warning before quitting". One stray tap shouldn't end a game, or cost rating |
| A move that sends a card and changes the view plays in two beats: the card lands (about 0.4 s), then the table switches view; mats that leave fade out, mats that arrive fade in a beat later | Raghav, 13 Dec: "animation is not so nice still"; frames showed the card, the pile and both mats all moving at once |
| Card suits are drawn shapes, the same on every phone; typed suits stay only in running text | Raghav, 13 Dec screenshot: the iPhone heart spilled off the pile card |
| Results: Play again across the top, Main menu and View table side by side; on phones up to 760 pt tall the score table tightens and the buttons stay pinned at the bottom of the sheet | Audit 13 Dec: on an iPhone SE the buttons sat 30 pt below the fold, on 360 x 640 Androids 100 pt |
| Sheets fade and drop 16 px over 160 ms when they close (they vanished in one frame); the friend-invite banner sits under open sheets and shows again when they close | Animation guidelines: exits short, nothing pops; the banner covered sheet buttons on short phones |
| Every suit is drawn, typed suits only in running text: team emblems, score chips, mat labels, sheet headings, the room code, the thinking dots | The phone's own suit glyphs differ in size and colour (one iPhone showed a red emoji heart in the room code) |
| Online room: back button top left (as on New game) that asks first once someone has joined; Start pinned at the bottom; Invite · WhatsApp · copy icon on one row; same skill picker as New game | Audit 13 Dec: the host had to scroll 114 pt on an iPhone to reach Start, and the room used an older skill picker |
| Drag and drop has no jumps: the card lifts from its slot to above the finger (140 ms), a move flies it on from where it was let go, a refused move or a drop on empty table brings it back to its slot (200 ms, ease-out) | Frames 13 Dec: the card restarted from the hand on every drop, and a missed drop blinked back |
| Anything that sits on a drawn line or edge is solid, not see-through (New game name plates, team card, Person chip; in game the player pills and the Extra deck tab; How to play's seat labels) | Raghav, 13 Dec screenshot: the partner line showed through the names |
| Nothing under 11 px; a note that explains a number goes under it at 12 px | Audit 13 Dec: the results penalty reason was 10 px in brackets beside the points |
| Every sheet is a dialog: named by its title, takes focus, the screen behind is inert, Escape closes it | Accessibility audit 14 Dec (axe-core): sheets were plain boxes, so screen readers read the game behind them |
| The results table leaves out rows where both teams have 0 (impure melds, Timpas, going-out bonus, penalties); pure melds, meld points and the total always show | Audit 14 Dec: on 375 x 667 the total, the number that matters, sat under Play again |
| "Connection lost" is a red pill over the score, not a bar across the top | Audit 14 Dec: the bar covered the menu button, which a guest needs to leave |
| Sets are named in words: "Set of aces", "set of kings" | Audit 14 Dec: "Set of As" read as the word "as" |
| An empty list says what to do next, with the button for it ("Add friends to see how your ratings compare" + Add friends), not just "nothing here" | Audit 14 Dec: a new player's Friends leaderboard said "No rated games among your friends yet" when they had no friends at all |
| Every tappable thing reacts to a press: buttons and chips press in (scale .94–.97), list rows tint, text links fade | Audit 14 Dec: the tap highlight is off app-wide, so rows and links gave no sign a tap landed |
| Floating controls never cover content for good: a mat leaves room at the bottom for the view switcher (and the hints that push it up), so its last row fits above it or scrolls clear | Audit 14 Dec: on a crowded mat with the extra-deck hint showing, the bottom row of melds sat under the switcher and could not be scrolled out |
| Every text field has a working Enter key: it presses the field's button (data-enter), moves on (data-next) or closes the keyboard; names never autocorrect | Audit 14 Dec: only the room code reacted to Go, and iOS autocorrect could rewrite player names |
| A setting that cannot apply right now is shown off and greyed with the reason ("Off in ranked games"), not hidden and not left working-looking | Audit 14 Dec: in a ranked game the New player help switch could be flipped but changed nothing |
| A mat's colour and edge belong to a layer that never scrolls (`.zonewrap::before`); the scroller (`.zone`) is clear and draws only cards | Raghav 14 Dec: on iPhone the scrolling mat was drawn over its own team label and extra-deck tab, so its edge line crossed the team name. Safari ignores z-index inside the tilted 3D table |
| The deck-to-pile arrow sits in the gap between the two piles, solid, and touches neither | Raghav 14 Dec: it reached over the empty "Drop to throw" slot, and the slot's edge showed through the see-through arrow |
| The Joker uses the other cards' layout: a drawn star where the rank goes, JOKER under it, a big star where the suit goes | Raghav 14 Dec: on iPhone the typed ★ stars came out huge and covered the word JOKER |
