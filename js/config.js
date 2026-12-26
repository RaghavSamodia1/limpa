// Server settings for accounts, ratings and friends (Supabase). Both values are public by design: the database's own
// rules (supabase/migrations) decide what a signed-in phone may do. Empty = accounts are off and the app is offline-only.
// From Supabase: Project Settings > API Keys > the publishable key (sb_publishable_...), and the project URL. See vault/Launch.md.
window.LIMPA_VERSION = '1.1.1';
window.LIMPA_CONFIG = {
  supabaseUrl: 'https://fwwbrbnlgivhpcsminkk.supabase.co',
  supabaseKey: 'sb_publishable_sE1VUC-__FGkgbJXFAqIsA_e9OPDXln',
  supportEmail: 'ferretchaapgames@gmail.com',
  // the App Store's number for the app (apps.apple.com/app/id6848096141): Settings > Rate Limpa Canasta opens its review page
  appStoreId: '6848096141',
  // Sharing the app (26 Dec 2026). App Store Connect > Analytics > Acquisition can count downloads that came from our shared
  // links when they carry the team's provider token: a public number (not a secret) shown in App Store Connect's campaign link
  // maker (Apps > Limpa Canasta > App Analytics > Campaigns, "Generate a campaign link", the pt= part). Empty = plain store links.
  appStoreProvider: '',
  // Relay logins for online rooms (supabase/functions/turn). Until that function is deployed this answers with an
  // error, and rooms connect without a relay, as before. Empty = never ask.
  relayUrl: 'https://fwwbrbnlgivhpcsminkk.supabase.co/functions/v1/turn',
  // Sign-in codes by phone: shown only once phone sign-in is on in Supabase (vault/Launch.md "Codes by text or WhatsApp").
  // Which of the two buttons to offer; WhatsApp also needs Twilio as the provider.
  phoneCodes: ['sms', 'whatsapp'],
  // Sign in with Apple and Google (1.1.1). Each button shows only once its provider is on in Supabase (Authentication >
  // Sign In / Providers), so apps already in the stores pick it up then (docs/store/build.md, step 0d). Apple shows in the
  // iPhone app; on the website and the Android app it also needs Apple's web setup (a Services ID and a secret key that
  // Apple makes you renew every 6 months), so it stays off there until appleOnWeb is true. appScheme: the app's own link
  // that Google's page comes back to (ios Info.plist and the Android manifest list it too).
  signInWith: ['apple', 'google'],
  appleOnWeb: false,
  appScheme: 'io.github.raghavsamodia1.limpa',
  // Invite notices on Android: only once Firebase is set up (docs/store/build.md, step 0c.6). The iPhone app always offers them.
  pushAndroid: false,
};
