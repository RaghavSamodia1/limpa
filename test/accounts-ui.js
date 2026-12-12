// Browser test for accounts, friends, settings, the privacy pages and the Supporter pack (needs Playwright).
// Runs the app from a small local web server: the demo server (?demo, js/account.js) for sign in, the leaderboard and
// friends; a stand-in for the store apps' purchase plugin (window.CdvPurchase) and Capacitor for buying, restoring and
// Android's back button; and the plain web build, which must not sell anything. Run with: node test/accounts-ui.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

// a small copy of cordova-plugin-purchase v13 and Capacitor, enough for js/shop.js
const NATIVE = () => {
  const log = (window.__storeLog = []);
  const handlers = {}, products = {}, owned = new Set();
  const when = { approved(f) { handlers.approved = f; return when; }, productUpdated(f) { handlers.updated = f; return when; } };
  const mk = (id, type) => ({ id, type, get owned() { return owned.has(id); },
    getOffer() { return { pricingPhases: [{ price: id === 'supporter_pack' ? '₹249' : id === 'tip_small' ? '₹89' : '₹449' }],
      order: async () => { log.push('order ' + id); setTimeout(() => handlers.approved({ products: [{ id }], finish() { log.push('finish ' + id); if (type === 'non') owned.add(id); } }), 20); } }; } });
  window.CdvPurchase = {
    Platform: { APPLE_APPSTORE: 'ios-appstore', GOOGLE_PLAY: 'android-playstore' },
    ProductType: { NON_CONSUMABLE: 'non', CONSUMABLE: 'con' },
    ErrorCode: { PAYMENT_CANCELLED: 6777006 },
    store: {
      register(list) { list.forEach((p) => { products[p.id] = mk(p.id, p.type); }); log.push('register ' + list.map((p) => p.id + ':' + p.type + ':' + p.platform).join(',')); },
      when() { return when; }, error() {},
      async initialize(pl) { log.push('init ' + pl.join(',')); Object.values(products).forEach((p) => handlers.updated && handlers.updated(p)); },
      get(id) { return products[id]; }, owned(id) { return owned.has(id); },
      async restorePurchases() { log.push('restore'); owned.add('supporter_pack'); },
    },
  };
  const listeners = {};
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android',
    Plugins: { App: { addListener(ev, f) { listeners[ev] = f; }, exitApp() { log.push('exit'); } } } };
  window.__back = () => listeners.backButton && listeners.backButton();
};

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const b = await chromium.launch();
  const page = async (url, init) => {
    const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
    const pg = await ctx.newPage(); pg.errs = [];
    pg.on('pageerror', (e) => pg.errs.push(e.message));
    if (init) await pg.addInitScript(init);
    await pg.goto(base + url); await pg.waitForTimeout(900);
    pg.tap = (sel) => pg.evaluate((s) => { const e = document.querySelector(s); if (!e) throw new Error('missing ' + s); e.click(); }, sel);
    pg.has = (sel) => pg.evaluate((s) => !!document.querySelector(s), sel);
    pg.text = (sel) => pg.evaluate((s) => (document.querySelector(s) || {}).textContent || '', sel);
    return pg;
  };

  // ---- accounts against the demo server
  {
    const pg = await page('index.html?demo');
    ok(await pg.has('.menubar [data-act="goAcct"]'), 'menu shows a Sign in chip when signed out');
    await pg.tap('[data-act="goAcct"]');
    await pg.fill('#acEmail', 'tester@example.com'); await pg.tap('[data-act="acctSend"]'); await pg.waitForTimeout(250);
    ok(await pg.has('#acCode'), 'an email leads to the code step');
    await pg.fill('#acCode', '000000'); await pg.tap('[data-act="acctVerify"]'); await pg.waitForTimeout(300);
    ok(await pg.has('.formmsg'), 'a wrong code is refused with a message');
    await pg.fill('#acCode', '123456'); await pg.tap('[data-act="acctVerify"]'); await pg.waitForTimeout(400);
    ok(await pg.has('#acName'), 'the right code leads to picking a name');
    await pg.fill('#acName', 'Tester'); await pg.check('#acAgree'); await pg.tap('[data-act="acctClaim"]'); await pg.waitForTimeout(400);
    ok(await pg.has('#acName'), 'no account without the 18+ box');
    await pg.check('#acAge'); await pg.tap('[data-act="acctClaim"]'); await pg.waitForTimeout(600);
    ok(await pg.evaluate(() => window.Account.state === 'in' && window.Account.profile.rating === 1200), 'account made, rating starts at 1200');
    await pg.evaluate(async () => { const A = window.Account; await A.reportGame({ id: 'uitest1', kind: 'computer', seats: [{ uid: A.session.uid }, { bot: true, level: 'expert' }, { bot: true, level: 'expert' }, { bot: true, level: 'expert' }], winner: 0, turns: 30, secs: 600 }); });
    ok(await pg.evaluate(() => window.Account.profile.rating > 1200), 'a rated win raises the rating');
    await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'menu'; L.render(); });
    await pg.tap('[data-act="goBoard"]'); await pg.waitForTimeout(500);
    ok(await pg.has('.lrow.mine'), 'the leaderboard marks your own row');
    await pg.tap('[data-act="socBack"]'); await pg.tap('[data-act="goFriends"]'); await pg.waitForTimeout(600);
    ok(await pg.has('.odot.on'), 'friends show an online dot');
    ok(await pg.evaluate(() => [...document.querySelectorAll('button')].some((x) => /Invite|Join/.test(x.textContent))), 'an online friend has a quick Invite or Join');
    await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'menu'; L.render(); });
    await pg.tap('[data-act="goSettings"]');
    ok(await pg.has('[data-act="deleteAsk"]') && await pg.has('[data-act="exportData"]'), 'settings has Download my data and Delete my account');
    await pg.tap('[data-act="legal"][data-doc="privacy"]'); await pg.waitForTimeout(600);
    ok(/The short version/.test(await pg.text('.doc')) && await pg.has('.doc #delete'), 'the privacy policy opens inside the app, with the deletion section');
    await pg.tap('[data-act="legalBack"]');
    await pg.tap('[data-act="legal"][data-doc="terms"]'); await pg.waitForTimeout(600);
    ok(await pg.has('.doc button[data-act="legal"][data-doc="privacy"]') && !(await pg.has('.doc a[href="privacy.html"]')), 'links between the terms and the policy stay in the app');
    await pg.tap('.doc button[data-doc="privacy"]'); await pg.waitForTimeout(500); await pg.tap('[data-act="legalBack"]');
    ok(await pg.evaluate(() => window.__limpa.UI.screen === 'settings'), 'back from the policy reached from the terms returns to settings');
    await pg.tap('[data-act="deleteAsk"]'); await pg.waitForTimeout(200);
    await pg.evaluate(() => { const i = document.querySelector('.ov input'); if (i) { i.value = 'DELETE'; i.dispatchEvent(new Event('input', { bubbles: true })); } });
    await pg.tap('[data-act="deleteDo"]'); await pg.waitForTimeout(600);
    ok(await pg.evaluate(() => window.Account.state === 'out'), 'deleting the account signs you out');
    // the demo store: buy the pack, pick a look, and it paints the table
    await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'settings'; L.render(); });
    ok(await pg.has('.lk.locked[data-id="indigo"]'), 'extra card backs are locked before the pack');
    await pg.tap('[data-act="shopLook"][data-id="indigo"]');
    ok(await pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--back').trim() !== '#28286E'), 'a locked look cannot be picked');
    await pg.tap('[data-act="shopBuy"][data-id="supporter_pack"]'); await pg.waitForTimeout(600);
    await pg.tap('[data-act="shopLook"][data-id="indigo"]'); await pg.tap('[data-act="shopLook"][data-id="mint"]');
    ok(await pg.evaluate(() => { const s = getComputedStyle(document.documentElement); return s.getPropertyValue('--back').trim() === '#28286E' && s.getPropertyValue('--table').trim() === '#E3F5E6'; }), 'after the pack, the chosen card back and table colour apply');
    await pg.reload(); await pg.waitForTimeout(800);
    ok(await pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--back').trim() === '#28286E'), 'looks stay after a restart');
    ok(pg.errs.length === 0, 'no page errors in the demo flow ' + JSON.stringify(pg.errs));
  }

  // ---- the web build: nothing for sale
  {
    const pg = await page('index.html');
    await pg.tap('[data-act="goSettings"]');
    ok(await pg.has('.lookbox') && !(await pg.has('[data-act="shopBuy"]')) && !(await pg.has('[data-act="shopRestore"]')), 'the web build shows looks but sells nothing');
    ok(!(await pg.evaluate(() => [...document.styleSheets].some((s) => /googleapis|gstatic/.test(s.href || '')))), 'no font server is contacted');
    ok(pg.errs.length === 0, 'no page errors on the web build ' + JSON.stringify(pg.errs));
  }

  // ---- the store apps: purchases through the plugin, restore, Android back button
  {
    const pg = await page('index.html', NATIVE);
    const log = () => pg.evaluate(() => window.__storeLog.slice());
    ok((await log()).some((l) => l === 'register supporter_pack:non:android-playstore,tip_small:con:android-playstore,tip_large:con:android-playstore'), 'the pack and two tips are registered with Google Play');
    await pg.tap('[data-act="goSettings"]'); await pg.waitForTimeout(200);
    ok(/₹249/.test(await pg.text('[data-act="shopBuy"][data-id="supporter_pack"]')), 'the store price is shown on the button');
    await pg.tap('[data-act="shopBuy"][data-id="tip_small"]'); await pg.waitForTimeout(300);
    ok((await log()).includes('finish tip_small') && !(await pg.evaluate(() => window.Shop.supporter())), 'a tip is finished (consumed) and does not make you a Supporter');
    await pg.tap('[data-act="shopBuy"][data-id="supporter_pack"]'); await pg.waitForTimeout(300);
    ok((await log()).includes('finish supporter_pack') && await pg.evaluate(() => window.Shop.supporter()), 'buying the pack makes you a Supporter');
    ok(await pg.has('.supcard.own'), 'settings thanks a Supporter instead of selling');
    await pg.evaluate(() => localStorage.removeItem('limpa.shop.supporter')); await pg.reload(); await pg.waitForTimeout(800);
    await pg.tap('[data-act="goSettings"]'); await pg.tap('[data-act="shopRestore"]'); await pg.waitForTimeout(300);
    ok(await pg.evaluate(() => window.Shop.supporter()), 'Restore purchases brings the pack back on a new phone');
    // back button: settings -> menu -> leave the app; in a game it opens the menu instead of leaving
    await pg.evaluate(() => window.__back()); await pg.waitForTimeout(100);
    ok(await pg.evaluate(() => window.__limpa.UI.screen === 'menu'), 'back on settings returns to the menu');
    await pg.tap('[data-act="new"]'); await pg.waitForTimeout(200); await pg.tap('[data-act="play"]'); await pg.waitForTimeout(3500);
    await pg.evaluate(() => { const L = window.__limpa; if (L.UI.modal) { L.UI.modal = null; L.render(); } window.__back(); });
    ok(await pg.evaluate(() => window.__limpa.UI.screen === 'game' && window.__limpa.UI.modal && window.__limpa.UI.modal.type === 'menu'), 'back in a game opens the game menu');
    await pg.evaluate(() => { const L = window.__limpa; L.UI.modal = null; L.UI.screen = 'menu'; L.UI.G = null; L.render(); window.__back(); });
    ok((await log()).includes('exit'), 'back on the main menu leaves the app');
    ok(pg.errs.length === 0, 'no page errors in the store app ' + JSON.stringify(pg.errs));
  }

  // ---- the sign-in link in Supabase's default email: the game opens with the session in the address
  {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const jwt = ['x', b64({ sub: '11111111-2222-4333-8444-555555555555', email: 'link@example.com', exp: 4e9 }), 'sig'].join('.');
    const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    pg.has = (sel) => pg.evaluate((q) => !!document.querySelector(q), sel); pg.text = (sel) => pg.evaluate((q) => (document.querySelector(q) || {}).textContent || '', sel);
    const seen = [];
    await pg.route('**/*.supabase.co/**', (r) => { const u = r.request().url(); seen.push(u.replace(/^.*supabase\.co/, '') + ' ' + (r.request().headers().authorization || '').slice(0, 9));
      r.fulfill({ status: 200, contentType: 'application/json', body: /my_profile/.test(u) ? 'null' : /heartbeat/.test(u) ? '{"friends":[],"requests":[],"sent":[],"invites":[]}' : '{}' }); });
    await pg.goto(base + 'index.html#access_token=' + jwt + '&expires_in=3600&refresh_token=rt1&token_type=bearer&type=magiclink'); await pg.waitForTimeout(1800);
    ok(await pg.evaluate(() => window.Account.session && window.Account.session.uid === '11111111-2222-4333-8444-555555555555' && window.Account.session.email === 'link@example.com'), 'the email link signs you in');
    ok(await pg.evaluate(() => !/access_token/.test(location.href)), 'the tokens are removed from the address bar');
    ok(seen.some((x) => /rpc\/my_profile Bearer x/.test(x)), 'the profile is asked for with the new session');
    ok(await pg.has('#acName'), 'a new account goes straight to picking a name');
    await pg.goto('about:blank'); await pg.goto(base + 'index.html#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'); await pg.waitForTimeout(1400);
    ok(/expired/.test(await pg.text('#toast')) && !(await pg.evaluate(() => /error/.test(location.href))), 'an expired link says so and is cleared');
    await pg.goto(base + 'index.html'); await pg.evaluate(() => { localStorage.clear(); });
    await pg.goto(base + 'index.html'); await pg.waitForTimeout(900); seen.length = 0;
    await pg.evaluate(() => window.Account.sendCode('a@b.co'));
    ok(seen.some((x) => x.startsWith('/auth/v1/otp?redirect_to=' + encodeURIComponent(base + 'index.html'))), 'asking for a code tells Supabase where the link should come back to');
    ok(errs.length === 0, 'no page errors with the email link ' + JSON.stringify(errs));
    await ctx.close();
  }

  // ---- the web pages
  {
    const pg = await page('privacy.html');
    ok(await pg.has('main #delete'), 'privacy.html stands alone, with the deletion section');
    const mail = await pg.evaluate(() => (window.LIMPA_CONFIG || {}).supportEmail);
    ok(mail ? (await pg.text('[data-support-email] a')) === mail : !(await pg.has('[data-support-email] a')), 'the support email shows on the page when one is set');
    ok(pg.errs.length === 0, 'privacy.html has no errors');
  }
  await b.close(); server.close();
  console.log(fails ? fails + ' FAILED' : 'ALL ACCOUNT, SHOP AND PRIVACY CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
