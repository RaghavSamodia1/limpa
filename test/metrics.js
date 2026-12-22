// Browser test: anonymous usage counts (js/metrics.js). Uses the real config with the server faked, so nothing reaches
// the live project: the app's counts are caught where they would be sent (log_usage). Checks what is sent (daily
// totals by name, the platform and version), what is never sent (names, emails, cards), that a failed send keeps the
// counts for later, and that Settings > Share usage counts turns it all off.
// Run with: node test/metrics.js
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
const NAMES = ['install', 'day', 'open', 'game_start', 'game_end', 'game_minutes', 'game_quit', 'game_resume', 'room_host', 'room_join', 'signin', 'signup', 'screen', 'howto', 'purchase', 'error'];

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { window.LIMPA_METRICS_TEST = true; });
  const sent = []; let down = false;
  await ctx.route(/supabase\.co\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));   // nothing reaches the live server
  await ctx.route(/\/rest\/v1\/rpc\/log_usage/, (r) => {
    if (down) return r.fulfill({ status: 404, body: '{"message":"not found"}' });
    sent.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, contentType: 'application/json', body: '3' });
  });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  const st = (f, a) => pg.evaluate(f, a);
  const keys = () => { const m = {}; sent.forEach((p) => Object.entries(p.p_counts).forEach(([k, n]) => { m[k] = (m[k] || 0) + n; })); return m; };
  const has = (re) => Object.keys(keys()).some((k) => re.test(k));
  const waitFor = async (re, ms) => { for (let t = 0; t < (ms || 5000); t += 100) { if (has(re)) return true; await pg.waitForTimeout(100); } return false; };
  const tap = (sel) => st((s) => document.querySelector(s).click(), sel);
  const playOut = async () => {
    for (let i = 0; i < 20000; i++) {
      const s = await st(() => { const L = window.__limpa, U = L.UI, G = U.G; if (!G) return 'nogame'; if (G.phase === 'over') return 'over';
        U.botDelay = 0; if (U.spinning) return 'wait'; if (U.cover !== null) { U.cover = null; L.render(); return 'wait'; }
        if (!G.seats[G.turn].bot && !U.botJob) { const a = window.LimpaEngine.botNextAction(G, G.turn); if (a) L.act(a, true); }
        return 'wait'; });
      if (s !== 'wait') return s; await pg.waitForTimeout(25);
    }
    return 'stuck';
  };

  // the app's own version (js/config.js), so a version bump doesn't break this check (it did at 1.1.1)
  const VERSION = /LIMPA_VERSION = '([^']+)'/.exec(require('fs').readFileSync(require('path').join(__dirname, '..', 'js', 'config.js'), 'utf8'))[1];
  await pg.goto(base + 'index.html'); await pg.waitForTimeout(1500);
  ok(await waitFor(/^install\|$/) && has(/^day\|0$/) && has(/^open\|$/) && has(/^screen\|menu$/), 'first open: install, active today (day 0), an open and the menu screen are sent');
  ok(sent.every((p) => p.p_platform === 'web' && p.p_version === VERSION && /^\d{4}-\d\d-\d\d$/.test(p.p_day)), 'each send carries only the day, platform and app version besides the counts');

  await st(() => { window.__limpa.store.set('name', 'Munnuxyz'); });
  await tap('[data-act="new"]'); await st(() => { window.__limpa.UI.lobby.level = 'smart'; }); await tap('[data-act="play"]');
  ok(await waitFor(/^game_start\|computer\.smart\.(practice|ranked)$/), 'a game against the computer is counted with its skill');
  ok(await playOut() === 'over', 'the game plays to the end');
  ok(await waitFor(/^game_end\|computer\.smart\.(win|loss|draw)$/) && has(/^game_minutes\|/), 'its end is counted once, with the result and a length bucket');
  ok(Object.keys(keys()).filter((k) => k.startsWith('game_end|')).length === 1 && Object.entries(keys()).filter(([k]) => k.startsWith('game_end|'))[0][1] === 1, 'the end is counted exactly once');

  await st(() => { const L = window.__limpa; L.UI.G = null; L.UI.modal = null; L.UI.screen = 'menu'; L.render(); });   // back from the results
  await tap('[data-act="new"]'); await tap('[data-act="play"]');
  await pg.waitForTimeout(2500);
  await st(() => { const L = window.__limpa; L.UI.modal = { type: 'quitAsk', what: 'quit' }; L.render(); }); await tap('[data-act="quitYes"]');
  ok(await waitFor(/^game_quit\|computer$/), 'quitting a game before its end is counted');

  await tap('[data-act="goSettings"]'); await pg.waitForTimeout(300);
  ok(await waitFor(/^screen\|settings$/), 'opening Settings is counted as a screen');
  ok(await st(() => !!document.querySelector('[data-act="metrics"][aria-pressed="true"]')), 'Settings shows "Share usage counts", on');

  const all = JSON.stringify(sent);
  ok(!/Munnuxyz|Chunnu|Tunnu|@|"s":"|"r":/.test(all), 'no names, emails or cards are ever sent');
  ok(Object.keys(keys()).every((k) => NAMES.includes(k.split('|')[0])), 'every count is one the server accepts');

  // the server not ready (migration not run yet): counts wait on the phone, and go once it answers
  down = true; const n0 = sent.length;
  await tap('[data-act="rules"]'); await pg.waitForTimeout(800);
  ok(sent.length === n0 && await st(() => JSON.stringify(window.Metrics._state().q).includes('howto|')), 'a failed send keeps the counts on the phone');
  down = false; await st(() => window.Metrics.flush());
  ok(await waitFor(/^howto\|$/), 'they are sent once the server answers');
  ok(await st(() => !JSON.stringify(window.Metrics._state().q).includes('howto|')), 'and then cleared from the phone');
  await st(() => { const L = window.__limpa; L.UI.modal = null; L.render(); });

  // off switch
  await tap('[data-act="metrics"]'); await pg.waitForTimeout(200);
  ok(await st(() => localStorage.getItem('limpa.metrics.off') === '1' && !!document.querySelector('[data-act="metrics"][aria-pressed="false"]')), 'the switch turns it off');
  const n1 = sent.length;
  await tap('[data-act="rules"]'); await pg.waitForTimeout(400); await st(() => { const L = window.__limpa; L.UI.modal = null; L.render(); });
  await st(() => window.Metrics.flush()); await pg.waitForTimeout(400);
  ok(sent.length === n1 && await st(() => Object.keys(window.Metrics._state().q).length === 0), 'off: nothing is counted or sent');
  await pg.reload(); await pg.waitForTimeout(1500);
  ok(sent.length === n1, 'off: a new app open sends nothing either');
  await tap('[data-act="goSettings"]'); await pg.waitForTimeout(200); await tap('[data-act="metrics"]');
  ok(await waitFor(/^open\|$/) && Object.entries(keys()).find(([k]) => k === 'install|')[1] === 1, 'back on: counting starts again, with no second install');

  // a reload on the same day: an open, but not a new active day
  const dayBefore = keys()['day|0'];
  await pg.reload(); await pg.waitForTimeout(1500);
  ok(keys()['day|0'] === dayBefore, 'the same phone counts as active once a day');

  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); server.close();
  console.log(fails ? fails + ' failed' : 'all passed');
})();
