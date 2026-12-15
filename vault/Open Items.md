# Open items
0. Closed 13 Dec 2026: game recording is retired (see [[Game Records]]), so no collection point is needed.
1. **3-player mode** (tester request). Needs rules decisions (teams? solo scoring?), engine changes and UI. Not started. Ask Raghav for the rules first.
2. Confirm what "logo ke cards" meant (avatars vs court-card art).
3. Computers: teams that never claim the extra deck. Partly addressed by the Expert's deck-claim drive (+2.5% on its own); Smart/Easy still lack it.
4. Online join slowness on a real phone: unverified TURN server; consider a configurable/verified relay.
5. Done (verified 14 Dec 2026): meld cards glide when a meld grows or a new one goes down, yours or a computer's (done in #23/#30; the note was stale). `test/meld-glide.js` checks 40 meld plays: every meld card that moves glides.
6. Under-hand empty strip on Raghav's phone: reduced, not reproduced; verify on device.
7. Portrait vs landscape; screen-reader support for the table.
8. Refresh the Claude artifact preview (very old build).
9. Done: the Expert plans whole turns and searches take-the-pile vs draw, on several threads (see [[Computer Players]]). Next ideas: think during the human's turn (pondering); a learned evaluation so searches can stop early instead of playing every game to the end; check battery/heat on a real phone with 3-4 threads.
10. Done 14 Dec 2026: card ids are random per game, and the audit (`test/redact.js`) found and fixed a leak of the previous player's drawn card. See [[Online Rooms]]. Still true by design: the host's phone holds the whole game.
11. Redesign (Morning theme): check on Raghav's iPhone in Safari and as the home-screen app (status bar is now dark-on-light, `default`).
12. Store apps: the iOS and Android projects are in the repo and set up; the Android bundle builds. Raghav: follow `START HERE.html` in the store kit (Apple/Google accounts and agreements, sign in Xcode, archive and upload; Android Studio signed bundle; the listings; Google's 14-day closed test). Building from this cloud session needs a Remote Control folder for the limpa clone on his Mac (his shared folders are other projects).
13. Accounts for under-18s: needs a verifiable parental consent flow (DPDP). Until then accounts are 18+.
14. Done 14 Dec 2026: the room uses the New game table. Check on two real phones (host and guest) that the chips read well.
15. Ratings are trusted per phone with a cross-check for online games only; a determined cheater can still farm unconfirmed games (computer games, or online games against computers and guests: 40 a day in all). Leaving a ranked computer game counts as a loss only when the app sends it: closing the app mid-game sends nothing. Revisit if the leaderboard gets gamed.
18. Done 13 Dec: the duo migration is live (`my_duos` and `duo_leaderboard` answer).
20. **iOS 26 top-edge blur** on the home-screen app (Raghav, 13 Dec): check on his iPhone whether the `#sbar` strip makes the menu's top bar sharp, and the game's score bar (team names looked washed out in a 13 Dec screenshot; the strip now shows in games too). If not, move those bars below the blurred band. See [[Design System]].
19. Duo ratings in online games where the host is signed out still work (each phone reports for itself), but the host's own phone cannot report. Consider nudging hosts to sign in when Ranked is on.
16. Done 14 Dec 2026: `npm run store:kit` makes them (with captions), plus icons, the feature graphic and every store text. Remake after a visible change.
17. Push notifications for invites when the app is closed (not in 1.0; invites only show while the app is open).
21. **Forced dark mode on Android** (14 Dec): every page now says `<meta name="color-scheme" content="only light">`, which tells Chrome's "auto dark mode for web contents" and Samsung Internet's dark mode to leave the warm colours alone. Headless Chromium does not force dark, so check once on an Android phone with that setting on.
22. **Mat label on iPhone** (14 Dec): check on Raghav's iPhone that the team name and the Extra deck tab now sit cleanly on the mat's edge (no line through them, not washed out) in the All view. Not reproducible here: headless Chrome always drew them right; the bug was Safari's.
