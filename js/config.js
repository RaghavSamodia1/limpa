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
  // Relay logins for online rooms (supabase/functions/turn). Until that function is deployed this answers with an
  // error, and rooms connect without a relay, as before. Empty = never ask.
  relayUrl: 'https://fwwbrbnlgivhpcsminkk.supabase.co/functions/v1/turn',
  // Sign-in codes by phone: shown only once phone sign-in is on in Supabase (vault/Launch.md "Codes by text or WhatsApp").
  // Which of the two buttons to offer; WhatsApp also needs Twilio as the provider.
  phoneCodes: ['sms', 'whatsapp'],
  // Invite notices on Android: only once Firebase is set up (docs/store/build.md, step 0c.6). The iPhone app always offers them.
  pushAndroid: false,
};
