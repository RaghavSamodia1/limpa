/* Limpa Canasta — 3D table UI.
   Game flow, bots, timer, drag & drop and modals are carried over from the 2D prototype;
   the rendering layer (3D table scene, card faces, hand fan, layout) is new.
   All rules live in js/engine.js, which this file never modifies. */
(function () {
'use strict';
const E = window.LimpaEngine;
const AVATARS = ['🥞','🍳','☕','🥐','🧇','🍩','🥟','🍪','🫖','🍯'];
// a player's picture: the drawn breakfast character for their avatar (js/avatars.js), or the emoji itself
const avaArt = (a) => (window.LimpaAvatars ? window.LimpaAvatars.html(a) : esc(a || '🙂'));
const BOT_NAMES = ['Chunnu','Munnu','Tunnu','Pappu','Guddu','Bablu'];
const LEVELS = ['easy', 'smart', 'expert'], LEVEL_NAME = { easy: 'Easy', smart: 'Smart', expert: 'Expert' };
const SUIT_ORDER = { S:0, H:1, D:2, C:3, J:4 };
const app = document.getElementById('app');

/* Scene tuning: how far the table is tipped back and how strong the perspective is. */
const TILT0 = 14, TILT_MIN = 6, PERSP = 1800;    // a gentle tilt; the table flattens further as melds pile up

/* ---------------- saved settings (one look: see vault/Design System.md) ---------------- */
const store = {
  get(k) { try { return localStorage.getItem('limpa.' + k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem('limpa.' + k, v); } catch (e) {} },
};
// a small stroke icon from the set in index.html
const ic = (name, cls) => `<svg class="ic ${cls || ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

/* ---------------- sound: tiny synthesised effects, no audio files ---------------- */
const Sound = (() => {
  let ctx = null, on = store.get('sound') !== 'off';
  const ac = () => {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  const tone = (c, f, at, dur, type, vol, to) => {
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  };
  const fx = {
    draw:  (c, v) => tone(c, 520, 0, .09, 'triangle', .12 * v, 760),
    throw: (c, v) => tone(c, 240, 0, .12, 'sine', .2 * v, 110),
    place: (c, v) => { tone(c, 660, 0, .12, 'triangle', .13 * v); tone(c, 880, .07, .16, 'triangle', .12 * v); },
    error: (c, v) => tone(c, 170, 0, .22, 'sawtooth', .09 * v, 120),
    buzz:  (c, v) => { for (let i = 0; i < 4; i++) tone(c, 880, i * .22, .16, 'square', .16 * v); },
    turn:  (c, v) => { tone(c, 784, 0, .14, 'sine', .15 * v); tone(c, 1046, .1, .2, 'sine', .13 * v); },
    win:   (c, v) => [523, 659, 784, 1046].forEach((f, i) => tone(c, f, i * .13, .28, 'triangle', .16 * v)),
    lose:  (c, v) => [392, 330, 262].forEach((f, i) => tone(c, f, i * .18, .3, 'sine', .14 * v)),
  };
  return {
    get on() { return on; },
    play(name, quiet) { if (!on) return; const c = ac(); if (c && fx[name]) { try { fx[name](c, quiet ? .5 : 1); } catch (e) {} } },
    toggle() { on = !on; store.set('sound', on ? 'on' : 'off'); if (on) this.play('turn'); },
  };
})();
// Settings as list rows with a real switch (label left, switch right)
const swRow = (act, key, on, icon, label, note) => `<button class="row" data-act="${act}"${key ? ` data-key="${key}"` : ''} aria-pressed="${on ? 'true' : 'false'}">${ic(icon)}<span class="rl">${label}${note ? `<small>${note}</small>` : ''}</span><span class="sw" aria-hidden="true"></span></button>`;
const settingsRows = () => `<div class="rows">
    ${UI.screen === 'game' && UI.G && UI.G.ranked   // a ranked game gives no move help, whatever the switch says: show it as off and say why
      ? `<div class="row off" aria-disabled="true">${ic('bulb')}<span class="rl">New player help<small>Off in ranked games</small></span><span class="sw" aria-hidden="true"></span></div>`
      : swRow('setting', 'hints', setting.hints(), 'bulb', 'New player help', 'Shows a good move each turn')}
    ${UI.net ? '' : swRow('setting', 'timer', store.get('timer') !== 'off', 'timer', 'Draw timer (60 s)')}
    ${swRow('setting', 'slow', setting.slow(), 'slow', 'Slower computer moves')}
    ${swRow('sound', '', Sound.on, 'sound', 'Sound')}</div>`;

/* Appearance: Light, Dark or Automatic (the phone's own setting, the default). index.html sets it before the first frame;
   this keeps it current: the phone switching at sunset, the status bar's colour, and the table Looks' night colours. */
const Theme = (() => {
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const pref = () => { const p = store.get('theme'); return p === 'light' || p === 'dark' ? p : 'auto'; };
  const now = () => { const p = pref(); return p === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : p; };
  function apply() {
    const t = now(), doc = document.documentElement;
    if (doc.getAttribute('data-theme') !== t) doc.setAttribute('data-theme', t);
    const tc = document.querySelector('meta[name=theme-color]'), cs = document.querySelector('meta[name=color-scheme]');
    if (tc) tc.content = t === 'dark' ? '#2C1B14' : '#FFE3C4';
    if (cs) cs.content = t === 'dark' ? 'dark' : 'only light';
    const C = window.Capacitor, SB = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.StatusBar;
    if (SB) { try { Promise.resolve(SB.setStyle({ style: t === 'dark' ? 'DARK' : 'LIGHT' })).catch(() => {}); } catch (e) {} }   // DARK: light text, for a dark screen
    if (window.Shop && Shop.apply) Shop.apply();
  }
  const follow = () => { if (pref() === 'auto') { apply(); render(); } };
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', follow); else if (mq.addListener) mq.addListener(follow); }
  return { pref, now, apply, set(p) { store.set('theme', p); apply(); } };
})();
Theme.apply();
// Settings > Appearance: three choices in one row
const themeRow = () => `<div class="row themerow">${ic(Theme.now() === 'dark' ? 'moon' : 'sun')}<span class="rl">Light or dark<small>Automatic follows your phone</small></span>
  <div class="segs" role="radiogroup" aria-label="Appearance">${[['light', 'Light'], ['dark', 'Dark'], ['auto', 'Automatic']].map(([k, l]) => `<button class="seg ${Theme.pref() === k ? 'on' : ''}" role="radio" aria-checked="${Theme.pref() === k}" data-act="theme" data-key="${k}">${l}</button>`).join('')}</div></div>`;

/* Comfort settings (saved on this phone) */
const setting = {
  hints: () => store.get('hints') === 'on',                         // suggestions: off unless a new player turns them on
  timer: () => !!UI.net || store.get('timer') !== 'off',            // the 60-second draw timer (always on in online games)
  slow: () => store.get('speed') === 'slow',                        // slower computer players
};

const UI = {
  screen:'menu', lobby:null, G:null, viewer:null, cover:null, spinning:false,
  tilt:TILT0, deckSeen:[null, null], step:'meld', peek:null, peekStage:null, helpShown:false, hintKey:'', hint:null, sel:new Set(), order:{}, deadline:null, deadlineKey:null, botTimer:null,
  modal:null, shake:null, dealing:false, toasts:[], joinMsg:'', M:null,
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isRed = (c) => c.s === 'H' || c.s === 'D';

/* ---------------- card faces ----------------
   Clean, large-index faces: rank over suit in the left strip (the part that shows when cards overlap) and a big suit
   at the bottom right; aces show one large suit, court cards a framed serif letter, jokers a violet star. Cards used as
   overlapped strips on the table ('tc') show only the index and a corner suit. */
// Screen readers (Open Items 7): cards are read as words ("Queen of Hearts"), not as a letter and a suit symbol.
const SUIT_WORD = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };
const rankWord = (r) => ({ 1: 'Ace', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' }[r] || String(r));
const sayCard = (c) => (c.s === 'J' ? 'Joker' : rankWord(c.r) + ' of ' + SUIT_WORD[c.s]);
// the engine's messages name cards like 7♥: spoken as words too
const spoken = (t) => String(t)
  .replace(/(^|[^\w])(10|[2-9AJQK])([♠♥♦♣])/g, (_, b, r, x) => b + ({ A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' }[r] || r) + ' of ' + SUIT_WORD['SHDC'['♠♥♦♣'.indexOf(x)]])
  .replace(/([♠♥♦♣]) sequence/g, (_, x) => SUIT_WORD['SHDC'['♠♥♦♣'.indexOf(x)]] + ' sequence')
  .replace(/ → /g, ' to ').replace(/−/g, 'minus ');
function cardHTML(c, cls, extra, inner) {
  cls = cls || '';
  const small = /\btc\b/.test(cls);
  const attrs = (extra || '') + ' data-cid="' + c.id + '"';
  if (c.s === 'J') {   // a jester's hat (Raghav, 15 Dec 2026: "redesign the joker card"): one-colour hat and JOKER in the strip, the full-colour hat in a frame like the court cards
    const hat = `<svg class="sg" viewBox="0 0 100 100" aria-hidden="true"><use href="#s-JX"/></svg>`;
    const mid = small ? `<span class="cc">${hat}</span>` : `<span class="jface"><svg class="jx" viewBox="0 0 100 160" aria-hidden="true"><use href="#s-JK"/></svg></span>`;
    return `<div class="card joker ${cls}" ${attrs}${/aria-label=/.test(attrs) ? '' : ' role="img" aria-label="Joker"'}><span class="cr">${hat}</span><span class="jkl">JOKER</span>${mid}${inner || ''}</div>`;
  }
  const sym = suitSvg(c.s), kind = small ? '' : c.r === 1 ? 'has-ace' : c.r >= 11 ? 'court' : '';
  const label = /aria-label=/.test(attrs) ? '' : ` role="img" aria-label="${sayCard(c)}"`;
  const body = small ? '' : c.r === 1 ? `<span class="ace">${sym}</span>` : c.r >= 11 ? `<span class="face"><b>${E.rankTxt(c.r)}</b><i>${sym}</i></span>` : '';
  return `<div class="card ${isRed(c) ? 'red' : ''} ${c.r === 10 ? 'ten' : ''} ${kind} ${cls}" ${attrs}${label}><span class="cr">${E.rankTxt(c.r)}</span><span class="cs">${sym}</span>${body}<span class="cc">${sym}</span>${inner || ''}</div>`;
}
// Suits are drawn (sprite in index.html), not typed: the suit characters come from each phone's own font, where the heart is far wider than the spade
const suitSvg = (s) => `<svg class="sg" viewBox="0 0 100 100" aria-hidden="true"><use href="#s-${s}"/></svg>`;
// points with card points on can end in a half: 212.5 shows as 212½ (and 0.5 as ½)
const ptsTxt = (n) => { const a = Math.abs(n), w = Math.floor(a); return (n < 0 ? '-' : '') + (a - w ? (w || '') + '½' : w); };

// Each team has a suit as its emblem: Bhujia the diamond (sharp, spicy), Kachori the club (round, puffed)
const teamSuit = (t) => `<span class="tsuit t${t}" aria-hidden="true">${suitSvg('DC'[t])}</span>`;
function genId() { let s=''; for (let i=0;i<6;i++) s+=Math.floor(Math.random()*10); return s; }
function humans() { return UI.G ? UI.G.seats.map((s,i)=>s.bot?null:i).filter((i)=>i!==null) : []; }
// usage counts (js/metrics.js): what kind of game this is, and each game's end counted once
const count = (name, key) => { if (window.Metrics) Metrics.count(name, key); };
const gameMode = () => (UI.net ? (isHost() ? 'host' : 'guest') : humans().length > 1 ? 'pass' : 'computer');
const counted = new Set();
function countEnd(G) {
  const k = (G.gameId || 'g') + '-' + (G.startedAt || 0); if (counted.has(k)) return; counted.add(k);
  const lv = (UI.lobby && UI.lobby.level) || 'mixed', w = G.result && G.result.winner;
  count('game_end', gameMode() + '.' + lv + '.' + (gameMode() === 'pass' ? 'done' : w === null || w === undefined ? 'draw' : w === E.teamOf(UI.viewer) ? 'win' : 'loss'));
  const m = (Date.now() - (G.startedAt || Date.now())) / 60000;
  if (G.startedAt) count('game_minutes', m < 5 ? '<5' : m < 10 ? '5-10' : m < 20 ? '10-20' : m < 30 ? '20-30' : m < 45 ? '30-45' : '45+');
  if (window.Social && Social.gameDone) Social.gameDone(gameMode() !== 'pass' && w !== null && w !== undefined && w === E.teamOf(UI.viewer));   // the sign-in and rating asks
}
const countStart = () => count('game_start', gameMode() + '.' + ((UI.lobby && UI.lobby.level) || 'mixed') + '.' + (UI.G && UI.G.ranked ? 'ranked' : 'practice'));
function toast(text, kind) {
  const ms = Math.max(kind === 'err' ? 4000 : 2400, 1200 + String(text).length * 45);   // a longer message stays up longer
  const drop = (id) => { UI.toasts = UI.toasts.filter((t) => t.id !== id); drawToasts(); };
  const same = UI.toasts.find((t) => t.text === text);
  if (same) { clearTimeout(same.timer); same.timer = setTimeout(() => drop(same.id), ms); return; }   // the same message again (a second tap): keep it up, don't stack a copy
  const t = { id: Math.random(), text, kind };
  UI.toasts.push(t);
  if (UI.toasts.length > 2) clearTimeout(UI.toasts.shift().timer);
  drawToasts();
  t.timer = setTimeout(() => drop(t.id), ms);
}
// Messages keep their own element across redraws (a redraw used to rebuild them, so each one popped in again on every move)
function drawToasts() {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('aria-live','polite'); app.appendChild(el); }
  const want = new Set(UI.toasts.map((t) => String(t.id)));
  [...el.children].forEach((d) => {
    if (want.has(d.dataset.id) || d.dataset.out) return;
    d.dataset.out = '1';
    const a = d.animate ? d.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(6px)' }], { duration: 160, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' }) : null;
    if (a) a.finished.then(() => d.remove(), () => d.remove()); else d.remove();
  });
  UI.toasts.forEach((t) => {
    if (el.querySelector(`[data-id="${t.id}"]`)) return;
    const d = document.createElement('div'); d.dataset.id = String(t.id); if (t.kind) d.className = t.kind; d.textContent = t.text; el.appendChild(d);
    if (d.animate && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) d.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.23,1,.32,1)' });   // once, when it appears
  });
}

/* ---------------- lobby & game flow ---------------- */
// House rules (22 Dec 2026): the last ones used on this phone are kept for the next game
const savedRules = () => E.makeRules(readJSON('rules') || {});
const botSeat = (i) => ({ name: BOT_NAMES[i - 1] || 'Computer', avatar: AVATARS[i % AVATARS.length], bot: true });
function newLobby() {
  const rules = savedRules();
  return fitSeats({
    gameId: genId(), teamNames: ['Bhujia','Kachori'], level: (['easy', 'smart', 'expert'].includes(store.get('level')) ? store.get('level') : 'expert'), ranked: store.get('ranked') !== 'off', rules,
    seats: [{ name:(store.get('name') || 'You').slice(0, 14), avatar:profile().avatar, bot:false }],
  });
}
// 4 or 6 seats as the rules say: new seats go to the computer; when seats go, the last ones leave
function fitSeats(L) {
  const n = E.makeRules(L.rules).players;
  while (L.seats.length < n) L.seats.push(botSeat(L.seats.length));
  L.seats.length = n;
  return L;
}

function startGame() {
  const L = UI.lobby;
  stopBot(); dropLocal('Your unfinished ranked game counted as a loss');   // a game saved on this phone and never picked up again
  UI.G = E.createGame({ gameId:L.gameId, teamNames:L.teamNames, rules:L.rules, seats:L.seats.map((s)=>({...s, level:L.level})) });
  UI.G.startedAt = Date.now();                 // with gameId: names this game for the rating server
  UI.G.ranked = isRanked(L, false);            // ranked: rated, no move help. Practice: neither
  saveLocal(); countStart();
  UI.screen = 'game'; UI.tilt = TILT0; UI.sel.clear(); UI.order = {}; UI.modal = null; UI.cover = null;
  UI.deadline = null; UI.deadlineKey = null; resetDeckSeen();
  const hs = humans(); UI.viewer = hs.length ? hs[0] : 0;
  UI.dealing = true; UI.spinning = true;
  render();
  setTimeout(() => { UI.dealing = false; }, 1600);
  const G = UI.G; setTimeout(() => runSpinner(G), 900);
}

/* A game on this phone outlives the app (Open Items 15). iOS and Android close a home-screen app that sits in the
   background, and that used to end the game with nothing sent, so a ranked game you were losing could be dropped by
   closing the app. Now it is saved after every move and opens again where it was (the same cards, so closing the app
   can't re-deal either). It ends as if you had quit, a loss when ranked, only if another game is started on this
   phone instead, or it is left for a day. */
const LOCAL_MS = 24 * 3600 * 1000;
function saveLocal() {
  const G = UI.G; if (UI.net || !G) return;
  store.set('local', G.phase === 'over' ? '' : JSON.stringify({ G, lobby: UI.lobby, viewer: UI.viewer, at: Date.now() }));
}
const savedLocal = () => { const s = readJSON('local'); return s && s.G && s.G.v === 1 && Array.isArray(s.G.seats) && [4, 6].includes(s.G.seats.length) && s.G.phase !== 'over' ? s : null; };
const localFresh = (s) => Date.now() - (s.at || 0) < LOCAL_MS;
function dropLocal(why) {                     // the saved game is over for good; a ranked one counts as a loss
  const s = savedLocal(); store.set('local', '');
  if (s && window.Social) Social.forfeit(s.G, s.viewer | 0, why);
}
function resumeLocal(s) {
  stopBot();
  UI.G = s.G; UI.lobby = s.lobby || UI.lobby; UI.viewer = s.viewer | 0;
  UI.screen = 'game'; UI.tilt = TILT0; UI.sel.clear(); UI.order = {}; UI.modal = null; UI.cover = null;
  UI.deadline = null; UI.deadlineKey = null; UI.dealing = false; UI.spinning = false; resetDeckSeen();
  if (humans().length > 1 && !UI.G.seats[UI.G.turn].bot) UI.cover = UI.G.turn;   // passing the phone: its next player taps in first
  count('game_resume', ''); onTurnChange();
}

// Picks who starts. Stops if the game is left (Quit, New deal) while it runs: it used to carry on with no game and crash.
function runSpinner(G) {
  const gone = () => { if (UI.G === G) return false; if (!UI.G) UI.spinning = false; return true; };
  if (!G || gone()) return;
  let i = 0, ticks = 0;
  const total = 14 + G.turn;
  UI.modal = { type:'spin', seat:0 }; render();
  const iv = setInterval(() => {
    if (gone()) { clearInterval(iv); return; }
    if (!UI.modal || UI.modal.type !== 'spin') UI.modal = { type:'spin', seat:0 };
    ticks++; i = (i + 1) % G.seats.length; UI.modal.seat = i;
    if (ticks >= total) { clearInterval(iv); UI.modal.seat = G.turn; UI.modal.done = true; render();
      setTimeout(() => { if (gone()) return; UI.modal = null; UI.spinning = false; onTurnChange(); render(); }, 1100);
      return; }
    render();
  }, 110);
}

// The table, spoken (Open Items 7): each move and whose turn it is, read once by a screen reader. The live region sits
// outside #app, so redraws never touch it; lines said in the same moment are read together. Toasts already read the
// big news (a meld completed, someone went out), so only the plain moves come through here.
const SR = { el: null, buf: [], t: null };
function announce(text) {
  if (!text) return;
  if (!SR.el) { SR.el = document.createElement('div'); SR.el.className = 'sr-only'; SR.el.id = 'srsay'; SR.el.setAttribute('aria-live', 'polite'); SR.el.setAttribute('aria-atomic', 'true'); document.body.appendChild(SR.el); }
  SR.buf.push(spoken(text)); clearTimeout(SR.t);
  SR.t = setTimeout(() => { const say = SR.buf.join(' '); SR.buf = []; SR.el.textContent = ''; setTimeout(() => { SR.el.textContent = say; }, 30); }, 60);
}
function tellMove(events, seat, type) {
  const G = UI.G; if (!G) return;
  const quiet = seat !== UI.viewer;
  const bits = (events || []).filter((e) => e.kind === 'info' && !(quiet && /picked up|returned the pile/.test(e.text)) && !(!quiet && type === 'draw')).map((e) => e.text);
  if (!quiet && type === 'draw') { const c = G.lastDrawn && G.seats[UI.viewer].hand.find((x) => x.id === G.lastDrawn); bits.push(c ? 'You drew the ' + sayCard(c) + '.' : 'You drew a card.'); }
  announce(bits.join(' '));
}
function onTurnChange() {
  const G = UI.G; if (!G) return;
  UI.sel.clear(); UI.step = 'meld'; UI.helpShown = false; UI.hintKey = '';
  if (G.phase !== 'over') announce(G.turn === UI.viewer || (!UI.net && !G.seats[G.turn].bot && humans().length <= 1) ? 'Your turn: draw a card or take the pile.' : G.seats[G.turn].name + "'s turn.");
  if (UI.net) {                                   // online: everyone keeps their own seat, nobody passes a phone
    if (G.phase === 'over') { UI.modal = { type:'results' }; UI.deadline = null; countEnd(G); return; }
    if (G.turn === UI.viewer) { Sound.play('turn'); if (navigator.vibrate) { try { navigator.vibrate(40); } catch (e) {} } }
    armTimer();
    if (isHost()) scheduleBot();
    return;
  }
  if (G.phase === 'over') { UI.modal = { type:'results' }; UI.deadline = null; countEnd(G); return; }
  const hs = humans(); const cur = G.turn;
  if (!G.seats[cur].bot) {
    if (hs.length > 1 && UI.viewer !== cur) UI.cover = cur;
    else UI.viewer = cur;
    if (UI.cover === null) { Sound.play('turn'); if (navigator.vibrate) { try { navigator.vibrate(40); } catch (e) {} } }
  }
  armTimer();
  scheduleBot();
}

function armTimer() {
  const G = UI.G;
  if (!G || G.phase !== 'draw' || G.seats[G.turn].bot || UI.cover !== null || UI.spinning) return;
  if (!setting.timer()) { UI.deadline = null; return; }     // relaxed mode: no timer
  if (UI.net && G.turn !== UI.viewer) return;       // online: only your own turn has your timer
  const key = G.turnNo + '-' + (G.pileRefused ? 1 : 0);
  if (UI.deadlineKey === key) return;
  UI.deadlineKey = key; UI.deadline = Date.now() + E.CFG.drawSeconds * 1000;
}

/* Computer players think in background threads (bot-worker.js) when the page comes from the web, so the Expert can
   take its time without freezing anything. With several processor cores it thinks on a few threads at once: one thread
   lists the plans worth comparing, all of them play those plans out on their own imagined deals, and the totals are
   pooled, so the same thinking time covers several times as many deals. Opened as a local file, or if the browser
   refuses the threads, they think here with the engine's shorter default. */
const BOT_THINK_MS = 1200;     // per whole-turn plan; the pile-or-draw choice gets 60% of this
const BOT_THREADS = Math.max(1, Math.min(4, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2) - 1));
const Brain = (() => {
  let pool = [], seq = 0, started = false; const waiting = new Map();
  const fail = () => { pool = []; const cbs = [...waiting.values()]; waiting.clear(); cbs.forEach((cb) => cb(null)); };
  const start = () => { if (started) return; started = true;   // the threads start with the first computer move, not with the page
    try {
      if (typeof Worker === 'function' && /^https?:$/.test(location.protocol)) {
        for (let i = 0; i < BOT_THREADS; i++) {
          const w = new Worker('js/bot-worker.js');
          w.onmessage = (e) => { const cb = waiting.get(e.data.id); waiting.delete(e.data.id); if (cb) cb(e.data); };
          w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); fail(); };
          pool.push(w);
        }
      }
    } catch (e) { pool = []; }
  };
  const ask = (w, msg, cb) => { const id = ++seq; waiting.set(id, cb); try { w.postMessage(Object.assign({ id, thinkMs: BOT_THINK_MS }, msg)); } catch (e) { waiting.delete(id); cb(null); } };
  const local = (G, seat, done) => { let action = null; try { action = E.botNextAction(G, seat); } catch (e) {} done({ action, plan: G.finishPlan }); };
  return {
    threads: () => (start(), pool.length),
    think(G, seat, done) {
      start();
      if (!pool.length) return local(G, seat, done);
      if (pool.length === 1) return ask(pool[0], { op: 'think', state: G, seat }, (r) => done(r && !r.failed ? r : null));
      ask(pool[0], { op: 'prepare', state: G, seat }, (r) => {
        if (!r || r.failed) return done(null);
        if (!r.search) return done({ action: r.action, plan: r.plan });
        const { kind, lines, ms } = r.search, stats = []; let left = pool.length;
        pool.forEach((w) => ask(w, { op: 'run', state: G, seat, lines, ms }, (x) => {
          if (x && x.stats) stats.push(x.stats);
          if (--left) return;
          if (!stats.length) return done(null);
          const best = lines[E.pickLine(stats)];
          done({ action: best[0], plan: kind === 'plan' ? { turn: G.turnNo, seat, steps: best.slice(1) } : undefined });
        }));
      });
    },
  };
})();
// Game records were retired on 13 Dec 2026: older versions kept them on the phone, so clear them out
['games', 'recording', 'gamesToSend', 'records', 'device'].forEach((k) => { try { localStorage.removeItem('limpa.' + k); } catch (e) {} });
function stopBot() { clearTimeout(UI.botTimer); UI.botTimer = null; UI.botJob = null; }   // cancels a pending computer move, thinking or not
function scheduleBot() {
  const G = UI.G;
  if (!G || G.phase === 'over' || UI.botTimer || UI.botJob || UI.spinning || isGuest()) return;   // only the host (or a local game) plays for computers
  if (!G.seats[G.turn].bot) return;
  const seat = G.turn, turnNo = G.turnNo, phase = G.phase, n = G.seats[seat].hand.length;
  const job = UI.botJob = { result: null, waited: false };
  // the move is played once the computer has finished thinking and the usual pause has passed, whichever is later
  const go = () => {
    if (UI.botJob !== job || !job.result || !job.waited) return;
    UI.botJob = null;
    if (UI.G !== G || G.phase === 'over' || G.turn !== seat || G.turnNo !== turnNo || G.phase !== phase || G.seats[seat].hand.length !== n || !G.seats[seat].bot) { scheduleBot(); return; }
    if (job.result.plan !== undefined) G.finishPlan = job.result.plan || undefined;
    let a = job.result.action;
    if (!a) { try { a = E.botNextAction(G, seat); } catch (e) { a = null; } }      // the background thread failed: think here
    let r = a ? E.apply(G, seat, a) : { ok: false };
    if (!r.ok) { a = { type: G.phase === 'draw' ? 'timeout' : 'discard', cardId: G.seats[seat].hand[0] && G.seats[seat].hand[0].id }; r = E.apply(G, seat, a); }
    after(r, seat, turnNo, a && a.type);
  };
  // a computer waits for your card to land and the table to settle before it moves (it used to draw mid-switch)
  const wait = () => { const left = (UI.viewSettle || 0) - performance.now(); if (left > 0 && UI.botDelay === undefined) { UI.botTimer = setTimeout(wait, left); return; } UI.botTimer = null; job.waited = true; go(); };
  UI.botTimer = setTimeout(wait, UI.botDelay !== undefined ? UI.botDelay : setting.slow() ? 1400 : 560);
  Brain.think(G, seat, (res) => { job.result = res || { action: null }; go(); });
}

function act(action, quiet) {
  if (isGuest()) return guestAct(action, quiet);
  const G = UI.G; const seat = UI.net ? UI.viewer : G.turn;
  const prevTurn = G.turnNo;
  const r = E.apply(G, seat, action);
  if (!r.ok) { Sound.play('error'); if (!quiet) toast(r.error, 'err'); return r; }
  if (action.type === 'draw' || action.type === 'pickup') { UI.deadline = null; UI.step = 'meld'; }
  if (action.type === 'pickup') UI.sel = new Set([G.mustUse]);
  else UI.sel.clear();
  UI.helpShown = false;
  after(r, seat, prevTurn, action.type);
  return r;
}

function addToMeld(meldId, cardIds, wildPos, confirmImpure) {
  const action = { type:'addToMeld', meldId, cardIds: withMust(cardIds), wildPos, confirmImpure };
  const r = act(action, true);
  if (r.ok) return r;
  if (r.code === 'confirmImpure') { UI.modal = { type:'confirmImpure', action }; render(); return r; }
  Sound.play('error'); toast(r.error, 'err'); UI.shake = '#meld-' + meldId; mustTip(); render();
  return r;
}
// While a picked-up top card still has to be used, it is part of every meld you make (it can't be left out by mistake).
function withMust(ids) {
  const G = UI.G, m = G && G.mustUse;
  if (!m || G.phase !== 'play' || G.turn !== UI.viewer || ids.includes(m) || !G.seats[UI.viewer].hand.some((c) => c.id === m)) return ids;
  return [m].concat(ids);
}
// After a refused move while the top card is waiting, light up a move that does work (or Return).
function mustTip() { const G = UI.G; if (G && G.mustUse && G.turn === UI.viewer && !G.ranked) UI.helpShown = true; }

function after(r, seat, prevTurnNo, actType) {
  afterLocal(r, seat, prevTurnNo, actType);
  if (isHost()) publishState({ seat, type: actType }, r.events);
}
function afterLocal(r, seat, prevTurnNo, actType) {
  const G = UI.G;
  saveLocal();
  (r.events || []).forEach((e) => { if (e.kind === 'good' || e.kind === 'bad' || e.kind === 'warn') toast(e.text, e.kind === 'bad' ? 'err' : 'good'); });
  UI.actor = { seat, type: actType };
  if (seat === UI.viewer) guideDid(actType);
  tellMove(r.events, seat, actType);
  const quiet = seat !== UI.viewer;
  Sound.play(actType === 'draw' || actType === 'pickup' || actType === 'timeout' ? 'draw' : actType === 'discard' ? 'throw' : actType === 'newMeld' || actType === 'addToMeld' ? 'place' : '', quiet);
  (r.events || []).forEach((e) => { if (quiet && e.kind === 'info' && /picked up|returned the pile/.test(e.text)) toast(e.text); });
  if (G.phase === 'over') { UI.modal = { type:'results' }; UI.deadline = null; countEnd(G); Sound.play(G.result.winner === E.teamOf(UI.viewer) ? 'win' : G.result.winner === null ? 'turn' : 'lose'); render(); return; }
  checkDeckReminder(r.events);
  if (G.turn !== seat || G.turnNo !== (prevTurnNo || G.turnNo)) onTurnChange();
  else { armTimer(); scheduleBot(); }
  render();
}

// Draw-timer countdown: updates the chip and the ring around your avatar without re-rendering.
setInterval(() => {
  const G = UI.G;
  if (!G || UI.screen !== 'game' || !UI.deadline || G.phase !== 'draw' || UI.cover !== null) return;
  if (UI.net && G.turn !== UI.viewer) return;
  if (UI.guideId && !UI.net && G.turn === UI.viewer) UI.deadline = Date.now() + E.CFG.drawSeconds * 1000;   // a first-game tip is up: no rush
  const ms = Math.max(0, UI.deadline - Date.now());
  const left = Math.ceil(ms / 1000);
  const el = document.getElementById('timer');
  if (el) { el.textContent = '⏱ ' + left + 's'; el.classList.toggle('low', left <= 10); }
  const ring = document.getElementById('myRing');
  if (ring) ring.style.setProperty('--ringbg', ringBg(ms / (E.CFG.drawSeconds * 1000), left <= 10));
  if (left <= 0) {
    UI.deadline = null;
    toast("Time's up: a card was drawn and thrown for you.", 'err');
    if (isGuest()) { guestSend({ t:'act', action:{ type:'timeout' } }); return; }
    const seat = G.turn; const r = E.apply(G, seat, { type:'timeout' });
    after(r, seat, -1, 'timeout');
  }
}, 250);
const ringBg = (p, low) => `conic-gradient(${low ? 'var(--bad)' : 'var(--accent)'} ${(p * 360).toFixed(1)}deg,var(--line-2) 0)`;

/* ---------------- online rooms ----------------
   Host: runs the rules and the computer players, checks every move, and sends each guest a copy of the game
   with only that guest's own hand in it. Guest: shows what it is sent and forwards moves to the host. */
const NETCFG = { awayMs: 180000, heartbeatMs: 8000, deadMs: 30000, rejoinTries: 60, joinWaitMs: 180000 };
const ROOM_RE = /^[0-9]{6}$/;
const isHost = () => !!UI.net && UI.net.role === 'host';
const isGuest = () => !!UI.net && UI.net.role === 'guest';
const newToken = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const profile = () => ({ name: (store.get('name') || 'Player').slice(0, 14), avatar: store.get('avatar') || '🥞' });
// links people send each other always point at the public game: inside the store apps the page lives at capacitor://localhost
const SITE = 'https://raghavsamodia1.github.io/limpa/';
const siteBase = () => (/^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? location.href.split('#')[0].split('?')[0] : SITE);
const roomLink = (code) => siteBase() + '#room=' + code;
const shareText = (code) => `Join my game of Limpa Canasta! Room code: ${code}\n${roomLink(code)}`;
const normCode = (v) => String(v || '').replace(/[^0-9]/g, '').slice(0, 6);
const readJSON = (k) => { try { return JSON.parse(store.get(k)); } catch (e) { return null; } };
const fresh = (x) => x && Date.now() - (x.at || 0) < 8 * 3600 * 1000;

let wakeLock = null;
async function keepAwake() { try { if (navigator.wakeLock && document.visibilityState === 'visible' && UI.net) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (UI.net) keepAwake(); });

// your account id, sent to the room so each phone can report the game for ratings (js/account.js); null when signed out
const UID_RE = /^[0-9a-f-]{36}$/;
const myUid = () => (window.Account && Account.state === 'in' && Account.session && UID_RE.test(Account.session.uid || '') ? Account.session.uid : null);
function publicLobby() {
  const L = UI.lobby;
  return { code: UI.net.code, teamNames: L.teamNames, level: L.level, ranked: !!L.ranked, rules: E.makeRules(L.rules), started: !!UI.G, seats: L.seats.map((s, i) => ({ name: s.name, avatar: s.avatar, bot: !!s.bot, joined: !!s.joined, uid: s.bot ? null : i === 0 ? myUid() : s.uid || null })) };
}
function broadcastLobby() {
  const N = UI.net; if (!isHost()) return;
  const lobby = publicLobby();
  Object.keys(N.peers).forEach((k) => N.tr.send(k, { t: 'lobby', lobby }));
  persistHost();
}
function persistHost() {
  const N = UI.net; if (!isHost()) return;
  store.set('host', JSON.stringify({ code: N.code, G: UI.G, lobby: UI.lobby, tokens: N.tokens, at: Date.now() }));
}

// the Join screen gets the online code, the relay logins and a place on the room server ready while the code is typed
// Settings shows how the last join went, so a slow join on a real phone can be reported with the reason
function netNote() {
  const j = readJSON('lastJoin'); if (!j || !(j.ms >= 0)) return '';
  return `Last online join: ${(j.ms / 1000).toFixed(1)} s, ${j.via === 'relay' ? 'through the relay' : 'direct'}`;
}
function warmNet() { try { if (window.LimpaNet) LimpaNet.warm(); } catch (e) {} }
// the online code loads on first use, with fresh relay logins (see js/net.js); a second tap while it loads does nothing
function loadNet(then, failed) {
  if (UI.netLoading) return; UI.netLoading = true;
  LimpaNet.prepare().then(() => { UI.netLoading = false; then(); }, () => { UI.netLoading = false; failed(); });
}
/* ----- host ----- */
function createRoom(resume, ready) {
  if (!window.LimpaNet) { toast('Online rooms could not load. Reload the page and try again.', 'err'); return; }
  if (!ready) return loadNet(() => createRoom(resume, true), () => toast('Online rooms could not load. Check your connection and try again.', 'err'));
  const pf = profile();
  if (!resume) count('room_host', '');
  const L = resume ? resume.lobby : {
    gameId: genId(), teamNames: ['Bhujia', 'Kachori'], level: (['easy', 'smart', 'expert'].includes(store.get('level')) ? store.get('level') : 'expert'), ranked: store.get('ranked') !== 'off', rules: savedRules(),
    seats: [
      { name: pf.name, avatar: pf.avatar, bot: false, joined: true },
      botSeat(1),
      { name: 'Open seat', avatar: '🍽️', bot: false, joined: false },
      botSeat(3),
    ],
  };
  if (!resume) fitSeats(L);
  UI.lobby = L;
  const N = UI.net = { role: 'host', code: L.gameId, status: 'connecting', error: '', peers: {}, last: {}, seq: 0, tokens: resume ? resume.tokens : L.seats.map(() => null) };
  if (resume && resume.G) {                       // picking a game back up after the page was closed or reloaded
    UI.G = resume.G; UI.viewer = 0; resetDeckSeen(); UI.screen = 'game'; UI.tilt = TILT0; UI.order = {}; UI.sel.clear(); UI.modal = null;
    UI.G.seats.forEach((st, i) => { if (i > 0 && !st.bot) st.away = Date.now(); });
    UI.deadline = null; UI.deadlineKey = null; UI.dealing = false; UI.spinning = false;
    onTurnChange();
  } else { UI.G = null; UI.screen = 'room'; }
  N.tr = LimpaNet.host(L.gameId, {
    onOpen() { N.status = 'ready'; N.error = ''; persistHost(); render(); },
    onMessage: hostMessage, onGone: hostGone,
    onError(kind) {
      N.status = 'error';
      N.error = kind === 'unavailable-id' ? 'That room code is already in use. Close this room and make a new one.' : "Can't reach the room server. Check your internet connection, then tap Try again.";
      render();
    },
    onLost() { N.status = 'error'; N.error = 'The connection to the room server was lost. Tap Try again.'; render(); },
  });
  N.timer = setInterval(hostWatch, 3000);
  keepAwake(); render();
}

function hostMessage(key, msg) {
  const N = UI.net; if (!isHost() || !msg || typeof msg !== 'object') return;
  N.last[key] = Date.now();
  if (msg.t === 'hello') return hostHello(key, msg);
  const seat = N.peers[key]; if (seat === undefined) return;          // say hello first
  if (msg.t === 'ping') { N.tr.send(key, { t: 'pong' }); return; }
  if (msg.t === 'profile') {
    const nm = String(msg.name || '').slice(0, 14) || 'Player', av = String(msg.avatar || '').slice(0, 4) || '🥞';
    Object.assign(UI.lobby.seats[seat], { name: nm, avatar: av });
    if ('uid' in msg && !UI.G) UI.lobby.seats[seat].uid = UID_RE.test(msg.uid || '') ? msg.uid : null;   // signed in (or out) while waiting
    if (UI.G) { UI.G.seats[seat].name = nm; UI.G.seats[seat].avatar = av; publishState({ seat: -1, type: 'presence' }, []); } else broadcastLobby();
    render(); return;
  }
  if (msg.t === 'leave') { hostDropSeat(seat, key, true); return; }
  if (msg.t === 'buzz') { hostBuzz(seat, +msg.to); return; }
  if (msg.t === 'act') {
    const G = UI.G; if (!G || G.phase === 'over' || !msg.action || typeof msg.action.type !== 'string') { N.tr.send(key, { t: 'reject', error: 'The game is not running.' }); return; }
    const prev = G.turnNo, r = E.apply(G, seat, msg.action);
    if (!r.ok) { N.tr.send(key, { t: 'reject', error: r.error, code: r.code }); return; }
    after(r, seat, prev, msg.action.type);
  }
}
function hostBuzz(from, to) {
  const N = UI.net, G = UI.G; if (!isHost() || !G || !(to >= 0 && to < G.seats.length) || to === from || G.seats[to].bot) return;
  const now = Date.now(); if (now - (N.lastBuzz || 0) < 4000) return; N.lastBuzz = now;
  const name = G.seats[from].name;
  if (to === 0) { ringBuzz(name); return; }
  const k = Object.keys(N.peers).find((x) => N.peers[x] === to); if (k) N.tr.send(k, { t: 'buzz', name });
}
function ringBuzz(name) {
  Sound.play('buzz'); if (navigator.vibrate) { try { navigator.vibrate([200, 100, 200, 100, 300]); } catch (e) {} }
  toast('🔔 ' + name + ' is waiting for you!', 'good');
}
function hostHello(key, m) {
  const N = UI.net, L = UI.lobby, G = UI.G;
  const name = String(m.name || 'Player').slice(0, 14) || 'Player', avatar = String(m.avatar || '🥞').slice(0, 4);
  let seat = m.token ? N.tokens.indexOf(m.token) : -1;
  if (seat < 1) {
    seat = -1;
    if (G) { N.tr.send(key, { t: 'full', reason: 'started' }); return; }
    seat = L.seats.findIndex((s, i) => i > 0 && !s.bot && !s.joined);
    if (seat < 0) { N.tr.send(key, { t: 'full', reason: 'full' }); return; }
    N.tokens[seat] = newToken();
  }
  Object.keys(N.peers).forEach((k) => { if (N.peers[k] === seat && k !== key) { N.tr.drop(k); delete N.peers[k]; } });
  N.peers[key] = seat;
  Object.assign(L.seats[seat], { name, avatar, joined: true, bot: false, uid: UID_RE.test(m.uid || '') ? m.uid : null });
  N.tr.send(key, { t: 'welcome', seat, token: N.tokens[seat], code: N.code, lobby: publicLobby() });
  if (G) {
    const st = G.seats[seat]; const was = st.away || st.takenOver;
    Object.assign(st, { name, avatar, bot: false, away: null, takenOver: false });
    if (was) toast(name + ' is back', 'good');
    publishState({ seat: -1, type: 'presence' }, []);
    if (G.turn !== UI.viewer) { stopBot(); }
  } else { toast(name + ' joined', 'good'); broadcastLobby(); }
  Sound.play('turn', true); render();
}
function hostGone(key) {
  const N = UI.net; if (!isHost()) return;
  const seat = N.peers[key]; delete N.peers[key]; if (seat === undefined) return;
  hostDropSeat(seat, key, false);
}
// A guest left on purpose (leave) or the connection died (not on purpose).
function hostDropSeat(seat, key, onPurpose) {
  const N = UI.net, L = UI.lobby, G = UI.G; N.tr.drop(key); delete N.peers[key];
  const name = L.seats[seat].name;
  if (!G) { Object.assign(L.seats[seat], { name: 'Open seat', avatar: '🍽️', joined: false }); N.tokens[seat] = null; toast(name + ' left', 'err'); broadcastLobby(); render(); return; }
  const st = G.seats[seat];
  if (onPurpose) { Object.assign(st, { bot: true, takenOver: true, away: null, level: 'smart' }); N.tokens[seat] = null; toast(name + ' left. The computer takes their seat.', 'err'); scheduleBot(); }
  else { st.away = Date.now(); toast(name + ' lost connection. Waiting for them…', 'err'); }
  publishState({ seat: -1, type: 'presence' }, []); render();
}
// Every few seconds: drop silent guests, and hand an away player's seat to the computer after three minutes.
function hostWatch() {
  const N = UI.net; if (!isHost()) return;
  Object.keys(N.peers).forEach((k) => { if (Date.now() - (N.last[k] || 0) > NETCFG.deadMs) { const seat = N.peers[k]; delete N.peers[k]; N.tr.drop(k); if (seat !== undefined) hostDropSeat(seat, k, false); } });
  const G = UI.G; if (!G || G.phase === 'over') return;
  let changed = false;
  G.seats.forEach((st) => {
    if (st.away && !st.bot && Date.now() - st.away > NETCFG.awayMs) {
      Object.assign(st, { bot: true, takenOver: true, away: null, level: 'smart' }); changed = true;
      toast(st.name + ' has been away for 3 minutes. The computer is playing for them until they return.', 'err');
    }
  });
  if (changed) { publishState({ seat: -1, type: 'presence' }, []); scheduleBot(); render(); }
}
function publishState(actor, events) {
  const N = UI.net, G = UI.G; if (!isHost() || !G) return;
  const evs = (events || []).map((e) => ({ text: e.text, kind: e.kind }));
  Object.keys(N.peers).forEach((k) => {
    const seat = N.peers[k];
    N.tr.send(k, { t: 'state', seat, state: E.redact(G, seat), actor, events: evs, n: ++N.seq });
  });
  persistHost();
}
function startOnlineGame() {
  const L = UI.lobby;
  if (L.seats.some((s) => !s.bot && !s.joined)) { toast('Still waiting for everyone to join.', 'err'); return; }
  stopBot();
  UI.G = E.createGame({ gameId: L.gameId, teamNames: L.teamNames, rules: L.rules, seats: L.seats.map((s) => ({ name: s.name, avatar: s.avatar, bot: !!s.bot, level: L.level })) });
  UI.G.startedAt = Date.now(); UI.G.ranked = isRanked(L, true);    // guests get this flag with the game state
  countStart();
  UI.screen = 'game'; UI.tilt = TILT0; UI.sel.clear(); UI.order = {}; UI.modal = null; UI.cover = null; UI.deadline = null; UI.deadlineKey = null;
  UI.viewer = 0; UI.spinning = false; UI.dealing = true; setTimeout(() => { UI.dealing = false; }, 1600); resetDeckSeen();
  onTurnChange(); toast(UI.G.seats[UI.G.turn].name + ' starts', 'good');
  render(); publishState({ seat: -1, type: 'start' }, []);
}

/* ----- guest ----- */
function joinRoom(code, ready) {
  if (!window.LimpaNet) { UI.joinMsg = 'Online rooms could not load. Reload the page and try again.'; render(); return; }
  if (!ready) return loadNet(() => joinRoom(code, true), () => { UI.joinMsg = 'Online rooms could not load. Check your connection and try again.'; render(); });
  const sess = readJSON('session');
  const N = UI.net = { role: 'guest', code, status: 'connecting', error: '', token: sess && sess.code === code ? sess.token : null, mySeat: sess && sess.code === code ? sess.seat : null, tries: 0, joined: false };
  UI.G = null; UI.screen = 'room'; UI.joinMsg = ''; UI.lobby = null; N.t0 = Date.now(); render();
  guestConnect(); keepAwake();
  N.tick = setInterval(() => {                               // the "Still trying 0:42" clock, without redrawing the screen
    if (N !== UI.net || N.joined) { clearInterval(N.tick); return; }
    const el = document.getElementById('joinT'); if (el) el.textContent = clock(Date.now() - N.t0);
  }, 1000);
  N.beat = setInterval(() => {
    if (!isGuest() || N !== UI.net) return;
    guestSend({ t: 'ping' });
    if (N.status === 'connected' && Date.now() - (N.lastMsg || 0) > NETCFG.deadMs) guestLost();
  }, NETCFG.heartbeatMs);
}
const clock = (ms) => { const t = Math.floor(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
// A friend who stops waiting before getting in: counted with what the screen was saying and for how long, so the
// usage counts show where joins stall (29 Dec 2026: web joins left no trace at all, success or failure).
function countGaveUp(how) {
  const N = UI.net; if (!isGuest() || N.joined || N.gaveUp) return; N.gaveUp = true;
  const t = (Date.now() - (N.t0 || Date.now())) / 1000;
  count('room_join', 'gaveup.' + (N.stage || 'start') + '.' + (t < 10 ? '0-10s' : t < 30 ? '10-30s' : t < 60 ? '30-60s' : t < 120 ? '1-2min' : '2min+') + (how ? '.' + how : ''));
}
window.addEventListener('pagehide', () => { if (isGuest() && !UI.net.joined) { countGaveUp('closed'); if (window.Metrics) Metrics.flush(true); } });
function guestConnect() {
  const N = UI.net; if (!isGuest()) return;
  if (N.tr) { try { N.tr.close(); } catch (e) {} }
  N.tr = LimpaNet.join(N.code, {
    // N.raw: the step this try is on; N.stage: what the screen says (while trying again, the reason it is waiting)
    onStage(st) { if (N === UI.net && !N.joined) { N.raw = st; if (!N.waited || st === 'linking') N.stage = st; if (UI.screen === 'room') render(); } },
    onOpen() {
      const pf = profile(); N.lastMsg = Date.now(); N.stage = 'hello'; if (UI.screen === 'room' && !N.joined) render();
      const tr = N.tr, stamp = N.lastMsg;
      const hello = () => { if (N === UI.net && N.tr === tr && tr.open && N.lastMsg === stamp) { tr.send({ t: 'hello', name: pf.name, avatar: pf.avatar, token: N.token, uid: myUid() }); setTimeout(hello, 4000); } };
      hello();
    },
    // every join is counted, also when the browser won't say which way it went (those were missed before 1.1.1)
    onRoute(via, ms) { if (N !== UI.net) return; if (via) { N.via = via; store.set('lastJoin', JSON.stringify({ via, ms, at: Date.now() })); } count('room_join', (via || 'unknown') + (N.waited ? '.after-wait' : '')); },
    onMessage: guestMessage,
    onClose() { if (N === UI.net) guestLost(); },
    onError(kind) {
      if (N !== UI.net) return;
      if (N.joined) { guestLost(); return; }
      // The host's phone drops off the room server, or stops answering, while it is away sharing the code (in WhatsApp
      // the page is paused), so a friend who taps Join at once found no room (22 Dec 2026). No web friend ever got in
      // (29 Dec 2026: 0 of 41), so the friend now keeps trying for 3 minutes, each time on a fresh connection, and the
      // screen says what it is waiting for. Only a browser without online play stops at once.
      const asked = N.raw, waited = Date.now() - (N.since = N.since || Date.now());
      if (kind !== 'browser-incompatible' && waited < (window.__limpaRoomWait || NETCFG.joinWaitMs)) {
        N.stage = kind === 'not-found' ? 'waiting' : kind === 'timeout' && asked === 'dialing' ? 'answer' : 'retry';
        N.waited = true; render(); setTimeout(() => { if (N === UI.net && !N.joined) guestConnect(); }, kind === 'not-found' ? 2500 : 800); return;
      }
      count('room_join', 'failed.' + kind + (kind === 'timeout' ? '.' + (asked || '') : ''));   // why, so the counts can tell a wrong code from a phone that didn't answer
      leaveRoom(kind === 'browser-incompatible' ? "This browser can't play online. Try Chrome or Safari, or the Limpa Canasta app."
        : kind === 'not-found' ? 'No room found with that code. Check the code, and ask the host to keep Limpa Canasta open on screen while you join.'
        : kind === 'timeout' && asked === 'dialing' ? "Found the room, but the host's phone didn't answer. Ask the host to keep Limpa open on screen, then try again."
        : "Couldn't connect to the room. Check your internet connection and try again.", true);
    },
  });
}
function guestLost() {
  const N = UI.net; if (!isGuest() || N.retry) return;
  N.status = 'lost'; render();
  N.retry = setTimeout(() => {
    N.retry = null; if (N !== UI.net) return;
    if (++N.tries > NETCFG.rejoinTries) { leaveRoom('Could not get back into the room.', true); return; }
    guestConnect(); N.retry = setTimeout(() => { N.retry = null; if (N === UI.net && N.status === 'lost') guestLost(); }, 6000);
  }, 3000);
}
function guestSend(msg) { const N = UI.net; return !!(isGuest() && N.tr && N.tr.send(msg)); }
function guestMessage(m) {
  const N = UI.net; if (!isGuest() || !m || typeof m !== 'object') return;
  N.lastMsg = Date.now();
  if (m.t === 'buzz') { ringBuzz(String(m.name || 'Someone').slice(0, 14)); return; }
  if (m.t === 'welcome') {
    N.mySeat = m.seat; N.token = m.token; N.status = 'connected'; N.joined = true; N.tries = 0; UI.lobby = lobbyFrom(m.lobby);
    store.set('session', JSON.stringify({ code: N.code, token: N.token, seat: N.mySeat, at: Date.now() }));
    if (!UI.G) UI.screen = 'room'; render();
  } else if (m.t === 'lobby') { UI.lobby = lobbyFrom(m.lobby); if (UI.screen === 'room') render(); }
  else if (m.t === 'state') applyRemote(m);
  else if (m.t === 'reject') { Sound.play('error'); toast(m.error || 'That move was not allowed.', 'err'); }
  else if (m.t === 'full') leaveRoom(m.reason === 'started' ? 'That game has already started.' : 'That room is full.', true);
  else if (m.t === 'bye') leaveRoom('The host closed the room.', true);
}
const lobbyFrom = (pl) => ({ gameId: pl.code, teamNames: pl.teamNames, level: pl.level, ranked: !!pl.ranked, rules: E.makeRules(pl.rules), seats: pl.seats });
function inflate(red, seat) {
  const dummy = (tag, n) => Array.from({ length: n }, (_, k) => ({ id: tag + k, s: '?', r: 0 }));
  const G = red;
  G.seats.forEach((p, i) => { if (i !== seat) p.hand = dummy('h' + i + '_', p.handCount || 0); });
  G.stack = dummy('s', G.stackCount || 0);
  G.teams.forEach((t, i) => { t.deck = dummy('d' + i + '_', t.deckCount || 0); });
  return G;
}
function applyRemote(m) {
  const N = UI.net, me = m.seat, first = !UI.G || UI.screen !== 'game';
  const prevTurn = UI.G ? UI.G.turnNo : -1, prevPhase = UI.G ? UI.G.phase : null;
  const G = inflate(m.state, me);
  UI.G = G; UI.viewer = me; N.mySeat = me; N.status = 'connected';
  if (first || (prevPhase === 'over' && G.phase !== 'over')) countStart();
  if (first) { resetDeckSeen(); UI.screen = 'game'; UI.tilt = TILT0; UI.sel.clear(); UI.order = {}; UI.modal = null; UI.dealing = true; UI.deadline = null; UI.deadlineKey = null; setTimeout(() => { UI.dealing = false; }, 1600); }
  else if (prevPhase === 'over' && G.phase !== 'over') { resetDeckSeen(); UI.modal = null; UI.sel.clear(); UI.order = {}; UI.dealing = true; UI.tilt = TILT0; UI.deadlineKey = null; setTimeout(() => { UI.dealing = false; }, 1600); }
  const a = m.actor || null; UI.actor = a;
  if (a && a.seat >= 0 && !first) tellMove(m.events, a.seat, a.type);
  (m.events || []).forEach((e) => { if (e.kind === 'good' || e.kind === 'bad' || e.kind === 'warn') toast(e.text, e.kind === 'bad' ? 'err' : 'good'); });
  if (a && a.seat >= 0) {
    const quiet = a.seat !== me;
    Sound.play(a.type === 'draw' || a.type === 'pickup' || a.type === 'timeout' ? 'draw' : a.type === 'discard' ? 'throw' : a.type === 'newMeld' || a.type === 'addToMeld' ? 'place' : '', quiet);
    (m.events || []).forEach((e) => { if (quiet && e.kind === 'info' && /picked up|returned the pile/.test(e.text)) toast(e.text); });
    if (a.seat === me) { UI.helpShown = false; if (a.type === 'draw' || a.type === 'pickup') { UI.deadline = null; UI.step = 'meld'; } if (a.type === 'pickup') UI.sel = new Set([G.mustUse]); else UI.sel.clear(); }
  }
  if (!first) checkDeckReminder(m.events);
  if (G.phase === 'over') {
    if (!UI.modal || UI.modal.type !== 'results') { UI.modal = { type: 'results' }; Sound.play(G.result.winner === E.teamOf(me) ? 'win' : G.result.winner === null ? 'turn' : 'lose'); if (!first && window.Social && Social.gameDone) Social.gameDone(G.result.winner === E.teamOf(me)); }
    UI.deadline = null; render(); return;
  }
  if (first || G.turnNo !== prevTurn) onTurnChange(); else armTimer();
  render();
}
// Check the move here first (the guest's copy has its own hand, the table and the piles), then ask the host to play it.
function guestAct(action, quiet) {
  const probe = JSON.parse(JSON.stringify(UI.G));
  const r = E.apply(probe, UI.viewer, action);
  if (!r.ok) { Sound.play('error'); if (!quiet) toast(r.error, 'err'); return r; }
  if (!guestSend({ t: 'act', action })) { toast('Not connected to the room right now.', 'err'); return { ok: false, error: 'offline' }; }
  return { ok: true, remote: true, events: [] };
}
function leaveRoom(msg, silent) {
  const N = UI.net;
  if (N) {
    if (isHost()) { Object.keys(N.peers).forEach((k) => N.tr.send(k, { t: 'bye' })); store.set('host', ''); }
    else if (N.tr && N.joined && !silent) guestSend({ t: 'leave' });
    else if (!N.joined && !msg) countGaveUp();
    if (isGuest() && (!msg || !silent || !/connect|room found/i.test(msg))) store.set('session', '');
    clearInterval(N.timer); clearInterval(N.beat); clearInterval(N.tick); clearTimeout(N.retry);
    const tr = N.tr; setTimeout(() => { try { tr && tr.close(); } catch (e) {} }, 400);
  }
  UI.net = null; UI.G = null; UI.modal = null; UI.cover = null; UI.screen = 'menu'; UI.lobby = null;
  stopBot();
  render(); if (msg) toast(msg, silent ? 'err' : 'good');
}
function shareRoom() {
  const code = UI.net.code, data = { title: "Limpa Canasta", text: shareText(code), url: roomLink(code) };
  if (navigator.share) { navigator.share({ title: data.title, text: shareText(code) }).catch(() => {}); return; }
  copyText(shareText(code), 'Invite copied. Paste it into a message.');
}
function copyText(txt, ok) {
  (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast(ok, 'good')).catch(() => toast(txt));
}

/* ---------------- extra-deck reminder ----------------
   When your team's extra deck is claimed, explain what it means once, at that moment. */
function resetDeckSeen() { const G = UI.G; UI.deckSeen = G ? [G.teams[0].deckStatus, G.teams[1].deckStatus] : [null, null]; }
function checkDeckReminder(events) {
  const G = UI.G; if (!G || UI.viewer === null || UI.viewer === undefined) return;
  const t = E.teamOf(UI.viewer), st = G.teams[t].deckStatus, was = UI.deckSeen[t];
  UI.deckSeen[t] = st;
  if (was === 'unclaimed' && st === 'claimed' && G.phase !== 'over' && (!UI.modal || UI.modal.type === 'spin'))
    UI.modal = { type: 'deckTip', now: (events || []).some((e) => /keeps playing/.test(e.text)) };
}

/* ---------------- assistance: what to do next, in plain words ----------------
   The suggestion comes from the same Smart player the computer uses, asked what it would do in your seat. */
function stageOf(G, myTurn) {
  if (!G || G.phase === 'over' || !myTurn) return 'watch';
  if (G.phase === 'draw') return 'draw';
  return 'play';
}
function computeHint(stage) {
  const G = UI.G, seat = UI.viewer;
  if (!G || G.turn !== seat || G.phase === 'over') return null;
  const probe = JSON.parse(JSON.stringify(G));
  probe.seats[seat].level = 'smart'; probe.seats[seat].params = null;
  let a = null; try { a = E.botNextAction(probe, seat); } catch (e) { return null; }
  if (!a) return null;
  const hand = G.seats[seat].hand, nm = (id) => { const c = hand.find((x) => x.id === id); return c ? E.cardName(c) : 'card'; };
  switch (a.type) {
    case 'draw': return { action: a, target: 'stack', text: 'Draw a card from the deck.' };
    case 'pickup': { const top = G.discard[G.discard.length - 1]; return { action: a, target: 'pile', text: 'Take the pile. The ' + (top ? E.cardName(top) : 'top card') + ' can be used.' }; }
    case 'returnPile': return { action: a, text: "That card can't be used. Return the pile and draw instead." };
    case 'newMeld': return { action: a, cards: a.cardIds, text: 'Make a new meld with the ' + a.cardIds.length + ' glowing cards.' };
    case 'addToMeld': {
      const m = G.teams[E.teamOf(seat)].melds.find((x) => x.id === a.meldId);
      return { action: a, cards: a.cardIds, meldId: a.meldId, text: 'Add the ' + nm(a.cardIds[0]) + ' to the glowing ' + (m && m.type === 'set' ? 'set' : 'run') + '.' };
    }
    case 'discard': return { action: a, cards: [a.cardId], text: 'Throw the ' + nm(a.cardId) + '.' };
    case 'endGame': return { action: a, text: 'End the game.' };
  }
  return null;
}
// The suggestion for this exact position, worked out once and kept until something changes.
function currentHint(stage) {
  const G = UI.G, key = [G.turnNo, G.phase, UI.viewer, G.seats[UI.viewer].hand.length, G.teams[0].melds.length + '/' + G.teams[1].melds.length, G.discard.length].join('-');
  if (UI.hintKey !== key) { UI.hintKey = key; UI.hint = stage === 'watch' ? null : computeHint(stage); UI.helpShown = false; }
  return UI.hint;
}
function useHint(h) {
  if (!h) return;
  const a = h.action;
  UI.hintKey = ''; UI.helpShown = false;
  if (a.type === 'addToMeld') addToMeld(a.meldId, a.cardIds, undefined, a.confirmImpure); else act(a);
}

/* ---------------- the first-game guide ----------------
   Raghav, 27 Dec 2026: "build the first game guide". 61 new players had opened How to play 14 times between them, and on
   iPhone about 1 in 9 games against the computer was quit midway. A new player's first games show short tips at the
   moment each one matters: one at a time, floating above the buttons, with play going on underneath. "Got it" moves on,
   "Skip tips" ends them, and a tip whose moment has passed (you drew, you threw) counts as seen. While a tip shows on your
   turn in a game on this phone, the draw timer waits. Only for players new in 1.1.1 or later (decided once, at the first
   start: a phone that played before has the saved-game key from #34), until every tip has shown, they skip, or 3 games
   are finished. Never in a pass-the-phone game (it's several people's first game at once). Tips explain the rules and
   never suggest a move, so they show in ranked games too. */
const isWildCard = (c) => c && (c.s === 'J' || c.r === 2);
const GUIDE = [
  { id: 'team', when: () => true,
    title: (c) => (c.mates.length > 1 ? `You, ${c.mates[0]} and ${c.mates[1]} are a team` : `You and ${c.mates[0]} are a team`),
    text: (c) => (c.mates.length > 1 ? 'Your team shares its melds and points' : `${c.mates[0]} sits across from you: you share melds and points`) + ', so build them together. The ? at the top has all the rules.' },
  { id: 'draw', when: (c) => c.myTurn && c.stage === 'draw' && !c.G.finalTurn,
    title: () => 'Your turn: take a card',
    text: () => 'Draw one from the deck, or tap the pile to take all of it if you can use its top card.' },
  { id: 'pickup', when: (c) => c.myTurn && c.stage === 'play' && !!c.G.mustUse,
    title: () => 'Use the glowing card first',
    text: () => "The pile's top card has to go into a meld before anything else. Can't use it? Tap Return and draw instead." },
  { id: 'meld', when: (c) => c.myTurn && c.stage === 'play' && !c.G.mustUse,
    title: () => 'Make melds of 3 or more',
    text: () => 'A run in one suit (5♥ 6♥ 7♥) or three of a kind (8 8 8). Select the cards, then tap New meld.' },
  { id: 'throw', when: (c) => c.myTurn && c.stage === 'play' && !c.G.mustUse && c.seen.includes('meld'),
    title: () => 'End your turn with a throw',
    text: () => "Select one card you don't need and tap Throw. It goes on the pile for the next player." },
  { id: 'wild', when: (c) => c.myTurn && c.stage === 'play' && !c.G.mustUse && c.seen.includes('throw') && c.hand.some(isWildCard),
    title: () => 'Jokers and 2s are wild',
    text: () => 'They can stand in for any card in a meld, but that meld then scores 100 instead of 200.' },
  { id: 'grow', when: (c) => c.myTurn && c.stage === 'play' && !c.G.mustUse && c.seen.includes('throw') && c.team.melds.length > 0,
    title: () => "Grow your team's melds",
    text: (c) => `Drag cards onto a meld to add to it. At ${c.rules.completeAt} cards it's complete: 200 points, or 100 with a Joker or 2.` },
  { id: 'deck', when: (c) => c.myTurn && c.stage === 'play' && c.seen.includes('throw') && c.team.deckStatus === 'unclaimed' && c.G.turnNo >= 2 * c.G.seats.length,
    title: () => "Your team's extra deck",
    text: (c) => `Empty your hand to claim ${c.rules.extraDeckSize} more cards, marked with an orange dot. Your team can't go out without them.` },
  { id: 'help', when: (c) => c.myTurn && c.stage === 'draw' && !c.G.ranked && !setting.hints() && c.seen.includes('throw'),
    title: () => 'Want a hint each turn?',
    text: () => 'New player help shows a good move on every turn of a practice game. You can switch it off in Settings.' },
];
const guideSeen = () => (store.get('guideSeen') || '').split(',').filter(Boolean);
function guideMark(id) { const s = guideSeen(); if (id && !s.includes(id)) { s.push(id); store.set('guideSeen', s.join(',')); } }
// whether this phone's player is new: decided once, at the first start (tests get 'off' unless they set it)
function guideInit() {
  if (store.get('guide') !== null) return;
  const before = store.get('local') !== null || store.get('name') !== null || store.get('done') !== null;
  store.set('guide', before || (navigator.webdriver && !window.LIMPA_GUIDE_TEST) ? 'off' : 'new');   // test/first-game-guide.js sets the flag
}
// the tip to show now, or null; keeps the one showing while its moment lasts
function guideTip(stage, myTurn) {
  const G = UI.G, seen = guideSeen();
  const on = store.get('guide') === 'new' && (+store.get('done') || 0) < 3 && G && G.phase !== 'over' && !(humans().length > 1 && !UI.net)
    && !UI.modal && !UI.spinning && !UI.dealing && UI.cover === null && UI.viewer !== null && UI.viewer !== undefined;
  if (!on) { UI.guideId = null; return null; }
  const me = UI.viewer, NS = G.seats.length, myTeam = E.teamOf(me);
  const c = { G, stage, myTurn, seen, hand: G.seats[me].hand, team: G.teams[myTeam], rules: G.rules || E.makeRules(),
    mates: G.seats.map((s, i) => (i !== me && E.teamOf(i) === myTeam ? s.name : null)).filter(Boolean).slice(0, NS === 6 ? 2 : 1) };
  if (UI.guideId) {
    const t = GUIDE.find((x) => x.id === UI.guideId);
    if (t && !seen.includes(t.id) && t.when(c)) return { t, c };
    if (t && !seen.includes(t.id)) { guideMark(t.id); c.seen = guideSeen(); }   // its moment passed: you drew, you threw
    UI.guideId = null;
  }
  const t = GUIDE.find((x) => !c.seen.includes(x.id) && x.when(c));
  if (!t) return null;
  UI.guideId = t.id; UI.guideFresh = true;
  count('screen', 'guide.' + t.id);
  setTimeout(() => announce(t.title(c) + '. ' + t.text(c)), 0);
  return { t, c };
}
function guideHTML(g) {
  if (!g) return '';
  const { t, c } = g, fresh = UI.guideFresh; UI.guideFresh = false;
  const help = t.id === 'help';
  return `<div class="coach ${fresh ? 'pop' : ''}" role="note" aria-label="Tip">
    <span class="cic" aria-hidden="true">${ic('bulb')}</span>
    <div class="cbody"><b class="ct">${esc(t.title(c))}</b><p>${esc(t.text(c))}</p>
      <div class="crow">${help ? '<button class="btn sm" data-act="guideHints">Turn it on</button><button class="btn sm ghost" data-act="guideOk">No thanks</button>'
        : '<button class="btn sm" data-act="guideOk">Got it</button>'}<button class="link" data-act="guideSkip">Skip tips</button></div></div></div>`;
}
// the player did the thing a tip explains: that tip has done its job
function guideDid(type) {
  if (store.get('guide') !== 'new') return;
  if (type === 'newMeld' || type === 'addToMeld') { guideMark('meld'); if (type === 'addToMeld') guideMark('grow'); }
  if (type === 'discard') guideMark('throw');
}

/* ---------------- hand order & layout ---------------- */
function sortIds(hand) {
  return hand.slice().sort((a,b) => (SUIT_ORDER[a.s]-SUIT_ORDER[b.s]) || ((b.r===1?14:b.r)-(a.r===1?14:a.r))).map((c)=>c.id);
}
function handOf(seat) {
  const hand = UI.G.seats[seat].hand;
  let ord = UI.order[seat];
  if (!ord) ord = UI.order[seat] = sortIds(hand);
  const ids = new Set(hand.map((c)=>c.id));
  ord = ord.filter((id)=>ids.has(id));
  if (hand.some((c)=>!ord.includes(c.id))) ord = sortIds(hand);       // a new card arrived: tidy the whole hand
  UI.order[seat] = ord;
  const byId = {}; hand.forEach((c)=>{ byId[c.id]=c; });
  return ord.map((id)=>byId[id]);
}

let probe = null;
function inset(side) {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom) 0';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  return parseFloat(side === 'top' ? cs.paddingTop : cs.paddingBottom) || 0;
}

// One pass of layout maths: hand rows and fan, dock height, and how deep the table plane
// must be so that its far edge lands just under the avatars after perspective is applied.
function metrics(n, showHand, over) {
  const W = Math.min(app.clientWidth || window.innerWidth, 480), H = app.clientHeight || window.innerHeight;
  const hw = Math.max(58, Math.min(104, W * .215)), hh = hw * 1.42;
  const avail = W - 20 - hw;
  const minStep = hw * .36, maxStep = hw * .6;
  const per1 = Math.max(2, Math.floor(avail / minStep) + 1);
  const rows = showHand ? Math.min(4, Math.max(1, Math.ceil(n / per1))) : 1;
  const per = Math.ceil(Math.max(1, n) / rows);
  const step = per > 1 ? Math.min(maxStep, avail / (per - 1)) : 0;
  const rowStep = hh * .5, R = hh * 4.5;
  const actH = 50, guideH = 46, safeB = inset('bottom'), safeT = inset('top');
  const handH = over && !n ? Math.max(14, safeB) : (showHand ? hh * .95 + (rows - 1) * rowStep : hh * .62) + safeB * .35;   // the final table, hand empty: the table takes its room
  const dockH = guideH + actH + handH;
  const c = Math.cos(UI.tilt * Math.PI / 180), s = Math.sin(UI.tilt * Math.PI / 180);
  const yb = H - (dockH - 30);                 // near edge of the table top, just under the dock edge
  const yf = Math.max(70, safeT + 78);         // far edge of the table on screen
  const yo = Math.max(10, safeT + 30);         // vanishing point of the perspective
  const ph = Math.max(300, PERSP * (yb - yf) / ((yf - yo) * s + PERSP * c));
  return { W, H, hw, hh, rows, per, step, rowStep, R, actH, guideH, handH, dockH, safeT, safeB, ph, yo };
}
function setVars(M) {
  const st = app.style;
  st.setProperty('--dock-h', M.dockH + 'px'); st.setProperty('--act-h', M.actH + 'px'); st.setProperty('--guide-h', M.guideH + 'px'); st.setProperty('--hand-h', M.handH + 'px');
  st.setProperty('--ph', M.ph.toFixed(1) + 'px'); st.setProperty('--po', M.yo + 'px');
  st.setProperty('--sat', M.safeT + 'px');
  st.setProperty('--tilt', UI.tilt + 'deg'); st.setProperty('--persp', PERSP + 'px');
}

/* ---------------- card flights ----------------
   The DOM is rebuilt on every render, so moves are animated by diffing card positions: a flat clone
   flies from where the card was (the stack, the player who played it, or its old zone) to where it
   landed, while the real card stays hidden until the clone arrives. */
const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const FLY = new Map();   // card id -> flights in progress
// Eases in from rest and settles softly. The old curve (.22,.9,.28,1, 340 ms) covered 38% of the path in the first two
// frames, so on a phone the card looked like it jumped to the pile and then crept (tester video, 6 Nov 2026).
const FLY_MS = 400, FLY_EASE = 'cubic-bezier(.3,.2,.2,1)';
const zoneOf = (el) => el.closest('.hand') ? 'hand' : el.closest('.topwrap') ? 'top' : el.closest('.history') ? 'hist' : el.closest('.meld') ? 'meld' : 'other';
function geom(el, flat) {
  const r = el.getBoundingClientRect();
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, pw: flat ? el.offsetWidth : r.width, tilt: flat ? 0 : UI.tilt,
    rot: flat ? (parseFloat(el.style.getPropertyValue('--rot')) || 0) : 0, nw: el.offsetWidth, nh: el.offsetHeight };
}
function snapshot() {
  if (REDUCED || UI.dealing || UI.screen !== 'game' || !app.querySelector('.game')) return null;
  const cards = {};
  app.querySelectorAll('[data-cid]').forEach((el) => {
    const z = zoneOf(el); if (z === 'other') return;
    cards[el.dataset.cid] = Object.assign(geom(el, z === 'hand'), { zone: z, html: z === 'top' || z === 'hist' ? el.outerHTML : null });
  });
  // A card just dropped from a drag starts its flight under the finger, not back in the hand where it was picked up
  if (UI.dragFrom) UI.dragFrom.ids.forEach((id) => { if (cards[id]) Object.assign(cards[id], UI.dragFrom.g); });
  const stack = app.querySelector('.stackcard'), deck = app.querySelector('.zonewrap.own .dstack');
  const shown = ['.zonewrap.own', '.zonewrap.opp', '.mid'].filter((q) => { const e = app.querySelector(q); return e && e.offsetParent; });
  const matAt = {}; shown.forEach((q) => { const r = app.querySelector(q).getBoundingClientRect(); matAt[q] = { x: r.left, y: r.top }; });
  return { viewer: UI.drawnViewer, view: UI.lastView, shown, matAt, scores: [0, 1].map((i) => { const e = app.querySelector('.score.t' + i + ' .n'); return e ? +e.textContent : null; }), cards, stack: stack && geom(stack, false), deck: deck && geom(deck, false) };
}
function launch(node, from, to, delay, fade, done) {
  const w = document.createElement('div'); w.className = 'fly'; w.setAttribute('aria-hidden', 'true');   // a copy in flight: the real card is already in place
  w.style.cssText = `width:${to.nw}px;height:${to.nh}px;left:${to.cx - to.nw / 2}px;top:${to.cy - to.nh / 2}px`;
  const tf = (g, d) => `translate(${d ? g.cx - to.cx : 0}px,${d ? g.cy - to.cy : 0}px) rotate(${g.rot}deg) scale(${(g.pw / to.nw).toFixed(3)}) rotateX(${g.tilt}deg)`;
  w.style.transform = tf(from, true);                          // parked where it starts until the new layout is on screen
  w.appendChild(node); document.body.appendChild(w);
  // Start on the next frame, not now: the render that called us has just rebuilt and measured the page, and on a phone
  // that first frame can come late. An animation started now would spend its first frames before anything is drawn and
  // the card would seem to jump most of the way. (A timer backs up the frame callback, which a hidden tab never runs.)
  let started = false;
  const start = () => {
    if (started) return; started = true;
    const a = w.animate([{ transform: tf(from, true), opacity: 1 }, { transform: tf(to, false), opacity: fade ? 0 : 1 }],
      { duration: FLY_MS, delay, easing: FLY_EASE, fill: 'both' });
    const end = () => { w.remove(); if (done) done(); };
    a.finished.then(end, end);
  };
  requestAnimationFrame(start); setTimeout(start, 100);
}
function flyCard(el, from, delay) {
  if (!el.offsetParent) return;                               // its mat is hidden in this step
  const cid = el.dataset.cid, to = geom(el, !!el.closest('.hand'));
  const node = el.cloneNode(true);
  ['data-cid', 'data-id', 'data-act', 'data-drag', 'data-drop', 'role', 'aria-label', 'aria-pressed'].forEach((a) => node.removeAttribute(a));
  node.classList.remove('sel', 'must', 'fresh', 'deal', 'can');
  // The clone flies outside the table, where the table's card sizes don't apply: give it the landing card's own text size
  // and size variables, so its index and pips are drawn exactly as they will be when it lands (they used to fly oversized
  // and shrink with a pop on landing: Raghav's recording, 4 Dec 2026)
  const cs = getComputedStyle(el);
  node.style.fontSize = cs.fontSize;
  ['--mw', '--mh', '--strip', '--sw'].forEach((v) => { const x = cs.getPropertyValue(v); if (x) node.style.setProperty(v, x.trim()); });
  FLY.set(cid, (FLY.get(cid) || 0) + 1); el.style.visibility = 'hidden';
  launch(node, from, to, delay, false, () => {
    const k = (FLY.get(cid) || 1) - 1;
    if (k) { FLY.set(cid, k); return; }
    FLY.delete(cid);
    app.querySelectorAll(`[data-cid="${cid}"]`).forEach((e) => {
      e.style.visibility = '';                                // lands as it is: no bounce (it read as a pop)
    });
  });
}
function playFlights(before) {
  const actor = UI.actor; UI.actor = null;
  if (before.viewer !== UI.viewer) return;     // the phone was passed: a different hand is on screen, nothing moved
  let src = null;
  if (actor && actor.seat !== UI.viewer) {
    const n = UI.G ? UI.G.seats.length : 4, k = (actor.seat - UI.viewer + n) % n;
    const fan = n === 6 ? app.querySelector(`.seat[data-seat="${actor.seat}"] .sava`) : app.querySelector('.fan-' + (k === 1 ? 'l' : k === 2 ? 't' : 'r'));
    if (fan) { const r = fan.getBoundingClientRect(); src = { cx: r.left, cy: r.top, pw: UI.M ? UI.M.W * .1 : 40, tilt: UI.tilt, rot: 0 }; }
  }
  const pile = (zz) => zz === 'top' || zz === 'hist';
  const sameView = before.view === UI.lastView;
  let n = 0, glides = 0;
  // On a view switch a mat that stays on screen slides to its new place (its box used to jump while its cards travelled,
  // so they floated outside it); its cards glide inside it, so they move with the mat and settle into their new size.
  const MAT_MS = 320, MAT_EASE = 'cubic-bezier(.3,.2,.2,1)', matShift = new Map();
  if (!sameView && before.matAt && !REDUCED) Object.keys(before.matAt).forEach((q) => {
    const e = app.querySelector(q); if (!e || !e.offsetParent) return;
    const r = e.getBoundingClientRect(), o = before.matAt[q], k = r.width / (e.offsetWidth || r.width) || 1;
    const dx = o.x - r.left, dy = o.y - r.top; if (Math.abs(dx) + Math.abs(dy) < 2) return;
    matShift.set(e, { dx, dy, k });                     // started after every card below is measured, so their landing spots are the real ones
  });
  app.querySelectorAll('[data-cid]').forEach((el) => {
    const z = zoneOf(el); if (z === 'other') return;
    const prev = before.cards[el.dataset.cid];
    let from = null;
    if (prev) { if (!prev.pw) from = null; else if (prev.zone !== z && !(pile(prev.zone) && pile(z))) from = prev; }   // a discard just slides down the pile
    else if (z === 'hand') from = el.querySelector('.xd') ? before.deck : before.stack;
    else if (src) from = src;
    if (from) flyCard(el, from, Math.min(n++, 14) * 28);
    else if (prev && prev.pw && z === 'hand' && prev.zone === 'hand' && !REDUCED) {          // a card that stayed in the hand glides to its new place (or lifts / drops) instead of snapping
      const g = geom(el, true), dx = prev.cx - g.cx, dy = prev.cy - g.cy;
      if (Math.abs(dx) + Math.abs(dy) > 1.5) el.animate([{ translate: dx + 'px ' + dy + 'px' }, { translate: '0px 0px' }], { duration: 240, easing: 'cubic-bezier(.23,1,.32,1)' });
    }
    else if (prev && prev.pw && glides < (sameView ? 48 : 90) && (prev.zone === z || (pile(prev.zone) && pile(z))) && (z === 'meld' || z === 'hist' || z === 'top')) {   // (a thrown card pushes the old top card down into the pile row: it slides there)   // cards already on the table slide (and resize) to their new place, also when the view switches
      const r = el.getBoundingClientRect(); if (!r.width || !el.offsetWidth) return;
      const kx = r.width / el.offsetWidth, ky = r.height / el.offsetHeight;                 // screen pixels per layout pixel here (the table is tilted)
      const mat = matShift.size ? matShift.get(el.closest('.zonewrap') || el.closest('.mid')) : null;    // the part of the move its mat (or the piles) already makes
      const dx = (prev.cx - (r.left + r.width / 2) - (mat ? mat.dx : 0)) / kx, dy = (prev.cy - (r.top + r.height / 2) - (mat ? mat.dy : 0)) / ky, sc = prev.pw / r.width;
      if (Math.abs(dx) + Math.abs(dy) < 1.5 && Math.abs(sc - 1) < .02) return;
      glides++;
      const dur = sameView ? 280 : MAT_MS, zone = el.closest('.zone');
      const a = el.animate([{ translate: dx + 'px ' + dy + 'px', scale: sc }, { translate: '0px 0px', scale: 1 }], { duration: dur, easing: MAT_EASE });
      if (zone && zone.scrollHeight <= zone.clientHeight + 1) {         // a mat that doesn't scroll lets its cards show past its edge while they glide (they were cut off)
        zone.classList.add('settling'); zone.__glides = (zone.__glides || 0) + 1;
        const done = () => { if (--zone.__glides <= 0) zone.classList.remove('settling'); };
        a.finished.then(done, done);
      }
    }
  });
  const stk = !sameView && before.stack && !REDUCED && app.querySelector('.stackcard');   // the face-down pile grows or shrinks with the view instead of popping
  if (stk && stk.offsetParent) {
    const r = stk.getBoundingClientRect(), kx = r.width / stk.offsetWidth, ky = r.height / stk.offsetHeight, mat = matShift.get(stk.closest('.mid'));
    const dx = (before.stack.cx - (r.left + r.width / 2) - (mat ? mat.dx : 0)) / kx, dy = (before.stack.cy - (r.top + r.height / 2) - (mat ? mat.dy : 0)) / ky, sc = before.stack.pw / r.width;
    if (Math.abs(dx) + Math.abs(dy) > 1.5 || Math.abs(sc - 1) > .02) stk.animate([{ translate: dx + 'px ' + dy + 'px', scale: sc }, { translate: '0px 0px', scale: 1 }], { duration: MAT_MS, easing: MAT_EASE });
  }
  matShift.forEach((m, e) => e.animate([{ translate: (m.dx / m.k) + 'px ' + (m.dy / m.k) + 'px' }, { translate: '0px 0px' }], { duration: MAT_MS, easing: MAT_EASE }));
  if (!sameView && before.shown && !REDUCED) ['.zonewrap.own', '.zonewrap.opp', '.mid'].forEach((q) => {   // a mat that just came into view fades in (the others glide)
    // a beat after the glide starts, so the piles have mostly moved out from under it (both at once read as a double exposure)
    const e = app.querySelector(q); if (e && e.offsetParent && !before.shown.includes(q)) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 110, easing: 'ease-out', fill: 'backwards' });
  });
  if (before.scores && UI.G) UI.G.teams.forEach((t, i) => {            // a score that just changed gives a small bounce
    if (before.scores[i] === null || E.teamScore(t) === before.scores[i]) return;
    const chip = app.querySelector('.score.t' + i + ' .n');
    if (chip && chip.animate) chip.animate([{ scale: 1 }, { scale: 1.35, offset: .35 }, { scale: 1 }], { duration: 520, easing: 'ease-out' });
  });
  if (!src) return;
  if (actor.type === 'draw' && before.stack) {            // a computer player draws: a card back goes to their hand
    const back = document.createElement('div'); back.className = 'card back'; back.style.fontSize = (before.stack.nw * .36) + 'px';
    launch(back, before.stack, Object.assign({}, src, { nw: before.stack.nw, nh: before.stack.nh }), 0, true);
  }
  if (actor.type === 'pickup') {                           // a computer player takes the discard pile
    let i = 0;
    Object.keys(before.cards).forEach((cid) => {
      const p = before.cards[cid];
      if ((p.zone !== 'top' && p.zone !== 'hist') || app.querySelector(`[data-cid="${cid}"]`) || i > 14) return;
      const t = document.createElement('template'); t.innerHTML = p.html;
      const node = t.content.firstElementChild; ['data-cid', 'data-act'].forEach((a) => node.removeAttribute(a)); node.classList.remove('can');
      launch(node, p, Object.assign({}, src, { nw: p.nw, nh: p.nh }), i++ * 30, true);
    });
  }
}
// A sheet that closes fades and drops a little instead of vanishing in one frame (exits are quick: 160 ms). The old
// sheet is laid back over the new page with no ids, card ids or taps, and is gone before anyone could use it.
function fadeOutSheet(ov) {
  ov.inert = true; ov.style.pointerEvents = 'none'; ov.style.animation = 'none';
  ov.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  ov.querySelectorAll('[data-cid]').forEach((e) => e.removeAttribute('data-cid'));
  app.appendChild(ov);
  (ov.__scroll || []).forEach(([e, x, y]) => e.scrollTo({ left: x, top: y, behavior: 'instant' }));   // a page that was swiped or scrolled stays put while it fades
  const ease = 'cubic-bezier(.23,1,.32,1)', a = ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: ease, fill: 'forwards' });
  const m = ov.querySelector('.modal'); if (m && !REDUCED) { m.style.animation = 'none'; m.animate([{ transform: 'none' }, { transform: 'translateY(16px)' }], { duration: 160, easing: ease, fill: 'forwards' }); }
  const end = () => ov.remove(); a.finished.then(end, end);
}
// A mat that leaves the view fades out where it was instead of vanishing in one frame. Its old drawing is kept in a
// copy of the old table, laid over the new one (a sibling of the new game, so none of its rules reach it) and cut off
// above the dock; the copy holds no ids, card ids or taps, so nothing else ever finds it.
function fadeLeavingMats(stage, cls, shownBefore) {
  const game = app.querySelector('.game'); if (!game || !shownBefore) return;
  const gone = ['.zonewrap.own', '.zonewrap.opp'].filter((q) => shownBefore.includes(q) && !(game.querySelector(q) || {}).offsetParent);
  if (!gone.length) return;
  stage.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  stage.querySelectorAll('[data-cid]').forEach((e) => e.removeAttribute('data-cid'));
  stage.querySelectorAll('.tablefill,.fan,.mid,.zonewrap').forEach((e) => { if (!gone.some((q) => e.matches(q))) e.style.visibility = 'hidden'; });
  const g = document.createElement('div');
  g.className = cls + ' ghost'; g.setAttribute('aria-hidden', 'true'); g.inert = true;
  g.appendChild(stage); game.after(g);
  const a = g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
  const end = () => g.remove(); a.finished.then(end, end);
}
const hideFlying = () => FLY.forEach((_, cid) => app.querySelectorAll(`[data-cid="${cid}"]`).forEach((e) => { e.style.visibility = 'hidden'; }));

