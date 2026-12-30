// Dark mode (Settings > Appearance: Light, Dark or Automatic, which follows the phone and is the default).
// Checks: the theme is set before the first frame, the three choices, following the phone live, the browser's colour
// and the store apps' status bar, and the table Looks' night colours. Run with: node test/theme.js
const { chromium } = require('playwright');
const path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { fails++; process.exitCode = 1; } };
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');

(async () => {
  const b = await chromium.launch(); const errs = [];
  const page = async (scheme, init) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme });
    // what the theme was when the page's own scripts first ran, i.e. before anything could be drawn
    await c.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { window.__first = document.documentElement.getAttribute('data-theme'); }); });
    if (init) await c.addInitScript(init);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return p; };
  const theme = (p) => p.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const bg = (p) => p.evaluate(() => getComputedStyle(document.querySelector('.rows') || document.body).backgroundColor);   // the list's glass pane (its rows are clear since the glass look, 30 Dec 2026)
  const settings = async (p) => { await p.click('[data-act=goSettings]'); await p.waitForTimeout(300); };

  // ---- Automatic (the default) follows the phone, from the first frame
  const D = await page('dark');
  await D.goto(URL); await D.waitForTimeout(1500);
  ok((await theme(D)) === 'dark' && (await D.evaluate(() => window.__first)) === 'dark', 'automatic: a phone in dark mode opens dark, from the first frame');
  ok(await D.evaluate(() => document.querySelector('meta[name=theme-color]').content === '#2C1B14' && document.querySelector('meta[name=color-scheme]').content === 'dark'), 'automatic: the browser bar and form controls go dark too');
  const L = await page('light');
  await L.goto(URL); await L.waitForTimeout(1500);
  ok((await theme(L)) === 'light' && (await L.evaluate(() => document.querySelector('meta[name=color-scheme]').content)) === 'only light', 'automatic: a phone in light mode opens light (and never the browser\'s forced dark)');
  await L.emulateMedia({ colorScheme: 'dark' }); await L.waitForTimeout(200);
  ok((await theme(L)) === 'dark', 'automatic: follows the phone switching to dark while open (sunset)');
  await L.emulateMedia({ colorScheme: 'light' }); await L.waitForTimeout(200);
  ok((await theme(L)) === 'light', 'automatic: and back to light');

  // ---- Settings > Appearance
  await settings(L);
  const row = await L.evaluate(() => { const r = document.querySelector('.themerow'); return r ? [...r.querySelectorAll('.seg')].map((s) => s.textContent + (s.classList.contains('on') ? '*' : '')).join(',') : ''; });
  ok(row === 'Light,Dark,Automatic*', 'settings: Appearance offers Light, Dark and Automatic, Automatic chosen (' + row + ')');
  const before = await bg(L);
  await L.click('.themerow [data-key=dark]'); await L.waitForTimeout(250);
  ok((await theme(L)) === 'dark' && (await bg(L)) !== before, 'settings: Dark turns the app dark at once');
  ok(await L.evaluate(() => document.querySelector('.themerow .seg.on').textContent === 'Dark' && localStorage.getItem('limpa.theme') === 'dark'), 'settings: the choice is shown and saved');
  await L.goto('about:blank'); await L.goto(URL); await L.waitForTimeout(800);
  ok((await L.evaluate(() => window.__first)) === 'dark', 'settings: Dark stays dark after a restart, from the first frame (phone in light mode)');
  await L.emulateMedia({ colorScheme: 'dark' }); await L.waitForTimeout(100); await L.emulateMedia({ colorScheme: 'light' }); await L.waitForTimeout(200);
  ok((await theme(L)) === 'dark', 'settings: Dark ignores the phone switching');
  await settings(L); await L.click('.themerow [data-key=light]'); await L.waitForTimeout(200);
  await D.evaluate(() => localStorage.setItem('limpa.theme', 'light')); await D.reload(); await D.waitForTimeout(800);
  ok((await theme(L)) === 'light' && (await theme(D)) === 'light', 'settings: Light stays light, also on a phone in dark mode');
  await settings(D); await D.click('.themerow [data-key=auto]'); await D.waitForTimeout(200);
  ok((await theme(D)) === 'dark' && (await D.evaluate(() => localStorage.getItem('limpa.theme'))) === 'auto', 'settings: Automatic goes back to following the phone');

  // ---- the loading screen opens in the launch screen's colour, then a night sky
  const sp = await page('dark'); await sp.goto(URL);
  const splash = await sp.evaluate(() => { const s = document.getElementById('splash'); return s ? [getComputedStyle(s).backgroundColor, getComputedStyle(s, '::before').backgroundImage.slice(0, 40)] : null; });
  ok(splash && splash[0] === 'rgb(255, 227, 196)' && /rgb\(44, 27, 20\)/.test(splash[1]), 'loading screen: the launch colour first, then a night sky (' + (splash || []).join(' / ') + ')');

  // ---- the store apps: the status bar's text turns light on a dark app
  const N = await page('light', () => { window.__sb = [];
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: () => true, Plugins: { StatusBar: { setStyle: (o) => { window.__sb.push(o.style); return Promise.resolve(); } } } }; });
  await N.goto(URL); await N.waitForTimeout(1200);
  await settings(N); await N.click('.themerow [data-key=dark]'); await N.waitForTimeout(200);
  const sb = await N.evaluate(() => window.__sb.join(','));
  ok(/^LIGHT/.test(sb) && /DARK$/.test(sb), 'store apps: status bar dark text on light, light text on dark (' + sb + ')');

  // ---- table Looks: each felt has a night colour
  await N.evaluate(() => { localStorage.setItem('limpa.shop.supporter', '1'); localStorage.setItem('limpa.shop.table', 'mint'); window.Shop.apply(); });
  const felt = await N.evaluate(() => document.documentElement.style.getPropertyValue('--table'));
  await N.click('.themerow [data-key=light]'); await N.waitForTimeout(200);
  const day = await N.evaluate(() => document.documentElement.style.getPropertyValue('--table'));
  ok(felt.trim().toUpperCase() === '#22402D' && day.trim().toUpperCase() === '#E3F5E6', 'looks: the Mint table is dark green at night and light mint by day (' + felt + ' / ' + day + ')');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL THEME CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
