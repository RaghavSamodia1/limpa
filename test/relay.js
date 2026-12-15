// Relay logins for online rooms (js/net.js, supabase/functions/turn). Needs internet (the PeerJS broker) and Playwright.
//   1. The relay service answers with Cloudflare-shaped logins: both phones get them, and with direct connections
//      blocked (relay only) a guest still joins through a local TURN server, and the app reports "through the relay".
//   2. The relay service is down (503): rooms open and join directly, with STUN only.
//   3. The relay service hangs: the room still opens, within the 3 s cap.
//   4. The Join screen warms up: PeerJS and a place on the room server are ready before Join is tapped.
// The TURN server is node-turn: pass its folder as TURN_MODULE, or `npm i node-turn` somewhere Node can find it.
// Without it, part 1 checks the logins arrive but skips the relay-only join. Run: node test/relay.js
const { chromium } = require('playwright');
const path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const skip = (m) => console.log('SKIP ' + m);
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const RELAY = 'https://fwwbrbnlgivhpcsminkk.supabase.co/functions/v1/turn';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let Turn = null;
try { Turn = require(process.env.TURN_MODULE || 'node-turn'); } catch (e) {}

// Record every Peer the app makes, and optionally force relay-only connections (as on a network that blocks direct ones).
const spy = (relayOnly) => {
  window.__cfgs = [];
  let real;
  Object.defineProperty(window, 'Peer', { configurable: true, get: () => real, set: (P) => {
    real = function (id, opts) {
      const o = typeof id === 'object' ? id : opts;
      if (o && o.config) { window.__cfgs.push(JSON.parse(JSON.stringify(o.config))); if (relayOnly) o.config.iceTransportPolicy = 'relay'; }
      return new P(id, opts);
    };
    real.prototype = P.prototype;
  } });
};

