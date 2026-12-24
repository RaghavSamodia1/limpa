# Building and launching the store apps

The store apps are the same web game inside Capacitor (`capacitor.config.json`, app id `io.github.raghavsamodia1.limpa`).
`www/` is built from the site files by `tools/build-www.js`; the native projects `ios/` and `android/` were made with
`npx cap add` and are committed (14 Dec 2026), already set up: portrait only, iPhone only, version 1.0.0 build 1,
`ITSAppUsesNonExemptEncryption` = NO, icons and launch screens. Purchases use `cordova-plugin-purchase` (see `js/shop.js`).
**Step by step for both stores, with every text to paste: `listing-guide.md`, or `START HERE.html` in the store kit (`npm run store:kit`).**

## 0. Once: the server (accounts, ratings, friends)
1. supabase.com > New project. Region **Mumbai (ap-south-1)**. Free plan is enough to start.
2. SQL editor: paste and run each file in `supabase/migrations/`, oldest first: `20261212000000_accounts_ratings_friends.sql`, then `20261213000000_ranked_duos.sql` (duo ratings). Each is safe to run again.
3. Authentication > Sign In / Providers > Email: on. "Confirm email": on. Email OTP length 6, expiry 600 s.
4. Authentication > Emails > Templates > **Magic Link** and **Confirm signup**: the body must show the code, for example
   `<h2>Your Limpa Canasta code</h2><p style="font-size:28px;letter-spacing:4px"><b>{{ .Token }}</b></p><p>It works for 10 minutes. If you did not ask for it, ignore this email.</p>`
   (The app signs in with the code; it never uses the link.)
4b. Authentication > URL Configuration: **Site URL** `https://raghavsamodia1.github.io/limpa/`, and add the Redirect URL `https://raghavsamodia1.github.io/limpa/**`.
   Until custom SMTP is on, Supabase sends its default email, which has a sign-in **link** instead of a code. The game accepts that link (it comes back to the page it was asked from, signed in), but only on the web and only if these URLs are set.
5. Authentication > Emails > **SMTP settings: custom SMTP** (templates can only be edited once this is on).
   **Fastest, no domain:** make a Gmail for the game (it can also be the support email), turn on 2-Step Verification, then Google Account > Security > App passwords > create one. In Supabase: host `smtp.gmail.com`, port `465`, username = that Gmail, password = the 16-letter app password, sender = that Gmail, sender name `Limpa Canasta`. Gmail allows about 500 emails a day; fine for launch. Supabase's own sender only mails the project's team, so real players get nothing without this.
   Cheapest reliable route: a domain (about $10 a year, also gives the support address) and Resend's free plan (3,000 emails a month, 100 a day).
   Verify the domain in Resend, then enter its SMTP host, port 465, user `resend`, the API key as password, sender `codes@<domain>`.
   Then Authentication > Rate limits: emails per hour, raise to about 100.
6. Project Settings > API Keys: copy the **Project URL** and the **publishable key** (`sb_publishable_...`) into `js/config.js`, with the support email.
   The publishable key is safe in the app: the database rules decide what it can do. Never put the secret key in the app.

## 0b. Once: the relay for online rooms
Two phones on some mobile networks cannot reach each other directly; then the game must pass through a TURN relay.
The free Open Relay the app used to list was shut down, so without this step those players cannot join a room
(everyone else still connects directly). Cloudflare runs the relay; a small Supabase function hands each phone a
login that lasts 6 hours (`supabase/functions/turn/index.ts`). The app already asks it (`relayUrl` in `js/config.js`).
1. dash.cloudflare.com: make a free account. **Realtime > TURN Server > Create**, name it `limpa`. Copy the **Turn Token ID**
   and the **API Token** (shown once; if lost, make a new key). Not **Serverless SFU**: its App ID looks the same but
   Cloudflare answers the function with 404. Cloudflare may ask for a payment method: the relay costs
   $0.05 per GB it carries, after a free 1,000 GB a month (Cloudflare's TURN FAQ, checked 15 Dec 2026; one Realtime page
   says the free part needs their SFU, so watch the first bill). A guest receives about 1.1 MB per game, so the free part
   covers roughly 900,000 relayed games a month, and even without it 10,000 games through the relay is under $5,
   and most games never use it.