// Sizes each team's meld cards to fill its mat: shrinks them until all melds fit without scrolling, or grows them
// (up to 1.45x) into spare room. A binary search, so it measures the layout about 9 times instead of up to 50.
// Fixed limits so meld cards never balloon on an empty mat or shrink to crumbs on a full one.
const MELD_MAX = 80, MELD_MIN = 32, MELD_MIN_ALL = 28;
function fitMelds() {
  let worst = 1;
  const all = !!app.querySelector('.game.show-own.show-opp');
  const views = app.querySelector('.cta .views'), vTop = views ? views.getBoundingClientRect().top : Infinity;
  app.querySelectorAll('.zone').forEach((zone) => {
    const melds = zone.querySelector('.melds'), first = melds && melds.querySelector('.tc');
    if (!first || !zone.offsetParent) return;                 // nothing to fit while a mat is hidden
    // The view switcher (and a hint under it) floats over the near edge of the table: leave that much room at the
    // bottom of the mat, so the last row of melds fits above it instead of under it. The mat is tilted, so the
    // overlap on screen is turned back into the mat's own pixels.
    const zr = zone.getBoundingClientRect(), k = zr.height / (zone.offsetHeight || 1) || 1;
    const pad = Math.max(10, Math.ceil((zr.bottom - vTop + 8) / k));
    zone.style.paddingBottom = pad + 'px';
    // Most redraws leave a mat's melds as they were (a draw, a throw, the other team's move): reuse the size found last
    // time instead of measuring the layout again (the search was a fifth of all the work on a phone during play)
    const sig = [all, UI.tilt, zone.clientWidth, zone.clientHeight, pad, ...[...melds.children].map((m) => m.querySelectorAll('.tc').length)].join(',');
    const ck = zone.parentElement ? zone.parentElement.className : 'z', hit = FIT_CACHE.get(ck);
    if (hit && hit.sig === sig) { melds.style.setProperty('--mw', hit.mw); worst = Math.min(worst, hit.ratio); return; }
    const done = (mw, ratio) => { melds.style.setProperty('--mw', mw); FIT_CACHE.set(ck, { sig, mw, ratio }); worst = Math.min(worst, ratio); };
    const mw0 = Math.min(first.offsetWidth, MELD_MAX), lo0 = all ? MELD_MIN_ALL : MELD_MIN;
    const fits = (mw) => { melds.style.setProperty('--mw', mw.toFixed(1) + 'px'); return zone.scrollHeight <= zone.clientHeight; };   // exact: 1 px of slack left mats that scrolled by 1 px
    let lo, hi;
    if (fits(mw0)) {                                           // room to spare: grow into it, up to the cap
      const top = Math.min(MELD_MAX, mw0 * 1.3);
      if (fits(top)) return done(top.toFixed(1) + 'px', 1);
      lo = mw0; hi = top;
    } else {
      if (!fits(lo0)) return done(lo0 + 'px', lo0 / mw0);      // still too many: the mat scrolls
      lo = lo0; hi = mw0;
    }
    for (let i = 0; i < 6; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
    done(lo.toFixed(1) + 'px', Math.min(1, lo / mw0));
  });
  // a mat that still scrolls takes keyboard focus, so arrow keys can scroll it
  app.querySelectorAll('.zone').forEach((z) => { if (z.offsetParent && z.scrollHeight > z.clientHeight) z.tabIndex = 0; else z.removeAttribute('tabindex'); });
  return worst;
}
const FIT_CACHE = new Map();

// The draw step's big piles: as big as the room between the seat names and the view switcher allows, from 2.5 card
// heights down to 1.2 (the normal size); the gaps and the row of pile cards shrink with them. A hint line under the
// switcher pushes it up, and on 4- and 4.7-inch phones the piles then ran under the names and the switcher.
function fitPiles() {
  app.style.removeProperty('--pbig');
  const mid = app.querySelector('.game.piles-big .mid'), views = app.querySelector('.cta .views');
  const chips = [...app.querySelectorAll('.game .seat')].filter((e) => e.offsetParent);
  if (!mid || !views || !chips.length) return;
  const top = Math.max(...chips.map((e) => e.getBoundingClientRect().bottom)) + 4, bot = views.getBoundingClientRect().top - 4;
  const fits = () => { const rs = [...mid.querySelectorAll('.stackwrap, .topwrap, .history .tc')].map((e) => e.getBoundingClientRect()).filter((r) => r.height);   // the cards, not the box's padding
    return Math.min(...rs.map((r) => r.top)) >= top - .5 && Math.max(...rs.map((r) => r.bottom)) <= bot + .5; };
  if (fits()) return;
  let lo = 1.2, hi = 2.5;
  for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; app.style.setProperty('--pbig', m.toFixed(3)); if (fits()) lo = m; else hi = m; }
  app.style.setProperty('--pbig', lo.toFixed(3));
}

