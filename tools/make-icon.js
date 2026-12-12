#!/usr/bin/env node
// Renders the app icon (icons/icon-192.png, icons/icon-512.png, icons/icon-180.png, and assets/icon-only.png + assets/splash.png for the store apps) from the HTML below with Playwright.
// "Sunrise": the peach-to-raspberry sky, a glowing sun on the horizon, the raspberry sun-ray card back behind a white ace
// of spades. Everything that matters sits inside the centre 80% so the maskable (rounded/circle) crop keeps it.
//   node tools/make-icon.js
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const html = (S) => `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:${S}px;height:${S}px;overflow:hidden}
.i{position:relative;width:${S}px;height:${S}px;overflow:hidden;background:linear-gradient(172deg,#FFE3C4 0%,#FFB89B 46%,#E2507A 82%,#B9245C 100%)}
.sun{position:absolute;left:50%;top:60%;width:${S * .62}px;height:${S * .62}px;transform:translate(-50%,-50%);border-radius:50%;
  background:radial-gradient(circle,#FFF2C8 0,#FFD58A 42%,rgba(255,170,110,.55) 62%,rgba(255,150,110,0) 72%)}
.hz{position:absolute;left:8%;right:8%;top:76%;height:${S * .012}px;border-radius:9px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent)}
.c{position:absolute;width:${S * .30}px;height:${S * .42}px;border-radius:${S * .035}px;left:50%;top:47%;transform-origin:50% 100%}
.back{transform:translate(-78%,-50%) rotate(-14deg);
  background:radial-gradient(circle at 50% 50%,#FFD9A0 0 ${S * .05}px,rgba(255,217,160,.35) ${S * .052}px ${S * .062}px,transparent ${S * .064}px),
  repeating-conic-gradient(from 0deg at 50% 50%,rgba(255,226,190,.18) 0 7deg,transparent 7deg 20deg),linear-gradient(155deg,#C2335E,#8E1F4F 72%);
  box-shadow:0 ${S * .02}px ${S * .05}px rgba(110,20,50,.35),inset 0 0 0 ${S * .012}px rgba(255,226,190,.35)}
.back b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:italic 600 ${S * .085}px Georgia,serif;color:#8E1F4F}
.face{transform:translate(-26%,-50%) rotate(9deg);background:linear-gradient(180deg,#fff,#FFF8F1);box-shadow:0 ${S * .025}px ${S * .06}px rgba(110,20,50,.35)}
.face .r{position:absolute;left:${S * .03}px;top:${S * .018}px;font:800 ${S * .095}px/1 Arial,Helvetica,sans-serif;color:#2A160C}
.face .s{position:absolute;left:${S * .036}px;top:${S * .11}px;font:${S * .07}px/1 Arial,sans-serif;color:#2A160C}
.face .big{position:absolute;right:${S * .03}px;bottom:${S * .03}px;width:${S * .19}px;height:${S * .19}px;display:flex;align-items:center;justify-content:center;font:${S * .16}px/1 Arial,sans-serif;color:#2A160C}
.face .big::before{content:"";position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,rgba(255,200,140,.55),rgba(255,200,140,0) 70%)}
.face .big span{position:relative}
</style></head><body><div class="i"><div class="sun"></div><div class="hz"></div>
<div class="c back"><b>L</b></div><div class="c face"><span class="r">A</span><span class="s">♠</span><span class="big"><span>♠</span></span></div></div></body></html>`;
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
  // the launch screen: the icon, rounded, in the middle of the app's background colour
  const pg = await (await b.newContext({ viewport: { width: 2732, height: 2732 }, deviceScaleFactor: 1 })).newPage();
  const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'assets', 'icon-only.png')).toString('base64');
  await pg.setContent(`<body style="margin:0;width:2732px;height:2732px;display:grid;place-items:center;background:#FFE3C4">
    <img src="${icon}" style="width:560px;height:560px;border-radius:124px;box-shadow:0 24px 60px rgba(150,60,40,.22)"></body>`);
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: path.join(__dirname, '..', 'assets', 'splash.png') });
  await b.close(); console.log('icons written');
})();
