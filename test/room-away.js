// A friend taps Join while the host's phone is away for a moment (sharing the code pauses the game and drops it off
// the room server). The guest should wait and get in when the host is back, not be told "No room found".
// A wrong code should still end in "No room found". Real PeerJS broker, like test/online-rooms.js: needs internet.
// Run with: node test/room-away.js
const { chromium } = require('playwright');
const path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// keep every PeerJS peer the page makes, so the test can close the host's room-server link as a suspended phone does
const HOOK = () => { let P; Object.defineProperty(window, 'Peer', { configurable: true, get() { return P; },
  set(v) { P = class extends v { constructor(...a) { super(...a); (window.__peers = window.__peers || []).push(this); } }; } }); };

(async () => {
  const b = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const mk = async (init) => { const c = await b.newContext({ viewport: { width: 390, height: 844 } }); await c.addInitScript(HOOK); if (init) await c.addInitScript(init);
    const p = await c.newPage(); p.on('pageerror', (e) => console.log('  [pageerror]', e.message)); return { c, p }; };
  const state = (p) => p.evaluate(() => { const U = window.__limpa.UI; return { screen: U.screen, status: U.net && U.net.status, stage: U.net && U.net.stage,
    text: (document.querySelector('.screen') || document.body).innerText, toast: (U.toasts || []).map((t) => t.text).join(' ') }; });
  const join = async (G, code) => {
    await G.p.goto(URL + '#room=' + code); await G.p.evaluate(() => localStorage.setItem('limpa.name', 'Guesty'));
    await G.p.evaluate(() => { document.getElementById('nameIn').value = 'Guesty'; });
    await G.p.click('[data-act=doJoin]');
    await G.p.waitForFunction(() => window.__limpa.UI.screen === 'room', null, { timeout: 15000 }).catch(() => {});   // past the Join screen
  };

  // ---- the host steps away just as the guest joins, and is back 8 s later
  const H = await mk(), G = await mk();
  await H.p.goto(URL); await H.p.evaluate(() => localStorage.setItem('limpa.name', 'Hosty')); await H.p.reload();
  await H.p.click('[data-act=createRoom]');
  await H.p.waitForFunction(() => window.__limpa.UI.net && window.__limpa.UI.net.status === 'ready', null, { timeout: 30000 });
  const code = await H.p.evaluate(() => window.__limpa.UI.net.code);
  await H.c.setOffline(true);
  const cut = await H.p.evaluate(() => (window.__peers || []).filter((x) => !x.destroyed).map((x) => { try { x.socket && x.socket._socket && x.socket._socket.close(); } catch (e) {} return 1; }).length);
  ok(cut === 1, 'host: its room-server link is closed (the phone is away)');
  await sleep(3000);
  const t0 = Date.now(); await join(G, code);
  let sawWaiting = false, leftEarly = false;
  setTimeout(() => { H.c.setOffline(false); }, 8000);
  for (let i = 0; i < 100; i++) {
    const s = await state(G.p);
    if (s.stage === 'waiting' && /Looking for the room/.test(s.text)) sawWaiting = true;
    if (s.screen !== 'room') { leftEarly = true; console.log('  guest left the room screen:', s.screen, s.toast || s.text.slice(0, 120)); break; }
    if (s.status === 'connected') break;
    await sleep(250);
  }
  ok(sawWaiting, 'guest: sees "Looking for the room… ask them to come back" while the host is away');
  ok(!leftEarly, 'guest: is not sent back with "No room found" while the host is away');
  const joined = await G.p.waitForFunction(() => window.__limpa.UI.net && window.__limpa.UI.net.status === 'connected' && window.__limpa.UI.lobby, null, { timeout: 30000 }).then(() => true).catch(() => false);
  ok(joined, `guest: gets in once the host is back (${((Date.now() - t0) / 1000).toFixed(1)} s after tapping Join)`);
  ok(await H.p.waitForFunction(() => window.__limpa.UI.lobby.seats.some((s) => s.joined && s.name === 'Guesty'), null, { timeout: 15000 }).then(() => true).catch(() => false), 'host: sees the guest in the room');
  await H.c.close(); await G.c.close();

  // ---- a wrong code still ends in "No room found" (the half-minute wait shortened to 4 s)
  const W = await mk(() => { window.__limpaRoomWait = 4000; });
  const t1 = Date.now(); await join(W, '000017');
  let msg = '';
  for (let i = 0; i < 60 && !msg; i++) { const s = await state(W.p); if (s.screen !== 'room') msg = s.toast || s.text; else await sleep(250); }
  ok(/No room found with that code/.test(msg), `wrong code: "No room found" after the wait (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL ROOM-AWAY CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
