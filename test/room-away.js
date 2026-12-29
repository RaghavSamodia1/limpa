// A friend taps Join while the host's phone is away (sharing the code pauses the game and drops it off the room
// server, or leaves it there but too paused to answer). The guest should keep trying, with a clock, and get in when the
// host is back, also after more than the old half minute. A wrong code still ends in "No room found", and a friend who
// gives up is counted. Real PeerJS broker, like test/online-rooms.js: needs internet.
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

  // ---- the host steps away just as the guest joins, and is back 40 s later (joins gave up after 30 s before 29 Dec 2026)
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
  setTimeout(() => { H.c.setOffline(false); }, 40000);
  let sawClock = false;
  for (let i = 0; i < 240; i++) {
    const s = await state(G.p);
    if (s.stage === 'waiting' && /Looking for the room/.test(s.text)) sawWaiting = true;
    if (/Still trying \d:\d\d/.test(s.text)) sawClock = true;
    if (s.screen !== 'room') { leftEarly = true; console.log('  guest left the room screen:', s.screen, s.toast || s.text.slice(0, 120)); break; }
    if (s.status === 'connected') break;
    await sleep(250);
  }
  ok(sawWaiting, 'guest: sees "Looking for the room… ask them to come back" while the host is away');
  ok(sawClock, 'guest: sees how long it has been trying ("Still trying 0:12")');
  ok(!leftEarly, 'guest: is not sent back with "No room found" while the host is away');
  const joined = await G.p.waitForFunction(() => window.__limpa.UI.net && window.__limpa.UI.net.status === 'connected' && window.__limpa.UI.lobby, null, { timeout: 30000 }).then(() => true).catch(() => false);
  ok(joined, `guest: gets in once the host is back (${((Date.now() - t0) / 1000).toFixed(1)} s after tapping Join)`);
  ok(await H.p.waitForFunction(() => window.__limpa.UI.lobby.seats.some((s) => s.joined && s.name === 'Guesty'), null, { timeout: 15000 }).then(() => true).catch(() => false), 'host: sees the guest in the room');
  await H.c.close(); await G.c.close();

  // ---- the host's phone stays on the room server but is paused (Android keeps the link while the browser is in
  // WhatsApp, and answers nothing): the guest says it found the room and is waiting for an answer, and gets in after
  {
    const H2 = await mk(), G2 = await mk();
    await H2.p.goto(URL); await H2.p.evaluate(() => localStorage.setItem('limpa.name', 'Hosty')); await H2.p.reload();
    await H2.p.click('[data-act=createRoom]');
    await H2.p.waitForFunction(() => window.__limpa.UI.net && window.__limpa.UI.net.status === 'ready', null, { timeout: 30000 });
    const code2 = await H2.p.evaluate(() => window.__limpa.UI.net.code);
    const dbg = await H2.c.newCDPSession(H2.p); await dbg.send('Debugger.enable'); await dbg.send('Debugger.pause');
    const t2 = Date.now(); await join(G2, code2);
    let sawAnswer = false, left = false;
    for (let i = 0; i < 120; i++) {
      const s = await state(G2.p);
      if (s.stage === 'answer' && /Waiting for the host's phone to answer/.test(s.text)) sawAnswer = true;
      if (s.screen !== 'room') { left = true; console.log('  guest left:', s.toast || s.text.slice(0, 120)); break; }
      if (Date.now() - t2 > 25000) break;
      await sleep(250);
    }
    await dbg.send('Debugger.resume');
    ok(sawAnswer && !left, "paused host: the guest says it found the room and waits for the host's phone to answer");
    const in2 = await G2.p.waitForFunction(() => window.__limpa.UI.net && window.__limpa.UI.net.status === 'connected' && window.__limpa.UI.lobby, null, { timeout: 30000 }).then(() => true).catch(() => false);
    ok(in2, `paused host: the guest gets in once the host's phone runs again (${((Date.now() - t2) / 1000).toFixed(1)} s after tapping Join)`);
    await H2.c.close(); await G2.c.close();
  }

  // ---- a friend who gives up is counted, with what the screen said and for how long
  {
    const C = await mk(); await join(C, '000019'); await sleep(1500);
    await C.p.evaluate(() => { window.__counts = []; window.Metrics = { count: (n, k) => window.__counts.push(n + '|' + k), flush() {} }; });
    await C.p.click('[data-act=leaveRoom]');
    const counts = await C.p.evaluate(() => window.__counts.filter((x) => /^room_join/.test(x)));
    ok(counts.length === 1 && /^room_join\|gaveup\.\w+\.0-10s$/.test(counts[0]), 'cancel: counted as a join given up (' + counts.join(', ') + ')');
    await C.c.close();
  }

  // ---- a wrong code still ends in "No room found" (the 3-minute wait shortened to 4 s)
  const W = await mk(() => { window.__limpaRoomWait = 4000; });
  const t1 = Date.now(); await join(W, '000017');
  let msg = '';
  for (let i = 0; i < 60 && !msg; i++) { const s = await state(W.p); if (s.screen !== 'room') msg = s.toast || s.text; else await sleep(250); }
  ok(/No room found with that code/.test(msg), `wrong code: "No room found" after the wait (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL ROOM-AWAY CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
