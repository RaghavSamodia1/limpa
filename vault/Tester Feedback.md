# Tester feedback (Bholi Kumari, WhatsApp, 1-2 Nov 2026)
| # | Feedback | Status |
|---|---|---|
| 3 | Remove the logo cards (3-player version coming) | Done: avatars replaced by name labels. **Interpretation unconfirmed.** |
| 4 | Buzzer to ring a slow player | Done (PR 8) |
| 5 | Centre stack count | Done |
| 6 | See both parties when throwing | Done: "All" chip. Default in play is Your melds (bigger) |
| - | "Too many steps", liked the previous layout | Done: single play step |
| 7 | Room code just numbers | Done: 6 digits |
| 8 | Options: your melds / theirs / pile, team names, see entire field | Done: chips Your melds / Their melds / Pile / All |
| - | Remove suggestions unless new player | Done |
| - | Funny default names (Chunnu, Munnu, Tunnu) | Done |
| 9 | Throw jumps to pile and needs reselecting | Done |
| - | 3-player version | **Not started** |
Raghav, 4 Nov 2026: "I should be able to use the top card from the pile with a card in my hand, this error is wrong" (screenshot: hand 7♠ 6♠ 4♠ + Joker from the pile, toast "First use the top card from the discard pile"). Cause: tapping the glowing card deselected it, so the meld went in without it. Fixed: it stays selected and is always included; refusals explain the empty-hand rule and light up a legal move. Note that in that exact position melding all four, or three (leaving one card), is still refused by the rules: Bhujia had no pure meld, so the hand can't be emptied. The Joker could go onto an existing meld.
Raghav, 4 Nov 2026: Expert should play as a team, remember pile pickups and passes, read likely hands, and stop opponents completing melds. See [[Computer Players]].
Raghav, 4 Nov 2026: "computer need not be this fast; each computer player should have his own memory; track how many cards are in the draw pile and other hands and gauge how it affects the game". Done: longer think in a background thread (+58% decisive vs the quick think), per-player memories, counts documented and four count rules tested (none helped). See [[Computer Players]].
Raghav, 4 Nov 2026: "keep a log of all games played on the website to learn how humans play and how they deviate". Built: [[Game Records]] (recorder, analysis tool). Waiting on the collection point.
Raghav, 6 Nov 2026 (screen recording): "The card being played to the middle is being very choppy". Cause: the flight curve covered 38% of the path in two frames, and the animation clock started before the new layout was on screen (the throw also switches the view to All), so the card seemed to jump to the pile and then creep. Fixed in #17: flights start on the next frame, ease in from rest over 400 ms, shadow drawn once instead of a filter every frame.
Raghav, 9 Nov 2026: "Computer still dumb. Try how advanced chess bots are made... they should plan their game strategies instead of just playing turn by turn." Done in #18: the Expert now searches like a game engine: whole-turn plans and take-the-pile-or-draw, each played to the end of the game on many imagined deals; simulations 3x faster; thinks on several cores. See [[Computer Players]].
Raghav, 10 Nov 2026: sent 5 recorded games ("record the games on my github": kept in `records/`), asked to learn from them, "improve animation", "make the computer the smartest possible player", and "nice loading screen, game complete animation both win and lose". Done in #19; see [[Human Play Insights]], [[Computer Players]], [[Design System]].
Raghav, 10 Nov 2026 (after playing with the computer as partner): it spends Jokers on melds that are going pure (six aces: adds the Joker with aces still to come; 5-4-3-2 of spades: adds a second wildcard). Wanted: only with a solid reason (claim the extra deck, go out, the natural cards are gone, or no other option). Done in #20, and it made the computers stronger (56.7%). See [[Computer Players]].
Raghav, 11 Nov 2026 (screenshot): "I melded 8-7-6, then the computer opened the rest instead of trying to complete this" (partner opened 10-9-8 of clubs beside it). Fixed in #21: cards that fit a team meld still being built go onto it. See [[Computer Players]].
Raghav, 11 Nov 2026: "find more such behavior". Built `tools/audit-bots.js` and fixed four more habits (#21). See [[Computer Players]] > Habit audit.
Timci (friend), 29 Nov 2026, via Raghav: run split (10-9-8 down, partner opened 7-6-5), never takes a Joker from the pile, feels rigged, Joker onto a 4-5-2 meld. Fixed in #22 (Joker pickup was a bug); rigging disproved by `test/no-peek.js`. See [[Computer Players]].
Raghav, 3 Dec 2026: "improve ui make it smooth remove animation breaks". Measured and fixed in #23 (view switches glide instead of blinking, pulses and messages no longer restart, redraws cheaper). See [[Design System]].
Raghav, 4 Dec 2026 (screen recording): "When the card goes to the pile it gets messed up, plus the icons on it are sized wrong; fix this animation and popping". Fixed in #24: the flying card is drawn at its real size, no landing bounce, mats slide with their cards on a view switch and stop clipping them.
Raghav, 4 Dec 2026: "in a meld if there is already a 2, try and avoid additional Joker, add a level of hesitation; Jokers are 4". Done in #24 (`wild2`). See [[Computer Players]].
Raghav, 4 Dec 2026: "looks vibe coded, the colours aren't fun"; after mock-ups: "I like the gradients, remove some buttons and their borders, reduce borders". Done in #25 (Sunrise). See [[Design System]].
Raghav, 4 Dec 2026: "make the cards better and all the screens, use icons of the suits more often, then merge". Done in #25. See [[Design System]].
Raghav, 5 Dec 2026: "the circles outsize the cards, find more issues and fix; also update icon". Fixed in #26 with a screen checker over five phone sizes; new Sunrise icon and loading screen. See [[Design System]].
Raghav, 7 Dec 2026: "move the extra pile out of the team's play area, also play icons are bad". Done in #27: the extra deck is a tab on the mat's edge; new button icons in round chips. See [[Design System]].
Raghav, 7 Dec 2026: "profile icons are not fun". Done in #27: drawn breakfast characters with faces replace the emoji. See [[Design System]].
Raghav, 12 Dec 2026 (iPhone screenshot of the menu): the Sign in chip and the three round buttons floated in the middle of the screen over the sun. Cause: a rule giving every part of a screen `position:relative` outweighed the bar's `position:absolute`. Fixed in this PR (the rule now has no weight, see [[Design System]]), plus the other glitches the audit found (see [[Changelog]]).
Raghav, 12 Dec 2026: "add option to play ranked, practice matches, also have duo/team ranking". Done in this PR: a Ranked / Practice switch on New game and in rooms, and duo ratings. See [[UX Decisions]].
Other reports: "joining a room takes too much time" (fixed by progress and retries, root cause unknown), "expert computer stalls for impure melds" (PR 11), "everything smaller" (reverted to per-stage views).
