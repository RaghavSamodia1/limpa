# Putting Limpa's Breakfast on the App Store and Google Play

This guide goes with the store kit (`npm run store:kit` makes it; it is the folder **Limpa store kit**). Follow it top to
bottom. Every piece of store text is in a box with a **Copy** button: copy, then paste into the store's field.
The kit's folders hold every picture the stores ask for, at the sizes they ask for.

**Time:** about 2 hours for the App Store, 1 hour for Google Play, then the stores' review (1 to 3 days on Apple;
on Google, a new personal account first needs a 14-day closed test, see Part 2, step 5).

**Already done in the code, so you can skip it:** app id `io.github.raghavsamodia1.limpa`, version 1.0.0 (build 1),
portrait only, iPhone only (so no iPad screenshots), app icons and launch screens, the export-compliance answer,
and the server settings in `js/config.js`.

## Before you start (once)

1. **Accounts.** Apple Developer Program ($99 a year, developer.apple.com/programs) and Google Play Console
   ($25 once, play.google.com/console). Both ask you to verify who you are, which can take a few days, so start these first.
2. **Node 24 or newer** on the Mac (`node -v` to check; get the LTS from nodejs.org). The store tools refuse older versions.
3. **Xcode** (you have it): open it once and sign in at Xcode > Settings > Accounts with your Apple Developer account.
4. **Android Studio** from developer.android.com/studio. Open it once and let it install the Android SDK.
5. **The code:** in Terminal,
   `git clone https://github.com/RaghavSamodia1/limpa.git`, then `cd limpa`, then `npm install`.
   (Already cloned? `git pull` and `npm install`.)
6. **The relay for online rooms** (about 10 minutes, any time before launch): a Cloudflare key and a small Supabase
   function, so friends on mobile networks that block direct connections can still join a room.
   Steps: `docs/store/build.md`, section 0b.

# Part 1: App Store

## 1. Build and upload the app (Xcode)

1. In the `limpa` folder: `npm run cap:ios`. It copies the game into the iPhone app and opens Xcode.
2. In Xcode's left column click **App** (the blue icon at the top), then the **App** target, then **Signing & Capabilities**.
   Tick **Automatically manage signing** and choose your **Team**.
   A new account has no devices yet, so Xcode says "Your team has no devices from which to generate a provisioning
   profile". Fix: plug your iPhone into the Mac, unlock it, tap **Trust**, and pick it once in the device menu at the top
   of the window (click **Register Device** or **Try Again** if Signing & Capabilities offers it). The red error goes away.
3. Optional: **+ Capability** > **In-App Purchase**. Not in the list? Skip it: In-App Purchase is on for every app ID, and
   the purchase plugin links StoreKit itself, so purchases work without it.
4. At the top of the window, set the device to **Any iOS Device (arm64)**.
5. **First do step 3 below (Create the app)** in App Store Connect: until the app exists there, an upload has nowhere to go.
6. **Product > Archive.** When the Organizer window opens: **Distribute App > App Store Connect > Distribute**.
   Keep the defaults and wait for Xcode's message that the upload succeeded. Apple then processes it in 10 to 30 minutes
   and emails you when it is ready; no email means it did not arrive (an archive made earlier is still in
   **Window > Organizer > Archives**, so you can distribute it again without rebuilding).
   Archive greyed out? The device at the top must be **Any iOS Device (arm64)**, not a simulator.

