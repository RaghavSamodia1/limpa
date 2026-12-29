# Computer players (`js/engine.js`)
Levels: **easy** (original), **smart** (heuristic, params in `CFG.smart`, per-seat override `seat.params`), **expert** = smart + search: whole-turn plans and pile-or-draw played to the end of the game on imagined deals (`planTurn`, `searchDraw`, `determinize`, `playOut`; see Planning Expert below).

## History and lessons
- Early tuning was invalid because `createGame` ignored seat `params`; fixed, experiments redone.
- A learned value function played worse than heuristics and was removed.
- No 777/888 sets (except edge ranks or late game): `setMode`.
- Worker scripts must end with `process.exit(0)` after writing results, or they fall into the master code (fork bomb once).

## The "plays for impure and waits for the stack to end" problem (Nov 2026)
Measured: smart/expert completed about 4 impure vs 1 pure meld per game; in stack-ended games 51 of 106 team-ends lacked a pure meld, 30 had an unclaimed or forfeited deck; hands were nearly empty (about 2 cards). Fix (PR 11):
- `pureFirst`: until the team has a completed pure meld, no wildcard into pure runs, no new wildcard melds (until the game is nearly over).
- `findGoOut`: depth-first search for a meld sequence that empties a small hand.
- Heavier run-building keep weights (`adjW 26, gapW 15, outsW 9`).
- Result: 54% decisive win rate vs old smart (2000 games), going-out share about 51% to about 65% for the new side. Expert level with old Expert (160 games).
- Teams that never claim their extra deck: addressed for every level (Open Items 3, 15 Dec 2026).