/* ---------------- render ---------------- */
let lastScreen = '';
/* ---------------- micro-motion (Raghav, 21 Dec 2026: "induce micro animation throughout, also settings") ----------------
   Every tap redraws the screen, so a control that changed is a new element with no past to transition from. FX notes
   what was tapped (and where a group's selected pill sat) just before the action, and after the redraw replays the change
   on the new element: the pill slides to its new place, a switch's knob travels, a chip pops. A screen that opens lists
   its rows in, one after another. All of it is off with reduced motion. */
const FX = {
  GROUPS: '.segs,.views',
  key(el) { return el.tagName.toLowerCase() + Object.keys(el.dataset).map((k) => `[data-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${CSS.escape(el.dataset[k])}"]`).join(''); },
  take(el) {
    if (REDUCED || !el || !el.dataset.act) return null;
    const o = { key: FX.key(el), at: Date.now() }, g = el.closest(FX.GROUPS);
    if (g) { const on = g.querySelector('.on'); o.gi = [...app.querySelectorAll(FX.GROUPS)].indexOf(g); if (on && on !== el) o.from = on.getBoundingClientRect(); }
    return o;
  },
  play(o) {
    if (!o || Date.now() - o.at > 1500) return;
    let el = null; try { el = app.querySelector(o.key); } catch (e) {}
    if (o.from && o.gi >= 0) {                                    // the selected pill slides over from where it was
      const g = app.querySelectorAll(FX.GROUPS)[o.gi], on = g && g.querySelector('.on');
      if (on) {
        const gr = g.getBoundingClientRect(), to = on.getBoundingClientRect(), cs = getComputedStyle(on);
        const ghost = document.createElement('i'); ghost.className = 'fx-thumb';
        Object.assign(ghost.style, { left: to.left - gr.left + 'px', top: to.top - gr.top + 'px', width: to.width + 'px', height: to.height + 'px',
          background: cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor, borderRadius: cs.borderRadius, boxShadow: cs.boxShadow });
        g.classList.add('fx-sliding'); on.classList.add('fx-under'); g.appendChild(ghost);
        const a = ghost.animate([{ transform: `translateX(${o.from.left - to.left}px)`, width: o.from.width + 'px' }, { transform: 'none', width: to.width + 'px' }],
          { duration: 300, easing: 'cubic-bezier(.23,1,.32,1)' });
        a.onfinish = a.oncancel = () => { ghost.remove(); on.classList.remove('fx-under'); g.classList.remove('fx-sliding'); };
      }
    }
    if (!el) return;
    if (el.matches('.row[aria-pressed]')) el.classList.add('fx-sw');                     // a switch flips
    else if (el.matches('.mode,.avaopt,.hs-opt,.vchip,.toggle,.stp')) el.classList.add('fx-pop');
  },
  // a screen that just opened: its rows and cards come in one after another (at most 12, so it is over in ~0.4 s)
  enter() {
    if (REDUCED) return;
    const list = [...app.querySelectorAll(':scope > .screen:not(.game) :is(.sh,.rows,.rulecard,.skill,.lboard,.stats4,.hero-ic,.sharerow,.codebox,.btn.big,.lobby-foot)')].slice(0, 12);
    list.forEach((e, i) => { e.style.setProperty('--fi', i); e.classList.add('fx-in'); });
    app.querySelectorAll(':scope > .screen .nseat').forEach((e, i) => { e.style.setProperty('--fi', i); e.classList.add('fx-seat'); });
  },
};
// A redraw rebuilds the screen, so it keeps where you had scrolled to: the screen itself, an open sheet, and the long pages
// inside them (Raghav, 21 Dec 2026: Settings jumped back to the top every 20 s, when the friends heartbeat redrew it)
const SCROLL_IN = '.doc .tw, .ht-page';
function scrollSave() {
  const pick = (root) => (root ? [root, ...root.querySelectorAll(SCROLL_IN)].map((e) => [e.scrollTop, e.scrollLeft]) : null);
  return { screen: UI.screen, s: pick(app.querySelector(':scope > .screen')), mkey: UI.lastModalKey, m: pick(app.querySelector(':scope > .ov > .modal')) };
}
function scrollRestore(k, mkey) {
  const put = (root, v) => { if (root && v) [root, ...root.querySelectorAll(SCROLL_IN)].forEach((e, i) => { if (v[i] && (v[i][0] || v[i][1])) { e.scrollTop = v[i][0]; e.scrollLeft = v[i][1]; } }); };
  if (k.screen === UI.screen) put(app.querySelector(':scope > .screen'), k.s);
  if (k.mkey && k.mkey === mkey) put(app.querySelector(':scope > .ov > .modal'), k.m);
}
function render(carry) {
  if (UI.screen !== lastScreen) { lastScreen = UI.screen; count('screen', UI.screen); if (UI.screen === 'menu' && window.Social && Social.onMenu) setTimeout(Social.onMenu, 900); }   // which screens get used (js/metrics.js)
  const before = carry ? carry.before : snapshot();
  const keep = {};
  ['oppArea','ownArea','history'].forEach((id)=>{ const el=document.getElementById(id); if (el) keep[id]=[el.scrollLeft, el.scrollTop]; });
  const scrolled = carry ? carry.scrolled : scrollSave();
  let html = '';
  if (UI.screen === 'menu') html = renderMenu();
  else if (UI.screen === 'join') html = renderJoin();
  else if (UI.screen === 'lobby') html = renderLobby();
  else if (UI.screen === 'room') html = renderRoom();
  else if (UI.screen === 'game') html = renderGame();
  else if (window.Social && Social.screens[UI.screen]) html = Social.screens[UI.screen]();
  else { UI.screen = 'menu'; html = renderMenu(); }
  if (UI.modal) html += renderModal();
  if (window.Social) html += Social.overlay();
  if (UI.cover !== null && UI.screen === 'game') html += renderCover();
  if (UI.net && UI.net.status === 'lost' && UI.screen === 'game') html += '<div class="netbar">Connection lost. Reconnecting…</div>';
  app.classList.toggle('ingame', UI.screen === 'game');
  const toastEl = document.getElementById('toast');
  const oldGame = carry ? carry.oldGame : before ? app.querySelector('.game') : null, oldStage = oldGame && oldGame.querySelector('.stage');
  const closing = carry ? carry.closing : UI.lastModalKey && !UI.modal ? app.querySelector(':scope > .ov') : null;
  if (closing && !carry) closing.__scroll = [...closing.querySelectorAll('*')].filter((e) => e.scrollLeft || e.scrollTop).map((e) => [e, e.scrollLeft, e.scrollTop]);
  const fa = document.activeElement, fk = UI.refocus || (fa && fa !== app && app.contains(fa) && !fa.matches('input, textarea, select') ? focusKey(fa) : '');
  UI.refocus = null;
  app.innerHTML = html;
  if (UI.fx) { FX.play(UI.fx); UI.fx = null; }
  if (UI.screen !== UI.fxScreen) { UI.fxScreen = UI.screen; FX.enter(); }
  const sheetOpen = !!app.querySelector(':scope > .ov');         // while a sheet is open, what's behind it can't be tabbed to or read
  for (const c of app.children) if (!c.classList.contains('ov')) c.inert = sheetOpen;
  if (fk && !sheetOpen) { const f = app.querySelector(fk); if (f && !f.disabled) f.focus({ preventScroll: true }); }   // keyboard focus survives the redraw
  if (toastEl) app.appendChild(toastEl);             // the same messages stay on screen through the redraw
  if (closing) { if (carry) app.appendChild(closing); else fadeOutSheet(closing); }   // (a second layout pass keeps the fading sheet)
  drawToasts();
  // a sheet or menu pops in when it opens, not again on every redraw while it stays open
  const mkey = UI.modal ? UI.modal.type + (UI.modal.seat === undefined ? '' : '') : '';
  if (mkey && mkey === UI.lastModalKey) app.querySelectorAll('.modal,.ov').forEach((e) => { e.style.animation = 'none'; });
  // every sheet is a dialog named by its title, so a screen reader reads it on its own; focus moves into it when it opens
  app.querySelectorAll(':scope > .ov > .modal').forEach((m, i) => {
    if (!m.hasAttribute('role')) m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true'); m.tabIndex = -1;
    const h = m.querySelector('h2'); if (h && !m.hasAttribute('aria-label')) { h.id = h.id || 'sheet' + i; m.setAttribute('aria-labelledby', h.id); }
  });
  if (mkey && mkey !== UI.lastModalKey) UI.sheetFocus = true;   // (moved in at the end: a game can lay itself out twice)
  scrollRestore(scrolled, mkey);
  UI.lastModalKey = mkey;
  // glows and pulses run on one clock, so a redraw picks them up mid-beat instead of restarting them
  const now = performance.now();
  document.documentElement.style.setProperty('--sync12', -(now % 1200).toFixed(0) + 'ms');
  document.documentElement.style.setProperty('--sync14', -(now % 1400).toFixed(0) + 'ms');
  document.documentElement.style.setProperty('--sync16', -(now % 1600).toFixed(0) + 'ms');
  Object.keys(keep).forEach((id)=>{ const el=document.getElementById(id); if (el) { el.scrollLeft=keep[id][0]; el.scrollTop=keep[id][1]; } });
  if (UI.modal && UI.modal.type === 'rules' && UI.modal.page) howPage(UI.modal.page, false);
  if (UI.shake) { const el = document.querySelector(UI.shake); if (el) el.classList.add('shake'); UI.shake = null; }
  if (UI.modal && UI.modal.type === 'results' && !UI.modal.seen) {          // the ending plays once, not on every redraw
    UI.modal.seen = true;
    if (!REDUCED) app.querySelectorAll('.res .tot td[data-n]').forEach((td) => {
      const to = +td.dataset.n, t0 = performance.now(), dur = 900;
      const tick = (t) => { if (!td.isConnected) return; const k = Math.min(1, (t - t0 - 500) / dur); td.textContent = k <= 0 ? 0 : k >= 1 ? ptsTxt(to) : Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); };
      td.textContent = 0; requestAnimationFrame(tick);
    });
  }
  // Too many melds for the mat: tip the table flatter (more depth per row) and lay it out again.
  if (UI.screen === 'game' && fitMelds() < .85 && UI.tilt > TILT_MIN) { UI.tilt = Math.max(TILT_MIN, UI.tilt - 6); render({ before, oldGame, closing, scrolled }); return; }
  if (UI.screen === 'game') fitPiles();
  if (before) { playFlights(before); if (oldStage && before.view !== UI.lastView) fadeLeavingMats(oldStage, oldGame.className, before.shown); }
  if (UI.sheetFocus) { UI.sheetFocus = false; const m = app.querySelector(':scope > .ov > .modal'); if (m) m.focus({ preventScroll: true }); }
  UI.drawnViewer = UI.viewer;
  hideFlying();
  if (window.Social) Social.afterRender();
}
window.addEventListener('resize', () => { if (UI.screen === 'game') render(); });

