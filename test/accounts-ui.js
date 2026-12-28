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
  window.__storeApprove = (t) => handlers.approved(t);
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
    ok(await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'settings'; L.render(); return !document.querySelector('[data-act="records"],[data-act="sendRecords"]') && localStorage.getItem('limpa.games') === null; }), 'Settings has no game records, and none are kept on the phone');
    // How to play: picture pages that swipe; a redraw keeps your page; Done closes it
    await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'menu'; L.render(); }); await pg.tap('.links [data-act="rules"]'); await pg.waitForTimeout(200);
    ok(await pg.evaluate(() => document.querySelectorAll('#howPager .ht-page').length === 7 && document.querySelectorAll('#howPager .ht-art .card').length >= 15), 'How to play has 7 pages, drawn with the game\'s own cards');
    await pg.tap('[data-act="howNext"]'); await pg.tap('[data-act="howNext"]'); await pg.waitForTimeout(700);
    ok(await pg.evaluate(() => window.__limpa.UI.modal.page === 2 && document.querySelectorAll('.ht-dots .on').length === 1 && document.querySelectorAll('.ht-dots button')[2].classList.contains('on')), 'Next moves a page at a time and the dots follow');
    await pg.evaluate(() => { const p = document.getElementById('howPager'); p.scrollTo({ left: 4 * p.clientWidth }); }); await pg.waitForTimeout(300);
    ok(await pg.evaluate(() => window.__limpa.UI.modal.page === 4), 'a swipe moves the page too');
    await pg.evaluate(() => window.__limpa.render()); await pg.waitForTimeout(100);
    ok(await pg.evaluate(() => { const p = document.getElementById('howPager'); return Math.round(p.scrollLeft / p.clientWidth) === 4; }), 'a redraw keeps your page');
    await pg.tap('[data-act="howGo"][data-i="6"]'); await pg.waitForTimeout(700);
    ok(await pg.evaluate(() => document.querySelector('.ht-next').textContent === 'Done'), 'the last page (every rule) says Done');
    await pg.tap('[data-act="howNext"]');
    ok(await pg.evaluate(() => window.__limpa.UI.modal === null), 'Done closes How to play');
    ok(pg.errs.length === 0, 'no page errors in the demo flow ' + JSON.stringify(pg.errs));
  }

  // ---- ranked and practice games, duo ratings
  {
    const pg = await page('index.html?demo');
    const st = (f) => pg.evaluate(f);
    await pg.tap('[data-act="new"]');
    ok(await pg.has('.skill.match [data-act="goAcct"][data-from="ranked"]') && await pg.has('.skill.match .seg.on[data-v="off"]'), 'signed out: Practice is picked and Ranked asks you to sign in');
    await pg.tap('.skill.match [data-act="goAcct"]');
    await pg.fill('#acEmail', 'ranked@example.com'); await pg.tap('[data-act="acctSend"]'); await pg.waitForTimeout(250);
    await pg.fill('#acCode', '123456'); await pg.tap('[data-act="acctVerify"]'); await pg.waitForTimeout(400);
    await pg.fill('#acName', 'Ranker'); await pg.check('#acAge'); await pg.check('#acAgree'); await pg.tap('[data-act="acctClaim"]'); await pg.waitForTimeout(600);
    ok(await st(() => window.__limpa.UI.screen === 'lobby' && window.__limpa.UI.lobby.ranked === true), 'after signing in from Ranked you are back on New game with Ranked picked');
    ok(await st(() => window.__limpa.UI.lobby.seats.some((x) => !x.bot && x.name === 'Ranker')), 'your seat takes your account name');
    await pg.tap('[data-act="botToggle"][data-seat="2"]');
    ok(await st(() => { const b = document.querySelector('.skill.match [data-v="on"]'); return !!b && b.disabled; }) && /sharing this phone: practice only/.test(await pg.text('.skill.match .sknote')), 'two people on one phone cannot play ranked');
    for (const s of ['1', '3']) await pg.tap(`[data-act="botToggle"][data-seat="${s}"]`);
    ok(await st(() => { const s = document.querySelector('.screen'); return s.scrollHeight - s.clientHeight <= 1; }), 'New game fits the phone without scrolling, even with four people (Raghav, 13 Dec)');
    for (const s of ['1', '3']) await pg.tap(`[data-act="botToggle"][data-seat="${s}"]`);
    await pg.tap('[data-act="botToggle"][data-seat="2"]');
    await pg.tap('[data-act="play"]'); await pg.waitForTimeout(400);
    ok(await st(() => window.__limpa.UI.G.ranked === true) && await pg.has('.scorebar .vs.rk'), 'a ranked game starts ranked, with a trophy between the scores');
    // move help: off in ranked even with the setting on, back in practice
    await st(() => { const L = window.__limpa; L.store.set('hints', 'on'); });
    for (let i = 0; i < 40 && !(await st(() => { const U = window.__limpa.UI; return U.G.turn === U.viewer && U.G.phase === 'draw' && !U.spinning; })); i++) await pg.waitForTimeout(500);
    await st(() => window.__limpa.render());
    ok(!(await pg.has('[data-act="help"]')), 'no Help button in a ranked game');
    await st(() => { const L = window.__limpa; L.UI.G.ranked = false; L.render(); });
    ok(await pg.has('[data-act="help"]'), 'Help is there in a practice game');
    await st(() => { const L = window.__limpa; L.UI.G.ranked = true; L.store.set('hints', 'off'); L.render(); });
    // handing your seat to the computer makes it practice
    await st(() => { const L = window.__limpa; L.UI.modal = { type: 'menu' }; L.render(); });
    ok(/counts as a loss/.test(await pg.text('.modal .note')), 'the menu says leaving a ranked game counts as a loss');
    await pg.tap('[data-act="seatBot"][data-seat="0"]'); await pg.waitForTimeout(100);
    ok(await st(() => window.__limpa.UI.G.ranked === false), 'switching a seat turns a ranked game into practice');
    // a practice game is never reported
    const before = await st(() => window.Account.profile.games);
    await st(() => { const L = window.__limpa, U = L.UI, G = U.G; U.modal = null; G.seats[0].bot = false; U.lobby.seats[0].bot = false; U.viewer = 0;
      clearTimeout(U.botTimer); U.botTimer = null; G.turn = U.viewer; G.phase = 'play'; G.mustUse = null; G.finalTurn = true; G.turnNo = 30; G.startedAt = Date.now() - 600000;
      const r = window.LimpaEngine.apply(G, U.viewer, { type: 'endGame' }); if (!r.ok) throw new Error(r.error || 'endGame refused'); U.modal = { type: 'results' }; L.render(); });
    await pg.waitForTimeout(500);
    ok(/Practice game/.test(await pg.text('.rated')) && await st(() => window.Account.profile.games) === before, 'a finished practice game shows "not rated" and sends nothing');
    // quitting a ranked game part way counts as a loss
    await st(() => { const L = window.__limpa; L.UI.modal = null; L.UI.screen = 'menu'; L.render(); document.querySelector('[data-act="new"]').click(); document.querySelector('[data-act="play"]').click(); });
    await pg.waitForTimeout(300);
    const r0 = await st(() => window.Account.profile.rating);
    await st(() => { const L = window.__limpa, G = L.UI.G; G.turnNo = 12; G.startedAt = Date.now() - 300000; L.UI.modal = { type: 'menu' }; L.render(); });
    ok(await st(() => window.__limpa.UI.G.ranked === true), 'New game remembers Ranked');
    await pg.tap('[data-act="quit"]'); await pg.waitForTimeout(150);
    ok(await pg.has('.quitask .qa-rank') && await st(() => window.__limpa.UI.screen === 'game') && await st(() => window.Account.profile.rating) === r0, 'Quit asks first, says a ranked game counts as a loss, and nothing happens yet');
    await pg.tap('.quitask [data-act="close"]'); await pg.waitForTimeout(150);
    ok(await st(() => window.__limpa.UI.modal === null && window.__limpa.UI.screen === 'game' && !!window.__limpa.UI.G), 'Keep playing goes straight back to the game');
    await st(() => { window.__limpa.UI.modal = { type: 'menu' }; window.__limpa.render(); });
    await pg.tap('[data-act="quit"]'); await pg.tap('.quitask [data-act="quitYes"]'); await pg.waitForTimeout(500);
    ok(await st(() => window.Account.profile.rating) < r0 && await st(() => window.__limpa.UI.screen === 'menu'), 'leaving a ranked game part way counts as a loss');
    // duos: an online game with an account as your partner rates the pair once
    const duo = await st(async () => { const A = window.Account, me = A.session.uid;
      const seats = [{ uid: me }, { bot: true, level: 'smart' }, { uid: 'f2' }, { bot: true, level: 'smart' }];
      const r = await A.reportGame({ id: 'duo1', kind: 'online', seats, winner: 0, turns: 30, secs: 900 }); return r && r.duo; });
    ok(duo && duo.partner === 'Bholi' && duo.rating > 1200, 'an online win with Bholi as partner gives the pair a duo rating');
    await st(() => { const L = window.__limpa; L.UI.screen = 'menu'; L.UI.modal = null; L.render(); });
    await pg.tap('[data-act="goBoard"]'); await pg.waitForTimeout(400);
    await pg.tap('[data-act="boardTab"][data-tab="duos"]'); await pg.waitForTimeout(500);
    ok(await st(() => [...document.querySelectorAll('.lrow .ln b')].some((b) => /Ranker/.test(b.textContent) && /Bholi|Asha/.test(b.textContent))), 'the Duos board lists your pair');
    ok(await pg.has('.lrow .ava2'), 'duo rows show both pictures');
    await st(() => { const L = window.__limpa; L.UI.screen = 'menu'; L.render(); });
    await pg.tap('[data-act="goMe"]'); await pg.waitForTimeout(500);
    ok(/You & Bholi/.test(await st(() => document.body.textContent)), 'your profile lists your duos');
    const exp = await st(() => window.Account.exportData());
    ok(Array.isArray(exp.duos) && exp.duos.length >= 1, 'your data export includes your duos');
    ok(pg.errs.length === 0, 'no page errors in ranked, practice and duos ' + JSON.stringify(pg.errs));
  }

  // ---- the web build: nothing for sale
  {
    const pg = await page('index.html');
    await pg.tap('[data-act="goSettings"]');
    ok(await pg.has('.lookbox') && !(await pg.has('[data-act="shopBuy"]')) && !(await pg.has('[data-act="shopRestore"]')), 'the web build shows looks but sells nothing');
    ok(!(await pg.evaluate(() => [...document.styleSheets].some((s) => /googleapis|gstatic/.test(s.href || '')))), 'no font server is contacted');
    ok(pg.errs.length === 0, 'no page errors on the web build ' + JSON.stringify(pg.errs));
  }

  // ---- the store apps when the purchase plugin loads late and deviceready has already gone by
  {
    const late = `(${NATIVE.toString()})(); const C = window.CdvPurchase; delete window.CdvPurchase; setTimeout(() => { window.CdvPurchase = C; }, 1500);`;
    const pg = await page('index.html', late);
    await pg.waitForTimeout(1200);
    await pg.tap('[data-act="goSettings"]'); await pg.waitForTimeout(200);
    ok(/₹249/.test(await pg.text('[data-act="shopBuy"][data-id="supporter_pack"]')), 'a late purchase plugin is still found and its price shown');
    ok(pg.errs.length === 0, 'no page errors with a late plugin ' + JSON.stringify(pg.errs));
  }

  // ---- the store apps: purchases through the plugin, restore, Android back button
  {
    const pg = await page('index.html', NATIVE);
    const log = () => pg.evaluate(() => window.__storeLog.slice());
    ok((await log()).some((l) => l === 'register supporter_pack:non:android-playstore,tip_small:con:android-playstore,tip_large:con:android-playstore'), 'the pack and two tips are registered with Google Play');
    await pg.tap('[data-act="goSettings"]'); await pg.waitForTimeout(200);
    ok(/₹249/.test(await pg.text('[data-act="shopBuy"][data-id="supporter_pack"]')), 'the store price is shown on the button');
    await pg.evaluate(() => { window.__counted = []; window.Metrics = { count: (n, k) => window.__counted.push(n + ' ' + k) }; });
    await pg.evaluate(() => window.__storeApprove({ products: [{ id: 'io.github.raghavsamodia1.limpa' }], finish() { window.__storeLog.push('finish app receipt'); } }));
    ok((await log()).includes('finish app receipt') && (await pg.evaluate(() => window.__counted.length)) === 0 && !(await pg.evaluate(() => window.Shop.supporter())),
      "the App Store's receipt for the app itself is finished but counts no purchase and grants nothing");
    await pg.tap('[data-act="shopBuy"][data-id="tip_small"]'); await pg.waitForTimeout(300);
    ok((await pg.evaluate(() => window.__counted)).includes('purchase tip_small'), 'a real tip is counted as a purchase');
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

  // ---- invite notices in the iPhone app: asked only on "Turn on", the token reaches the server, a tapped notice opens the room
  {
    const PUSH = () => {
      const log = (window.__pushLog = []); const L = {};
      let perm = 'prompt';
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {
        App: { addListener() {}, exitApp() {} },
        PushNotifications: {
          addListener(ev, f) { L[ev] = f; return Promise.resolve({ remove() {} }); },
          async checkPermissions() { log.push('check'); return { receive: perm }; },
          async requestPermissions() { log.push('ask'); perm = 'granted'; return { receive: perm }; },
          async register() { log.push('register'); setTimeout(() => L.registration && L.registration({ value: 'f00d'.repeat(16) }), 20); },
        } } };
      window.__tapNotice = (room) => L.pushNotificationActionPerformed && L.pushNotificationActionPerformed({ actionId: 'tap', notification: { data: { room, from: 'Sam' } } });
    };
    const pg = await page('index.html?demo', PUSH);
    const plog = () => pg.evaluate(() => window.__pushLog.slice());
    ok(!(await plog()).includes('ask'), 'the app never asks about notifications by itself');
    await pg.tap('[data-act="goAcct"]');
    await pg.fill('#acEmail', 'push@example.com'); await pg.tap('[data-act="acctSend"]'); await pg.waitForTimeout(250);
    await pg.fill('#acCode', '123456'); await pg.tap('[data-act="acctVerify"]'); await pg.waitForTimeout(400);
    await pg.fill('#acName', 'Pusher'); await pg.check('#acAgree'); await pg.check('#acAge'); await pg.tap('[data-act="acctClaim"]'); await pg.waitForTimeout(600);
    ok(!(await plog()).includes('ask') && !(await plog()).includes('register'), 'signing in does not ask either');
    await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'friends'; L.render(); }); await pg.waitForTimeout(200);
    ok(await pg.has('[data-act="pushOn"]'), 'Friends offers invite notices');
    await pg.tap('[data-act="pushOn"]'); await pg.waitForTimeout(400);
    ok((await plog()).join(',').includes('ask,register'), 'Turn on asks the phone, then registers');
    ok(await pg.evaluate(() => window.Account.pushState === 'on'), 'notices are on (the server took the token)');
    ok(await pg.evaluate(() => Object.keys(localStorage).some((k) => /pushToken/.test(k) && /f00d/.test(localStorage.getItem(k)))), 'the token is kept for signing out');
    ok(!(await pg.has('[data-act="pushOn"]')), 'the offer goes away once on');
    await pg.evaluate(() => window.__tapNotice('482913')); await pg.waitForTimeout(700);
    ok(await pg.evaluate(() => window.__limpa.UI.joinCode === '482913'), 'tapping a notice joins that room');
    ok(pg.errs.length === 0, 'no page errors with notices ' + JSON.stringify(pg.errs));
  }

  // ---- sharing a friend code: WhatsApp-ready text (bold name, code alone in monospace, an add link) and a banner picture
  {
    const SHARE = () => { window.__shared = null; navigator.canShare = (d) => !!(d && d.files); navigator.share = async (d) => { window.__shared = { text: d.text, files: (d.files || []).map((f) => ({ name: f.name, type: f.type, size: f.size })) }; }; };
    const pg = await page('index.html?demo', SHARE);
    await pg.tap('[data-act="goAcct"]'); await pg.fill('#acEmail', 'share@example.com'); await pg.tap('[data-act="acctSend"]'); await pg.waitForTimeout(250);
    await pg.fill('#acCode', '123456'); await pg.tap('[data-act="acctVerify"]'); await pg.waitForTimeout(400);
    await pg.fill('#acName', 'penguin'); await pg.check('#acAgree'); await pg.check('#acAge'); await pg.tap('[data-act="acctClaim"]'); await pg.waitForTimeout(600);
    await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'friends'; L.render(); }); await pg.waitForTimeout(200);
    await pg.tap('[data-act="shareCode"]'); await pg.waitForTimeout(1500);
    const sh = await pg.evaluate(() => window.__shared), code = await pg.evaluate(() => window.Account.profile.friend_code);
    ok(sh && sh.text.includes('*penguin*') && sh.text.includes('\n```' + code + '```\n'), 'the message has the name in bold and the code alone on a line in monospace');
    ok(sh && sh.text.includes('https://raghavsamodia1.github.io/limpa/#add=' + code), 'the message links to adding you on the public site (never localhost or the app\'s own address)');
    ok(sh && sh.files.length === 1 && sh.files[0].type === 'image/jpeg' && sh.files[0].size > 20000 && sh.files[0].size < 400000, 'a banner picture goes with it ' + JSON.stringify(sh && sh.files));
    // a friend opens the link on a fresh phone: sign in, then Friends with the code filled in
    const pg2 = await page('index.html?demo#add=' + code);
    await pg2.waitForTimeout(600);
    ok(await pg2.has('#acEmail'), 'the add link asks a signed-out friend to sign in first');
    await pg2.fill('#acEmail', 'otter@example.com'); await pg2.tap('[data-act="acctSend"]'); await pg2.waitForTimeout(250);
    await pg2.fill('#acCode', '123456'); await pg2.tap('[data-act="acctVerify"]'); await pg2.waitForTimeout(400);
    await pg2.fill('#acName', 'otter'); await pg2.check('#acAgree'); await pg2.check('#acAge'); await pg2.tap('[data-act="acctClaim"]'); await pg2.waitForTimeout(900);
    ok(await pg2.evaluate((c) => window.__limpa.UI.screen === 'friends' && document.querySelector('#frIn').value === c, code), 'then Friends opens with the code filled in');
    ok(pg.errs.length === 0 && pg2.errs.length === 0, 'no page errors sharing a code ' + JSON.stringify(pg.errs.concat(pg2.errs)));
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

  // ---- sign in with a phone number (codes by text or WhatsApp), against the demo server
  {
    const pg = await page('index.html?demo');
    await pg.tap('[data-act="goAcct"]'); await pg.waitForTimeout(200);
    ok(await pg.has('[data-act="acctPhone"]'), 'the sign-in screen offers a phone number when the server has phone codes on');
    await pg.tap('[data-act="acctPhone"]');
    ok(await pg.has('#acPhone') && await pg.has('[data-act="acctSms"]') && await pg.has('[data-act="acctWa"]'), 'the phone step offers a text and a WhatsApp code');
    ok((await pg.evaluate(() => document.getElementById('acPhone').value)) === '+91 ', 'the number starts with +91');
    await pg.fill('#acPhone', '12'); await pg.tap('[data-act="acctSms"]'); await pg.waitForTimeout(150);
    ok(/country code/.test(await pg.text('.formmsg')), 'a number that is too short is refused with a message');
    await pg.fill('#acPhone', '98765 43210'); await pg.tap('[data-act="acctWa"]'); await pg.waitForTimeout(250);
    ok(await pg.has('#acCode') && /WhatsApp/.test(await pg.text('.ttl')) && /\+91 98765 43210/.test(await pg.text('.lede')), 'a bare Indian number gets +91 and the code step says WhatsApp and the number');
    ok(await pg.has('[data-act="acctPhone"]') && /another number/.test(await pg.text('.links')), 'the code step offers another number, not another email');
    await pg.fill('#acCode', '123456'); await pg.tap('[data-act="acctVerify"]'); await pg.waitForTimeout(400);
    await pg.fill('#acName', 'Phoner'); await pg.check('#acAge'); await pg.check('#acAgree'); await pg.tap('[data-act="acctClaim"]'); await pg.waitForTimeout(600);
    ok(await pg.evaluate(() => window.Account.state === 'in' && window.Account.session.phone === '+919876543210' && !window.Account.session.email), 'the phone account is made and remembers its number');
    ok(await pg.evaluate(async () => (await window.Account.exportData()).account.phone === '919876543210'), 'Download my data includes the phone number');
    await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'settings'; L.render(); });
    ok(/\+91 98765 43210/.test(await pg.text('.row[data-act="goMe"]')), 'settings shows the number on the account row');
    await pg.evaluate(() => { window.Account.signOut(); window.Account.useFake().S.phone = false; window.Account.phoneWays = null; const L = window.__limpa; L.UI.acct = null; L.UI.screen = 'acct'; L.render(); });
    await pg.waitForTimeout(250);
    ok(!(await pg.has('[data-act="acctPhone"]')), 'with phone codes off on the server, only email is offered');
    ok(pg.errs.length === 0, 'no page errors in the phone flow ' + JSON.stringify(pg.errs));
  }

  // ---- phone codes against Supabase's real calls (faked): what is sent, and what a failed WhatsApp says
  {
    // no service worker: after a reload it would fetch the auth settings itself, past the fake server
    const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    const sent = []; let phoneOn = false;
    await pg.route('**/*.supabase.co/**', (r) => { const u = r.request().url(), body = r.request().postData() || '';
      if (/auth\/v1\/settings/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ external: { email: true, phone: phoneOn }, sms_provider: 'twilio_verify' }) });
      if (/auth\/v1\/(otp|verify)/.test(u)) sent.push(u.replace(/^.*\/auth\/v1\//, '') + ' ' + body);
      if (/auth\/v1\/otp/.test(u) && /whatsapp/.test(body)) return r.fulfill({ status: 500, contentType: 'application/json', body: '{"code":500,"error_code":"sms_send_failed","msg":"Error sending confirmation OTP to provider: Invalid parameter"}' });
      if (/auth\/v1\/verify/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: 'x.y.z', refresh_token: 'rt', expires_in: 3600, user: { id: '11111111-2222-4333-8444-555555555555', email: '', phone: '919876543210' } }) });
      r.fulfill({ status: 200, contentType: 'application/json', body: /my_profile/.test(u) ? 'null' : /heartbeat/.test(u) ? '{"friends":[],"requests":[],"sent":[],"invites":[]}' : '{}' }); });
    pg.has = (sel) => pg.evaluate((q) => !!document.querySelector(q), sel); pg.text = (sel) => pg.evaluate((q) => (document.querySelector(q) || {}).textContent || '', sel);
    await pg.goto(base + 'index.html'); await pg.waitForTimeout(900);
    const configured = await pg.evaluate(() => window.Account.configured && /supabase\.co/.test((window.LIMPA_CONFIG || {}).supabaseUrl || ''));
    if (configured) {
      await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'acct'; L.render(); }); await pg.waitForTimeout(300);
      ok(!(await pg.has('[data-act="acctPhone"]')), 'the live server has phone codes off, so the app shows email only');
      phoneOn = true; await pg.reload(); await pg.waitForTimeout(900);
      await pg.evaluate(() => { const L = window.__limpa; L.UI.screen = 'acct'; L.render(); }); await pg.waitForTimeout(300);
      ok(await pg.has('[data-act="acctPhone"]'), 'switching phone codes on in the dashboard shows them with no app update');
      await pg.tap('[data-act="acctPhone"]'); await pg.fill('#acPhone', '+91 98765-43210'); await pg.tap('[data-act="acctWa"]'); await pg.waitForTimeout(400);
      ok(/WhatsApp codes are not working/.test(await pg.text('.formmsg')) && await pg.has('#acPhone'), 'a WhatsApp code that cannot be sent says so and suggests a text');
      ok((await pg.evaluate(() => document.getElementById('acPhone').value)) === '+91 98765-43210', 'the number typed is still there after the error');
      await pg.tap('[data-act="acctSms"]'); await pg.waitForTimeout(400);
      ok(sent.some((x) => x === 'otp {"phone":"+919876543210","channel":"sms","create_user":true}'), 'a text code asks Supabase with the number in +91 form and channel sms');
      await pg.fill('#acCode', '654321'); await pg.tap('[data-act="acctVerify"]'); await pg.waitForTimeout(600);
      ok(sent.some((x) => x === 'verify {"type":"sms","phone":"+919876543210","token":"654321"}'), 'the code is checked as a phone code');
      ok(await pg.evaluate(() => window.Account.session && window.Account.session.phone === '+919876543210'), 'the session keeps the number with its +');
    } else ok(true, 'no live server configured: real-call phone checks skipped');
    ok(errs.length === 0, 'no page errors with phone codes ' + JSON.stringify(errs));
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
