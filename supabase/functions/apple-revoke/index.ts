// Sign in with Apple, account deletion: Apple asks apps that offer Sign in with Apple to revoke their access to the
// person's Apple ID when the account is deleted, so the app also comes off Settings > Apple ID > Sign in with Apple.
// The iPhone app asks Apple's sheet for a fresh one-time code (the person confirms with Face ID) and sends it here with
// its sign-in. This swaps the code for the app's token at Apple and revokes that token at once. Nothing is stored.
// The app deletes the account right after, whether or not this worked (js/account.js, revokeApple).
//
// Set up once (docs/store/build.md, step 0d):
//   secrets    APPLE_SIGNIN_KEY_ID, APPLE_SIGNIN_KEY (the whole AuthKey_….p8 of a key with Sign in with Apple ticked),
//              APPLE_TEAM_ID (falls back to APNS_TEAM_ID); optional APPLE_CLIENT_ID (the app's bundle id by default)
//   deploy     npx supabase functions deploy apple-revoke --project-ref fwwbrbnlgivhpcsminkk
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase itself.

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const KEY_ID = Deno.env.get('APPLE_SIGNIN_KEY_ID') ?? '';
const KEY = Deno.env.get('APPLE_SIGNIN_KEY') ?? '';
const TEAM_ID = Deno.env.get('APPLE_TEAM_ID') ?? Deno.env.get('APNS_TEAM_ID') ?? '';
const CLIENT_ID = Deno.env.get('APPLE_CLIENT_ID') ?? 'io.github.raghavsamodia1.limpa';

const ORIGINS = new Set(['https://raghavsamodia1.github.io', 'capacitor://localhost', 'https://localhost', 'http://localhost', 'null']);
const isLocal = (o: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = ''; bytes.forEach((x) => { s += String.fromCharCode(x); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const pemBytes = (pem: string) => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));

// Apple's "client secret": a short-lived token signed with the Sign in with Apple key (ES256)
async function clientSecret() {
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(KEY), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64url(JSON.stringify({ alg: 'ES256', kid: KEY_ID }))}.${b64url(JSON.stringify({ iss: TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: CLIENT_ID }))}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(data));   // raw r||s, as JWS wants
  return `${data}.${b64url(sig)}`;
}
async function apple(path: string, form: Record<string, string>) {
  const r = await fetch(`https://appleid.apple.com/auth/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${path} ${r.status} ${text.slice(0, 120)}`);
  return text ? JSON.parse(text) : {};
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  const allowed = !origin || ORIGINS.has(origin) || isLocal(origin);
  const head: Record<string, string> = {
    'Access-Control-Allow-Origin': origin && allowed ? origin : 'https://raghavsamodia1.github.io',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin',
  };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: head });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  if (!allowed) return reply(403, { error: 'Not from the game' });
  if (!SB_URL || !SERVICE || !KEY || !KEY_ID || !TEAM_ID) return reply(503, { error: 'Not set up' });

  // only a signed-in player can ask (their own sign-in, checked by Supabase Auth)
  const who = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: req.headers.get('authorization') ?? '' } });
  if (!who.ok) return reply(401, { error: 'Sign in first' });
  const code = String((await req.json().catch(() => ({})) as { code?: unknown }).code ?? '');
  if (!/^[\w.\-]{10,400}$/.test(code)) return reply(400, { error: 'No code' });

  try {
    const secret = await clientSecret();
    const tok = await apple('token', { client_id: CLIENT_ID, client_secret: secret, code, grant_type: 'authorization_code' }) as { refresh_token?: string; access_token?: string };
    const token = tok.refresh_token ?? tok.access_token ?? '';
    if (!token) return reply(502, { error: 'Apple gave no token' });
    await apple('revoke', { client_id: CLIENT_ID, client_secret: secret, token, token_type_hint: tok.refresh_token ? 'refresh_token' : 'access_token' });
    return reply(200, { revoked: true });
  } catch (e) {
    console.log('apple-revoke failed:', String(e));
    return reply(502, { error: 'Apple did not take it' });
  }
});