const isNative = () => !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
const isStandalone = () => isNative() || (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;   // the store apps are never "added to the home screen"
// the website on an iPhone or iPad (Safari, or a browser inside another app): the App Store app beats a home-screen icon
const iosWeb = () => !isNative() && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
const getAppLink = () => { const C = window.LIMPA_CONFIG || {}, id = C.appStoreId, pt = String(C.appStoreProvider || '').replace(/\D/g, '');
  return !id ? '' : pt ? `https://apps.apple.com/app/apple-store/id${id}?pt=${pt}&ct=website&mt=8` : `https://apps.apple.com/app/id${id}`; };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); UI.installEvt = e; });
window.addEventListener('appinstalled', () => { UI.installEvt = null; render(); });
function renderMenu() {
  const fan = [['S', 1], ['H', 13], ['D', 12]].map(([su, r], i) =>
    cardHTML({ id: 'm' + i, s: su, r }, '', `style="transform:translateX(${(i - 1) * 46}%) rotate(${(i - 1) * 9}deg)"`)).join('');
  return `<div class="screen menu"><div class="room"></div>
    ${window.Social ? Social.menuBar() : ''}
    <header class="brand">
      <div class="fan3" aria-hidden="true">${fan}</div>
      <h1 class="wordmark">Limpa<br><em>Canasta</em></h1>
      <div class="suitrow" aria-hidden="true"><span>${suitSvg('S')}</span><span class="r">${suitSvg('H')}</span><span>${suitSvg('C')}</span><span class="r">${suitSvg('D')}</span></div>
    </header>
    <div class="menu-col">
      ${resumeButtons()}
      <button class="btn big" data-act="new">${ic('cards')}Play on this phone</button>
      <button class="btn ghost big" data-act="createRoom">${ic('friends')}Play online with friends</button>
      <div class="links"><button class="link" data-act="join">Have a code? Join</button><button class="link" data-act="rules">How to play</button>${isStandalone() ? '' : iosWeb() && getAppLink() ? `<a class="link" href="${getAppLink()}" data-act="getApp">Get the iPhone app</a>` : '<button class="link" data-act="install">Add to home screen</button>'}<button class="link" data-act="shareApp" data-from="menu">${ic('share')}Share the app</button></div>
    </div></div>`;
}

