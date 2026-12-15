// The table for screen-reader and keyboard players (Open Items 7). Plays the first turns of a game against the computer:
//   - the accessibility tree names cards in words, each meld in a sentence, the players with their card counts
//   - the hidden announcer reads whose turn it is and each move (yours with the card you drew)
//   - a hand card can be reached with Tab and picked with Space, and keeps the keyboard focus through the redraw
// Run: node test/a11y-table.js
const { chromium } = require('playwright');
const path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
(async () => {
  const b = await chromium.launch();
  const pg = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await pg.evaluate(() => { localStorage.setItem('limpa.name', 'Asha'); localStorage.setItem('limpa.level', 'easy'); });
  await pg.reload(); await pg.waitForTimeout(600);
  // log everything the announcer says
  await pg.evaluate(() => { window.__said = []; new MutationObserver(() => { const el = document.getElementById('srsay'); if (el && el.textContent) window.__said.push(el.textContent); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  await pg.click('[data-act=new]');
  await pg.waitForTimeout(300);
  await pg.click('[data-act=play]');
  // wait for our first turn
  const until = async (fn, ms = 60000) => { try { await pg.waitForFunction(fn, null, { timeout: ms }); return true; } catch (e) { return false; } };
  ok(await until(() => { const G = window.__limpa.UI.G; return G && G.turn === window.__limpa.UI.viewer && G.phase === 'draw' && !window.__limpa.UI.dealing && !window.__limpa.UI.spinning; }), 'our turn comes');   // when we start, the who-starts spinner is still turning after the deal
  await pg.waitForTimeout(400);
  const said0 = await pg.evaluate(() => window.__said.join(' | '));
  ok(/Your turn: draw a card or take the pile\./.test(said0), 'announcer: says when it is your turn (' + said0.slice(-80) + ')');
  // the tree
  const tree = await pg.locator('#app').ariaSnapshot();
  ok(/group "Your hand, 13 cards"/.test(tree), 'tree: the hand is a group with its card count');
  ok(/button "(Ace|King|Queen|Jack|\d+) of (Spades|Hearts|Diamonds|Clubs)|button "Joker/.test(tree) && !/[♠♥♦♣]"/.test(tree), 'tree: hand cards are named in words, no suit symbols');
  ok(/img "[^"]+, (your partner|other team), \d+ cards?/.test(tree), 'tree: players with their team and card count');
  ok(/button "Draw from centre, \d+ cards left"/.test(tree), 'tree: the centre stack says how many cards are left');
  ok(!/text: L L/.test(tree), 'tree: card backs are silent');
  // draw with the keyboard: the Draw card button
  await pg.focus('[data-act=draw].btn'); await pg.keyboard.press('Enter');
  ok(await until(() => window.__limpa.UI.G.phase === 'play', 5000), 'keyboard: Enter on Draw card draws');
  await pg.waitForTimeout(400);
  const said1 = await pg.evaluate(() => window.__said.join(' | '));
  ok(/You drew the (Ace|King|Queen|Jack|\d+) of (Spades|Hearts|Diamonds|Clubs)\.|You drew the Joker\./.test(said1), 'announcer: tells you which card you drew');
  // pick a card with the keyboard
  const first = await pg.$eval('#hand .hc', (e) => e.dataset.id);
  await pg.focus(`#hand .hc[data-id="${first}"]`); await pg.keyboard.press(' ');
  await pg.waitForTimeout(200);
  ok(await pg.evaluate((id) => window.__limpa.UI.sel.has(id), first), 'keyboard: Space picks a hand card');
  ok(await pg.evaluate((id) => document.activeElement && document.activeElement.dataset.id === id && document.activeElement.getAttribute('aria-pressed') === 'true', first), 'keyboard: the picked card keeps the focus and reads as pressed');
  // throw it and listen for the next player's turn
  await pg.keyboard.press(' ');                     // unpick, then throw the card the game allows
  await pg.evaluate(() => { const L = window.__limpa, G = L.UI.G, c = G.seats[L.UI.viewer].hand[0]; L.UI.sel = new Set([c.id]); L.render(); });
  await pg.click('#throwBtn');
  ok(await until(() => window.__said.some((t) => /'s turn\./.test(t)), 8000), "announcer: says whose turn it is next");
  ok(await until(() => window.__said.some((t) => /(drew from the centre|picked up the discard pile|discarded (Ace|King|Queen|Jack|\d+) of|discarded Joker)/.test(t)), 30000), "announcer: reads the computers' moves, cards in words");
  const all = await pg.evaluate(() => window.__said.join(' | '));
  ok(!/[♠♥♦♣]/.test(all), 'announcer: never reads a suit symbol');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
