// Online fairness: what a guest's phone receives (E.redact) never holds a card it may not see.
// Plays whole games with computer players; after every move, for every seat, the state that seat would be sent is
// searched for the id of every card hidden from it (other hands, the centre stack, the extra decks) that was never
// public (never in the discard pile or a meld). Also checks that a game's ids say nothing about the cards.
// node test/redact.js [games]
const E = require('../js/engine.js');
const GAMES = +process.argv[2] || 30;
let checks = 0, fails = 0;
const fail = (m) => { fails++; if (fails <= 10) console.log('FAIL ' + m); };

// a seeded Math.random, so a failure can be replayed
let seed = 12345; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

for (let g = 0; g < GAMES; g++) {
  const seats = [0, 1, 2, 3].map((i) => ({ name: 'P' + i, bot: true, level: ['easy', 'smart', 'expert'][(g + i) % 3] }));
  const G = E.createGame({ gameId: 'g' + g, seats });
  const pub = new Set();
  const notePublic = () => { G.discard.forEach((c) => pub.add(c.id)); G.teams.forEach((t) => t.melds.forEach((m) => E.meldCards(m).forEach((c) => pub.add(c.id)))); };
  for (let step = 0; step < 3000 && G.phase !== 'over'; step++) {
    notePublic();
    for (let seat = 0; seat < 4; seat++) {
      const hidden = [];
      G.seats.forEach((p, i) => { if (i !== seat) p.hand.forEach((c) => { if (!pub.has(c.id)) hidden.push(c.id); }); });
      G.stack.forEach((c) => { if (!pub.has(c.id)) hidden.push(c.id); });
      G.teams.forEach((t) => t.deck.forEach((c) => { if (!pub.has(c.id)) hidden.push(c.id); }));
      const sent = JSON.stringify(E.redact(G, seat));
      checks++;
      const leak = hidden.find((id) => sent.includes('"' + id + '"'));
      if (leak) fail(`game ${g} step ${step}: seat ${seat} is sent hidden card ${leak} (${E.cardName([...G.stack, ...G.seats.flatMap((p) => p.hand), ...G.teams.flatMap((t) => t.deck)].find((c) => c.id === leak))})`);
    }
    const seat = G.turn, a = E.botNextAction(G, seat, true);
    if (!E.apply(G, seat, a).ok) E.apply(G, seat, { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[seat].hand[0].id });
  }
}

// ids are a game's own: across games the same id names different cards, and an id doesn't follow the deal order
const kindOf = (G, id) => { const all = [...G.stack, ...G.discard, ...G.seats.flatMap((p) => p.hand), ...G.teams.flatMap((t) => t.deck)]; const c = all.find((x) => x.id === id); return c.s + c.r; };
const g1 = E.createGame({}), g2 = E.createGame({});
let same = 0; for (let i = 0; i < 108; i++) if (kindOf(g1, 'c' + i) === kindOf(g2, 'c' + i)) same++;
checks++; if (same > 20) fail(`ids name the same card in two games ${same} times out of 108`);
let fixedHits = 0; const built = (() => { const out = []; let id = 0; for (let d = 0; d < 2; d++) { for (const s of ['S', 'H', 'D', 'C']) for (let r = 1; r <= 13; r++) out.push(s + r); out.push('J0', 'J0'); } return out; })();
for (let i = 0; i < 108; i++) if (kindOf(g1, 'c' + i) === built[i]) fixedHits++;
checks++; if (fixedHits > 20) fail(`ids still follow the fixed card order (${fixedHits} of 108)`);
// and a deal still replays: dealOf + fromDeal give back the same cards
const back = E.fromDeal(E.dealOf(g1), {});
checks++; if (JSON.stringify(back.seats.map((p) => p.hand.map((c) => c.id + c.s + c.r))) !== JSON.stringify(g1.seats.map((p) => p.hand.map((c) => c.id + c.s + c.r)))) fail('a deal no longer replays');

console.log(`${GAMES} games, ${checks} checks: ` + (fails ? fails + ' FAILED' : 'ALL PASSED'));
process.exit(fails ? 1 : 0);
