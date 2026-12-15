// Relay logins for online rooms.
// When two phones cannot reach each other directly (common on mobile networks), the game travels through a TURN
// relay. Cloudflare runs ours; its logins must be made with a secret key, so phones ask this function, which asks
// Cloudflare for logins that expire after a few hours. The game itself never comes here.
//
// Set up once (docs/store/build.md, step 0b):
//   secrets  CF_TURN_KEY_ID and CF_TURN_KEY_SECRET (Cloudflare dashboard > Realtime > TURN Server > Create key)
//   deploy   npx supabase functions deploy turn --no-verify-jwt --project-ref fwwbrbnlgivhpcsminkk
// --no-verify-jwt: phones call it without signing in (guests can join rooms signed out).

const KEY_ID = Deno.env.get('CF_TURN_KEY_ID') ?? '';
const KEY_SECRET = Deno.env.get('CF_TURN_KEY_SECRET') ?? '';
const TTL = 6 * 60 * 60; // seconds: longer than a long evening of games

// Only the game asks: the website, the iPhone app, the Android app, and local testing.
const ORIGINS = new Set(['https://raghavsamodia1.github.io', 'capacitor://localhost', 'https://localhost', 'http://localhost', 'null']);
const isLocal = (o: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  const allowed = ORIGINS.has(origin) || isLocal(origin);
  const head: Record<string, string> = {
    'Access-Control-Allow-Origin': allowed ? origin : 'https://raghavsamodia1.github.io',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: head });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
  if (req.method !== 'GET') return reply(405, { error: 'GET only' });
  if (!allowed) return reply(403, { error: 'Not from the game' });
  if (!KEY_ID || !KEY_SECRET) return reply(503, { error: 'Relay not set up' });

  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(KEY_ID)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY_SECRET}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TTL, customIdentifier: 'limpa' }),
    });
    if (!r.ok) return reply(502, { error: `Cloudflare answered ${r.status}` });
    const j = await r.json();
    const iceServers = Array.isArray(j.iceServers) ? j.iceServers : j.iceServers ? [j.iceServers] : [];
    if (!iceServers.length) return reply(502, { error: 'No relay servers in the answer' });
    return reply(200, { iceServers, ttl: TTL });
  } catch (_e) {
    return reply(502, { error: 'Could not reach Cloudflare' });
  }
});
