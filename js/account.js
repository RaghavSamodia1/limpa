/* Accounts, ratings and friends: the phone side.
   Talks to Supabase (sign in by email code, then the server functions in supabase/migrations) with plain fetch, no
   library. Playing on this phone never needs any of this: an account only adds a rating, the leaderboard and friends.
   With no server configured (js/config.js) everything here stays off. `?demo` in the address (or Account.useFake())
   runs against an in-page pretend server with sample players, for tests and previews; nothing leaves the phone then. */
(function (root) {
  'use strict';
  const TERMS_VERSION = '2026-12-15';
  const BEAT_MS = 20000;
  const KEY = 'limpa.acct.';
  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (e) { return null; } },
    set(k, v) { try { if (v === null || v === undefined) localStorage.removeItem(KEY + k); else localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) {} },
  };

  // ------------------------------------------------------------------ small crypto (Sign in with Apple and Google)
  const b64url = (bytes) => { let s = ''; new Uint8Array(bytes).forEach((x) => { s += String.fromCharCode(x); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const rand = (n) => { const b = new Uint8Array(n); root.crypto.getRandomValues(b); return b64url(b); };
  const hex = (bytes) => Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');
  // SHA-256 by WebCrypto where the page has it, else the plain version below (an app's web view may not offer WebCrypto)
  async function sha256(text) {
    const data = new TextEncoder().encode(text), C = root.crypto && root.crypto.subtle;
    if (C && C.digest) { try { return new Uint8Array(await C.digest('SHA-256', data)); } catch (e) { /* fall through */ } }
    return sha256js(data);
  }
  let K256 = null, H256 = null;
  function sha256js(bytes) {
    if (!K256) {   // the standard constants: fractions of the square and cube roots of the first primes
      K256 = []; H256 = []; const comp = {};
      for (let c = 2, n = 0; n < 64; c++) { if (comp[c]) continue; for (let i = c * 2; i < 320; i += c) comp[i] = 1; if (n < 8) H256[n] = (Math.pow(c, 1 / 2) * 4294967296) | 0; K256[n++] = (Math.pow(c, 1 / 3) * 4294967296) | 0; }
    }
    const l = bytes.length, W = new Array(((l + 72) >> 6) << 4).fill(0);
    for (let i = 0; i < l; i++) W[i >> 2] |= bytes[i] << (24 - (i & 3) * 8);
    W[l >> 2] |= 0x80 << (24 - (l & 3) * 8); W[W.length - 1] = (l * 8) | 0; W[W.length - 2] = Math.floor(l / 536870912);
    const h = H256.slice(), w = new Array(64), rr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let j = 0; j < W.length; j += 16) {
      for (let i = 0; i < 64; i++) w[i] = i < 16 ? W[j + i] | 0 : (w[i - 16] + (rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
      let [a, b, c, d, e, f, g, k] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (k + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0, t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, k].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
    }
    const out = new Uint8Array(32); for (let i = 0; i < 32; i++) out[i] = (h[i >> 2] >>> (24 - (i & 3) * 8)) & 255;
    return out;
  }

  // Rank titles by rating, plain tiers. Chess-like Elo underneath: everyone starts at 1200.
  const RANKS = [[0, 'Beginner'], [1000, 'Bronze'], [1100, 'Silver'], [1200, 'Gold'], [1300, 'Platinum'], [1450, 'Diamond'], [1600, 'Master'], [1800, 'Grandmaster']];
  const rankOf = (r) => { let t = RANKS[0]; for (const x of RANKS) if (r >= x[0]) t = x; const i = RANKS.indexOf(t);
    return { title: t[1], floor: t[0], next: RANKS[i + 1] ? RANKS[i + 1][0] : null, nextTitle: RANKS[i + 1] ? RANKS[i + 1][1] : null, tier: i }; };
  const PLACEMENT = 5;   // the first games are placement games: the rating moves fast (K 40) and shows as "new"

  // ------------------------------------------------------------------ transports
  function supabase(url, key) {
    url = url.replace(/\/+$/, '');
    async function call(path, body, token) {
      let res;
      try {
        res = await fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + (token || key) }, body: JSON.stringify(body || {}) });
      } catch (e) { const err = new Error('offline'); err.offline = true; throw err; }
      let data = null; const txt = await res.text(); try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
      if (!res.ok) {
        const err = new Error((data && (data.message || data.msg || data.error_description || data.error)) || ('HTTP ' + res.status));
        err.status = res.status; err.code = data && (data.code || data.error_code); throw err;
      }
      return data;
    }
    return {
      // redirect_to: until the email shows a code (custom SMTP), Supabase's default email has a link; it comes back here
      sendCode: (email) => call('/auth/v1/otp' + (root.location && /^https?:$/.test(root.location.protocol) ? '?redirect_to=' + encodeURIComponent(root.location.origin + root.location.pathname) : ''), { email, create_user: true }),
      verify: (email, token) => call('/auth/v1/verify', { type: 'email', email, token }),
      // codes by text or WhatsApp (15 Dec 2026): off until phone sign-in is switched on in the Supabase dashboard
      sendPhone: (phone, channel) => call('/auth/v1/otp', { phone, channel, create_user: true }),
      verifyPhone: (phone, token) => call('/auth/v1/verify', { type: 'sms', phone, token }),
      authSettings: async () => { const r = await fetch(url + '/auth/v1/settings', { headers: { apikey: key } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); },
      refresh: (rt) => call('/auth/v1/token?grant_type=refresh_token', { refresh_token: rt }),
      logout: (at) => call('/auth/v1/logout', {}, at).catch(() => null),
      rpc: (fn, args, at) => call('/rest/v1/rpc/' + fn, args || {}, at),
      // Sign in with Google (and with Apple outside the iPhone app): the provider's own page, then back to redirect_to
      // with ?code=, which turns into a session only together with the secret this phone kept (PKCE)
      authorizeUrl: (provider, back, challenge) => url + '/auth/v1/authorize?' + new URLSearchParams({ provider, redirect_to: back, code_challenge: challenge, code_challenge_method: 's256' }),
      exchange: (code, verifier) => call('/auth/v1/token?grant_type=pkce', { auth_code: code, code_verifier: verifier }),
      // Sign in with Apple in the iPhone app: Apple's own sheet signs a token, and Supabase checks it
      idToken: (provider, token, nonce) => call('/auth/v1/token?grant_type=id_token', { provider, id_token: token, nonce }),
      fn: (name, body, at) => call('/functions/v1/' + name, body || {}, at),
    };
  }

  // A pretend server that follows the same rules as supabase/migrations, kept in memory (tests, previews).
  function fakeServer() {
    const S = { users: {}, byEmail: {}, byPhone: {}, duos: {}, now: () => Date.now(), phone: true };
    const mk = (id, email, username, avatar, rating, games, wins, online, status, room) => {
      S.users[id] = { id, email, username, avatar, rating, peak: rating, games, wins, code: ('LB' + id.slice(-4)).toUpperCase().slice(0, 6), showOnline: true,
        seen: online ? Infinity : 0, status: status || 'online', room: room || null, friends: {}, blocks: new Set(), history: [], reports: {}, invites: [], made: S.now() };
      if (email) S.byEmail[email] = id; return S.users[id];
    };
    // sample players for the preview
    [['f1', 'Asha', '🍳', 1342, 31, 19, true, 'playing', '482913'], ['f2', 'Bholi', '☕', 1288, 24, 13, true, 'online'], ['f3', 'Tinku', '🥐', 1190, 12, 5, false],
     ['p1', 'ChaiQueen', '🫖', 1712, 96, 63], ['p2', 'DosaDon', '🧇', 1655, 80, 50], ['p3', 'Mithu', '🍩', 1530, 44, 27], ['p4', 'Rahul_07', '🥟', 1466, 52, 29],
     ['p5', 'Neha', '🍪', 1401, 19, 11], ['p6', 'Golu', '🍯', 1250, 9, 4], ['p7', 'Pinky', '🥞', 1102, 14, 5]]
      .forEach(([id, n, a, r, g, w, on, st, room]) => mk(id, null, n, a, r, g, w, on, st, room));
    // sample duos for the preview (pairs of the players above)
    [['f1', 'p3', 1418, 22, 15], ['p1', 'p2', 1586, 40, 27], ['f2', 'p5', 1260, 8, 5], ['p4', 'p6', 1175, 11, 4]]
      .forEach(([a, b, r, g, w]) => { S.duos[[a, b].sort().join('|')] = { a, b, rating: r, peak: r, games: g, wins: w, played: {} }; });
    const link = (a, b, status, by) => { S.users[a].friends[b] = { status, by }; S.users[b].friends[a] = { status, by }; };
    let session = null;
    const me = () => { if (!session) throw Object.assign(new Error('not signed in'), { code: '28000' }); const u = S.users[session]; if (!u || !u.username) throw Object.assign(new Error('no profile yet'), { code: 'P0002' }); return u; };
    const find = (h) => { h = String(h || '').trim().toLowerCase(); return Object.values(S.users).find((u) => u.username && u.username.toLowerCase() === h) || Object.values(S.users).find((u) => u.code.toLowerCase() === h); };
    const nameOk = (n) => /^[A-Za-z][A-Za-z0-9_]{2,15}$/.test(n) && !/(fuck|shit|bitch|cunt|dick|chutiya|bhenchod|madarchod|randi|admin|support)/i.test(n);
    const blocked = (a, b) => a.blocks.has(b.id) || b.blocks.has(a.id);
    const online = (u) => u.showOnline && S.now() - u.seen < 75000;
    const prof = (u) => ({ username: u.username, avatar: u.avatar, friend_code: u.code, rating: u.rating, peak: u.peak, games: u.games, wins: u.wins, show_online: u.showOnline,
      terms_version: TERMS_VERSION, rank: 1 + Object.values(S.users).filter((q) => q.games > 0 && q.rating > u.rating).length });
    const newId = () => '00000000-0000-4000-8000-' + (Math.random().toString(16).slice(2) + '000000000000').slice(0, 12);   // shaped like a real account id, so rooms accept it
    const botR = (l) => (l === 'easy' ? 900 : l === 'smart' ? 1200 : 1500);
    const err = (m, code) => Object.assign(new Error(m), { code });
    const rpc = {
      my_profile() { const u = S.users[session]; return u && u.username ? prof(u) : null; },
      claim_profile({ p_username, p_avatar, p_age_ok }) {
        const u = S.users[session]; if (u.username) return prof(u);
        if (!p_age_ok) throw err('accounts are for people aged 18 or older', '22023');
        if (!nameOk(p_username)) throw err('name not allowed', '22023');
        if (find(p_username) && find(p_username).username) throw err('name taken', '23505');
        Object.assign(u, { username: p_username, avatar: p_avatar || '🥞' });
        // the preview starts you with two friends and a request, so the friends page has something to show
        link(u.id, 'f1', 'accepted', 'f1'); link(u.id, 'f2', 'accepted', u.id); link(u.id, 'f3', 'pending', 'f3');
        S.duos[[u.id, 'f1'].sort().join('|')] = { a: [u.id, 'f1'].sort()[0], b: [u.id, 'f1'].sort()[1], rating: 1236, peak: 1236, games: 3, wins: 2, played: {} };   // and a duo with Asha
        u.invites.push({ id: 1, from: 'f1', room: '482913', at: S.now() });
        return prof(u);
      },
      update_profile({ p_username, p_avatar, p_show_online }) {
        const u = me();
        if (p_username && p_username !== u.username) { if (!nameOk(p_username)) throw err('name not allowed', '22023'); const t = find(p_username); if (t && t !== u && t.username) throw err('name taken', '23505'); u.username = p_username; }
        if (p_avatar) u.avatar = p_avatar; if (typeof p_show_online === 'boolean') u.showOnline = p_show_online; return prof(u);
      },
      request_friend({ p_handle }) {
        const u = me(), t = find(p_handle); if (!t || !t.username || blocked(u, t)) return 'not_found'; if (t === u) return 'self';
        const l = u.friends[t.id]; if (l) { if (l.status === 'accepted') return 'already'; if (l.by === t.id) { link(u.id, t.id, 'accepted', t.id); return 'accepted'; } return 'pending'; }
        link(u.id, t.id, 'pending', u.id); return 'requested';
      },
      respond_friend({ p_username, p_accept }) { const u = me(), t = find(p_username); if (!t) return 'not_found'; const l = u.friends[t.id]; if (!l || l.status !== 'pending') return 'not_found';
        if (p_accept) { if (l.by !== t.id) return 'not_found'; link(u.id, t.id, 'accepted', l.by); return 'accepted'; } delete u.friends[t.id]; delete t.friends[u.id]; return 'declined'; },
      remove_friend({ p_username }) { const u = me(), t = find(p_username); if (t) { delete u.friends[t.id]; delete t.friends[u.id]; } return 'removed'; },
      block_user({ p_username }) { const u = me(), t = find(p_username); if (!t || t === u) return 'not_found'; u.blocks.add(t.id); delete u.friends[t.id]; delete t.friends[u.id];
        u.invites = u.invites.filter((i) => i.from !== t.id); return 'blocked'; },
      unblock_user({ p_username }) { const u = me(), t = find(p_username); if (t) u.blocks.delete(t.id); return 'unblocked'; },
      report_user({ p_username }) { const u = me(), t = find(p_username); return !t || t === u ? 'not_found' : 'reported'; },
      heartbeat({ p_status, p_room }) {
        const u = me(); u.seen = S.now(); u.status = p_status === 'playing' ? 'playing' : 'online'; u.room = /^\d{6}$/.test(p_room || '') ? p_room : null;
        const fr = Object.entries(u.friends);
        return {
          friends: fr.filter(([, l]) => l.status === 'accepted').map(([id]) => { const f = S.users[id], on = online(f);
            return { username: f.username, avatar: f.avatar, rating: f.rating, online: on, status: on ? f.status : 'offline', room: on ? f.room : null }; })
            .sort((a, b) => (b.online - a.online) || a.username.localeCompare(b.username)),
          requests: fr.filter(([, l]) => l.status === 'pending' && l.by !== u.id).map(([id]) => ({ username: S.users[id].username, avatar: S.users[id].avatar, rating: S.users[id].rating })),
          sent: fr.filter(([, l]) => l.status === 'pending' && l.by === u.id).map(([id]) => S.users[id].username),
          invites: u.invites.filter((i) => S.now() - i.at < 600000).map((i) => ({ id: i.id, username: S.users[i.from].username, avatar: S.users[i.from].avatar, room: i.room, at: new Date(i.at).toISOString() })),
        };
      },
      invite_friend({ p_username, p_room }) { const u = me(), t = find(p_username); if (!t || !u.friends[t.id] || u.friends[t.id].status !== 'accepted') return 'not_friends';
        if (!/^\d{6}$/.test(p_room || '')) return 'bad_room'; t.invites.push({ id: S.now(), from: u.id, room: p_room, at: S.now() }); return 'sent'; },
      dismiss_invite({ p_id }) { const u = me(); u.invites = u.invites.filter((i) => i.id !== p_id); return 'dismissed'; },
      save_push_token({ p_token, p_platform }) { if (!p_token || !['ios', 'android'].includes(p_platform)) return 'bad_token'; Object.values(S.users).forEach((x) => { if (x.push) delete x.push[p_token]; }); (me().push = me().push || {})[p_token] = p_platform; return 'saved'; },
      drop_push_token({ p_token }) { const u = me(); if (u.push) delete u.push[p_token]; return 'dropped'; },
      report_game({ p_game, p_kind, p_seats, p_winner, p_turns, p_secs }) {
        const u = me(); const mi = p_seats.findIndex((s) => s && s.uid === u.id); if (mi < 0) throw err('you are not in this game', '22023');
        if (p_turns < 8 || p_secs < 120) return { status: 'too_short' };
        if (u.reports[p_game]) return { status: 'duplicate' };
        const team = mi % 2, sr = (s) => (s.uid ? (S.users[s.uid] ? S.users[s.uid].rating : 1200) : s.bot ? botR(s.level) : 1200);
        const mine = (sr(p_seats[team]) + sr(p_seats[team + 2])) / 2, theirs = (sr(p_seats[1 - team]) + sr(p_seats[3 - team])) / 2;
        const sc = p_winner === null || p_winner === undefined ? 0.5 : p_winner === team ? 1 : 0, e = 1 / (1 + Math.pow(10, (theirs - mine) / 400));
        const d = Math.round((u.games < 20 ? 40 : 20) * (sc - e));
        u.history.push({ before: u.rating, after: u.rating + d, at: new Date().toISOString() });
        u.rating += d; u.peak = Math.max(u.peak, u.rating); u.games++; if (sc === 1) u.wins++; u.reports[p_game] = d;
        const out = { status: 'rated', delta: d, rating: u.rating }, mate = p_seats[(mi + 2) % 4] && p_seats[(mi + 2) % 4].uid;
        if (p_kind === 'online' && mate && S.users[mate] && mate !== u.id) {          // both teammates have accounts: the pair has a duo rating
          const key = [u.id, mate].sort().join('|'), D = S.duos[key] || (S.duos[key] = { a: key.split('|')[0], b: key.split('|')[1], rating: 1200, peak: 1200, games: 0, wins: 0, played: {} });
          if (!D.played[p_game]) {
            const o = [p_seats[1 - team], p_seats[3 - team]], ok = o.every((s) => s.uid && S.users[s.uid]), od = ok && S.duos[o.map((s) => s.uid).sort().join('|')];
            const th = od ? od.rating : (sr(o[0]) + sr(o[1])) / 2, dd = Math.round((D.games < 20 ? 40 : 20) * (sc - 1 / (1 + Math.pow(10, (th - D.rating) / 400))));
            D.played[p_game] = { before: D.rating, after: D.rating + dd }; D.rating += dd; D.peak = Math.max(D.peak, D.rating); D.games++; if (sc === 1) D.wins++;
          }
          out.duo = { partner: S.users[mate].username, delta: D.played[p_game].after - D.played[p_game].before, rating: D.played[p_game].after };
        }
        return out;
      },
      duo_leaderboard({ p_scope }) { const u = me(), fr = (x) => x === u.id || (u.friends[x] && u.friends[x].status === 'accepted');
        const list = Object.values(S.duos).filter((d) => d.games > 0 && S.users[d.a] && S.users[d.b] && !blocked(u, S.users[d.a]) && !blocked(u, S.users[d.b]));
        return list.filter((d) => p_scope !== 'friends' || fr(d.a) || fr(d.b)).sort((x, y) => y.rating - x.rating).slice(0, 100).map((d) => {
          const pa = S.users[d.a], pb = S.users[d.b];
          return { names: pa.username + ' & ' + pb.username, a: { username: pa.username, avatar: pa.avatar }, b: { username: pb.username, avatar: pb.avatar }, rating: d.rating, games: d.games, wins: d.wins,
            me: d.a === u.id || d.b === u.id, rank: 1 + list.filter((q) => q.rating > d.rating).length };
        }); },
      my_duos() { const u = me(), all = Object.values(S.duos).filter((d) => d.games > 0);
        return all.filter((d) => (d.a === u.id || d.b === u.id) && S.users[d.a] && S.users[d.b]).sort((x, y) => y.rating - x.rating).map((d) => { const p = S.users[d.a === u.id ? d.b : d.a];
          return { partner: p.username, avatar: p.avatar, rating: d.rating, peak: d.peak, games: d.games, wins: d.wins, rank: 1 + all.filter((q) => q.rating > d.rating).length }; }); },
      leaderboard({ p_scope }) { const u = me();
        return Object.values(S.users).filter((p) => p.username && p.games > 0 && !blocked(u, p) && (p_scope !== 'friends' || p === u || (u.friends[p.id] && u.friends[p.id].status === 'accepted')))
          .sort((a, b) => b.rating - a.rating || a.username.localeCompare(b.username)).slice(0, 100)
          .map((p) => ({ username: p.username, avatar: p.avatar, rating: p.rating, games: p.games, wins: p.wins, me: p === u, rank: prof(p).rank })); },
      rating_history() { return me().history.slice(-30); },
      export_my_data() { const u = me(); return { exported_at: new Date().toISOString(), account: { email: u.email || null, phone: u.phone || null }, profile: prof(u), rating_history: u.history,
        friends: Object.entries(u.friends).map(([id, l]) => ({ username: S.users[id].username, status: l.status })), duos: rpc.my_duos() }; },
      delete_my_account() { const u = me(); Object.keys(S.duos).forEach((k) => { if (k.split('|').includes(u.id)) delete S.duos[k]; }); Object.keys(u.friends).forEach((id) => delete S.users[id].friends[u.id]); delete S.users[u.id]; delete S.byEmail[u.email]; delete S.byPhone[u.phone]; session = null; return 'deleted'; },
    };
    // like Supabase: the same email as an account already there signs in to that account, with the provider added to it
    function viaProvider(p) {
      const email = p + '.player@example.com';
      let id = S.byEmail[email]; if (!id) { id = newId(); S.users[id] = Object.assign(mk(id, email, null, '🥞', 1200, 0, 0), { username: null }); S.byEmail[email] = id; }
      const u = S.users[id]; u.via = Array.from(new Set((u.via || []).concat(p)));
      session = id; return { access_token: 'fake.' + id, refresh_token: 'r.' + id, expires_in: 3600, user: { id, email, app_metadata: { provider: p, providers: u.via } } };
    }
    return {
      fake: true, S,
      sendCode: async (email) => { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err('Unable to validate email address: invalid format', 'validation_failed'); return {}; },
      verify: async (email, token) => {
        if (String(token).trim() !== '123456') throw Object.assign(err('Token has expired or is invalid', 'otp_expired'), { status: 403 });
        let id = S.byEmail[email]; if (!id) { id = newId(); S.users[id] = Object.assign(mk(id, email, null, '🥞', 1200, 0, 0), { username: null }); S.byEmail[email] = id; }
        session = id; return { access_token: 'fake.' + id, refresh_token: 'r.' + id, expires_in: 3600, user: { id, email } };
      },
      // like Supabase: the number comes back without its +, and a phone account is separate from an email one
      sendPhone: async (phone, channel) => {
        if (!S.phone) throw err('Unsupported phone provider', 'phone_provider_disabled');
        if (!/^\+?[1-9]\d{6,14}$/.test(phone)) throw err('Invalid phone number format (E.164 required)', 'validation_failed');
        if (!['sms', 'whatsapp'].includes(channel)) throw err('Invalid channel', 'validation_failed'); return {};
      },
      verifyPhone: async (phone, token) => {
        if (String(token).trim() !== '123456') throw Object.assign(err('Token has expired or is invalid', 'otp_expired'), { status: 403 });
        phone = String(phone).replace(/^\+/, '');
        let id = S.byPhone[phone]; if (!id) { id = newId(); S.users[id] = Object.assign(mk(id, null, null, '🥞', 1200, 0, 0), { username: null, phone }); S.byPhone[phone] = id; }
        session = id; return { access_token: 'fake.' + id, refresh_token: 'r.' + id, expires_in: 3600, user: { id, email: '', phone } };
      },
      authSettings: async () => ({ external: { email: true, phone: S.phone, google: S.google !== false, apple: S.apple !== false }, sms_provider: 'twilio_verify' }),
      // Apple and Google: there is no real page to visit, so the "page" sends you straight back as if you picked your account
      authorizeUrl: (provider, back, challenge) => back + (back.includes('?') ? '&' : '?') + 'code=' + encodeURIComponent('fake.' + provider + '.' + challenge),
      exchange: async (code, verifier) => {
        const m = /^fake\.(\w+)\.(.+)$/.exec(code || '');
        if (!m || b64url(await sha256(verifier)) !== m[2]) throw Object.assign(err('invalid flow state, no valid flow state found', 'flow_state_not_found'), { status: 404 });
        return viaProvider(m[1]);
      },
      idToken: async (provider, token, nonce) => {   // the pretend Apple sheet signs 'fake.apple.<hash of the nonce>'
        const m = /^fake\.(\w+)\.(\w+)$/.exec(token || '');
        if (!m || hex(await sha256(nonce)) !== m[2]) throw Object.assign(err('Nonces mismatch', 'bad_oauth_callback'), { status: 400 });
        return viaProvider(provider);
      },
      fn: async (name, body) => { (S.calls || (S.calls = [])).push({ name, body }); return { ok: true }; },
      refresh: async (rt) => { const id = String(rt).slice(2); if (!S.users[id]) throw Object.assign(err('Invalid Refresh Token'), { status: 400 }); session = id; return { access_token: 'fake.' + id, refresh_token: rt, expires_in: 3600, user: { id, email: S.users[id].email, phone: S.users[id].phone } }; },
      logout: async () => { session = null; },
      rpc: async (fn, args, at) => {
        if (at) session = String(at).slice(5);
        if (!rpc[fn]) throw err('no such function', 'PGRST202');
        await new Promise((r) => setTimeout(r, 60));
        const out = rpc[fn](args || {});
        return out === undefined ? null : JSON.parse(JSON.stringify(out));
      },
    };
  }

  // ------------------------------------------------------------------ the account
  const CFG = root.LIMPA_CONFIG || {};
  const demo = /[?&#]demo\b/.test((root.location && (root.location.search + root.location.hash)) || '');
  let T = demo ? fakeServer() : (CFG.supabaseUrl && CFG.supabaseKey ? supabase(CFG.supabaseUrl, CFG.supabaseKey) : null);
  const subs = new Set();
  const A = {
    TERMS_VERSION, RANKS, rankOf, PLACEMENT,
    get configured() { return !!T; },
    get demo() { return !!(T && T.fake); },
    session: ls.get('session'),       // { at, rt, exp, uid, email, phone }
    profile: ls.get('profile'),       // last known profile, shown when offline
    pendingEmail: ls.get('email'),
    pendingPhone: ls.get('phone'),    // '+919876543210'
    pendingVia: ls.get('via') || 'email',   // where the last code went: email, sms or whatsapp
    phoneWays: null,                  // [] until the server says phone codes are on, then e.g. ['sms', 'whatsapp']
    oauthWays: null,                  // [] until the server says which are on: 'apple' and/or 'google' (Account.loadWays)
    inbox: { friends: [], requests: [], sent: [], invites: [] },
    status: 'online', room: null, lastResult: null,
    get state() { return !this.session ? 'out' : this.profile ? 'in' : 'name'; },
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    useFake() { T = fakeServer(); A.session = null; A.profile = null; save(); return T; },
  };
  const emit = (what) => subs.forEach((f) => { try { f(what); } catch (e) {} });
  function save() { ls.set('session', A.session); ls.set('profile', A.profile); }

  // friendly words for what can go wrong
  function say(e) {
    const m = String((e && e.message) || e || '');
    if (e && e.offline) return 'No internet connection. Try again when you are online.';
    if (e && e.cancelled) return 'Apple did not confirm, so your account is still here.';
    // Sign in with Apple or Google (e.via): before the code checks below, since their errors can say "invalid token" too
    if (e && (e.via === 'apple' || e.via === 'google')) {
      const who = e.via === 'apple' ? 'Apple' : 'Google', all = m + ' ' + String(e.code || '');
      if (/access_denied|cancel/i.test(all)) return 'Sign-in cancelled.';
      if (/provider is not enabled|unsupported provider|provider_disabled|validation_failed/i.test(all)) return `Signing in with ${who} is switched off right now. Use your email instead.`;
      if (/audience|client.?id|nonce|bad_oauth|bad_jwt|id.?token/i.test(all)) return `Signing in with ${who} isn't ready yet. Use your email for now.`;
      if (/flow.?state|code.?verifier|took too long|expired/i.test(all)) return 'That sign-in took too long. Try again.';
      if (/signups? not allowed|signup.*disabled/i.test(all)) return 'New accounts are paused for a moment. Try again later.';
      return `Signing in with ${who} did not work. Try again, or use your email.`;
    }
    // sending a code by phone (e.via): before the code checks below, since a provider error can say both "OTP" and "invalid"
    if (e && (e.via === 'sms' || e.via === 'whatsapp')) {
      const wa = e.via === 'whatsapp', code = String(e.code || '');
      if (/phone.*(format|invalid)|invalid.*phone|E\.164|invalid parameter .?to|not a valid phone/i.test(m)) return 'That number does not look right. Put the country code first, like +91.';
      if (/unsupported phone provider|phone.*disabled|signups? .*disabled/i.test(m) || /provider_disabled/.test(code)) return 'Codes by phone are switched off right now. Use your email instead.';
      if (/rate limit|too many/i.test(m) || /over_sms/.test(code)) return 'Lots of codes were sent just now. Wait a few minutes, or use your email.';
      const w = /security purposes.*?(\d+) seconds?/i.exec(m);
      if (w) return `A code was sent less than a minute ago. Use that one, or ask again in ${w[1]} s.`;
      if (wa) return 'WhatsApp codes are not working right now. Try a text message, or your email.';
      return 'The text could not be sent just now. Try WhatsApp or your email, or try again in a minute.';
    }
    if (/name taken/.test(m)) return 'That name is taken. Try another.';
    if (/name not allowed/.test(m)) return 'Names are 3 to 16 letters, numbers or _, starting with a letter.';
    if (/18 or older/.test(m)) return 'Accounts are for people aged 18 or older.';
    if (/expired|invalid/i.test(m) && /token|otp/i.test(m)) return 'That code did not work. Check it, or send a new one.';
    // sign-in emails (15 Dec 2026): the server sends one code per address a minute, and only so many emails an hour in all
    const wait = /security purposes.*?(\d+) seconds?/i.exec(m);
    if (wait) return `A code was sent less than a minute ago. Use that one, or ask again in ${wait[1]} s.`;
    if (/email rate limit/i.test(m)) return 'Lots of people are signing in, so emails are paused for a few minutes. Try again soon.';
    if (/error sending|sending .*email|smtp/i.test(m)) return 'The email could not be sent just now. Try again in a minute.';
    // Supabase's built-in sender (no custom SMTP) only mails the project's own team and refuses everyone else
    if (/not authori[sz]ed/i.test(m) && /email|address/i.test(m)) return 'We can\'t email codes to this address yet. Try again later.';
    if (/rate limit|too many|security purposes/i.test(m)) return 'Too many tries. Wait a minute and try again.';
    if (/email/i.test(m) && /invalid|validate/i.test(m)) return 'That email address does not look right.';
    if (/not signed in|JWT|401/i.test(m)) return 'Please sign in again.';
    return 'Something went wrong. Try again.';
  }
  A.say = say;

  async function token() {
    const s = A.session; if (!s) throw Object.assign(new Error('not signed in'), { code: '28000' });
    if (s.exp && Date.now() > s.exp - 60000) {
      try { const r = await T.refresh(s.rt); A.session = sess(r, s.email, s.phone); if (!A.session.via) A.session.via = s.via; save(); }
      catch (e) { if (!e.offline) { A.session = null; A.profile = null; save(); emit('signedOut'); } throw e; }
    }
    return A.session.at;
  }
  const sess = (r, email, phone) => ({ at: r.access_token, rt: r.refresh_token, exp: Date.now() + (r.expires_in || 3600) * 1000, uid: r.user && r.user.id, email: (r.user && r.user.email) || email || '',
    phone: (r.user && r.user.phone ? '+' + String(r.user.phone).replace(/^\+/, '') : '') || phone || '',
    via: (r.user && r.user.app_metadata && r.user.app_metadata.providers) || null });   // how this account can sign in: ['email', 'apple', ...]
  async function call(fn, args) {
    if (!T) throw new Error('accounts are off');
    try { return await T.rpc(fn, args, await token()); }
    catch (e) {
      if (e.status === 401 && A.session) { A.session.exp = 0; return T.rpc(fn, args, await token()); }
      if (e.code === 'P0002') { A.profile = null; save(); emit('profile'); }
      throw e;
    }
  }
  A.call = call;

  // ------------------------------------------------------------------ sign in
  A.sendCode = async (email) => { email = String(email || '').trim().toLowerCase(); await T.sendCode(email); A.pendingEmail = email; A.pendingVia = 'email'; ls.set('email', email); ls.set('via', 'email'); };
  // phone numbers: '+91 98765-43210', '0091…' and a bare 10-digit Indian number all become '+919876543210'; null if it can't be one
  A.cleanPhone = (p) => {
    let s = String(p || '').replace(/[\s().-]/g, '');
    if (/^00/.test(s)) s = '+' + s.slice(2);
    if (/^0?[6-9]\d{9}$/.test(s)) s = '+91' + s.replace(/^0/, '');   // the game is made in India: a local mobile number needs no +91
    return /^\+[1-9]\d{6,14}$/.test(s) ? s : null;
  };
  A.showPhone = (p) => { const m = /^\+91(\d{5})(\d{5})$/.exec(p || ''); return m ? `+91 ${m[1]} ${m[2]}` : (p || ''); };
  // Which ways to get a code by phone the server offers. Read from the server, so switching phone codes on in the Supabase
  // dashboard turns them on in apps already in the stores. WhatsApp needs Twilio (Supabase sends WhatsApp only through Twilio).
  // The same read says which of Sign in with Apple and Google are on (Authentication > Sign In / Providers).
  A.loadWays = async () => {
    if (A.phoneWays && A.oauthWays && A.phoneWays.length + A.oauthWays.length) return A.phoneWays;
    try {
      const s = T && T.authSettings ? await T.authSettings() : null, ext = (s && s.external) || {}, C = root.LIMPA_CONFIG || {};
      const cfg = C.phoneCodes || ['sms', 'whatsapp'];   // js/config.js can hide one
      A.phoneWays = !ext.phone ? [] : cfg.filter((w) => w === 'sms' || (w === 'whatsapp' && /^twilio/.test(s.sms_provider || '')));
      A.oauthWays = (C.signInWith || ['apple', 'google']).filter((p) => ext[p] && (p !== 'apple' || appleHere()));
      // Apple's 4.8: the iPhone app offers Google only next to Sign in with Apple
      if (onIos() && !A.oauthWays.includes('apple')) A.oauthWays = A.oauthWays.filter((p) => p !== 'google');
    } catch (e) { A.phoneWays = A.phoneWays || []; A.oauthWays = A.oauthWays || []; }
    return A.phoneWays;
  };
  A.loadPhoneWays = A.loadWays;

  // ------------------------------------------------------------------ Sign in with Apple or Google
  // Apple in the iPhone app: Apple's own sheet (Face ID), which hands back a signed token for Supabase to check. The token
  // carries a hash of a one-time secret (nonce) and Supabase gets the secret itself, so a copied token is no use to anyone.
  // Google everywhere, and Apple on the website and Android when LIMPA_CONFIG.appleOnWeb is on: the provider's own page,
  // in the system browser in the store apps (Google refuses sign-in inside an app's web view). It comes back with a
  // one-time code, here in the address on the website, or to the app's own link (io.github.raghavsamodia1.limpa://auth),
  // and the code turns into a session only with the secret this phone kept (PKCE).
  const plug = (n) => { const C = root.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins[n] && (!C.isPluginAvailable || C.isPluginAvailable(n)) ? C.Plugins[n] : null; };
  const onIos = () => { const C = root.Capacitor; return !!(C && C.isNativePlatform && C.isNativePlatform() && C.getPlatform && C.getPlatform() === 'ios'); };
  const appleHere = () => (onIos() && !!plug('AppleSignIn')) || !!CFG.appleOnWeb;
  const scheme = () => CFG.appScheme || 'io.github.raghavsamodia1.limpa';
  const cancelled = (e) => /cancel/i.test(String((e && e.code) || '') + ' ' + String((e && e.message) || e || ''));
  function backUrl() {
    if (plug('Browser')) return scheme() + '://auth';
    const l = root.location, base = /^https?:$/.test(l.protocol) ? l.origin + l.pathname : l.href.split(/[?#]/)[0];
    return base + (A.demo ? '?demo' : '');
  }
  // 'in' or 'name' when signed in here and now, 'away' when the provider's page took over, null when the person cancelled
  A.signInWith = async (provider) => {
    const AS = provider === 'apple' && onIos() && plug('AppleSignIn');
    if (AS) {
      const nonce = rand(24); let r;
      try { r = await AS.signIn({ scopes: ['EMAIL'], nonce: hex(await sha256(nonce)) }); }
      catch (e) { if (cancelled(e)) return null; throw Object.assign(new Error(String((e && e.message) || e)), { via: 'apple', code: e && e.code }); }
      try { return await signedIn(await T.idToken('apple', r.idToken, nonce), r.email || '', ''); } catch (e) { e.via = 'apple'; throw e; }
    }
    const verifier = rand(48);
    ls.set('pkce', { v: verifier, p: provider, at: Date.now() });
    const url = T.authorizeUrl(provider, backUrl(), b64url(await sha256(verifier)));
    const B = plug('Browser');
    if (B) await B.open({ url }); else root.location.assign(url);
    return 'away';
  };
  // back from the provider's page: { code, p } or { error, p }, only while this phone is waiting for one (15 minutes)
  function returned(href) {
    const p = ls.get('pkce'), i = String(href || '').search(/[?#]/);
    if (!p || i < 0) return null;
    const q = new URLSearchParams(href.slice(i + 1).replace(/#/g, '&'));
    if (q.get('access_token')) return null;   // the email link, below
    if (Date.now() - p.at > 15 * 60000 && (q.get('code') || q.get('error'))) return { error: 'took too long', p };
    if (q.get('code')) return { code: q.get('code'), p };
    if (q.get('error')) return { error: (q.get('error_description') || q.get('error')).replace(/\+/g, ' '), code: q.get('error_code') || q.get('error'), p };
    return null;
  }
  function cleanAddress() {
    try { const u = new URL(root.location.href); ['code', 'error', 'error_code', 'error_description', 'state', 'sb'].forEach((k) => u.searchParams.delete(k)); u.hash = '';
      root.history.replaceState(null, '', u.pathname + (u.search.length > 1 ? u.search : '') ); } catch (e) {}
  }
  async function finishReturn(back) {
    ls.set('pkce', null);
    const B = plug('Browser'); if (B && B.close) B.close().catch(() => {});
    if (back.error) { const e = Object.assign(new Error(back.error), { via: back.p.p, code: back.code }); setTimeout(() => emit({ linkError: say(e) }), 800); return; }
    try { const st = await signedIn(await T.exchange(back.code, back.p.v), '', ''); emit({ linkIn: st, via: back.p.p }); }
    catch (e) { e.via = back.p.p; emit({ linkError: say(e) }); }
  }
  // the store apps: the browser hands the code to the app's own link
  let retWired = false;
  function wireReturn() {
    const App = plug('App'); if (retWired || !App || !App.addListener) return; retWired = true;
    const take = (url) => { const back = url && String(url).indexOf(scheme() + ':') === 0 ? returned(url) : null; if (back) finishReturn(back); return !!back; };
    App.addListener('appUrlOpen', (ev) => take(ev && ev.url));
    if (App.getLaunchUrl) App.getLaunchUrl().then((r) => take(r && r.url)).catch(() => {});   // the app was closed meanwhile
  }
  // Apple asks apps that offer Sign in with Apple to take themselves off the person's Apple ID when the account is deleted
  A.usedApple = () => {
    const s = A.session; if (!s) return false; if (s.via) return s.via.includes('apple');
    try { const c = JSON.parse(atob(s.at.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return ((c.app_metadata && c.app_metadata.providers) || []).includes('apple'); } catch (e) { return false; }
  };
  A.sha256hex = async (text) => hex(await sha256(text));   // for test/sign-in-with.js
  A.needsApple = () => A.usedApple() && onIos() && !!plug('AppleSignIn');
  // Apple's sheet gives a fresh one-time code; supabase/functions/apple-revoke swaps it for the app's token and revokes it.
  // Best effort: if that part fails (not set up yet, or offline) the account is still deleted. Cancelling the sheet keeps it.
  async function revokeApple() {
    let r;
    try { r = await plug('AppleSignIn').signIn({ scopes: [] }); }
    catch (e) { if (cancelled(e)) throw Object.assign(new Error('apple cancelled'), { cancelled: true }); return; }
    try { await T.fn('apple-revoke', { code: r.authorizationCode }, await token()); } catch (e) { /* deleted anyway */ }
  }
  A.sendPhoneCode = async (phone, via) => {
    const p = A.cleanPhone(phone); if (!p) throw Object.assign(new Error('Invalid phone number format'), { via });
    try { await T.sendPhone(p, via); } catch (e) { e.via = via; throw e; }
    A.pendingPhone = p; A.pendingVia = via; ls.set('phone', p); ls.set('via', via);
  };
  A.verify = async (code) => {
    code = String(code || '').replace(/\D/g, '');
    const byPhone = A.pendingVia !== 'email' && A.pendingPhone;
    const r = byPhone ? await T.verifyPhone(A.pendingPhone, code) : await T.verify(A.pendingEmail, code);
    return signedIn(r, byPhone ? '' : A.pendingEmail, byPhone ? A.pendingPhone : '');
  };
  async function signedIn(r, email, phone) { A.session = sess(r, email, phone); save(); await A.loadProfile(); A.startBeat(); emit('signedIn'); A.checkPush(); return A.state; }
  A.loadProfile = async () => { A.profile = await call('my_profile'); save(); emit('profile'); return A.profile; };
  A.claim = async (username, avatar, ageOk) => {
    A.profile = await call('claim_profile', { p_username: String(username || '').trim(), p_avatar: avatar, p_age_ok: !!ageOk, p_terms: TERMS_VERSION });
    save(); A.startBeat(); A.beat(); emit('profile'); A.checkPush(); return A.profile;
  };
  A.signOut = async () => { await forgetPush(); const at = A.session && A.session.at; A.stopBeat(); A.session = null; A.profile = null; A.inbox = { friends: [], requests: [], sent: [], invites: [] }; save(); if (T && at) T.logout(at); emit('signedOut'); };
  A.deleteAccount = async () => { if (A.needsApple()) await revokeApple(); await call('delete_my_account'); A.stopBeat(); A.session = null; A.profile = null; A.inbox = { friends: [], requests: [], sent: [], invites: [] }; save(); ls.set('email', null); ls.set('phone', null); ls.set('via', null); emit('signedOut'); };
  A.exportData = () => call('export_my_data');
  A.update = async (fields) => { A.profile = await call('update_profile', { p_username: fields.username || null, p_avatar: fields.avatar || null, p_show_online: typeof fields.showOnline === 'boolean' ? fields.showOnline : null }); save(); emit('profile'); return A.profile; };
  A.setAvatar = (a) => { if (A.state === 'in') A.update({ avatar: a }).catch(() => {}); };

  // ------------------------------------------------------------------ friends and presence
  let beatT = null, seenInvites = new Set(ls.get('seenInvites') || []);
  A.beat = async () => {
    if (A.state !== 'in' || (root.document && document.hidden)) return;
    try {
      const box = await call('heartbeat', { p_status: A.status, p_room: A.room });
      const fresh = box.invites.filter((i) => !seenInvites.has(i.id));
      A.inbox = box; emit('inbox');
      fresh.forEach((i) => { seenInvites.add(i.id); emit({ invite: i }); });
      if (fresh.length) ls.set('seenInvites', [...seenInvites].slice(-50));
    } catch (e) { /* offline: try again next beat */ }
  };
  A.startBeat = () => { if (!beatT && A.state === 'in') { beatT = setInterval(A.beat, BEAT_MS); } };
  A.stopBeat = () => { clearInterval(beatT); beatT = null; };
  A.setPresence = (status, room) => { const changed = status !== A.status || (room || null) !== A.room; A.status = status; A.room = room || null; if (changed) A.beat(); };
  if (root.document) document.addEventListener('visibilitychange', () => { if (!document.hidden) A.beat(); });
  const after = (p) => p.then((r) => { A.beat(); return r; });
  A.addFriend = (handle) => after(call('request_friend', { p_handle: String(handle || '').trim() }));
  A.respond = (username, yes) => after(call('respond_friend', { p_username: username, p_accept: !!yes }));
  A.removeFriend = (username) => after(call('remove_friend', { p_username: username }));
  A.block = (username) => after(call('block_user', { p_username: username }));
  A.report = (username, reason) => call('report_user', { p_username: username, p_reason: reason || 'name' });
  // an invite also asks the server to buzz the friend's phone (supabase/functions/push); best effort, the banner still shows
  A.invite = (username, room) => call('invite_friend', { p_username: username, p_room: room }).then((r) => { if (r === 'sent') buzz(username); return r; });
  async function buzz(username) {
    if (!T || T.fake || !CFG.supabaseUrl || !root.fetch) return;
    try {
      await root.fetch(CFG.supabaseUrl.replace(/\/+$/, '') + '/functions/v1/push', { method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseKey, Authorization: 'Bearer ' + await token() }, body: JSON.stringify({ to: username }) });
    } catch (e) { /* offline, or the function isn't deployed yet: the in-app banner still reaches them */ }
  }

  // ------------------------------------------------------------------ notifications (store apps)
  // A friend's invite reaches the phone even when the app is closed: the phone gives us a token (Apple's or Google's),
  // the server keeps it next to the account (save_push_token), and supabase/functions/push sends the notice. Tapping it
  // opens the app in that room. iPhone only until Android has Firebase set up (LIMPA_CONFIG.pushAndroid).
  const PN = () => { const C = root.Capacitor; return !!(C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.PushNotifications) && C.Plugins.PushNotifications; };
  const plat = () => root.Capacitor.getPlatform();
  A.pushState = 'unavailable';      // 'on' | 'off' (not asked yet) | 'denied' | 'unavailable' (website, or Android without Firebase)
  A.pushAvailable = () => !!PN() && !!T && (plat() === 'ios' || (plat() === 'android' && !!CFG.pushAndroid));
  let pushWired = false, pushAsked = false;
  function wirePush() {
    if (pushWired || !A.pushAvailable()) return; pushWired = true; const P = PN();
    P.addListener('registration', async (t) => {
      ls.set('pushToken', t.value);
      try { await call('save_push_token', { p_token: t.value, p_platform: plat() }); A.pushState = 'on'; } catch (e) { /* next launch tries again */ }
      emit('push');
    });
    P.addListener('registrationError', () => { A.pushState = 'off'; emit('push'); });
    P.addListener('pushNotificationReceived', () => { A.beat(); });   // app open: the beat brings the invite banner
    P.addListener('pushNotificationActionPerformed', (a) => {
      const d = (a && a.notification && a.notification.data) || {};
      if (/^\d{6}$/.test(String(d.room || ''))) emit({ openInvite: { room: String(d.room), username: String(d.from || '') } });
    });
  }
  // already allowed: refresh the token quietly (it can change); never asks
  A.checkPush = async () => {
    if (!A.pushAvailable()) { A.pushState = 'unavailable'; return A.pushState; }
    wirePush();
    try {
      const p = await PN().checkPermissions();
      if (p.receive === 'granted') { A.pushState = 'on'; if (A.state === 'in' && !pushAsked) { pushAsked = true; await PN().register(); } }
      else A.pushState = p.receive === 'denied' ? 'denied' : 'off';
    } catch (e) { A.pushState = 'unavailable'; }
    emit('push'); return A.pushState;
  };
  // the person tapped "Turn on": the phone's own question
  A.enablePush = async () => {
    if (!A.pushAvailable()) return 'unavailable';
    wirePush();
    try {
      const p = await PN().requestPermissions();
      if (p.receive === 'granted') { A.pushState = 'on'; pushAsked = true; await PN().register(); } else A.pushState = 'denied';
    } catch (e) { A.pushState = 'off'; }
    emit('push'); return A.pushState;
  };
  // signing out: this phone stops getting that account's invites
  async function forgetPush() {
    const t = ls.get('pushToken'); pushAsked = false;
    if (t && A.session) { try { await call('drop_push_token', { p_token: t }); } catch (e) { /* offline: the server drops dead tokens itself */ } }
    ls.set('pushToken', null);
  }
  A.dismissInvite = (id) => after(call('dismiss_invite', { p_id: id }));
  A.leaderboard = (scope) => call('leaderboard', { p_scope: scope === 'friends' ? 'friends' : 'all', p_limit: 100 });
  A.history = () => call('rating_history', { p_limit: 30 });
  // duo ratings (supabase/migrations/20261213000000_ranked_duos.sql): an empty list until that migration has run
  const none = (e) => { if (e && e.code === 'PGRST202') return []; throw e; };
  A.duoBoard = (scope) => call('duo_leaderboard', { p_scope: scope === 'friends' ? 'friends' : 'all', p_limit: 100 }).catch(none);
  A.duos = () => call('my_duos').catch(none);

  // ------------------------------------------------------------------ rated games
  // seats: [{ uid?, bot?, level? }] x4 in seat order; winner: team 0/1, or null for a draw. Kept and retried when offline.
  A.reportGame = async (game) => {
    if (A.state !== 'in' || !game || !game.id) return null;
    const args = { p_game: String(game.id).slice(0, 64), p_kind: game.kind, p_seats: game.seats, p_winner: game.winner, p_turns: game.turns | 0, p_secs: game.secs | 0 };
    try {
      const r = await call('report_game', args);
      if (r && r.status === 'duplicate' && A.lastResult && A.lastResult.game === game.id) return A.lastResult;   // sent twice (retry): keep the first answer
      A.lastResult = Object.assign({ game: game.id, before: A.profile ? A.profile.rating : null }, r);
      if (r && r.rating !== undefined && A.profile) { A.profile.rating = r.rating; if (r.status === 'rated') { A.profile.games++; if (r.delta > 0 && game.winner !== null) A.profile.wins++; } save(); }
      emit({ rated: A.lastResult }); A.loadProfile().catch(() => {}); return A.lastResult;
    } catch (e) {
      if (e.offline) { const q = ls.get('outbox') || []; q.push(game); ls.set('outbox', q.slice(-20)); }
      return null;
    }
  };
  A.flush = async () => { const q = ls.get('outbox') || []; if (!q.length || A.state !== 'in') return; ls.set('outbox', []); for (const g of q) await A.reportGame(g); };

  // ------------------------------------------------------------------ start
  // The sign-in link in the email (Supabase's default template) lands back on the game with the session in the address:
  // #access_token=...&refresh_token=...&expires_in=...&type=magiclink, or #error=...&error_description=...
  A.fromLink = () => {
    const h = root.location && root.location.hash || '';
    if (!/[#&](access_token|error_description)=/.test(h)) return null;
    const q = new URLSearchParams(h.slice(1));
    try { root.history.replaceState(null, '', root.location.href.split('#')[0]); } catch (e) {}
    if (q.get('error_description') || !q.get('refresh_token')) return { error: (q.get('error_code') === 'otp_expired' ? 'That sign-in link has expired or was used already. Ask for a new one.' : (q.get('error_description') || 'That sign-in link did not work.').replace(/\+/g, ' ')) };
    let claims = {};
    try { claims = JSON.parse(atob(q.get('access_token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) {}
    A.session = sess({ access_token: q.get('access_token'), refresh_token: q.get('refresh_token'), expires_in: +q.get('expires_in') || 3600, user: { id: claims.sub, email: claims.email, app_metadata: claims.app_metadata } }, ls.get('email'));
    save(); return { ok: true };
  };
  A.init = () => {
    if (!T) return;
    wirePush();   // early, so tapping a notice that opened the app is not missed
    wireReturn();
    const back = root.location ? returned(root.location.href) : null;
    if (back) { cleanAddress(); finishReturn(back); return; }
    const link = A.fromLink();
    if (link && link.error) setTimeout(() => emit({ linkError: link.error }), 800);   // after the loading screen
    if (link && link.ok) { A.loadProfile().then(() => { A.startBeat(); A.beat(); emit({ linkIn: A.state }); }).catch((e) => emit({ linkError: A.say(e) })); return; }
    if (A.state !== 'out') { A.startBeat(); A.beat(); A.loadProfile().then(A.flush).catch(() => {}); }
    if (A.state === 'in') A.checkPush(); else if (A.pushAvailable()) A.pushState = 'off';
  };
  root.Account = A;
})(typeof window !== 'undefined' ? window : globalThis);
