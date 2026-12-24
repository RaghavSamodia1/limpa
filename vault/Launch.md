# Launch: 15 December 2026 (App Store and Play Store)
Raghav, 12 Dec 2026: "make this screen better, sign up and login, a leaderboard and ranking like chess, friends with an online dot to invite quickly, settings, data protection and compliance. 15 Dec is the launch on the App Store and Play Store."

## What ships
- Play on this phone against the computer, with no account and no internet (unchanged, always free of sign in).
- Online rooms with friends (unchanged PeerJS rooms), plus accounts on top:
  - Sign in with an email code (no password, no web redirect, works inside the store app), or with Apple or Google (1.1.1, [[Open Items]] 30 h). Optional: only needed for ratings, the leaderboard and friends.
  - Chess-style rating (Elo) for each account, rank titles, a leaderboard (everyone and friends).
  - Friends: add by username or friend code, requests, an online dot, one-tap invite to your room.
  - Settings page, privacy policy and terms in the app, export my data, delete my account.
- Backend: Supabase (Postgres with row level security, email code sign in). Online dots come from a heartbeat call every 20 s (online = seen in the last 75 s), not Realtime. Free tier. Ratings are computed on the server, never trusted from a phone. Schema: `supabase/migrations/`, tests: `test/server-sql.js`.
- Revenue: free game, no ads; an optional Supporter pack (looks only) and two tips, in the store apps only. See "Paying for itself" below.

## Store rules that shape the work
- **Apple 5.1.1(v):** an app that lets you create an account must let you delete it inside the app. Done in Settings.
- **Apple 4.8:** Sign in with Apple is only required when the app offers another company's sign in (Google, Facebook). Email code sign in is our own, so it is not required.
- **Apple 1.2 (user content):** usernames are seen by others, so: a name filter, block, and report a name. Done in the friend card.
- **Apple 4.2 (minimum functionality):** web wrappers can be rejected. Ours plays fully offline with computer players, uses haptics, and has no browser chrome. Keep that in the review notes.
- **Apple export compliance:** only standard HTTPS: `ITSAppUsesNonExemptEncryption` = NO.
- **Google Play, new personal developer accounts** (made after 13 Nov 2023): a closed test with at least 12 testers opted in for 14 days in a row before production can be requested. If Raghav's account is new and personal, the public Play launch cannot be 15 Dec: start the closed test that day; public around 30 Dec at the earliest. Organisation accounts and older accounts are exempt.
- **Google Play account deletion policy:** an in-app path and a web page where people can ask for deletion without the app. Web page: `privacy.html#delete` on the site.
- **Privacy policy URL** is required by both stores: `https://raghavsamodia1.github.io/limpa/privacy.html`.
- **India DPDP Act 2023:** notice, consent, purpose limits, deletion, a grievance contact. It treats anyone under 18 as a child and needs verifiable parental consent for a child's data. Decision for launch: **accounts are 18+**; anyone can play without an account (no personal data leaves the phone). Revisit with a parental consent flow later.
- **GDPR / UK GDPR:** same notice and rights (access = export, erasure = delete); data stored in the Supabase region chosen at project creation (pick Mumbai `ap-south-1` for India players).

