# Store listing text

Same text on both stores unless a line says otherwise. Keep it plain; avoid "for kids" wording (the audience is set to 18+).

- **App name (30):** Limpa Canasta
- **Subtitle, App Store (30):** Team card game for four or six
- **Short description, Play (80):** A team card game for four or six. Play the computer or friends, even offline.
- **Category:** Games > Card. Secondary (App Store): Games > Board.
- **Price:** Free, with an optional in-app purchase (Supporter pack) and tips.
- **Keywords, App Store (100):** `card game,team,partners,2v2,3v3,melds,rummy,breakfast,offline,friends,multiplayer,ranked,leaderboard`
- **Support URL:** `https://raghavsamodia1.github.io/limpa/` (needs the support email set in `js/config.js` so the privacy page shows it)
- **Marketing URL:** same.
- **Copyright:** 2026 Raghav Samodia

## Promotional text (App Store, 170)
Bhujia or Kachori? Grab a partner, build melds together and outscore the other team. Play 2 v 2 or 3 v 3, against the computer offline or with friends online.

## Description
Limpa Canasta is a team card game for four or six: two teams, Bhujia against Kachori, two or three a side. Draw, build melds with your partners and throw your way to the higher score.

PLAY ANY WAY
• Against the computer, offline, at Easy, Smart or Expert.
• On one phone, passing it round the table.
• Online with friends: share a 6-digit room code and play from your own phones.

YOUR TABLE, YOUR RULES
• Play 2 v 2, or 3 v 3 with three decks.
• Change the meld size, what you need to go out and what happens to the extra decks.
• Card points: every card you meld scores too, and cards left in a hand count for the other team.
• Ranked games keep the classic 2 v 2 rules; every other table is for practice.

CLIMB THE LEADERBOARD
• Make a free account (optional) to get a chess-style rating.
• Rise from Bronze to Grandmaster, see the top players and how your friends rank.

PLAY WITH FRIENDS
• Add friends by name or friend code.
• See who is online and invite them to your room with one tap.

MADE TO BE EASY ON THE EYES
• Big cards, clear type, calm colours and simple controls.
• New player help suggests a move at every step while you learn.

FAIR AND PRIVATE
• No ads. No tracking. The whole game is free.
• You can play without an account. If you make one, you can download or delete your data any time.
• Optional Supporter pack adds card backs and table colours; it never changes the game.

## What's new (1.1.1)
Limpa's Breakfast is now called Limpa Canasta: the same game, with your friends, ratings and looks kept.

New: a dark mode for evening games. It follows your phone, or pick Light or Dark in Settings > Appearance. And sign in with Apple or Google in one tap. Share the app from the menu: a QR code for the friend next to you, or an invite for WhatsApp.

Also new in 1.1: six players, 3 v 3 with three decks. Table rules: change the meld size, what you need to go out and the extra decks. Card points: a new way to score where every melded card counts. Invite notices when a friend asks you to play, friend codes you can share on WhatsApp, a smoother start and a fresh look.

## In-App Event (App Store, optional)
- **Event name (30):** Six players and card points
- **Event short description (50):** Play 3 v 3, and score every card you meld.
- **Event long description (120):** Table rules are here: six players in teams of three, longer melds, your own going-out rules and a new Card points mode.

## App Review notes (App Store)
- The full game works offline with computer players: tap "Play on this phone", then "Play".
- Accounts are optional. Sign in with Apple, Sign in with Google, or a one-time email code (no password). Sign in with Apple is offered next to Google, as 4.8 asks, and uses Apple's own sheet.
- To try accounts: tap Sign in on the main menu and use any email address you can read; a 6-digit code arrives within a minute. Accounts are open to anyone 18+, so no demo account is needed.
- Account deletion: Settings > Delete my account (5.1.1(v)). For an account made with Sign in with Apple, deleting also revokes the app's Apple token (Apple's REST API), after the player confirms in Apple's sheet. Download my data: Settings > Download my data.
- Players see each other's usernames and pictures. There is no chat. Name filter, Block and Report are on every player card (1.2).
- Export compliance: only standard HTTPS (`ITSAppUsesNonExemptEncryption` = NO).
- New in 1.1: on New game, the rules card under the table opens Table rules (6 players, meld size, what going out needs, Card points). Only the classic 2 v 2 game is rated. Invite notices: the app asks for notification permission only when the player taps Turn on in Friends.

## In-app purchases
Same ids, names and prices on both stores. Apple allows 30 characters for a name and 45 for a description.
- **Supporter pack (45):** Unlocks every card back and table colour
- **Chai tip (45):** A small thank-you to help pay for servers
- **Breakfast tip (45):** A big thank-you to help pay for servers
- **Review note:** Settings > Support the game. The Supporter pack unlocks the extra card backs and table colours under Settings > Looks; it never changes the game. Tips are thank-yous and unlock nothing. Restore purchases is in the same section.

## App access (Google Play)
Accounts are optional: the whole game, including play against the computer, works without one. To try ratings, the leaderboard and friends, tap Sign in on the main menu and use Continue with Google, or enter any email address you can read and type the 6-digit code that arrives.

## Screenshots
`npm run store:kit` makes them, with a one-line caption over each, from the demo build (`index.html?demo`, which has sample players and friends): App Store 6.9" (1320 x 2868) and 6.5" (1284 x 2778), Google Play phone (1080 x 1920), the Google Play feature graphic (1024 x 500) and the in-app purchase review screenshot.
In order: the table mid-game, the online room, the New game table, the leaderboard, friends with online dots, the profile with the rating graph. Captions are in `tools/store-kit.js`.