(async () => {
  const b = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const phone = async (name, relay, relayOnly) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const pg = await ctx.newPage(); pg.errs = [];
    pg.on('pageerror', (e) => { pg.errs.push(e.message); console.log('  [' + name + ' pageerror]', e.message); });
    await pg.addInitScript(spy, !!relayOnly);
    await pg.route(RELAY, relay);
    await pg.goto(URL); await pg.evaluate((n) => localStorage.setItem('limpa.name', n), name); await pg.reload();
    return { ctx, pg };
  };
  const until = async (p, fn, arg, ms = 30000) => { try { await p.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; } };
  const openRoom = async (pg) => { const t = Date.now(); await pg.click('[data-act=createRoom]'); const up = await until(pg, () => window.__limpa.UI.net && window.__limpa.UI.net.status === 'ready'); return { up, ms: Date.now() - t, code: await pg.evaluate(() => window.__limpa.UI.net && window.__limpa.UI.net.code) }; };
  const joinBy = async (pg, code) => {
    await pg.click('[data-act=join]'); await pg.fill('#gidIn', code);
    await pg.click('[data-act=doJoin]');
    return until(pg, () => window.__limpa.UI.net && window.__limpa.UI.net.status === 'connected' && window.__limpa.UI.lobby);
  };
  const turnUrls = (cfgs) => cfgs.flatMap((c) => c.iceServers || []).filter((s) => [].concat(s.urls).some((u) => /^turns?:/.test(u)));

  // ---- 1. relay logins arrive and work
  let server = null;
  if (Turn) {
    server = new Turn({ authMech: 'long-term', credentials: { cfuser: 'cfpass' }, listeningIps: ['127.0.0.1'], relayIps: ['127.0.0.1'], listeningPort: 3478, debugLevel: 'OFF' });
    server.start();
  }
  let asked = 0;
  const good = (route) => { asked++; route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
    body: JSON.stringify({ iceServers: [{ urls: ['stun:127.0.0.1:3478'] }, { urls: ['turn:127.0.0.1:3478?transport=udp', 'turn:127.0.0.1:3478?transport=tcp'], username: 'cfuser', credential: 'cfpass' }], ttl: 21600 }) }); };
  {
    const H = await phone('Hosty', good, !!Turn), G = await phone('Guesty', good, !!Turn);
    const r = await openRoom(H.pg);
    ok(r.up, 'relay: the room opens (' + r.ms + ' ms)');
    const hc = await H.pg.evaluate(() => window.__cfgs);
    ok(turnUrls(hc).length === 1 && turnUrls(hc)[0].username === 'cfuser' && hc[0].iceServers[0].urls.some((u) => /stun\.cloudflare/.test(u)), "relay: the host's phone gets our STUN plus the relay login");
    if (Turn) {
      const joined = await joinBy(G.pg, r.code);
      ok(joined, 'relay: with direct connections blocked, the guest still joins through the relay');
      ok(await until(G.pg, () => window.__limpa.UI.net.via === 'relay', null, 5000), 'relay: the guest knows it went through the relay');
      await G.pg.click('[data-act=leaveRoom]').catch(() => {});
      await G.pg.evaluate(() => { window.__limpa.UI.screen = 'settings'; window.__limpa.render(); });
      ok(/Last online join: \d+\.\d s, through the relay/.test(await G.pg.textContent('#app')), 'relay: Settings shows how the last join went');
    } else skip('relay-only join (no node-turn: set TURN_MODULE)');
    ok(asked <= 2, 'relay: each phone asked the relay service once (' + asked + ')');
    ok(!H.pg.errs.length && !G.pg.errs.length, 'relay: no page errors');
    await H.ctx.close(); await G.ctx.close();
  }
  if (server) server.stop();

  // ---- 2. relay service down: direct as before
  {
    const down = (route) => route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '{"error":"Relay not set up"}' });
    const H = await phone('Hosty', down), G = await phone('Guesty', down);
    const r = await openRoom(H.pg);
    ok(r.up, 'no relay: the room opens (' + r.ms + ' ms)');
    ok(await joinBy(G.pg, r.code), 'no relay: the guest joins directly');
    ok(await until(G.pg, () => window.__limpa.UI.net.via === 'direct', null, 5000), 'no relay: the guest knows it is direct');
    const cf = (await H.pg.evaluate(() => window.__cfgs)).concat(await G.pg.evaluate(() => window.__cfgs));
    ok(cf.length >= 2 && turnUrls(cf).length === 0, 'no relay: phones use STUN only');
    await H.ctx.close(); await G.ctx.close();
  }

  // ---- 3. relay service hangs: the room does not wait for it
  {
    const hang = () => {};                       // never answers
    const H = await phone('Hosty', hang);
    const r = await openRoom(H.pg);
    ok(r.up && r.ms < 12000, 'slow relay: the room still opens (' + r.ms + ' ms)');
    const t = await H.pg.evaluate(() => window.__cfgs.length);
    ok(t >= 1 && turnUrls(await H.pg.evaluate(() => window.__cfgs)).length === 0, 'slow relay: the host went ahead without it');
    await H.ctx.close();
  }

  // ---- 4. warm-up on the Join screen
  {
    const down = (route) => route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    const H = await phone('Hosty', down), G = await phone('Guesty', down);
    const r = await openRoom(H.pg);
    await G.pg.click('[data-act=join]');
    ok(await until(G.pg, () => typeof window.Peer === 'function' && window.__cfgs.length === 1, null, 10000), 'warm-up: opening Join loads the online code and gets a place on the room server');
    await sleep(1500);
    await G.pg.fill('#gidIn', r.code);
    const t = Date.now(); await G.pg.click('[data-act=doJoin]');
    const joined = await until(G.pg, () => window.__limpa.UI.net && window.__limpa.UI.net.status === 'connected' && window.__limpa.UI.lobby);
    ok(joined, 'warm-up: the guest joins (' + (Date.now() - t) + ' ms from the tap)');
    ok((await G.pg.evaluate(() => window.__cfgs.length)) === 1, 'warm-up: the join used the warmed-up place (no second Peer)');
    await H.ctx.close(); await G.ctx.close();
  }

  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);                     // node-turn keeps its sockets open after stop()
})().catch((e) => { console.error(e); process.exit(1); });