## What only Raghav can do (each takes days)
1. Apple Developer Program ($99/yr) and a Mac with Xcode to upload the build. Review is usually 1-2 days.
2. Google Play Console ($25 once). Check the account type and date (see above). Identity checks can take days.
3. Create a free Supabase project (region Mumbai), then give Claude the project URL and the anon public key (safe to share; the database rules protect the data). Then run `supabase/migrations/*.sql` in the SQL editor, or hand Claude a personal access token through the secure credential form so it can apply them.
4. A support email shown in the store listings and the privacy policy (set `supportEmail` in `js/config.js`; the policy pages fill it in).
5. **Email for sign-in codes:** Supabase's built-in sender only mails the project's own team, so players would get no code. Needs custom SMTP: a domain (about $10/yr, also gives the support address) plus Resend's free plan (3,000 emails/month). The Magic Link and Confirm signup templates must show `{{ .Token }}`. Steps in `docs/store/build.md`.
6. **Purchases:** App Store Connect Paid Apps agreement, bank and tax; join the Small Business Program (15% fee); Play payments profile; create the three products (`supporter_pack`, `tip_small`, `tip_large`).
7. Store listing: text in `docs/store/listing.md`, privacy and age answers in `docs/store/privacy-answers.md`, build steps in `docs/store/build.md`. Screenshots: Claude makes them once the look is final.
8. Confirm the names used: the policy names Raghav Samodia (India) as the data controller and the app id is `io.github.raghavsamodia1.limpa`. Change both before the first upload if the stores will show a company instead.

