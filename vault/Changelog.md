# Changelog (merged PRs in `RaghavSamodia1/limpa`)
- #5 Usability audit, no Joker prompt
- #6 Extra-deck reminder
- #7 Faster, clearer online join
- #8 Tester feedback round: one play step, views, stack count, buzzer, numeric codes, names
- #9 Bigger default views
- #10 Bigger cards, Add to home screen
- #11 Computer plays to finish; bigger meld mat; less wasted space; smoother cards
- #12 Obsidian vault as project memory
- #13 Pile pickup fix (glowing card stays selected); Expert with its own memory per player, hand reading and team play, thinking 1.5 s in a background thread; 4x faster engine copies
- #14 Game records (no names, kept on the phone, sent from the menu or to a collection point) and tools/analyze-games.js (people vs the Expert)
- #15 Redesign: one modern light theme "Morning" (no casino cues), new type, cards, icons, app icon
- #16 Wildcards always auto-place when dragged; meld card size limits (32 to 80 px, 28 px in All)
- #17 Smooth card flights: start on the next frame, gentler easing (400 ms), no per-frame shadow filter
- #18 Planning Expert: searches whole-turn plans and take-the-pile-or-draw to the end of the game, 3x faster simulations, thinks on several cores
- #19 Loading screen; game-over scenes (win / lose / draw); meld cards slide to make room, landing settle, score bounce; Expert no longer takes a pile it must put back; first game records in `records/`
- #20 Computers keep wildcards out of melds that are still pure unless the natural cards are gone, the game is nearly over, or it claims the deck / goes out
- #21 Computers extend a team meld instead of opening a second one beside it; habit audit tool and four more fixes (finished melds last, no wildcard for a held card, wildcard melds join too, more careful throws)
- #22 Computers take a Joker from the pile (bug), stop splitting runs after a pickup or in go-out plans, claim the deck early without spoiling pure melds; no-peeking test runs before every deploy
Earlier: 3D UI, themes, bots (Easy/Smart/Expert), online rooms, GitHub Pages hosting, assistance, staged turns (later removed).
