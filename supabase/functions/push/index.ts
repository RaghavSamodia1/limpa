// Invite notices: "Sam invited you to a game", on a friend's phone even when the app is closed.
// After invite_friend succeeds, the sender's phone calls this with its sign-in. This claims that invite once
// (claim_invite_push, so asking twice never sends two notices), then sends the notice to each of the friend's phones:
// iPhones through Apple (APNs), Android phones through Google (Firebase Cloud Messaging). The notice carries the room
// code; tapping it opens the app in that room. Dead phones Apple or Google report are forgotten.
//
// Set up once (docs/store/build.md, step 0c):
//   migration  supabase/migrations/20261219000000_invite_notices.sql in the SQL editor
//   secrets    APNS_KEY_ID, APNS_TEAM_ID, APNS_KEY (the whole AuthKey_….p8 file); optional FCM_SERVICE_ACCOUNT (Android)
//   deploy     npx supabase functions deploy push --project-ref fwwbrbnlgivhpcsminkk
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase itself.

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const APNS_KEY_ID = Deno.env.get('APNS_KEY_ID') ?? '';
const APNS_TEAM_ID = Deno.env.get('APNS_TEAM_ID') ?? '';
const APNS_KEY = Deno.env.get('APNS_KEY') ?? '';
const APNS_TOPIC = Deno.env.get('APNS_TOPIC') ?? 'io.github.raghavsamodia1.limpa';
// TestFlight and App Store builds use Apple's production servers; a build run from Xcode on a cable uses sandbox
const APNS_HOST = Deno.env.get('APNS_HOST') ?? 'api.push.apple.com';
const FCM_ACCOUNT = Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '';

const ORIGINS = new Set(['https://raghavsamodia1.github.io', 'capacitor://localhost', 'https://localhost', 'http://localhost', 'null']);
const isLocal = (o: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

// ------------------------------------------------------------------ small helpers
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = ''; bytes.forEach((x) => { s += String.fromCharCode(x); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const pemBytes = (pem: string) => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
async function jwt(header: Record<string, unknown>, claims: Record<string, unknown>, key: CryptoKey, alg: AlgorithmIdentifier | EcdsaParams) {
  const data = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign(alg, key, new TextEncoder().encode(data));   // ECDSA here is already the raw r||s JWS wants
  return `${data}.${b64url(sig)}`;
}
async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(`${fn}: ${r.status}`);
  return r.status === 204 ? null : r.json();
}

// ------------------------------------------------------------------ Apple
let apnsJwt = { token: '', at: 0 };
async function apnsToken() {
  const now = Math.floor(Date.now() / 1000);
  if (apnsJwt.token && now - apnsJwt.at < 45 * 60) return apnsJwt.token;   // Apple wants it renewed within the hour
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(APNS_KEY), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  apnsJwt = { token: await jwt({ alg: 'ES256', kid: APNS_KEY_ID }, { iss: APNS_TEAM_ID, iat: now }, key, { name: 'ECDSA', hash: 'SHA-256' }), at: now };
  return apnsJwt.token;
}
async function sendApple(device: string, title: string, body: string, data: Record<string, string>) {
  const r = await fetch(`https://${APNS_HOST}/3/device/${device}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await apnsToken()}`, 'apns-topic': APNS_TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 600),   // an invite is stale after ten minutes
      'apns-collapse-id': `invite-${data.room}`,
    },
    body: JSON.stringify({ aps: { alert: { title, body }, sound: 'default', 'thread-id': 'invites' }, ...data }),
  });
  if (r.ok) return 'sent';
  const why = await r.json().catch(() => ({})) as { reason?: string };
  return r.status === 410 || ['BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic'].includes(why.reason ?? '') ? 'gone' : `apple ${r.status} ${why.reason ?? ''}`;
}

// ------------------------------------------------------------------ Google
let fcm = { token: '', exp: 0, project: '' };
async function fcmToken() {
  const now = Math.floor(Date.now() / 1000);
  if (fcm.token && now < fcm.exp - 120) return fcm;
  const sa = JSON.parse(FCM_ACCOUNT) as { client_email: string; private_key: string; project_id: string };
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const assertion = await jwt({ alg: 'RS256', typ: 'JWT' }, {
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }, key, { name: 'RSASSA-PKCS1-v1_5' });
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!r.ok) throw new Error(`google token ${r.status}`);
  const j = await r.json() as { access_token: string; expires_in: number };
  fcm = { token: j.access_token, exp: now + j.expires_in, project: sa.project_id };
  return fcm;
}
async function sendGoogle(device: string, title: string, body: string, data: Record<string, string>) {
  const f = await fcmToken();
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${f.project}/messages:send`, {
    method: 'POST', headers: { Authorization: `Bearer ${f.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token: device, notification: { title, body }, data, android: { priority: 'high', ttl: '600s', collapse_key: `invite-${data.room}` } } }),
  });
  if (r.ok) return 'sent';
  const j = await r.json().catch(() => ({})) as { error?: { status?: string } };
  return r.status === 404 || j.error?.status === 'NOT_FOUND' || j.error?.status === 'UNREGISTERED' ? 'gone' : `google ${r.status}`;
}

// ------------------------------------------------------------------ the request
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
  if (!SB_URL || !SERVICE) return reply(503, { error: 'Not set up' });

  // who is asking: their own sign-in, checked by Supabase Auth
  const auth = req.headers.get('authorization') ?? '';
  const who = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: auth } });
  if (!who.ok) return reply(401, { error: 'Sign in first' });
  const sender = (await who.json() as { id?: string }).id;
  const to = String((await req.json().catch(() => ({})) as { to?: unknown }).to ?? '').slice(0, 32);
  if (!sender || !to) return reply(400, { error: 'Who to?' });

  try {
    const inv = await rpc('claim_invite_push', { p_sender: sender, p_username: to }) as
      { room: string; from: string; tokens: { token: string; platform: string }[] } | null;
    if (!inv) return reply(200, { sent: 0 });   // no fresh invite, or it was already announced
    const title = 'Game invite';
    const body = `${inv.from} invited you to play Limpa's Breakfast. Tap to join room ${inv.room}.`;
    const data = { room: inv.room, from: inv.from };
    const gone: string[] = [];
    let sent = 0;
    await Promise.all(inv.tokens.map(async ({ token, platform }) => {
      let r = 'skipped';
      try {
        if (platform === 'ios' && APNS_KEY && APNS_KEY_ID && APNS_TEAM_ID) r = await sendApple(token, title, body, data);
        else if (platform === 'android' && FCM_ACCOUNT) r = await sendGoogle(token, title, body, data);
      } catch (e) { r = String(e); }
      if (r === 'sent') sent++; else if (r === 'gone') gone.push(token); else if (r !== 'skipped') console.log('push failed:', r);
    }));
    if (gone.length) await rpc('forget_push_tokens', { p_tokens: gone });
    return reply(200, { sent });
  } catch (e) {
    console.log('push error:', String(e));
    return reply(502, { error: 'Could not send' });
  }
});
