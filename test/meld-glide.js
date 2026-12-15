// Meld glides (Open Items 5): when a meld grows or a new one goes down (yours or a computer's), every meld card that
// moves on screen must glide there, not jump. Plays seeded games in the All view and, for 40 meld plays, compares the
// cards whose place changed with the cards that had a running animation.   node test/meld-glide.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const pg = await (await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })).newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('file://' + require('path').resolve(__dirname, '..', 'index.html') + ''); await pg.waitForTimeout(1200);
  const out = await pg.evaluate(async () => {
    const L = window.__limpa, UI = L.UI, E = L.E, rows = [];
    const seats = [0, 1, 2, 3].map((i) => ({ name: 'P' + i, avatar: '🥞', bot: true, level: 'smart' }));
    UI.lobby = { gameId: '1', teamNames: ['A', 'B'], level: 'smart', seats: seats.map((s) => ({ ...s })) };
    const pos = () => { const m = {}; document.querySelectorAll('.meld [data-cid]').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width) m[e.dataset.cid] = [r.left, r.top, r.width]; }); return m; };
    for (let seed = 1; seed < 40 && rows.length < 40; seed++) {
      let s = seed * 104729; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const G = E.createGame({ gameId: '1', teamNames: ['A', 'B'], seats });
      UI.G = G; UI.botDelay = 1e9; Object.assign(UI, { screen: 'game', viewer: 0, spinning: false, dealing: false, order: {}, peek: null, deadline: null });
      for (let i = 0; i < 900 && G.phase !== 'over' && rows.length < 40; i++) {
        const seat = G.turn, a = E.botNextAction(G, seat, true);
        const meldy = a && (a.type === 'addToMeld' || a.type === 'newMeld') && G.teams[seat % 2].melds.length >= 2;
        if (meldy) { UI.peek = 'all'; UI.peekStage = 'x'; }
        if (meldy) { L.render(); await new Promise((r) => setTimeout(r, 350)); }
        const p0 = meldy ? pos() : null;
        if (!E.apply(G, seat, a).ok) { E.apply(G, seat, { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[seat].hand[0].id }); continue; }
        if (!meldy) continue;
        UI.actor = { seat, type: a.type }; UI.peekStage = 'x'; UI.peek = 'all';
        // the view must stay All for a fair comparison: render keeps peek while the stage key is unchanged
        L.render();
        const anim = new Set(document.getAnimations().filter((x) => x.playState === 'running' && x.effect && x.effect.target && x.effect.target.dataset && x.effect.target.dataset.cid).map((x) => x.effect.target.dataset.cid));
        const flying = new Set([...document.querySelectorAll('.meld [data-cid]')].filter((e) => e.style.visibility === 'hidden').map((e) => e.dataset.cid));
        await new Promise((r) => setTimeout(r, 450));
        const p1 = pos(); let moved = 0, glided = 0, still = [];
        Object.keys(p1).forEach((cid) => { const q = p0[cid]; if (!q || flying.has(cid)) return; const d = Math.abs(q[0] - p1[cid][0]) + Math.abs(q[1] - p1[cid][1]) + Math.abs(q[2] - p1[cid][2]); if (d > 2) { moved++; if (anim.has(cid)) glided++; else still.push(cid); } });
        rows.push({ who: seat === 0 ? 'you' : 'seat ' + seat, type: a.type, moved, glided });
      }
    }
    return rows;
  });
  const bad = out.filter((r) => r.glided < r.moved), moved = out.reduce((n, r) => n + r.moved, 0);
  bad.forEach((r) => console.log(`FAIL ${r.who} ${r.type}: ${r.moved} meld cards moved, ${r.glided} glided`));
  if (errs.length) console.log('FAIL page errors: ' + errs.join(' | '));
  if (out.length < 20) console.log('FAIL only ' + out.length + ' meld plays found');
  const ok = !bad.length && !errs.length && out.length >= 20;
  console.log(`${out.length} meld plays, ${moved} meld card moves: ${ok ? 'ALL PASSED (every move glided)' : 'FAILED'}`);
  await b.close(); process.exit(ok ? 0 : 1);
})();
