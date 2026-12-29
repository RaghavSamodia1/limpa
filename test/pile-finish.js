// A pile whose top card finishes one of the team's melds is always taken, and the card goes onto that meld.
// Raghav, 29 Dec 2026 (a tester's screenshot): "Munnu left both the ace of spades... even if it's our pure", with
// 7-6-5-4-3-2 of spades on the table, and the other team took both aces. The Expert's lookahead passed on such a pile
// 1 to 3 times in 10 (in its played-out games a partner often picks the card up later). Run with: node test/pile-finish.js
'use strict';
const E = require('../js/engine.js');
E.CFG.smart.expertMs = 60;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const lay = (G, all, team, id, cs) => {
  const take = (s, r) => all.splice(all.findIndex((c) => c.s === s && c.r === r), 1)[0];
  const v = E.checkNewMeld(cs.map(([s, r]) => take(s, r)), 0);
  G.teams[team].melds.push({ id, team, scored: null, points: 0, lt: 0, type: v.meld.type, suit: v.meld.suit, rank: v.meld.rank, slots: v.meld.slots, cards: v.meld.cards });
};
// seat 2 (the partner, a computer) to draw; the pile's top card is `top`; o: pile size, hand size, the other team's melds
function table(seed, level, run, top, o, params) {
  let s = seed; const rnd = Math.random; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const G = E.createGame({ seats: [0, 1, 2, 3].map((i) => ({ name: 'P' + i, bot: i !== 0, level, params })) });
  const all = []; G.seats.forEach((x) => { all.push(...x.hand); x.hand = []; }); all.push(...G.stack, ...G.discard); G.teams.forEach((t) => { all.push(...t.deck); t.deck = []; });
  const card = all.splice(all.findIndex((c) => c.s === top[0] && c.r === top[1]), 1)[0];
  lay(G, all, 0, 'ours', run);
  if (o.theirs) o.theirs.forEach((m, i) => lay(G, all, 1, 'k' + i, m));
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  G.teams.forEach((t) => { t.deck = all.splice(0, 11); });
  [0, 1, 2, 3].forEach((i) => { G.seats[i].hand = all.splice(0, o.hand); });
  G.discard = all.splice(0, o.pile - 1).concat([card]);
  G.stack = all.splice(0, 25);
  Object.assign(G, { turn: 2, phase: 'draw', mustUse: null, turnNo: 20 });
  Math.random = rnd;
  return { G, card };
}
const SPADES = [['S', 7], ['S', 6], ['S', 5], ['S', 4], ['S', 3], ['S', 2]];
const THEIRS = [[['S', 13], ['S', 12], ['S', 11], ['S', 10]], [['H', 8], ['H', 7], ['H', 6], ['H', 5], ['H', 4]]];
const spots = [{ pile: 3, hand: 10 }, { pile: 12, hand: 10 }, { pile: 3, hand: 10, theirs: THEIRS }, { pile: 6, hand: 6, theirs: THEIRS }];
for (const level of ['easy', 'smart', 'expert']) {
  let took = 0, onto = 0, n = 0;
  spots.forEach((o, k) => { for (let t = 0; t < 6; t++) {
    const { G, card } = table(4000 + k * 100 + t * 7, level, SPADES, ['S', 1], o); n++;
    const a = E.botNextAction(G, 2); if (a.type !== 'pickup') continue; took++;
    E.apply(G, 2, a); const b = E.botNextAction(G, 2);
    if (b.type === 'addToMeld' && b.meldId === 'ours' && b.cardIds.includes(card.id)) onto++;
  } });
  ok(took === n, `${level}: the ace of spades on the pile finishes our 7-6-5-4-3-2 of spades: takes the pile (${took}/${n})`);
  ok(onto === took, `${level}: and puts the ace on the run, which is then pure and complete (${onto}/${took})`);
}
{
  let took = 0, n = 0; const off = { finishTake: 0 };
  spots.forEach((o, k) => { for (let t = 0; t < 6; t++) { const { G } = table(4000 + k * 100 + t * 7, 'expert', SPADES, ['S', 1], o, off); n++; if (E.botNextAction(G, 2).type === 'pickup') took++; } });
  console.log(`  (with the rule off, the Expert takes ${took}/${n} of these piles)`);
}
console.log(fails ? fails + ' FAILED' : 'ALL PILE-FINISH CHECKS PASSED');
