// The first-game guide (js/app.js, "the first-game guide"): who gets it, the tips in a real game against the computer at
// the moments they're for, the draw timer waiting while a tip shows, Got it, a tip closing once you've done what it says,
// Skip tips, New player help from the last tip, and when it never shows (players from before 1.1.1, pass-the-phone games,
// after 3 finished games). Run with: node test/first-game-guide.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}/index.html?demo`;
  const b = await chromium.launch(), errs = [];
  const open = async (init) => {
    const c = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
    await c.addInitScript(() => { window.LIMPA_GUIDE_TEST = true; });
    if (init) await c.addInitScript(init);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE); await p.waitForTimeout(900);
    await p.evaluate(() => { window.__counted = []; const C = window.Metrics && Metrics.count; if (window.Metrics) Metrics.count = (n, k) => { window.__counted.push(n + '|' + k); }; });
    return p;
  };
  const st = (p, f, a) => p.evaluate(f, a);
  const until = async (p, f, a, ms) => { for (let t = 0; t < (ms || 20000); t += 100) { if (await st(p, f, a)) return true; await p.waitForTimeout(100); } return false; };
  const tip = (p) => st(p, () => { const c = document.querySelector('.coach'); return c ? { id: window.__limpa.UI.guideId, title: c.querySelector('.ct').textContent, text: c.querySelector('p').textContent, buttons: [...c.querySelectorAll('button')].map((x) => x.textContent) } : null; });
  const newGame = async (p, setup) => {
    await st(p, () => { const L = window.__limpa; L.UI.G = null; L.UI.modal = null; L.UI.screen = 'menu'; L.render(); });
    await st(p, () => document.querySelector('[data-act="new"]').click());
    await st(p, setup || (() => {}));
    await st(p, () => { const U = window.__limpa.UI; U.lobby.level = 'easy'; U.botDelay = 0; });
    await st(p, () => document.querySelector('[data-act="play"]').click());
    await until(p, () => { const U = window.__limpa.UI; return U.G && !U.spinning && !U.dealing && !U.modal; });
  };
  // let the computers play until it's your turn, in the given phase
  const toMyTurn = (p) => until(p, () => { const U = window.__limpa.UI, G = U.G; U.botDelay = 0; if (U.cover !== null) { U.cover = null; window.__limpa.render(); }
    return G.phase === 'over' || (G.turn === U.viewer && G.phase === 'draw' && !U.botJob); }, null, 30000);
  const click = (p, sel) => st(p, (s) => { const e = document.querySelector(s); if (!e) throw new Error('missing ' + s); e.click(); }, sel);

  // ---------------- a new player
  const P = await open();
  ok((await st(P, () => localStorage.getItem('limpa.guide'))) === 'new', 'a phone opening the game for the first time gets the guide');
  await newGame(P);
  let t = await tip(P);
  const mate = await st(P, () => { const U = window.__limpa.UI; return U.G.seats[(U.viewer + 2) % 4].name; });
  ok(t && t.id === 'team' && t.title === `You and ${mate} are a team` && /sits across from you/.test(t.text), 'first tip: who your partner is (' + (t && t.title) + ')');
  ok(t && t.buttons.join() === 'Got it,Skip tips', 'Got it and Skip tips');
  const playable = await st(P, () => { const c = document.querySelector('.coach').getBoundingClientRect(), a = document.querySelector('.actions').getBoundingClientRect(), h = document.querySelector('.hand').getBoundingClientRect(); return c.bottom <= a.top + 1 && c.bottom <= h.top; });
  ok(playable, 'the tip sits above the buttons and the hand, so play goes on under it');
  await click(P, '[data-act=guideOk]'); await P.waitForTimeout(100);
  ok(!(await tip(P)) || (await tip(P)).id !== 'team', 'Got it closes it, for good');
  ok(await toMyTurn(P), 'the computers play to your turn');
  t = await tip(P);
  ok(t && t.id === 'draw' && t.title === 'Your turn: take a card', 'your turn: how to take a card');
  const d0 = await st(P, () => window.__limpa.UI.deadline - Date.now()); await P.waitForTimeout(2600);
  const d1 = await st(P, () => window.__limpa.UI.deadline - Date.now());
  ok(d0 > 58000 && d1 > 58000, 'the draw timer waits while the tip is up (' + Math.round(d1 / 1000) + ' s left after 2.6 s)');
  await click(P, '.ctl [data-act=draw]'); await P.waitForTimeout(500);
  t = await tip(P);
  ok(t && t.id === 'meld' && /run in one suit/.test(t.text), 'you drew: that tip is done, and the meld tip shows');
  ok((await st(P, () => localStorage.getItem('limpa.guideSeen'))).split(',').includes('draw'), 'drawing counts the draw tip as seen without Got it');
  await click(P, '[data-act=guideOk]'); await P.waitForTimeout(150);
  t = await tip(P);
  ok(t && t.id === 'throw' && /tap Throw/.test(t.text), 'Got it on melds: how to end your turn');
  await st(P, () => { const L = window.__limpa, U = L.UI, G = U.G, me = G.seats[U.viewer]; const a = window.LimpaEngine.botNextAction(G, U.viewer); if (a && a.type !== 'discard') L.act(a, true); });
  await st(P, () => { const L = window.__limpa, U = L.UI, G = U.G; if (G.turn !== U.viewer || G.phase !== 'play') return; const c = G.seats[U.viewer].hand.find((x) => x.id !== G.mustUse); L.act({ type: 'discard', cardId: c.id }, true); });
  await P.waitForTimeout(300);
  ok((await st(P, () => localStorage.getItem('limpa.guideSeen'))).split(',').includes('throw'), 'you threw: the throw tip is done');
  // later turns: no repeats, and the later tips come when they apply
  const shown = new Set();
  for (let i = 0; i < 14; i++) {
    if (!(await toMyTurn(P))) break; if (await st(P, () => window.__limpa.UI.G.phase === 'over')) break;
    let x = await tip(P); if (x) { shown.add(x.id); await click(P, '[data-act=guideOk]'); }
    await st(P, () => { const L = window.__limpa, U = L.UI, G = U.G; const a = window.LimpaEngine.botNextAction(G, U.viewer); if (a) L.act(a, true); });
    for (let k = 0; k < 12; k++) {
      x = await tip(P); if (x) { shown.add(x.id); await click(P, '[data-act=guideOk]'); }
      const more = await st(P, () => { const L = window.__limpa, U = L.UI, G = U.G; if (G.turn !== U.viewer || G.phase === 'over') return false; const a = window.LimpaEngine.botNextAction(G, U.viewer); if (a) L.act(a, true); return true; });
      if (!more) break;
    }
  }
  ok(!shown.has('team') && !shown.has('draw') && !shown.has('meld') && !shown.has('throw'), 'tips already seen never come back (' + [...shown].join(', ') + ')');
  const ranked = await st(P, () => !!window.__limpa.UI.G.ranked);
  ok(shown.has('help') === !ranked, 'the "hint each turn" offer only where hints show (this game: ' + (ranked ? 'ranked' : 'practice, as it is signed out') + ')');
  ok(await st(P, () => window.__counted.filter((k) => /^screen\|guide\.(team|draw|meld|throw)$/.test(k)).length === 4), 'counted: each tip once when it first shows');
  // Skip tips
  await st(P, () => { localStorage.setItem('limpa.guideSeen', 'team'); });
  await newGame(P);
  await toMyTurn(P); t = await tip(P);
  ok(t && t.id === 'draw', 'a tip not yet seen shows in the next game too');
  await click(P, '[data-act=guideSkip]'); await P.waitForTimeout(200);
  ok(!(await tip(P)) && (await st(P, () => localStorage.getItem('limpa.guide'))) === 'off' && /Tips off/.test(await st(P, () => JSON.stringify(window.__limpa.UI.toasts))), 'Skip tips: no more tips, and it says where the rules are');
  await click(P, '.ctl [data-act=draw]'); await P.waitForTimeout(300);
  ok(!(await tip(P)), 'and none later in the game');
  ok(await st(P, () => window.__counted.includes('screen|guide.skip.draw')), 'counted: where tips were skipped');
  await P.close();

  // ---------------- the extra deck tip, on a fixed deal (the Easy computers here don't claim the deck by turn 8)
  const X = await open(() => { let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; localStorage.setItem('limpa.guideSeen', 'team,draw,pickup,meld,throw,wild,grow,help'); });
  await newGame(X);
  let deckTip = null;
  for (let i = 0; i < 8 && !deckTip; i++) {
    if (!(await toMyTurn(X))) break;
    await st(X, () => { const L = window.__limpa, U = L.UI; L.act({ type: 'draw' }, true); });
    await X.waitForTimeout(150);
    const x = await tip(X);
    if (x && x.id === 'deck') deckTip = Object.assign(x, await st(X, () => ({ turn: window.__limpa.UI.G.turnNo, glow: !!document.querySelector('.zonewrap.own .xdeck.guideg') })));
    await st(X, () => { const L = window.__limpa, U = L.UI, G = U.G; if (G.turn !== U.viewer) return; const c = G.seats[U.viewer].hand.find((x) => x.id !== G.mustUse); L.act({ type: 'discard', cardId: c.id }, true); });
  }
  ok(deckTip && deckTip.turn >= 8 && /claim 11 more cards/.test(deckTip.text), 'from the second round: the extra deck, and what it is for' + (deckTip ? ' (turn ' + deckTip.turn + ')' : ''));
  ok(deckTip && deckTip.glow, 'your team\'s Extra deck tab glows while that tip is up');
  await X.close();

  // ---------------- the hint offer, in a practice game
  const H = await open(() => { localStorage.setItem('limpa.guideSeen', 'team,draw,pickup,meld,throw,wild,grow,deck'); });
  await newGame(H, () => { window.__limpa.UI.lobby.ranked = false; });
  await toMyTurn(H); t = await tip(H);
  ok(t && t.id === 'help' && t.buttons.join() === 'Turn it on,No thanks,Skip tips', 'practice game: the last tip offers New player help');
  await click(H, '[data-act=guideHints]'); await H.waitForTimeout(300);
  ok((await st(H, () => localStorage.getItem('limpa.hints'))) === 'on' && (await st(H, () => !!document.querySelector('.ctl .help'))), 'Turn it on: the Help button is there from this turn');
  await H.close();

  // ---------------- who never gets it
  const V = await open(() => { localStorage.setItem('limpa.local', ''); });   // played before 1.1.1: the saved-game key is there
  ok((await st(V, () => localStorage.getItem('limpa.guide'))) === 'off', 'a player from before 1.1.1 never gets the guide');
  await newGame(V); ok(!(await tip(V)), 'no tip in their game');
  await V.close();
  const D = await open(() => { localStorage.setItem('limpa.done', '3'); localStorage.setItem('limpa.guide', 'new'); });
  await newGame(D); ok(!(await tip(D)), 'after 3 finished games, no more tips');
  await D.close();
  const PP = await open();
  await newGame(PP, () => { const s = window.__limpa.UI.lobby.seats; s[2].bot = false; s[2].name = 'Sam'; });
  ok(!(await tip(PP)), 'no tips in a pass-the-phone game');
  await PP.close();

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close(); server.close();
  console.log(fails ? fails + ' FAILED' : 'ALL GUIDE CHECKS PASSED');
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
