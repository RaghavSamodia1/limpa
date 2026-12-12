// Server settings for accounts, ratings and friends (Supabase). Both values are public by design: the database's own
// rules (supabase/migrations) decide what a signed-in phone may do. Empty = accounts are off and the app is offline-only.
// Fill in from Supabase: Project Settings > API > Project URL and the "anon public" key. See vault/Launch.md.
window.LIMPA_VERSION = '1.0.0';
window.LIMPA_CONFIG = {
  supabaseUrl: '',
  supabaseKey: '',
  supportEmail: '',
};
