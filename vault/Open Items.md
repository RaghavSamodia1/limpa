# Open items
0. Closed 13 Dec 2026: game recording is retired (see [[Game Records]]), so no collection point is needed.
1. **3-player mode** (tester request). Needs rules decisions (teams? solo scoring?), engine changes and UI. Not started. Ask Raghav for the rules first.
2. Confirm what "logo ke cards" meant (avatars vs court-card art).
3. Computers: teams that never claim the extra deck. Partly addressed by the Expert's deck-claim drive (+2.5% on its own); Smart/Easy still lack it.
4. Online join slowness on a real phone: unverified TURN server; consider a configurable/verified relay.
5. Meld cards still re-place instantly when a meld is added (only the hand glides).
6. Under-hand empty strip on Raghav's phone: reduced, not reproduced; verify on device.
7. Portrait vs landscape; screen-reader support for the table.
8. Refresh the Claude artifact preview (very old build).
9. Done: the Expert plans whole turns and searches take-the-pile vs draw, on several threads (see [[Computer Players]]). Next ideas: think during the human's turn (pondering); a learned evaluation so searches can stop early instead of playing every game to the end; check battery/heat on a real phone with 3-4 threads.
10. Hidden-information hygiene for online play: card ids name the card (fixed at deal time). Redaction now drops a bot's plan and other players' last drawn card id; a full audit of what guests receive is still worth doing.
11. Redesign (Morning theme): check on Raghav's iPhone in Safari and as the home-screen app (status bar is now dark-on-light, `default`).
12. Store apps: set up (see [[Launch]] and `docs/store/build.md`). Raghav: Supabase project + keys, SMTP + domain, support email, Apple/Google accounts and agreements, then build and upload.
13. Accounts for under-18s: needs a verifiable parental consent flow (DPDP). Until then accounts are 18+.
14. The online room screen (`renderRoom`) still uses the old seat rows; could reuse the New game table (`seatTable`).
15. Ratings are trusted per phone with a cross-check for online games only; a determined cheater can still farm unconfirmed games (computer games, or online games against computers and guests: 40 a day in all). Leaving a ranked computer game counts as a loss only when the app sends it: closing the app mid-game sends nothing. Revisit if the leaderboard gets gamed.
18. Done 13 Dec: the duo migration is live (`my_duos` and `duo_leaderboard` answer).
20. **iOS 26 top-edge blur** on the home-screen app (Raghav, 13 Dec): check on his iPhone whether the `#sbar` strip makes the menu's top bar sharp, and the game's score bar (team names looked washed out in a 13 Dec screenshot; the strip now shows in games too). If not, move those bars below the blurred band. See [[Design System]].
19. Duo ratings in online games where the host is signed out still work (each phone reports for itself), but the host's own phone cannot report. Consider nudging hosts to sign in when Ranked is on.
16. Store screenshots: make them from the demo build once the look is final (`docs/store/listing.md` lists the shots and sizes).
17. Push notifications for invites when the app is closed (not in 1.0; invites only show while the app is open).
21. **Forced dark mode on Android** (14 Dec): every page now says `<meta name="color-scheme" content="only light">`, which tells Chrome's "auto dark mode for web contents" and Samsung Internet's dark mode to leave the warm colours alone. Headless Chromium does not force dark, so check once on an Android phone with that setting on.
22. **Mat label on iPhone** (14 Dec): check on Raghav's iPhone that the team name and the Extra deck tab now sit cleanly on the mat's edge (no line through them, not washed out) in the All view. Not reproducible here: headless Chrome always drew them right; the bug was Safari's.