function resumeButtons() {
  const h = readJSON('host'), g = readJSON('session'), l = !UI.G && !UI.net && savedLocal();
  let out = l ? `<button class="btn green big" data-act="resumeLocal">Resume your game</button>` : '';
  if (h && h.code && h.G && h.G.phase !== 'over' && fresh(h)) out += `<button class="btn green big" data-act="resumeHost">Resume your room ${esc(h.code)}</button>`;
  else if (h && h.code && !h.G && fresh(h)) out += `<button class="btn green big" data-act="resumeHost">Re-open your room ${esc(h.code)}</button>`;
  if (g && g.code && fresh(g)) out += `<button class="btn green big" data-act="rejoin">Rejoin room ${esc(g.code)}</button>`;
  return out;
}
function renderJoin() {
  const pf = profile();
  return `<div class="screen join"><div class="room"></div>
    <header class="topbar"><button class="iconbtn" data-act="home" aria-label="Back">${ic('back')}</button><h1>Join a game</h1><span class="tb-sp"></span></header>
    <div class="menu-col" style="align-items:stretch">
      <label for="nameIn" class="muted jl">Your name</label>
      <div class="namerow"><button class="ava" data-act="myAva" aria-label="Change your picture">${avaArt(pf.avatar)}</button><input id="nameIn" class="textin" autocorrect="off" spellcheck="false" autocapitalize="words" enterkeyhint="next" data-next="gidIn" value="${esc(pf.name)}" maxlength="14" autocomplete="off" /></div>
      <label for="gidIn" class="muted jl">Room code (from your friend's invite)</label>
      <input id="gidIn" class="textin code" placeholder="123456" maxlength="6" inputmode="numeric" pattern="[0-9]*" autocomplete="off" enterkeyhint="go" data-enter="doJoin" value="${esc(UI.joinCode || '')}" />
      <button class="btn big" data-act="doJoin">Join</button>
      <div class="joinmsg">${esc(UI.joinMsg)}</div>
    </div></div>`;
}

// One row on every phone: Copy is an icon button so Invite and WhatsApp keep their words at 320 px (room screen and in-game menu)
const shareRow = (code, note) => `<div class="sharerow">
      <button class="btn sm" data-act="share">${ic('share')}Invite</button>
      <a class="btn sm green" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareText(code))}">WhatsApp</a>
      <button class="btn sm ghost sq" data-act="copyLink" aria-label="Copy invite link">${ic('copy')}</button></div>
${note ? `<p class="sharenote">After you send it, come back to this screen: friends can only join while it's open.</p>` : ''}`;
function renderRoom() {
  const N = UI.net, L = UI.lobby, host = isHost();
  const stText = N.status === 'ready' || N.status === 'connected' ? 'Room open' : N.status === 'lost' ? 'Reconnecting…' : N.status === 'error' ? 'Not connected' : 'Connecting…';
  const stCls = N.status === 'ready' || N.status === 'connected' ? 'ok' : N.status === 'error' || N.status === 'lost' ? 'bad' : '';
  const head = `<div class="codebox"><small>ROOM CODE</small><b>${esc(N.code)}</b><span class="st ${stCls}">${stText}</span></div>`;
  if (!L) return `<div class="screen room-screen"><div class="room"></div>${head}<div class="muted" style="font-size:15px;text-align:center;text-wrap:balance">${esc({ broker: 'Reaching the matchmaking server…', dialing: 'Finding the host…',
    waiting: "Looking for the room… It isn't open right now. If the host is sharing the code, it opens as soon as they're back in Limpa Canasta." + (Date.now() - (N.t0 || Date.now()) > 30000 ? ' Check the code is right too.' : ''),
    answer: "Found the room. Waiting for the host's phone to answer: ask them to come back to Limpa Canasta.",
    linking: 'Found the host. Connecting, which can take a few seconds on a slow network…', hello: 'Found the host, joining…', retry: 'Slow connection, trying again…' }[N.stage] || 'Joining…')}</div>${N.waited ? `<p class="joinwait">Still trying <b id="joinT">${clock(Date.now() - (N.t0 || Date.now()))}</b> · for up to 3 minutes</p>` : ''}<button class="btn ghost sm" data-act="leaveRoom">${ic('back')}Cancel</button></div>`;
  // The same table as New game (Raghav, 14 Dec 2026: Open Items 14): your seat at the bottom, your partner opposite.
  // Under each seat a chip in the New game style says who sits there; on the host's phone it is the button that changes it.
  const me = host || !(N.mySeat >= 0 && N.mySeat < L.seats.length) ? 0 : N.mySeat;   // (the seat comes with the lobby; 0 if it ever didn't)
  const seat = (i) => {
    const sp = L.seats[i], mine = i === me, open = !sp.bot && !sp.joined && i > 0;
    const ava = mine ? `<button class="ava big" data-act="avaPick" data-seat="me" aria-label="Change your picture">${avaArt(sp.avatar)}</button>`
      : open ? `<span class="ava big open" aria-hidden="true">${ic('user')}</span>` : `<span class="ava big ro" aria-hidden="true">${avaArt(sp.avatar)}</span>`;
    const name = host && i === 0
      ? `<input class="sname" autocorrect="off" spellcheck="false" autocapitalize="words" enterkeyhint="done" data-seatname="0" value="${esc(sp.name)}" maxlength="14" aria-label="Your name" />`
      : `<span class="sname ro ${open ? 'wait' : ''}">${open ? 'Open seat' : esc(sp.name)}</span>`;
    const nm = esc(sp.name);
    let chip;
    if (sp.bot) chip = host ? `<button class="mode cpu" data-act="roomSeat" data-seat="${i}" data-mode="open" aria-label="${nm} is a computer player. Tap to open the seat for a friend">${ic('cpu')}Computer</button>` : `<span class="mode cpu">${ic('cpu')}Computer</span>`;
    else if (i === 0) chip = `<span class="mode host">Host</span>`;
    else if (mine) chip = `<span class="mode me">You</span>`;
    else if (sp.joined) chip = host ? `<button class="mode" data-act="roomSeat" data-seat="${i}" data-mode="kick" aria-label="Remove ${nm} from the room">${ic('x')}Remove</button>` : `<span class="mode ok">${ic('check')}Here</span>`;
    else chip = host ? `<button class="mode" data-act="roomSeat" data-seat="${i}" data-mode="cpu" aria-label="Open seat. Tap to give it to a computer player">${ic('plus')}Computer</button>` : `<span class="mode wait">Waiting…</span>`;
    return ava + name + chip;
  };
  const waiting = L.seats.filter((s) => !s.bot && !s.joined).length;
  const share = shareRow(N.code, !L.seats.some((x, i) => i && x.joined));
  let foot;
  if (host) foot = `${N.status === 'error' ? `<div class="joinmsg">${esc(N.error)}</div><button class="btn red" data-act="roomRetry">Try again</button>` : ''}
      ${ruleCard(L)}
      ${matchPicker(L, true, true)}
      ${levelPicker(L, L.seats.some((s) => s.bot))}
      <div class="lobby-foot room-foot"><button class="btn big" data-act="startRoom" ${waiting || N.status === 'error' ? 'disabled' : ''}>${waiting ? 'Waiting for ' + waiting + ' more' : ic('play', 'fill') + 'Start game'}</button></div>`;
  else foot = `${ruleCard(L)}${matchPicker(L, true, false)}<div class="lobby-foot room-foot"><p class="waitnote">Waiting for the host to start…</p></div>`;
  // Back sits top left as on New game, so Start gets the whole bottom bar; closing asks first once someone has joined
  const back = `<button class="iconbtn roomback" data-act="roomBack" aria-label="${host ? 'Close room' : 'Leave room'}">${ic('back')}</button>`;
  const table = seatTable(seat, `${teamNameIn(0, L, host)}<span class="vs">vs</span>${teamNameIn(1, L, host)}`, me, L.seats.length);
  return `<div class="screen room-screen"><div class="room"></div>${back}${head}${host ? share : ''}${table}${foot}</div>`;
}

// The four seats drawn around a small table: you at the bottom, your partner opposite, the other team left and right.
// Lines in each team's colour join partners, so "teammates sit opposite" needs no sentence (Raghav, 12 Dec 2026).
// seat(i) returns the inside of one seat; centre is what sits in the middle of the table.
const SEAT_POS = ['b', 'l', 't', 'r'];
// six seats (3 v 3): you at the bottom, then round the table clockwise; partners at the top corners, so each team's
// lines make a triangle and the two triangles cross
const SEAT_POS6 = ['b', 'bl', 'tl', 't', 'tr', 'br'];
// me turns the table so that seat sits at the bottom (the online room on a guest's phone); the partner lines swap
// colours with it, as the line from bottom to top then joins the other team.
function seatTable(seat, centre, me = 0, n = 4) {
  const lines = n === 6
    ? `<svg class="tri" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon class="t${me % 2}" points="50,90 16,26 84,26"/><polygon class="t${1 - me % 2}" points="16,74 50,10 84,74"/></svg>`
    : '<i class="pline v"></i><i class="pline h"></i>';
  const pos = n === 6 ? SEAT_POS6 : SEAT_POS;
  return `<div class="ntable n${n}"><div class="felt ${me % 2 ? 'sw' : ''}" aria-hidden="true">${lines}</div>
    <div class="tcentre">${centre}</div>
    ${Array.from({ length: n }, (_, i) => `<div class="nseat pos-${pos[(i - me + n) % n]} t${i % 2}">${seat(i)}</div>`).join('')}</div>`;
}
const LEVEL_NOTE = { easy: 'relaxed, misses chances. Good to learn on.', smart: 'solid, builds melds, watches the pile.', expert: 'plans turns ahead. Hard to beat.' };
// No heading over the two pickers: with Ranked/Practice added they did not fit above the Play bar on an iPhone.
// The note under each says what it is about instead.
function levelPicker(L, on) {
  return `<div class="skill" role="group" aria-label="Computer skill">
    <div class="segs">${LEVELS.map((v) => `<button class="seg ${L.level === v ? 'on' : ''}" data-act="level" data-level="${v}" aria-pressed="${L.level === v}" ${on ? '' : 'disabled'}>${LEVEL_NAME[v]}</button>`).join('')}</div>
    <p class="sknote">${on ? `<b>Computer:</b> ${LEVEL_NOTE[L.level]}` : 'No computer players in this game.'}</p></div>`;
}
// Ranked or Practice (Raghav, 12 Dec 2026). Ranked counts for your rating and turns move help off; Practice is for fun.
// Against the computer, ranked needs an account and exactly one person at the table; online, the server rates the
// players who have accounts once both teams' phones report the same result.
const acctIn = () => !!(window.Account && Account.configured && Account.state === 'in');
function matchState(L, online) {
  if (!window.Account || !Account.configured) return { show: false };
  const R = E.makeRules(L.rules);                 // ratings are for the classic 2 v 2 game only (the server rates 4 seats)
  if (R.players !== 4 || !E.isStandard(R)) return { show: true, can: false, why: (R.players === 6 ? '6 players' : onlyCards(R) ? 'Card points' : 'House rules') + ': practice only, not rated.' };
  if (online) return { show: true, can: true };
  const people = L.seats.filter((s) => !s.bot).length;
  if (people !== 1) return { show: true, can: false, why: people ? people + ' people sharing this phone: practice only.' : 'Four computers, nobody to rate: practice only.' };
  if (!acctIn()) return { show: true, can: false, signIn: true, why: 'Sign in to play ranked and get a rating.' };
  return { show: true, can: true };
}
const isRanked = (L, online) => !!(L && L.ranked && matchState(L, online).can);
function matchPicker(L, online, edit) {
  const m = matchState(L, online); if (!m.show) return '';
  const on = !!(m.can && L.ranked);
  // Online, each phone reports its own result, so a signed-out player's game counts for nobody on that phone:
  // say so where Ranked is shown, with the way to fix it (Open Items 19).
  const out = online && on && !acctIn();
  const signIn = `<button class="link inl" data-act="goAcct" data-from="room">Sign in</button>`;
  if (!edit) return `<p class="matchline ${on ? 'rk' : ''}">${on ? ic('trophy') + '<b>Ranked</b> · counts for ratings, no move help' : '<b>Practice</b> · not rated'}</p>${out ? `<p class="sknote outnote">Signed out: it won't count for you. ${signIn}</p>` : ''}`;
  const rank = m.signIn
    ? `<button class="seg" data-act="goAcct" data-from="ranked">${ic('trophy')}Ranked</button>`
    : `<button class="seg ${on ? 'on' : ''}" data-act="ranked" data-v="on" aria-pressed="${on}" ${m.can ? '' : 'disabled'}>${ic('trophy')}Ranked</button>`;
  const note = !m.can ? m.why : !on ? 'Just for fun: not rated, move help allowed.' : online ? 'Rated for everyone signed in. No move help.' : 'Counts for your rating. No move help.';
  return `<div class="skill match" role="group" aria-label="Ranked or practice">
    <div class="segs two">${rank}<button class="seg ${on ? '' : 'on'}" data-act="ranked" data-v="off" aria-pressed="${!on}">Practice</button></div>
    <p class="sknote">${out ? `Signed out: it won't count for you. ${signIn}` : esc(note)}</p></div>`;
}
const teamNameIn = (t, L, edit) => `<label class="tname t${t}">${teamSuit(t)}${edit ? `<input class="team-name" autocorrect="off" spellcheck="false" autocapitalize="words" enterkeyhint="done" data-team="${t}" value="${esc(L.teamNames[t])}" maxlength="16" aria-label="Team ${t + 1} name" />` : `<b>${esc(L.teamNames[t])}</b>`}</label>`;
function renderLobby() {
  const L = UI.lobby;
  const seat = (i) => {
    const sp = L.seats[i];
    return `<button class="ava big" data-act="avaPick" data-seat="${i}" aria-label="Change ${esc(sp.name || 'this player')}'s picture">${avaArt(sp.avatar)}</button>
      <input class="sname" autocorrect="off" spellcheck="false" autocapitalize="words" enterkeyhint="done" data-seatname="${i}" value="${esc(sp.name)}" maxlength="14" aria-label="Seat ${i + 1} name" />
      <button class="mode ${sp.bot ? 'cpu' : ''}" data-act="botToggle" data-seat="${i}" aria-pressed="${sp.bot}" aria-label="${sp.bot ? 'Computer player, tap for a person' : 'Person, tap for a computer player'}">${ic(sp.bot ? 'cpu' : 'user')}${sp.bot ? 'Computer' : 'Person'}</button>`;
  };
  const ready = L.seats.every((s) => s.name.trim());
  const bots = L.seats.some((s) => s.bot), people = L.seats.filter((s) => !s.bot).length;
  return `<div class="screen lobby"><div class="room"></div>
    <header class="topbar"><button class="iconbtn" data-act="home" aria-label="Back">${ic('back')}</button><h1>New game</h1><span class="tb-sp"></span></header>
    ${seatTable(seat, `${teamNameIn(0, L, true)}<span class="vs">vs</span>${teamNameIn(1, L, true)}`, 0, L.seats.length)}
    ${ruleCard(L)}
    ${matchPicker(L, false, true)}
    ${levelPicker(L, bots)}
    <div class="lobby-foot">${people > 1 && !matchState(L, false).show ? `<p class="passnote">${ic('users')}${people} people on this phone: pass it when it's their turn.</p>` : ''}
      <button class="btn big" data-act="play" ${ready ? '' : 'disabled'}>${ic('play', 'fill')}Play</button></div>
  </div>`;
}
/* ---------------- House rules (Raghav, 21 Dec 2026) ----------------
   "Add a option for 6 players: 3 decks instead of 2, melds of 9 not 7. Show requirements for the current one (one pure,
   one impure), give options to change. Option to disable the extra deck coming to the draw pile." A card on New game
   says the table's rules in one line and opens this sheet. Only the classic 2 v 2 game is rated. */
const outLine = (R) => { const more = R.outMelds - R.outPure;
  return R.outPure && more ? R.outPure + ' pure + ' + more + ' more' : R.outPure ? R.outPure + ' pure' : more + ' meld' + (more > 1 ? 's' : ''); };
// classic apart from card points: the card's title names the mode (at the end of the line it was cut off on most phones)
const onlyCards = (R) => R.cardPoints && E.isStandard(Object.assign({}, R, { cardPoints: false }));
const rulesTitle = (R) => (E.isStandard(R) ? 'Classic' : onlyCards(R) ? 'Card points' : 'House rules') + ' · ' + (R.players === 6 ? '3 v 3' : '2 v 2');
const rulesLine = (R) => `${R.cardPoints && !onlyCards(R) ? 'Card points · ' : ''}Melds of ${R.completeAt} · Out: ${outLine(R)}${R.deckToCentre ? '' : ' · Decks stay out'}`;
// Card points: what each card adds on top of the classic points (engine cardValue)
const CARD_VALS = [['A', '1½'], ['2', '2'], ['J', '3'], ['3–7', '½'], ['8–K', '1']];
const cardPointsNote = 'Every card also scores: A 1½, 2 scores 2, Joker 3, 3 to 7 ½, 8 to K 1. Melded cards count for their team, finished melds or not; cards left in a hand count for the other team. An extra deck nobody claimed counts for nobody.';
function ruleCard(L) {
  const R = E.makeRules(L.rules), edit = !isGuest();
  return `<button class="rulecard ${E.isStandard(R) ? '' : 'house'}" data-act="house" aria-label="${esc(rulesTitle(R) + '. ' + rulesLine(R) + '. ' + (edit ? 'Change the rules' : 'See the rules'))}">
    <span class="rc-mini n${R.players}" aria-hidden="true">${Array.from({ length: R.players }, (_, i) => `<i class="t${i % 2}"></i>`).join('')}</span>
    <span class="rc-t"><b>${esc(rulesTitle(R))}</b><small>${esc(rulesLine(R))}</small></span>
    <span class="rc-go" aria-hidden="true">${edit ? 'Change' : 'View'}${ic('chev')}</span></button>`;
}
function houseHTML(M) {
  const L = UI.lobby, R = E.makeRules(L.rules), edit = !isGuest(), B = M.bump || '';
  const C = R.players === 6 ? E.RULES6 : E.RULES4, pure = R.outPure, more = R.outMelds - R.outPure;
  const seats = (n) => `<span class="hs-seats n${n}" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="t${i % 2}"></i>`).join('')}</span>`;
  const players = [4, 6].map((n) => { const on = R.players === n, D = n === 6 ? E.RULES6 : E.RULES4;
    return `<button class="hs-opt ${on ? 'on' : ''}" data-act="hPlayers" data-n="${n}" aria-pressed="${on}" ${edit ? '' : 'disabled'}>${seats(n)}<b>${n} players</b><small>${n / 2} v ${n / 2} · ${D.decks} decks · ${D.handSize} cards each</small></button>`; }).join('');
  const step = (k, v, lo, hi, what) => `<span class="hs-step" role="group" aria-label="${what}">
      <button class="stp" data-act="hStep" data-k="${k}" data-d="-1" aria-label="Fewer ${what}" ${edit && lo ? '' : 'disabled'}>${ic('minus')}</button>
      <b class="hs-n ${B === k ? 'bump' : ''}">${v}</b>
      <button class="stp" data-act="hStep" data-k="${k}" data-d="1" aria-label="More ${what}" ${edit && hi ? '' : 'disabled'}>${ic('plus')}</button></span>`;
  const classic = (v, c) => (v === c ? '<em class="hs-cl">Classic</em>' : `<em class="hs-cl off">Classic ${c}</em>`);
  const cards = `<span class="hs-cards" aria-hidden="true">${Array.from({ length: R.completeAt }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span>`;
  const tiles = `<span class="hs-tiles" aria-hidden="true">${'<i class="p">Pure</i>'.repeat(pure)}${'<i>Pure or impure</i>'.repeat(more)}</span>`;
  const deckNote = R.deckToCentre ? 'When the centre runs out, an unclaimed deck is shuffled in. That team gets −100 and can\'t go out.'
    : 'Unclaimed decks stay out. When the centre runs out, the next turn is the last. Never claimed: −100.';
  return `<div class="ov"><div class="modal sheet house" role="dialog" aria-label="Table rules">
    <div class="hs-head"><h2>Table rules</h2><button class="iconbtn" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <p class="hs-sub">${edit ? 'For this table. Only the classic 2 v 2 game is rated.' : 'Set by the host.'}</p>
    <h3 class="hs-h">Players</h3><div class="hs-opts">${players}</div>
    <h3 class="hs-h">A meld is complete at</h3>
    <div class="hs-row">${cards}<span class="hs-val">${step('completeAt', R.completeAt, R.completeAt > 5, R.completeAt < 10, 'cards per meld')}<small>cards ${classic(R.completeAt, C.completeAt)}</small></span></div>
    <h3 class="hs-h">To go out, your team needs</h3>
    <div class="hs-out">${tiles}
      <div class="hs-line"><span>Pure melds<small>No wildcard</small></span>${step('outPure', pure, pure > 0 && pure + more > 1, pure + more < 4, 'pure melds')}</div>
      <div class="hs-line"><span>More melds<small>Pure or impure</small></span>${step('outMore', more, more > 0 && pure + more > 1, pure + more < 4, 'other melds')}</div>
      <p class="hs-fixed">${ic('check')}Plus its extra deck claimed, and one of its cards melded. ${R.outMelds === C.outMelds && pure === C.outPure ? '<em class="hs-cl">Classic</em>' : `<em class="hs-cl off">Classic: ${outLine(C)}</em>`}</p></div>
    <h3 class="hs-h">Extra decks</h3>
    <div class="rows"><button class="row" data-act="hDecks" aria-pressed="${R.deckToCentre}" ${edit ? '' : 'disabled'}>${ic('deck')}<span class="rl">Go into the centre stack<small>${deckNote}</small></span><span class="sw" aria-hidden="true"></span></button></div>
    <h3 class="hs-h">Scoring</h3>
    <div class="rows"><button class="row" data-act="hCards" aria-pressed="${R.cardPoints}" ${edit ? '' : 'disabled'}>${ic('cards')}<span class="rl">Card points<small>${R.cardPoints ? 'Melded cards count for their team, cards left in a hand for the other team.' : 'Every card scores too, on top of the classic points.'}</small></span><span class="sw" aria-hidden="true"></span></button>
      ${R.cardPoints ? `<div class="hs-vals" role="img" aria-label="Card values: ace 1 and a half, 2 scores 2, Joker 3, 3 to 7 a half, 8 to king 1">${CARD_VALS.map(([c, v]) => `<span><b>${c === 'J' ? suitSvg('J') : c}</b><i>${v}</i></span>`).join('')}</div>` : ''}</div>
    <div class="hs-foot">${edit && !E.isStandard(R) ? `<button class="btn ghost sm" data-act="hReset">Back to classic</button>` : '<span></span>'}<button class="btn sm" data-act="close">Done</button></div>
  </div></div>`;
}
// A change to the table's rules: a new table size starts from that size's classic rules (the extra-deck switch stays)
function setRules(patch, bump) {
  const L = UI.lobby; if (!L || isGuest()) return;
  const cur = E.makeRules(L.rules);
  const next = patch.players && patch.players !== cur.players ? E.makeRules({ players: patch.players, deckToCentre: cur.deckToCentre, cardPoints: cur.cardPoints }) : E.makeRules(Object.assign({}, cur, patch));
  if (isHost() && L.seats.slice(next.players).some((s) => s.joined)) { toast('Someone is in seat 5 or 6. Remove them first.', 'err'); return; }
  L.rules = next; fitSeats(L); store.set('rules', JSON.stringify(next));
  if (isHost()) broadcastLobby();
  if (UI.modal) UI.modal.bump = bump || '';
  render(); if (UI.modal) UI.modal.bump = '';
}
function renderAvaPick(M) {
  const cur = M.seat === 'me' ? profile().avatar : UI.lobby && UI.lobby.seats[M.seat] ? UI.lobby.seats[M.seat].avatar : '';
  const taken = new Set(M.seat === 'me' || !UI.lobby ? [] : UI.lobby.seats.filter((s, i) => i !== M.seat).map((s) => s.avatar));
  return `<div class="ov"><div class="modal sheet avapick" role="dialog" aria-label="Pick a picture">
    <h2>Pick a picture</h2>
    <div class="avagrid">${AVATARS.map((a) => `<button class="avaopt ${a === cur ? 'on' : ''} ${taken.has(a) ? 'taken' : ''}" data-act="pickAva" data-a="${a}" aria-pressed="${a === cur}" aria-label="${esc(window.LimpaAvatars ? LimpaAvatars.name(a) : a)}">${avaArt(a)}</button>`).join('')}</div>
    <button class="btn ghost sm" data-act="close">Done</button></div></div>`;
}