## Paying for itself (Raghav, 12 Dec: "add to this revenue model just enough for this to be able to pay for its own cost")
- **Costs a year:** Apple $99, Google $25 once, a domain about $10, Supabase $0 (free plan: 500 MB, 50,000 monthly users; paused after a week with no traffic), Resend $0 (3,000 emails/month), PeerJS broker $0, Cloudflare relay for online rooms about $0 to a few dollars ($0.05 per GB relayed, about 1.1 MB per guest per game, only for phones that can't connect directly; added 15 Dec 2026). **About $135 the first year, $110 after.** If the game outgrows the free plan: Supabase Pro $25/month, so about $410/yr.
- **Income:** Supporter pack ₹199 (Raghav, 16 Dec 2026: prices in rupees, India as the base country, the stores set every other country from it; it was $2.99): 4 card backs and 3 table colours, looks only, never an edge. Tips ₹99 (Chai) and ₹499 (Breakfast). From an Indian buyer, after 18% GST (inside the price) and the 15% small-business store fee, about **₹140 kept per pack** (estimate).
- **Break-even:** about **85 packs in year one** (about 7 a month, at about ₹88 to the dollar), about 255 a year if Supabase Pro is ever needed (estimates; tips count too). No ads, no subscription, nothing locked in the game, nothing sold on the web build (the web shows the looks and says the pack is in the store apps).
- Why so small: Raghav asked for "just enough". Looks-only keeps the game fair and keeps store review simple (no loot boxes, no currencies).

## Todo (12 Dec), status
1. Launch plan (this note). Done.
2. New game screen: players around a table, picture picker, skill as one control, Play always in reach. Done.
3. Backend schema and server rules, tested on a local Postgres 16 (`test/server-sql.js`). Done.
4. Sign up and sign in (email code), username and picture, 18+ and privacy consent. Done (demo server `?demo`).
5. Ratings, ranks, leaderboard. Done.
6. Friends, online dots, quick invite, block and report. Done.
7. Settings page. Done.
8. Privacy policy, terms (`privacy.html`, `terms.html`, also inside the app), export, delete, store privacy answers, fonts bundled (no Google Fonts). Done.
9. Capacitor config, build script, store icon and splash, Android back button, listing text, build guide. Done; the native projects are made on Raghav's machines (`docs/store/build.md`).
10. Supporter pack and tips (`js/shop.js`). Done.
11. Tests (`test/accounts-ui.js`), vault notes, PR. Done.
12. Supabase project made (12 Dec): `fwwbrbnlgivhpcsminkk`, URL and publishable key in `js/config.js`. Migration run by Raghav (checked: functions exist, signed-out calls and table reads refused).
    Templates cannot be edited without custom SMTP (Raghav hit this), so the default email has a link, not a code: the web game now also signs in from that link (`Account.fromLink`, needs Site URL + Redirect URL set). The store apps need the code, so custom SMTP is required before the store launch. Fastest: a Gmail for the game with an app password (also the support email); see `docs/store/build.md`.
13. Support email and the game Gmail: ferretchaapgames@gmail.com (in `js/config.js`; shown in the privacy page, terms and Settings). First SMTP test (12 Dec) failed: Supabase said "Error sending confirmation email" (Gmail refused the login, most likely).
    SMTP fixed with a Gmail app password; the code template is on (12 Dec, 18:42 UTC the email showed the code).
    **Live server test passed** (12 Dec): real code sign in, 18+ gate, name filter, profile, heartbeat, hide online, friend lookups, a rated win (+28 to 1228), duplicate and too-short games, leaderboard (all and friends), rating history, export, tables and helpers closed, refresh, delete account (session dead, profile gone). Rerun with `node test/live-server.js <email> <code>`.
14. Ranked / Practice and duo ratings (13 Dec PR): needs the second migration `supabase/migrations/20261213000000_ranked_duos.sql` run in the SQL editor.
15. Waiting on Raghav: Site URL and Redirect URL, Apple and Google accounts and agreements, then the uploads.

## Upload day (15 Dec 2026, Raghav uploads from 8 pm IST)
Checked by Claude before the upload, on `main` after #34 (and this PR):
- Site: live and current (`sw.js` cache v61 after this PR); the split Publish site workflow (upload in the test job, deploy alone) deployed #34 on the first try.
- Server: the Supabase project is up (auth health 200), email sign-in on, sign-ups open; every function the app calls exists and refuses signed-out calls (both migrations live). The relay function `turn` was not deployed yet (404) at that check; Raghav set it up later that night and it is live (see [[Open Items]] 4).
- Store-app files: `npm run test:store` built `www/` and played whole games against Expert and Smart computers on it with the real config: no errors, no missing files. iOS and Android projects: version 1.0.0 (build 1), Android target SDK 37, iOS 16+, `ITSAppUsesNonExemptEncryption` NO, Capacitor's own privacy manifests come with it.
- Store kit remade: screenshots are the same as the 14 Dec kit; `START HERE.html` now has the relay step and the corrected privacy answer (Cloudflare STUN and relay, where the 14 Dec kit still said Twilio and Open Relay). **Use the 15 Dec zip.**

Raghav's order tonight (all need his accounts or devices):
1. On the Mac: `git pull`, `npm install` (Node 24+), then `START HERE.html` in the 15 Dec store kit, top to bottom.
2. Before or after the upload, about 10 minutes: the relay (`docs/store/build.md` 0b) so friends on mobile data can join rooms.
3. Google Play: if the developer account is new and personal, production needs the 14-day closed test with 12 testers first (see "Store rules" above).
4. Optional: GitHub repo Settings > Pages > Source: **GitHub Actions** (stops a red "pages build and deployment" run on every merge; see [[Open Items]] 23).
5. On his phones once the apps are in TestFlight / internal testing: [[Open Items]] 6, 7, 11, 14, 20, 21, 22.

Where it got to that night (15 Dec 2026, by 22:40 IST):
- Done: repo cloned on the Mac (`~/limpa`, it had never been cloned there), `npm install`; usage-counts SQL run (checked live); the less-spammy email template; Pages source switched to GitHub Actions; the relay deployed and checked ([[Open Items]] 4).
- Android: Android Studio installed, Gradle synced, upload key made at `~/Keys/limpa-upload.jks` (password in his password manager, copy in iCloud Drive), signed bundle built from Terminal (`docs/store/build.md` step 3): `android/app/build/outputs/bundle/release/app-release.aab`, 3.4 MB, version 1.0.0 (1).
- Waiting: Apple Developer Program enrollment (pending), Play Console identity verification (pending).
- 16 Dec 2026: the Apple Developer account is active. Next: `git pull` on the Mac first (the Android bundle above predates #39's computer fix, so remake it before uploading it to Play), then START HERE Part 1: `npm run cap:ios`, signing team + In-App Purchase capability, archive, upload; App Store Connect: Paid Apps agreement, bank and tax, Small Business Program, the app, products, privacy, listing, submit. Play verification still pending. First Xcode try: "Your team has no devices from which to generate a provisioning profile" (a new team has no registered devices); fix is plugging the iPhone in once so Xcode registers it (now in `listing-guide.md` and `build.md`). Raghav couldn't find **+ Capability > In-App Purchase**: not needed (IAP is on for every app ID; the purchase plugin links StoreKit), guide now says optional. Then the first iPhone build (1.0.0, build 1) was archived and uploaded to App Store Connect (processing). Next: App Store Connect steps 2-8 of START HERE Part 1, a TestFlight check on his iPhone, submit. Later on 16 Dec: tax form (W-8BEN, line 10 left to him and a CA), Small Business Program and bank done; but App Store Connect showed **No Apps** and no processing email came: the upload never arrived because the app record didn't exist yet (the guide had the upload before "Create the app"; now reordered). Next: create the app, distribute the archive again from the Organizer. Then Raghav ran the build on **Xcode Cloud** (Apple's build servers, from GitHub): it failed with "Could not resolve package dependencies… `node_modules/@capacitor/app`, `CapApp-SPM/symlinks/capacitor-ios`, `capacitor-cordova-ios-plugins/…/CordovaPluginPurchase` doesn't exist in file system". Xcode Cloud starts from a bare clone, and those folders come from `npm install` and `npx cap sync ios`, which are not in git. Fixed with `ios/App/ci_scripts/ci_post_clone.sh` (Node 24+ from Homebrew, `npm install`, `tools/build-www.js`, `cap sync ios`), tried on a fresh clone here: all four paths appear. Needs to be on `main` before the next Xcode Cloud build; or archive on the Mac (Any iOS Device), which already has them. #42 merged it. Build 3 still failed: it was a **Rebuild** of the old commit 159b5c5 ("Post-Clone script not found"), and the Default workflow's action was Build, not Archive; Raghav switched it to Archive - iOS and started build 4 on 38f0155. The app record now exists in App Store Connect. Build 4 ran the script, but `brew install node` broke while downloading one of node's 21 dependencies (`rb_file_s_rename … .incomplete`, a Homebrew download error); the script now fetches Node 24.24.0 straight from nodejs.org, checked against its SHA-256 (Mac file verified here; the same steps run end to end on Linux from a bare clone). Also added TestFlight's What to test note. Raghav meanwhile filling in the version page (the new optional Header asset can be skipped; screenshots from the store kit). #43 merged; build 5 started on 1633351. App Information: age rating came out 4+ with regional exceptions; App Encryption Documentation, App Store Server Notifications and the app-specific shared secret all left empty (Info.plist declares no non-exempt encryption, purchases are checked on the phone, no subscriptions). App Privacy: the 8 data types from `privacy-answers.md`. The IAP review picture is `In-app purchase review.jpg` (the guide said .png; fixed). Prices set in rupees (Raghav: ₹199 pack, ₹99 and ₹499 tips, India as base country); a 6.3" screenshot set added for the 6.1"/6.3" slot. Submit was first blocked by "You must add the com.apple.developer.game-center key" (Game Center switched on for the version; the app doesn't use it, so switched off, not added) and by App Privacy not yet published. **Build 5 (1.0.0, from Xcode Cloud) worked and the app was submitted for review on 16 Dec 2026 at 6:23 PM IST: Waiting for Review.** That first submission held only the version, so it was cancelled and redone: each purchase first needed an English (U.S.) localization ("You must add at least one in-app purchase localization"), a purchase alone can't go to review without a version, and the version number had been changed to 1.1 (back to 1.0 to match build 1.0.0). **Resubmitted at 6:38 PM IST with 4 items: iOS App 1.0.0 (5), Supporter pack, Chai tip, Breakfast tip, all Waiting for Review.** 17-18 Dec: Apple asked twice for more information (Guideline 2.1: demo account, screen recording, purchase details; a reply was drafted), then rejected build 5 under **2.1.0 App Completeness**. The TestFlight app's Settings showed the website text "The Supporter pack … is in the App Store and Google Play apps" on one launch and the purchase buttons on another: a race in `js/shop.js`, which looked for the purchase plugin once at start and, if it wasn't there yet and Cordova's deviceready had already fired, never looked again. Fixed by waiting for deviceready or the plugin (checked every 200 ms, up to 15 s); `test/accounts-ui.js` loads the plugin 1.5 s late and fails on the old code. Purchases also say "not available" until the Paid Apps agreement is Active (bank added 18 Dec, about 24 h). Next: Xcode Cloud **Start Build** on the merge (build 6), add it to version 1.0 in place of build 5, check purchases in TestFlight, record the screen video, reply to Apple and resubmit. Earlier plan: review (1-3 days), then Release This Version (manual release); Play once identity verification clears. Next once each clears: Play: create the app, upload the bundle to a closed test, add 12 testers (the 14 days start then); Apple: `npm run cap:ios`, archive, upload (START HERE Part 1).

## Sign-in email (15 Dec 2026, upload night)
Raghav: codes arrive only at the game's own Gmail, at no other address. That is Supabase's built-in sender, which mails only the project's own team, so custom SMTP is off (or never saved) in the dashboard. Claude checked: the server took a code request for the game's Gmail and sent it (200 in 4.6 s); with custom SMTP on but a wrong password even that would fail. Claude can't see or change the dashboard. Raghav's fix, about 10 minutes:
1. Google account of the game Gmail: Security > 2-Step Verification on, then App passwords > make one ("Supabase"), 16 letters. (Changing the Google password deletes old app passwords.)
2. Supabase dashboard > Authentication > Emails > SMTP Settings: Enable custom SMTP. Host `smtp.gmail.com`, port `465`, username and sender email the game Gmail, password the app password, sender name `Limpa Canasta`. Save.
3. Authentication > Rate Limits: "Rate limit for sending emails" from 30 to about 100 an hour (Gmail itself allows about 500 a day).
4. Authentication > Emails > Templates: **Confirm signup** (new players) and **Magic Link** (returning players) both show `{{ .Token }}`.
5. Sign in from the app with a different address. Then `node test/live-server.js <email> <code>` checks the whole server.
Later, for reliability: a domain (about $10 a year) with Resend or Brevo instead of Gmail.

**Codes landing in Spam** (Raghav, 15 Dec 2026, upload night). Gmail's SMTP already signs the mail as gmail.com, so this is a new sender with no history plus Supabase's default wording (a bare "Log In" button pointing at a supabase.co address reads like phishing). Free fixes, in order:
1. Authentication > Emails > Templates, both **Magic Link** and **Confirm signup**: subject `{{ .Token }} is your Limpa Canasta code`, body:
   ```html
   <p>Hi,</p>
   <p>Your sign-in code for Limpa Canasta is:</p>
   <p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
   <p>Type it in the game. It works once and expires soon.</p>
   <p>On the phone you play on? You can also <a href="{{ .ConfirmationURL }}">open the game from here</a>.</p>
   <p>If you didn't ask for this code, ignore this email. Nobody can sign in without it.</p>
   <p>Limpa Canasta</p>
   ```
2. SMTP Settings: sender name `Limpa Canasta` (not blank or "Supabase").
3. Testers: "Not spam" and add the address to contacts; each one trains Gmail.
4. Store review notes: add "(look in Spam if it is not in the inbox)" after "a 6-digit code arrives within a minute" when pasting, in App Review notes and Google's App access instructions.
The lasting fix is the domain above: a domain with SPF, DKIM and DMARC records through Brevo (free, 300 emails a day) or Resend (free, 3,000 a month), sender like `codes@<domain>`. A third-party service sending as @gmail.com fails Gmail's own checks, so don't use Brevo or Resend with the Gmail address.

## Codes by text or WhatsApp (built 15 Dec 2026, off until Raghav switches it on)
The app (this PR on) shows "Use my phone number" on the sign-in screen only when Supabase has phone sign-in on, so this can be done any time after the upload, with no app update. About 30 minutes, needs his Twilio and Supabase logins:
1. twilio.com: make an account and add money (a trial account only texts numbers you verify yourself).
2. Twilio Console > Verify > Services > Create: name `Limpa Canasta` (the text says "Your Limpa Canasta verification code is …"), code length 6, channels **SMS** and **WhatsApp**. Twilio says Verify follows India's DLT rules for you (plain Twilio SMS would need your own DLT registration); check Twilio's India SMS guidelines page when you set it up. WhatsApp: follow the Verify service's WhatsApp page; if it asks for your own WhatsApp sender, Meta approves it in a day or two. Until WhatsApp works, the WhatsApp button says so and points to a text.
3. Twilio Verify > Settings: keep **Fraud Guard** on, and Geo permissions: allow only India (and any country you expect players from). Fake sign-ups to costly foreign numbers ("SMS pumping") are the main way phone codes run up a bill.
4. Copy the Account SID and Auth Token (Console home) and the Verify **Service SID** (starts VA).
5. Supabase dashboard > Authentication > Sign In / Providers > **Phone**: Enable, SMS provider **Twilio Verify**, paste the three values, Save. Optional: "Test phone numbers and OTPs" (e.g. a number with a fixed code) gives store reviewers a sign-in that never sends a message.
6. Authentication > Rate Limits: "Rate limit for sending SMS messages" about 30 an hour to start (every code costs money).
7. SQL editor: run `supabase/migrations/20261215010000_phone_sign_in.sql` (Download my data then includes the number).
8. Check on the website: Account > Use my phone number > your number > Text me a code, then WhatsApp me a code. To show only one of the two, set `phoneCodes: ['sms']` (or `['whatsapp']`) in `js/config.js`; that one needs a new app build.
Costs: Twilio Verify charges per successful sign-in plus the message; WhatsApp is cheaper than a text in India. A signed-in phone stays signed in, so a player pays for a code only when signing in again.

## Usage counts (this PR, needs one SQL run)
Run `supabase/migrations/20261215000000_usage_counts.sql` in the SQL editor once. Until then the app keeps its counts on the phone (a week at most) and nothing breaks. Read them in Table editor > `usage_by_day`, or paste `supabase/queries/usage-summary.sql` into the SQL editor for one table of totals (last 7 days, all time, iPhone / Android app / website). The App Store "App Privacy" and Play "Data safety" answers change with it (`docs/store/privacy-answers.md`: Product Interaction and Other Diagnostic Data, not linked, Analytics); update both forms when this version is uploaded.

**Reading the iPhone column (checked 23 Dec 2026 against App Store Connect):** iPhone first opens are not App Store downloads. They also count TestFlight installs, App Review's devices and reinstalls. App Store Connect said 6 first-time downloads up to 22 Dec (2 on 19 Dec, 4 on 22 Dec), while the app had counted 24 iPhone first opens. The 10 from before the store launch (16 and 18 Dec) and the 6 on 1.1.0 on 21 Dec (testing and review of 1.1) were not store downloads. For downloads use App Store Connect > Analytics > First-Time Downloads, which runs about a day behind. Our days are each phone's own date (`today()` in `js/metrics.js`, so India time for most players), so a day can sit one off from Apple's.
- 19 Dec 2026: **Apple approved version 1.0.0** (build 5). The next upload was refused: ITMS-90186 "train version '1.0.0' is closed" and ITMS-90062 "CFBundleShortVersionString must be higher than the approved 1.0.0". An approved version takes no more builds, so the app is now **1.1.0** everywhere (iOS MARKETING_VERSION, Android versionName 1.1.0 / versionCode 2, `LIMPA_VERSION`, package.json; `test/store-build.js` checks they agree). Raghav: in App Store Connect add a new iOS version **1.1** (the + next to iOS App), attach the new build, What's New, submit. Every later release bumps the version the same way (`vault/Workflow.md`).
