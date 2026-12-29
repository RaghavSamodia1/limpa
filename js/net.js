/* Limpa Canasta: peer-to-peer rooms.
   The host's phone runs the game and every guest connects straight to it (WebRTC, via PeerJS). The free PeerJS
   broker is only used to introduce the two phones; no game data goes through a server of ours.
   This file is just the transport: connect, reconnect, send and receive JSON. The room rules live in js/app.js. */
(function () {
'use strict';

const PREFIX = 'limpa-bf-';
/* STUN finds a phone's public address. A TURN relay carries the game when two phones cannot reach each other
   directly (common on mobile networks that share one address between many phones). The relay logins are short-lived
   and come from our relay service (LIMPA_CONFIG.relayUrl, a Supabase function that asks Cloudflare for them; see
   supabase/functions/turn). Without it, rooms still work wherever the phones can connect directly.
   The free Open Relay we used to list here was shut down (its name now points at a dead address). */
const STUN = { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] };
const relay = { servers: [], fresh: 0, until: 0, asking: null };
function relayServers() {
  const url = (window.LIMPA_CONFIG || {}).relayUrl, now = Date.now();
  if (!url || typeof fetch !== 'function') return Promise.resolve([]);
  if (now < relay.fresh) return Promise.resolve(relay.servers);
  if (!relay.asking) relay.asking = new Promise((done) => {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    let over = false;
    const finish = (list, ttl) => {
      if (over) return; over = true; clearTimeout(stop); relay.asking = null;
      if (list) { relay.servers = list; relay.until = Date.now() + Math.max(600, ttl - 1800) * 1000; relay.fresh = Date.now() + Math.min(3600, ttl / 2) * 1000; }
      else relay.fresh = Date.now() + 60000;                 // failed: try again in a minute, keep any older logins meanwhile
      done(Date.now() < relay.until ? relay.servers : []);
    };
    const stop = setTimeout(() => { if (ctl) ctl.abort(); finish(null); }, 3000);   // never hold a room up for the relay
    fetch(url, { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const list = (Array.isArray(j) ? j : j && j.iceServers || []).filter((x) => x && x.urls && (x.username || ![].concat(x.urls).some((u) => /^turns?:/.test(u))));
        finish(list.length ? list : null, +(j && j.ttl) || 3600);
      }, () => finish(null));
  });
  return relay.asking;
}
const ICE = () => ({ iceServers: [STUN].concat(Date.now() < relay.until ? relay.servers : []) });
const idFor = (code) => PREFIX + String(code).toLowerCase().replace(/[^a-z0-9]/g, '');
const available = () => typeof window.Peer === 'function';
const newPeer = (id) => { if (Date.now() >= relay.fresh) relayServers(); return new window.Peer(id, { config: ICE(), debug: 0, pingInterval: 5000 }); };

/* Host: opens a room with a fixed id and accepts guests.
   handlers: onOpen(), onPeer(key), onMessage(key, msg), onGone(key), onError(kind, err), onLost() */
function host(code, h) {
  const conns = new Map();            // peer key -> data connection
  let peer = null, closed = false, retries = 0, mender = null;

  function start() {
    peer = newPeer(idFor(code));
    peer.on('open', () => { retries = 0; h.onOpen && h.onOpen(); });
    peer.on('connection', (c) => {
      c.on('open', () => {
        const old = conns.get(c.peer); conns.set(c.peer, c); h.onPeer && h.onPeer(c.peer);
        if (old && old !== c) { try { old.close(); } catch (e) {} }
      });
      c.on('data', (m) => { h.onMessage && h.onMessage(c.peer, m); });
      c.on('close', () => { if (conns.get(c.peer) === c) { conns.delete(c.peer); h.onGone && h.onGone(c.peer); } });
      c.on('error', () => {});
    });
    peer.on('disconnected', () => { if (!closed) setTimeout(() => { try { if (!closed && peer.disconnected) peer.reconnect(); } catch (e) {} }, 1500); });
    peer.on('error', (err) => {
      if (closed) return;
      if (err.type === 'unavailable-id' && retries < 12) {       // the broker still remembers an earlier session: try again shortly
        retries++; try { peer.destroy(); } catch (e) {} setTimeout(() => { if (!closed) start(); }, 2500); return;
      }
      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') { h.onError && h.onError('network', err); return; }
      h.onError && h.onError(err.type, err);
    });
    peer.on('close', () => { if (!closed) h.onLost && h.onLost(); });
  }
  start();
  // phones suspend pages that are in the background (for example while sharing the link): reconnect when we are back
  const onVis = () => { if (document.visibilityState === 'visible' && peer && peer.disconnected && !closed) { try { peer.reconnect(); } catch (e) {} } };
  document.addEventListener('visibilitychange', onVis);
  mender = setInterval(() => { if (peer && peer.disconnected && !closed && !peer.destroyed) { try { peer.reconnect(); } catch (e) {} } }, 6000);

  return {
    send(key, msg) { const c = conns.get(key); if (c && c.open) { try { c.send(msg); return true; } catch (e) {} } return false; },
    drop(key) { const c = conns.get(key); if (c) { conns.delete(key); try { c.close(); } catch (e) {} } },
    has: (key) => conns.has(key),
    close() { closed = true; clearInterval(mender); document.removeEventListener('visibilitychange', onVis); conns.forEach((c) => { try { c.close(); } catch (e) {} }); try { peer.destroy(); } catch (e) {} },
  };
}

/* Guest: connects to a room.
   handlers: onStage(stage), onOpen(), onRoute(via, ms), onMessage(msg), onClose(), onError(kind, err)
   Errors: 'timeout' (stage tells which step: 'broker' = no room server, 'dialing' = the host's phone did not answer,
   'linking' = it answered but the phones could not connect),
   'not-found' (no room with that code), or a PeerJS error type. */
function join(code, h) {
  let conn = null, closed = false, opened = false, brokerTimer = null, dialTimer = null;
  const t0 = Date.now();
  const fail = (kind, err) => { if (!closed) h.onError && h.onError(kind, err); };
  const spare = takeSpare();
  const peer = spare || newPeer();
  const dial = () => {
    clearTimeout(brokerTimer);
    if (closed) return;
    h.onStage && h.onStage('dialing');
    conn = peer.connect(idFor(code), { reliable: true, serialization: 'json' });
    // 10 s for the host to answer. Once it has, the two phones may still need a while to find a way through (a slow
    // mobile network, the relay): that is given up to half a minute instead of being cut off and started again.
    const c0 = conn, t1 = Date.now();
    const check = () => {
      if (opened || closed || conn !== c0) return;
      const pc = c0.peerConnection, st = pc ? (pc.connectionState || pc.iceConnectionState || '') : '';
      if (pc && pc.remoteDescription && pc.remoteDescription.type && !/failed|closed/.test(st) && Date.now() - t1 < 30000) {
        h.onStage && h.onStage('linking'); dialTimer = setTimeout(check, 1000); return;
      }
      fail('timeout');
    };
    dialTimer = setTimeout(check, 10000);
    conn.on('open', () => {
      opened = true; clearTimeout(dialTimer); h.onOpen && h.onOpen();
      const ms = Date.now() - t0;
      routeOf(conn).then((via) => { if (!closed) h.onRoute && h.onRoute(via, ms); });
    });
    conn.on('data', (m) => { h.onMessage && h.onMessage(m); });
    conn.on('close', () => { clearTimeout(dialTimer); if (!closed) h.onClose && h.onClose(); });
    conn.on('error', () => {});
  };
  peer.on('error', (err) => { fail(err.type === 'peer-unavailable' ? 'not-found' : err.type, err); });
  peer.on('disconnected', () => { /* the data connection can stay up without the broker */ });
  if (peer.open) dial();
  else {
    h.onStage && h.onStage('broker');
    brokerTimer = setTimeout(() => { if (!peer.open) fail('timeout'); }, 10000);
    peer.on('open', dial);
  }
  return {
    send(msg) { if (conn && conn.open) { try { conn.send(msg); return true; } catch (e) {} } return false; },
    get open() { return !!(conn && conn.open); },
    close() { closed = true; clearTimeout(brokerTimer); clearTimeout(dialTimer); try { if (conn) conn.close(); } catch (e) {} try { peer.destroy(); } catch (e) {} },
  };
}

// Did the connection go straight between the phones, or through the relay? ('' if the browser won't say)
function routeOf(conn) {
  const pc = conn && conn.peerConnection;
  if (!pc || typeof pc.getStats !== 'function') return Promise.resolve('');
  return pc.getStats().then((st) => {
    let pair = null;
    st.forEach((r) => { if (!pair && r.type === 'transport' && r.selectedCandidatePairId) pair = st.get(r.selectedCandidatePairId); });
    if (!pair) st.forEach((r) => { if (!pair && r.type === 'candidate-pair' && (r.selected || (r.nominated && r.state === 'succeeded'))) pair = r; });
    if (!pair) return '';
    const lc = st.get(pair.localCandidateId), rc = st.get(pair.remoteCandidateId);
    return (lc && lc.candidateType === 'relay') || (rc && rc.candidateType === 'relay') ? 'relay' : 'direct';
  }).catch(() => '');
}

/* Warming up: the Join screen calls warm() as it opens, so the code, the relay logins and the guest's place on the
   room server are ready by the time Join is tapped (each is a round trip on a slow phone network). */
let spare = null, spareTimer = null;
function warm() {
  prepare().then(() => {
    if (!available() || (spare && !spare.destroyed)) return;
    const p = spare = newPeer();
    p.on('error', () => { if (spare === p) spare = null; try { p.destroy(); } catch (e) {} });
    p.on('disconnected', () => { if (spare === p) spare = null; try { p.destroy(); } catch (e) {} });
    clearTimeout(spareTimer);
    spareTimer = setTimeout(() => { if (spare === p) { spare = null; try { p.destroy(); } catch (e) {} } }, 120000);
  }, () => {});
}
function takeSpare() {
  const p = spare; spare = null; clearTimeout(spareTimer);
  if (p && !p.disconnected && !p.destroyed) { p.removeAllListeners('error'); p.removeAllListeners('disconnected'); return p; }   // open, or about to be
  if (p) { try { p.destroy(); } catch (e) {} }
  return null;
}

// PeerJS (90 KB, half a second of work on a slow phone) loads when a room opens, not with the page.
// The service worker keeps a copy, so from the home-screen app it loads at once.
let loading = null;
function load() {
  if (available()) return Promise.resolve();
  if (!loading) loading = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'js/vendor/peerjs.min.js';
    s.onload = () => (available() ? ok() : no(new Error('PeerJS did not start')));
    s.onerror = () => { loading = null; s.remove(); no(new Error('PeerJS did not load')); };
    document.head.appendChild(s);
  });
  return loading;
}

// Everything a room needs before it opens: the PeerJS code and, when a relay service is set up, fresh relay logins.
function prepare() { return Promise.all([load(), relayServers()]); }

window.LimpaNet = { host, join, available, load, prepare, warm, relayServers };
})();
