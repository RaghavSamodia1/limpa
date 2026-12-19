#!/usr/bin/env node
// Renders the app icon (icons/icon-192.png, icons/icon-512.png, icons/icon-180.png, and assets/icon-only.png + assets/splash.png for the store apps) from the HTML below with Playwright.
// "Sunrise": the peach-to-raspberry sky, a glowing sun on the horizon, the raspberry sun-ray card back behind a white ace
// of spades, and the name "Limpa" in the app's display face (Fraunces) under them. Everything that matters sits inside
// the centre 80% so the maskable (rounded/circle) crop keeps it.
//   node tools/make-icon.js
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fontURL = 'data:font/woff2;base64,' + require('fs').readFileSync(path.join(__dirname, '..', 'fonts', 'fraunces-600.woff2')).toString('base64');
const html = (S, part) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:F;font-weight:600;src:url(${fontURL}) format("woff2")}
html,body{margin:0;width:${S}px;height:${S}px;overflow:hidden}
.i{position:relative;width:${S}px;height:${S}px;overflow:hidden;background:${part === 'fg' ? 'transparent' : 'linear-gradient(172deg,#FFE3C4 0%,#FFB89B 46%,#E2507A 82%,#B9245C 100%)'}}
.sun{position:absolute;left:50%;top:44%;width:${S * .56}px;height:${S * .56}px;transform:translate(-50%,-50%);border-radius:50%;
  background:radial-gradient(circle,#FFF2C8 0,#FFD58A 42%,rgba(255,170,110,.55) 62%,rgba(255,150,110,0) 72%)}
.hz{position:absolute;left:8%;right:8%;top:60%;height:${S * .012}px;border-radius:9px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent)}
.c{position:absolute;width:${S * .25}px;height:${S * .35}px;border-radius:${S * .03}px;left:50%;top:37%;transform-origin:50% 100%}
.back{transform:translate(-78%,-50%) rotate(-14deg);
  background:radial-gradient(circle at 50% 50%,#FFD9A0 0 ${S * .05}px,rgba(255,217,160,.35) ${S * .052}px ${S * .062}px,transparent ${S * .064}px),
  repeating-conic-gradient(from 0deg at 50% 50%,rgba(255,226,190,.18) 0 7deg,transparent 7deg 20deg),linear-gradient(155deg,#C2335E,#8E1F4F 72%);
  box-shadow:0 ${S * .02}px ${S * .05}px rgba(110,20,50,.35),inset 0 0 0 ${S * .012}px rgba(255,226,190,.35)}
.back b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:italic 600 ${S * .07}px Georgia,serif;color:#8E1F4F}
.face{transform:translate(-26%,-50%) rotate(9deg);background:linear-gradient(180deg,#fff,#FFF8F1);box-shadow:0 ${S * .025}px ${S * .06}px rgba(110,20,50,.35)}
.face .r{position:absolute;left:${S * .03}px;top:${S * .015}px;font:800 ${S * .08}px/1 Arial,Helvetica,sans-serif;color:#2A160C}
.face .s{position:absolute;left:${S * .031}px;top:${S * .092}px;font:${S * .058}px/1 Arial,sans-serif;color:#2A160C}
.face .big{position:absolute;right:${S * .03}px;bottom:${S * .03}px;width:${S * .16}px;height:${S * .16}px;display:flex;align-items:center;justify-content:center;font:${S * .135}px/1 Arial,sans-serif;color:#2A160C}
.face .big::before{content:"";position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,rgba(255,200,140,.55),rgba(255,200,140,0) 70%)}
.face .big span{position:relative}
.name{position:absolute;left:0;right:0;top:66%;text-align:center;font:600 ${S * .2}px/1 F,Georgia,serif;letter-spacing:-.01em;color:#fff;
  text-shadow:0 ${S * .006}px ${S * .02}px rgba(110,20,50,.35)}
</style></head><body><div class="i">${part === 'bg' ? '' : `<div class="w" style="${part === 'fg' ? 'position:absolute;inset:0;transform:scale(.86)' : 'position:absolute;inset:0'}"><div class="sun"></div><div class="hz"></div>
<div class="c back"><b>L</b></div><div class="c face"><span class="r">A</span><span class="s">♠</span><span class="big"><span>♠</span></span></div><div class="name">Limpa</div></div>`}</div></body></html>`;
(async () => {
  const b = await chromium.launch();
  const fs = require('fs'); fs.mkdirSync(path.join(__dirname, '..', 'assets'), { recursive: true });
  // the web icons, then the 1024 store icon that `npx @capacitor/assets generate` turns into every iOS and Android size
  for (const [S, file] of [[512, 'icons/icon-512.png'], [192, 'icons/icon-192.png'], [180, 'icons/icon-180.png'], [1024, 'assets/icon-only.png']]) {
    const pg = await (await b.newContext({ viewport: { width: S, height: S }, deviceScaleFactor: 1 })).newPage();
    await pg.setContent(html(S)); await pg.waitForTimeout(150);
    await pg.screenshot({ path: path.join(__dirname, '..', file) });
    await pg.close();
  }
  // Android's adaptive icon: the sky as the background layer, the sun, cards and name shrunk a little as
  // the foreground, since launchers crop it to a circle (the Capacitor tool already insets both layers into the visible area)
  for (const part of ['fg', 'bg']) {
    const pg = await (await b.newContext({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 })).newPage();
    await pg.setContent(html(1024, part)); await pg.waitForTimeout(150);
    await pg.screenshot({ path: path.join(__dirname, '..', 'assets', part === 'fg' ? 'icon-foreground.png' : 'icon-background.png'), omitBackground: part === 'fg' });
    await pg.close();
  }
  // the launch screen: the icon, rounded, in the middle of the app's background colour
  const pg = await (await b.newContext({ viewport: { width: 2732, height: 2732 }, deviceScaleFactor: 1 })).newPage();
  const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'assets', 'icon-only.png')).toString('base64');
  await pg.setContent(`<body style="margin:0;width:2732px;height:2732px;display:grid;place-items:center;background:#FFE3C4">
    <img src="${icon}" style="width:560px;height:560px;border-radius:124px;box-shadow:0 24px 60px rgba(150,60,40,.22)"></body>`);
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: path.join(__dirname, '..', 'assets', 'splash.png') });
  await b.close(); console.log('icons written');
})();
