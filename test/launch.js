// Browser test: opening the app, and redraws that keep your place (Raghav, 21 Dec 2026: two screen recordings).
// 1. The store app opened on black, then brown, then a blank screen, then the logo, then another blank before the game.
//    The launch screen, the web view and the loading screen's first frame must be one colour, and from the moment the logo
//    shows until the game or menu is there, some frame of it is always on screen (sampled every animation frame).
// 2. Settings jumped back to the top every 20 s (the friends heartbeat redrew it). A redraw keeps where the screen, a sheet
//    and the pages inside them were scrolled to; an unchanged heartbeat doesn't redraw at all.
// Uses the demo accounts server (?demo). Run with: node test/launch.js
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

// ---- 0. the three first colours agree (files only)
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const capColour = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8')).backgroundColor.toUpperCase();
const board = fs.readFileSync(path.join(ROOT, 'ios/App/App/Base.lproj/LaunchScreen.storyboard'), 'utf8');
const bc = board.match(/<color key="backgroundColor" red="([\d.]+)" green="([\d.]+)" blue="([\d.]+)"[^>]*customColorSpace="sRGB"/);
const boardColour = bc ? hex(bc[1] * 255, bc[2] * 255, bc[3] * 255) : null;
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sp = page.match(/#splash\{[^}]*background:(#[0-9A-Fa-f]{6})/);
const splashColour = sp ? sp[1].toUpperCase() : null;
ok(boardColour === capColour, `the iPhone launch screen is the web view's colour (${boardColour} / ${capColour})`);
ok(splashColour === capColour, `the loading screen starts in that colour too (${splashColour})`);
ok(!/<image\b|imageView/.test(board), 'the launch screen draws no picture (a 2732 px one showed black)');
const plist = fs.readFileSync(path.join(ROOT, 'ios/App/App/Info.plist'), 'utf8');
ok(/<key>UIUserInterfaceStyle<\/key>\s*<string>Light<\/string>/.test(plist), 'the iPhone app is always light (no dark system colours behind the game)');
const styles = fs.readFileSync(path.join(ROOT, 'android/app/src/main/res/values/styles.xml'), 'utf8');
const an = styles.match(/<item name="windowSplashScreenBackground">(#[0-9A-Fa-f]{6})<\/item>/);
ok(an && an[1].toUpperCase() === capColour, `Android 12+'s launch screen is that colour too, not the system's black (${an && an[1]})`);

// records every animation frame from the first one: the loading screen's look, and whether the app has drawn under it
const SAMPLER = () => {
  window.__frames = [];
  const tick = () => {
    const s = document.getElementById('splash'), app = document.getElementById('app');
    const op = (e, p) => (e ? +getComputedStyle(e, p).opacity : 0);
    const f = { t: performance.now(), on: !!s, appUp: !!(app && app.querySelector(':scope > .screen, :scope > .game')) };
    if (s) { const c = getComputedStyle(s); f.bg = c.backgroundColor; f.op = +c.opacity; f.sky = op(s, '::before');
      f.logo = Math.max(op(s.querySelector('.name')), op(s.querySelector('.sky'))); }
    window.__frames.push(f);
    if (s || window.__frames.length < 30 || window.__frames.filter((x) => !x.on).length < 12) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
function launchChecks(frames, label) {
  const withSplash = frames.filter((f) => f.on);
  ok(withSplash.length > 20, `${label}: the loading screen shows (${withSplash.length} frames)`);
  const first = withSplash[0] || {};
  ok(first.bg === 'rgb(255, 227, 196)' && first.sky < 0.2, `${label}: its first frame is the flat launch colour (${first.bg}, sky ${first.sky && first.sky.toFixed(2)})`);
  // from the logo's arrival until the loading screen is gone: the logo, or the app coming through it, is always visible
  const i0 = frames.findIndex((f) => f.on && f.logo * f.op > 0.9);
  let worst = 1, at = -1;
  for (let i = Math.max(0, i0); i0 >= 0 && i < frames.length; i++) {
    const f = frames[i]; if (!f.on && i > i0) { const v = f.appUp ? 1 : 0; if (v < worst) { worst = v; at = f.t; } break; }
    const v = Math.max(f.logo * f.op, f.appUp ? 1 - f.op : 0);
    if (v < worst) { worst = v; at = f.t; }
  }
  ok(i0 >= 0 && worst >= 0.35, `${label}: no blank frame between the logo and the app (least visible ${worst.toFixed(2)} at ${Math.round(at)} ms)`);
  const last = withSplash[withSplash.length - 1] || {};
  ok(last.t < 2200, `${label}: the loading screen is gone by ${Math.round(last.t)} ms`);
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const b = await chromium.launch();
  const errs = [];

  // ---- 1. opening the app, on the menu and into a saved game
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await ctx.addInitScript(SAMPLER);
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto(base + 'index.html?demo'); await pg.waitForTimeout(2600);
    launchChecks(await pg.evaluate(() => window.__frames), 'menu');
    ok(await pg.evaluate(() => window.__limpa.UI.screen === 'menu' && !document.getElementById('splash')), 'menu: the menu is up and the loading screen removed');
    // start a game against the computer, then open the app again: it goes straight back into the game
    await pg.evaluate(() => document.querySelector('[data-act="new"]').click());
    await pg.evaluate(() => { const L = window.__limpa; L.UI.lobby.level = 'easy'; L.UI.lobby.ranked = false; });
    await pg.evaluate(() => document.querySelector('[data-act="play"]').click());
    await pg.waitForTimeout(1500);
    ok(!!(await pg.evaluate(() => localStorage.getItem('limpa.local'))), 'a game is saved on the phone');
    await pg.reload(); await pg.waitForTimeout(2600);
    launchChecks(await pg.evaluate(() => window.__frames), 'saved game');
    ok(await pg.evaluate(() => window.__limpa.UI.screen === 'game'), 'saved game: the app opens back into it');
    await ctx.close();
  }

  // ---- 2. redraws keep your place
  {
    const ctx = await b.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(e.message));
    const st = (f, a) => pg.evaluate(f, a);
    await pg.goto(base + 'index.html?demo'); await pg.waitForTimeout(1800);
    await st(async () => { const A = window.Account; await A.sendCode('t@e.co'); await A.verify('123456'); if (A.state === 'name') await A.claim('Tester', '🧇', true); });
    await st(() => { const L = window.__limpa; L.UI.screen = 'settings'; L.render(); });
    const top = () => st(() => document.querySelector('#app > .screen').scrollTop);
    const room = await st(() => { const s = document.querySelector('#app > .screen'); return s.scrollHeight - s.clientHeight; });
    ok(room > 200, `Settings scrolls on a small phone (${room} px)`);
    await st(() => { const s = document.querySelector('#app > .screen'); s.scrollTop = s.scrollHeight; window.__same = s; });
    const bottom = await top();
    // the heartbeat, twice: the first may bring news, the second is the same list again
    await st(() => window.Account.beat()); await pg.waitForTimeout(150);
    ok(Math.abs((await top()) - bottom) <= 1, `Settings: still at the bottom after the friends heartbeat (${await top()} of ${bottom})`);
    await st(() => { window.__same = document.querySelector('#app > .screen'); });
    await st(() => window.Account.beat()); await pg.waitForTimeout(150);
    ok(await st(() => window.__same.isConnected), 'Settings: an unchanged heartbeat does not redraw the screen (a swipe in progress keeps going)');
    await st(() => window.__limpa.render());
    ok(Math.abs((await top()) - bottom) <= 1, 'Settings: any redraw keeps the scroll');
    // a change made near the bottom (the Sound switch) redraws in place
    await st(() => { const s = document.querySelector('#app > .screen'); s.scrollTop = s.scrollHeight; });
    const y0 = await top(), snd0 = await st(() => window.__limpa.Sound.on);
    await st(() => document.querySelector('#app > .screen [data-act="sound"]').click()); await pg.waitForTimeout(200);
    ok((await st(() => window.__limpa.Sound.on)) !== snd0 && Math.abs((await top()) - y0) <= 1, `Settings: the Sound switch at the bottom flips and keeps the place (${y0} → ${await top()})`);
    await st(() => document.querySelector('#app > .screen [data-act="sound"]').click());
    // a different screen starts at its top
    await st(() => { const L = window.__limpa; L.UI.screen = 'menu'; L.render(); L.UI.screen = 'settings'; L.render(); });
    ok((await top()) === 0, 'opening Settings again starts at the top');
    // the menu still redraws when the friends list really changes (here: a friend request sent from another screen)
    await st(() => { const L = window.__limpa; L.UI.screen = 'menu'; L.render(); window.__same = document.querySelector('#app > .screen'); });
    await st(() => window.Account.beat()); await pg.waitForTimeout(150);
    ok(await st(() => window.__same.isConnected), 'menu: an unchanged heartbeat leaves it alone');
    await st(() => window.Account.addFriend('Golu')); await pg.waitForTimeout(250);
    ok(!(await st(() => window.__same.isConnected)), 'menu: a changed friends list redraws it');

    // the Table rules sheet on a 4-inch phone: steppers and the switch at its foot keep the sheet where it was
    await st(() => { const L = window.__limpa; L.UI.modal = null; L.UI.screen = 'menu'; L.render(); document.querySelector('[data-act="new"]').click(); });
    await st(() => document.querySelector('[data-act="house"]').click()); await pg.waitForTimeout(400);
    const sheet = () => st(() => { const m = document.querySelector('#app > .ov > .modal'); return m ? [m.scrollTop, m.scrollHeight - m.clientHeight] : null; });
    const sh = await sheet();
    ok(sh && sh[1] > 40, `Table rules scrolls on a 4-inch phone (${sh && sh[1]} px)`);
    await st(() => { const m = document.querySelector('#app > .ov > .modal'); m.scrollTop = m.scrollHeight; });
    const s0 = (await sheet())[0];
    await st(() => document.querySelector('[data-act="hDecks"]').click()); await pg.waitForTimeout(250);
    ok(Math.abs((await sheet())[0] - s0) <= 1, `Table rules: the extra-deck switch at the foot keeps the sheet's place (${s0} → ${(await sheet())[0]})`);
    await st(() => { const m = document.querySelector('#app > .ov > .modal'); m.scrollTop = m.scrollHeight; });
    const s1 = (await sheet())[0];
    await st(() => { const b = [...document.querySelectorAll('[data-act="hStep"]')].find((e) => !e.disabled); b.click(); }); await pg.waitForTimeout(250);
    ok(Math.abs((await sheet())[0] - s1) <= 30, `Table rules: a stepper keeps the sheet's place (${s1} → ${(await sheet())[0]})`);

    // How to play, a long page in a sheet: a redraw keeps the page where it was
    await st(() => { const L = window.__limpa; L.UI.modal = null; L.UI.screen = 'menu'; L.render(); L.UI.modal = { type: 'rules' }; L.render(); });
    await pg.waitForTimeout(400);
    const hp = () => st(() => { const p = [...document.querySelectorAll('.ht-page, #app > .ov > .modal')].find((e) => e.scrollHeight > e.clientHeight + 20); if (!p) return null; return p.scrollTop; });
    const can = await st(() => { const p = [...document.querySelectorAll('.ht-page, #app > .ov > .modal')].find((e) => e.scrollHeight > e.clientHeight + 20); if (!p) return false; p.scrollTop = 160; return true; });
    if (can) { const h0 = await hp(); await st(() => window.__limpa.render()); ok(Math.abs((await hp()) - h0) <= 1, `How to play: a redraw keeps the page (${h0} → ${await hp()})`); }
    else ok(true, 'How to play: nothing to scroll at this size');
    await ctx.close();
  }

  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs.slice(0, 3)));
  await b.close(); server.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
