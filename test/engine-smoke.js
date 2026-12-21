// Headless smoke test for the rules engine: plays full computer-only games and checks
// that cards are conserved (108, or 162 at a 6-player table) and that every game ends. Run with: node test/engine-smoke.js
// Every 4th game uses house rules: 6 players (3 decks, melds of 9), or other meld sizes and going-out needs.
'use strict';
const E = require('../js/engine.js');
E.CFG.smart.expertMs = 25;     // rules check, not strength: Experts still plan and search, just briefly

const GAMES = +process.argv[2] || 200;
const LEVELS = ['smart', 'easy', 'expert'];
let outs = 0, stacks = 0, draws = 0;

const HOUSE = [{ players: 6 }, { players: 4, completeAt: 9, outMelds: 3, outPure: 2 }, { players: 6, completeAt: 7, deckToCentre: false }, { players: 4, outMelds: 1, outPure: 0, deckToCentre: false }];
let six = 0;
for (let g = 0; g < GAMES; g++) {
  const rules = g % 4 === 3 ? HOUSE[(g >> 2) % HOUSE.length] : null, R = E.makeRules(rules);
  const G = E.createGame({ rules, seats: Array.from({ length: R.players }, (_, i) => ({ name: 'P' + i, bot: true, level: LEVELS[(g + i) % 3] })) });
  const total = R.decks * 54; if (R.players === 6) six++;
  if (G.seats.length !== R.players || G.seats.some((p) => p.hand.length !== R.handSize && p !== G.seats[G.turn])) throw new Error('game ' + g + ': wrong deal');
  let steps = 0;
  while (G.phase !== 'over') {
    if (++steps > 4000) throw new Error('game ' + g + ' did not finish');
    const seat = G.turn;
    let r = E.apply(G, seat, E.botNextAction(G, seat));
    if (!r.ok) r = E.apply(G, seat, { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[seat].hand[0] && G.seats[seat].hand[0].id });
    if (!r.ok) throw new Error('game ' + g + ' stuck: ' + r.error);
    const n = E.countCards(G);
    if (n !== total) throw new Error('game ' + g + ': card count ' + n + ' (expected ' + total + ')');
    for (const t of G.teams) for (const m of t.melds) if (m.need !== R.completeAt) throw new Error('game ' + g + ': meld needs ' + m.need);
  }
  const res = G.result;
  if (res.reason === 'out') { outs++; const t = G.teams[E.teamOf(res.outSeat)], ci = E.completedInfo(t);
    if (ci.count < R.outMelds || ci.pure < R.outPure) throw new Error('game ' + g + ': went out without ' + R.outMelds + ' melds / ' + R.outPure + ' pure'); }
  else stacks++;
  if (!R.deckToCentre && G.teams.some((t) => t.penalties.some((p) => /centre ran out/.test(p.reason)))) throw new Error('game ' + g + ': a deck went to the centre');
  if (res.winner === null) draws++;
}
console.log(GAMES + ' games OK (' + six + ' with 6 players) · went out: ' + outs + ' · stack ran out: ' + stacks + ' · draws: ' + draws);