**Or let Apple build it (Xcode Cloud).** Xcode > **Integrate > Create Workflow** (or the Cloud tab in the Report navigator),
pick the `limpa` repository and the **App** scheme, action **Archive - iOS** with Deployment Preparation **TestFlight and App Store**,
then **Start Build** (never **Rebuild** on a failed build: it reuses that build's old commit). The repo's `ios/App/ci_scripts/ci_post_clone.sh` prepares the bare clone (Node, `npm install`,
`npx cap sync ios`); a build started before it was on `main` fails with "Could not resolve package dependencies".
Finished builds appear in App Store Connect > TestFlight, numbered by Xcode Cloud.

Want to try it on your own iPhone first? Plug it in, pick it as the device, and press the Play button.

## 2. Agreements, money and the EU (once)

1. App Store Connect (appstoreconnect.apple.com) > **Business**: accept the **Paid Apps** agreement and fill in bank and
   tax details. In-app purchases do not work without it.
2. Join the **App Store Small Business Program** (developer.apple.com/app-store/small-business-program): Apple then takes
   15% instead of 30%.
3. **EU Digital Services Act:** App Store Connect asks whether you are a "trader". Selling in-app purchases usually makes
   you one, and then your address, phone and email are shown on the EU store pages. If you'd rather not, say you are a
   trader later and leave the EU countries out in step 5.

## 3. Create the app

**Apps > + > New App:** platform **iOS**; primary language **English (U.S.)**; bundle ID
`io.github.raghavsamodia1.limpa` (in the list once Xcode's automatic signing has registered it; if not, developer.apple.com > Certificates, Identifiers & Profiles > Identifiers > + > App IDs > App, Explicit, that bundle ID); SKU `limpa`;
user access **Full Access**. Name:

{{copy:name}}

## 4. App Information (left column)

Subtitle:

{{copy:subtitle}}

- **Category:** primary **Games**, subcategory **Card**; secondary **Games > Board**.
- **Content rights:** the app does not contain, show or access third-party content.
- **Age rating:** Edit, then answer as in *Privacy and age answers* at the end of this guide.

## 5. Pricing and Availability

Price **Free (USD 0.00)**. Availability: all countries (or leave out the EU, see step 2).

## 6. App Privacy

Privacy policy URL:

{{copy:privacy}}

Then **Get Started** under Data Types and answer as in the App Store table under *Privacy and age answers* at the end.

## 7. In-app purchases

**Monetization > In-App Purchases > +**, three times. For each: type, reference name, product ID and price as below;
under **App Store Localization > + > English (U.S.)** the display name and description (required: without it the
purchase can't go to review); under **Review Information** the screenshot
`App Store/In-app purchase review.jpg` (the same picture for all three) and the review note.

| Type | Reference name and display name | Product ID | Price |
|---|---|---|---|
| Non-Consumable | Supporter pack | `supporter_pack` | ₹199 |
| Consumable | Chai tip | `tip_small` | ₹99 |
| Consumable | Breakfast tip | `tip_large` | ₹499 |

Prices are set in rupees with **India** as the base country (Price Schedule > Add Pricing > Base Country or Region); Apple fills in every other country from them. The app shows each player Apple's price in their own currency.

Descriptions (one each, in the same order):

{{copy:iap_pack}}

{{copy:iap_tip_small}}

{{copy:iap_tip_large}}

Review note (the same for all three):

{{copy:iap_review}}

## 8. The version page (1.0 Prepare for Submission)

1. **iPhone screenshots:** drag the files from `App Store/Screenshots iPhone 6.9` into **6.9" Display**, in their order.
   (Asked for 6.5" as well? Use `App Store/Screenshots iPhone 6.5`. For 6.1" or 6.3": `App Store/Screenshots iPhone 6.3`, 1206 x 2622.)

{{shots:App Store/Screenshots iPhone 6.9}}

   **Header and Search Results** (the tab next to the screenshots under Product Page Information, where your
   App Store Connect shows it): **Header** takes `App Store/Product page/Header 3840x1646.png`, **Search Results** takes
   `App Store/Product page/Search results 3840x2560.jpg`. Both are made for Apple's safe area, so nothing that matters
   is lost when a phone crops them. Use the **Preview** there to see them in place. They go to review with the version.

{{shots:App Store/Product page}}

2. Promotional text:

{{copy:promo}}

3. Description:

{{copy:description}}

4. Keywords:

{{copy:keywords}}

5. Support URL and Marketing URL (the same):

{{copy:support}}

6. Version `1.0.0`. Copyright:

{{copy:copyright}}

7. **Build:** + and pick the newest build (from step 1; Xcode Cloud numbers them itself, so it may not be 1).
8. **In-App Purchases and Subscriptions:** + and tick all three from step 7.
   (The first in-app purchases must go to review with a new version: this is how. A purchase submitted on its own says
   "add an app version"; if the version is already waiting for review, Cancel Submission, add the three, submit again.)
   Leave **Game Center** unticked: the app doesn't use it, and ticking it blocks submission ("add the
   com.apple.developer.game-center key"). Keep the version number at `1.0` to match the build (1.0.0).
9. **App Review Information:** sign-in required **No**; your name, phone and the support email:

{{copy:email}}

   Notes:

{{copy:review}}

10. **Version Release:** *Manually release this version* lets you pick the day.
11. **Add for Review > Submit to App Review.** Review usually takes 1 to 3 days; Apple emails you.

# Part 2: Google Play

## 1. Build the signed app bundle (Android Studio)

1. In the `limpa` folder: `npm run cap:android`. It copies the game into the Android app and opens Android Studio.
   Let it finish "Gradle sync" (a minute or two the first time; accept any SDK it offers to install).
2. **Build > Generate Signed App Bundle or APK > Android App Bundle > Next.**
3. **Create new…** key store: save it as `limpa-upload.jks` **outside** the `limpa` folder (for example in a
   `Keys` folder), alias `upload`, strong passwords kept in your password manager. Lose this file and you cannot update
   the app without asking Google to reset it, so back it up.
4. **Next > release > Create.** The file is `android/app/release/app-release.aab`.

## 2. Create the app

Play Console > **Create app**: default language **English (United States)**; **Game**; **Free**; tick the declarations.
App name:

{{copy:name}}

## 3. Set up your app (Dashboard > "Set up your app")

- **Privacy policy:**

{{copy:privacy}}

- **App access:** *All or some functionality is restricted*, then add one instruction, name "Optional account":

{{copy:access}}

- **Ads:** No, the app contains no ads.
- **Content rating:** start the questionnaire, category **Game**, answers as in *Privacy and age answers*.
- **Target audience:** **18 and over** only.
- **News app:** No. **Government app:** No. **Financial features:** none. **Health:** No.
- **Advertising ID:** No, the app does not use an advertising ID.
- **Data safety:** as in the Google Play table under *Privacy and age answers*. Account deletion URL:

{{copy:delete}}

- **Store settings:** category **Game > Card**; tags such as Card, Multiplayer, Offline, Casual; contact email:

{{copy:email}}

  and website:

{{copy:support}}

## 4. Main store listing (Grow users > Store presence > Main store listing)

Short description:

{{copy:short}}

Full description:

{{copy:description}}

- **App icon:** `Google Play/App icon 512.png`
- **Feature graphic:** `Google Play/Feature graphic 1024x500.png`
- **Phone screenshots:** every file in `Google Play/Screenshots phone`, in order.

{{shots:Google Play/Screenshots phone}}

## 5. Closed test (new personal accounts must do this first)

A personal developer account made after 13 November 2023 must run a closed test with at least **12 testers** who stay
opted in for **14 days in a row** before the app can go to everyone. (An organisation account, or an older personal one,
can skip to step 7 and publish straight to Production.)

1. **Test and release > Testing > Closed testing > Create track** (or use the *Alpha* track). Countries: all.
2. **Testers:** create an email list with 12 or more Gmail addresses (family, friends) and save.
3. **Create new release:** upload `app-release.aab`; when asked, let Google manage the app signing key (recommended).
   Release name `1.0.0 (1)`. Release notes:

{{copy:whatsnew}}

4. **Next > Save > Send for review.** Once approved, copy the **opt-in link** from the track's Testers tab and send it to
   your testers: each one taps it, accepts, then installs from Play. The 14 days count from when 12 are opted in.

## 6. In-app products (once the first bundle is uploaded)

**Settings > Payments profile:** set it up (needed to sell anything). Then **Monetize with Play > Products >
In-app products > Create product**, three times, with the same product IDs, names and prices as the App Store table in
Part 1, step 7, and the descriptions from there. Then **Activate** each one.

## 7. Production

After the 14 days: **Dashboard > Apply for production** and answer the questions about your test. Once Google says yes:
**Production > Create new release > Add from library** (the same bundle) > release notes as above > **Start rollout**.

# Part 3: Extra artwork (optional)

None of this is needed to go live. Each picture is made by `npm run store:kit` from the app itself, so it stays current.

## App Store: an In-App Event for 1.1

An event card shows on your product page, in search and on the Today and Games tabs, with its own page behind it.
Open the app in App Store Connect, then **In-App Events** in the left column (under Features) and **+**, once version 1.1.0 is live. Badge: **Major Update**. Event start and end: up to 31 days,
starting the day 1.1.0 goes live. Purpose: **Appropriate for all users**. Leave the deep link empty (the event opens the app).

Text (in English, U.S.):

{{copy:ev_name}}

{{copy:ev_short}}

{{copy:ev_long}}

- **Event card media (16:9):** `App Store/In-App Event/Event card 1920x1080.jpg`
- **Event details page media (9:16):** `App Store/In-App Event/Event details 1080x1920.jpg`

Neither picture has words on it: Apple lays the event name and description over them. The event goes to App Review like an update.

## App Store: promoted in-app purchases

Lets the three purchases show on your product page and in search. For each purchase:
**Monetization > In-App Purchases > (the purchase) > App Store Promotion > Promotional Image**, then upload its picture
(1024 × 1024, no words or prices, as Apple asks). If App Store Connect then offers a **Promote** switch or an order for promoted purchases, turn all three on. The app already finishes a purchase that starts in the App Store.

{{shots:App Store/Promoted purchases}}

## Google Play: promotional content

If **Grow users > Promotional content** shows in your Console, make an offer or a **Major update** for 1.1 and use
`Google Play/Promotional content 1920x1080.jpg` as its image (no words on it, for the same reason).

## Social banners

In the `Social` folder, ready to post:

- **Link preview 1200x630:** already on the site; WhatsApp, iMessage, X and Facebook show it when someone shares `raghavsamodia1.github.io/limpa`.
- **Instagram post 1080x1080** and **Story and WhatsApp status 1080x1920.**
- **X header 1500x500** (the words sit right, clear of your profile picture) and **Facebook cover 1640x624** (the words stay clear of the phone crop).
- **Banner 1920x1080:** anywhere wide, such as YouTube, Discord or a press note.

{{shots:Social}}

# Every update after this

1. Run the release checklist in `vault/Workflow.md`.
2. Raise the version: `LIMPA_VERSION` in `js/config.js`; iOS build number in Xcode (target App > General > Build);
   Android `versionCode` (+1) and `versionName` in `android/app/build.gradle`.
3. `npm run cap:sync`, then build and upload as in Part 1 step 1 and Part 2 step 1, and submit with a short "What's new".
