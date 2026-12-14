// Plays a real game in a browser (your seat auto-played) and counts what breaks smoothness: cards that teleport instead
// of gliding, animations cut off by a redraw, CSS animations restarted, dropped frames, long tasks.
//   node tools/measure-smoothness.js [siteFolder=.] [seconds=40] [cpuSlowdown=4]      PROF=1 adds a CPU profile
// Plays ~N seconds of a real game in the browser (human seat auto-played) and records animation breaks.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] || '.'), SECS = +process.argv[3] || 40, THROTTLE = +process.argv[4] || 4;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/^\/+/, '') || 'index.html'); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
server.listen(0, '127.0.0.1', async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const pg = await ctx.newPage(); const cdp = await ctx.newCDPSession(pg);
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.addInitScript(() => {
    const M = window.__M = { anims: 0, cut: 0, cutKinds: {}, cssStarts: {}, renders: 0, gaps: [], long: 0, longMs: 0 };
    const live = new Set();
    const orig = Element.prototype.animate;
    Element.prototype.animate = function (k, o) { const a = orig.call(this, k, o); M.anims++; live.add({ a, el: this, kind: (this.className && String(this.className).split(' ')[0]) || this.tagName }); return a; };
    let last = 0, prevPos = new Map(), prevView = '';
    M.jumps = {}; M.jumpN = 0;
    const scanJumps = () => {
      const g = document.querySelector('.game'); const view = g ? g.className.replace(/\benter\b/, '') : '';
      const now = new Map();
      document.querySelectorAll('[data-cid]').forEach((el) => {
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity < .2) return;
        const r = el.getBoundingClientRect(); if (!r.width) return;
        const z = el.closest('.hand') ? 'hand' : el.closest('.meld') ? 'meld' : el.closest('.topwrap,.history') ? 'pile' : 'other';
        now.set(el.dataset.cid + z, { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, z, anim: el.getAnimations().length > 0 });
      });
      for (const [k, p] of now) { const q = prevPos.get(k); if (!q) continue;
        const d = Math.hypot(p.x - q.x, p.y - q.y) + Math.abs(p.w - q.w);
        if (d > 24) { const key = (p.anim || q.anim ? 'glide ' : 'TELEPORT ') + p.z + (view !== prevView ? ' (view switched)' : ''); M.jumps[key] = (M.jumps[key] || 0) + 1; M.jumpN++; } }
      prevPos = now; prevView = view;
    };
    const tick = (t) => { if (last) M.gaps.push(t - last); last = t; try { scanJumps(); } catch (e) {}
      for (const x of live) { const st = x.a.playState; if (st === 'finished' || st === 'idle') { live.delete(x); continue; }
        if (!x.el.isConnected && !(x.el.closest && x.el.closest('.fly'))) { M.cut++; M.cutKinds[x.kind] = (M.cutKinds[x.kind] || 0) + 1; live.delete(x); } }
      requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    document.addEventListener('animationstart', (e) => { const k = e.animationName + ' @' + ((e.target.className && String(e.target.className).split(' ').slice(0, 2).join('.')) || e.target.tagName); M.cssStarts[k] = (M.cssStarts[k] || 0) + 1; }, true);
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { M.long++; M.longMs += e.duration; })).observe({ type: 'longtask' }); } catch (e) {}
  });
  await pg.goto('http://127.0.0.1:' + server.address().port + '/index.html'); await pg.waitForTimeout(1500);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await pg.evaluate(() => {
    const L = window.__limpa, UI = L.UI, E = L.E;
    const r0 = L.render; // count renders
    UI.lobby = { gameId: '1', teamNames: ['Bhujia', 'Kachori'], level: 'expert', seats: [{ name: 'You', bot: false }, { name: 'Chunnu', bot: true, level: 'expert' }, { name: 'Munnu', bot: true, level: 'expert' }, { name: 'Tunnu', bot: true, level: 'expert' }] };
    UI.G = E.createGame({ gameId: '1', teamNames: UI.lobby.teamNames, seats: UI.lobby.seats });
    Object.assign(UI, { screen: 'game', viewer: 0, spinning: false, dealing: false, modal: null, order: {} });
    L.render(); L.scheduleBot();
    const mo = new MutationObserver(() => window.__M.renders++); mo.observe(document.getElementById('app'), { childList: true });
    // auto-play the human seat like a person: one step every ~0.9 s
    setInterval(() => { const G = UI.G; if (!G || G.phase === 'over' || G.turn !== 0 || UI.modal || performance.now() < (UI.viewSettle || 0)) return;   // like a person: not before the table has settled
      const a = E.botNextAction(G, 0, true), t = G.turnNo; const r = E.apply(G, 0, a); if (r.ok) L.after(r, 0, t, a.type); }, 900);
  });
  if (process.env.PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
  await pg.waitForTimeout(SECS * 1000);
  if (process.env.PROF) { const { profile: p } = await cdp.send('Profiler.stop');
    const byId = {}; p.nodes.forEach((n) => byId[n.id] = n); const par = {}; p.nodes.forEach((n) => (n.children || []).forEach((c) => par[c] = n.id));
    const dt = {}; p.samples.forEach((sm, i) => { dt[sm] = (dt[sm] || 0) + (p.timeDeltas[i] || 0); });
    const key = (n) => n.callFrame.functionName + '@' + n.callFrame.url.split('/').pop() + ':' + (n.callFrame.lineNumber + 1);
    const self = {}, incl = {}; let tot = 0;
    p.nodes.forEach((n) => { const t = dt[n.id] || 0; tot += t; self[key(n)] = (self[key(n)] || 0) + t; const seen = new Set(); let x = n; while (x) { const k = key(x); if (!seen.has(k)) { seen.add(k); incl[k] = (incl[k] || 0) + t; } x = byId[par[x.id]]; } });
    const idle = (self['(idle)@:0'] || 0); const busy = tot - idle;
    console.log('busy', (busy / 1000).toFixed(0), 'ms of', (tot / 1000).toFixed(0));
    console.log('SELF'); Object.entries(self).filter(([k]) => !/idle|program|root/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 14).forEach(([k, v]) => console.log('  ' + (100 * v / busy).toFixed(1) + '% ' + k));
    console.log('INCL'); Object.entries(incl).filter(([k]) => /app\.js|engine|style|garbage|Layout|Style/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 18).forEach(([k, v]) => console.log('  ' + (100 * v / busy).toFixed(1) + '% ' + k)); }
  const M = await pg.evaluate(() => { const M = window.__M, g = M.gaps; return { renders: M.renders, anims: M.anims, cut: M.cut, cutKinds: M.cutKinds, cssStarts: M.cssStarts, jumps: M.jumps, jumpN: M.jumpN, frames: g.length, dropped: g.filter((x) => x > 34).length, worst: Math.round(Math.max(...g)), over100: g.filter((x) => x > 100).length, long: M.long, longMs: Math.round(M.longMs), turns: window.__limpa.UI.G.turnNo }; });
  console.log(JSON.stringify(M, null, 1)); console.log('errors', errs);
  await b.close(); server.close();
});