2. Supabase dashboard > **Edge Functions > Secrets**: add `CF_TURN_KEY_ID` (the Turn Token ID) and `CF_TURN_KEY_SECRET` (the API Token).
   After changing them, deploy the function again: it reads them when it starts.
3. **Edge Functions > Deploy a new function > Via Editor**: set the name to `turn` before deploying (the editor makes up a name otherwise, and a function can't be renamed), paste all of `supabase/functions/turn/index.ts`,
   Deploy. Then in the function's settings turn **off** "Verify JWT" (guests join rooms without signing in).
   Or from the repo: `npx supabase login`, then `npx supabase functions deploy turn --no-verify-jwt --project-ref fwwbrbnlgivhpcsminkk`.
4. Check: `curl -H "Origin: https://raghavsamodia1.github.io" https://fwwbrbnlgivhpcsminkk.supabase.co/functions/v1/turn`
   prints `{"iceServers":[...` with `turn.cloudflare.com` in it. (Opening the address in a browser says "Not from the
   game": it only answers the game.) "Relay not set up" means the secrets are missing.
5. In the game: join a room from a phone, then Settings shows *Last online join: 1.2 s, direct* (or *through the relay*).

## 0c. Once: invite notices (iPhone; Android later)
When a friend invites you, your phone shows "Sam invited you to play Limpa Canasta. Tap to join room 482913",
even with the app closed. The app keeps its phone's notification address on the server (only after the player taps
**Turn on** on the Friends screen), and `supabase/functions/push/index.ts` sends the notice through Apple. Until these
steps are done, invites still work exactly as before (the banner while the app is open); nothing breaks.
1. **Supabase > SQL editor**: run all of `supabase/migrations/20261219000000_invite_notices.sql`.
2. **developer.apple.com > Account > Certificates, Identifiers & Profiles**:
   - **Identifiers** > `io.github.raghavsamodia1.limpa` > tick **Push Notifications** > Save (no certificate needed; ignore "Configure").
   - **Keys** > **+** > name it `Limpa push`, tick **Apple Push Notifications service (APNs)** > Configure: Environment
     **Sandbox & Production**, Key Restriction **Team Scoped (All Topics)** > Save > Continue > Register > **Download**.
     The file `AuthKey_XXXXXXXXXX.p8` downloads **once only**: keep it safe (a password manager), never in git or chat.
     Note the **Key ID** (the 10 characters in the file name) and your **Team ID** (top right of the page, also 10 characters).
3. **Supabase > Edge Functions > Secrets**, add three: `APNS_KEY_ID` = the Key ID, `APNS_TEAM_ID` = the Team ID,
   `APNS_KEY` = the whole text of the .p8 file (open it in TextEdit, copy everything including the BEGIN and END lines).
   Or from Terminal in the repo: `npx supabase secrets set --project-ref fwwbrbnlgivhpcsminkk APNS_KEY_ID=… APNS_TEAM_ID=… APNS_KEY="$(cat ~/Downloads/AuthKey_….p8)"`.
4. **Edge Functions > Deploy a new function > Via Editor**: name it `push` before deploying, paste all of
   `supabase/functions/push/index.ts`, Deploy. Leave **Verify JWT on** (only signed-in players send invites).
   Or: `npx supabase functions deploy push --project-ref fwwbrbnlgivhpcsminkk`.
5. Check with two iPhones on TestFlight builds from 19 Dec on, both signed in and friends: on the second, Friends >
   Invite notices > **Turn on** > Allow, then close the app. On the first, start a room and Invite. The second phone
   shows the notice; tapping it opens the room. (A build run from Xcode over a cable uses Apple's test servers: set the
   secret `APNS_HOST` = `api.sandbox.push.apple.com` while testing that way, and delete it afterwards.)
6. Android, once the Play app exists: make a Firebase project for `io.github.raghavsamodia1.limpa`, put its
   `google-services.json` in `android/app/`, add the secret `FCM_SERVICE_ACCOUNT` (Firebase > Project settings >
   Service accounts > Generate new private key: the whole JSON), and set `pushAndroid: true` in `js/config.js`.
   Until then Android phones never ask (the Firebase library would crash without that file).

## 0d. Once: Sign in with Apple and Google (1.1.1)
The sign-in screen shows **Continue with Apple** (iPhone app) and **Continue with Google** (everywhere) above the email
box, but each button appears only once its provider is switched on in Supabase, so these steps can come after the
release, except step A1. The same email signs in to the same account, so a player who used an email code and then
taps Continue with Google with the same Gmail keeps their rating. Type every key and secret straight into the Apple,
Google or Supabase page it belongs to, never into a chat or a file in this repo.

**Apple (iPhone app)**
1. **Before the 1.1.1 build:** developer.apple.com > Certificates, Identifiers & Profiles > Identifiers >
   `io.github.raghavsamodia1.limpa` > tick **Sign In with Apple** (Enable as a primary App ID) > Save. The app now asks for
   this capability (`ios/App/App/App.entitlements`), and the build's signing fails without it.
2. Supabase > Authentication > Sign In / Providers > **Apple** > Enable. **Client IDs:** `io.github.raghavsamodia1.limpa`.
   Leave the secret key empty (it is only for Apple on the website, which stays off). Save.
3. Deleting an account must also take the app off the person's Apple ID (Apple's rule for Sign in with Apple):
   developer.apple.com > Keys > **+** > name it *Limpa Sign in with Apple*, tick **Sign in with Apple** > Configure >
   primary App ID `io.github.raghavsamodia1.limpa` > Save > Continue > Register > **Download** the `AuthKey_….p8`
   (Apple gives it only once) and note its **Key ID**.
