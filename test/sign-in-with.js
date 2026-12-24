// Sign in with Apple and Google (js/account.js, js/social.js). The real server calls run against a pretend Supabase
// (Playwright answers its address), with the game served over http so the browser can go to "Google" and come back.
// Checks: the buttons follow the server's switches and the platform, Google's round trip with PKCE on the website and in
// the store apps (system browser, back through the app's own link), Apple's own sheet in the iPhone app with a hashed
// nonce, cancelling, errors, and account deletion taking the app off the person's Apple ID. Run with: node test/sign-in-with.js
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const ROOT = path.resolve(__dirname, '..');
const SB = 'https://fwwbrbnlgivhpcsminkk.supabase.co';
const SCHEME = 'io.github.raghavsamodia1.limpa';
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = (s) => crypto.createHash('sha256').update(s).digest();
const jwt = (claims) => 'h.' + b64url(JSON.stringify(claims)) + '.s';

// ---- the game, served from the repo
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});

// ---- the pretend Supabase: what it was asked, and how it answers
const srv = { providers: { google: true, apple: true }, profile: null, challenge: null, nonces: [], calls: [], authorize: null, revokeStatus: 200, authorizeError: null };
const user = (p) => ({ id: 'u1', email: p === 'apple' ? 'r@privaterelay.appleid.com' : 'g@example.com', app_metadata: { provider: p, providers: [p] } });
const sessionFor = (p) => ({ access_token: jwt({ sub: 'u1', app_metadata: { providers: [p] } }), refresh_token: 'rt-' + p, expires_in: 3600, user: user(p) });
async function supabase(route) {
  const req = route.request(), u = new URL(req.url()), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  const json = (status, body) => route.fulfill({ status, headers: Object.assign({ 'Content-Type': 'application/json' }, cors), body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch (e) { return {}; } })();
  srv.calls.push({ path: u.pathname + u.search, body, auth: req.headers().authorization || '' });
  if (u.pathname === '/auth/v1/settings') return json(200, { external: Object.assign({ email: true, phone: false }, srv.providers) });
  if (u.pathname === '/auth/v1/authorize') {
    srv.authorize = Object.fromEntries(u.searchParams); srv.challenge = u.searchParams.get('code_challenge');
    const back = u.searchParams.get('redirect_to');
    const q = srv.authorizeError ? 'error=access_denied&error_description=The+user+cancelled' : 'code=good';
    return route.fulfill({ status: 302, headers: { Location: back + (back.includes('?') ? '&' : '?') + q } });
  }
  if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'pkce') {
    const good = body.auth_code === 'good' && srv.challenge && b64url(sha(body.code_verifier || '')) === srv.challenge;
    return good ? json(200, sessionFor(srv.authorize.provider)) : json(400, { error_code: 'flow_state_not_found', msg: 'invalid flow state' });
  }
  if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'id_token') {
    const good = body.provider === 'apple' && body.id_token === 'apple-token' && srv.nonces.includes(sha(body.nonce || '').toString('hex'));
    return good ? json(200, sessionFor('apple')) : json(400, { error_code: 'bad_oauth_callback', msg: 'Nonces mismatch' });
  }
  if (u.pathname === '/auth/v1/logout') return json(204, {});
  if (u.pathname === '/functions/v1/apple-revoke') return json(srv.revokeStatus, srv.revokeStatus === 200 ? { revoked: true } : { error: 'Not set up' });
  if (u.pathname === '/rest/v1/rpc/my_profile') return json(200, srv.profile);
  if (u.pathname === '/rest/v1/rpc/claim_profile') { srv.profile = { username: body.p_username, avatar: body.p_avatar, rating: 1200, games: 0, wins: 0, best: 1200, code: 'ABC123', show_online: true }; return json(200, srv.profile); }
  if (u.pathname === '/rest/v1/rpc/heartbeat') return json(200, { friends: [], requests: [], sent: [], invites: [] });
  if (u.pathname === '/rest/v1/rpc/delete_my_account') { srv.profile = null; return json(200, 'deleted'); }
  return json(200, null);
}
const called = (p) => srv.calls.filter((c) => c.path.startsWith(p));

