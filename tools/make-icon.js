#!/usr/bin/env node
// Renders the app icon (icons/icon-192.png, icons/icon-512.png, icons/icon-180.png, and assets/icon-only.png,
// assets/icon-foreground.png, assets/icon-background.png + assets/splash.png for the store apps) with Playwright.
// Design (chosen by Raghav, 19 Dec 2026): a fan of three cards (the raspberry Limpa card back, the ace of spades, the
// king of hearts) rising out of a soft morning glow on deep raspberry, with "Limpa" in gold Fraunces underneath.
// Everything that matters sits inside the centre 80% so the rounded and circle crops keep it.
//   node tools/make-icon.js        (then `npm run store:assets` makes every iOS and Android size)
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const font = (n) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(ROOT, 'fonts', n)).toString('base64');

// a playing card 200 x 280
const card = (rank, suit, red) => {
  const c = red ? '#C8264F' : '#2A160C';
  const corner = `<text x="22" y="62" font-family="F" font-weight="600" font-size="58" fill="${c}">${rank}</text><text x="25" y="104" font-family="G" font-size="40" fill="${c}">${suit}</text>`;
  return `<rect width="200" height="280" rx="22" fill="url(#paper)"/><rect width="200" height="280" rx="22" fill="none" stroke="#E9D9C6" stroke-width="3"/>
    ${corner}<g transform="rotate(180 100 140)">${corner}</g>
    <text x="100" y="182" text-anchor="middle" font-family="G" font-size="120" fill="${c}">${suit}</text>`;
};
const back = `<rect width="200" height="280" rx="22" fill="url(#backg)"/>
  <g opacity=".22" stroke="#FFE2BE" stroke-width="10">${Array.from({ length: 18 }, (_, i) => `<line x1="100" y1="140" x2="${(100 + 300 * Math.cos(i * Math.PI / 9)).toFixed(1)}" y2="${(140 + 300 * Math.sin(i * Math.PI / 9)).toFixed(1)}"/>`).join('')}</g>
  <rect x="10" y="10" width="180" height="260" rx="15" fill="none" stroke="#FFE2BE" stroke-opacity=".55" stroke-width="4"/>
  <circle cx="100" cy="140" r="44" fill="#FFD9A0"/><circle cx="100" cy="140" r="52" fill="none" stroke="#FFD9A0" stroke-opacity=".5" stroke-width="5"/>
  <text x="100" y="163" text-anchor="middle" font-family="FI" font-weight="600" font-size="66" fill="#8E1F4F">L</text>`;
const defs = `<defs>
  <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFF3E6"/></linearGradient>
  <linearGradient id="backg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D23A63"/><stop offset="1" stop-color="#7E1A47"/></linearGradient>
  <radialGradient id="deep" cx="50%" cy="38%" r="78%"><stop offset="0" stop-color="#C8325E"/><stop offset=".7" stop-color="#7E1A47"/><stop offset="1" stop-color="#4A0F2E"/></radialGradient>
  <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF4C8" stop-opacity=".95"/><stop offset=".55" stop-color="#FFD58A" stop-opacity=".45"/><stop offset="1" stop-color="#FFB070" stop-opacity="0"/></radialGradient>
  <filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#3A0A24" flood-opacity=".45"/></filter>
  <filter id="tsh" x="-20%" y="-40%" width="140%" height="180%"><feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#2A0619" flood-opacity=".5"/></filter>
</defs>`;
const sky = `<rect width="1024" height="1024" fill="url(#deep)"/>
  <g opacity=".08">${Array.from({ length: 16 }, (_, i) => { const a = i * Math.PI / 8, b = a + Math.PI / 22, p = (t) => `${(512 + 900 * Math.cos(t)).toFixed(1)} ${(430 + 900 * Math.sin(t)).toFixed(1)}`; return `<path d="M512 430 L${p(a)} L${p(b)}Z" fill="#FFC98A"/>`; }).join('')}</g>
  <circle cx="512" cy="400" r="300" fill="url(#glow)" opacity=".6"/>`;
const front = `<g transform="translate(512 700) scale(1.4)" filter="url(#sh)">
    <g transform="rotate(-26) translate(-100 -330)">${back}</g>
    <g transform="translate(-100 -345)">${card('A', '♠', false)}</g>
    <g transform="rotate(26) translate(-100 -330)">${card('K', '♥', true)}</g></g>
  <text x="512" y="915" text-anchor="middle" font-family="F" font-weight="600" font-size="200" letter-spacing="-4" fill="#FFD58A" filter="url(#tsh)">Limpa</text>`;
// part: undefined = the whole icon; 'bg' = Android's background layer; 'fg' = Android's foreground layer, a little smaller
const svg = (S, part) => `<svg width="${S}" height="${S}" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">${defs}
  ${part === 'fg' ? '' : sky}${part === 'bg' ? '' : part === 'fg' ? `<g transform="translate(512 512) scale(.86) translate(-512 -512)">${front}</g>` : front}</svg>`;
const page = (S, part) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:F;font-weight:600;src:url(${font('fraunces-600.woff2')}) format("woff2")}
@font-face{font-family:FI;font-weight:600;src:url(${font('fraunces-600-italic.woff2')}) format("woff2")}
@font-face{font-family:G;font-weight:300 900;src:url(${font('figtree.woff2')}) format("woff2")}
html,body{margin:0;width:${S}px;height:${S}px;overflow:hidden;background:transparent}svg{display:block}</style></head><body>${svg(S, part)}</body></html>`;

(async () => {
  const b = await chromium.launch();
  fs.mkdirSync(path.join(ROOT, 'assets'), { recursive: true });
  const shot = async (S, file, part) => {
    const pg = await (await b.newContext({ viewport: { width: S, height: S }, deviceScaleFactor: 1 })).newPage();
    await pg.setContent(page(S, part)); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(150);
    await pg.screenshot({ path: path.join(ROOT, file), omitBackground: part === 'fg' });
    await pg.close();
  };
  // the web icons, then the 1024 store icon and Android's two adaptive layers for `npx @capacitor/assets generate`
  for (const [S, file] of [[512, 'icons/icon-512.png'], [192, 'icons/icon-192.png'], [180, 'icons/icon-180.png'], [1024, 'assets/icon-only.png']]) await shot(S, file);
  await shot(1024, 'assets/icon-foreground.png', 'fg');
  await shot(1024, 'assets/icon-background.png', 'bg');
  // the launch screen: the icon, rounded, in the middle of the app's background colour
  const pg = await (await b.newContext({ viewport: { width: 2732, height: 2732 }, deviceScaleFactor: 1 })).newPage();
  const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets', 'icon-only.png')).toString('base64');
  await pg.setContent(`<body style="margin:0;width:2732px;height:2732px;display:grid;place-items:center;background:#FFE3C4">
    <img src="${icon}" style="width:560px;height:560px;border-radius:124px;box-shadow:0 24px 60px rgba(150,60,40,.22)"></body>`);
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: path.join(ROOT, 'assets', 'splash.png') });
  await b.close(); console.log('icons written');
})();
