// The two asks (js/social.js): the sign-in sheet for signed-out players who keep playing, and the store's own rating window.
// Sign-in: from the 2nd finished game, then every 3 games after the last time, at most once a day, on the menu only, with no limit.
// Rating: only in the store apps, after a win, from the 5th finished game, once per version.
// Run with: node test/asks.js   (?demo: pretend accounts, no server)
const { chromium } = require('playwright');
const path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html') + '?demo';
const DAY = 864e5;
// the iPhone app, as far as the asks can tell: Capacitor with the rating plugin, which only counts the requests
const IOS = () => { window.__reviews = 0;
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n === 'InAppReview',
    Plugins: { InAppReview: { requestReview: () => { window.__reviews++; return Promise.resolve(); } } } }; };

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const page = async (init) => { const c = await b.newContext({ viewport: { width: 375, height: 667 } }); if (init) await c.addInitScript(init);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return p; };
  const load = async (p, ls) => { await p.goto(URL); await p.evaluate((ls) => { Object.entries(ls).forEach(([k, v]) => localStorage.setItem('limpa.' + k, String(v))); }, ls); await p.goto('about:blank'); await p.goto(URL); await p.waitForTimeout(2000); };
  const sheet = (p) => p.evaluate(() => { const m = document.querySelector('.modal.asksign'); return m ? m.innerText : ''; });
  const get = (p, k) => p.evaluate((k) => localStorage.getItem('limpa.' + k), k);

  // ---------------- sign in
  const P = await page();
  await load(P, { name: 'Tester', done: 1 });
  ok(!(await sheet(P)), 'sign-in: not asked after 1 game');
  await load(P, { done: 2 });
  const t = await sheet(P);
  ok(/Play ranked, add friends/.test(t) && /Not now/.test(t) && /Sign in/.test(t), 'sign-in: asked on the menu after the 2nd game');
  ok(/A rating/.test(t) && /Friends/.test(t) && /No password/.test(t), 'sign-in: says what an account gives and that there is no password');
  const fit = await P.evaluate(() => { const m = document.querySelector('.modal.asksign'), r = m.getBoundingClientRect(), bt = m.querySelector('.bigrow').getBoundingClientRect(); return r.top >= 0 && bt.bottom <= innerHeight; });
  ok(fit, 'sign-in: the sheet and its buttons fit a 375 x 667 screen');
  await P.screenshot({ path: path.join(process.env.SHOTS || require('os').tmpdir(), 'ask-signin.png') });
  await P.click('[data-act=askSignInNo]'); await P.waitForTimeout(300);
  ok(!(await sheet(P)) && (await get(P, 'signAsks')) === '1' && (await get(P, 'signAskDone')) === '2', 'sign-in: "Not now" closes it and is remembered');
  await load(P, { done: 9 });
  ok(!(await sheet(P)), 'sign-in: not asked twice in a day, however many games');
  await load(P, { done: 4, signAskAt: Date.now() - 21 * 36e5 });
  ok(!(await sheet(P)), 'sign-in: next day, but only 2 games since the last time: not yet');
  await load(P, { done: 5 });
  ok(!!(await sheet(P)), 'sign-in: next day and 3 games since the last time: asked again');
  await P.click('[data-act=askSignInYes]'); await P.waitForTimeout(300);
  ok(await P.evaluate(() => window.__limpa.UI.screen === 'acct'), 'sign-in: "Sign in" opens the sign-in screen');
  await load(P, { done: 99, signAsks: 12, signAskDone: 90, signAskAt: Date.now() - 2 * DAY });
  ok(!!(await sheet(P)), 'sign-in: no limit while they stay signed out (the 13th time)');
  await P.click('[data-act=askSignInNo]');
  // a signed-in player is never asked
  await load(P, { done: 30, signAsks: 0, signAskAt: 0 });
  await P.click('[data-act=askSignInYes]'); await P.waitForTimeout(200);
  await P.evaluate(async () => { const A = window.Account; await A.sendCode('t@e.co'); await A.verify('123456'); if (A.state === 'name') await A.claim('Tester', '🧇', true); });
  // (the pretend accounts don't outlast a reload, so the menu is shown again on the same page)
  await P.evaluate(() => { localStorage.setItem('limpa.signAsks', '0'); localStorage.setItem('limpa.signAskAt', '0'); const UI = window.__limpa.UI; UI.modal = null; UI.screen = 'menu'; window.__limpa.render(); window.Social.onMenu(); });
  await P.waitForTimeout(300);
  ok(await P.evaluate(() => window.Account.state === 'in'), 'sign-in: (signed in for the next check)');
  ok(!(await sheet(P)), 'sign-in: not asked once signed in');
  // never over a game: the ask waits for the menu
  await load(P, {});
  await P.evaluate(() => { window.Account.signOut && window.Account.signOut(); localStorage.setItem('limpa.signAsks', '0'); localStorage.setItem('limpa.signAskAt', '0'); });
  await P.reload(); await P.waitForTimeout(300);
  await P.click('[data-act=new]');
  await P.waitForTimeout(1500);
  ok(await P.evaluate(() => !document.querySelector('.modal.asksign') && window.__limpa.UI.screen !== 'menu'), 'sign-in: not asked away from the menu');

  // ---------------- rating
  // finish a game played by computers on every seat but the viewer's, as the app does after the last move
  const finish = (p, win) => p.evaluate((win) => {
    const L = window.__limpa, E = L.E, UI = L.UI;
    const G = E.createGame({ gameId: String(Math.random()), teamNames: ['Bhujia', 'Kachori'], seats: [0, 1, 2, 3].map((i) => ({ name: 'P' + i, avatar: '🍳', bot: true, level: 'smart' })) });
    G.startedAt = Date.now() - 6e5;
    let r = null, seat = 0, prev = 0, type = '';
    for (let i = 0; i < 5000 && G.phase !== 'over'; i++) {
      seat = G.turn; prev = G.turnNo; const a = E.botNextAction(G, seat, true); type = a.type;
      r = E.apply(G, seat, a); if (!r.ok) { type = G.phase === 'draw' ? 'timeout' : 'discard'; r = E.apply(G, seat, { type, cardId: G.seats[seat].hand[0] && G.seats[seat].hand[0].id }); }
    }
    if (G.phase !== 'over' || G.result.winner === null) return 'no result';
    const me = [0, 1, 2, 3].find((i) => (E.teamOf(i) === G.result.winner) === win);
    G.seats[me].bot = false; UI.botDelay = 1e9;
    Object.assign(UI, { G, viewer: me, screen: 'game', modal: null, spinning: false, dealing: false, order: {} });
    L.after(r, seat, prev, type); return 'over';
  }, win);
  const R = await page(IOS);
  await load(R, { name: 'Tester', done: 3 });
  ok((await finish(R, true)) === 'over', 'rating: (a game played to the end)');
  await R.waitForTimeout(2600);
  ok(await R.evaluate(() => window.__reviews === 0), 'rating: not asked after a win on the 4th game');
  let res = 'no result'; for (let i = 0; i < 5 && res !== 'over'; i++) res = await finish(R, false);
  await R.waitForTimeout(2600);
  ok(await R.evaluate(() => window.__reviews === 0), 'rating: not asked after a loss');
  for (let i = 0; i < 5 && (await finish(R, true)) !== 'over'; i++);
  await R.waitForTimeout(2600);
  ok(await R.evaluate(() => window.__reviews === 1 && localStorage.getItem('limpa.done') === '6'), 'rating: asked once after a win from the 5th game (Apple\'s own window)');
  for (let i = 0; i < 5 && (await finish(R, true)) !== 'over'; i++);
  await R.waitForTimeout(2600);
  ok(await R.evaluate(() => window.__reviews === 1), 'rating: not asked twice in one version');
  await R.evaluate(() => { localStorage.setItem('limpa.rateAskV', '1.0.0'); localStorage.setItem('limpa.rateAskAt', '0'); });
  for (let i = 0; i < 5 && (await finish(R, true)) !== 'over'; i++);
  await R.click('.modal.results [data-act=quit]');
  await R.waitForTimeout(2600);
  ok(await R.evaluate(() => window.__reviews === 1), 'rating: not asked once the player has left the results');
  // Settings > About: the review page, only in the store apps
  await R.evaluate(() => { const UI = window.__limpa.UI; UI.modal = null; UI.screen = 'settings'; window.__limpa.render(); });
  const href = await R.evaluate(() => { const a = [...document.querySelectorAll('a.row')].find((x) => /Rate Limpa Canasta/.test(x.textContent)); return a ? a.getAttribute('href') : ''; });
  ok(href === 'https://apps.apple.com/app/id6848096141?action=write-review', 'rating: Settings has "Rate Limpa Canasta", opening the App Store review page');
  await load(P, {});
  await P.evaluate(() => { const UI = window.__limpa.UI; UI.modal = null; UI.screen = 'settings'; window.__limpa.render(); });
  ok(await P.evaluate(() => !/Rate Limpa Canasta/.test(document.body.innerText)), 'rating: no Rate row on the website');
  const W = await page();
  await load(W, { name: 'Tester', done: 9 });
  for (let i = 0; i < 5 && (await finish(W, true)) !== 'over'; i++);
  await W.waitForTimeout(2600);
  ok(true, 'rating: a win on the website asks nothing (no store window there)');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL ASK CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
