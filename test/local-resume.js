// Browser test: a game on this phone outlives the app (Open Items 15). It is saved after every move and opens again
// where it was after a reload; Quit clears it; a room link leaves it for a Resume button; passing the phone shows the
// cover first; a ranked game left unfinished counts as a loss when another game starts, or when it is a day old.
// Uses the demo accounts server (?demo). Run with: node test/local-resume.js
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

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  const st = (f, a) => pg.evaluate(f, a);
  const tap = (sel) => st((s) => { const e = document.querySelector(s); if (!e) throw new Error('missing ' + s); e.click(); }, sel);
  const has = (sel) => st((s) => !!document.querySelector(s), sel);
  const saved = () => st(() => { try { return JSON.parse(localStorage.getItem('limpa.local')); } catch (e) { return null; } });
  const until = async (f, a, ms) => { for (let t = 0; t < (ms || 20000); t += 100) { if (await st(f, a)) return true; await pg.waitForTimeout(100); } return false; };
  // plays your turns with the Easy computer's moves (the other seats are computers) until turn n
  const playTo = async (n) => {
    for (let i = 0; i < 600; i++) {
      const s = await st((t) => { const L = window.__limpa, U = L.UI, G = U.G; if (!G) return 'nogame'; if (G.turnNo >= t || G.phase === 'over') return 'done';
        U.botDelay = 0; if (U.spinning) return 'wait'; if (U.cover !== null) { U.cover = null; L.render(); return 'wait'; }
        if (!G.seats[G.turn].bot && !U.botJob) { const a = window.LimpaEngine.botNextAction(G, G.turn); if (a) L.act(a, true); }
        return 'wait'; }, n);
      if (s !== 'wait') return s;
      await pg.waitForTimeout(40);
    }
    return 'stuck';
  };
  const newGame = async (setup) => {
    await st(() => { const L = window.__limpa; L.UI.G = null; L.UI.modal = null; L.UI.screen = 'menu'; L.render(); });
    await tap('[data-act="new"]');
    await st(setup || (() => {}));
    await st(() => { window.__limpa.UI.lobby.level = 'easy'; });
    await tap('[data-act="play"]');
    await until(() => !window.__limpa.UI.spinning);
  };
  const mine = () => st(() => { const U = window.__limpa.UI; return U.G.seats[U.viewer].hand.map((c) => c.id).sort().join(','); });

  await pg.goto(base + 'index.html?demo'); await pg.waitForTimeout(900);

  // ---- a practice game is saved and picks up again after the app is closed
  await newGame(() => { window.__limpa.UI.lobby.ranked = false; });
  ok(!!(await saved()) && (await saved()).G.startedAt === await st(() => window.__limpa.UI.G.startedAt), 'a new game is saved on the phone at once');
  ok(await playTo(6) === 'done', 'played to turn 6');
  await until(() => { const U = window.__limpa.UI; return !U.G.seats[U.G.turn].bot; });   // stop on your turn, so nothing moves while the app is closed
  const s1 = await saved(), hand1 = await mine(), turn1 = await st(() => window.__limpa.UI.G.turnNo);
  ok(s1 && s1.G.turnNo === turn1 && s1.G.seats[s1.viewer].hand.map((c) => c.id).sort().join(',') === hand1, 'the saved game is the game on screen, after every move');
  await pg.reload(); await pg.waitForTimeout(1200);
  ok(await st(() => window.__limpa.UI.screen === 'game' && !!window.__limpa.UI.G), 'opening the app again goes straight back to the game');
  ok(await st(() => window.__limpa.UI.G.startedAt) === s1.G.startedAt && await st(() => window.__limpa.UI.G.turnNo) === turn1 && await mine() === hand1,
    'the same game, at the same turn, with the same cards in your hand (closing the app cannot re-deal)');
  ok(await has('.scorebar') && !(await has('.modal')), 'the table shows, with no sheet over it');
  ok(await playTo(turn1 + 8) === 'done', 'the picked-up game plays on (computers move, your turns work)');

  // ---- Quit ends it for good
  await st(() => { window.__limpa.UI.modal = { type: 'menu' }; window.__limpa.render(); });
  await tap('[data-act="quit"]'); await tap('.quitask [data-act="quitYes"]'); await pg.waitForTimeout(200);
  ok(await st(() => localStorage.getItem('limpa.local')) === '' && await st(() => window.__limpa.UI.screen === 'menu'), 'Quit clears the saved game');
  await pg.reload(); await pg.waitForTimeout(1200);
  ok(await st(() => window.__limpa.UI.screen === 'menu') && !(await has('[data-act="resumeLocal"]')), 'after Quit the app opens on the menu, with nothing to resume');

  // ---- opened by a room link: the game waits behind a Resume button
  await newGame(() => { window.__limpa.UI.lobby.ranked = false; });
  await playTo(3);
  const s2 = await saved();
  await pg.goto(base + 'index.html?demo&x=1#room=123456'); await pg.waitForTimeout(1200);
  ok(await st(() => window.__limpa.UI.screen === 'join' && !window.__limpa.UI.G), 'a room link opens the Join screen, not the saved game');
  await st(() => { const L = window.__limpa; L.UI.screen = 'menu'; L.render(); });
  ok(await has('[data-act="resumeLocal"]') && /Resume your game/.test(await st(() => document.querySelector('[data-act="resumeLocal"]').textContent)), 'the menu offers "Resume your game"');
  await tap('[data-act="resumeLocal"]'); await pg.waitForTimeout(300);
  ok(await st(() => window.__limpa.UI.screen === 'game') && await st(() => window.__limpa.UI.G.startedAt) === s2.G.startedAt, 'Resume your game goes back into it');

  // ---- passing the phone: the next player taps in first, so the last player's hand is not left showing
  await newGame(() => { const L = window.__limpa; L.UI.lobby.ranked = false; document.querySelector('[data-act="botToggle"][data-seat="2"]').click(); });
  await st(() => { window.__limpa.UI.botDelay = 0; });
  await until(() => { const U = window.__limpa.UI; if (U.cover !== null) { U.cover = null; window.__limpa.render(); } return !U.G.seats[U.G.turn].bot && U.cover === null; });
  await pg.reload(); await pg.waitForTimeout(1200);
  ok(await st(() => { const U = window.__limpa.UI; return U.screen === 'game' && U.cover === U.G.turn; }) && await has('.passbox [data-act="reveal"]'),
    'two people on one phone: the game opens on the pass-the-phone cover');

  // ---- ranked: started over instead of picked up, the old game counts as a loss
  await st(() => { const L = window.__limpa; L.UI.G = null; L.UI.cover = null; L.UI.screen = 'menu'; L.render(); });
  await tap('[data-act="new"]'); await st(() => { const b = document.querySelector('[data-act="botToggle"][data-seat="2"]'); if (b && !window.__limpa.UI.lobby.seats[2].bot) b.click(); });
  await tap('.skill.match [data-act="goAcct"]');
  await pg.fill('#acEmail', 'resume@example.com'); await tap('[data-act="acctSend"]'); await pg.waitForTimeout(250);
  await pg.fill('#acCode', '123456'); await tap('[data-act="acctVerify"]'); await pg.waitForTimeout(400);
  await pg.fill('#acName', 'Resumer'); await pg.check('#acAge'); await pg.check('#acAgree'); await tap('[data-act="acctClaim"]'); await pg.waitForTimeout(600);
  ok(await st(() => window.__limpa.UI.screen === 'lobby' && window.__limpa.UI.lobby.ranked === true), 'signed in, New game has Ranked picked');
  await st(() => { window.__limpa.UI.lobby.level = 'easy'; }); await tap('[data-act="play"]'); await until(() => !window.__limpa.UI.spinning);
  ok(await st(() => window.__limpa.UI.G.ranked === true), 'a ranked game is on');
  await playTo(9);
  await st(() => { window.__limpa.UI.G.startedAt -= 300000; });
  await playTo(await st(() => window.__limpa.UI.G.turnNo + 1));
  const s3 = await saved(), r0 = await st(() => window.Account.profile.rating);
  ok(s3.G.ranked && s3.G.turnNo >= 9, 'the ranked game is saved');
  await st(() => { const L = window.__limpa; L.UI.G = null; L.UI.modal = null; L.UI.screen = 'menu'; L.render(); });   // as after a room link
  ok(await has('[data-act="resumeLocal"]'), 'the menu offers to resume it');
  await tap('[data-act="new"]'); await st(() => { window.__limpa.UI.lobby.level = 'easy'; }); await tap('[data-act="play"]'); await pg.waitForTimeout(600);
  const r1 = await st(() => window.Account.profile.rating);
  ok(r1 < r0, `starting a new game instead counts the unfinished ranked one as a loss (${r0} to ${r1})`);
  ok(/unfinished ranked game counted as a loss/.test(await st(() => document.body.textContent)), 'a message says why the rating went down');
  ok((await saved()).G.startedAt !== s3.G.startedAt, 'the new game is the one saved now');

  // ---- ranked, left for more than a day: a loss the next time the app opens
  await until(() => !window.__limpa.UI.spinning);
  await playTo(9);
  await st(() => { window.__limpa.UI.G.startedAt -= 300000; });
  await playTo(await st(() => window.__limpa.UI.G.turnNo + 1));
  await until(() => { const U = window.__limpa.UI; return !U.G.seats[U.G.turn].bot && !U.botJob; });   // your turn: nothing saves over the change below
  const s4 = await saved();
  await st(() => { const s = JSON.parse(localStorage.getItem('limpa.local')); s.at = Date.now() - 25 * 3600 * 1000; localStorage.setItem('limpa.local', JSON.stringify(s)); });
  // the demo server forgets everyone on a reload, so watch what the app sends instead
  await pg.addInitScript(() => { let A; Object.defineProperty(window, 'Account', { configurable: true, get() { return A; },
    set(v) { A = v; window.__reports = []; const f = v.reportGame; v.reportGame = (g) => { window.__reports.push(g); return f(g); }; } }); });
  await pg.reload(); await pg.waitForTimeout(1200);
  const sent = await st(() => window.__reports);
  const me = s4.G.seats[s4.viewer];
  ok(sent.length === 1 && sent[0].kind === 'computer' && sent[0].winner === 1 - me.team && sent[0].turns === s4.G.turnNo && sent[0].id === (s4.G.gameId || 'g') + '-' + s4.G.startedAt,
    'a ranked game left for over a day is sent as a loss when the app opens ' + JSON.stringify(sent.map((g) => [g.kind, g.winner, g.turns])));
  ok(await st(() => window.__limpa.UI.screen === 'menu') && await st(() => localStorage.getItem('limpa.local')) === '', 'and the app opens on the menu, the old game gone');

  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close(); server.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
