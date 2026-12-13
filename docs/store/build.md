# Building and launching the store apps

The store apps are the same web game inside Capacitor (`capacitor.config.json`, app id `io.github.raghavsamodia1.limpa`).
`www/` is built from the site files by `tools/build-www.js`; the native projects `ios/` and `android/` are made once with
`npx cap add` and then committed. Purchases use `cordova-plugin-purchase` (see `js/shop.js`).

## 0. Once: the server (accounts, ratings, friends)
1. supabase.com > New project. Region **Mumbai (ap-south-1)**. Free plan is enough to start.
2. SQL editor: paste and run each file in `supabase/migrations/`, oldest first: `20261212000000_accounts_ratings_friends.sql`, then `20261213000000_ranked_duos.sql` (duo ratings). Each is safe to run again.
3. Authentication > Sign In / Providers > Email: on. "Confirm email": on. Email OTP length 6, expiry 600 s.
4. Authentication > Emails > Templates > **Magic Link** and **Confirm signup**: the body must show the code, for example
   `<h2>Your Limpa's Breakfast code</h2><p style="font-size:28px;letter-spacing:4px"><b>{{ .Token }}</b></p><p>It works for 10 minutes. If you did not ask for it, ignore this email.</p>`
   (The app signs in with the code; it never uses the link.)
4b. Authentication > URL Configuration: **Site URL** `https://raghavsamodia1.github.io/limpa/`, and add the Redirect URL `https://raghavsamodia1.github.io/limpa/**`.
   Until custom SMTP is on, Supabase sends its default email, which has a sign-in **link** instead of a code. The game accepts that link (it comes back to the page it was asked from, signed in), but only on the web and only if these URLs are set.
5. Authentication > Emails > **SMTP settings: custom SMTP** (templates can only be edited once this is on).
   **Fastest, no domain:** make a Gmail for the game (it can also be the support email), turn on 2-Step Verification, then Google Account > Security > App passwords > create one. In Supabase: host `smtp.gmail.com`, port `465`, username = that Gmail, password = the 16-letter app password, sender = that Gmail, sender name `Limpa's Breakfast`. Gmail allows about 500 emails a day; fine for launch. Supabase's own sender only mails the project's team, so real players get nothing without this.
   Cheapest reliable route: a domain (about $10 a year, also gives the support address) and Resend's free plan (3,000 emails a month, 100 a day).
   Verify the domain in Resend, then enter its SMTP host, port 465, user `resend`, the API key as password, sender `codes@<domain>`.
   Then Authentication > Rate limits: emails per hour, raise to about 100.
6. Project Settings > API Keys: copy the **Project URL** and the **publishable key** (`sb_publishable_...`) into `js/config.js`, with the support email.
   The publishable key is safe in the app: the database rules decide what it can do. Never put the secret key in the app.

## 1. Once: the tools
- Node 22 or newer, then `npm install` in the repo.
- iOS: a Mac with the current Xcode, signed in with the Apple Developer account.
- Android: Android Studio (any Mac, Windows or Linux).
- First time only: `npx cap add ios` and `npx cap add android`, then `npm run store:assets` (icons and launch screens from `assets/`). Commit `ios/` and `android/`.

## 2. iOS build
1. `npm run cap:ios` (copies the game into the app and opens Xcode).
2. Target **App** > Signing & Capabilities: your team; add **In-App Purchase**.
3. `ios/App/App/Info.plist`: add `ITSAppUsesNonExemptEncryption` = NO. Display name: Limpa's Breakfast. Only portrait orientations.
4. General: version 1.0.0, build 1 (raise the build number every upload).
5. Product > Archive > Distribute App > App Store Connect.

## 3. Android build
1. `npm run cap:android` (copies and opens Android Studio).
2. `android/app/build.gradle`: `versionCode 1`, `versionName "1.0.0"` (raise versionCode every upload).
3. `android/app/src/main/AndroidManifest.xml`: activity `android:screenOrientation="portrait"`.
4. Build > Generate Signed App Bundle > make an upload key (keep the .jks file and passwords safe, outside the repo) > release `.aab`.

## 4. App Store Connect
1. Agreements, Tax and Banking: accept the **Paid Apps** agreement, add bank and tax details (needed for the Supporter pack and tips). Join the **App Store Small Business Program** (store fee 15% instead of 30%).
2. New app: bundle id above, SKU `limpa`, primary language English.
3. In-App Purchases: `supporter_pack` (Non-Consumable, "Supporter pack", $2.99 tier), `tip_small` (Consumable, "Chai tip", $0.99), `tip_large` (Consumable, "Breakfast tip", $4.99). Each needs a review screenshot of Settings > Support the game.
4. App Privacy, age rating: copy from `privacy-answers.md`. Text: `listing.md`. Privacy policy URL as in `privacy-answers.md`.
5. Add the IAPs to the version, attach the build, submit for review.

## 5. Google Play Console
1. Check the developer account type and date (Settings > Developer account). A **personal account made after 13 Nov 2023 must run a closed test with at least 12 testers for 14 days in a row** before it can publish to everyone.
2. Payments profile set up (needed for in-app products). Store fee is 15% on the first $1M a year by default.
3. Create app > App content: privacy policy, ads (none), app access (all features available; accounts use an email code), content rating, target audience (18+), data safety: `privacy-answers.md`. Account deletion URL: same file.
4. Monetize > In-app products: same three ids and prices as iOS. Activate them.
5. Testing > Closed testing: upload the `.aab`, add testers (an email list or Google Group), share the opt-in link. After 14 days with 12+ testers, apply for production.

## 6. Every release
`vault/Workflow.md` release checklist, then bump `LIMPA_VERSION` in `js/config.js`, the `CACHE` name in `sw.js`, the iOS build number and Android versionCode; `npm run cap:sync`; build both; upload.
