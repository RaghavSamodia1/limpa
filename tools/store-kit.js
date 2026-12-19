#!/usr/bin/env node
// Makes the store kit: every picture and piece of text the App Store and Google Play ask for, and START HERE.html, the
// step-by-step listing guide (docs/store/listing-guide.md) with a Copy button beside each piece of store text.
//   node tools/store-kit.js     (npm run store:kit)  ->  store-kit/Limpa store kit/  and  store-kit/Limpa store kit.zip
// Store text comes from docs/store/listing.md and privacy-answers.md, and is checked against each store's length limit.
// Screenshots come from the demo build (index.html?demo) at 430 x 932, three times over, framed with a caption.
// Pictures are JPEG: App Store Connect turns away screenshots with an alpha channel, and Play wants 24-bit images.
'use strict';
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'store-kit'), KIT = path.join(OUT, 'Limpa store kit'), TMP = path.join(OUT, '.tmp');
const rd = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const furl = (f) => pathToFileURL(f).href;

// ------------------------------------------------------------------------------------------------ store text
const LABEL = { name: 'App name', subtitle: 'Subtitle (App Store)', short: 'Short description (Google Play)', keywords: 'Keywords (App Store)',
  support: 'Support and marketing URL', copyright: 'Copyright', promo: 'Promotional text (App Store)', description: 'Description',
  whatsnew: "What's new / release notes", review: 'App Review notes', iap_pack: 'Supporter pack: description', iap_tip_small: 'Chai tip: description',
  iap_tip_large: 'Breakfast tip: description', iap_review: 'In-app purchase review note', access: 'App access instructions (Google Play)',
  email: 'Support email', privacy: 'Privacy policy URL', delete: 'Account deletion URL (Google Play)' };
