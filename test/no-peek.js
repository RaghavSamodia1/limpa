// The computer players never look at hidden cards. For many positions, every card the player to move cannot see (the
// centre stack and its order, the other hands, the extra decks) is shuffled into a different but equally possible deal,
// keeping only what that player knows (cards it saw others pick up). With the same random numbers and the same clock,
// the computer must choose exactly the same move. Any difference would mean a decision depends on hidden cards.
// Run with: node test/no-peek.js [positions]
'use strict';
const E = require('../js/engine.js');
const N = +process.argv[2] || 120;
let fails = 0, checked = 0, seed = 1;
const ok = (c, m) => { if (!c) { fails++; process.exitCode = 1; console.log('FAIL ' + m); } };
const realRandom = Math.random, realNow = Date.now;
let rs = 1, clock = 0;
const seeded = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x80000000; };
function decide(G, seat, s0) {
  rs = s0; clock = 1e12; Math.random = seeded; Date.now = () => (clock += 1);
  try { return JSON.stringify(E.botNextAction(JSON.parse(JSON.stringify(G)), seat)); }
  finally { Math.random = realRandom; Date.now = realNow; }
}
// another deal that the player to move cannot tell apart from this one
function reshuffleHidden(G, seat) {
  const H = JSON.parse(JSON.stringify(G)), mem = H.minds && H.minds[seat];
  const known = new Set(); if (mem) mem.known.forEach((l) => l.forEach((x) => known.add(x.id)));
  const pool = [];
  H.seats.forEach((p, i) => { if (i !== seat) p.hand.forEach((c) => { if (!known.has(c.id)) pool.push(c); }); });
  pool.push(...H.stack); H.teams.forEach((t) => pool.push(...t.deck));
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(realRandom() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  let k = 0;
  H.seats.forEach((p, i) => { if (i !== seat) p.hand = p.hand.map((c) => (known.has(c.id) ? c : pool[k++])); });
  H.stack = H.stack.map(() => pool[k++]); H.teams.forEach((t) => { t.deck = t.deck.map(() => pool[k++]); });
  return H;
}
for (const level of ['smart', 'expert']) {
  E.CFG.smart.expertMs = 25;
  let n = 0;
  while (n < N) {
    const G = E.createGame({ seats: [0, 1, 2, 3].map(() => ({ bot: true, level })) });
    while (G.phase !== 'over' && n < N) {
      const seat = G.turn;
      if (realRandom() < .25) {
        const a = decide(G, seat, seed), b = decide(reshuffleHidden(G, seat), seat, seed);
        ok(a === b, `${level}: seat ${seat}, turn ${G.turnNo}, ${G.phase}: ${a} vs ${b} after reshuffling hidden cards`);
        checked++; n++; seed++;
      }
      const act = E.botNextAction(G, seat, level === 'smart');
      const r = E.apply(G, seat, act); if (!r.ok) E.apply(G, seat, { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[seat].hand[0].id });
    }
  }
}
console.log(`${checked} decisions checked against a reshuffled hidden deal: ${fails ? fails + ' FAILED' : 'ALL PASSED'}`);
