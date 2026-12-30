// Opens every screen at five phone sizes (320 to 430 px wide) and reports layout problems: decorations spilling out of
// cards, text that doesn't fit, controls off screen, parts that overlap, small tap targets, text too faint or too small
// to read, see-through labels with an edge under them, screens that can't scroll to their end, the menu or New game
// scrolling at all, melds hidden under the view switcher, and (with axe-core installed) accessibility rules.
// node tools/check-screens.js [screenshotFolder] [--long] [--dark]
const { chromium } = require('playwright');
// 12 accessibility rules from axe-core, on the iPhone size, when it is installed (npm i --no-save axe-core@4.10.2).
//    Its contrast rule is off: check 7 does contrast against the real backgrounds.
let AXE = null; try { AXE = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { console.log('(axe-core not installed: skipping the accessibility rules)'); }
const DARK = process.argv.includes('--dark');   // the phone in dark mode: Appearance is Automatic by default, so the app is dark (Dec 2026)
const LONG = process.argv.includes('--long');   // every player name at its longest (seat 14, account 16; the teams stay Bhujia and Kachori): do they still fit?
const OUT = process.argv.slice(2).find((a) => !a.startsWith('--'));
const SIZES = [[320, 568, 'SE1'], [360, 740, 'Android'], [375, 667, 'SE2'], [390, 844, 'iPhone'], [430, 932, 'ProMax']];
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);   // --only=lobby,play6: just those screens
const STATES0 = ['menu', 'lobby', 'join', 'room', 'guestRoom', 'draw', 'play', 'watch', 'late', 'full', 'last', 'results', 'table', 'menuSheet', 'rules', 'pass', 'me', 'board', 'friends', 'settings',
  'lobby6', 'room6', 'house', 'play6', 'watch6', 'lobbyC', 'houseC', 'resultsC', 'acct', 'share', 'shareAsk', 'tipTeam', 'tipDraw', 'tipPlay', 'tipDeck'];   // acct: sign in, with the Apple and Google buttons (24 Dec 2026); share: Share the app, from the menu and as the ask after a win (26 Dec)   // C: card points on (the rules card's longest line, the sheet's value strip, the results' card rows)
