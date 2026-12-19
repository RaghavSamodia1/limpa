#!/usr/bin/env node
// Invite notices: runs supabase/functions/push (Deno) under Node with a stand-in for Deno and for the servers it calls
// (Supabase Auth, the database, Apple, Google). Checks that it needs a sign-in, sends Apple a correctly signed ES256
// token and Google a correctly signed RS256 one, carries the room code, never sends one invite twice, and forgets
// phones Apple says are gone.   node test/push-function.js   (Node 24: it reads the TypeScript directly)
'use strict';
const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const unb64 = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

(async () => {
  const apple = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const google = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = {
    SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service', APNS_KEY_ID: 'KEY123', APNS_TEAM_ID: 'TEAM45',
    APNS_KEY: apple.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    FCM_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'push@limpa.test', project_id: 'limpa-test', private_key: google.privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  };
  let handler = null;
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };

  // the database: one fresh invite from Sam to Ria, Ria has an iPhone, an old iPhone Apple forgot, and an Android phone
  const db = { invites: [{ sender: 'u-sam', to: 'ria', room: '482913', pushed: false }], forgotten: [] };
  const calls = [];
  globalThis.fetch = async (url, o = {}) => {
    url = String(url); calls.push({ url, o });
    const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (url === 'https://db.test/auth/v1/user') return o.headers.Authorization === 'Bearer sam-session' ? json(200, { id: 'u-sam' }) : json(401, { msg: 'bad jwt' });
    if (url === 'https://db.test/rest/v1/rpc/claim_invite_push') {
      const a = JSON.parse(o.body); const i = db.invites.find((x) => x.sender === a.p_sender && x.to === a.p_username.toLowerCase() && !x.pushed);
      if (!i) return json(200, null);
      i.pushed = true;
      return json(200, { room: i.room, from: 'Sam', tokens: [{ token: 'a'.repeat(64), platform: 'ios' }, { token: 'b'.repeat(64), platform: 'ios' }, { token: 'fcm:xyz', platform: 'android' }] });
    }
    if (url === 'https://db.test/rest/v1/rpc/forget_push_tokens') { db.forgotten.push(...JSON.parse(o.body).p_tokens); return new Response(null, { status: 204 }); }
    if (url.startsWith('https://api.push.apple.com/3/device/')) return url.endsWith('b'.repeat(64)) ? json(410, { reason: 'Unregistered' }) : json(200, {});
    if (url === 'https://oauth2.googleapis.com/token') return json(200, { access_token: 'g-access', expires_in: 3600 });
    if (url === 'https://fcm.googleapis.com/v1/projects/limpa-test/messages:send') return json(200, { name: 'm1' });
    return json(404, {});
  };

  await import(pathToFileURL(path.join(__dirname, '..', 'supabase', 'functions', 'push', 'index.ts')).href);
  ok(typeof handler === 'function', 'the function starts');
  const ask = (auth, body, origin = 'capacitor://localhost') => handler(new Request('https://db.test/functions/v1/push', {
    method: 'POST', headers: Object.assign({ 'content-type': 'application/json', origin }, auth ? { authorization: auth } : {}), body: JSON.stringify(body) }));

  let r = await ask(null, { to: 'ria' });
  ok(r.status === 401, 'refused without a sign-in');
  r = await ask('Bearer sam-session', { to: 'ria' }, 'https://evil.example');
  ok(r.status === 403, 'refused from a page that is not the game');

  r = await ask('Bearer sam-session', { to: 'Ria' });
  const out = await r.json();
  ok(r.status === 200 && out.sent === 2, 'an invite reaches the iPhone and the Android phone ' + JSON.stringify(out));

  const ap = calls.find((c) => c.url === 'https://api.push.apple.com/3/device/' + 'a'.repeat(64));
  const [h, p, s] = ap.o.headers.authorization.replace(/^bearer /, '').split('.');
  const hd = JSON.parse(unb64(h)), cl = JSON.parse(unb64(p));
  ok(hd.alg === 'ES256' && hd.kid === 'KEY123' && cl.iss === 'TEAM45', 'Apple token names the key and the team');
  ok(crypto.verify('sha256', Buffer.from(h + '.' + p), { key: apple.publicKey, dsaEncoding: 'ieee-p1363' }, unb64(s)), 'Apple token is signed with the .p8 key');
  ok(ap.o.headers['apns-topic'] === 'io.github.raghavsamodia1.limpa' && ap.o.headers['apns-push-type'] === 'alert', 'Apple gets the app id and an alert');
  const ab = JSON.parse(ap.o.body);
  ok(ab.room === '482913' && /Sam invited you/.test(ab.aps.alert.body), 'the notice says who and carries the room');

  const tk = calls.find((c) => c.url === 'https://oauth2.googleapis.com/token');
  const as = new URLSearchParams(tk.o.body).get('assertion').split('.');
  ok(crypto.verify('sha256', Buffer.from(as[0] + '.' + as[1]), google.publicKey, unb64(as[2])), 'Google login is signed with the service account key');
  const fm = JSON.parse(calls.find((c) => /messages:send/.test(c.url)).o.body);
  ok(fm.message.token === 'fcm:xyz' && fm.message.data.room === '482913', 'Google gets the phone and the room');

  ok(db.forgotten.length === 1 && db.forgotten[0] === 'b'.repeat(64), 'a phone Apple no longer knows is forgotten');

  const before = calls.length;
  r = await ask('Bearer sam-session', { to: 'ria' });
  ok((await r.json()).sent === 0 && !calls.slice(before).some((c) => /apple|fcm/.test(c.url)), 'asking again never sends the same invite twice');

  console.log(fails ? `${fails} FAILED` : 'ALL PUSH CHECKS PASSED');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
