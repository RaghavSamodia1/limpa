// Wildcards and pure melds: a computer player puts a Joker or a 2 into a meld that is still pure only for a solid
// reason (the natural cards are gone, or the game is nearly over). Since 29 Dec 2026 (Raghav: players complain the computer
// adds a Joker to pure, and to a meld that already has a 2): only to finish the meld, once the team has a pure meld, never
// while the partner is down to a few cards or may be holding the natural cards, and never onto a meld with a 2; a plan
// that goes out this turn may still. Run with: node test/wild-rule.js
'use strict';
const E = require('../js/engine.js');
E.CFG.smart.expertMs = 40;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
function setup(meldCards, hand, opts) {
  const G = E.createGame({ seats: [0, 1, 2, 3].map(() => ({ bot: true, level: opts.level || 'smart' })) });
  const all = []; G.seats.forEach((s) => { all.push(...s.hand); s.hand = []; }); all.push(...G.stack, ...G.discard); G.teams.forEach((t) => { all.push(...t.deck); t.deck = []; });
  const take = (s, r) => all.splice(all.findIndex((c) => c.s === s && c.r === r), 1)[0];
  const v = E.checkNewMeld(meldCards.map(([s, r]) => take(s, r)), 0);
  G.teams[0].melds.push({ id: 'mx', team: 0, scored: null, points: 0, lt: 0, type: v.meld.type, suit: v.meld.suit, rank: v.meld.rank, slots: v.meld.slots, cards: v.meld.cards });
  if (opts.banked) { const b = E.checkNewMeld([['D', 13], ['D', 12], ['D', 11], ['D', 10], ['D', 9], ['D', 8], ['D', 7]].map(([s, r]) => take(s, r)), 0);   // a finished pure run
    G.teams[0].melds.push({ id: 'mb', team: 0, scored: 'pure', points: 200, lt: 0, type: 'seq', suit: 'D', slots: b.meld.slots }); }
  G.seats[0].hand = hand.map(([s, r]) => take(s, r));
  if (opts.bury) G.discard = opts.bury.map(([s, r]) => take(s, r)); else G.discard = [all.pop()];
  const mate = opts.mate ? opts.mate.map(([s, r]) => take(s, r)) : null;
  [1, 2, 3].forEach((i) => { G.seats[i].hand = all.splice(0, 9); });
  if (mate) G.seats[2].hand = mate;
  if (opts.human) G.seats[2].bot = false;
  if (opts.out) Object.assign(G.teams[0], { deckStatus: 'claimed', deckUsed: true });
  G.teams.forEach((t) => { t.deck = all.splice(0, 11); });
  G.stack = all.splice(0, opts.stack || 25);
  Object.assign(G, { turn: 0, phase: 'play', mustUse: null });
  const acts = []; for (let i = 0; i < 6 && G.turn === 0 && G.phase === 'play'; i++) { const a = E.botNextAction(G, 0, !!opts.sim); acts.push(a.type + (a.confirmImpure ? '(wild into pure)' : '')); if (!E.apply(G, 0, a).ok) break; }
  return acts.join(', ');
}
const A6 = [['S', 1], ['S', 1], ['H', 1], ['H', 1], ['D', 1], ['C', 1]], junk = [['S', 9], ['H', 6], ['D', 4], ['C', 11], ['C', 8]];
const run = [['S', 5], ['S', 4], ['S', 3], ['S', 2]];
const spoils = (s) => /wild into pure/.test(s);
for (const level of ['smart', 'expert']) {
  ok(!spoils(setup(A6, [['J', 0], ...junk], { level })), level + ': six aces down, two aces still unseen: the Joker stays in hand');
  // (the Expert may still prefer to hold the Joker here: its planner weighs that against the imagined rest of the game)
  const dead = [['D', 1], ['C', 1], ['H', 13]];
  if (level === 'smart') ok(spoils(setup(A6, [['J', 0], ...junk], { level, bury: dead, banked: 1 })), level + ': the other aces are in the pile (dead), the team has a pure meld: the Joker finishes the meld');
  ok(!spoils(setup(A6, [['J', 0], ...junk], { level, bury: dead })), level + ': aces dead but no pure meld finished yet: the Joker stays in hand (this may be the team\'s pure meld)');
  if (level === 'smart') ok(spoils(setup(A6, [['J', 0], ...junk], { level, stack: 1 })), level + ': the last turns of the game: the Joker finishes the meld');
  ok(!spoils(setup(A6, [['J', 0], ...junk], { level, stack: 2 })), level + ': a few cards left in the centre, no pure meld yet: the Joker stays in hand');
  ok(!spoils(setup(A6, [['J', 0], ...junk], { level, bury: dead, banked: 1, mate: [['S', 6], ['H', 8], ['C', 12]] })), level + ': the partner is down to 3 cards (going for the extra deck): the Joker stays in hand');
  ok(!spoils(setup([['S', 4], ['S', 5], ['S', 6]], [['J', 0], ...junk], { level, bury: dead, banked: 1, stack: 5 })), level + ': a 3-card pure run, late in the game: no Joker just to make it longer');
  ok(!spoils(setup(run, [['J', 0], ...junk], { level })), level + ': 5-4-3-2 of spades (pure, natural 2): no second wildcard added');
}
// One long meld, not two short ones: with 8-7-6 of clubs on the table, a partner holding 10-9-8 of clubs adds the 9 and
// the 10 to it instead of opening a second clubs run (Raghav's screenshot, 11 Nov 2026).
for (const level of ['smart', 'expert']) {
  const G = E.createGame({ seats: [0, 1, 2, 3].map(() => ({ bot: true, level })) });
  const all = []; G.seats.forEach((s) => { all.push(...s.hand); s.hand = []; }); all.push(...G.stack, ...G.discard); G.teams.forEach((t) => { all.push(...t.deck); t.deck = []; });
  const take = (s, r) => all.splice(all.findIndex((c) => c.s === s && c.r === r), 1)[0];
  const v = E.checkNewMeld([['C', 8], ['C', 7], ['C', 6]].map(([s, r]) => take(s, r)), 0);
  G.teams[0].melds.push({ id: 'mx', team: 0, scored: null, points: 0, lt: 0, type: 'seq', suit: v.meld.suit, rank: undefined, slots: v.meld.slots, cards: undefined });
  G.seats[0].hand = [['C', 10], ['C', 9], ['C', 8], ['S', 12], ['H', 5], ['D', 13], ['S', 3], ['H', 11]].map(([s, r]) => take(s, r));
  G.discard = [all.pop()]; [1, 2, 3].forEach((i) => { G.seats[i].hand = all.splice(0, 11); }); G.teams.forEach((t) => { t.deck = all.splice(0, 11); }); G.stack = all.splice(0, 25);
  Object.assign(G, { turn: 0, phase: 'play', mustUse: null });
  for (let i = 0; i < 6 && G.turn === 0 && G.phase === 'play'; i++) { const a = E.botNextAction(G, 0); if (!E.apply(G, 0, a).ok) break; }
  const T = G.teams[0], clubs = T.melds.filter((m) => m.type === 'seq' && m.suit === 'C');
  ok(clubs.length === 1, level + ': no second clubs run opened beside 8-7-6');
  if (level === 'smart') ok(clubs[0].slots.length === 5, level + ': the 9 and the 10 went onto it (10-9-8-7-6)');
}
// The top card of the pile goes onto a run already down together with cards from the hand, not into a separate run:
// with 7-6-5-4 of spades on the table and the 3 and 2 of spades in hand, the ace from the pile makes 7-6-5-4-3-2-A
// (Raghav's screenshot, 15 Dec 2026: "Why would you open another 3 2 1"). The same with the 2 on the pile.
for (const level of ['easy', 'smart', 'expert']) {
  for (const [top, keep] of [[['S', 1], [['S', 3], ['S', 2]]], [['S', 2], [['S', 3], ['S', 1]]]]) {
    const G = E.createGame({ seats: [0, 1, 2, 3].map(() => ({ bot: true, level })) });
    const all = []; G.seats.forEach((s) => { all.push(...s.hand); s.hand = []; }); all.push(...G.stack, ...G.discard); G.teams.forEach((t) => { all.push(...t.deck); t.deck = []; });
    const take = (s, r) => all.splice(all.findIndex((c) => c.s === s && c.r === r), 1)[0];
    const v = E.checkNewMeld([['S', 7], ['S', 6], ['S', 5], ['S', 4]].map(([s, r]) => take(s, r)), 0);
    G.teams[0].melds.push({ id: 'mx', team: 0, scored: null, points: 0, lt: 0, type: 'seq', suit: 'S', rank: undefined, slots: v.meld.slots, cards: undefined });
    G.seats[0].hand = keep.concat([['H', 9], ['D', 13], ['C', 6], ['H', 12], ['D', 5]]).map(([s, r]) => take(s, r));
    G.discard = [all.pop(), all.pop(), take(...top)]; [1, 2, 3].forEach((i) => { G.seats[i].hand = all.splice(0, 11); }); G.teams.forEach((t) => { t.deck = all.splice(0, 11); }); G.stack = all.splice(0, 25);
    Object.assign(G, { turn: 0, phase: 'draw', mustUse: null });
    let took = false;
    for (let i = 0; i < 8 && G.turn === 0 && G.phase !== 'over'; i++) { const a = E.botNextAction(G, 0); if (a.type === 'pickup') took = true; if (!E.apply(G, 0, a).ok) break; }
    const spades = G.teams[0].melds.filter((m) => m.type === 'seq' && m.suit === 'S');
    const name = level + ': ' + (top[1] === 1 ? 'A' : '2') + ' of spades on the pile, 7-6-5-4 down: ';
    ok(spades.length === 1, name + 'no second spades run opened');
    if (level !== 'expert') ok(took && spades[0].slots.length >= 7, name + 'took the pile and made 7-6-5-4-3-2-A');   // 8-A when the pile held the 8; the Expert may draw instead
  }
}
// A card that fits both a finished meld and an unfinished one goes to the unfinished one (a finished meld scores nothing more).
{
  const G = E.createGame({ seats: [0, 1, 2, 3].map(() => ({ bot: true, level: 'smart' })) });
  const all = []; G.seats.forEach((s) => { all.push(...s.hand); s.hand = []; }); all.push(...G.stack, ...G.discard); G.teams.forEach((t) => { all.push(...t.deck); t.deck = []; });
  const take = (s, r) => all.splice(all.findIndex((c) => c.s === s && c.r === r), 1)[0];
  const lay = (id, cs, scored) => { const v = E.checkNewMeld(cs.map(([s, r]) => take(s, r)), 0); G.teams[0].melds.push({ id, team: 0, scored: scored || null, points: scored ? 200 : 0, lt: 0, type: v.meld.type, suit: v.meld.suit, rank: v.meld.rank, slots: v.meld.slots, cards: v.meld.cards }); };
  lay('run', [['D', 11], ['D', 10], ['D', 9], ['D', 8], ['D', 7], ['D', 6], ['D', 5]], 'pure');
  lay('set', [['S', 12], ['H', 12], ['H', 12], ['S', 12]]);
  G.seats[0].hand = [['D', 12], ['C', 3], ['H', 9], ['S', 6], ['C', 13]].map(([s, r]) => take(s, r));
  G.discard = [all.pop()]; [1, 2, 3].forEach((i) => { G.seats[i].hand = all.splice(0, 11); }); G.teams.forEach((t) => { t.deck = all.splice(0, 11); }); G.stack = all.splice(0, 25);
  Object.assign(G, { turn: 0, phase: 'play', mustUse: null });
  const a = E.botNextAction(G, 0);
  ok(a.type === 'addToMeld' && a.meldId === 'set', 'smart: Q of diamonds goes onto the unfinished set of queens, not the finished diamond run');
}
// A meld that already holds a 2: no Joker added on top of it just for one more card (Raghav, 4 Dec 2026). Here the 2 of
// clubs stands in for the 6; a Joker could take the 6 and make the 2 natural, but the meld stays impure either way.
for (const level of ['smart', 'expert']) {
  const r = setup([['C', 7], ['C', 2], ['C', 5], ['C', 4], ['C', 3]], [['J', 0], ['S', 9], ['H', 6], ['D', 4], ['H', 11], ['D', 8]], { level });   // no clubs in hand, so nothing else extends it
  ok(!/addToMeld/.test(r), level + ': 7-2(=6)-5-4-3 of clubs early in the game: the Joker stays in hand (' + r + ')');
}
// Never a wildcard onto a meld that already holds a 2, even to finish it (Raghav, 29 Dec 2026: "And it adds joker when a
// meld already has a 2"). 7-6-5-4-3-2 of spades is pure with a natural 2; 8-2(=7)-6-5-4-3 of clubs has the 2 as its wildcard.
for (const level of ['easy', 'smart', 'expert']) {
  const dead8 = [['S', 8], ['S', 8], ['S', 1], ['S', 1], ['H', 13]];
  ok(!/wild into pure/.test(setup([['S', 7], ['S', 6], ['S', 5], ['S', 4], ['S', 3], ['S', 2]], [['J', 0], ['H', 9], ['H', 6], ['D', 4], ['C', 11], ['C', 8]], { level, bury: dead8, banked: 1, stack: 1 })),
    level + ': 7-6-5-4-3-2 of spades (natural 2), Joker in hand, last turns: no Joker onto it');
  const acts = setup([['C', 8], ['C', 2], ['C', 6], ['C', 5], ['C', 4], ['C', 3]], [['J', 0], ...junk], { level, banked: 1, stack: 1 });
  ok(!/^addToMeld/.test(acts), level + ': 8-2-6-5-4-3 of clubs (the 2 is its wildcard), Joker in hand: no Joker onto it, even to finish it (' + acts.split(', ')[0] + ')');
}
// Reading the partner: a human partner holding the other two aces (humans hold cards on purpose) - the Expert doesn't
// assume they'd have played them by now, so it keeps the Joker, even with the stack nearly out and a pure meld banked.
{
  const G0 = setup(A6, [['J', 0], ...junk], { level: 'expert', banked: 1, stack: 2, human: 1, mate: [['D', 1], ['C', 1], ['S', 6], ['H', 8], ['C', 12], ['S', 11], ['H', 3], ['D', 6], ['C', 9]] });
  ok(!/wild into pure/.test(G0), 'expert: the human partner may be holding the aces: the Joker stays in hand');
}
// Going out this turn may still use the wildcard: a finished pure run, six aces, the deck claimed, Joker + one card in hand.
for (const level of ['smart', 'expert']) {
  const acts = setup(A6, [['J', 0], ['S', 9]], { level, banked: 1, out: 1 });
  ok(/^addToMeld\(wild into pure\), discard/.test(acts), level + ': the Joker on the six aces lets it go out: it does (' + acts + ')');
}
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
