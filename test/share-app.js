// Share the app (js/social.js, get.html): Menu > Share the app, Settings > Share Limpa Canasta and the ask after a win.
// Checks the sheet (QR code, the invite with the App Store and browser links, the banner picture through the phone's share
// sheet, WhatsApp and Copy where a phone can't share), when the ask comes and when it doesn't, get.html sending iPhones to the
// App Store and the rest to the game, the counts of shares and of players who came through one, and the website's
// "Get the iPhone app". The game is served over http; the server and the App Store are pretend.
// Run with: node test/share-app.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let provider = '';   // LIMPA_CONFIG.appStoreProvider, as if Raghav had filled it in
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  if (f.endsWith(path.join('js', 'config.js')) && provider) return res.end(fs.readFileSync(f, 'utf8') + `\nLIMPA_CONFIG.appStoreProvider = '${provider}';\n`);
  fs.createReadStream(f).pipe(res);
});
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const STORE = 'https://apps.apple.com/app/id6848096141';

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}/`;
  const b = await chromium.launch(), errs = [];
  // a page with the server, the App Store and the usage counts all pretend; `sent` collects what the counts would send
  const open = async (opts = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, userAgent: opts.ua, permissions: ['clipboard-read', 'clipboard-write'] });
    const sent = [];
    await c.route('https://apps.apple.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>App Store</title>' }));
    await c.route(/supabase\.co\/(auth|rest)\/v1\/(settings|rpc\/my_profile|rpc\/heartbeat)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' }));
    await c.route(/\/rest\/v1\/rpc\/log_usage/, (r) => { try { const p = JSON.parse(r.request().postData()); sent.push(...Object.keys(p.p_counts)); } catch (e) {} r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '1' }); });
    await c.addInitScript(() => { window.LIMPA_METRICS_TEST = true; });
    if (opts.share) await c.addInitScript(() => {   // a phone that can share pictures, like an iPhone
      window.__shared = []; window.__abort = false;
      navigator.canShare = (d) => !!d; navigator.share = async (d) => { if (window.__abort) { const e = new Error('cancelled'); e.name = 'AbortError'; throw e; } window.__shared.push({ text: d.text, files: (d.files || []).map((f) => [f.name, f.type, f.size]) }); };
    });
    if (opts.init) await c.addInitScript(opts.init);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    p.sent = sent; p.flush = () => p.evaluate(() => window.Metrics && Metrics.flush()).then(() => p.waitForTimeout(150));
    return p;
  };
  const links = (p) => p.evaluate(() => [...document.querySelectorAll('.menu-col .links .link')].map((x) => x.textContent.trim()).join(' | '));
  const sheet = (p) => p.evaluate(() => { const m = document.querySelector('.modal.shareapp'); if (!m) return null; const q = m.querySelector('.qrtile img');
    return { h2: m.querySelector('h2').textContent, qr: q && q.complete && q.naturalWidth > 0, buttons: [...m.querySelectorAll('.bigrow .btn')].map((x) => x.textContent.trim()), wa: (m.querySelector('a[data-act=shareAppWa]') || {}).href || '', close: m.querySelector('[data-act=shareAppClose]').textContent }; });

  // ---------------- the website, in a browser that can't share (the Android app's web view is the same)
  const W = await open();
  await W.goto(BASE + 'index.html'); await W.waitForTimeout(1200);
  ok((await links(W)) === 'Have a code? Join | How to play | Add to home screen | Share the app', 'menu: "Share the app" with the other links (' + (await links(W)) + ')');
  ok(await W.evaluate(() => document.querySelector('meta[name=apple-itunes-app]').content === 'app-id=6848096141'), 'website: Safari\'s own "Get the app" banner is asked for');
  await W.click('[data-act=shareApp]'); await W.waitForTimeout(400);
  let s = await sheet(W);
  ok(s && s.h2 === 'Share Limpa Canasta' && s.qr && s.close === 'Close', 'the sheet opens with the QR code showing');
  ok(s && s.buttons.join() === 'WhatsApp,Copy invite', 'no share sheet in this browser: WhatsApp and Copy invite');
  const msg = s ? decodeURIComponent(s.wa.split('text=')[1] || '') : '';
  ok(/^https:\/\/wa\.me\/\?text=/.test(s && s.wa) && msg.includes('iPhone: ' + STORE + '\n') && msg.includes('play in the browser: https://raghavsamodia1.github.io/limpa/?from=share') && !/friend code|Add me/.test(msg), 'the invite: App Store link for iPhones, the website for the rest, marked as a share');
  await W.click('[data-act=shareAppCopy]'); await W.waitForTimeout(300);
  ok((await W.evaluate(() => navigator.clipboard.readText())) === msg && /Invite copied/.test(await W.evaluate(() => JSON.stringify(window.__limpa.UI.toasts || []))), 'Copy invite puts the same invite on the clipboard');
  await W.click('[data-act=shareAppClose]'); await W.waitForTimeout(200);
  ok(!(await sheet(W)), 'Close closes it');
  // Settings
  await W.click('[data-act=goSettings]'); await W.waitForTimeout(400);
  ok(/Share Limpa Canasta/.test(await W.innerText('.screen')), 'Settings: a Share Limpa Canasta row under About');
  await W.click('.row[data-act=shareApp]'); await W.waitForTimeout(300);
  ok(!!(await sheet(W)) && (await W.evaluate(() => window.__limpa.UI.modal.from)) === 'settings', 'the row opens the same sheet');
  await W.evaluate(() => { const UI = window.__limpa.UI; UI.modal = null; UI.screen = 'menu'; window.__limpa.render(); });
  await W.flush();
  ok(['screen|share.menu', 'screen|share.menu.copy', 'screen|share.settings'].every((k) => W.sent.includes(k)), 'counted: sheets opened and an invite copied (' + W.sent.filter((k) => /share/.test(k)).join(', ') + ')');
  // signed in: the invite adds your friend code
  await W.goto(BASE + 'index.html?demo'); await W.waitForTimeout(1000);   // the pretend accounts
  const code = await W.evaluate(async () => { const A = window.Account; await A.sendCode('t@e.co'); await A.verify('123456'); await A.claim('Sam', '🧇', true); window.__limpa.render(); return A.profile.friend_code; });
  await W.evaluate(() => document.querySelector('.menu-col [data-act=shareApp]').click()); await W.waitForTimeout(300); s = await sheet(W);   // the pretend friend's invite bar may cover the links by now
  const signedMsg = s ? decodeURIComponent(s.wa.split('text=')[1] || '') : '';
  ok(code && signedMsg.includes('Add me as a friend in the game: *Sam*, code ```' + code + '```'), 'signed in: the invite adds your name and friend code (' + code + ')');
  await W.close();

  // ---------------- a phone that can share pictures (iPhone, Safari or the app)
  const P = await open({ share: true });
  await P.goto(BASE + 'index.html'); await P.waitForTimeout(1200);
  await P.click('[data-act=shareApp]'); await P.waitForTimeout(500); s = await sheet(P);
  ok(s.buttons.join() === 'Send an invite,Copy invite', 'phones that can share: Send an invite and Copy invite');
  await P.click('[data-act=shareAppSend]'); await P.waitForTimeout(500);
  const sh = await P.evaluate(() => window.__shared[0]);
  ok(sh && sh.files.length === 1 && sh.files[0][0] === 'limpa-canasta.jpg' && sh.files[0][1] === 'image/jpeg' && sh.files[0][2] === fs_size, 'Send an invite: the phone\'s share sheet with the store banner picture');
  ok(sh && sh.text.includes(STORE) && sh.text.includes('?from=share'), 'and the invite text with both links');
  await P.evaluate(() => { window.__abort = true; }); await P.click('[data-act=shareAppSend]'); await P.waitForTimeout(300);
  await P.flush();
  ok(P.sent.filter((k) => k === 'screen|share.menu.sent').length === 1, 'counted once as sent; closing the share sheet without sending isn\'t counted');
  await P.close();

  // ---------------- the ask after a win
  const K = await open();
  await K.goto(BASE + 'index.html'); await K.waitForTimeout(1200);
  const menuAsk = async (setup) => K.evaluate(`(() => {
    const L = window.__limpa, st = L.store; (${setup || '() => {}'})(st);
    L.UI.modal = null; L.UI.screen = 'menu'; L.render(); window.Social.onMenu();
    const M = L.UI.modal; return M ? M.type + (M.from ? ':' + M.from : '') : '';
  })()`);
  // the sign-in ask isn't due (asked 2 hours ago, 0 games since), so each check is the share ask alone
  const fresh = `(st) => { for (const k of ['shareAsks','shareAskAt','shareAskDone','rateAskAt']) st.set(k, ''); st.set('signAsks', '1'); st.set('signAskAt', String(Date.now() - 72e5)); }`;
  const game = (win) => K.evaluate((win) => { const st = window.__limpa.store; st.set('signAskDone', st.get('done') || '0'); window.Social.gameDone(win); st.set('signAskDone', String(+st.get('done'))); }, win);
  await K.evaluate(`(${fresh})(window.__limpa.store); window.__limpa.store.set('done', '1')`);
  await game(true);
  ok((await menuAsk()) === '', 'not after a win in the 2nd game');
  await game(false);
  ok((await menuAsk()) === '', 'not after a loss (3rd game)');
  await game(true);
  ok((await menuAsk()) === 'shareApp:ask', 'asked on the menu after a win, from the 3rd game');
  await K.waitForTimeout(400); s = await sheet(K);
  ok(s.h2 === 'Good game! Who else plays cards?' && s.qr && s.close === 'Not now', 'the ask: its own title, the QR code, and Not now');
  await K.click('[data-act=shareAppClose]'); await K.waitForTimeout(200);
  ok((await menuAsk()) === '', 'the same win doesn\'t ask twice');
  for (let i = 0; i < 7; i++) await game(true);
  ok((await menuAsk("(st) => st.set('shareAskAt', String(Date.now() - 5 * 864e5))")) === '', 'not again within 8 games, even days later');
  await game(true);
  ok((await menuAsk("(st) => st.set('shareAskAt', String(Date.now() - 2 * 864e5))")) === '', 'not again within 4 days, even 8 games later');
  await game(true);
  ok((await menuAsk("(st) => st.set('shareAskAt', String(Date.now() - 5 * 864e5))")) === 'shareApp:ask', '8 games and 4 days later: asked again');
  await K.evaluate(() => { window.__limpa.UI.modal = null; });
  await game(true);
  ok((await menuAsk("(st) => { st.set('shareAskAt', String(Date.now() - 9 * 864e5)); st.set('shareAskDone', '0'); st.set('rateAskAt', String(Date.now() - 6e5)); }")) === '', 'not within an hour of Apple\'s rating window');
  await game(true);
  ok((await menuAsk("(st) => { st.set('rateAskAt', ''); st.set('signAskAt', String(Date.now() - 6e5)); }")) === '', 'not within an hour of the sign-in ask');
  ok((await menuAsk("(st) => st.set('signAskAt', String(Date.now() - 72e5))")) === '', 'and that win doesn\'t come back later: one chance, right after it');
  await game(true);
  ok((await menuAsk("(st) => { st.set('signAskAt', String(Date.now() - 21 * 36e5)); st.set('signAskDone', '0'); }")) === 'askSignIn', 'when the sign-in ask is due it goes first: one ask at a time');
  await K.evaluate(() => { window.__limpa.UI.modal = null; window.__limpa.render(); });
  await K.flush();
  ok(K.sent.includes('screen|ask.share') && K.sent.includes('screen|ask.share.no'), 'counted: asks shown and Not now');
  await K.close();

  // ---------------- get.html, the link behind the QR code
  const G1 = await open({ ua: IPHONE });
  await G1.goto(BASE + 'get.html?from=qr'); await G1.waitForURL(/apps\.apple\.com/, { timeout: 5000 }).catch(() => {});
  ok(G1.url() === STORE, 'QR code on an iPhone: straight to the App Store (' + G1.url() + ')');
  await G1.close();
  const G2 = await open({ ua: ANDROID });
  await G2.goto(BASE + 'get.html?from=qr'); await G2.waitForTimeout(1800);
  ok(G2.url() === BASE && (await G2.evaluate(() => !!document.querySelector('.screen.menu'))), 'QR code on an Android phone: the game in the browser, ?from= tidied out of the address');
  await G2.flush();
  ok(G2.sent.includes('install|from.qr') && G2.sent.includes('screen|arrive.qr'), 'counted: a new player who came through the QR code (' + G2.sent.filter((k) => /from|arrive/.test(k)).join(', ') + ')');
  await G2.close();
  const G3 = await open({ ua: ANDROID });
  await G3.goto(BASE + 'get.html?from=qr&stay'); await G3.waitForTimeout(300);
  ok(await G3.evaluate(() => document.getElementById('store').href.startsWith('https://apps.apple.com/') && /\?from=qr$/.test(document.getElementById('game').href)), 'get.html without its script still has both links');
  await G3.close();
  provider = '123456';
  const G4 = await open({ ua: IPHONE });
  await G4.goto(BASE + 'get.html?from=qr'); await G4.waitForURL(/apps\.apple\.com/, { timeout: 5000 }).catch(() => {});
  ok(G4.url() === 'https://apps.apple.com/app/apple-store/id6848096141?pt=123456&ct=qr&mt=8', 'with the provider token set: an App Store campaign link, so App Store Connect counts the download');
  await G4.close();
  const G5 = await open({ share: true });
  await G5.goto(BASE + 'index.html'); await G5.waitForTimeout(1000); await G5.click('[data-act=shareApp]'); await G5.waitForTimeout(400); await G5.click('[data-act=shareAppSend]'); await G5.waitForTimeout(400);
  ok((await G5.evaluate(() => window.__shared[0].text)).includes('iPhone: https://apps.apple.com/app/apple-store/id6848096141?pt=123456&ct=share&mt=8'), 'and the invite\'s App Store link becomes a campaign link too');
  await G5.close();
  provider = '';
  // a shared link straight to the game (the invite's browser line)
  const G6 = await open({ ua: ANDROID });
  await G6.goto(BASE + '?from=share'); await G6.waitForTimeout(1500); await G6.flush();
  ok(G6.sent.includes('install|from.share') && G6.url() === BASE, 'the invite\'s browser link: counted as from a share, then tidied');
  await G6.close();

  // ---------------- the website on an iPhone, and the store apps
  const I = await open({ ua: IPHONE });
  await I.goto(BASE + 'index.html'); await I.waitForTimeout(1200);
  ok((await links(I)) === 'Have a code? Join | How to play | Get the iPhone app | Share the app' && (await I.evaluate(() => document.querySelector('[data-act=getApp]').href)) === STORE, 'website on an iPhone: "Get the iPhone app" (the App Store) instead of Add to home screen');
  await I.close();
  const N = await open({ ua: IPHONE, init: () => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: () => false, Plugins: {} }; } });
  await N.goto(BASE + 'index.html'); await N.waitForTimeout(1200);
  ok((await links(N)) === 'Have a code? Join | How to play | Share the app', 'the iPhone app: Share the app, and never "Add to home screen"');
  await N.close();

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close(); server.close();
  console.log(fails ? fails + ' FAILED' : 'ALL SHARE CHECKS PASSED');
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
const fs_size = fs.statSync(path.join(ROOT, 'icons', 'og.jpg')).size;