const stackEdge = (n) => {
  const k = Math.max(1, Math.min(6, Math.ceil(n / 6))); const s = [];
  for (let i = 1; i <= k; i++) s.push(`${i}px ${i}px 0 ${i % 2 ? 'var(--back-2)' : 'var(--paper)'}`);
  return s.join(',');
};

function deckHTML(t, cls) {
  const T = UI.G.teams[t];
  // a tab on the edge of the team's mat, not inside it: the mat is for melds (Raghav, 7 Dec 2026)
  return T.deckStatus === 'unclaimed' ? `<div class="xdeck ${cls || ''}" aria-hidden="true" title="${esc(T.name)}'s extra deck: claim it by emptying your hand"><div class="back dstack"></div><span>Extra deck</span></div>` : '';
}

function renderGame() {
  const G = UI.G;
  const viewer = UI.viewer;
  const myTeam = E.teamOf(viewer), oppTeam = 1 - myTeam;
  const myTurn = !G.seats[G.turn].bot && G.turn === viewer && UI.cover === null && G.phase !== 'over' && !UI.spinning;
  const showHand = !!UI.net || humans().length <= 1 || G.turn === viewer || G.phase === 'over';
  const playPhase = myTurn && G.phase === 'play';
  const cards = handOf(viewer);
  const M = UI.M = metrics(cards.length, showHand, G.phase === 'over');
  setVars(M);

  const sc = G.teams.map(E.teamScore), was = UI.lastScores && UI.lastScores.g === G ? UI.lastScores.v : sc;   // a score that just changed bumps
  UI.lastScores = { g: G, v: sc };
  const scoreChip = (t) => `<span class="score t${t} ${t === myTeam ? 'mine' : ''}" role="img" aria-label="${esc(G.teams[t].name)}${t === myTeam ? ', your team' : ''}: ${ptsTxt(sc[t])} points"><span class="tn">${esc(G.teams[t].name)}</span><span class="n ${sc[t] !== was[t] ? (sc[t] > was[t] ? 'up' : 'down') : ''}">${ptsTxt(sc[t])}</span></span>`;
  const NS = G.seats.length, seatAt = (k) => (viewer + k) % NS;
  const seatChip = (seat, pos) => {
    const s = G.seats[seat];
    const on = G.turn === seat && G.phase !== 'over' && !UI.spinning;
    const say = `${s.name}, ${s.team === myTeam ? (NS === 6 ? 'your team' : 'your partner') : 'other team'}, ${s.hand.length} card${s.hand.length === 1 ? '' : 's'}${on ? ', playing now' : ''}${s.away ? ', lost connection' : ''}`;
    return `<div class="seat ${pos} ${on ? 'turn' : ''}" data-seat="${seat}" style="--tcrgb:var(--t${s.team}rgb)" role="img" aria-label="${esc(say)}">
      <div class="nm"><span class="sava" aria-hidden="true">${avaArt(s.avatar)}</span><span class="snm">${esc(s.name)}${s.away ? ' ⚠' : ''}</span></div></div>`;
  };
  // Face-down hand with the player's real card count.
  const fan = (pos, seat) => {
    let h = ''; const N = Math.max(1, G.seats[seat].hand.length), st = Math.min(6, 50 / Math.max(1, N - 1));
    for (let i = 0; i < N; i++) h += `<i class="back" style="--a:${((i - (N - 1) / 2) * st).toFixed(1)}deg"></i>`;
    return `<div class="fan fan-${pos}" aria-hidden="true">${h}</div>`;
  };

  const zone = (t, own) => {
    const T = G.teams[t];
    const melds = T.melds.length
      ? T.melds.map((m) => meldHTML(m, own && playPhase, own && hintOn && H.meldId === m.id)).join('')
      : `<div class="empty">${own ? 'No melds yet. Select 3+ cards and tap New.' : 'No melds yet.'}</div>`;
    const say = `${T.name} melds, ${own ? 'your team' : 'other team'}${T.deckStatus === 'unclaimed' ? ', extra deck not claimed yet' : T.deckStatus === 'forfeited' ? ', extra deck lost' : ''}`;
    return `<div class="zonewrap ${own ? 'own' : 'opp'} t${t}" style="--tcrgb:var(--t${t}rgb)">
      <span class="zlabel" aria-hidden="true">${suitSvg('DC'[t])} ${esc(T.name)}</span>${deckHTML(t, own && tip && tip.t.id === 'deck' ? 'guideg' : '')}
      <div class="zone" id="${own ? 'ownArea' : 'oppArea'}" role="region" aria-label="${esc(say)}"><div class="melds">${melds}</div></div></div>`;
  };

  const canDraw = myTurn && G.phase === 'draw' && G.stack.length;
  const canPick = myTurn && G.phase === 'draw' && G.discard.length && !G.pileRefused;
  const top = G.discard[G.discard.length - 1];
  const hist = G.discard.slice(0, -1).reverse();
  const pileSay = top ? `discard pile, ${G.discard.length} card${G.discard.length === 1 ? '' : 's'}: ${sayCard(top)} on top${hist.length ? ', then ' + hist.slice(0, 6).map(sayCard).join(', ') : ''}` : '';

  const stage = stageOf(G, myTurn);
  if (UI.peekStage !== stage) { UI.peek = null; UI.peekStage = stage; }
  const H = stage !== 'watch' && !G.ranked ? currentHint(stage) : null;   // the suggestion for this step; none in a ranked game
  const hintOn = !!H && (setting.hints() || UI.helpShown);            // shown automatically (setting) or after tapping Help
  const tip = guideTip(stage, myTurn);                                // a first-game tip, if one is due
  const hl = hintOn && H.cards ? new Set(H.cards) : new Set();
  const returnBtn = myTurn && G.mustUse, endBtn = myTurn && G.finalTurn && !G.mustUse;
  // plain-language instruction for this step
  const who = G.seats[G.turn];
  // no instruction panel: the buttons say what to do. Only exceptions are spelled out.
  let g1 = '', g2 = '';
  if (UI.spinning || G.phase === 'over') g1 = '';
  else if (stage === 'watch') { if (who.away) g1 = who.name + ' lost connection'; }
  else if (hintOn) g1 = '💡 ' + H.text;
  else if (G.mustUse && stage === 'play') g1 = 'Use the glowing card, or Return.';
  else if (G.finalTurn && stage === 'draw') g1 = 'Last turn: take the pile or end.';
  const deckNote = stage === 'play' && G.teams[myTeam].deckStatus === 'claimed' && !G.teams[myTeam].deckUsed;
  const stageView = stage === 'draw' ? 'piles' : stage === 'play' ? 'mine' : 'all';   // big and simple by default; All is one tap away
  // A move that sends a card somewhere and also changes the view (draw, take the pile, throw) plays in two beats: the
  // card lands first, then the table changes. Both at once read as everything moving (Raghav, 13 Dec 2026).
  if (!UI.peek && !REDUCED && UI.actor && /^(draw|pickup|discard|timeout)$/.test(UI.actor.type) && UI.lastView && stageView !== UI.lastView && !UI.viewHold) {
    const hold = UI.viewHold = { v: UI.lastView };
    UI.viewSettle = performance.now() + FLY_MS + 90 + 330;          // the card has landed and the table has finished changing
    setTimeout(() => { if (UI.viewHold !== hold) return; UI.viewHold = null; UI.viewSettle = performance.now() + 420; if (UI.screen === 'game') render(); }, FLY_MS + 90);
  }
  const viewNow = UI.peek || (UI.viewHold ? UI.viewHold.v : stageView);
  const entering = UI.lastStage !== stage || UI.lastView !== viewNow;
  UI.lastStage = stage; UI.lastView = viewNow;
  const showOwn = viewNow === 'all' || viewNow === 'mine';          // by default the whole table is shown
  const showOpp = viewNow === 'all' || viewNow === 'opp';
  const pilesBig = viewNow === 'piles';
  const views = `<div class="views" role="group" aria-label="What to look at">${[['mine', 'Your melds'], ['opp', 'Their melds'], ['piles', 'Pile'], ['all', 'All']].map(([v, t]) =>
    `<button class="vchip ${viewNow === v ? 'on' : ''}" data-act="peek" data-v="${v}" aria-pressed="${viewNow === v}">${t}</button>`).join('')}</div>`;

  const mid = `<div class="mid" id="piles" data-drop="discard">
      <svg class="dir" viewBox="0 0 40 30" aria-hidden="true"><path d="M4 25C6 9 25 4 32 15" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><path d="M37.1 11.8 36.8 22.6 26.9 18.2z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>
      <div class="stackwrap">${G.stack.length
        ? `<div class="back stackcard ${canDraw ? 'can' : ''} ${hintOn && H.target === 'stack' ? 'hintg' : ''}" style="--th:${stackEdge(G.stack.length)}" ${canDraw ? `data-act="draw" role="button" tabindex="0" aria-label="Draw from centre, ${G.stack.length} cards left"` : `role="img" aria-label="Centre stack, ${G.stack.length} cards left"`}></div>`
        : '<div class="slot">Empty</div>'}${G.stack.length ? `<span class="count" aria-hidden="true">${G.stack.length}</span>` : ''}</div>
      <div class="topwrap">${top
        ? cardHTML(top, 'topdis ' + (canPick ? 'can' : '') + (hintOn && H.target === 'pile' ? ' hintg' : ''), canPick ? `data-act="pickup" role="button" tabindex="0" aria-label="Take the ${esc(pileSay)}"` : `role="img" aria-label="${esc(pileSay[0].toUpperCase() + pileSay.slice(1))}"`)
        : '<div class="slot">Drop to throw</div>'}</div>
      <div class="history" id="history" aria-hidden="true">${hist.map((c) => cardHTML(c, 'tc')).join('')}</div>
    </div>`;

  const selIds = [...UI.sel];
  const selCards = selIds.map((id)=>G.seats[viewer].hand.find((c)=>c.id===id)).filter(Boolean);
  let newValid = false;
  if (playPhase && selCards.length >= 3) {
    const sets = G.teams[myTeam].melds.filter((m)=>m.type==='set').length;
    newValid = E.checkNewMeld(selCards, sets).ok
      && E.apply(JSON.parse(JSON.stringify(G)), viewer, { type: 'newMeld', cardIds: withMust(selIds) }).ok;   // green only if the rules will accept it
  }
  const on = playPhase;
  const thrower = selCards.length === 1 ? E.cardName(selCards[0]) : '';
  const helpBtn = `<button class="btn ghost help ${hintOn ? 'on' : ''}" data-act="help" ${H ? '' : 'disabled'} aria-label="${hintOn ? 'Do the suggested move for me' : 'Show me what to do'}">${hintOn ? 'Do it ✓' : '💡 Help'}</button>`;
  let ctl = '';
  const helpSlot = setting.hints() && !G.ranked ? helpBtn : '';
  if (stage === 'draw') ctl = `<span class="ctl">${helpSlot}
      <button class="btn ghost" data-act="pickup" ${canPick ? '' : 'disabled'}>Take pile</button>
      ${G.finalTurn && !G.stack.length ? `<button class="btn red" data-act="endGame">End game</button>` : `<button class="btn" data-act="draw" ${canDraw ? '' : 'disabled'}>Draw card</button>`}</span>`;
  else if (stage === 'play') ctl = `<span class="ctl">${helpSlot}
      ${returnBtn ? `<button class="btn" data-act="returnPile" aria-label="Return the pile and draw instead">↩ Return</button>` : ''}
      <button class="btn ${newValid ? 'green place' : ''}" data-act="newMeld" id="newBtn" ${on && selCards.length >= 3 ? '' : 'disabled'}>${newValid ? 'Place ✓' : 'New meld'}</button>
      ${returnBtn ? '' : endBtn ? `<button class="btn red" data-act="endGame">End game</button>` : `<button class="btn red" data-act="discard" id="throwBtn" ${selCards.length === 1 && !G.finalTurn ? '' : 'disabled'} ${thrower ? `aria-label="Throw the ${sayCard(selCards[0])}"` : ''}>${thrower ? 'Throw ' + esc(thrower) : 'Throw'}</button>`}</span>`;
  else if (G.phase === 'over') ctl = `<span class="ctl"><button class="btn" data-act="results">Back to results</button></span>`;   // "View table" (Raghav, 14 Dec 2026: add a back button)
  else if (stage === 'watch' && UI.net && G.phase !== 'over' && !who.bot && !who.away && G.turn !== viewer) ctl = `<span class="ctl"><button class="btn" data-act="buzz" aria-label="Ring ${esc(who.name)}">🔔 Ring ${esc(who.name)}</button></span>`;
  else if (stage === 'watch' && G.phase !== 'over' && !UI.spinning) ctl = `<span class="ctl"><span class="status">${who.away ? `<span class="stx"><span class="stn">${esc(who.name)}</span><span class="stv">&nbsp;lost connection</span></span>` : who.name === 'You' ? 'Your turn' : `<span class="sava" aria-hidden="true">${avaArt(who.avatar)}</span><span class="stx"><span class="stn">${esc(who.name)}</span><span class="stv">&nbsp;is ${who.bot ? 'thinking' : 'playing'}<span class="dots"></span></span></span>`}</span></span>`;
  else ctl = '<span class="ctl"></span>';

  const showTimer = myTurn && G.phase === 'draw' && UI.deadline;
  const msLeft = showTimer ? Math.max(0, UI.deadline - Date.now()) : 0;
  const ringStyle = showTimer ? `--ringbg:${ringBg(msLeft / (E.CFG.drawSeconds * 1000), msLeft <= 10000)}` : '';
  const me = G.seats[viewer];
  const meBlock = `<div class="me ${myTurn ? 'turn' : ''}" style="--tcrgb:var(--t${myTeam}rgb)">
      <div class="ring" id="myRing" style="${ringStyle}"><div class="ava">${avaArt(me.avatar)}</div>${showTimer ? `<span class="chip ${msLeft <= 10000 ? 'low' : ''}" id="timer">⏱ ${Math.ceil(msLeft / 1000)}s</span>` : ''}</div>
      <div class="nm you">${esc(me.name)}</div></div>`;

  let handHTML;
  if (showHand) {
    handHTML = `<div class="hand" id="hand" role="group" aria-label="Your hand, ${cards.length} card${cards.length === 1 ? '' : 's'}">` + cards.map((c, i) => {
      const row = Math.floor(i / M.per), col = i % M.per;
      const inRow = Math.min(M.per, cards.length - row * M.per);
      const x = (col - (inRow - 1) / 2) * M.step;
      const rot = Math.asin(Math.max(-.95, Math.min(.95, x / M.R))) * 180 / Math.PI;
      const cls = ['hc'];
      if (UI.sel.has(c.id)) cls.push('sel');
      if (G.mustUse === c.id) cls.push('must');
      if (hl.has(c.id)) cls.push('hintc');
      if (G.lastDrawn === c.id && G.turn === viewer && G.phase === 'play' && G.drewFrom === 'stack') cls.push('fresh');
      if (UI.dealing) cls.push('deal');
      const style = `style="--rot:${rot.toFixed(2)}deg;--org:50% ${(M.hh / 2 + M.R).toFixed(1)}px;top:${(row * M.rowStep).toFixed(1)}px;z-index:${i + 1};${UI.dealing ? `animation-delay:${i * 45}ms` : ''}"`;
      const say = sayCard(c) + (G.mustUse === c.id ? ', must use' : '') + (c.x !== undefined ? ', extra-deck card' : '') + (cls.includes('fresh') ? ', just drawn' : '');
      return cardHTML(c, cls.join(' '), `data-act="sel" data-drag="hand" data-id="${c.id}" data-drop="hand:${c.id}" ${style} role="button" tabindex="0" aria-pressed="${UI.sel.has(c.id)}" aria-label="${say}"`,
        c.x !== undefined ? '<i class="xd" title="Extra-deck card"></i>' : '');
    }).join('') + '</div>';
  } else {
    handHTML = `<div class="hand"><div class="hidden"><div class="back"></div><span>Hand hidden while others play</span></div></div>`;
  }

  return `<div class="game stage-${stage} ${entering ? 'enter' : ''} ${showOwn ? 'show-own' : ''} ${showOpp ? 'show-opp' : ''} ${pilesBig ? 'piles-big' : 'piles-small'}">
    <div class="room"></div>
    <div class="stage"><div class="plane" id="plane">
      <div class="tablefill"></div>
      ${fan('l', seatAt(1))}${fan('t', seatAt(2))}${fan('r', seatAt(3))}
      ${zone(oppTeam, false)}
      ${mid}
      ${zone(myTeam, true)}
    </div></div>
    <div class="hud">
      ${G.phase === 'over' ? `<button class="iconbtn" data-act="results" aria-label="Back to results">${ic('back')}</button>` : '<button class="iconbtn" data-act="menu" aria-label="Menu"><i></i><i></i><i></i></button>'}
      <div class="scorebar">${scoreChip(myTeam)}${G.ranked ? `<span class="vs rk" role="img" aria-label="Ranked game" title="Ranked game">${ic('trophy')}</span>` : '<span class="vs" aria-hidden="true">vs</span>'}${scoreChip(oppTeam)}</div>
      <button class="iconbtn" data-act="rules" aria-label="How to play">?</button>
    </div>
    <div class="seats n${NS}">${NS === 6 ? [1, 2, 3, 4, 5].map((k) => seatChip(seatAt(k), 'p' + k)).join('') : seatChip(seatAt(1), 'l') + seatChip(seatAt(2), 't') + seatChip(seatAt(3), 'r')}</div>
    <div class="dock">
      <div class="cta">${guideHTML(tip)}${views}${g1 || deckNote ? `<div class="guide">${g1 ? `<div class="g1">${esc(g1)}</div>` : ''}${deckNote ? '<div class="g3"><i class="xdi" aria-hidden="true"></i>Meld an orange-dot card (extra deck).</div>' : ''}</div>` : ''}</div>
      <div class="actions">${meBlock}${ctl}</div>
      <div class="handwrap">${handHTML}</div>
    </div>
  </div>`;
}

function meldStatus(m) {
  const n = E.meldCards(m).length;
  const pureNow = E.meldPure(m);
  if (m.scored === 'timpa') return { cls:'timpa locked', text:'🔒 TIMPA' };
  if (E.isClosed(m) && E.isTimpa(m)) return { cls:'timpa locked', text:'🔒 TIMPA · end of turn' };
  const lock = E.isClosed(m) ? '🔒 ' : '';
  if (m.scored === 'pure' && !pureNow) return { cls:'impure', text: lock + '→ impure' };
  if (m.scored) return { cls: m.scored, text: lock + '✓ ' + n };
  if (E.isComplete(m)) return { cls: pureNow ? 'pure' : 'impure', text: lock + n + ' · end of turn' };
  return { cls:'', text: n + '/' + (m.need || 7) };
}

// The meld detail's one-line status, in words
function meldSummary(m) {
  const n = E.meldCards(m).length, pure = E.meldPure(m);
  if (m.scored === 'timpa' || (E.isClosed(m) && E.isTimpa(m))) return 'Timpa: 13 natural cards, locked' + (m.points ? ', ' + m.points + ' points' : '');
  if (m.scored) return 'Completed, ' + (m.scored === 'pure' && !pure ? 'turning impure at the end of the turn' : m.scored + ', ' + m.points + ' points');
  if (E.isComplete(m)) return 'Completed: scores ' + (pure ? 'as pure (200)' : 'as impure (100)') + ' at the end of the turn';
  const need = m.need || E.CFG.completeAt, left = need - n;
  return 'Completes at ' + need + ' cards: ' + left + ' more to go';
}

// A meld in one sentence for screen readers: "Pure run of Spades, 4 cards: 9, 10, Jack, Queen. Completes at 7 cards: 3 more to go"
function sayMeld(m) {
  const cards = m.type === 'seq' ? m.slots : m.cards.map((c) => ({ c, r: m.rank }));
  const list = cards.map((x) => (m.type === 'seq'
    ? (E.isNaturalAt(x.c, x.r, m.suit) ? rankWord(x.r) : sayCard(x.c) + ' as ' + rankWord(x.r))
    : x.c.s === 'J' ? 'Joker' : x.c.r !== m.rank ? sayCard(x.c) + ' (wild)' : SUIT_WORD[x.c.s])).join(', ');
  const head = m.type === 'seq' ? (E.meldPure(m) ? 'Pure run of ' : 'Run of ') + SUIT_WORD[m.suit] : 'Set of ' + E.rankPlural(m.rank);
  return `${head}, ${cards.length} cards: ${list}. ${meldSummary(m)}`;
}
function meldHTML(m, droppable, hinted) {
  const cards = m.type === 'seq' ? m.slots : m.cards.map((c)=>({ c, r:m.rank }));
  const st = meldStatus(m);
  const canDrop = droppable && !E.isClosed(m);
  const items = cards.map((s)=>{
    const wild = m.type === 'seq' ? !E.isNaturalAt(s.c, s.r, m.suit) : (s.c.s === 'J' || s.c.r !== m.rank);
    const tag = wild && m.type === 'seq' ? `<span class="rep">=${E.rankTxt(s.r)}</span>` : '';
    return cardHTML(s.c, 'tc' + (wild?' wild':''), (m.type==='seq' ? `data-r="${s.r}" ` : '') + 'aria-hidden="true"', tag);
  }).join('');
  return `<div class="meld ${st.cls} ${canDrop?'dropok':''} ${hinted ? 'hintm' : ''}" data-act="openMeld" data-meld="${m.id}" ${canDrop?`data-drop="meld:${m.id}"`:''} id="meld-${m.id}" role="button" tabindex="0" aria-label="${esc(sayMeld(m))}">
    ${st.cls ? `<span class="badge" aria-hidden="true">${st.cls.includes('timpa') ? 'TIMPA' : '✓'}</span>` : ''}${items}</div>`;
}