const STATES = ONLY.length ? STATES0.filter((s) => ONLY.includes(s)) : STATES0;   // 6 players and the table rules sheet (21 Dec 2026)
(async () => {
  const b = await chromium.launch(); const found = {};
  for (const [w, h, tag] of SIZES) {
    const pg = await (await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: DARK ? 'dark' : 'light' })).newPage();
    const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto('file://' + require('path').resolve(__dirname, '..', 'index.html') + '?demo'); await pg.waitForTimeout(1500);   // ?demo: pretend accounts, for the profile screens
    for (const st of STATES) {
      await pg.evaluate(async ([st0, LONG]) => {
        Math.random = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
        const L = window.__limpa, UI = L.UI, E = L.E;
        // first-game tips (27 Dec 2026): a game screen with the tip that's due, and the tips before it already seen
        const TIP = { tipTeam: ['watch', ''], tipDraw: ['draw', 'team'], tipPlay: ['play', 'team,draw'], tipDeck: ['play', 'team,draw,pickup,meld,throw,wild,grow,help'] }[st0];
        if (TIP) { L.store.set('guide', 'new'); L.store.set('done', '0'); L.store.set('guideSeen', TIP[1]); st0 = TIP[0]; } else L.store.set('guide', 'off');
        UI.guideId = null;
        const cp = /C$/.test(st0), s0 = st0.replace(/C$/, ''), six = /6$/.test(s0), st = s0 === 'house' ? 'lobby' : s0.replace(/6$/, ''), rules = E.makeRules({ players: six ? 6 : 4, cardPoints: cp });
        const seats = [{ name: 'You', avatar: '🥞', bot: false }, { name: 'Chunnu', avatar: '🍳', bot: true }, { name: 'Munnu', avatar: '☕', bot: true }, { name: 'Tunnu', avatar: '🥐', bot: true }];
        if (six) seats.push({ name: 'Pappu', avatar: '🧇', bot: true }, { name: 'Guddu', avatar: '🍩', bot: true });
        if (LONG) { ['Bartholomew_12', 'Christopherso', 'Maximilianuss', 'Wilhelminaaa', 'Rumpelstiltsk', 'Ottoline_Abcd'].forEach((n, i) => { if (seats[i]) seats[i].name = n; }); }
        const TEAMS = ['Bhujia', 'Kachori'];   // the team names stay as they are, even in --long (Raghav, 21 Dec 2026)
        UI.net = null; UI.modal = s0 === 'house' ? { type: 'house' } : null; UI.cover = null; UI.toasts = [];
        UI.lobby = { gameId: '1', teamNames: TEAMS, level: 'expert', rules, seats: seats.map((s) => ({ ...s })) };
        if (st === 'menu') { UI.screen = 'menu'; return L.render(); }
        if (st === 'lobby') { UI.screen = 'lobby'; return L.render(); }
        if (st === 'join') { UI.screen = 'join'; return L.render(); }
        if (st === 'acct') { const A = window.Account; if (A.state !== 'out') await A.signOut(); window.LIMPA_CONFIG.appleOnWeb = true; A.oauthWays = null; A.phoneWays = null; await A.loadWays(); UI.acct = null; UI.screen = 'acct'; return L.render(); }
        if (st === 'room' || st === 'guestRoom') { const host = st === 'room'; UI.net = { role: host ? 'host' : 'guest', code: '482913', status: 'ready', mySeat: host ? 0 : 1, tokens: [] };   // role, not host: the app reads UI.net.role (until 14 Dec this showed the guest's room)
          UI.lobby.seats[0].joined = true; UI.lobby.seats[1] = { name: LONG ? 'Rumpelstiltski' : 'Timci', avatar: '🍳', bot: false, joined: true }; UI.lobby.seats[3] = { name: '', avatar: '🥐', bot: false, joined: false }; UI.lobby.ranked = true; UI.screen = 'room'; return L.render(); }   // ranked and signed out: the longest notes
        if (st === 'rules') { UI.screen = 'menu'; UI.modal = { type: 'rules' }; return L.render(); }
        if (st === 'share' || st === 'shareAsk') { UI.screen = 'menu'; UI.modal = { type: 'shareApp', from: st === 'share' ? 'menu' : 'ask' }; return L.render(); }
        if (['me', 'board', 'friends', 'settings'].includes(st)) { const A = window.Account; if (A.state !== 'in') { await A.sendCode('t@e.co'); await A.verify('123456'); if (A.state === 'name') await A.claim(LONG ? 'Bartholomew_1234' : 'Tester', '🧇', true); } UI.screen = st; return L.render(); }
        const G = UI.G = E.createGame({ gameId: '1', teamNames: TEAMS, rules, seats: seats.map((s) => ({ ...s, bot: true, level: 'smart' })) });
        const steps = st === 'table' ? 4000 : st === 'last' ? 800 : st === 'late' || st === 'full' || st === 'results' ? 400 : 60;   // table: play to the end, then "View table"   // full: play on until your team has 9 melds (a crowded mat)
        for (let i = 0; i < steps && G.phase !== 'over'; i++) { if (st === 'late' && G.stack.length < 4) break; if (st === 'full' && G.teams[0].melds.length >= 9) break; if (st === 'last' && G.finalTurn && G.turn === 0 && G.phase === 'draw') break; /* last: the stack is empty, your draw (the big piles and a hint) */ const a = E.botNextAction(G, G.turn, true); if (!E.apply(G, G.turn, a).ok) E.apply(G, G.turn, { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[G.turn].hand[0].id }); }
        if (st !== 'results' && st !== 'last' && st !== 'table') { G.turn = st === 'watch' || st === 'late' ? 1 : 0; G.phase = st === 'draw' ? 'draw' : 'play'; G.mustUse = null; }
        if (st === 'full') { G.teams[0].deckStatus = 'claimed'; G.teams[0].deckUsed = false; G.mustUse = G.seats[0].hand[0].id; }   // both hint lines under the switcher, which push it up into the mat
        G.seats[0].bot = false; UI.botDelay = 1e9;
        Object.assign(UI, { screen: 'game', viewer: 0, spinning: false, dealing: false, order: {}, peek: st === 'late' ? 'all' : null, deadline: st === 'draw' ? Date.now() + 42000 : null });
        if (st === 'results') UI.modal = { type: 'results', seen: true };
        if (st === 'table') G.seats[0].hand.length = 0;   // you went out: no hand, the table takes its room (Raghav, 14 Dec 2026)
        if (st === 'menuSheet') UI.modal = { type: 'menu' };
        if (st === 'pass') { G.seats[1].bot = false; UI.cover = 1; }
        UI.sel.clear(); if (st === 'play') UI.sel.add(G.seats[0].hand[0].id);
        L.render();
      }, [st, LONG]);
      await pg.waitForTimeout(/^results/.test(st) ? 2400 : 450);
      const issues = await pg.evaluate(([st, LONG]) => {
        const out = [], vw = innerWidth, vh = innerHeight, R = (e) => e.getBoundingClientRect();
        const vis = (e) => { const r = R(e), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && +cs.opacity > .05 && !e.closest('.fan'); };
        const label = (e) => (e.className && String(e.className).split(' ')[0] || e.tagName.toLowerCase()) + (e.textContent ? ' "' + e.textContent.trim().slice(0, 24) + '"' : '');
        // 1 card decorations inside their card
        document.querySelectorAll('.card .cc, .card .ace, .card .face, .card .rep').forEach((d) => { const c = d.closest('.card'); if (!vis(c)) return; const a = R(d), k = R(c); if (!a.width) return; if (a.left < k.left - 1 || a.right > k.right + 1 || a.top < k.top - 1 || a.bottom > k.bottom + 1) out.push('spills out of its card: ' + label(d)); });
        // 2 clipped text (with --long, a name cut short with "…" on purpose is fine)
        document.querySelectorAll('.btn, .vchip, .seat .snm, .score .tn, .zlabel, .status, .tag, .toggle, .seg, .link, .g1, .rname, .modal h2, .dl, .pill').forEach((e) => { if (!vis(e) || (LONG && getComputedStyle(e).textOverflow === 'ellipsis' && !e.querySelector('.stx'))) return; if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) out.push('text does not fit: ' + label(e) + ` (${e.scrollWidth}>${e.clientWidth})`); });
        // 3 off screen
        document.querySelectorAll('button, a, input, [data-act]').forEach((e) => { if (!vis(e) || e.closest('.hand') || e.closest('.modal')) return; const r = R(e); if (r.left < -1 || r.right > vw + 1) out.push('off screen sideways: ' + label(e)); });
        // 4 overlaps between parts that must not touch
        const parts = [...document.querySelectorAll('.hud, .seat .nm, .zlabel, .xdeck, .stackwrap, .topwrap, .piles-big .history, .views, .actions .btn, .actions .status, .me, .guide')].filter(vis);
        for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) { const a = R(parts[i]), c = R(parts[j]); if (parts[i].contains(parts[j]) || parts[j].contains(parts[i])) continue; const ox = Math.min(a.right, c.right) - Math.max(a.left, c.left), oy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); if (ox > 3 && oy > 3) out.push('overlap: ' + label(parts[i]) + ' / ' + label(parts[j])); }
        // 5 small tap targets (a control still animating in is skipped: the demo's invite banner arrives at a random moment, and a run caught its close button mid-animation)
        const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.getTiming().iterations !== Infinity).map((a) => a.effect.target);
        document.querySelectorAll('.btn, .iconbtn, .vchip, .seg, .toggle').forEach((e) => { if (!vis(e) || moving.some((m) => m.contains(e))) return; const r = R(e); if (r.height < 36) out.push('small tap target: ' + label(e) + ' ' + Math.round(r.height) + 'px'); });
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
        // 13 the results total row in view above the pinned buttons, without scrolling (14 Dec: it sat under Play again on 375 x 667)
        // 13b a table in a sheet that runs past the sheet's edge (21 Dec: the card points rows pushed the second team off a 320 px phone)
        document.querySelectorAll('.modal table').forEach((t) => { const m = t.closest('.modal'), edge = R(m).right - (parseFloat(getComputedStyle(m).borderRightWidth) || 0) - 4;   // the table may reach into the padding, not past it
          if (R(t).right > edge) out.push('table wider than its sheet by ' + Math.round(R(t).right - edge) + 'px'); });
        if (st === 'results') { const t = document.querySelector('table.res tr.tot'), br = document.querySelector('.modal.results .bigrow');
          if (t && br && getComputedStyle(br).position === 'sticky' && R(t).bottom > R(br).top + 14) out.push('results total hidden under the buttons by ' + Math.round(R(t).bottom - R(br).top - 14) + 'px'); }
        // 14 the last row of melds clear of the view switcher, with the mat scrolled to its end (14 Dec: on a full mat the
        //    switcher floated over the bottom row, and scrolling could not bring it out)
        const swr = document.querySelector('.cta .views');
        if (swr && vis(swr) && !document.querySelector('#app > .ov')) document.querySelectorAll('.zone').forEach((z) => { if (!vis(z)) return;
          const keep = z.scrollTop; z.style.scrollBehavior = 'auto'; z.scrollTop = 1e6; const v = R(swr);
          z.querySelectorAll('.meld').forEach((m) => { const r = R(m); if (r.right > v.left && r.left < v.right && r.bottom > v.top + 2) out.push('meld under the view switcher by ' + Math.round(r.bottom - v.top) + 'px: ' + z.id); });
          z.scrollTop = keep; z.style.scrollBehavior = ''; });
        // 11 a see-through label with an edge running under it (Raghav, 13 Dec: "you could see the line under the text banner due to opacity").
        //    Sample points inside each translucent plate; if the first thing behind it changes from point to point, an edge shows through.
        const pe = document.createElement('style'); pe.textContent = '*{pointer-events:auto!important}'; document.head.appendChild(pe);
        const ids = new Map(), id = (u) => (u ? (ids.has(u) || ids.set(u, ids.size), ids.get(u)) : -1);
        const solid = (u) => { const uc = getComputedStyle(u), ub = rgb(uc.backgroundColor), bi = uc.backgroundImage;
          // a gradient counts as solid only when every colour in it is opaque (a footer that fades in from clear is not: 14 Dec, the room's Waiting button)
          const clearStop = /gradient\(/.test(bi) && [...bi.matchAll(/rgba\([^)]*,\s*([\d.]+)\)|transparent/g)].some((m) => m[0] === 'transparent' || +m[1] < .97);
          const frosted = /blur\(([\d.]+)px/.test(uc.backdropFilter || '') && +RegExp.$1 >= 16 && ub && ub.a >= .85;   // thick frosted glass (a sheet, Glass 30 Dec 2026) hides what lies behind it too
          return (bi !== 'none' && !clearStop) || (ub && ub.a > .97) || frosted; };
        const len = (v, of) => (v.endsWith('%') ? of * parseFloat(v) / 100 : parseFloat(v) || 0);
        const inside = (s, x, y) => { if (x < s.x0 || x > s.x1 || y < s.y0 || y > s.y1) return false; if (!s.rx || !s.ry) return true;
          const dx = x - Math.min(Math.max(x, s.x0 + s.rx), s.x1 - s.rx), dy = y - Math.min(Math.max(y, s.y0 + s.ry), s.y1 - s.ry); return dx * dx / (s.rx * s.rx) + dy * dy / (s.ry * s.ry) <= 1; };
        document.querySelectorAll('#app *').forEach((el) => {
          const cs = getComputedStyle(el), c = rgb(cs.backgroundColor);
          if (!c || c.a < .05 || c.a > .97 || cs.backgroundImage !== 'none' || (cs.backdropFilter && cs.backdropFilter !== 'none') || !vis(el) || !(el.textContent.trim() || el.value) || el.closest('.card, .ghost')) return;
          const r = R(el); if (r.bottom < 0 || r.top > vh || r.width * r.height > vw * vh * .25) return;
          // shapes drawn by the parents' ::before/::after (like the How to play table) are edges too, but hit-testing can't see them
          const shapes = [];
          for (let a = el.parentElement; a && a.id !== 'app'; a = a.parentElement) {
            for (const ps of ['::before', '::after']) { const p = getComputedStyle(a, ps), pb = rgb(p.backgroundColor);
              if (p.content === 'none' || p.content === 'normal' || p.position !== 'absolute' || (p.backgroundImage === 'none' && !(pb && pb.a > .05) && p.boxShadow === 'none')) continue;
              // a soft glow (a gradient that fades out to nothing, like the sun behind the piles) has no edge to show through
              if (!(pb && pb.a > .05) && p.boxShadow === 'none' && /gradient\(/.test(p.backgroundImage) && /(transparent|rgba\([^)]*,\s*0\))(\s+[\d.]+(px|%))?\)$/.test(p.backgroundImage)) continue;
              const ar = R(a), ac = getComputedStyle(a), x0 = ar.left + (parseFloat(ac.borderLeftWidth) || 0) + parseFloat(p.left), y0 = ar.top + (parseFloat(ac.borderTopWidth) || 0) + parseFloat(p.top), w = parseFloat(p.width), h = parseFloat(p.height);
              if (!(w > 0 && h > 0) || isNaN(x0) || isNaN(y0)) continue; const rd = p.borderTopLeftRadius.split(' ');
              shapes.push({ x0, y0, x1: x0 + w, y1: y0 + h, rx: Math.min(w / 2, len(rd[0], w)), ry: Math.min(h / 2, len(rd[1] || rd[0], h)) }); }
            if (solid(a)) break;
          }
          const behind = new Set();
          for (const fx of [.15, .3, .5, .7, .85]) for (const fy of [.3, .7]) {
            const x = r.left + r.width * fx, y = r.top + r.height * fy, st = document.elementsFromPoint(x, y), i = st.indexOf(el); if (i < 0 || st.slice(0, i).some((u) => !el.contains(u))) continue;   // hidden here by something on top
            let hit = null; for (const u of st.slice(i + 1)) if (!u.contains(el) || solid(u)) { hit = u; break; }   // a solid parent hides what lies further back
            behind.add(id(hit) + ':' + shapes.map((s) => +inside(s, x, y)).join(''));
          }
          if (behind.size > 1) out.push('see-through label over an edge: ' + label(el));
        });
        pe.remove();
        // 6 the page scrolls sideways
        if (document.documentElement.scrollWidth > vw + 1) out.push('page wider than the screen');
        return [...new Set(out)];
      }, [st.replace(/C$/, ''), LONG]);
      for (const i of issues) (found[i] = found[i] || []).push(tag + '/' + st);
      if (AXE && tag === 'iPhone') {
        await pg.addScriptTag({ content: AXE });
        const v = await pg.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false } } })).violations.map((x) => 'a11y ' + x.impact + ': ' + x.help + ' (' + x.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ') + ')'));
        for (const i of v) (found[i] = found[i] || []).push(tag + '/' + st);
      }
      // 15 words on glass, a gradient or the bare sky (check 7 can only judge words over a solid colour; Glass, 30 Dec 2026):
      //    hide every word, take a picture, then compare each word's colour with the pixels that were really under it.
      //    The least readable 5% of those pixels count, so a busy blur under a thin pane fails. A word mostly cut off (by the
      //    screen's edge or a scrolling box) is left for when it scrolls into view.
      {
        const words = await pg.evaluate(() => {
          const rgb = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
          const solid = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.backgroundImage !== 'none') return false; const c = rgb(cs.backgroundColor); if (c && c.a >= 1) return true; } return false; };
          const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.getTiming().iterations !== Infinity).map((a) => a.effect.target);
          const out = [], tw = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
          const pe = document.createElement('style'); pe.textContent = '#app *{pointer-events:auto!important}'; document.head.appendChild(pe);   // so the test below finds what is painted on top
          const onTop = (el, r) => [.15, .5, .85].every((fx) => [.2, .5, .8].every((fy) => { const t = document.elementFromPoint(Math.min(innerWidth - 1, r.left + r.width * fx), Math.min(innerHeight - 1, r.top + r.height * fy)); return t && (el.contains(t) || t.contains(el)); }));   // not under a sheet or a pinned bar, even in part
          const clip = (el, r) => { let { left, top, right, bottom } = r; top = Math.max(top, 0); bottom = Math.min(bottom, innerHeight); for (let e = el; e && e.nodeType === 1; e = e.parentElement) { if (getComputedStyle(e).overflow === 'visible') continue; const c = e.getBoundingClientRect(); left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom); } return { left, top, right, bottom, width: right - left, height: bottom - top }; };   // a word cut short with "…" only covers its box
          while (tw.nextNode()) {
            const n = tw.currentNode, el = n.parentElement, t = n.textContent.trim();
            if (!t || /^[\p{Extended_Pictographic}\u200d\ufe0f\s]+$/u.test(t) || el.closest('[aria-hidden="true"], .ghost, .card, .back, .ht-pic, .ava, .sava, .fan, .qrtile, :disabled, [aria-disabled="true"]') || solid(el) || moving.some((m) => m.contains(el))) continue;   // WCAG leaves disabled controls out
            let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity; if (op < .99) continue;
            const cs = getComputedStyle(el), fg = rgb(cs.color); if (!fg || fg.a < .3) continue;
            const px = parseFloat(cs.fontSize), large = px >= 24 || (+cs.fontWeight >= 700 && px >= 18.66);
            const rg = document.createRange(); rg.selectNodeContents(n);
            for (const r0 of rg.getClientRects()) { const r = clip(el, r0); if (r.height < r0.height * .6 || r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || !onTop(el, r)) continue;
              out.push({ x: Math.max(0, r.left + 1), y: Math.max(0, r.top + 1), w: Math.min(innerWidth, r.right - 1) - Math.max(0, r.left + 1), h: Math.min(innerHeight, r.bottom - 1) - Math.max(0, r.top + 1), fg, large, label: (el.className && String(el.className).split(' ')[0] || el.tagName.toLowerCase()) + ' "' + t.slice(0, 24) + '"' }); }
          }
          pe.remove();
          const s = document.createElement('style'); s.id = 'hidewords'; s.textContent = '#app *,#app *::before,#app *::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}';
          document.head.appendChild(s); return out; });
        await pg.waitForTimeout(60);
        const shot = await pg.screenshot();
        const faint = await pg.evaluate(async ([b64, words, dbg]) => {
          document.getElementById('hidewords').remove();
          const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
          const k = img.width / innerWidth, cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
          const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
          const f = (v) => (v /= 255) <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4), lum = (r, g, b) => .2126 * f(r) + .7152 * f(g) + .0722 * f(b);
          const out = [];
          for (const w of words) {
            const x0 = Math.round(w.x * k), y0 = Math.round(w.y * k), ww = Math.max(1, Math.round(w.w * k)), hh = Math.max(1, Math.round(w.h * k));
            const d = cx.getImageData(x0, y0, ww, hh).data, lf = lum(w.fg.r, w.fg.g, w.fg.b), cs = [];
            const a = w.fg.a, mixf = (c, b) => c * a + b * (1 - a);   // a see-through word colour lands on each pixel differently
            for (let i = 0; i < d.length; i += 8) { const lb = lum(d[i], d[i + 1], d[i + 2]), lw = a < 1 ? lum(mixf(w.fg.r, d[i]), mixf(w.fg.g, d[i + 1]), mixf(w.fg.b, d[i + 2])) : lf; cs.push((Math.max(lw, lb) + .05) / (Math.min(lw, lb) + .05)); }
            cs.sort((a, b) => a - b); const worst = cs[Math.floor(cs.length * .05)];
            if (worst < (w.large ? 3 : 4.5)) out.push('faint text on glass or a picture: ' + w.label + ' ' + worst.toFixed(2) + ':1' + (dbg ? ` @${Math.round(w.x)},${Math.round(w.y)} ${Math.round(w.w)}x${Math.round(w.h)}` : ''));
          }
          return out; }, [shot.toString('base64'), words, !!process.env.CHECK15_AT]);   // CHECK15_AT=1 adds where each faint word is
        for (const i of new Set(faint)) (found[i] = found[i] || []).push(tag + '/' + st);
      }
      if (OUT) await pg.screenshot({ path: `${OUT}/${tag}${DARK ? '-dark' : ''}-${st}.png` });
    }
    if (errs.length) found['PAGE ERROR ' + errs[0]] = [tag];
    await pg.close();
  }
  const keys = Object.keys(found).sort((a, b) => found[b].length - found[a].length);
  console.log(keys.length ? keys.map((k) => found[k].length.toString().padStart(3) + '  ' + k + '   [' + found[k].slice(0, 6).join(', ') + (found[k].length > 6 ? ', …' : '') + ']').join('\n') : 'no issues');
  await b.close();
})();