## Team-aware Expert (Nov 2026, Raghav: "team player, remembers who picked what, gauges likely hands")
- **Own memory per player** (`state.minds[seat]`, updated in `apply` via `witness`, copy-on-write so state copies share it; Raghav asked that each computer have its own memory). A computer reads only its own mind; phones in online games receive only their own. Contents: `known` = cards seen going into a hand with the face-up pile (dropped when melded/thrown), `passed` = top cards a player declined, `threw`, `took`, `lastPlay` (turn of each player's latest meld step). Melds carry `lt` (turn last changed). Only public information; `test/bot-memory.js` proves memory is exact and that hand reading never depends on hidden cards.
- **Hand reading** `beliefs(state, seat)`: for each other player, P(holds a card type). Known pickups are certain; hidden cards share out by hand size, lowered for cards their play argues against: would have added it to their team's meld after a turn (x0.15), passed top card's neighbours (x0.75), thrown card's neighbours (x0.55), signals older than 16 turns ignored. Weights fitted on self-play: Brier 0.0694 (no memory) -> 0.054.
- **Throws** (`useChance`): chance the next player (always an opponent) can use the card to take the whole pile (fits their melds, or two of their likely cards make a meld with it), weighted by pile size, plus a penalty for finishing one of their 6-card melds. Weights `dangerUse 45, dangerPile .4, dangerDone 30`.
- **Partner**: outs = copies not likely in an opponent's hand, plus cards the partner is known to hold (they can add them to team melds). Same for "wait for the natural card" decisions.
- **Deck claim drive** (`findGoOut(...,'claim')`): while the extra deck is unclaimed, search for melds that empty the hand (never spoiling a pure meld).
- Enabled for Expert by default (`team`, `claim` flags). Since 15 Dec 2026 Smart has `claim` too (not `team`), and Easy runs the same claim search on about half its turns (`(turnNo + seat) % 2`, so a plan is never dropped midway; off with seat params `{claim: 0}`). Measured with `test/bot-eval.js` (now also prints "extra deck never claimed per 100 games"): Smart+claim vs Smart 54.8% decisive (1600 games), decks never claimed 31 to 17; new Easy vs old Easy 60.9% (2400), 47 to 24; Smart vs Easy 75.5% decisive, 75.9% before (800), so the levels keep their distance.
- Results, smart heuristic with the flags vs without (2400 games): team+claim 55.1% decisive, +51 a game; team alone 52.8%; claim alone 52.5%. Throw caution tuned on 3200-game runs (flat optimum; less caution, `dangerUse 15`, loses 45%).
- **New Expert vs today's Expert** (stand-in: same engine, no memory/team play, 2 imagined deals per throw), 480 games: **59.3% decisive, +79 a game.** New Expert vs Smart-with-team-play (160 games): 54%.
- The old lookahead got only 1-2 imagined deals per throw in 300 ms (noise). Engine copies are now 4x faster, so 300 ms buys about 6-7 deals per throw on a fast machine.
- **Thinking time** (Raghav: "computer need not be this fast"): 20 imagined deals per throw vs 6 won 58.1% of decisive games (240 games, +53 a game). The Expert now thinks about 1.5 s per throw in a Web Worker (`js/bot-worker.js`, `BOT_THINK_MS` in app.js), so the screen never freezes; opened as a local file it falls back to 0.3 s on the page thread.
- **Counting** (Raghav: track the stack and hand sizes, gauge the effect): already used. Hand sizes set each player's share in the hand estimates, the stack sets urgency, the pile size sets throw caution, and lookahead deals use the exact counts (simulated games end when the real stack would). Four extra count rules were tested vs team+claim on 3200 games and dropped: take the pile when stuck with <=3 cards (50.4%), keep 3 cards while the team can't go out (50.5%), value pure-run cards more (51.1%), rush to claim the deck before the stack runs out (47.8%, and 43.6% when aggressive).
- Measured stuck problem: in about 17% of turns a player sits on <=2 cards unable to go out, 74% of those for lack of a pure meld; 15 in 100 team-games lose the deck when the stack runs out.
- Tried and dropped (no measurable gain): pickup-vs-draw lookahead (changes how often it takes the pile, same win rate), only overruling the plain choice on clear evidence, more weight on score margin in the lookahead, a "race" mode when opponents are about to go out (49-50%).

## Planning Expert (Nov 2026, Raghav: "still dumb... plan strategies like chess bots, not turn by turn")
How chess engines work: search ahead + judge positions, as many positions per second as possible. Cards are hidden, so the Expert uses the card-game version (determinized search, as in strong bridge/skat programs): deal the unseen cards out many plausible ways (weighted by hand reading), play every option to the **end of the game** on the same deals, keep the best.
- **Whole-turn plans** (`turnPlans`, `planTurn`): the Smart line of melds, the same line stopped early (keep melds in hand), the line without wildcard melds, each with its best few throws (`planThrows 4`, `planThrowsAlt 2`). The chosen plan is kept in `state.finishPlan` and played step by step (re-thought if the table changed).
- **Take the pile or draw** (`searchDraw`): both played out (`planDrawMs` = 60% of the plan time).
- **Successive halving** (`searchOptions`): after 4 deals the worse half of the options is dropped, then after 8, 16... so the time goes to close calls.
- **3x faster simulations** (61 -> about 180 games a second on one core): melds keep one object shape (a `delete` had pushed them into V8's slow mode, copies took 31% of the time), card counts in a typed array, `addOne` quick fit check (equal to `checkAdd` on 5.8M cases), cached seat settings, the game log shared between copies.
- **Several cores** (`js/bot-worker.js`, `Brain` in app.js): one thread `prepare`s the options, all threads `runLines` on their own deals, `pickLine` pools the totals (best average among options played at least half as often as the most-played). Up to 4 threads (cores - 1). Think time 1.2 s per plan + 0.7 s for pile-or-draw.
- **Results** (240 games each, same think time per decision, old = previous Expert with the new speed-ups):
  - plans only vs old: 55.8% decisive, +40 a game.
  - plans + pile-or-draw search vs old: 68.7%, +120.
  - shipped settings vs old: **74.2% decisive, +133 a game**. Takes 41 pile cards a game vs 24: the search finds the pickups that pay off (the earlier test of a pickup lookahead had too few deals to see it).
- **Found in Raghav's first recorded games (10 Nov):** the Expert took the pile and put it straight back in 41 of 75 pickups (the pile-or-draw search compared two identical outcomes and noise picked). Fixed: the search only runs when the top card can be used. Re-measured vs the pre-planning Expert: 64.4% decisive, +98 a game (240 games); the three runs so far (68.7, 74.2, 64.4) are within noise of each other, so call it about two in three.
- Smart's simple pile rule was re-tuned and is flat (`pilePayoff 0`: 50.3%, `pickTier 7`: 50.4%, `pickTier 5`: 48.7%, 2400 games each): the gain comes from searching, not from a better rule.
- Tried and left off (`planLoose`): a bold plan line that spends wildcards on melds where the cautious rules wait. 49.5% decisive, -7 a game (320 games): no gain, so the cautious rules already cover it.
- Tried and left off (Raghav, 10 Nov: "gauge what they must be hoarding"), both in `beliefs` behind params:
  - **Hoarding read** (`infHold`): cards that go with what a player took from the pile and still holds (same suit next door, same rank) made more likely. Hand-guess error (Brier) 0.06103 -> 0.06093 on self-play, 0.07241 -> 0.07228 on the people in the 5 recorded games: next to nothing. In play 49.0% (1.5) and 48.7% (2.2) over 3200 games.
  - **Long hold** (`infSit`, uses the new `lastMeld` memory): a big hand and no meld for many turns means wildcards are more likely. No change in accuracy, 49.9% in play.
  - Why: the certain part (the exact cards taken and kept) is already used, and what is left over is weak. Reading one person's habits needs many more recorded games.
  - Measure with the Brier script idea: replay `records/*.txt`, compare `beliefs().has()` with the real hands of the human seats.
- **Thinking during the human's turn (pondering), looked at 15 Dec 2026 and not done:** every computer's next decision waits on the card the human throws, which the Expert can't see, so work done in advance would mostly be thrown away. Measured wait between your turns against three Experts (browser, 3 threads): 6.3 to 9.9 s, of which about 5 to 6 s is the Experts thinking (1.2 s per turn plan, 0.75 s per pile-or-draw).
- **Stopping the search early, tried 15 Dec 2026 and left off** (`stopZ`/`stopMin` params, 0 = off): stop when the leading option beats the runner-up on the same deals by more than chance (paired test, every deal after 12). On 160 real Expert decisions, each also searched 4x longer as the reference: the full think 1055 ms, regret 0.094, same choice as the reference 50%; stopZ 2: 806 ms, 0.082, 51%; 2.5: 931 ms; 3: 991 ms (`scratchpad` script, not kept). Only 10-25% quicker, because most decisions are not clear before time is up, and quality can't be told apart. What it shows: the full think agrees with a 4x longer one only 41% of the time on turn plans, so more thinking (or a better evaluation) still buys strength.
- Ideas not done yet: a learned position value so simulations can stop early (AlphaZero-style); more plan shapes (e.g. holding a wildcard for a later pure meld).

## Wildcards and pure melds (Raghav, 10 Nov 2026)
Raghav: "it places a joker whenever we are making a pure... with six aces down it adds the joker without checking whether the aces are all used. There has to be a very solid reason. And on 5-4-3 of spades plus the 2 of spades it adds another joker: never do that."
- Old rule: a wildcard could always *finish* a 6-card pure meld (and join a long one after the early game).
- New rule (`wildStrict`, in `smartMeldMoves`, so Smart, Expert, the Expert's plans and its simulations all follow it): a wildcard goes into a meld that is still pure only when
  1. the natural cards that could still fit are gone (`wildDead`: fewer than 0.35 expected copies left, counting what is seen and, for the Expert, what opponents likely hold), or
  2. the game is nearly over (`wildLateU .88`, about 4 cards left in the centre), or
  3. it is part of a plan that claims the extra deck or goes out (`findGoOut`, unchanged).
- Also: the pile-or-draw search no longer takes the pile when the only use for the top card would break a pure meld (`pickTier`).
- Results, Smart with team play, 3200 games each: new rule vs old **56.7% decisive, +39 a game** (pure melds 1.3 a game vs 1.2... and more games won by going out). Later cutoff (`.95`): 50.2% vs the new rule (no better). Without the "one pure already banked, slim chance left" exception: 51.8%, so the exception was dropped (`wildSlim 0`).
- `test/wild-rule.js` (runs before every deploy): six aces with aces still unseen: Joker stays in hand; aces dead or stack nearly out: Smart finishes the meld; 5-4-3-2 of spades: no second wildcard.

## One long meld, not two short ones (Raghav, 11 Nov 2026)
Screenshot: Raghav melded 8-7-6 of clubs; his partner (Expert) held 10-9-8 of clubs and opened a second clubs run instead of adding the 9 and 10. Cause: a new 3-card meld scored 96 in `smartMeldMoves`, adding one card to a 3-card meld 68.
- `joinFirst`: a new meld is not opened when any of its natural cards fits a team meld that is not complete yet; the cards are added instead (the adds are already in the move list).
- Result, Smart with team play, 3200 games: **53.1% decisive, +22 a game**. The same rule for wildcard melds (`joinWild`): 50.2%, left off.
- Also measured at Expert level for the wildcard rule of #20: 52.9% decisive, +25 a game (240 games).
- `test/wild-rule.js` now also sets up this exact position.

## Habit audit (Raghav, 11 Nov 2026: "find more such behavior")
`node tools/audit-bots.js 300 smart '{"team":1,"claim":1}' ex` plays computer-only games and counts moves a human partner would call wrong, with examples. Run it after any rule change. Found and fixed (each measured, Smart with team play, 3200 games vs the same without it):
- **Added to a finished meld a card an unfinished meld needed** (0.68 a game -> 0.18): the score grew with meld length, so a finished 8-card run beat a 4-card set. `doneLast`: a finished meld takes a card last (a pure run of 10+ may still grow toward a Timpa). 50.9%.
- **Spent a wildcard on a spot whose natural card was in the same hand** (e.g. 6-5-4 of hearts + a 2 while holding the 3): `wildOwn` in `findWildMelds`. 50.2% (rare).
- **Opened a wildcard meld whose natural cards fit a team meld** (`joinWild`, the wildcard twin of `joinFirst`). 50.2% alone.
- The three together: 52.1%.
- **Fed the other team while holding a useless safe card** (0.37 a game -> 0.07): throw caution doubled, `dangerUse 45 -> 90` (52.1%; 65: 51.5%; 130: 49.4% vs 90, too timid).
- Go-out / claim plans (`findGoOut`) also try unfinished melds first.
- **All of the above with `joinFirst` vs none: 55.5% decisive, +42 a game.** At Expert level: 54.4% decisive, +54 a game (240 games).
Looked wrong but is right or forced (left alone): throwing a card that fits your own meld with 2 cards left when the team may not empty the hand; keeping a card that "fits" only by shifting a 2 into a wildcard spot (it would spoil a pure meld); a second run in a suit far from the first (A-K-Q beside 7-6-5); wildcard melds made to use the top card of a pile worth taking.
Still open: 17% of throws fit some opponent meld (mostly no safe card left; a smarter choice of *which* meld to feed is possible); 0.8 team-games in 2 end with no pure meld; 0.4 never claim the extra deck.

## Friend's report (Timci, via Raghav, 29 Nov 2026)
"10-9-8 was down but Munnu opened 7-6-5; K-Q-J-10 was down, it opened 9-8-7. Never picks up a Joker from the pile. Sometimes it feels rigged, like it knows the next card. If 4-5-2 is open it adds a Joker to it."
- **Never takes a Joker from the pile: a bug.** `findUseFor` paired a wildcard top card only with other wildcards, so it found no use and the pile was left. Measured: a wildcard on top was taken 14% of the time (natural cards 31%) although it was usable 89% of the time. Fixed (`wildPick`): it pairs with any two natural cards. Now taken 77%. 51.3% decisive vs before.
- **Opens a run beside one it could extend.** `joinFirst` (#21) covered ordinary melds; the rest came from (a) using the top card after taking the pile (a new pure run ranked above adding the card to a run) and (b) go-out / claim plans, which tried the biggest new meld first. Fixed: `splitPen 4` (a new run whose natural cards fit a same-suit unfinished run ranks lower) and `orderSteps` / `outOrder` (plans try natural cards onto unfinished melds first, then new melds that don't split a run, wildcard melds and finished melds after, spoiling a pure meld last). Some splits looked forced by the rule that the top card must be used first (e.g. top 5 with 7-6 in hand beside 10-9-8); `pileJoin` (15 Dec 2026, below) removed those. Together 51.6%.
- **Joker onto a pure meld with no show on:** the commonest remaining case was a plan to empty the hand early just to claim the extra deck (0.8 a game). `claimPureU .75`: such a plan may only spoil a pure meld in the last quarter of the game. 51.0% (never: 48.5%, after half-way: 49.4%).
- All four at Expert level vs without: 51.6% decisive, +13 a game (240 games): the same small edge, so they cost nothing and fix what people see.
- **Rigged? No.** `test/no-peek.js` (runs before every deploy): for 240+ positions it reshuffles everything the player can't see (centre stack order, other hands, extra decks) and checks Smart and Expert make exactly the same move with the same random numbers. A planted cheat ("draw when a Joker is next") fails it at once. `determinize` now sorts the unseen pool before shuffling so its deals depend only on what the player knows. Likely cause of the feeling: the Joker bug left obvious piles.

## A wildcard onto a meld that already has a 2 (Raghav, 4 Dec 2026)
"In a meld if there is already a 2, try and avoid an additional Joker; add a level of hesitation" (also the friend's "4-5-2 + Joker"). In 5-4-2(=3) the engine lets a Joker take the 3 and makes the 2 natural: the meld grows by one card and stays impure, so a Joker is spent for one card. `smartMeldMoves` counted it as an ordinary add (only pure melds were guarded).
- `wild2`: a wildcard goes onto a meld holding any 2 only to finish it (7 cards) or late (`wild2U .85`), and ranks 40 lower; using a wildcard taken from the pile tries other uses first (tier +3); go-out / claim plans try it after everything but spoiling a pure meld.
- Ordinary-play cases 0.30 a game -> 0. Smart with team play, 3200 games: 51.3% decisive vs without. Expert level: 55.6% decisive, +37 a game (240 games).
- `test/wild-rule.js`: 7-2(=6)-5-4-3 of clubs early on, a Joker in hand: it stays in hand (Smart and Expert).
- Not a deck change: Jokers stay 4 (a misread "reduce Jokers to 2" was built and reverted before shipping).

## Guarding pure melds, reading the partner (Raghav, 29 Dec 2026)
Raghav: "There are a lot of complain that the computer adds a joker to pure", "And it adds joker when a meld already has a 2", "The computer should be able to judge whether the human is hoarding the cards or trying to pick up extra deck or go out".
- Measured first (all-computer games, `smartMeldMoves` and plans): a wildcard went into a pure meld about **1.0 (Smart) / 1.1 (Expert) times a game in ordinary play**, plus 0.2 in turns that went out and 0.1 in turns that claimed the deck. Of the ordinary ones: 3 in 4 while the team had **no pure meld finished yet**, half didn't finish the meld, and half of those melds **never reached 7 cards**. Easy only did it in deck-claiming plans. A wildcard onto a meld holding a 2 (a natural 2 it spoils, or the meld's own wildcard 2): 0.13 a game for Smart.
- Root cause for the partner complaint: the Expert's hand reading assumed a player "would have added that by now" to a team meld (`infMeld`), so a natural card a human partner was holding on purpose counted as gone, and the Joker went in.
- New rules (`pureGuard`, `twoGuard`, `mateRead`, all on, in "guarding pure melds" in `js/engine.js`). Outside a plan that goes out this turn:
  - a wildcard goes into a pure meld only to **finish** it, only once the team has a **pure meld finished** (or in the last turns, `guardLateU .95`), only with the natural cards gone, and never while a **teammate is down to 4 cards or fewer** (emptying the hand for the extra deck, or about to go out);
  - **never a wildcard onto a meld that holds a 2**, even to finish it (any level, the pile's card and deck-claiming plans included);
  - the pile's top card never spoils a pure meld (the pile goes back instead), and a deck-claiming plan spoils one only once the team has a pure meld and the partner isn't close to emptying the hand;
  - hand reading: "would have played it by now" is not assumed of a **human** (they hold cards on purpose) or of anyone keeping a **big hand** (9+ of 13 cards, `mateHoldF .7`).
- After: ordinary-play spoils **1.02 -> 0.02 a game** (Smart, 120 games); a wildcard onto a 2-meld only in turns that go out (0.13 -> 0.03, all going out).
- Strength: new Smart vs old Smart **49.5% decisive** (2400 games, margin -3); new Expert vs old Expert **52.2% decisive, +18 a game** (400 games, `expertMs 60`). No measurable cost: the spoils it gave up weren't winning games.
- `test/wild-rule.js` (39 checks): the cases above for Smart and Expert (and Easy for the 2 rule), the human partner holding the aces, and going out still allowed.

## A pile that finishes our meld is always taken (Raghav, 29 Dec 2026)
A tester's screenshot (3 decks, Bhujia with 7-6-5-4-3-2 of spades, Kachori with both aces of spades on their runs): "Munnu left both the ace of spades... Even if it's our pure ka patta... aur kachori ne utha" (the partner let both aces go though they finished our pure run, and the other team took them).
- Rebuilt the end position: Easy, Smart and Expert all take the ace and finish the run. Earlier positions (both decks unclaimed, pile of 3 to 20, 4 to 12 cards in hand): Easy and Smart always took it, the **Expert passed 1 to 3 times in 10** (18 of 24 in `test/pile-finish.js`). Its lookahead (`searchDraw`) plays the rest of the game out with every seat as Smart, and in those games a partner often takes the card later, so a plain draw scored about as well; at a real table a human partner may not, and the other team can.
- `finishTake` (on): when the pile's top card is a natural card that is the last one a team meld needs (6 of 7 down, staying pure if it is pure), the Expert takes the pile without searching. 24 of 24 after, and the card goes onto that meld at every level.
- Holding the ace while the run is still 7-6-5-4-3 (no 2 yet) with the other team's spades runs open: no level threw it in the rebuilt position (it would finish their run: `dangerDone`).
- `test/pile-finish.js`: four positions, six deals each, every level.
- Strength, Expert with vs without (`expertMs 60`): 400 games 48.5% decisive (margin -18), then 800 games 49.8% (margin -9): about **49.4% over 1200**, inside the noise (about ±1.5%). It fixes what people see and costs nothing measurable.

## The top card joins a run with cards from the hand (Raghav, 15 Dec 2026)
Screenshot: 7-6-5-4 of spades down, then a separate 3-2-A of spades. "Why would you open another 3 2 1". Cause: `findUseFor` (the use of the pile's top card after taking the pile, all three levels) tried the top card alone on each meld, or a new meld of it plus two hand cards. An ace or a natural 2 doesn't fit 7-6-5-4 on its own, so 3-2-A was its only use (`splitPen` only ranks such a run lower; with nothing else it still wins).
- `pileJoin`: for each unfinished run of the top card's suit, it also tries the top card with 1, 2 or 3 same-suit cards from the hand (the fewest that work), when that beats the top card alone. Never a move that spoils a pure meld. The rest of the hand follows in the same turn as usual.
- Also fixes the case the friend's report called forced: top 5 with 7-6 in hand beside 10-9-8 now makes 10-9-8-7-6-5.
- `test/wild-rule.js`: A or 2 of spades on the pile, 7-6-5-4 down, the other two in hand: no second spades run at any level; Easy and Smart take the pile and make 7-6-5-4-3-2-A (the Expert may draw instead). The test fails without the change.
- Self-play, with vs without (1600 games each): Smart 52.1% decisive, +15 a game; Easy 49.6% (no measurable change). It fixes what people see and costs nothing.
- Habit audit (`tools/audit-bots.js`, Smart, 400 games each): a second run opened in a suit the team is building 4.52 -> 4.24 a game; two runs of one suit that touch or nearly touch at the end 3.02 -> 2.81. In the examples left, the new run uses second copies of cards already in the first run (two decks), or a wildcard run is kept apart from a pure one, or the runs are far apart.

## Rule hunt (Raghav, 4 Dec 2026: "this rule made it smarter, find more such rules")
Built as switches (off) in `CFG.smart`, each measured Smart with team play vs current, 3200 games unless noted. None beat noise, so all stay off:
| Rule | Param | Decisive |
|---|---|---|
| Spend a Joker before a 2 (a 2 can still be natural) | `jokerFirst` | 49.5% |
| Follow the discard: a card the next player just threw or passed is safe | `followMul .3 / 0` | 49.7% / 49.1% |
| Take a pile with a wildcard buried in it | `pileWild` | 51.2%, then 49.8% on 6400 fresh games (noise) |
| Throw extra carefully when the next player has <= 4 cards | `dangerShort 1.6` | 50.0% |
| Take any usable pile of 6+ | `bigPile 6` | 49.9% |
| Never give the 7th card of their meld (stronger) | `dangerDone 80` | 50.1% |
| No impure meld from a pickup while the team has no pure meld | `earlyImpure 3` | 49.4% |
| Fewer 3-card wildcard melds (only 21% ever reach 7 cards) | `wildNewHand 99`, `wildNewU .6` | 50.2%, 49.2% (they still help empty the hand) |
| Race: opponent can go out with <= 2-3 cards, play as if the game is ending (0.76 wildcards a game are left unused) | `raceHand 2 / 3` | 50.6% / 49.1% |
Takeaway: `wild2` won because it removed a specific wasteful move (a Joker for one card, purity unchanged), not by adding caution; the general weights are already tuned. Measured facts kept for later: wildcards put on the table 10.5 a game, 30% of those melds ever score; pickups handed straight back 0 of 2,947.

## How to evaluate
`node test/bot-eval.js 1600 smart smart '<newParamsJson>' '<oldParamsJson>'` (about 90 s). Expert games are slow (about 4 s per decision budget), use few games.