// the iPhone app, as far as sign-in can tell: Apple's sheet, the system browser and the app's own link, all pretend
const IOS = () => {
  window.__apple = []; window.__opened = []; window.__closed = 0; window.__listeners = {};
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => ['AppleSignIn', 'Browser', 'App'].includes(n),
    Plugins: {
      AppleSignIn: { signIn: async (o) => { window.__apple.push(o); if (window.__appleCancel) { const e = new Error('The user canceled the authorization attempt.'); e.code = 'SIGN_IN_CANCELED'; throw e; }
        return { idToken: 'apple-token', authorizationCode: 'apple-code-' + window.__apple.length, user: '001.abc', email: 'r@privaterelay.appleid.com', givenName: null, familyName: null }; } },
      Browser: { open: async (o) => { window.__opened.push(o.url); }, close: async () => { window.__closed++; } },
      App: { addListener: (ev, cb) => { window.__listeners[ev] = cb; return Promise.resolve({ remove() {} }); }, getLaunchUrl: async () => ({}) },
    } };
};

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
  const b = await chromium.launch(); const errs = [];
  const page = async (init, extra) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } });
    await c.route(SB + '/**', supabase);
    if (init) await c.addInitScript(init);
    if (extra) await c.addInitScript(extra);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return p;
  };
  const toAcct = async (p) => { await p.click('[data-act=goAcct]'); await p.waitForTimeout(500); };
  const buttons = (p) => p.evaluate(() => [...document.querySelectorAll('.ssobtn')].map((x) => x.dataset.p + ':' + x.textContent.trim()).join(' | '));
  const step = (p) => p.evaluate(() => (window.__limpa.UI.acct || {}).step + '/' + window.Account.state);
  const toasts = (p) => p.evaluate(() => JSON.stringify(window.__limpa.UI.toasts || []));

  // ---------------- the website
  const W = await page();
  await W.goto(BASE); await W.waitForTimeout(1500);
  await toAcct(W);
  ok((await buttons(W)) === 'google:Continue with Google', 'website: Google only; Apple waits for its web setup (' + (await buttons(W)) + ')');
  const look = await W.evaluate(() => { const g = document.querySelector('.ssobtn.google'), e = document.querySelector('#acEmail'), r = g.getBoundingClientRect(), s = getComputedStyle(g);
    return { above: r.bottom < e.getBoundingClientRect().top, h: r.height, w: r.width, logo: !!g.querySelector('svg path[fill="#4285F4"]'), bg: s.backgroundColor, or: !!document.querySelector('.sso + .orline') }; });
  ok(look.above && look.h >= 50 && look.logo && look.bg === 'rgb(255, 255, 255)' && look.or, 'website: the Google button sits above the email, full size, Google\'s white button and four-colour G');
  await W.click('.ssobtn.google'); await W.waitForURL(/index\.html/); await W.waitForTimeout(2000);
  const a = srv.authorize || {};
  ok(a.provider === 'google' && a.code_challenge_method === 's256' && /^[\w-]{43}$/.test(a.code_challenge || '') && a.redirect_to === BASE, 'website: to Google with a PKCE challenge, coming back to the game (' + a.redirect_to + ')');
  ok((await step(W)) === 'name/name' && /Pick your name/.test(await W.innerText('.formcol')), 'website: back from Google, the code becomes a session and a new player picks a name');
  ok(await W.evaluate(() => !/code=/.test(location.href) && !localStorage.getItem('limpa.acct.pkce')), 'website: the code is wiped from the address and the one-time secret is forgotten');
  ok(called('/auth/v1/token?grant_type=pkce').length === 1, 'website: one code swap');
  await W.fill('#acName', 'GoogleSam'); await W.check('#acAge'); await W.check('#acAgree'); await W.click('[data-act=acctClaim]'); await W.waitForTimeout(600);
  ok(await W.evaluate(() => window.Account.state === 'in' && window.Account.session.via.join() === 'google'), 'website: account made, and it knows it signs in with Google');
  ok(!(await W.evaluate(() => window.Account.needsApple())), 'website: a Google account needs no Apple step to delete');
  // cancelled on Google's page
  await W.evaluate(() => window.Account.signOut()); srv.profile = null; srv.authorizeError = true;
  await W.goto(BASE); await W.waitForTimeout(1200); await toAcct(W);
  await W.click('.ssobtn.google'); await W.waitForURL(/index\.html/); await W.waitForTimeout(2200);
  ok(/Sign-in cancelled/.test(await toasts(W)) && (await W.evaluate(() => window.Account.state)) === 'out', 'website: cancelling on Google\'s page says so and stays signed out');
  srv.authorizeError = null;
  // a stale code (secret gone): refused, nothing signed in
  await W.evaluate(() => localStorage.removeItem('limpa.acct.pkce')); await W.goto(BASE + '?code=good'); await W.waitForTimeout(1500);
  ok((await W.evaluate(() => window.Account.state)) === 'out', 'website: a code in the address without this phone\'s secret is ignored');
  // switched off in Supabase: no buttons
  srv.providers = { google: false, apple: false };
  const W2 = await page(); await W2.goto(BASE); await W2.waitForTimeout(1200); await toAcct(W2);
  ok((await buttons(W2)) === '' && !(await W2.evaluate(() => !!document.querySelector('.sso'))), 'website: providers off in Supabase, so no buttons and no "or" line');
  srv.providers = { google: true, apple: true };

  // ---------------- the iPhone app
  const I = await page(IOS);
  await I.goto(BASE); await I.waitForTimeout(1500); await toAcct(I);
  ok((await buttons(I)) === 'apple:Continue with Apple | google:Continue with Google', 'iPhone: Apple first, then Google (' + (await buttons(I)) + ')');
  ok((await I.evaluate(() => getComputedStyle(document.querySelector('.ssobtn.apple')).backgroundColor)) === 'rgb(0, 0, 0)', 'iPhone: Apple\'s black button on a light screen');
  // cancel Apple's sheet: nothing happens
  await I.evaluate(() => { window.__appleCancel = true; }); await I.click('.ssobtn.apple'); await I.waitForTimeout(500);
  ok((await step(I)) === 'email/out' && !(await I.evaluate(() => !!document.querySelector('.formmsg'))), 'iPhone: closing Apple\'s sheet just leaves the screen as it was');
  // Apple's sheet: a hashed nonce to Apple, the nonce itself to Supabase
  await I.evaluate(() => { window.__appleCancel = false; });
  const before = srv.calls.length;
  srv.nonces = []; await I.exposeFunction('__seen', (n) => srv.nonces.push(n)).catch(() => {});
  await I.evaluate(() => { const AS = window.Capacitor.Plugins.AppleSignIn, sign = AS.signIn; AS.signIn = async (o) => { if (o.nonce) await window.__seen(o.nonce); return sign(o); }; });
  await I.click('.ssobtn.apple'); await I.waitForTimeout(800);
  const asked = await I.evaluate(() => window.__apple[window.__apple.length - 1]);
  ok(asked && asked.scopes.join() === 'EMAIL' && /^[0-9a-f]{64}$/.test(asked.nonce), 'iPhone: Apple\'s sheet asks for the email only, with a SHA-256 nonce');
  const tokenCall = srv.calls.slice(before).find((c) => /grant_type=id_token/.test(c.path));
  ok(tokenCall && tokenCall.body.provider === 'apple' && sha(tokenCall.body.nonce).toString('hex') === asked.nonce && !srv.calls.slice(before).some((c) => c.path.startsWith('/auth/v1/authorize')), 'iPhone: Supabase gets Apple\'s token and the raw nonce, no web page needed');
  ok((await step(I)) === 'name/name', 'iPhone: a new Apple player picks a name');
  await I.fill('#acName', 'AppleSam'); await I.check('#acAge'); await I.check('#acAgree'); await I.click('[data-act=acctClaim]'); await I.waitForTimeout(600);
  ok(await I.evaluate(() => window.Account.state === 'in' && window.Account.needsApple()), 'iPhone: signed in with Apple, so deleting will ask Apple too');
  // delete: the sheet says Apple will confirm; cancelling Apple's sheet keeps the account
  await I.evaluate(() => { const UI = window.__limpa.UI; UI.screen = 'settings'; UI.modal = { type: 'deleteAsk' }; window.__limpa.render(); });
  ok(/Apple asks you to confirm/.test(await I.innerText('.modal')), 'iPhone: the delete sheet says Apple will ask to confirm');
  await I.evaluate(() => { window.__appleCancel = true; }); await I.click('[data-act=deleteDo]'); await I.waitForTimeout(600);
  ok((await I.evaluate(() => window.Account.state)) === 'in' && called('/rest/v1/rpc/delete_my_account').length === 0 && /still here/.test(await I.innerText('.modal')), 'iPhone: cancelling Apple\'s sheet keeps the account, and says so');
  // confirm: Apple's fresh code goes to apple-revoke with the player's sign-in, then the account is deleted
  await I.evaluate(() => { window.__appleCancel = false; }); await I.click('[data-act=deleteDo]'); await I.waitForTimeout(800);
  const rv = called('/functions/v1/apple-revoke')[0], lastCode = await I.evaluate(() => 'apple-code-' + window.__apple.length);
  ok(rv && rv.body.code === lastCode && /^Bearer h\./.test(rv.auth), 'iPhone: Apple\'s fresh code goes to apple-revoke, with the player\'s sign-in');
  ok(called('/rest/v1/rpc/delete_my_account').length === 1 && (await I.evaluate(() => window.Account.state)) === 'out', 'iPhone: then the account is deleted');
  // apple-revoke not set up yet: the account is deleted anyway
  srv.revokeStatus = 503;
  await toAcct(I); await I.click('.ssobtn.apple'); await I.waitForTimeout(600);
  await I.fill('#acName', 'AppleSam2'); await I.check('#acAge'); await I.check('#acAgree'); await I.click('[data-act=acctClaim]'); await I.waitForTimeout(500);
  await I.evaluate(() => window.Account.deleteAccount()); await I.waitForTimeout(300);
  ok(called('/rest/v1/rpc/delete_my_account').length === 2 && (await I.evaluate(() => window.Account.state)) === 'out', 'iPhone: if apple-revoke fails, the account is still deleted');
  srv.revokeStatus = 200;
  // Apple's 4.8: with Apple switched off in Supabase, the iPhone app hides Google too (the website still shows it)
  srv.providers = { google: true, apple: false };
  const I2 = await page(IOS); await I2.goto(BASE); await I2.waitForTimeout(1200); await toAcct(I2);
  ok((await buttons(I2)) === '', 'iPhone: no Google without Sign in with Apple next to it (Apple\'s rule 4.8)');
  await I2.close(); srv.providers = { google: true, apple: true };
  // Google in the app: the system browser, back through the app's own link
  await I.evaluate(() => { window.__limpa.UI.screen = 'menu'; window.__limpa.render(); }); await toAcct(I);
  await I.click('.ssobtn.google'); await I.waitForTimeout(400);
  const opened = await I.evaluate(() => window.__opened[window.__opened.length - 1] || '');
  const ou = opened ? new URL(opened) : null;
  ok(ou && ou.origin === SB && ou.searchParams.get('provider') === 'google' && ou.searchParams.get('redirect_to') === SCHEME + '://auth', 'iPhone: Google opens in the system browser and comes back to ' + SCHEME + '://auth');
  srv.challenge = ou && ou.searchParams.get('code_challenge'); srv.authorize = { provider: 'google' }; srv.profile = { username: 'GoogleSam', avatar: '🥞', rating: 1250, games: 3, wins: 2, best: 1250, code: 'ABC123', show_online: true };
  await I.evaluate((s) => window.__listeners.appUrlOpen({ url: s + '://auth?code=good' }), SCHEME); await I.waitForTimeout(800);
  ok((await I.evaluate(() => window.Account.state)) === 'in' && /Welcome back, GoogleSam/.test(await toasts(I)), 'iPhone: back through the app\'s link, a returning player is welcomed back');
  ok((await I.evaluate(() => window.__closed)) >= 1, 'iPhone: the browser closes itself');
  await I.evaluate((s) => window.__listeners.appUrlOpen({ url: s + '://auth?code=good' }), SCHEME); await I.waitForTimeout(300);
  ok(called('/auth/v1/token?grant_type=pkce').length === 2, 'iPhone: the same link opened twice swaps the code only once');

  // ---------------- no WebCrypto (an app web view may lack it): the built-in SHA-256 gives the same answers
  const NC = await page(IOS, () => { Object.defineProperty(Crypto.prototype, 'subtle', { get: () => undefined, configurable: true }); });
  await NC.goto(BASE); await NC.waitForTimeout(1200);
  const inputs = [...Array(140).keys()].map((n) => 'x'.repeat(n)).concat(['', 'abc', 'Limpa Canasta ♣♦', 'a'.repeat(1000)]);
  const mine = await NC.evaluate(async (xs) => { const out = []; for (const x of xs) out.push(await window.Account.sha256hex(x)); return [typeof crypto.subtle, out]; }, inputs);
  ok(mine[0] === 'undefined' && mine[1].every((h, i) => h === sha(inputs[i]).toString('hex')), 'no WebCrypto: the built-in SHA-256 matches for 144 inputs, every padding length');
  await toAcct(NC); srv.nonces = []; await NC.exposeFunction('__seen', (n) => srv.nonces.push(n));
  await NC.evaluate(() => { const AS = window.Capacitor.Plugins.AppleSignIn, sign = AS.signIn; AS.signIn = async (o) => { if (o.nonce) await window.__seen(o.nonce); return sign(o); }; });
  srv.profile = null; await NC.click('.ssobtn.apple'); await NC.waitForTimeout(800);
  ok((await NC.evaluate(() => window.Account.state)) === 'name', 'no WebCrypto: Sign in with Apple still works');

  // ---------------- the pretend accounts (?demo, no server): Google's round trip
  const D = await b.newPage(); D.on('pageerror', (e) => errs.push(e.message));
  await D.goto(BASE + '?demo'); await D.waitForTimeout(1200); await toAcct(D);
  await D.click('.ssobtn.google'); await D.waitForTimeout(2000);
  ok(await D.evaluate(() => window.Account.state === 'name' && /[?&]demo/.test(location.href) && !/code=/.test(location.href)), 'pretend accounts: Google\'s round trip works without a server, and ?demo stays');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close(); server.close();
  console.log(fails ? fails + ' FAILED' : 'ALL SIGN-IN-WITH CHECKS PASSED');
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
