// Table rules and 6 players (Raghav, 21 Dec 2026), on a phone-sized page: the rules card and sheet on New game, the
// limits on each rule, ranked only for the classic 2 v 2, the rules kept for the next game, a 3 v 3 game on this phone
// (deal, seats, meld size, saved and resumed), How to play naming the game's rules, and an online room of six where the
// guest gets the host's rules. The online part needs the PeerJS broker (internet); without it, it is skipped.
// Run with: node test/house-rules.js
const { chromium } = require('playwright');
const path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const mk = async () => { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const pg = await ctx.newPage(); pg.errs = [];
    pg.on('pageerror', (e) => pg.errs.push(e.message)); return { ctx, pg }; };
  const { ctx, pg } = await mk();
  const L = (fn, arg) => pg.evaluate(fn, arg);
  const rules = () => L(() => __limpa.UI.lobby.rules);
  await pg.goto(URL + '?demo'); await sleep(800);

  // ---- New game: the classic rules, said in one line
  await pg.click('[data-act=new]'); await sleep(200);
  ok(/Classic · 2 v 2/.test(await pg.textContent('.rulecard')) && /Melds of 7 · Out: 1 pure \+ 1 more/.test(await pg.textContent('.rulecard')), 'New game: the rules card reads "Classic · 2 v 2, melds of 7, out: 1 pure + 1 more"');
  ok(await pg.locator('.ntable.n4 .nseat').count() === 4, 'New game: four seats');

  // ---- the sheet: 6 players
  await pg.click('[data-act=house]'); await sleep(350);
  ok(await pg.locator('.modal.house').count() === 1, 'the rules sheet opens');
  await pg.click('[data-act=hPlayers][data-n="6"]'); await sleep(100);
  let R = await rules();
  ok(R.players === 6 && R.decks === 3 && R.completeAt === 9 && R.handSize === 15 && R.extraDeckSize === 13 && R.outMelds === 3 && R.outPure === 1, '6 players: 3 decks, 15 cards each, extra decks of 13, melds of 9, out with 3 melds (1 pure)');
  ok(await L(() => __limpa.UI.lobby.seats.length) === 6 && await pg.locator('.ntable.n6 .nseat').count() === 6, 'New game: six seats round the table');
  ok(await L(() => __limpa.UI.lobby.seats.slice(1).every((s) => s.bot && s.name && s.avatar)), 'the new seats go to named computer players');
  // ---- limits
  for (let i = 0; i < 8; i++) await pg.click('[data-act=hStep][data-k=completeAt][data-d="1"]', { force: true }).catch(() => {});
  ok((await rules()).completeAt === 10 && await pg.locator('[data-act=hStep][data-k=completeAt][data-d="1"]').isDisabled(), 'meld size stops at 10');
  for (let i = 0; i < 8; i++) await pg.click('[data-act=hStep][data-k=completeAt][data-d="-1"]', { force: true }).catch(() => {});
  ok((await rules()).completeAt === 5, 'meld size stops at 5');
  await pg.click('[data-act=hStep][data-k=outPure][data-d="1"]');
  R = await rules(); ok(R.outPure === 2 && R.outMelds === 4, 'one more pure meld: 2 pure + 2 more = 4');
  ok(await pg.locator('[data-act=hStep][data-k=outMore][data-d="1"]').isDisabled() && await pg.locator('[data-act=hStep][data-k=outPure][data-d="1"]').isDisabled(), 'at 4 melds, neither can go up');
  ok(await pg.locator('.hs-tiles i.p').count() === 2 && await pg.locator('.hs-tiles i:not(.p)').count() === 2, 'the tiles show 2 pure and 2 more');
  for (let i = 0; i < 3; i++) await pg.click('[data-act=hStep][data-k=outMore][data-d="-1"]', { force: true }).catch(() => {});
  for (let i = 0; i < 3; i++) await pg.click('[data-act=hStep][data-k=outPure][data-d="-1"]', { force: true }).catch(() => {});
  R = await rules(); ok(R.outMelds === 1 && R.outPure === 1 && await pg.locator('[data-act=hStep][data-k=outPure][data-d="-1"]').isDisabled(), 'going out needs at least 1 meld: the last one cannot go');
  await pg.click('[data-act=hStep][data-k=outMore][data-d="1"]'); await pg.click('[data-act=hStep][data-k=outPure][data-d="-1"]');
  R = await rules(); ok(R.outMelds === 1 && R.outPure === 0 && /Out: 1 meld/.test(await L(() => document.querySelector('.rulecard').textContent)), 'it can be 1 meld of any kind ("Out: 1 meld")');
  await pg.click('[data-act=hDecks]');
  ok((await rules()).deckToCentre === false && await pg.locator('.modal.house [data-act=hDecks][aria-pressed=false]').count() === 1, 'the extra-deck switch turns off');
  ok(await pg.locator('[data-act=hReset]').count() === 1, '"Back to classic" shows once the rules differ');
  await pg.click('[data-act=hReset]'); await sleep(50);
  R = await rules(); ok(R.players === 6 && R.completeAt === 9 && R.outMelds === 3 && R.outPure === 1 && R.deckToCentre === true, 'Back to classic: the classic 3 v 3 rules');
  // ---- ranked: classic 2 v 2 only
  await pg.click('[data-act=close]'); await sleep(300);
  ok(/6 players: practice only/.test(await pg.textContent('.screen')) && await pg.locator('[data-act=ranked][data-v=on]').isDisabled(), '6 players: Ranked is off, with the reason');
  await pg.click('[data-act=house]'); await sleep(300);
  await pg.click('[data-act=hPlayers][data-n="4"]'); await pg.click('[data-act=hStep][data-k=completeAt][data-d="1"]');
  await pg.click('[data-act=close]'); await sleep(300);
  ok(/House rules · 2 v 2/.test(await pg.textContent('.rulecard')) && /House rules: practice only/.test(await pg.textContent('.screen')), 'house rules at 4 players: practice only, and the card says House rules');
  ok(await L(() => __limpa.UI.lobby.seats.length) === 4, 'back to 4 players: four seats');

  // ---- kept for the next game
  await pg.click('[data-act=house]'); await sleep(300); await pg.click('[data-act=hPlayers][data-n="6"]'); await pg.click('[data-act=close]'); await sleep(300);
  await pg.reload(); await sleep(800); await pg.click('[data-act=new]'); await sleep(200);
  ok(/Classic · 3 v 3/.test(await pg.textContent('.rulecard')) && await L(() => __limpa.UI.lobby.seats.length) === 6, 'the rules are kept: a new New game opens with 6 players');

  // ---- a 3 v 3 game on this phone
  await pg.click('[data-act=play]'); await sleep(4000);
  const g = await L(() => { const G = __limpa.UI.G; return { n: G.seats.length, rules: G.rules, hands: G.seats.map((s) => s.hand.length), cards: __limpa.E.countCards(G), chips: document.querySelectorAll('.seats.n6 .seat').length }; });
  ok(g.n === 6 && g.cards === 162 && g.chips === 5, '3 v 3 game: six players, 162 cards, five other players across the top');
  ok(g.hands.filter((n) => n === 15).length >= 5, 'everyone holds 15 cards (' + g.hands.join(' ') + ')');
  // play the computers on until a meld is down, then check it counts to 9
  await L(() => { const L = __limpa, G = L.UI.G, E = L.E; L.UI.G.seats.forEach((s) => { s.bot = true; });
    for (let i = 0; i < 400 && G.phase !== 'over' && !G.teams.some((t) => t.melds.some((m) => E.meldCards(m).length < 9)); i++) { const a = E.botNextAction(G, G.turn, true); if (!E.apply(G, G.turn, a).ok) E.apply(G, G.turn, { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[G.turn].hand[0].id }); }
    G.seats[0].bot = false; L.UI.viewer = 0; L.UI.modal = null; L.UI.spinning = false; L.render(); });
  const say = await L(() => [...document.querySelectorAll('.meld')].map((m) => m.getAttribute('aria-label')).join(' | '));
  ok(/Completes at 9 cards/.test(say), 'an unfinished meld says it completes at 9 cards');
  ok(await L(() => __limpa.UI.G.teams.every((t) => t.melds.every((m) => m.need === 9))), 'every meld on the table needs 9');
  // How to play names this game's rules
  await L(() => { __limpa.UI.modal = { type: 'rules', page: 6 }; __limpa.render(); }); await sleep(300);
  ok(/This game: Classic · 3 v 3/.test(await pg.textContent('.ht-all')), 'How to play: Every rule starts with this game\'s rules');
  await L(() => { __limpa.UI.modal = null; __limpa.render(); });
  // saved and resumed
  await L(() => { const G = __limpa.UI.G; if (G.phase !== 'over') { G.seats.forEach((s, i) => { s.bot = i > 0; }); } });
  const before = await L(() => __limpa.UI.G.turnNo);
  await L(() => { const s = window.localStorage; const k = 'limpa.local'; const G = __limpa.UI.G; s.setItem(k, JSON.stringify({ G, lobby: __limpa.UI.lobby, viewer: 0, at: Date.now() })); });
  await pg.reload(); await sleep(900);
  if (await pg.locator('[data-act=resumeLocal]').count()) { await pg.click('[data-act=resumeLocal]'); await sleep(500); }   // (it opens by itself when fresh)
  ok(await L(() => __limpa.UI.screen) === 'game', 'a saved 3 v 3 game opens again after a reload');
  ok(await L(() => __limpa.UI.G.seats.length === 6 && __limpa.UI.G.rules.completeAt === 9) && await L(() => __limpa.UI.G.turnNo) >= before, 'it resumes with six players and its rules');
  ok(pg.errs.length === 0, 'no page errors (' + pg.errs.join('; ') + ')');
  await ctx.close();

  // ---- card points (Raghav, 21 Dec 2026): the classic points plus every card; cards left in a hand go to the other team
  {
    const { ctx, pg } = await mk(); const L = (fn, arg) => pg.evaluate(fn, arg);
    await pg.goto(URL + '?demo'); await sleep(800);
    await pg.click('[data-act=new]'); await sleep(300); await pg.click('[data-act=house]'); await sleep(300);
    ok(await pg.locator('.hs-vals').count() === 0 && /Every card scores too/.test(await pg.textContent('.modal.house')), 'card points start off, with a one-line note');
    await pg.click('[data-act=hCards]'); await sleep(150);
    const vals = await pg.locator('.hs-vals span').allTextContents();
    ok(await L(() => __limpa.UI.lobby.rules.cardPoints) === true && vals.join(' ') === 'A1½ 22 3 3–7½ 8–K1', 'the switch turns card points on and shows the five values (' + vals.join(' ') + ')');
    await pg.click('[data-act=close]'); await sleep(300);
    ok(/Card points · 2 v 2/.test(await pg.textContent('.rulecard')) && /Card points: practice only/.test(await pg.textContent('.screen')) && await pg.locator('[data-act=ranked][data-v=on]').isDisabled(), 'the rules card says Card points · 2 v 2; practice only');
    await pg.click('[data-act=play]'); await sleep(4000);
    ok(await L(() => __limpa.UI.G.rules.cardPoints === true && __limpa.UI.G.teams.every((t) => t.cardPts)), 'the game carries card points');
    const r = await L(() => { const L = __limpa, G = L.UI.G, E = L.E; G.seats.forEach((s) => { s.bot = true; });
      for (let i = 0; i < 3000 && G.phase !== 'over'; i++) { const a = E.botNextAction(G, G.turn, true); if (!E.apply(G, G.turn, a).ok) E.apply(G, G.turn, { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[G.turn].hand[0].id }); }
      G.seats[0].bot = false; L.UI.viewer = 0; L.UI.spinning = false; L.UI.modal = { type: 'results', seen: true }; L.render();
      const melded = G.teams.map((t) => t.melds.reduce((a, m) => a + E.cardsValue(E.meldCards(m)), 0)), hand = [0, 1].map((i) => G.seats.reduce((a, s) => a + (s.team === i ? E.cardsValue(s.hand) : 0), 0));
      const classic = G.teams.map((t) => t.melds.reduce((a, m) => a + (m.points || 0), 0) + t.bonus + t.penalties.reduce((a, p) => a + p.pts, 0));
      return { over: G.phase === 'over', scores: G.result.scores, want: [0, 1].map((i) => classic[i] + melded[i] + hand[1 - i]),
        rows: [...document.querySelectorAll('table.res tr')].map((tr) => tr.textContent.trim()), tot: [...document.querySelectorAll('table.res tr.tot td[data-n]')].map((td) => td.textContent) };
    });
    ok(r.over && r.scores[0] === r.want[0] && r.scores[1] === r.want[1], 'each total is classic + its melded cards + the rivals\' hands (' + r.scores.join(' / ') + ')');
    const half = (n) => { const a = Math.abs(n), w = Math.floor(a); return (n < 0 ? '-' : '') + (a - w ? (w || '') + '½' : w); };
    ok(r.rows.some((t) => /^Cards melded/.test(t)) && r.tot.join(' ') === r.scores.map(half).join(' '), 'results: a Cards melded row, and totals in halves (' + r.tot.join(' / ') + ')');
    await L(() => { __limpa.UI.modal = { type: 'rules', page: 6 }; __limpa.render(); }); await sleep(300);
    ok(/This game: Card points · 2 v 2/.test(await pg.textContent('.ht-all')) && /Joker 3/.test(await pg.textContent('.ht-all')), 'How to play explains this game\'s card points');
    ok(pg.errs.length === 0, 'card points: no page errors (' + pg.errs.join('; ') + ')');
    await ctx.close();
  }

  // ---- online: a room of six; the guest gets the host's rules and a 15-card hand
  const H = await mk(), G2 = await mk(); const host = H.pg, guest = G2.pg;
  const until = async (p, fn, arg, ms = 30000) => { try { await p.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; } };
  await host.goto(URL); await host.evaluate(() => { localStorage.setItem('limpa.name', 'Hosty'); localStorage.removeItem('limpa.rules'); });
  await host.reload(); await host.click('[data-act=createRoom]');
  if (!await until(host, () => window.__limpa.UI.net && window.__limpa.UI.net.status === 'ready', null, 20000)) {
    console.log('SKIP online room of six: the room server could not be reached');
  } else {
    await host.click('[data-act=house]'); await sleep(300); await host.click('[data-act=hPlayers][data-n="6"]'); await host.click('[data-act=close]'); await sleep(300);
    ok(await host.locator('.ntable.n6 .nseat').count() === 6, 'host: the room has six seats');
    const code = await host.evaluate(() => window.__limpa.UI.net.code);
    await guest.goto(URL + '#room=' + code); await guest.evaluate(() => { document.getElementById('nameIn').value = 'Guesty'; });
    await guest.click('[data-act=doJoin]');
    ok(await until(guest, () => window.__limpa.UI.lobby && window.__limpa.UI.lobby.seats.length === 6 && window.__limpa.UI.lobby.rules.players === 6), 'guest: sees a room of six with the host\'s rules');
    ok(/Classic · 3 v 3/.test(await guest.textContent('.rulecard')), 'guest: the rules card says Classic · 3 v 3');
    await guest.click('[data-act=house]'); await sleep(300);
    ok(await guest.locator('[data-act=hPlayers]:not([disabled])').count() === 0 && /Set by the host/.test(await guest.textContent('.modal.house')), 'guest: can read the rules, not change them');
    await guest.click('[data-act=close]');
    await host.click('[data-act=startRoom]');
    ok(await until(guest, () => window.__limpa.UI.screen === 'game' && window.__limpa.UI.G && window.__limpa.UI.G.seats.length === 6), 'guest: the 3 v 3 game starts');
    const gv = await guest.evaluate(() => { const U = window.__limpa.UI; return { me: U.G.seats[U.net.mySeat].hand.filter((c) => c.s !== '?').length, rules: U.G.rules }; });
    ok(gv.me >= 15 && gv.rules && gv.rules.completeAt === 9, 'guest: holds 15 cards, game rules arrive with the state');
    ok(host.errs.length === 0 && guest.errs.length === 0, 'online: no page errors');
  }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
})();