4. Supabase > Edge Functions > Secrets: `APPLE_SIGNIN_KEY_ID` (the Key ID), `APPLE_SIGNIN_KEY` (open the `.p8` in
   TextEdit and paste all of it). The Team ID is already there as `APNS_TEAM_ID`.
5. Deploy on the Mac, in `~/limpa`: `npx supabase functions deploy apple-revoke --project-ref fwwbrbnlgivhpcsminkk`.
   Until then deleting still works; only the Apple ID clean-up is skipped.
6. Optional, for players who pick **Hide My Email**: developer.apple.com > Services > Sign in with Apple for Email
   Communication > add the address the sign-in codes come from, so emails to their private relay address get through.

**Google (website, iPhone and Android apps)**
1. console.cloud.google.com > new project *Limpa Canasta* > Google Auth Platform > **Branding**: app name Limpa Canasta,
   your support email; authorized domains `fwwbrbnlgivhpcsminkk.supabase.co` and `raghavsamodia1.github.io`; privacy
   policy `https://raghavsamodia1.github.io/limpa/privacy.html`. Skip the logo for now (a logo makes Google check the brand
   first, which takes days). **Audience:** External, then **Publish app**. Data access: only email, profile and openid,
   which need no review.
2. **Clients** > Create client > **Web application**, name *Limpa Supabase*. Authorized JavaScript origins
   `https://raghavsamodia1.github.io`; Authorized redirect URIs `https://fwwbrbnlgivhpcsminkk.supabase.co/auth/v1/callback`.
   Create.
3. Supabase > Authentication > Sign In / Providers > **Google** > Enable, with the **Client ID** and **Client secret**
   from step 2 > Save.