function renderCover() {
  const s = UI.G.seats[UI.cover]; const T = UI.G.teams[s.team];
  return `<div class="ov"><div class="modal passbox">
    <div class="muted">Pass the phone to</div>
    <div class="ava">${avaArt(s.avatar)}</div>
    <h2>${esc(s.name)}</h2><div class="muted" style="margin-bottom:14px">${teamSuit(s.team)} Team ${esc(T.name)}</div>
    <button class="btn" data-act="reveal">I'm ${esc(s.name)}, show my cards</button>
  </div></div>`;
}

function renderModal() {
  const M = UI.modal; const G = UI.G;
  const sm = window.Social && Social.modal(M); if (sm) return sm;
  if (M.type === 'spin') {
    const s = G.seats[M.seat];
    return `<div class="ov"><div class="modal passbox spinner">
      <div class="muted">${M.done?'First to play':'Choosing who starts…'}</div>
      <div class="ava">${avaArt(s.avatar)}</div><h2>${esc(s.name)}</h2>
      <div class="muted">${teamSuit(s.team)} Team ${esc(G.teams[s.team].name)}</div></div></div>`;
  }
  if (M.type === 'install') {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return `<div class="ov"><div class="modal"><h2>Add to home screen</h2>
      <ol class="how">${ios
        ? '<li>Tap the <b>Share</b> button (square with an arrow) at the bottom of Safari.</li><li>Scroll and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. Open it from the new icon: it runs full screen.</li>'
        : '<li>Tap the <b>⋮ menu</b> in your browser.</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Open it from the new icon: it runs full screen.</li>'}</ol>
      ${ios ? '<p class="muted" style="font-size:14px">On iPhone this only works in Safari.</p>' : ''}
      <div style="text-align:right;margin-top:10px"><button class="btn" data-act="close">Got it</button></div></div></div>`;
  }
  if (M.type === 'avaPick') return renderAvaPick(M);
  if (M.type === 'house' && UI.lobby) return houseHTML(M);
  if (M.type === 'rules') return howtoHTML(M.page);
  if (M.type === 'quitAsk') return quitAskHTML(M);
  if (M.type === 'confirmImpure') {
    return `<div class="ov"><div class="modal" style="text-align:center">
      <h2>Make this meld impure?</h2>
      <p>Adding a wildcard turns this completed <b>pure</b> meld <b>impure</b>. It will drop from <b>200 to 100</b> at the end of your turn, and it won't count as your team's pure meld for going out.</p>
      <div class="bigrow"><button class="btn ghost" data-act="close">Cancel</button><button class="btn red" data-act="confirmImpure">Continue</button></div>
    </div></div>`;
  }
  if (M.type === 'menu' && UI.net) {
    return `<div class="ov"><div class="modal">
      <h2>Room ${esc(UI.net.code)}</h2>
      <p class="muted" style="margin:0 0 12px">${isHost() ? "You're the host: the game runs on this phone, so keep this page open." : 'You are playing on your own phone. The host runs the game.'}</p>
      ${isHost() ? shareRow(UI.net.code) : ''}
      <h3>Settings</h3>${settingsRows()}
      <div class="bigrow">
        <button class="btn" data-act="close" style="flex-basis:100%">Resume</button>
        <button class="btn ghost" data-act="rules">How to play</button>
        <button class="btn ghost danger" data-act="quit">${isHost() ? 'Close room' : 'Leave'}</button>
      </div></div></div>`;
  }
  if (M.type === 'menu') {
    return `<div class="ov"><div class="modal">
      <h2>Menu</h2>
      <h3>Players</h3>
      <div class="rows">${G.seats.map((s, i) => `<div class="row" style="cursor:default"><span class="ava" style="width:34px;height:34px;font-size:18px">${avaArt(s.avatar)}</span>
        <span class="rl">${esc(s.name)}<small>${esc(G.teams[s.team].name)}</small></span>
        <button class="toggle ${s.bot ? 'on' : ''}" data-act="seatBot" data-seat="${i}" aria-pressed="${s.bot}">${s.bot ? 'Computer' : 'Person'}</button></div>`).join('')}</div>
      <p class="note">${G.ranked && G.phase !== 'over' ? `${ic('trophy')}Ranked game. Leaving or a new deal counts as a loss; switching a seat makes it practice.` : 'Switch any seat between a person and the computer, even mid-game.'}</p>
      <h3>Settings</h3>${settingsRows()}
      <div class="bigrow">
        <button class="btn" data-act="close" style="flex-basis:100%">Resume</button>
        <button class="btn ghost" data-act="rules">How to play</button>
        <button class="btn ghost" data-act="redeal">New deal</button>
        <button class="btn ghost danger" data-act="quit">Quit</button>
      </div></div></div>`;
  }
  if (M.type === 'deckTip') {
    return `<div class="ov"><div class="modal" style="text-align:center">
      <h2>Extra deck claimed</h2>
      <p>${M.now ? 'Your team\'s 11 extra cards are now in your hand, marked with an <b style="color:var(--orange)">orange dot</b>. Keep playing this turn.' : 'Your team\'s 11 extra cards are in your hand, marked with an <b style="color:var(--orange)">orange dot</b>. You can play them from your next turn.'}</p>
      <p style="text-align:left;margin:6px 0 0">Remember:<br>• Meld <b>at least one</b> orange-dot card, or your team loses <b>100 points</b>.<br>• To go out you need that, plus <b>2 finished melds</b>, one of them pure.</p>
      <div class="bigrow"><button class="btn" data-act="close">Got it</button></div>
    </div></div>`;
  }
  if (M.type === 'meld') {
    const m = [...G.teams[0].melds, ...G.teams[1].melds].find((x)=>x.id===M.meldId);
    if (!m) return '';
    const own = m.team === E.teamOf(UI.viewer);
    const cards = m.type === 'seq' ? m.slots : m.cards.map((c)=>({ c, r:m.rank }));
    const items = cards.map((s)=>{
      const wild = m.type === 'seq' ? !E.isNaturalAt(s.c, s.r, m.suit) : (s.c.s==='J'||s.c.r!==m.rank);
      return cardHTML(s.c, 'tc'+(wild?' wild':''), '', wild ? `<span class="rep">${m.type==='seq'?'='+E.rankTxt(s.r):'wild'}</span>` : '');
    }).join('');
    const st = meldStatus(m);
    let note;
    if (E.isClosed(m)) note = E.isTimpa(m) ? 'Timpa: 13 natural cards of one suit. It is locked and no cards can be added.' : 'This 13-card meld has a wildcard, so it scores as impure (100) and is closed. It can never become a Timpa.';
    else if (own) note = 'To add a wildcard, drag it from your hand to the exact spot on this meld. A wildcard only moves when a natural card takes its spot. Adding a wildcard to a completed pure meld makes it impure (200 → 100).';
    else note = 'Opponent meld (view only).';
    return `<div class="ov"><div class="modal">
      <h2>${m.type==='seq'?`<span class="msuit ${'HD'.includes(m.suit) ? 'r' : ''}" aria-label="${{ S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' }[m.suit]}">${suitSvg(m.suit)}</span> sequence`:'Set of '+E.rankPlural(m.rank)} · ${cards.length} cards</h2>
      <div class="muted" style="font-size:15px">${esc(meldSummary(m))}</div>
      <div class="bigmeld">${items}</div>
      <p class="muted">${note}</p>
      <div style="text-align:right"><button class="btn" data-act="close">Close</button></div>
    </div></div>`;
  }
  if (M.type === 'results') {
    const R = G.result; const b = R.breakdown;
    const win = R.winner === null ? "It's a draw" : esc(b[R.winner].name) + ' wins';
    // how it ends for whoever holds this phone: their team won, lost, or (people on both teams of one phone) simply a winner
    const mine = E.teamOf(UI.viewer), both = !UI.net && new Set(humans().map(E.teamOf)).size > 1;
    const mood = R.winner === null ? 'draw' : (both || R.winner === mine) ? 'win' : 'lose';
    const gap = Math.abs(b[0].total - b[1].total);
    const line = mood === 'draw' ? 'Dead level. One more?' : both ? 'Well played, everyone.' : mood === 'win' ? (gap >= 400 ? 'A proper feast. Well played!' : 'Well played!') : (gap <= 100 ? 'So close. Next one is yours.' : 'Good game. Next one is yours.');
    const play = !M.seen && !REDUCED;
    const bits = mood === 'win' && play ? `<div class="confetti" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100}%;--d:${(i % 9) * 0.09}s;--r:${(i * 73) % 360}deg;--c:var(${['--accent', '--t1', '--wild', '--good', '--t0'][i % 5]});--w:${6 + (i % 3) * 3}px;--t:${1.9 + (i % 5) * 0.22}s"></i>`).join('')}</div>` : '';
    const scene = `<div class="fin fin-${mood} ${play ? 'play' : ''}" aria-hidden="true"><div class="sun"></div><div class="fc fc1">A${suitSvg('S')}</div><div class="fc fc2">L</div><div class="fc fc3">K${suitSvg('H')}</div></div>`;
    // a row where both teams have 0 is left out, so the total stays in view on small phones
    const row = (t, k) => (b[0][k] || b[1][k] ? `<tr><td>${t}</td><td>${b[0][k]}</td><td>${b[1][k]}</td></tr>` : '');
    const pen = (x) => x.penalties.length ? x.penalties.map((p)=>`${p.pts}<small class="penwhy">${esc(p.reason)}</small>`).join('<br>') : '0';
    return `<div class="ov">${bits}<div class="modal results ${play ? 'play' : ''}">
      ${scene}
      <h2 class="winner">${win}</h2>
      <div class="finline">${line}</div>
      ${window.Social ? Social.resultLine() : ''}
      <div class="muted" style="text-align:center;font-size:12px">${R.reason==='out'?esc(G.seats[R.outSeat].name)+' went out':'The centre stack ran out'}</div>
      <table class="res">
        <tr><td></td><th scope="col">${teamSuit(0)}\u00a0${esc(b[0].name)}</th><th scope="col">${teamSuit(1)}\u00a0${esc(b[1].name)}</th></tr>
        <tr><td>Pure melds</td><td>${b[0].pure + b[0].timpas}</td><td>${b[1].pure + b[1].timpas}</td></tr>
        ${row('Impure melds', 'impure')}${row('Timpas', 'timpas')}
        <tr><td>Meld points</td><td>${b[0].meldPoints}</td><td>${b[1].meldPoints}</td></tr>
        ${'cardsMelded' in b[0] ? `<tr><td>Cards melded</td><td>${ptsTxt(b[0].cardsMelded)}</td><td>${ptsTxt(b[1].cardsMelded)}</td></tr>${b[0].fromHands || b[1].fromHands ? `<tr><td>Rivals' hands</td><td>${ptsTxt(b[0].fromHands)}</td><td>${ptsTxt(b[1].fromHands)}</td></tr>` : ''}` : ''}
        ${row('Going-out bonus', 'bonus')}${b[0].penalties.length || b[1].penalties.length ? `<tr><td>Penalties</td><td>${pen(b[0])}</td><td>${pen(b[1])}</td></tr>` : ''}
        <tr class="tot"><td>Total</td><td data-n="${b[0].total}">${ptsTxt(b[0].total)}</td><td data-n="${b[1].total}">${ptsTxt(b[1].total)}</td></tr>
      </table>
      <div class="bigrow">${isGuest() ? '<div class="muted" style="width:100%;text-align:center">Waiting for the host to start another game…</div>' : '<button class="btn" data-act="again">Play again</button>'}<button class="btn ghost" data-act="quit">${UI.net ? 'Leave room' : 'Main menu'}</button><button class="btn ghost" data-act="close">View table</button></div>
    </div></div>`;
  }
  return '';
}

/* ---------------- How to play: six picture pages that swipe sideways, then every rule in detail ----------------
   The pictures use the game's own cards (cardHTML), so the guide looks like the table. */
const HOW_PAGES = 7;
const gc = (s, r, cls, inner) => cardHTML({ id: '', s, r }, 'tc ' + (cls || ''), '', inner).replace(/ data-cid="[^"]*"/, '');
const gcards = (list, cls) => `<div class="ht-cards ${cls || ''}">${list.map((x) => gc(x[0], x[1], x[2], x[3])).join('')}</div>`;
const gback = (cls) => `<span class="back ht-back ${cls || ''}"></span>`;
function howtoHTML(page) {
  const seat = (pos, who, t) => `<div class="ht-seat ${pos} t${t}"><span aria-hidden="true">${suitSvg('DC'[t])}</span><b>${who}</b></div>`;
  const pts = (n, label, note, cls) => `<div class="ht-pt ${cls || ''}"><b>${n}</b><span>${label}<small>${note}</small></span></div>`;
  const tick = (t) => `<li>${ic('check')}<span>${t}</span></li>`;
  const pages = [
    { t: 'Two teams of two', art: `<div class="ht-felt">${seat('top', 'Partner', 0)}${seat('left', 'Opponent', 1)}${seat('right', 'Opponent', 1)}${seat('bottom', 'You', 0)}
        <div class="ht-vs"><b class="t0">Bhujia</b><i>vs</i><b class="t1">Kachori</b></div></div>`,
      l: ['Partners sit across from each other and share their melds.', 'Lay down melds of 7 cards or more to score. The team with more points wins.', '108 cards: two decks and 4 Jokers. 13 each to start.'] },
    { t: 'Your turn: draw, meld, throw', art: `<div class="ht-steps">
        <div class="ht-step"><div class="ht-pic">${gback('a')}${gc('C', 7, 'ht-top')}</div><b><i>1</i>Draw</b></div>${ic('chev', 'ht-arr')}
        <div class="ht-step"><div class="ht-pic">${gcards([['D', 6], ['D', 5], ['D', 4]])}</div><b><i>2</i>Meld</b></div>${ic('chev', 'ht-arr')}
        <div class="ht-step"><div class="ht-pic">${gc('S', 9, 'ht-throw')}</div><b><i>3</i>Throw</b></div></div>`,
      l: ['<b>Draw</b> one card from the centre, or tap the discard pile to take all of it. You have 60 seconds.', 'Took the pile? Your first move must use its top card. If you can\'t, tap <b>Return pile</b> and draw instead.', '<b>Meld</b> as much as you like, then <b>throw</b> one card to end your turn.'] },
    { t: 'Melds', art: `<div class="ht-melds"><div>${gcards([['H', 9], ['H', 8], ['H', 7], ['H', 6], ['H', 5]])}<small>Sequence</small></div>
        <div>${gcards([['S', 13], ['H', 13], ['D', 13], ['C', 13]])}<small>Set</small></div></div>`,
      l: ['<b>Sequence</b>: 3 or more cards of one suit in a row. Ace is high or low, never both: K A 2 is not a run.', '<b>Set</b>: 3 or more of the same rank. At most 3 sets per team.', 'Drag cards onto your team\'s melds to add to them. At 7 cards a meld is complete.', 'Tip: sets of A, K, Q, J, 3 or 4 are safest; 5 to 10 are needed for sequences.'] },
    { t: 'Wildcards', art: `<div class="ht-wild"><div class="ht-pair">${gcards([['J', 0]], 'big')}${gcards([['S', 2]], 'big')}<small>Jokers and 2s</small></div>${ic('chev', 'ht-arr')}
        <div class="ht-pair">${gcards([['H', 8], ['H', 7], ['J', 0, 'wild', '<span class="rep">=6</span>'], ['H', 5]])}<small>One per meld</small></div></div>`,
      l: ['A Joker or any 2 can stand in for a missing card. <b>Only one wildcard per meld.</b>', 'A 2 in its own place in its own suit (3<span class="r">♥</span> 2<span class="r">♥</span> A<span class="r">♥</span>) is a normal card.', 'Drag a wildcard to the exact spot: a yellow bar shows where it lands. It moves only when the real card arrives, and never goes back to your hand.'] },
    { t: 'Points', art: `<div class="ht-pts">${pts('200', 'Pure', '7+ cards, no wildcard')}${pts('100', 'Impure', '7+ cards, one wildcard')}
        ${pts('500', 'Timpa', 'all 13 of one suit', 'gold')}${pts('+100', 'Going out', 'ends the game')}${pts('−100', 'Extra deck', 'never claimed or used', 'neg')}</div>`,
      l: ['A meld scores at the end of the turn it reaches 7 cards. Cards left in your hand count 0.', 'Adding a wildcard to a complete pure meld makes it impure (the game asks first): it drops to 100.', 'A Timpa is locked: nothing more can be added.'] },
    { t: 'Extra deck and going out', art: `<div class="ht-out"><div class="ht-deck">${gback('a')}${gback('b')}${gback('c')}<i>11</i><small>Your team's extra deck</small></div>
        <ul class="ht-check">${tick('Extra deck claimed')}${tick('One of its cards melded')}${tick('2 complete melds')}${tick('1 of them pure')}</ul></div>`,
      l: ['Empty your hand by melding: you take your team\'s extra deck and keep playing. Empty it with your throw: you get it next turn.', 'With all four ticks, meld every card (or all but one and throw it) to <b>go out</b>: +100 and the game ends.', 'If the centre runs out while a team\'s deck is unclaimed, it is shuffled in: that team gets −100 and can\'t go out.'] },
  ];
  const pg = pages.map((x, i) => `<section class="ht-page" tabindex="0" aria-label="${i + 1} of ${HOW_PAGES}: ${x.t}"><div class="ht-art">${x.art}</div>
      <h3 class="ht-t">${x.t}</h3><ul class="ht-l">${x.l.map((t) => `<li>${t}</li>`).join('')}</ul></section>`).join('');
  const GR = UI.G && UI.G.rules ? E.makeRules(UI.G.rules) : null;     // a game with other rules says so first
  const mine = GR && !(GR.players === 4 && E.isStandard(GR)) ? `<p class="ht-this"><b>This game: ${esc(rulesTitle(GR))}</b>${GR.players === 6 ? '3 decks + 6 Jokers (162 cards), 15 cards each, extra decks of 13. ' : ''}${esc(rulesLine(GR))}.${GR.cardPoints ? ' ' + esc(cardPointsNote) : ''}</p>` : '';
  const all = `<section class="ht-page ht-all" tabindex="0" aria-label="${HOW_PAGES} of ${HOW_PAGES}: Every rule"><h3 class="ht-t">Every rule</h3>${mine}
    <h4>Setup</h4><ul><li>2 decks + 4 Jokers (108 cards). 13 cards each, two face-down extra decks of 11 (one per team), 1 card face up to start the discard pile, 33 in the centre.</li>
    <li>Teams sit alternately. A random player starts; play goes clockwise.</li></ul>
    <h4>Your turn</h4><ul><li><b>Draw</b> (60 s): tap the centre stack, <i>or</i> tap the top discard to take the whole pile. If you take the pile, your first move must meld that top card. If you can't, tap <b>Return pile</b> and draw instead. Run out of time and the game draws and throws for you.</li>
    <li><b>Meld</b>: select 3+ cards, and <b>New</b> turns into <b>Place ✓</b> when valid. Drag cards onto a team meld to add them (invalid moves shake).</li>
    <li><b>Throw</b> one card (or drag it onto the discard pile) to end your turn.</li></ul>
    <h4>Melds</h4><ul><li><b>Sequence</b>: same suit, in order (A high or low, no wrap). <b>Set</b>: same rank, max 3 sets per team.</li>
    <li>Wildcards: Jokers and 2s. <b>Only one wildcard per meld.</b> A 2 in its own place in its own suit (e.g. 3<span class="r">♥</span> 2<span class="r">♥</span> A<span class="r">♥</span>) is a natural card.</li>
    <li>Drag a wildcard to the exact spot on a meld (a yellow bar shows where it lands). When a natural card takes a wildcard's spot, the wildcard shifts to the low end, or the high end if needed; if neither works, the move is blocked. Wildcards can't otherwise be moved, swapped back, or moved between melds.</li>
    <li>7+ cards = complete, scored at end of turn: pure 200, impure 100 (an impure meld stays impure).</li>
    <li><b>Adding a wildcard to a completed pure meld</b> makes it impure. You'll be asked to confirm; it drops to 100 at the end of the turn and no longer counts as your pure meld.</li>
    <li><b>Timpa</b>: all 13 cards of one suit with no wildcard = 500. A Timpa is locked. A 13-card sequence with a wildcard is impure (100) and closed.</li></ul>
    <h4>Extra deck and going out</h4><ul><li>Empty your hand by melding: claim your team's extra deck and keep playing. Empty it by discarding: you get it next turn.</li>
    <li>Go out (+100, game ends) only after your team has claimed its deck, melded one of its cards, and has 2 completed melds incl. 1 pure. Until then the game won't let you meld your hand down to 0 or 1 cards.</li>
    <li>Unused claimed deck at the end: −100. If the centre runs out, any unclaimed deck is shuffled into the centre and that team gets −100 (and can no longer go out).</li>
    <li>When the centre is empty and no decks remain, the next player takes a final turn: use the discard pile or end the game.</li></ul>
    <h4>Table rules</h4><ul><li>New game has a <b>rules card</b> under the table. Tap it to change the rules for that table.</li>
    <li><b>6 players</b> (3 v 3): 3 decks + 6 Jokers (162 cards), 15 cards each, extra decks of 13, 45 in the centre. Melds complete at 9, and going out needs 3 melds, 1 of them pure.</li>
    <li>You can also change the meld size (5 to 10), the melds needed to go out (how many pure, how many more), and whether unclaimed extra decks go into the centre stack when it runs out.</li>
    <li>Only the classic 2 v 2 game is rated. Any other rules are practice.</li></ul></section>`;
  const p = Math.max(0, Math.min(HOW_PAGES - 1, page | 0));
  return `<div class="ov"><div class="modal howto" role="dialog" aria-label="How to play">
    <div class="ht-head"><h2>How to play</h2><button class="iconbtn ht-x" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <div class="ht-pager" id="howPager">${pg}${all}</div>
    <div class="ht-foot"><button class="btn ghost sm ht-prev" data-act="howPrev" ${p ? '' : 'style="visibility:hidden"'}>Back</button>
      <div class="ht-dots">${Array.from({ length: HOW_PAGES }, (_, i) => `<button class="${i === p ? 'on' : ''}" data-act="howGo" data-i="${i}" aria-label="Page ${i + 1}"></button>`).join('')}</div>
      <button class="btn sm ht-next" data-act="howNext">${p === HOW_PAGES - 1 ? 'Done' : 'Next'}</button></div>
  </div></div>`;
}
// the pager's page lives in UI.modal.page, so a redraw (the computer moving under the sheet) keeps your place
function howPage(i, smooth) {
  const el = document.getElementById('howPager'); if (!el || !UI.modal) return;
  UI.modal.page = Math.max(0, Math.min(HOW_PAGES - 1, i));
  el.scrollTo({ left: UI.modal.page * el.clientWidth, behavior: smooth && !REDUCED ? 'smooth' : 'auto' });
  howFoot();
}
function howFoot() {
  const p = UI.modal ? UI.modal.page | 0 : 0;
  app.querySelectorAll('.ht-dots button').forEach((b, i) => b.classList.toggle('on', i === p));
  const prev = app.querySelector('.ht-prev'), next = app.querySelector('.ht-next');
  if (prev) prev.style.visibility = p ? '' : 'hidden';
  if (next) next.textContent = p === HOW_PAGES - 1 ? 'Done' : 'Next';
}
document.addEventListener('scroll', (e) => {          // a swipe: follow it with the dots and buttons
  const el = e.target; if (!el || el.id !== 'howPager' || !UI.modal || UI.modal.type !== 'rules') return;
  const p = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
  if (p !== (UI.modal.page | 0)) { UI.modal.page = p; howFoot(); }
}, true);

function redeal(G) { UI.modal = null; if (G && G.phase !== 'over') count('game_quit', gameMode()); if (!UI.net && window.Social) Social.forfeit(G); if (isHost()) startOnlineGame(); else startGame(); }
function quitGame(G) {
  if (G && G.phase !== 'over') count('game_quit', gameMode());
  if (UI.net) { leaveRoom(); return; }
  if (window.Social) Social.forfeit(G); store.set('local', ''); stopBot(); UI.G = null; UI.modal = null; UI.cover = null; UI.screen = 'menu'; render();
}
// The warning before leaving a game that is still going: what happens to the game, and to your rating if it is ranked
function quitAskHTML(M) {
  const G = UI.G, ranked = !!(G && G.ranked && !UI.net), host = isHost(), guest = isGuest();
  const t = M.what === 'redeal' ? ['Start a new deal?', 'This game ends and new cards are dealt.', 'New deal', 'restore']
    : M.what === 'room' ? ['Close the room?', `Everyone in room ${esc(UI.net.code)} goes back to the menu.`, 'Close room', 'out']
    : host ? ['Close the room?', `The game ends for everyone in room ${esc(UI.net.code)}.`, 'Close room', 'out']
    : guest ? ['Leave the game?', 'The computer plays your seat for the rest of this game.', 'Leave', 'out']
    : ['Quit this game?', 'This game can\'t be picked up again.', 'Quit', 'out'];
  return `<div class="ov"><div class="modal sheet center quitask"><div class="hero-ic danger">${ic(t[3])}</div><h2>${t[0]}</h2>
    <p class="lede">${t[1]}</p>${ranked ? `<p class="qa-rank">${ic('trophy')}It's a ranked game, so it counts as a loss for your rating.</p>` : ''}
    <div class="bigrow"><button class="btn" data-act="close">${M.what === 'room' ? 'Keep it open' : 'Keep playing'}</button><button class="btn ghost danger" data-act="quitYes">${t[2]}</button></div></div></div>`;
}

/* ---------------- events ---------------- */
let suppressClick = 0;
app.addEventListener('click', (e) => {
  if (Date.now() < suppressClick) return;
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act; const G = UI.G;
  UI.fx = FX.take(el);
  if (window.Social && Social.act(a, el)) return;
  switch (a) {
    case 'new': UI.lobby = newLobby(); UI.screen = 'lobby'; render(); break;
    case 'theme': Theme.set(el.dataset.key); render(); break;
    case 'join': UI.screen = 'join'; UI.joinMsg = ''; UI.joinCode = ''; warmNet(); render(); break;
    case 'doJoin': {
      const nm = (document.getElementById('nameIn').value || '').trim().slice(0, 14) || 'Player';
      store.set('name', nm);
      const code = normCode(document.getElementById('gidIn').value);
      UI.joinCode = code;
      if (!ROOM_RE.test(code)) { UI.joinMsg = 'That code looks wrong. It is 6 numbers, like 482913.'; render(); break; }
      joinRoom(code); break;
    }
    case 'home': UI.screen = 'menu'; UI.joinMsg = ''; render(); break;
    case 'install': {
      if (UI.installEvt) { const ev = UI.installEvt; UI.installEvt = null; try { ev.prompt(); } catch (e) {} break; }
      UI.modal = { type:'install' }; render(); break;
    }
    case 'rules': UI.modal = { type:'rules', prev:UI.modal }; count('howto', ''); render(); break;
    case 'guideOk': guideMark(UI.guideId); UI.guideId = null; render(); break;
    case 'guideHints': store.set('hints', 'on'); guideMark('help'); UI.guideId = null; count('screen', 'guide.hints'); toast('New player help is on'); render(); break;
    case 'guideSkip': count('screen', 'guide.skip.' + (UI.guideId || '')); store.set('guide', 'off'); UI.guideId = null; toast('Tips off. The ? at the top has all the rules.'); render(); break;
    case 'close': UI.modal = (UI.modal && UI.modal.prev) || null; render(); break;
    case 'howNext': if ((UI.modal.page | 0) >= HOW_PAGES - 1) { UI.modal = UI.modal.prev || null; render(); } else howPage((UI.modal.page | 0) + 1, true); break;
    case 'howPrev': howPage((UI.modal.page | 0) - 1, true); break;
    case 'howGo': howPage(+el.dataset.i, true); break;
    case 'confirmImpure': {
      const action = Object.assign({}, UI.modal.action, { confirmImpure:true });
      UI.modal = null;
      const r = act(action);
      if (!r.ok) { UI.shake = '#meld-' + action.meldId; render(); }
      break;
    }
    case 'avaPick': UI.modal = { type: 'avaPick', seat: el.dataset.seat === 'me' ? 'me' : +el.dataset.seat }; render(); break;
    case 'pickAva': {
      const M = UI.modal, a = el.dataset.a; if (!M || !AVATARS.includes(a)) break;
      if (M.seat === 'me') { store.set('avatar', a); if (isHost()) { UI.lobby.seats[0].avatar = a; broadcastLobby(); } else if (isGuest()) guestSend({ t: 'profile', name: profile().name, avatar: a }); if (window.Account) Account.setAvatar(a); }
      else if (UI.lobby && UI.lobby.seats[M.seat]) { UI.lobby.seats[M.seat].avatar = a; if (M.seat === 0) store.set('avatar', a); }
      UI.modal = null; render(); break;
    }
    case 'ava': { const s = UI.lobby.seats[+el.dataset.seat]; s.avatar = AVATARS[(AVATARS.indexOf(s.avatar)+1)%AVATARS.length]; render(); break; }
    case 'botToggle': { const s = UI.lobby.seats[+el.dataset.seat]; s.bot = !s.bot; if (!s.bot && BOT_NAMES.includes(s.name)) s.name = 'Player ' + (+el.dataset.seat+1); render(); break; }
    case 'copy': {
      const txt = `Join my Limpa Canasta game! Game ID: ${UI.lobby.gameId}`;
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(()=>toast('Invite copied','good')).catch(()=>toast('Game ID: '+UI.lobby.gameId));
      break;
    }
    case 'sound': Sound.toggle(); render(); break;
    case 'level': UI.lobby.level = el.dataset.level; store.set('level', UI.lobby.level); if (isHost()) broadcastLobby(); render(); break;
    case 'ranked': UI.lobby.ranked = el.dataset.v === 'on'; store.set('ranked', UI.lobby.ranked ? 'on' : 'off'); if (isHost()) broadcastLobby(); render(); break;
    case 'play': startGame(); break;
    case 'house': UI.modal = { type: 'house' }; render(); break;
    case 'hPlayers': setRules({ players: +el.dataset.n }); break;
    case 'hDecks': setRules({ deckToCentre: !E.makeRules(UI.lobby.rules).deckToCentre }); break;
    case 'hCards': setRules({ cardPoints: !E.makeRules(UI.lobby.rules).cardPoints }); break;
    case 'hReset': setRules(E.makeRules({ players: E.makeRules(UI.lobby.rules).players }), 'reset'); break;
    case 'hStep': {
      const R = E.makeRules(UI.lobby.rules), k = el.dataset.k, d = +el.dataset.d;
      let pure = R.outPure, more = R.outMelds - R.outPure;
      if (k === 'completeAt') { setRules({ completeAt: R.completeAt + d }, k); break; }
      if (k === 'outPure') pure += d; else more += d;
      if (pure < 0 || more < 0 || pure + more < 1 || pure + more > 4) break;
      setRules({ outPure: pure, outMelds: pure + more }, k); break;
    }
    case 'createRoom': createRoom(); break;
    case 'resumeHost': { const h = readJSON('host'); if (h) createRoom(h); break; }
    case 'resumeLocal': { const l = !UI.net && savedLocal(); if (l) { resumeLocal(l); render(); } break; }
    case 'rejoin': { const g = readJSON('session'); if (g) joinRoom(g.code); break; }
    case 'startRoom': startOnlineGame(); break;
    case 'leaveRoom': leaveRoom(); break;
    case 'share': shareRoom(); break;
    case 'copyLink': copyText(roomLink(UI.net.code), 'Link copied.'); break;
    case 'roomRetry': { const L = UI.lobby, t = isHost() ? UI.net.tokens : null; const keep = { lobby: L, tokens: t, G: UI.G }; const tr = UI.net.tr; try { tr.close(); } catch (e) {} clearInterval(UI.net.timer); createRoom(keep.lobby ? keep : null); break; }
    case 'myAva': { const pf = profile(); const nx = AVATARS[(AVATARS.indexOf(pf.avatar) + 1) % AVATARS.length]; store.set('avatar', nx); if (isHost()) { UI.lobby.seats[0].avatar = nx; broadcastLobby(); } else if (isGuest()) guestSend({ t: 'profile', name: pf.name, avatar: nx }); render(); break; }
    case 'roomSeat': {
      const i = +el.dataset.seat, sp = UI.lobby.seats[i], N = UI.net, mode = el.dataset.mode;
      if (mode === 'cpu') Object.assign(sp, botSeat(i), { joined: false });
      else if (mode === 'open') Object.assign(sp, { bot: false, joined: false, name: 'Open seat', avatar: '🍽️' });
      else if (mode === 'kick') { const k = Object.keys(N.peers).find((x) => N.peers[x] === i); if (k) { N.tr.send(k, { t: 'bye' }); hostDropSeat(i, k, false); } break; }
      broadcastLobby(); render(); break;
    }
    case 'menu': UI.modal = { type:'menu' }; render(); break;
    case 'results': UI.modal = { type: 'results', seen: true }; render(); break;   // back from the final table (seen: the ending doesn't play again)
    case 'seatBot': {
      const i = +el.dataset.seat; G.seats[i].bot = !G.seats[i].bot; UI.lobby.seats[i].bot = G.seats[i].bot;
      if (G.ranked) { G.ranked = false; toast('Players changed, so this is now a practice game'); }   // else the computer could play your seat for you
      const hs = humans(); if (!hs.includes(UI.viewer) && hs.length) UI.viewer = hs[0];
      if (UI.cover !== null && G.seats[UI.cover].bot) UI.cover = null;
      toast(G.seats[i].bot ? G.seats[i].name + ' handed to the computer' : G.seats[i].name + ' is back', 'good');
      saveLocal(); render(); onTurnChange(); render(); break;
    }
    // Quit, Leave room, Close room and New deal ask first while a game is still being played (Raghav, 13 Dec)
    case 'redeal': case 'quit': if (G && G.phase !== 'over') { UI.modal = { type: 'quitAsk', what: a }; render(); break; } (a === 'quit' ? quitGame : redeal)(G); break;
    case 'quitYes': { const what = UI.modal && UI.modal.what; UI.modal = null; if (what === 'room') { leaveRoom(); break; } (what === 'redeal' ? redeal : quitGame)(G); break; }
    case 'roomBack': if (isHost() && UI.lobby && UI.lobby.seats.some((s, i) => i && s.joined)) { UI.modal = { type: 'quitAsk', what: 'room' }; render(); } else leaveRoom(); break;
    case 'again': redeal(G); break;
    case 'reveal': UI.viewer = UI.cover; UI.cover = null; armTimer(); render(); break;
    case 'sel': {
      if (G && G.turn !== UI.viewer) toast("It isn't your turn yet.");
      const id = el.dataset.id;
      if (G && G.mustUse === id && G.turn === UI.viewer && UI.sel.has(id)) { toast('The glowing card stays selected: it has to be used first.'); render(); break; }
      if (UI.sel.has(id)) UI.sel.delete(id); else UI.sel.add(id);
      UI.helpShown = UI.helpShown && false;
      render(); break;
    }
    case 'sort': UI.order[UI.viewer] = sortIds(G.seats[UI.viewer].hand); render(); break;
    case 'draw': act({ type:'draw' }); break;
    case 'pickup': act({ type:'pickup' }); break;
    case 'returnPile': act({ type:'returnPile' }); break;
    case 'endGame': act({ type:'endGame' }); break;
    case 'newMeld': {                       // wildcards are placed automatically (no question asked)
      const r = act({ type:'newMeld', cardIds: withMust([...UI.sel]) });
      if (!r.ok) { UI.shake = '#newBtn'; mustTip(); render(); }
      break;
    }
    case 'discard': act({ type:'discard', cardId:[...UI.sel][0] }); break;
    case 'openMeld': {
      // with cards selected, tapping one of your own melds adds them (no dragging needed)
      const mine = G && el.dataset.drop && UI.sel.size && stageOf(G, G.turn === UI.viewer && !G.seats[G.turn].bot && G.phase !== 'over') === 'play';
      if (mine) { const ids = [...UI.sel]; const r = addToMeld(el.dataset.meld, ids, hasWild(ids) ? defaultWildPos(el.dataset.meld) : undefined); break; }
      UI.modal = { type:'meld', meldId: el.dataset.meld }; render(); break;
    }
    case 'buzz': {
      const to = G.turn; if (!UI.net || to === UI.viewer || G.seats[to].bot) break;
      if (Date.now() - (UI.lastRing || 0) < 4000) { toast('Just rang. Give them a moment.'); break; }
      UI.lastRing = Date.now();
      if (isHost()) { if (UI.net.tr) { const k = Object.keys(UI.net.peers).find((x) => UI.net.peers[x] === to); if (k) UI.net.tr.send(k, { t: 'buzz', name: G.seats[UI.viewer].name }); } }
      else guestSend({ t: 'buzz', to });
      toast('🔔 Rang ' + G.seats[to].name, 'good'); break;
    }
    case 'peek': UI.peek = el.dataset.v; render(); break;
    case 'help': {
      const stage = stageOf(G, G.turn === UI.viewer && !G.seats[G.turn].bot && G.phase !== 'over'), H = currentHint(stage);
      if (!H || G.ranked) break;
      if (setting.hints() || UI.helpShown) { useHint(H); break; }          // second tap: do it
      UI.helpShown = true;
      if (H.cards && H.action && H.action.type === 'newMeld') UI.sel = new Set(H.cards);      // select the cards for the player
      if (H.cards && H.action && H.action.type === 'addToMeld') UI.sel = new Set(H.cards);
      if (H.cards && H.action && H.action.type === 'discard') UI.sel = new Set(H.cards);
      render(); break;
    }
    case 'setting': {
      const k = el.dataset.key; const cur = k === 'hints' ? setting.hints() : k === 'timer' ? store.get('timer') !== 'off' : setting.slow();
      store.set(k === 'slow' ? 'speed' : k, k === 'hints' ? (cur ? 'off' : 'on') : k === 'timer' ? (cur ? 'off' : 'on') : (cur ? 'normal' : 'slow'));
      UI.hintKey = ''; render(); break;
    }
  }
});
app.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.team !== undefined) UI.lobby.teamNames[+t.dataset.team] = t.value || (t.dataset.team==='0'?'Bhujia':'Kachori');
  if (t.id === 'nameIn') store.set('name', t.value.trim().slice(0, 14) || 'Player');
  if (isHost() && (t.dataset.team !== undefined || t.dataset.seatname !== undefined)) {
    if (t.dataset.seatname !== undefined) { UI.lobby.seats[0].name = t.value.slice(0, 14) || 'Player'; store.set('name', UI.lobby.seats[0].name); }
    clearTimeout(UI.lobbyT); UI.lobbyT = setTimeout(broadcastLobby, 250);
  }
  if (t.dataset.seatname !== undefined && !UI.net) {
    UI.lobby.seats[+t.dataset.seatname].name = t.value;
    const btn = app.querySelector('[data-act="play"]');
    if (btn) btn.disabled = !UI.lobby.seats.every((s)=>s.name.trim());
  }
});
// Enter (the phone keyboard's Go / Send / Done key): a field with data-enter presses its button; a name field just closes the keyboard
app.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || !e.target.matches('input')) return;
  const go = e.target.dataset.enter, btn = go && app.querySelector(`[data-act="${go}"]`);
  const next = e.target.dataset.next && document.getElementById(e.target.dataset.next);
  if (btn) { e.preventDefault(); btn.click(); } else if (next) { e.preventDefault(); next.focus(); } else if (e.target.type !== 'checkbox') e.target.blur();
});
// Keyboard: cards, melds and the piles are drawn as divs with role="button"; Enter or Space taps them like a button.
app.addEventListener('keydown', (e) => {
  if ((e.key !== 'Enter' && e.key !== ' ') || e.isComposing || e.repeat) return;
  const t = e.target;
  if (!t.matches || !t.matches('[role="button"][tabindex]') || t.matches('button, input, a')) return;
  e.preventDefault(); UI.refocus = focusKey(t); t.click();
});
// After a redraw put the keyboard focus back on the same card or control (the whole screen is rebuilt on every move).
function focusKey(el) {   // (the tag too: the Draw card button and the stack card share data-act="draw")
  if (el.dataset.id) return `[data-id="${el.dataset.id}"]`;
  if (el.dataset.meld) return `[data-meld="${el.dataset.meld}"]`;
  if (el.id && /^[\w-]+$/.test(el.id)) return '#' + el.id;
  return el.dataset.act ? `${el.tagName.toLowerCase()}[data-act="${el.dataset.act}"]${el.dataset.v ? `[data-v="${el.dataset.v}"]` : ''}` : '';
}
document.addEventListener('keydown', (e) => {   // Escape closes a sheet, like Android's back button
  if (e.key !== 'Escape' || !UI.modal) return; const b = app.querySelector(':scope > .ov [data-act="close"]'); if (b) { e.preventDefault(); b.click(); } });
document.addEventListener('keydown', (e) => { if (UI.modal && UI.modal.type === 'rules' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) howPage((UI.modal.page | 0) + (e.key === 'ArrowRight' ? 1 : -1), true); });

/* ---------------- drag & drop ---------------- */
let drag = null;
app.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-drag]');
  if (!el || e.button > 0 || drag) return;           // a second finger never starts or steals a drag
  drag = { el, id: el.dataset.id, x: e.clientX, y: e.clientY, active:false };
  try { el.setPointerCapture(e.pointerId); } catch (err) {}
});
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!drag.active) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 9) return;
    const G = UI.G;
    if (!G || G.turn !== UI.viewer || G.seats[G.turn].bot || UI.cover !== null) { drag = null; return; }
    drag.active = true;
    drag.ids = UI.sel.has(drag.id) ? [...UI.sel] : [drag.id];
    const g = document.createElement('div'); g.className = 'dragghost';
    const c = drag.el.cloneNode(true); c.classList.remove('sel','must','deal','fresh');
    g.appendChild(c);
    if (drag.ids.length > 1) { const n = document.createElement('span'); n.className = 'n'; n.textContent = drag.ids.length; g.appendChild(n); }
    document.body.appendChild(g); drag.ghost = g;
    g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
    // Lift: the card rises from its place in the hand to above the finger (140 ms) instead of jumping there
    if (!REDUCED && g.animate) {
      const a = drag.el.getBoundingClientRect(), z = c.getBoundingClientRect();
      g.animate([{ translate: `${(a.left + a.width / 2 - z.left - z.width / 2).toFixed(1)}px ${(a.top + a.height / 2 - z.top - z.height / 2).toFixed(1)}px` }, { translate: '0 0' }], { duration: 140, easing: 'cubic-bezier(.23,1,.32,1)' });
    }
    drag.el.style.opacity = '.35';
  }
  e.preventDefault();
  drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
  const tgt = dropTarget(e.clientX, e.clientY);
  document.querySelectorAll('.hover').forEach((n)=>{ if (n !== tgt) n.classList.remove('hover'); });
  if (tgt && !tgt.dataset.drop.startsWith('hand:')) tgt.classList.add('hover');
}, { passive:false });

function defaultWildPos() { return undefined; }
function hasWild(ids) {
  const hand = UI.G.seats[UI.viewer].hand;
  return ids.some((id)=>{ const c = hand.find((x)=>x.id===id); return c && E.isWildType(c); });
}
// Where a dragged wildcard would land on a meld. Card edges are read from the screen (the meld is
// tilted with the table); `rel` is converted back into the meld's own, untilted units for the marker.
function wildSpot(meldEl, x) {
  const cs = [...meldEl.querySelectorAll('.card[data-r]')];
  if (!cs.length) return null;
  const xs = cs.map((c)=>c.getBoundingClientRect().left);
  xs.push(cs[cs.length-1].getBoundingClientRect().right);
  let k = 0; xs.forEach((b,i)=>{ if (Math.abs(b-x) < Math.abs(xs[k]-x)) k = i; });
  const mr = meldEl.getBoundingClientRect();
  const k2 = mr.width ? meldEl.offsetWidth / mr.width : 1;
  const rel = (xs[k] - mr.left) * k2;
  if (k === 0) return { pos:'high', rel, label:'high end' };
  if (k === cs.length) return { pos:'low', rel, label:'low end' };
  return { pos:{ below:+cs[k-1].dataset.r, above:+cs[k].dataset.r }, rel, label:'here' };
}
function showInsBar(tgt, x) {
  document.querySelectorAll('.insbar').forEach((n)=>n.remove());
  if (!tgt || !tgt.dataset.drop.startsWith('meld:') || !drag || !hasWild(drag.ids)) return;
  const sp = wildSpot(tgt, x); if (!sp) return;
  const bar = document.createElement('div'); bar.className = 'insbar'; bar.style.left = sp.rel + 'px';
  bar.innerHTML = '<span>' + sp.label + '</span>'; tgt.appendChild(bar);
}
window.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.active) return;
  suppressClick = Date.now() + 350;
  document.querySelectorAll('.insbar').forEach((n)=>n.remove());
  document.querySelectorAll('.hover').forEach((n)=>n.classList.remove('hover'));
  // The ghost stays up while the move is made: a move that redraws the table flies the card on from under the finger
  // (snapshot reads UI.dragFrom); one that changes nothing (no target, refused) glides the card back to its place.
  const gc = d.ghost.querySelector('.card'), gr = gc.getBoundingClientRect();
  UI.dragFrom = { ids: d.ids, g: { cx: gr.left + gr.width / 2, cy: gr.top + gr.height / 2, pw: gc.offsetWidth, rot: -4, tilt: 0 } };
  try { dropOn(dropTarget(e.clientX, e.clientY), d, e); } finally { UI.dragFrom = null; }
  if (d.el.isConnected) dragHome(d); else d.ghost.remove();
});
function dropOn(tgt, d, e) {
  if (!tgt) return;
  const [kind, val] = tgt.dataset.drop.split(':');
  if (kind === 'meld') {
    addToMeld(val, d.ids, undefined);                    // wildcards always find their own spot: where it was dropped doesn't matter
  } else if (kind === 'discard') {
    if (d.ids.length !== 1) { toast('Drop a single card to throw it.', 'err'); return; }
    act({ type:'discard', cardId: d.ids[0] });
  } else if (kind === 'hand' && !d.ids.includes(val)) {
    const ord = UI.order[UI.viewer].filter((id)=>!d.ids.includes(id));
    const rect = tgt.getBoundingClientRect();
    let idx = ord.indexOf(val); if (e.clientX > rect.left + rect.width * 0.3) idx++;
    ord.splice(idx, 0, ...d.ids); UI.order[UI.viewer] = ord; render();
  }
}
// Nothing happened: the lifted card glides back into its gap in the hand (200 ms, ease-out) instead of blinking there
function dragHome(d) {
  const done = () => { d.ghost.remove(); d.el.style.opacity = ''; };
  if (REDUCED || !d.ghost.animate) return done();
  const a = d.ghost.querySelector('.card').getBoundingClientRect(), b = d.el.getBoundingClientRect();
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const an = d.ghost.animate([{ translate: '0 0' }, { translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px` }], { duration: 200, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' });
  an.onfinish = an.oncancel = done;
}
window.addEventListener('pointercancel', () => { if (drag && drag.ghost) { drag.ghost.remove(); drag.el.style.opacity=''; } drag = null; });
function dropTarget(x, y) {
  const els = document.elementsFromPoint(x, y);
  for (const el of els) { const t = el.closest && el.closest('[data-drop]'); if (t) return t; }
  return null;
}

