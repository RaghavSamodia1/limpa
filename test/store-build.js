// Browser test: the files the App Store and Play Store apps are built from. Builds www/ (tools/build-www.js), serves
// only that folder, and plays a whole game against Expert computers and one against Smart with the real config (no
// ?demo), to the results sheet. Fails on any page error, console error or file missing from www/.
// Run before every store upload (vault/Workflow.md, release checklist): node test/store-build.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };

const ROOT = path.join(__dirname, '..', 'www');
execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', 'build-www.js')], { stdio: 'inherit' });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const missing = [];
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { missing.push(req.url); res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const b = await chromium.launch(); const errs = [], cons = [];
  const pg = await (await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })).newPage();
  pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') cons.push(m.text()); });
  const st = (f, a) => pg.evaluate(f, a);
  await pg.goto(base + 'index.html'); await pg.waitForTimeout(2500);
  ok(await st(() => !!document.querySelector('[data-act="new"]')), 'the menu opens');
  for (const level of ['expert', 'smart']) {
    await st(() => { const L = window.__limpa; L.UI.G = null; L.UI.modal = null; L.UI.screen = 'menu'; L.render(); });
    await st(() => document.querySelector('[data-act="new"]').click());
    await st((lv) => { window.__limpa.UI.lobby.level = lv; }, level);
    await st(() => document.querySelector('[data-act="play"]').click());
    let s = 'wait';
    // your seat plays the Easy computer's moves; the three computers think as they do on a phone
    for (let i = 0; i < 20000 && s === 'wait'; i++) {
      s = await st(() => { const L = window.__limpa, U = L.UI, G = U.G; if (!G) return 'nogame'; if (G.phase === 'over') return 'over';
        U.botDelay = 0; if (U.spinning) return 'wait'; if (U.cover !== null) { U.cover = null; L.render(); return 'wait'; }
        if (!G.seats[G.turn].bot && !U.botJob) { const a = window.LimpaEngine.botNextAction(G, G.turn); if (a) L.act(a, true); }
        return 'wait'; });
      if (s === 'wait') await pg.waitForTimeout(30);
    }
    ok(s === 'over', `a game against ${level} computers plays to the end`);
    await pg.waitForTimeout(2500);
    const r = await st(() => ({ sheet: !!document.querySelector('[role="dialog"]'), saved: localStorage.getItem('limpa.local') }));
    ok(r.sheet, `the results sheet shows (${level})`);
    ok(!r.saved, `the finished game is not kept for resuming (${level})`);
  }
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  ok(!cons.length, 'no console errors' + (cons.length ? ': ' + cons.slice(0, 3).join(' | ') : ''));
  ok(!missing.length, 'every file the app asks for is in www/' + (missing.length ? ': ' + missing.join(', ') : ''));
  // Xcode Cloud builds from a bare clone: this script installs node_modules and runs `cap sync ios` before it resolves the
  // Swift packages (16 Dec 2026: without it, "Could not resolve package dependencies… doesn't exist in file system")
  const ci = path.join(__dirname, '..', 'ios', 'App', 'ci_scripts', 'ci_post_clone.sh');
  const ciText = fs.existsSync(ci) ? fs.readFileSync(ci, 'utf8') : '';
  ok(ciText.startsWith('#!/bin/sh') && (fs.statSync(ci).mode & 0o111) && /npm install/.test(ciText) && /build-www\.js/.test(ciText) && /cap sync ios/.test(ciText),
    'Xcode Cloud post-clone script is there, can run, and makes the Swift packages');
  // it fetches its own Node (Homebrew's broke mid-download on build 4): keep that Node new enough for Capacitor's command line
  const pinned = +((/NODE_VERSION=(\d+)\./.exec(ciText) || [])[1] || 0);
  const needs = +((/(\d+)/.exec(require('../node_modules/@capacitor/cli/package.json').engines.node) || [])[1] || 99);
  ok(pinned >= needs, `Xcode Cloud script's Node ${pinned} meets Capacitor's Node ${needs}+`);
  // invite notices (19 Dec 2026): the iPhone app needs the push entitlement, the token hand-off and the plugin package
  const R = (f) => { const x = path.join(__dirname, '..', f); return fs.existsSync(x) ? fs.readFileSync(x, 'utf8') : ''; };
  ok(/<key>aps-environment<\/key>/.test(R('ios/App/App/App.entitlements')) && (R('ios/App/App.xcodeproj/project.pbxproj').match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g) || []).length === 2,
    'the iPhone app is signed with the push notifications entitlement (Debug and Release)');
  ok(/capacitorDidRegisterForRemoteNotifications/.test(R('ios/App/App/AppDelegate.swift')) && /capacitorDidFailToRegisterForRemoteNotifications/.test(R('ios/App/App/AppDelegate.swift')),
    'the iPhone app hands its push token to Capacitor');
  ok(/CapacitorPushNotifications/.test(R('ios/App/CapApp-SPM/Package.swift')) && /push-notifications/.test(R('android/capacitor.settings.gradle')), 'the push plugin is in both native projects');
  // one version everywhere (19 Dec 2026: Apple refused a build numbered like the approved 1.0.0, ITMS-90186/90062)
  const ver = JSON.parse(R('package.json')).version;
  const iosV = [...R('ios/App/App.xcodeproj/project.pbxproj').matchAll(/MARKETING_VERSION = ([\d.]+);/g)].map((m) => m[1]);
  ok(iosV.length === 2 && iosV.every((v) => v === ver) && R('android/app/build.gradle').includes(`versionName "${ver}"`) && R('js/config.js').includes(`LIMPA_VERSION = '${ver}'`),
    `the iPhone app, the Android app and the game all say version ${ver}`);
  await b.close(); server.close();
  console.log(fails ? fails + ' failed' : 'all passed');
})();
