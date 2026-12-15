# Store privacy answers (App Store "App Privacy" and Google Play "Data safety")

Matches `privacy.html` version 2 (16 Dec 2026: anonymous usage counts, `js/metrics.js`, and sign-in by phone number). If the app starts collecting anything new, change the policy and these answers in the same PR.

Privacy policy URL (both stores): `https://raghavsamodia1.github.io/limpa/privacy.html`
Account deletion URL (Google Play): `https://raghavsamodia1.github.io/limpa/privacy.html#delete`

"Collected" means it leaves the phone. The app no longer records games (it kept them on the phone until 13 Dec 2026 and clears any old ones).
Purchases are handled by Apple and Google; the app stores the "Supporter" flag on the phone only, so purchase history is **not collected** by us.

## App Store Connect: App Privacy

**Do you or your third-party partners collect data from this app?** Yes.

Phone number is declared from the first upload even while phone sign-in is switched off on the server: switching it on later needs no app update, so the forms must already cover it.

| Apple data type | Collected | Linked to the user | Used for tracking | Purposes |
|---|---|---|---|---|
| Contact Info > Email Address | Yes | Yes | No | App Functionality (sign-in codes, account) |
| Contact Info > Phone Number | Yes | Yes | No | App Functionality (sign-in codes by text or WhatsApp, account) |
| Identifiers > User ID (username, friend code, account id) | Yes | Yes | No | App Functionality |
| User Content > Gameplay Content (rated game results, rating, friends, invites) | Yes | Yes | No | App Functionality |
| User Content > Other User Content (reports about a player's name) | Yes | Yes | No | App Functionality |
| Other Data > Other Data Types (online status: last seen, in a game, room number) | Yes | Yes | No | App Functionality |
| Usage Data > Product Interaction (daily totals: app opens, games started and finished, screens opened) | Yes | **No** | No | Analytics |
| Diagnostics > Other Diagnostic Data (daily count of app errors by their first words) | Yes | **No** | No | Analytics |
| Everything else (location, contacts, health, financial info, browsing, search, crash logs, performance data, device ID, purchases, advertising data) | No | | | |

- **Tracking:** No. No ads, no ad networks, no data brokers, no analytics SDKs. Usage counts go only to our own server, as daily totals with no identifier, so they are "not linked" and not tracking. Do not add an App Tracking Transparency prompt.
- **Third-party SDKs:** none that collect data. PeerJS (with Google and Cloudflare STUN, and Cloudflare's TURN relay when phones cannot connect directly) only connects phones for online rooms; the game data is encrypted end to end and not stored. Supabase is our own backend.

## Google Play Console: Data safety

- **Does your app collect or share any of the required user data types?** Yes.
- **Is all of the user data collected by your app encrypted in transit?** Yes (HTTPS only).
- **Which of the following methods of account creation does your app support?** Username and other authentication (one-time code by email, or by text or WhatsApp to a phone number). Accounts are optional.
- **Do you provide a way for users to request that their data is deleted?** Yes: in the app (Settings > Delete my account) and the web link above.
- **Is your app independently validated against a global security standard?** No.

| Play data type | Collected | Shared | Optional? | Processed ephemerally? | Purposes |
|---|---|---|---|---|---|
| Personal info > Email address | Yes | No | Optional (only with an account) | No | App functionality, Account management |
| Personal info > Phone number | Yes | No | Optional (only if you sign in with a phone) | No | App functionality, Account management |
| Personal info > User IDs | Yes | No | Optional | No | App functionality, Account management |
| App activity > Other actions (game results, ratings, friends, invites, blocks, reports, online status) | Yes | No | Optional | No | App functionality |
| App activity > App interactions (daily totals: app opens, games, screens opened) | Yes | No | Optional (Settings > Share usage counts) | No | Analytics |
| App info and performance > Diagnostics (daily count of app errors) | Yes | No | Optional | No | Analytics |
| Everything else (location, financial, health, messages, photos, audio, files, calendar, contacts, web browsing, crash logs, device or other IDs) | No | | | | |

"Shared" means given to another company for its own use. Supabase, the email sender, Twilio (and WhatsApp for codes sent there) and PeerJS act for us (service providers), which Google says is not sharing.

## Age and audience

- **Google Play > Target audience and content:** 18 and over only. Accounts are 18+ (India's DPDP Act treats under-18s as children), and choosing any under-13 age would bring in the Families policy. The app is not designed for children, and the store listing must not be child-directed (no cartoon-for-kids wording in the description).
- **Google Play > Ads:** No, the app contains no ads.
- **Google Play > Government app / Financial features / Health:** No.
- **Content rating (IARC questionnaire, Play):** category *Game*, sub-type card game. Violence, fear, sexuality, language, drugs: none. Gambling: **no real or simulated gambling** (no betting, no casino, no chips). Users can interact: **Yes** (players see each other's usernames and pictures, add friends and play together; there is no chat). Shares the user's location: No. Digital purchases: **Yes**. Unrestricted internet: No. Expected result: Everyone / PEGI 3 / IARC 3+, with notices "Users Interact, In-App Purchases".
- **App Store age rating:** all content questions None. Simulated gambling: None. Unrestricted web access: No. User-generated content: Yes (usernames and pictures); in-app controls: block and report on every player card, name filter. Messaging and chat: No. Age assurance / parental controls: accounts ask for an 18+ confirmation. Expected result: 9+ or 13+; use what App Store Connect gives.
