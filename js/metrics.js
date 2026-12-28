/* Limpa Canasta: anonymous usage counts (Raghav, 15 Dec 2026: "Add basic tracking and use metrics logging").
   This phone adds up what happens each day (app opens, games started and finished, screens opened, room joins, errors)
   and sends only the day's totals, with the platform and app version, to log_usage on our own server
   (supabase/migrations/20261215000000_usage_counts.sql). Nothing that could point to a person is sent: no account,
   device id, name, cards or time of day. Settings > "Share usage counts" turns it off, and then nothing is counted.
   Off with no server set up (the Claude preview), in ?demo, and in automated browsers unless a test asks for it.

   Usage: Metrics.count(name, key) from anywhere; app.js wires the moments in. The names are the server's list. */
(function (root) {
  'use strict';
  const KEY = 'limpa.metrics', OFF = 'limpa.metrics.off';
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  const cfg = root.LIMPA_CONFIG || {};
  const test = root.LIMPA_METRICS_TEST;                     // set by test/metrics.js before the page loads
  const demo = /[?&]demo\b/.test((root.location && root.location.search) || '');
  // came from a shared link (Share the app, 26 Dec 2026: ?from=share in the message, ?from=qr behind the QR code): read once
  // here, before app.js tidies it out of the address
  const from = (/[?&]from=(share|qr)\b/.exec((root.location && root.location.search) || '') || [])[1] || '';
  const usable = !!cfg.supabaseUrl && !!cfg.supabaseKey && !demo && (!(root.navigator && root.navigator.webdriver) || !!test);

  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  const platform = () => { const p = root.Capacitor && root.Capacitor.getPlatform ? root.Capacitor.getPlatform() : 'web'; return p === 'ios' || p === 'android' ? p : 'web'; };
  const clean = (k) => String(k == null ? '' : k).replace(/[^A-Za-z0-9 ._:/<>+()-]/g, '_').slice(0, 80);

  // { since: first day on this phone, seen: last day counted as active, q: { day: { 'name|key': n } } }
  function load() { try { const s = JSON.parse(get(KEY) || 'null'); if (s && typeof s === 'object' && s.q) return s; } catch (e) {} return { since: '', seen: '', q: {} }; }
  let S = load();
  const save = () => set(KEY, JSON.stringify(S));
  const on = () => usable && get(OFF) !== '1';

  function count(name, key, n) {
    if (!on()) return;
    const d = today(), q = S.q[d] || (S.q[d] = {}), k = name + '|' + clean(key);
    if (!(k in q) && Object.keys(q).length >= 110) return;     // the server takes 120 entries a day from a phone
    q[k] = Math.min(500, (q[k] || 0) + (n || 1));
    const days = Object.keys(S.q).sort(); while (days.length > 7) delete S.q[days.shift()];   // a week offline at most
    save(); arm();
  }

  // once per app start: a first open ever, the first open of each day (with days since the first), and every open
  function started() {
    if (!on()) return;
    const d = today();
    if (!S.since) { S.since = d; count('install', from ? 'from.' + from : ''); }   // a new player: from a shared link, or not
    if (from) count('screen', 'arrive.' + from);                                      // every visit through one
    if (S.seen !== d) { S.seen = d; const n = Math.max(0, daysBetween(S.since, d)); count('day', n > 30 ? '31+' : String(n)); }
    count('open', '');
  }

  // ------------------------------------------------------------------ sending
  let timer = 0, sending = false;
  function arm() { if (!timer) timer = setTimeout(() => { timer = 0; flush(); }, test ? 50 : 60000); }
  async function flush(leaving) {
    if (!on() || sending) return;
    const days = Object.keys(S.q).filter((d) => Object.keys(S.q[d]).length); if (!days.length) return;
    sending = true;
    try {
      for (const d of days) {
        const sent = Object.assign({}, S.q[d]);
        const url = cfg.supabaseUrl.replace(/\/+$/, '') + '/rest/v1/rpc/log_usage';
        const res = await fetch(url, { method: 'POST', keepalive: !!leaving,
          headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseKey, Authorization: 'Bearer ' + cfg.supabaseKey },
          body: JSON.stringify({ p_day: d, p_platform: platform(), p_version: String(root.LIMPA_VERSION || '0'), p_counts: sent }) });
        if (!res.ok) break;                                     // server not ready (migration not run) or offline: keep them
        S = load(); const q = S.q[d] || {};
        for (const k in sent) { q[k] = (q[k] || 0) - sent[k]; if (q[k] <= 0) delete q[k]; }   // counts added meanwhile stay
        if (!Object.keys(q).length) delete S.q[d];
        save();
      }
    } catch (e) { /* offline: try again later */ }
    sending = false;
  }

  function setOn(v) {
    set(OFF, v ? null : '1');
    if (!v) { S.q = {}; save(); } else started();
  }

  // errors in the app, by their first words only (never what was on the screen), at most 5 kinds a session
  let errs = 0;
  const err = (m) => { if (errs++ < 5) count('error', String(m || 'unknown').split('\n')[0].slice(0, 60)); };
  root.addEventListener('error', (e) => err(e && e.message));
  root.addEventListener('unhandledrejection', (e) => err(e && e.reason && (e.reason.message || e.reason)));
  if (root.document) root.document.addEventListener('visibilitychange', () => { if (root.document.visibilityState === 'hidden') flush(true); });

  root.Metrics = { count, started, flush, setOn, on, usable, _state: () => S };
})(window);
