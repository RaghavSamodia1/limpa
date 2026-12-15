// A signed-out player in a ranked online room is told the game won't count for them, with a Sign in link
// (Open Items 19); signing in brings them back to the room, and the room learns their account so it counts.
// Uses the demo accounts (?demo) and the real PeerJS broker (needs internet). Run: node test/room-signin.js [shotFolder]
const { chromium } = require('playwright');
const URL = 'file://' + require('path').resolve(__dirname, '..', 'index.html') + '?demo';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const SHOT = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const mk = async (n) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }); const p = await c.newPage(); p.on('pageerror', (e) => console.log(n, 'pageerror', e.message)); await p.route('**/functions/v1/turn', (r) => r.fulfill({ status: 503, body: '{}' })); await p.goto(URL); await p.evaluate((x) => localStorage.setItem('limpa.name', x), n); await p.reload(); await p.waitForTimeout(800); return p; };
  const until = async (p, fn, ms = 20000) => { try { await p.waitForFunction(fn, null, { timeout: ms }); return true; } catch (e) { return false; } };
  const host = await mk('Hosty'), guest = await mk('Guesty');
  await host.click('[data-act=createRoom]');
  ok(await until(host, () => window.__limpa.UI.net && window.__limpa.UI.net.status === 'ready'), 'room opens');
  const code = await host.evaluate(() => window.__limpa.UI.net.code);
  const hn = await host.textContent('.skill.match .sknote');
  ok(/Signed out/.test(hn) && await host.$('.skill.match [data-act=goAcct][data-from=room]'), 'host: signed-out note with Sign in (' + hn.trim() + ')');
  if (SHOT) await host.screenshot({ path: SHOT + '/nudge-host.png' });
  await host.click('[data-act=ranked][data-v=off]');
  ok(!(await host.$('[data-from=room]')), 'host: no note in Practice');
  await host.click('[data-act=ranked][data-v=on]');
  // guest joins signed out
  await guest.click('[data-act=join]'); await guest.fill('#gidIn', code); await guest.click('[data-act=doJoin]');
  ok(await until(guest, () => window.__limpa.UI.net.status === 'connected' && window.__limpa.UI.lobby), 'guest joins');
  ok(/Signed out/.test(await guest.textContent('.outnote')), 'guest: signed-out note');
  if (SHOT) await guest.screenshot({ path: SHOT + '/nudge-guest.png' });
  // host signs in from the note and comes back to the room
  await host.click('[data-from=room]');
  ok(await host.evaluate(() => window.__limpa.UI.screen === 'acct'), 'host: Sign in opens the account screen');
  await host.fill('#acEmail', 'hosty@example.com'); await host.click('[data-act=acctSend]');
  await until(host, () => document.getElementById('acCode')); await host.fill('#acCode', '123456'); await host.click('[data-act=acctVerify]');
  await until(host, () => document.getElementById('acName') || window.__limpa.UI.screen === 'room');
  if (await host.$('#acName')) { await host.fill('#acName', 'Hosty'); await host.check('#acAge'); await host.check('#acAgree'); await host.click('[data-act=acctClaim]'); }
  ok(await until(host, () => window.__limpa.UI.screen === 'room'), 'host: back in the room after signing in');
  ok(!(await host.$('[data-from=room]')) && /Rated for everyone signed in/.test(await host.textContent('.skill.match .sknote')), 'host: note gone once signed in');
  ok(await until(guest, () => !!window.__limpa.UI.lobby.seats[0].uid), 'guest: sees the host seat now carries an account');
  // guest signs in too
  await guest.click('[data-from=room]');
  await guest.fill('#acEmail', 'guesty@example.com'); await guest.click('[data-act=acctSend]');
  await until(guest, () => document.getElementById('acCode')); await guest.fill('#acCode', '123456'); await guest.click('[data-act=acctVerify]');
  await until(guest, () => document.getElementById('acName') || window.__limpa.UI.screen === 'room');
  if (await guest.$('#acName')) { await guest.fill('#acName', 'Guesty'); await guest.check('#acAge'); await guest.check('#acAgree'); await guest.click('[data-act=acctClaim]'); }
  ok(await until(guest, () => window.__limpa.UI.screen === 'room'), 'guest: back in the room after signing in');
  ok(await until(host, () => !!window.__limpa.UI.lobby.seats[2].uid), "host: the guest's seat now carries their account");
  ok(!(await guest.$('.outnote')), 'guest: note gone');
  await b.close();
  console.log(process.exitCode ? 'FAILED' : 'ALL PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