function storeText() {
  const md = rd('docs/store/listing.md');
  const bullet = (label) => { const m = md.match(new RegExp('^- \\*\\*' + label + '(?: \\(\\d+\\))?:\\*\\* (.+)$', 'm')); if (!m) throw new Error('listing.md has no line for ' + label); return m[1].trim(); };
  const section = (head) => {
    const i = md.search(new RegExp('^## ' + head, 'm')); if (i < 0) throw new Error('listing.md has no section ' + head);
    const rest = md.slice(i).split('\n').slice(1).join('\n'), j = rest.search(/^## /m); return (j < 0 ? rest : rest.slice(0, j)).trim();
  };
  const plain = (s) => s.replace(/`([^`]*)`/g, '$1').replace(/\*\*([^*]*)\*\*/g, '$1').replace(/^- /gm, '• ');
  const url = (s) => (s.match(/`(https?:[^`]+)`/) || [])[1];
  const priv = rd('docs/store/privacy-answers.md');
  const T = {
    name: [bullet('App name'), 30], subtitle: [bullet('Subtitle, App Store'), 30], short: [bullet('Short description, Play'), 80],
    keywords: [plain(bullet('Keywords, App Store')), 100], support: [url(bullet('Support URL')), 255], copyright: [bullet('Copyright'), 200],
    promo: [section('Promotional text'), 170], description: [section('Description'), 4000], whatsnew: [section("What's new"), 500],
    review: [plain(section('App Review notes')), 4000], iap_pack: [bullet('Supporter pack'), 45], iap_tip_small: [bullet('Chai tip'), 45],
    iap_tip_large: [bullet('Breakfast tip'), 45], iap_review: [bullet('Review note'), 4000], access: [section('App access'), 500],
    email: [(rd('js/config.js').match(/supportEmail:\s*'([^']*)'/) || [])[1], 100],
    privacy: [(priv.match(/^Privacy policy URL[^`]*`([^`]+)`/m) || [])[1], 255], delete: [(priv.match(/^Account deletion URL[^`]*`([^`]+)`/m) || [])[1], 255],
  };
  for (const [k, [v, max]] of Object.entries(T)) {
    if (!v) throw new Error('store text missing: ' + k);
    if ([...v].length > max) throw new Error(`${LABEL[k]} is ${[...v].length} characters; the store allows ${max}`);
  }
  return T;
}

// ------------------------------------------------------------------------------------------------ screenshots
// [screen, file name, caption]; <em> is the word in raspberry. Order = the order the stores show them.
const SHOTS = [
  ['game', '01 Game', 'Team up and meld with your <em>partner</em>'],
  ['room', '02 Online room', 'Play friends online with a <em>room code</em>'],
  ['lobby', '03 New game', 'Or play the computer, <em>even offline</em>'],
  ['board', '04 Leaderboard', 'Climb from Bronze to <em>Grandmaster</em>'],
  ['friends', '05 Friends', 'See who’s online and <em>invite them</em>'],
  ['me', '06 Profile', 'Watch your <em>rating</em> grow'],
];
const FRAMES = { 'App Store/Screenshots iPhone 6.9': [1320, 2868], 'App Store/Screenshots iPhone 6.5': [1284, 2778], 'App Store/Screenshots iPhone 6.3': [1206, 2622], 'Google Play/Screenshots phone': [1080, 1920] };
const VW = 430, VH = 932;

async function capture(b) {
  const pg = await (await b.newContext({ viewport: { width: VW, height: VH }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })).newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto(furl(path.join(ROOT, 'index.html')) + '?demo'); await pg.waitForTimeout(1500);
  await pg.evaluate(async () => {   // one demo account for every shot; its friends and the leaderboard come with the demo
    const A = window.Account; if (A.state !== 'in') { await A.sendCode('player@example.com'); await A.verify('123456'); if (A.state === 'name') await A.claim('Butter', '🥞', true); }
    // 14 rated games against Expert computers (mostly won), so the profile has a rating curve and a rank to show
    const cpu = { bot: true, level: 'expert' }, won = [1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1];
    for (let k = 0; k < won.length; k++) await A.reportGame({ id: 'kit' + k, kind: 'computer', seats: [{ uid: A.session.uid }, cpu, cpu, cpu], winner: won[k] ? 0 : 1, turns: 40, secs: 900 });
  });
  await pg.waitForTimeout(2500);   // the demo's sample invite arrives now; it is cleared before each shot
  const files = {};
  for (const st of [...SHOTS.map((s) => s[0]), 'iap']) {
    const found = await pg.evaluate((st) => {
      const L = window.__limpa, UI = L.UI, E = L.E;
      UI.net = null; UI.modal = null; UI.cover = null; UI.toasts = []; UI.inviteNow = null;
      const seats = [{ name: 'Butter', avatar: '🥞', bot: false }, { name: 'Chunnu', avatar: '🍳', bot: true }, { name: 'Munnu', avatar: '☕', bot: true }, { name: 'Tunnu', avatar: '🥐', bot: true }];
      UI.lobby = { gameId: '1', teamNames: ['Bhujia', 'Kachori'], level: 'smart', ranked: false, seats: seats.map((s) => ({ ...s })) };
      if (st === 'lobby' || st === 'board' || st === 'friends' || st === 'me') { UI.screen = st; L.render(); return true; }
      if (st === 'iap') { UI.screen = 'settings'; L.render(); const h = [...document.querySelectorAll('h2')].find((e) => e.textContent.trim() === 'Support the game'); if (!h) return false; h.scrollIntoView({ block: 'start' }); h.closest('.screen').scrollTop -= 16; return true; }
      if (st === 'room') {
        UI.lobby.ranked = true;
        UI.lobby.seats = [{ name: 'Butter', avatar: '🥞', bot: false, joined: true }, { name: 'Asha', avatar: '🍳', bot: false, joined: true }, { name: 'Kabir', avatar: '☕', bot: false, joined: true }, { name: 'Tunnu', avatar: '🥐', bot: true }];
        UI.net = { role: 'host', code: '482913', status: 'ready', mySeat: 0, tokens: [], peers: {} }; UI.screen = 'room'; L.render(); return true;
      }
      // game: the first seed whose game reaches your turn with three or more melds on each mat and a good hand
      for (let seed = 1; seed < 200; seed++) {
        let s = seed * 7919; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
        const G = E.createGame({ gameId: '1', teamNames: ['Bhujia', 'Kachori'], seats: seats.map((p) => ({ ...p, bot: true, level: 'smart' })) });
        for (let i = 0; i < 900 && G.phase !== 'over'; i++) {
          if (G.turn === 0 && G.phase === 'play' && G.teams[0].melds.length >= 3 && G.teams[1].melds.length >= 3 && G.seats[0].hand.length >= 8 && G.seats[0].hand.length <= 11) {
            G.seats[0].bot = false; UI.G = G; UI.botDelay = 1e9;
            Object.assign(UI, { screen: 'game', viewer: 0, spinning: false, dealing: false, order: {}, peek: null, deadline: null }); UI.sel.clear(); L.render(); return true;
          }
          const a = E.botNextAction(G, G.turn, true); if (!E.apply(G, G.turn, a).ok) E.apply(G, G.turn, { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[G.turn].hand[0].id });
        }
      }
      return false;
    }, st);
    if (!found) throw new Error('could not set up the ' + st + ' screen');
    if (st === 'game') { await pg.waitForTimeout(600); await pg.click('.vchip[data-v="all"]'); }   // both teams' melds, as a player would look
    await pg.waitForTimeout(1200);
    if (await pg.$('.invbar, .toast')) throw new Error('a banner is showing on the ' + st + ' screen');
    files[st] = path.join(TMP, st + '.png'); await pg.screenshot({ path: files[st] });
  }
  if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
  return files;
}

const fontFace = (fam, file, style = 'normal', weight = 600) => `@font-face{font-family:${fam};font-style:${style};font-weight:${weight};src:url("${furl(path.join(ROOT, 'fonts', file))}")}`;
const FONTS = fontFace('Fraunces', 'fraunces-600.woff2') + fontFace('Fraunces', 'fraunces-600-italic.woff2', 'italic') + fontFace('Figtree', 'figtree.woff2', 'normal', '300 900');
const SKY = 'linear-gradient(172deg,#FFE9D2 0%,#FFD3B4 38%,#F8A99C 74%,#EE8295 100%)';

// a caption over the phone screen, the screen as big as the frame allows
function frameHTML(img, cap, W, H) {
  const fsz = Math.round(W * 0.068), top = Math.round(W * 0.085), capH = Math.round(fsz * 1.14 * 2), gap = Math.round(W * 0.05), bot = Math.round(W * 0.065);
  const sh = H - top - capH - gap - bot, sw = Math.round(sh * VW / VH);
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}
html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden} body{background:${SKY};position:relative}
h1{position:absolute;left:${Math.round(W * 0.07)}px;right:${Math.round(W * 0.07)}px;top:${top}px;height:${capH}px;margin:0;display:flex;align-items:center;justify-content:center;text-align:center;
  font:600 ${fsz}px/1.12 Fraunces,Georgia,serif;letter-spacing:-.015em;color:#3A1F12;text-wrap:balance}
h1 em{font-style:italic;color:#B9245C}
img{position:absolute;left:50%;top:${top + capH + gap}px;width:${sw}px;height:${sh}px;transform:translateX(-50%);border-radius:${Math.round(sw * 0.075)}px;
  box-shadow:0 0 0 ${Math.max(4, Math.round(W * 0.008))}px rgba(255,255,255,.9),0 ${Math.round(W * 0.03)}px ${Math.round(W * 0.07)}px rgba(120,30,40,.28)}
</style></head><body><h1><span>${cap}</span></h1><img src="${furl(img)}"></body></html>`;   // one span: the em must not become its own flex item
}

// Google Play's feature graphic, 1024 x 500: the icon, the name, one line and three chips. Kept clear of the edges,
// which Play can crop.
function featureHTML() {
  const suits = ['♠', '♥', '♣', '♦'].map((s, i) => `<i style="left:${[6, 37, 64, 90][i]}%;top:${[64, 8, 70, 14][i]}%;transform:rotate(${[-14, 10, -8, 16][i]}deg)">${s}</i>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}
html,body{margin:0;width:1024px;height:500px;overflow:hidden} body{position:relative;background:linear-gradient(118deg,#FFE9D2 0%,#FFD3B4 42%,#F8A99C 78%,#EE8295 100%);font-family:Figtree,Arial,sans-serif}
.bg i{position:absolute;font:700 150px/1 Arial,sans-serif;color:rgba(185,36,92,.07);font-style:normal}
.icon{position:absolute;left:96px;top:110px;width:280px;height:280px;border-radius:62px;box-shadow:0 18px 40px rgba(120,30,40,.30),0 0 0 6px rgba(255,255,255,.85)}
.t{position:absolute;left:430px;right:60px;top:124px}
h1{margin:0;font:600 70px/1.02 Fraunces,Georgia,serif;letter-spacing:-.02em;color:#3A1F12}
p{margin:14px 0 26px;font-weight:700;font-size:30px;color:#7A3A20}
.chips{display:flex;gap:12px;flex-wrap:wrap} .chips span{font-weight:800;font-size:21px;color:#3A1F12;background:rgba(255,255,255,.78);border-radius:999px;padding:9px 18px;box-shadow:0 4px 12px rgba(120,30,40,.12)}
</style></head><body><div class="bg">${suits}</div><img class="icon" src="${furl(path.join(ROOT, 'assets', 'icon-only.png'))}">
<div class="t"><h1>Limpa’s Breakfast</h1><p>The team card game for four</p><div class="chips"><span>Play offline</span><span>Online with friends</span><span>Ranked</span></div></div></body></html>`;
}

async function shoot(b, html, W, H, file, opts = {}) {
  const f = path.join(TMP, 'page.html'); fs.writeFileSync(f, html);
  const pg = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
  await pg.goto(furl(f)); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(150);
  await pg.screenshot({ path: file, ...opts }); await pg.context().close();
}

// ------------------------------------------------------------------------------------------------ the guide
function guideHTML(T) {
  const inl = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>')
    .replace(/\b((?:[a-z0-9-]+\.)+(?:com|org|io)(?:\/[\w./-]*[\w/])?)/g, (m) => (/@/.test(m) ? m : `<a href="https://${m}">${m}</a>`));
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const field = (k) => { const [v, max] = T[k]; return `<div class="field"><div class="fh"><span class="fl">${esc(LABEL[k])}</span><span class="n">${[...v].length} / ${max}</span><button type="button" class="copy" data-k="${k}">Copy</button></div><pre id="f-${k}">${esc(v)}</pre></div>`; };
  const shots = (dir) => `<div class="shots">${fs.readdirSync(path.join(KIT, dir)).sort().map((f) => { const u = dir.split('/').concat(f).map(encodeURIComponent).join('/'); return `<a href="${u}"><img src="${u}" alt="${esc(f)}"></a>`; }).join('')}</div>`;
  const priv = rd('docs/store/privacy-answers.md').split('\n').slice(1).join('\n').replace(/^## /gm, '### ');
  const md = rd('docs/store/listing-guide.md') + '\n\n# Privacy and age answers\n' + priv;
  const out = [], nav = []; let para = [], list = null, table = null;
  const flush = () => {
    if (para.length) { out.push(`<p>${inl(para.join(' '))}</p>`); para = []; }
    if (list) { out.push(list.ol ? `<ol start="${list.start}">${list.items.map((i) => `<li>${inl(i)}</li>`).join('')}</ol>` : `<ul>${list.items.map((i) => `<li>${inl(i)}</li>`).join('')}</ul>`); list = null; }
    if (table) { const [h, ...rows] = table; out.push(`<div class="tw"><table><thead><tr>${h.map((c) => `<th>${inl(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inl(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); table = null; }
  };
  let lastBlank = false;
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd(), t = line.trim();
    let m;
    if (!t) { flush(); lastBlank = true; continue; }
    if ((m = t.match(/^\{\{copy:(\w+)\}\}$/))) { flush(); out.push(field(m[1])); }
    else if ((m = t.match(/^\{\{shots:(.+)\}\}$/))) { flush(); out.push(shots(m[1])); }
    else if ((m = line.match(/^(#{1,3}) (.+)$/))) {
      flush(); const lv = m[1].length, id = slug(m[2]);
      if (lv === 1 && out.length) nav.push(`<a href="#${id}">${esc(m[2].replace(/^Part \d: /, ''))}</a>`);
      out.push(`<h${lv} id="${id}">${inl(m[2])}</h${lv}>`);
    }
    else if (t.startsWith('|')) { if (para.length || list) flush(); const cells = t.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()); if (!cells.every((c) => /^:?-+:?$/.test(c))) (table = table || []).push(cells); }
    else if ((m = line.match(/^(\d+)\. (.+)$/))) { if (para.length || table || (list && !list.ol)) flush(); if (!list) list = { ol: true, start: +m[1], items: [] }; list.items.push(m[2]); }
    else if ((m = line.match(/^- (.+)$/))) { if (para.length || table || (list && list.ol)) flush(); if (!list) list = { ol: false, items: [] }; list.items.push(m[1]); }
    else if (/^\s{2,}/.test(line) && list && !lastBlank) list.items[list.items.length - 1] += ' ' + t;
    else if (/^\s{2,}/.test(line)) { flush(); out.push(`<p class="cont">${inl(t)}</p>`); }
    else { if (list || table) flush(); para.push(t); }
    lastBlank = false;
  }
  flush();
  const b64 = (f) => fs.readFileSync(path.join(ROOT, 'fonts', f)).toString('base64');
  const face = (fam, f, style, weight) => `@font-face{font-family:${fam};font-style:${style};font-weight:${weight};src:url(data:font/woff2;base64,${b64(f)}) format("woff2")}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Store listing guide</title><style>
${face('Fraunces', 'fraunces-600.woff2', 'normal', 600)}${face('Fraunces', 'fraunces-600-italic.woff2', 'italic', 600)}${face('Figtree', 'figtree.woff2', 'normal', '300 900')}
:root{--bg:#FFF8F1;--ink:#3A1F12;--ink2:#6A4632;--line:#EAD7C6;--card:#fff;--acc:#B9245C;--accsoft:#FBE3EA;--code:#F6EADF}
*{box-sizing:border-box} html{scroll-padding-top:70px}
body{margin:0;background:var(--bg);color:var(--ink);font:16.5px/1.6 Figtree,system-ui,sans-serif}
nav{position:sticky;top:0;z-index:2;display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:10px max(16px,calc(50% - 400px));background:rgba(255,248,241,.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
nav b{font:600 18px Fraunces,Georgia,serif;margin-right:auto} nav a{color:var(--ink);text-decoration:none;font-weight:700;font-size:14px;padding:6px 12px;border-radius:999px;background:var(--code)} nav a:hover{background:var(--accsoft)}
main{max-width:800px;margin:0 auto;padding:24px 16px 80px}
h1,h2,h3{font-family:Fraunces,Georgia,serif;font-weight:600;line-height:1.15;letter-spacing:-.015em}
h1{font-size:40px;margin:56px 0 8px;padding-top:28px;border-top:2px solid var(--line)} main>h1:first-child{border:0;padding:0;margin-top:8px;font-size:44px}
h2{font-size:26px;margin:40px 0 8px} h3{font-size:20px;margin:28px 0 6px}
p,li{max-width:68ch} li{margin:4px 0} p.cont{margin-left:2.2em}
code{font:14px/1.4 ui-monospace,Menlo,monospace;background:var(--code);padding:1px 6px;border-radius:6px}
a{color:var(--acc)}
.field{margin:12px 0 18px;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;box-shadow:0 2px 6px rgba(58,31,18,.05)}
.fh{display:flex;align-items:center;gap:10px;padding:8px 8px 8px 14px;background:#FFF1E4;border-bottom:1px solid var(--line)}
.fl{font-weight:800;font-size:14px;margin-right:auto} .n{font-size:13px;color:var(--ink2);font-variant-numeric:tabular-nums}
.copy{font:800 14px Figtree,sans-serif;color:#fff;background:var(--acc);border:0;border-radius:999px;padding:7px 16px;cursor:pointer;min-width:84px} .copy.done{background:#2E7D4F}
pre{margin:0;padding:12px 14px;white-space:pre-wrap;word-break:break-word;font:15px/1.5 Figtree,system-ui,sans-serif;max-height:340px;overflow:auto}
.shots{display:flex;gap:10px;overflow-x:auto;padding:6px 2px 12px} .shots img{height:220px;border-radius:12px;box-shadow:0 3px 10px rgba(58,31,18,.15);display:block}
.tw{overflow-x:auto;margin:12px 0} table{border-collapse:collapse;font-size:14.5px;min-width:560px} th,td{border:1px solid var(--line);padding:7px 10px;text-align:left;vertical-align:top} th{background:#FFF1E4}
</style></head><body><nav><b>Store listing guide</b>${nav.join('')}</nav><main>${out.join('\n')}</main>
<script>
document.addEventListener('click', async (e) => {
  const b = e.target.closest('.copy'); if (!b) return;
  const text = document.getElementById('f-' + b.dataset.k).textContent;
  let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch (err) {}
  if (!ok) { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch (err) {} t.remove(); }
  b.textContent = ok ? 'Copied' : 'Select and copy'; b.classList.toggle('done', ok); setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('done'); }, 1600);
});
</script></body></html>`;
}

// ------------------------------------------------------------------------------------------------ make the kit
(async () => {
  const T = storeText();
  fs.rmSync(KIT, { recursive: true, force: true }); fs.rmSync(TMP, { recursive: true, force: true });
  for (const d of [TMP, ...Object.keys(FRAMES), 'App Store/Text', 'Google Play/Text'].map((d) => (path.isAbsolute(d) ? d : path.join(KIT, d)))) fs.mkdirSync(d, { recursive: true });
  const b = await chromium.launch();
  const raw = await capture(b);
  for (const [dir, [W, H]] of Object.entries(FRAMES)) for (const [st, name, cap] of SHOTS) await shoot(b, frameHTML(raw[st], cap, W, H), W, H, path.join(KIT, dir, name + '.jpg'), { type: 'jpeg', quality: 92 });
  await shoot(b, featureHTML(), 1024, 500, path.join(KIT, 'Google Play', 'Feature graphic 1024x500.jpg'), { type: 'jpeg', quality: 92 });
  await shoot(b, `<!doctype html><html><body style="margin:0"><img src="${furl(path.join(ROOT, 'icons', 'icon-512.png'))}" style="display:block;width:512px;height:512px;opacity:.996"></body></html>`, 512, 512, path.join(KIT, 'Google Play', 'App icon 512.png'), { omitBackground: true });   // a hair under opaque, so the PNG keeps its alpha channel: Play asks for a 32-bit PNG
  fs.copyFileSync(path.join(ROOT, 'assets', 'icon-only.png'), path.join(KIT, 'App Store', 'App icon 1024.png'));   // 1024 x 1024, no transparency, as Apple asks
  await shoot(b, `<!doctype html><html><body style="margin:0"><img src="${furl(raw.iap)}" style="display:block;width:1290px;height:2796px"></body></html>`, 1290, 2796, path.join(KIT, 'App Store', 'In-app purchase review.jpg'), { type: 'jpeg', quality: 92 });
  await b.close();
  const txt = (dir, f, k) => fs.writeFileSync(path.join(KIT, dir, 'Text', f + '.txt'), T[k][0] + '\n');
  [['App name', 'name'], ['Subtitle', 'subtitle'], ['Promotional text', 'promo'], ['Description', 'description'], ['Keywords', 'keywords'], ["What's new", 'whatsnew'],
    ['App Review notes', 'review'], ['Support and marketing URL', 'support'], ['Privacy policy URL', 'privacy'], ['Copyright', 'copyright'], ['In-app purchase review note', 'iap_review']].forEach(([f, k]) => txt('App Store', f, k));
  [['App name', 'name'], ['Short description', 'short'], ['Full description', 'description'], ['Release notes', 'whatsnew'], ['App access instructions', 'access'],
    ['Privacy policy URL', 'privacy'], ['Account deletion URL', 'delete'], ['Contact email', 'email'], ['Website', 'support']].forEach(([f, k]) => txt('Google Play', f, k));
  fs.writeFileSync(path.join(KIT, 'START HERE.html'), guideHTML(T));
  fs.rmSync(TMP, { recursive: true, force: true });
  const zip = path.join(OUT, 'Limpa store kit.zip'); fs.rmSync(zip, { force: true });
  try { execFileSync('zip', ['-r', '-q', '-X', zip, 'Limpa store kit'], { cwd: OUT }); } catch (e) { console.log('(no zip command: the folder is ready, but not zipped)'); }
  console.log('Store kit ready: ' + path.relative(ROOT, KIT) + (fs.existsSync(zip) ? ' and ' + path.relative(ROOT, zip) : ''));
})().catch((e) => { console.error(e.message || e); process.exit(1); });
