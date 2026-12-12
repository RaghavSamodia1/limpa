// Release check against the LIVE Supabase project (js/config.js), with a real sign-in email:
//   1. ask for a code (the game's sign-in screen, or POST /auth/v1/otp), 2. node test/live-server.js <email> <code or the email's link>
// It makes a player called LimpaTest, plays one rated game, checks the leaderboard, export and that the tables stay closed,
// then DELETES the account. Use an address you own (e.g. the game's Gmail). First run: 12 Dec 2026, all passed.
const U = 'https://fwwbrbnlgivhpcsminkk.supabase.co', K = 'sb_publishable_sE1VUC-__FGkgbJXFAqIsA_e9OPDXln';
const [email, code] = process.argv.slice(2);
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? '  ' + JSON.stringify(x).slice(0, 220) : '')); if (!c) fails++; };
async function req(path, body, tok, method = 'POST') {
  const r = await fetch(U + path, { method, headers: { 'Content-Type': 'application/json', apikey: K, Authorization: 'Bearer ' + (tok || K) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch (e) { d = t; } return { status: r.status, d };
}
(async () => {
  let v;
  if (/^https?:/.test(code)) {
    // the link from the default email: Supabase checks it and redirects with the session after #
    const r = await fetch(code, { redirect: 'manual' }); const loc = r.headers.get('location') || '';
    const q = new URLSearchParams(loc.split('#')[1] || '');
    const at = q.get('access_token');
    let user = null; if (at) user = JSON.parse(Buffer.from(at.split('.')[1], 'base64url').toString());
    v = { status: at ? 200 : r.status, d: at ? { access_token: at, refresh_token: q.get('refresh_token'), user: { id: user.sub } } : { location: loc.replace(/access_token=[^&]+/, 'access_token=…') } };
    ok(!!at, 'the link from the email signs in (and comes back to ' + loc.split('#')[0] + ')', at ? { user: user.sub } : v.d);
  } else {
    v = await req('/auth/v1/verify', { type: 'email', email, token: code });
    ok(v.status === 200 && v.d.access_token, 'the code from the email signs in', v.status === 200 ? { user: v.d.user && v.d.user.id } : v.d);
  }
  if (v.status !== 200) { process.exitCode = 1; return; }
  const at = v.d.access_token, rt = v.d.refresh_token, uid = v.d.user.id;
  const rpc = (fn, a) => req('/rest/v1/rpc/' + fn, a, at);
  let r = await rpc('my_profile'); ok(r.status === 200 && r.d === null, 'a new account has no profile yet', r.d);
  r = await rpc('claim_profile', { p_username: 'LimpaTest', p_avatar: '🧇', p_age_ok: false, p_terms: '2026-12-15' }); ok(r.status >= 400, 'no profile without the 18+ confirmation', r.d.message);
  r = await rpc('claim_profile', { p_username: 'SupportDesk', p_avatar: '🧇', p_age_ok: true, p_terms: '2026-12-15' }); ok(r.status >= 400, 'reserved and rude names are refused', r.d.message);
  r = await rpc('claim_profile', { p_username: 'LimpaTest', p_avatar: '🧇', p_age_ok: true, p_terms: '2026-12-15' }); ok(r.status === 200 && r.d.rating === 1200, 'profile made, rating 1200', r.d);
  const fcode = r.d && r.d.friend_code;
  r = await rpc('heartbeat', { p_status: 'online', p_room: null }); ok(r.status === 200 && Array.isArray(r.d.friends) && Array.isArray(r.d.invites), 'heartbeat returns friends, requests and invites', r.d);
  r = await rpc('update_profile', { p_show_online: false }); ok(r.status === 200 && r.d.show_online === false, 'can hide online status', r.d && r.d.show_online);
  r = await rpc('update_profile', { p_show_online: true });
  r = await rpc('request_friend', { p_handle: fcode }); ok(r.status >= 400 || r.d === 'self' || /self|yourself/.test(JSON.stringify(r.d)), 'cannot befriend yourself', r.d);
  r = await rpc('request_friend', { p_handle: 'NoSuchPlayer123' }); ok(r.status >= 400 || r.d === 'not_found', 'unknown name: not found', r.d);
  const seats = [{ uid }, { bot: true, level: 'expert' }, { bot: true, level: 'expert' }, { bot: true, level: 'expert' }];
  const gid = 'live-' + Date.now();
  r = await rpc('report_game', { p_game: gid, p_kind: 'computer', p_seats: seats, p_winner: 0, p_turns: 30, p_secs: 600 }); ok(r.status === 200 && r.d.status === 'rated' && r.d.delta > 0, 'a win against Experts is rated and raises the rating', r.d);
  const after = r.d && r.d.rating;
  r = await rpc('report_game', { p_game: gid, p_kind: 'computer', p_seats: seats, p_winner: 0, p_turns: 30, p_secs: 600 }); ok(r.status === 200 && r.d.status === 'duplicate', 'the same game reported twice counts once', r.d);
  r = await rpc('report_game', { p_game: gid + 's', p_kind: 'computer', p_seats: seats, p_winner: 0, p_turns: 3, p_secs: 40 }); ok(r.status === 200 && r.d.status !== 'rated', 'a too-short game is not rated', r.d);
  r = await rpc('report_game', { p_game: gid + 'x', p_kind: 'computer', p_seats: [{ bot: true }, { bot: true }, { bot: true }, { bot: true }], p_winner: 0, p_turns: 30, p_secs: 600 }); ok(r.status >= 400, 'cannot report a game you did not play', r.d.message);
  r = await rpc('my_profile'); ok(r.status === 200 && r.d.rating === after && r.d.games === 1 && r.d.wins === 1, 'profile shows the new rating, 1 game, 1 win', r.d);
  r = await rpc('leaderboard', { p_scope: 'all', p_limit: 100 }); ok(r.status === 200 && JSON.stringify(r.d).includes('LimpaTest'), 'on the leaderboard', r.d);
  r = await rpc('leaderboard', { p_scope: 'friends', p_limit: 100 }); ok(r.status === 200, 'friends leaderboard works', r.d);
  r = await rpc('rating_history', { p_limit: 30 }); ok(r.status === 200 && JSON.stringify(r.d).includes(String(after)), 'rating history has the game', r.d);
  r = await rpc('report_user', { p_username: 'LimpaTest', p_reason: 'name' }); ok(true, 'report (self) answered', r.d);
  r = await rpc('export_my_data'); ok(r.status === 200 && JSON.stringify(r.d).includes(email) && JSON.stringify(r.d).includes('LimpaTest'), 'Download my data has the email and profile', Object.keys(r.d || {}));
  r = await req('/rest/v1/profiles?select=*', null, at, 'GET'); ok(r.status >= 400, 'a signed-in phone still cannot read tables directly', r.d.message);
  r = await req('/rest/v1/game_reports?select=*', null, at, 'GET'); ok(r.status >= 400, 'nor the game reports', r.d.message);
  r = await rpc('_apply_reports', { p_game: gid }); ok(r.status >= 400, 'helpers cannot be called', r.d.message);
  r = await req('/auth/v1/token?grant_type=refresh_token', { refresh_token: rt }); ok(r.status === 200 && r.d.access_token, 'the session refreshes', r.status);
  const at2 = r.d.access_token || at;
  r = await req('/rest/v1/rpc/delete_my_account', {}, at2); ok(r.status === 200 && r.d === 'deleted', 'Delete my account works', r.d);
  r = await req('/auth/v1/token?grant_type=refresh_token', { refresh_token: r.d && r.d.refresh_token || rt }); ok(r.status >= 400, 'after deleting, the session is dead', r.status);
  r = await req('/rest/v1/rpc/my_profile', {}, at2); ok(r.status >= 400 || r.d === null, 'and no profile is left', r.d);
  console.log(fails ? fails + ' FAILED' : 'ALL LIVE CHECKS PASSED');
  process.exitCode = fails ? 1 : 0;
})();
