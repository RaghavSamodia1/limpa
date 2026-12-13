// Opens every screen at five phone sizes (320 to 430 px wide) and reports layout problems: decorations spilling out of
// cards, text that doesn't fit, controls off screen, parts that overlap, small tap targets, text too faint to read,
// screens that can't scroll to their end, and the menu or New game scrolling at all.
// node tools/check-screens.js [screenshotFolder]
const { chromium } = require('playwright');
const OUT = process.argv[2];
const SIZES = [[320, 568, 'SE1'], [360, 740, 'Android'], [375, 667, 'SE2'], [390, 844, 'iPhone'], [430, 932, 'ProMax']];
const STATES = ['menu', 'lobby', 'join', 'room', 'draw', 'play', 'watch', 'late', 'results', 'menuSheet', 'rules', 'pass', 'me', 'board', 'friends', 'settings'];
(async () => {
  const b = await chromium.launch(); const found = {};
  for (const [w, h, tag] of SIZES) {
    const pg = await (await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage();
    const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto('file://' + require('path').resolve(__dirname, '..', 'index.html') + '?demo'); await pg.waitForTimeout(1500);   // ?demo: pretend accounts, for the profile screens
    for (const st of STATES) {
      await pg.evaluate(async (st) => {
        Math.random = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
        const L = window.__limpa, UI = L.UI, E = L.E;
        const seats = [{ name: 'You', avatar: '🥞', bot: false }, { name: 'Chunnu', avatar: '🍳', bot: true }, { name: 'Munnu', avatar: '☕', bot: true }, { name: 'Tunnu', avatar: '🥐', bot: true }];
        UI.net = null; UI.modal = null; UI.cover = null; UI.toasts = [];
        UI.lobby = { gameId: '1', teamNames: ['Bhujia', 'Kachori'], level: 'expert', seats: seats.map((s) => ({ ...s })) };
        if (st === 'menu') { UI.screen = 'menu'; return L.render(); }
        if (st === 'lobby') { UI.screen = 'lobby'; return L.render(); }
        if (st === 'join') { UI.screen = 'join'; return L.render(); }
        if (st === 'room') { UI.net = { code: '482913', status: 'ready', mySeat: 0, host: true, tokens: [] }; UI.lobby.seats[1] = { name: 'Timci', avatar: '🍳', bot: false, joined: true }; UI.lobby.seats[3] = { name: '', avatar: '🥐', bot: false, joined: false }; UI.screen = 'room'; return L.render(); }
        if (st === 'rules') { UI.screen = 'menu'; UI.modal = { type: 'rules' }; return L.render(); }
        if (['me', 'board', 'friends', 'settings'].includes(st)) { const A = window.Account; if (A.state !== 'in') { await A.sendCode('t@e.co'); await A.verify('123456'); if (A.state === 'name') await A.claim('Tester', '🧇', true); } UI.screen = st; return L.render(); }
        const G = UI.G = E.createGame({ gameId: '1', teamNames: ['Bhujia', 'Kachori'], seats: seats.map((s) => ({ ...s, bot: true, level: 'smart' })) });
        const steps = st === 'late' || st === 'results' ? 400 : 60;
        for (let i = 0; i < steps && G.phase !== 'over'; i++) { if (st === 'late' && G.stack.length < 4) break; const a = E.botNextAction(G, G.turn, true); if (!E.apply(G, G.turn, a).ok) E.apply(G, G.turn, { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[G.turn].hand[0].id }); }
        if (st !== 'results') { G.turn = st === 'watch' || st === 'late' ? 1 : 0; G.phase = st === 'draw' ? 'draw' : 'play'; G.mustUse = null; }
        G.seats[0].bot = false; UI.botDelay = 1e9;
        Object.assign(UI, { screen: 'game', viewer: 0, spinning: false, dealing: false, order: {}, peek: st === 'late' ? 'all' : null, deadline: st === 'draw' ? Date.now() + 42000 : null });
        if (st === 'results') UI.modal = { type: 'results', seen: true };
        if (st === 'menuSheet') UI.modal = { type: 'menu' };
        if (st === 'pass') { G.seats[1].bot = false; UI.cover = 1; }
        UI.sel.clear(); if (st === 'play') UI.sel.add(G.seats[0].hand[0].id);
        L.render();
      }, st);
      await pg.waitForTimeout(st === 'results' ? 2400 : 450);
      const issues = await pg.evaluate((st) => {
        const out = [], vw = innerWidth, vh = innerHeight, R = (e) => e.getBoundingClientRect();
        const vis = (e) => { const r = R(e), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && +cs.opacity > .05 && !e.closest('.fan'); };
        const label = (e) => (e.className && String(e.className).split(' ')[0] || e.tagName.toLowerCase()) + (e.textContent ? ' "' + e.textContent.trim().slice(0, 24) + '"' : '');
        // 1 card decorations inside their card
        document.querySelectorAll('.card .cc, .card .ace, .card .face, .card .rep').forEach((d) => { const c = d.closest('.card'); if (!vis(c)) return; const a = R(d), k = R(c); if (!a.width) return; if (a.left < k.left - 1 || a.right > k.right + 1 || a.top < k.top - 1 || a.bottom > k.bottom + 1) out.push('spills out of its card: ' + label(d)); });
        // 2 clipped text
        document.querySelectorAll('.btn, .vchip, .seat .snm, .score .tn, .zlabel, .status, .tag, .toggle, .seg, .link, .g1, .rname, .modal h2, .dl, .pill').forEach((e) => { if (!vis(e)) return; if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) out.push('text does not fit: ' + label(e) + ` (${e.scrollWidth}>${e.clientWidth})`); });
        // 3 off screen
        document.querySelectorAll('button, a, input, [data-act]').forEach((e) => { if (!vis(e) || e.closest('.hand') || e.closest('.modal')) return; const r = R(e); if (r.left < -1 || r.right > vw + 1) out.push('off screen sideways: ' + label(e)); });
        // 4 overlaps between parts that must not touch
        const parts = [...document.querySelectorAll('.hud, .seat .nm, .zlabel, .xdeck, .stackwrap, .topwrap, .views, .actions .btn, .actions .status, .me, .guide')].filter(vis);
        for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) { const a = R(parts[i]), c = R(parts[j]); if (parts[i].contains(parts[j]) || parts[j].contains(parts[i])) continue; const ox = Math.min(a.right, c.right) - Math.max(a.left, c.left), oy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); if (ox > 3 && oy > 3) out.push('overlap: ' + label(parts[i]) + ' / ' + label(parts[j])); }
        // 5 small tap targets
        document.querySelectorAll('.btn, .iconbtn, .vchip, .seg, .toggle').forEach((e) => { if (!vis(e)) return; const r = R(e); if (r.height < 36) out.push('small tap target: ' + label(e) + ' ' + Math.round(r.height) + 'px'); });
        // 7 text too faint to read (WCAG AA: 4.5:1, or 3:1 for large text) against the nearest solid background
        const rgb = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
        const lum = (c) => { const f = (v) => (v /= 255) <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
        const mix = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
        const ground = (el) => { const ls = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.backgroundImage !== 'none') return null; const c = rgb(cs.backgroundColor); if (c && c.a > 0) { ls.push(c); if (c.a >= 1) break; } } return ls.reduceRight((acc, c) => mix(c, acc), { r: 255, g: 240, b: 225, a: 1 }); };
        const tw = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
        while (tw.nextNode()) { const el = tw.currentNode.parentElement; if (!tw.currentNode.textContent.trim() || !vis(el) || el.closest('[aria-hidden="true"], .ghost, .card, .back, .ht-pic')) continue;
          const cs = getComputedStyle(el), bg = ground(el); let fg = rgb(cs.color); if (!bg || !fg || +cs.opacity < .99) continue; if (fg.a < 1) fg = mix(fg, bg);
          const r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > vh) continue;
          const a = lum(fg), c = lum(bg), ratio = (Math.max(a, c) + .05) / (Math.min(a, c) + .05), px = parseFloat(cs.fontSize), large = px >= 24 || (+cs.fontWeight >= 700 && px >= 18.66);
          if (ratio < (large ? 3 : 4.5)) out.push('faint text: ' + label(el) + ' ' + ratio.toFixed(2) + ':1'); }
        // 8 a screen taller than the phone that can't scroll (the bottom can't be reached)
        document.querySelectorAll('#app > .screen').forEach((e) => { if (R(e).height > vh + 2 && e.scrollHeight <= e.clientHeight + 2) out.push('screen taller than the phone and not scrollable: ' + e.className); });
        // 9 screens that must fit without scrolling (Raghav, 13 Dec: "make sure there is no scroll on this screen")
        const sc = document.querySelector('#app > .screen');
        if (/^(menu|lobby)$/.test(st) && sc && sc.scrollHeight > sc.clientHeight + 1) out.push('scrolls (must fit): ' + st + ' by ' + (sc.scrollHeight - sc.clientHeight) + 'px');
        // 10 text too small to read on a phone (under 11 px)
        const tw2 = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
        while (tw2.nextNode()) { const el = tw2.currentNode.parentElement; if (!tw2.currentNode.textContent.trim() || !vis(el) || el.closest('[aria-hidden="true"], .ghost, .card, .back')) continue;
          const px = parseFloat(getComputedStyle(el).fontSize) * (parseFloat(getComputedStyle(el).zoom) || 1); if (px < 11) out.push('tiny text: ' + label(el) + ' ' + px.toFixed(1) + 'px'); }
        // 6 the page scrolls sideways
        if (document.documentElement.scrollWidth > vw + 1) out.push('page wider than the screen');
        return [...new Set(out)];
      }, st);
      for (const i of issues) (found[i] = found[i] || []).push(tag + '/' + st);
      if (OUT) await pg.screenshot({ path: `${OUT}/${tag}-${st}.png` });
    }
    if (errs.length) found['PAGE ERROR ' + errs[0]] = [tag];
    await pg.close();
  }
  const keys = Object.keys(found).sort((a, b) => found[b].length - found[a].length);
  console.log(keys.length ? keys.map((k) => found[k].length.toString().padStart(3) + '  ' + k + '   [' + found[k].slice(0, 6).join(', ') + (found[k].length > 6 ? ', …' : '') + ']').join('\n') : 'no issues');
  await b.close();
})();