window.__limpa = { UI, E, render, after, addToMeld, act, NETCFG, ROOM_RE, scheduleBot, Brain,
  esc, ic, avaArt, toast, store, profile, siteBase, settingsRows, themeRow, Theme, swRow, AVATARS, createRoom, joinRoom, isHost, Sound, netNote, broadcastLobby, guestSend, myUid };
{ const m = /[#&]room=([0-9A-Za-z-]+)/.exec(location.hash || '');
  if (m) { UI.joinCode = normCode(m[1]); UI.screen = 'join'; warmNet(); try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) {} } }
// a friend's "add me" link (#add=6R2BTV): Friends opens with their code filled in (after signing in, if needed)
{ const m = /[#&]add=([0-9A-Za-z]{4,12})/.exec(location.hash || '');
  if (m) { UI.addCode = m[1].toUpperCase(); try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) {} } }
// Store apps (Capacitor): Android's back button closes a sheet or goes back a screen instead of closing the game;
// in a game it opens the game menu (on the final table, the results), and only on the main menu does it leave the app.
{ const CapApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (CapApp && CapApp.addListener) CapApp.addListener('backButton', () => {
    const app = document.getElementById('app');
    const tap = (sel) => { const el = app && app.querySelector(sel); if (el) { el.click(); return true; } return false; };
    if (UI.modal) { tap('.ov [data-act="close"]'); return; }
    if (UI.screen === 'game') { UI.modal = UI.G && UI.G.phase === 'over' ? { type: 'results', seen: true } : { type: 'menu' }; render(); return; }
    if (tap('.topbar .iconbtn[data-act]') || tap('.roomback') || tap('.screen.join .topbar [data-act="home"]')) return;   // a screen's own back button
    if (UI.screen === 'menu') CapApp.exitApp();
  });
}
if (window.Shop && Shop.init) Shop.init();
{ // a game left on this phone opens again where it was, unless the app was opened by a room link or a sign-in link;
  // one left for over a day is over (a ranked one counts as a loss)
  const signLink = /[#&](access_token|error_description)=/.test(location.hash || '');
  if (window.Metrics) Metrics.started();   // an app open, and the first of the day
  if (/[?&]from=/.test(location.search)) {   // a shared link's ?from= (counted just above): out of the address, so a bookmark or a reshare starts clean
    try { const u = new URL(location.href); u.searchParams.delete('from'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) {}
  }
  if (window.Social) Social.init();
  guideInit();   // before the saved-game key below exists on a new phone
  const l = savedLocal();
  if (!l) store.set('local', '');
  else if (!localFresh(l)) dropLocal('Your unfinished ranked game counted as a loss');
  else if (UI.screen === 'menu' && !signLink) resumeLocal(l);
}
render();
{ // the loading screen stays long enough to be seen (not a flash), then fades into the menu
  const sp = document.getElementById('splash');
  if (sp) { const gone = () => sp.remove(); if (REDUCED) gone(); else setTimeout(() => { sp.classList.add('out'); setTimeout(gone, 400); }, Math.max(0, 1100 - performance.now())); }
}
})();