4. Supabase > Authentication > URL Configuration > Redirect URLs: add `io.github.raghavsamodia1.limpa://auth` (the store
   apps come back to this from Google's page). The website's `https://raghavsamodia1.github.io/limpa/**` is there from 4b.
5. Check: on the website, Sign in > Continue with Google. Google's page names `fwwbrbnlgivhpcsminkk.supabase.co`; showing
   "Limpa Canasta" there instead needs Supabase's custom domain add-on (paid), so later if ever.

**Apple on the website and Android** stays off (`appleOnWeb: false` in `js/config.js`): it needs a Services ID with the
site's domain and Supabase's callback, and a secret key in Supabase that Apple makes you renew every 6 months.

## 1. Once: the tools
- **Node 24 or newer** (Capacitor 9 refuses older), then `npm install` in the repo.
- iOS: a Mac with the current Xcode, signed in with the Apple Developer account.
- Android: Android Studio (any Mac, Windows or Linux).
- `ios/` and `android/` are in the repo already. After changing the icon art: `npm run store:assets` (icons and launch screens from `assets/`).

## 2. iOS build
1. `npm run cap:ios` (copies the game into the app and opens Xcode).
2. Target **App** > Signing & Capabilities: your team; **In-App Purchase** capability optional (on for every app ID; `cordova-plugin-purchase` links StoreKit itself). A new team needs one registered device before Xcode can make a profile ("Your team has no devices…"): plug the iPhone in, trust the Mac, select it once as the run destination.
3. (Done in the repo: export compliance, display name, portrait, iPhone only, version 1.0.0 build 1. Raise the build number every upload.)
4. Create the app in App Store Connect first (section 4, step 2): an upload with no app record never arrives. Then device **Any iOS Device (arm64)**, Product > Archive > Distribute App > App Store Connect, and wait for Xcode's upload-succeeded message.
5. Or **Xcode Cloud** (Apple builds it from GitHub, no Mac build needed): Xcode > Integrate > Create Workflow, action **Archive - iOS**,
   Deployment Preparation **TestFlight and App Store** (the Default workflow only builds, which never reaches TestFlight).
   Xcode Cloud starts from a bare clone, so `ios/App/ci_scripts/ci_post_clone.sh` fetches Node 24 from nodejs.org
   (checksum-checked; Homebrew's node install broke mid-download) and runs `npm install`, `tools/build-www.js` and
   `npx cap sync ios` first. Without it the build stops at "Could not resolve package dependencies… doesn't exist in file
   system" (16 Dec 2026). Start a new build to pick up a fix: **Rebuild** reuses the old commit. Xcode Cloud sets the
   build number itself. TestFlight's "What to test" note: `ios/App/TestFlight/WhatToTest.en-US.txt`.

## 3. Android build
1. `npm run cap:android` (copies and opens Android Studio).
2. (Done in the repo: `versionCode 1`, `versionName "1.0.0"` in `android/app/build.gradle`, portrait in the manifest. Raise versionCode every upload.)
3. Build > Generate Signed App Bundle > make an upload key (keep the .jks file and passwords safe, outside the repo) > release `.aab`.
   Or from Terminal on the Mac (how the first bundle was made, 15 Dec 2026; macOS Terminal is zsh, so `read -s "P?…"`, not `read -p`):
   ```
   mkdir -p ~/Keys && "/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool" -genkeypair -keystore ~/Keys/limpa-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 9125 -dname "CN=Raghav Samodia, C=IN"
   cd ~/limpa/android && export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" && read -s "P?Key password: " && echo && ./gradlew bundleRelease -Pandroid.injected.signing.store.file="$HOME/Keys/limpa-upload.jks" -Pandroid.injected.signing.store.password="$P" -Pandroid.injected.signing.key.alias=upload -Pandroid.injected.signing.key.password="$P"; unset P
   ```
   The first line only once (it makes the key). The bundle is then `android/app/build/outputs/bundle/release/app-release.aab`. For an update, raise `versionCode` in `android/app/build.gradle` first.
   The unsigned release bundle was built from this project on 14 Dec 2026 (`./gradlew bundleRelease`, Android SDK 37), so it compiles.

## 4. App Store Connect
1. Agreements, Tax and Banking: accept the **Paid Apps** agreement, add bank and tax details (needed for the Supporter pack and tips). Join the **App Store Small Business Program** (store fee 15% instead of 30%).
2. New app: bundle id above, SKU `limpa`, primary language English.
3. In-App Purchases: `supporter_pack` (Non-Consumable, "Supporter pack", ₹199), `tip_small` (Consumable, "Chai tip", ₹99), `tip_large` (Consumable, "Breakfast tip", ₹499; base country India, Apple sets the rest). Each needs a review screenshot of Settings > Support the game.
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
