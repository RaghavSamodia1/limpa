/* Screens for accounts: sign in, your profile and rating, the leaderboard, friends, settings and the privacy pages.
   js/app.js draws them through Social.screens[UI.screen]() and sends clicks here first (Social.act). Everything the
   server does is in js/account.js; this file is only what you see. */
(function (root) {
  'use strict';
  const H = () => root.__limpa;                          // app helpers (esc, ic, avaArt, render, toast, ...), set by app.js
  const A = () => root.Account;
  const S = { tab: 'all', board: {}, hist: null, duos: null, busy: false, friend: null, cool: 0 };

  const esc = (s) => H().esc(s), ic = (n, c) => H().ic(n, c), ava = (a) => H().avaArt(a);
  const render = () => H().render();
  const go = (screen) => { const UI = H().UI; if (UI.screen !== screen) UI.prevScreen = UI.screen; UI.screen = screen; UI.modal = null; render(); };
  const top = (title, back) => `<header class="topbar"><button class="iconbtn" data-act="${back || 'socBack'}" aria-label="Back">${ic('back')}</button><h1>${title}</h1><span class="tb-sp"></span></header>`;
  // Class names here must not reuse game ones: 'me' (your seat in a game) once made the profile a non-scrolling page
  const screen = (cls, inner) => `<div class="screen soc ${cls}"><div class="room"></div>${inner}</div>`;
  const cfgEmail = () => (root.LIMPA_CONFIG && root.LIMPA_CONFIG.supportEmail) || '';
  // "Send a new code" waits out the server's minute between codes, counting down in place (no full redraw)
  const coolText = () => { const s = Math.ceil((S.cool - Date.now()) / 1000); return s > 0 ? `Send a new code in ${s} s` : 'Send a new code'; };
  let coolTimer = 0;
  function coolTick() {
    clearInterval(coolTimer);
    coolTimer = setInterval(() => {
      const b = document.getElementById('acResend');
      if (b) { b.textContent = coolText(); b.disabled = Date.now() < S.cool; }
      if (Date.now() >= S.cool) clearInterval(coolTimer);
    }, 1000);
  }
  const pair = (x, y) => `<span class="ava2" aria-hidden="true"><span class="ava">${ava(x)}</span><span class="ava">${ava(y)}</span></span>`;
  const rankChip = (r, games) => { const k = A().rankOf(r); return `<span class="rank r${k.tier}">${esc(k.title)}${games !== undefined && games < A().PLACEMENT ? ' <i>new</i>' : ''}</span>`; };
  const n = (x) => (x === null || x === undefined ? '–' : String(x));

  // ------------------------------------------------------------------ menu bar (top of the main menu)
  function menuBar() {
    const a = A();
    const me = a && a.configured && a.state === 'in' && a.profile;
    const badge = a && a.inbox ? a.inbox.requests.length + a.inbox.invites.length : 0;
    const chip = !a || !a.configured ? '' : me
      ? `<button class="mechip" data-act="goMe" aria-label="Your profile"><span class="ava">${ava(me.avatar)}</span><span class="mc"><b>${esc(me.username)}</b><small>${rankChip(me.rating, me.games)} ${me.rating}</small></span></button>`
      : `<button class="mechip out" data-act="goAcct"><span class="ava dim">${ic('user')}</span><span class="mc"><b>Sign in</b><small>Rating, friends</small></span></button>`;
    const social = a && a.configured ? `<button class="iconbtn soft" data-act="goBoard" aria-label="Leaderboard">${ic('trophy')}</button>
      <button class="iconbtn soft" data-act="goFriends" aria-label="Friends${badge ? ', ' + badge + ' new' : ''}">${ic('users')}${badge ? `<b class="dot">${badge}</b>` : ''}</button>` : '';
    return `<div class="menubar">${chip}<span class="mb-sp"></span>${social}<button class="iconbtn soft" data-act="goSettings" aria-label="Settings">${ic('gear')}</button></div>`;
  }

  // ------------------------------------------------------------------ sign in
  // the makers' marks, as their sign-in button rules ask: Apple's logo in the button's text colour, Google's four-colour G
  const LOGO = {
    apple: '<svg class="ssoic" viewBox="0 0 814 1000" aria-hidden="true"><path fill="currentColor" d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"/></svg>',
    google: '<svg class="ssoic" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  };
  function acct() {
    const a = A(), UI = H().UI, st = UI.acct || (UI.acct = { step: a.state === 'name' ? 'name' : 'email', msg: '' });
    if (a.state === 'name') st.step = 'name';
    const msg = st.msg ? `<p class="formmsg" role="alert">${esc(st.msg)}</p>` : '';
    const busy = S.busy ? 'disabled' : '';
    let body;
    // phone codes show only once the server says they are on (Account.loadPhoneWays reads it once per launch)
    if (a.phoneWays === null && !S.waysAsked) { S.waysAsked = true; a.loadWays().then(() => { if (H().UI.screen === 'acct') render(); }); }
    const ways = a.phoneWays || [];
    // Sign in with Apple / Google, each in its maker's own style (Apple's and Google's button rules), above the email
    const sso = (a.oauthWays || []).map((p) => { const n = p === 'apple' ? 'Apple' : 'Google';
      return `<button class="ssobtn ${p}" data-act="acctWith" data-p="${p}" ${busy}>${LOGO[p]}<span>${S.busy && S.with === p ? 'Opening ' + n + '…' : 'Continue with ' + n}</span></button>`; }).join('');
    if (st.step === 'phone' && !ways.length) st.step = 'email';
    const via = a.pendingVia || 'email', byPhone = via !== 'email' && a.pendingPhone;
    if (st.step === 'email') body = `
      <div class="hero-ic">${ic('mail')}</div>
      <h2 class="ttl">Sign in or create an account</h2>
      <p class="lede">For your rating, the leaderboard and friends. Playing on this phone never needs an account.</p>
      ${sso ? `<div class="sso">${sso}</div><div class="orline" aria-hidden="true"><span>or with your email</span></div>` : ''}
      <label class="fl" for="acEmail">Email</label>
      <input id="acEmail" class="textin" type="email" inputmode="email" autocomplete="email" enterkeyhint="send" data-enter="acctSend" placeholder="you@example.com" value="${esc(st.email || a.pendingEmail || '')}" />
      ${msg}<button class="btn big" data-act="acctSend" ${busy}>${S.busy ? 'Sending…' : 'Email me a code'}</button>
      <p class="fine">No password. We send a 6-digit code to this address.</p>
      ${ways.length ? `<div class="orline" aria-hidden="true"><span>or</span></div><button class="btn ghost big" data-act="acctPhone" ${busy}>${ic('phone')}Use my phone number</button>` : ''}`;
    else if (st.step === 'phone') {
      const sms = ways.includes('sms'), wa = ways.includes('whatsapp');
      body = `
      <div class="hero-ic">${ic('phone')}</div>
      <h2 class="ttl">Sign in with your phone</h2>
      <p class="lede">We send a 6-digit code to this number${wa && sms ? ' by text or WhatsApp' : wa ? ' on WhatsApp' : ' by text'}. No password.</p>
      <label class="fl" for="acPhone">Mobile number</label>
      <input id="acPhone" class="textin" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="send" data-enter="${sms ? 'acctSms' : 'acctWa'}" placeholder="+91 98765 43210" value="${esc(st.phone || a.showPhone(a.pendingPhone) || '+91 ')}" />
      ${msg}${sms ? `<button class="btn big" data-act="acctSms" ${busy}>${S.busy && S.via === 'sms' ? 'Sending…' : 'Text me a code'}</button>` : ''}
      ${wa ? `<button class="btn big ${sms ? 'ghost' : ''}" data-act="acctWa" ${busy}>${S.busy && S.via === 'whatsapp' ? 'Sending…' : 'WhatsApp me a code'}</button>` : ''}
      <p class="fine">A phone number makes its own account, separate from one made with an email. Your mobile company may charge for texts.</p>
      <div class="links"><button class="link" data-act="acctEmail">Use my email instead</button></div>`;
    }
    else if (st.step === 'code') body = `
      <div class="hero-ic">${ic(byPhone ? 'phone' : 'mail')}</div>
      <h2 class="ttl">${!byPhone ? 'Check your email' : via === 'whatsapp' ? 'Check WhatsApp' : 'Check your messages'}</h2>
      <p class="lede">${!byPhone ? `We emailed <b>${esc(a.pendingEmail)}</b>. Type the 6-digit code from it here, or tap the link in the email on this phone.`
        : `We sent a 6-digit code ${via === 'whatsapp' ? 'on WhatsApp' : 'by text'} to <b>${esc(a.showPhone(a.pendingPhone))}</b>. Type it here.`}</p>
      <input id="acCode" class="textin code" inputmode="numeric" autocomplete="one-time-code" enterkeyhint="done" data-enter="acctVerify" maxlength="10" pattern="[0-9]*" placeholder="123456" aria-label="Code from the ${byPhone ? 'message' : 'email'}" />
      ${msg}<button class="btn big" data-act="acctVerify" ${busy}>${S.busy ? 'Checking…' : 'Continue'}</button>
      <p class="fine">${byPhone ? 'Not there after a minute? Check the number is right, then send a new code.' : `Not there after a minute? Look in Spam or Promotions. It comes from ${esc(cfgEmail() || 'the game')}.`}</p>
      <div class="links"><button class="link" id="acResend" data-act="acctResend" ${Date.now() < S.cool ? 'disabled' : ''}>${coolText()}</button><button class="link" data-act="${byPhone ? 'acctPhone' : 'acctEmail'}">${byPhone ? 'Use another number' : 'Use another email'}</button></div>`;
    else {
      const pick = st.ava || H().profile().avatar;
      body = `
      <h2 class="ttl">Pick your name</h2>
      <p class="lede">Friends find you by it, and it shows on the leaderboard.</p>
      <div class="avarow">${H().AVATARS.map((x) => `<button class="avaopt ${x === pick ? 'on' : ''}" data-act="acctAva" data-a="${x}" aria-pressed="${x === pick}" aria-label="${esc(root.LimpaAvatars ? LimpaAvatars.name(x) : x)}">${ava(x)}</button>`).join('')}</div>
      <label class="fl" for="acName">Name</label>
      <input id="acName" class="textin" maxlength="16" autocomplete="nickname" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" data-enter="acctClaim" placeholder="e.g. Sam" value="${esc(st.name || (/^(Player|You)$/.test(H().profile().name) ? '' : H().profile().name.replace(/[^A-Za-z0-9_]/g, '')))}" />
      <p class="fine">3 to 16 letters, numbers or _.</p>
      <label class="check"><input type="checkbox" id="acAge" ${st.age ? 'checked' : ''} /><span>I am 18 or older</span></label>
      <label class="check"><input type="checkbox" id="acAgree" ${st.agree ? 'checked' : ''} /><span>I agree to the <button class="link inl" data-act="legal" data-doc="terms">Terms</button> and the <button class="link inl" data-act="legal" data-doc="privacy">Privacy policy</button></span></label>
      ${msg}<button class="btn big" data-act="acctClaim" ${busy}>${S.busy ? 'Creating…' : 'Create account'}</button>
      <button class="link" data-act="signOut">Not now, sign out</button>`;
    }
    return screen('acct', `${top('Account')}<div class="formcol">${body}</div>`);
  }

  // ------------------------------------------------------------------ your profile
  function spark(hist) {
    if (!hist || hist.length < 2) return '';
    const pts = [hist[0].before, ...hist.map((h) => h.after)], lo = Math.min(...pts) - 10, hi = Math.max(...pts) + 10, W = 300, Hh = 70;
    const xy = pts.map((p, i) => [i * W / (pts.length - 1), Hh - (p - lo) / (hi - lo) * Hh]);
    const d = xy.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
    const last = xy[xy.length - 1];
    return `<svg class="spark" viewBox="-6 -8 ${W + 12} ${Hh + 16}" preserveAspectRatio="none" aria-label="Rating over your last ${pts.length - 1} games">
      <path d="${d} L ${W} ${Hh + 8} L 0 ${Hh + 8} Z" class="sa"/><path d="${d}" class="sl"/><circle cx="${last[0]}" cy="${last[1]}" r="4.5" class="sd"/></svg>`;
  }
  function me() {
    const a = A(), p = a.profile;
    if (!p) return acct();
    if (S.hist === null) { S.hist = []; a.history().then((h) => { S.hist = h; render(); }).catch(() => {}); }
    if (S.duos === null) { S.duos = []; a.duos().then((d) => { S.duos = d || []; render(); }).catch(() => {}); }
    const duos = S.duos.slice(0, 5).map((d) => `<div class="lrow">${pair(p.avatar, d.avatar)}<span class="ln"><b>You &amp; ${esc(d.partner)}</b><small>${rankChip(d.rating, d.games)} · ${d.games} games · #${n(d.rank)}</small></span><span class="lrt">${d.rating}</span></div>`).join('');
    const k = a.rankOf(p.rating), pct = k.next ? Math.round((p.rating - k.floor) / (k.next - k.floor) * 100) : 100;
    const wr = p.games ? Math.round(p.wins / p.games * 100) + '%' : '–';
    return screen('profile', `${top('Your profile')}
      <div class="pcard">
        <button class="ava huge" data-act="avaPick" data-seat="me" aria-label="Change your picture">${ava(p.avatar)}</button>
        <div class="pname"><b>${esc(p.username)}</b><button class="iconbtn tiny" data-act="rename" aria-label="Change your name">${ic('doc')}</button></div>
        ${rankChip(p.rating, p.games)}
        <div class="bigr"><b>${p.rating}</b><small>rating</small></div>
        ${p.games < a.PLACEMENT ? `<p class="lede">Placement: ${p.games} of ${a.PLACEMENT} games. Your rating moves fast until then.</p>`
          : k.next ? `<div class="rbar" role="img" aria-label="${pct}% of the way to ${esc(k.nextTitle)}"><i style="width:${pct}%"></i></div><p class="lede">${k.next - p.rating} to ${esc(k.nextTitle)}</p>` : '<p class="lede">The top rank. Hold it.</p>'}
        ${spark(S.hist)}
      </div>
      <div class="stats4"><div><b>${p.games}</b><small>Games</small></div><div><b>${wr}</b><small>Won</small></div><div><b>${n(p.peak)}</b><small>Best</small></div><div><b>${p.games ? '#' + n(p.rank) : '–'}</b><small>Rank</small></div></div>
      <h2 class="sh">Your duos</h2>
      ${duos ? `<div class="lboard">${duos}</div>` : '<p class="empty sm">Play ranked online with a friend as your partner, both signed in, and the two of you get a duo rating.</p>'}
      <div class="codecard"><span><small>Your friend code</small><b>${esc(p.friend_code)}</b></span><button class="btn sm ghost" data-act="shareCode">${ic('share')}Share</button></div>
      <div class="rows navrows">
        <button class="row" data-act="goBoard">${ic('trophy')}<span class="rl">Leaderboard</span>${ic('chev', 'go')}</button>
        <button class="row" data-act="goFriends">${ic('users')}<span class="rl">Friends</span>${ic('chev', 'go')}</button>
        <button class="row" data-act="goSettings">${ic('gear')}<span class="rl">Settings</span>${ic('chev', 'go')}</button>
      </div>
      <p class="fine">Rated: ranked games against the computer on this phone (one person playing) and ranked online games. Practice games never count. Computers count as Easy 900, Smart 1200, Expert 1500.</p>`);
  }

  // ------------------------------------------------------------------ leaderboard
  function board() {
    const a = A(), list = S.board[S.tab], duo = S.tab === 'duos';
    if (list === undefined) { S.board[S.tab] = null; (duo ? a.duoBoard('all') : a.leaderboard(S.tab)).then((l) => { S.board[S.tab] = l; render(); }).catch((e) => { S.board[S.tab] = { error: a.say(e) }; render(); }); }
    const p = a.profile;
    const rows = !list ? '<div class="skel"></div><div class="skel"></div><div class="skel"></div>'
      : list.error ? `<p class="formmsg">${esc(list.error)}</p>`
      : !list.length ? (S.tab === 'friends' && !(a.inbox && a.inbox.friends && a.inbox.friends.length)
        ? `<div class="empty">Add friends to see how your ratings compare.<button class="btn sm ghost" data-act="goFriends">${ic('users')}Add friends</button></div>`   // no friends at all: say what to do, not "no games"
        : `<p class="empty">${duo ? 'No rated duos yet. Play online with a friend as your partner, both signed in.' : S.tab === 'friends' ? 'No rated games among your friends yet.' : 'No rated games yet. Be the first.'}</p>`)
      : duo ? list.map((r, i) => `<div class="lrow ${r.me ? 'mine' : ''} ${i < 3 ? 'podium p' + i : ''}"><span class="lr">${i < 3 ? ['🥇', '🥈', '🥉'][i] : r.rank}</span>${pair(r.a.avatar, r.b.avatar)}
          <span class="ln"><b>${esc(r.a.username)} &amp; ${esc(r.b.username)}</b><small>${rankChip(r.rating, r.games)} · ${r.games} games</small></span><span class="lrt">${r.rating}</span></div>`).join('')
      : list.map((r, i) => `<div class="lrow ${r.me ? 'mine' : ''} ${i < 3 ? 'podium p' + i : ''}"><span class="lr">${i < 3 ? ['🥇', '🥈', '🥉'][i] : r.rank}</span><span class="ava">${ava(r.avatar)}</span>
          <span class="ln"><b>${esc(r.username)}</b><small>${rankChip(r.rating, r.games)} · ${r.games} games</small></span><span class="lrt">${r.rating}</span></div>`).join('');
    const mine = !duo && p && list && list.length && !list.some((r) => r.me) ? `<div class="lrow mine pinned"><span class="lr">${p.games ? n(p.rank) : '–'}</span><span class="ava">${ava(p.avatar)}</span><span class="ln"><b>${esc(p.username)}</b><small>${rankChip(p.rating, p.games)}</small></span><span class="lrt">${p.rating}</span></div>` : '';
    return screen('board', `${top('Leaderboard')}
      <div class="segs" role="tablist">${[['all', 'Everyone'], ['friends', 'Friends'], ['duos', 'Duos']].map(([k, t]) => `<button class="seg ${S.tab === k ? 'on' : ''}" role="tab" aria-selected="${S.tab === k}" data-act="boardTab" data-tab="${k}">${t}</button>`).join('')}</div>
      <div class="lboard">${rows}</div>${mine}
      <p class="fine">${duo ? 'A duo is two friends on the same team in ranked online games, both signed in. The pair gets its own rating, apart from each player\'s.'
        : 'Ratings work like chess: everyone starts at 1200, a win over a stronger team gains more.'}</p>`);
  }

  // ------------------------------------------------------------------ friends
  function status(f) {
    if (!f.online) return 'Offline';
    if (f.room) return f.status === 'playing' ? 'Playing in room ' + f.room : 'In room ' + f.room + ', waiting';
    return f.status === 'playing' ? 'Playing' : 'Online';
  }
  function friends() {
    const a = A(), box = a.inbox, UI = H().UI, hosting = UI.net && H().isHost() && UI.net.code;
    const inv = box.invites.map((i) => `<div class="frow inv"><span class="ava">${ava(i.avatar)}</span><span class="ln"><b>${esc(i.username)}</b><small>invited you to room ${esc(i.room)}</small></span>
      <button class="btn sm green" data-act="invJoin" data-room="${esc(i.room)}" data-id="${i.id}">Join</button><button class="iconbtn tiny" data-act="invClose" data-id="${i.id}" aria-label="Dismiss">${ic('x')}</button></div>`).join('');
    const req = box.requests.map((r) => `<div class="frow"><span class="ava">${ava(r.avatar)}</span><span class="ln"><b>${esc(r.username)}</b><small>wants to be friends · ${r.rating}</small></span>
      <button class="btn sm" data-act="frAccept" data-u="${esc(r.username)}">Accept</button><button class="iconbtn tiny" data-act="frDecline" data-u="${esc(r.username)}" aria-label="Decline">${ic('x')}</button></div>`).join('');
    const fr = box.friends.map((f) => {
      const act = f.online && f.room && !(UI.net && UI.net.code === f.room) ? `<button class="btn sm green" data-act="invJoin" data-room="${esc(f.room)}">Join</button>`
        : `<button class="btn sm ${f.online ? '' : 'ghost'}" data-act="frInvite" data-u="${esc(f.username)}">${hosting ? 'Invite' : 'Play'}</button>`;
      return `<div class="frow"><button class="fopen" data-act="frCard" data-u="${esc(f.username)}" aria-label="${esc(f.username)}: options"><span class="ava">${ava(f.avatar)}<i class="odot ${f.online ? (f.status === 'playing' ? 'busy' : 'on') : ''}" aria-hidden="true"></i></span>
        <span class="ln"><b>${esc(f.username)}</b><small>${esc(status(f))} · ${f.rating}</small></span></button>${act}</div>`;
    }).join('');
    const p = a.profile;
    return screen('friends', `${top('Friends')}
      <div class="addrow"><input id="frIn" class="textin" placeholder="Name or code" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" data-enter="frAdd" aria-label="Friend's name or code" value="${esc(UI.addCode || '')}" /><button class="btn" data-act="frAdd" ${S.busy ? 'disabled' : ''}>${ic('plus')}Add</button></div>
      ${p ? `<p class="fine center">Your friend code <b class="mono">${esc(p.friend_code)}</b> <button class="link inl" data-act="shareCode">Share</button></p>` : ''}
      ${a.pushState === 'off' ? `<div class="frow pushrow"><span class="pic">${ic('bell')}</span><span class="ln"><b>Invite notices</b><small>Get a notice when a friend invites you, even with the app closed</small></span><button class="btn sm" data-act="pushOn">Turn on</button></div>`
        : a.pushState === 'denied' ? `<p class="fine center">Invite notices are off. Turn them on in your phone's Settings, under Limpa Canasta, Notifications.</p>` : ''}
      ${inv ? `<h2 class="sh">Invites</h2><div class="flist">${inv}</div>` : ''}
      ${req ? `<h2 class="sh">Friend requests</h2><div class="flist">${req}</div>` : ''}
      <h2 class="sh">Your friends ${box.friends.length ? `<small>${box.friends.filter((f) => f.online).length} online</small>` : ''}</h2>
      <div class="flist">${fr || '<p class="empty">No friends yet. Add someone by their name or friend code.</p>'}</div>
      ${box.sent.length ? `<p class="fine">Waiting for: ${box.sent.map(esc).join(', ')}</p>` : ''}`);
  }
  function friendSheet() {
    const u = S.friend, f = A().inbox.friends.find((x) => x.username === u);
    if (!f) return '';
    return `<div class="ov"><div class="modal sheet frsheet"><span class="ava huge">${ava(f.avatar)}</span><h2>${esc(f.username)}</h2><p class="lede">${esc(status(f))} · ${rankChip(f.rating)} ${f.rating}</p>
      <div class="rows">
        <button class="row" data-act="frRemove" data-u="${esc(u)}">${ic('x')}<span class="rl">Remove friend</span></button>
        <button class="row" data-act="frBlock" data-u="${esc(u)}">${ic('shield')}<span class="rl">Block<small>They can't find you, add you or invite you</small></span></button>
        <button class="row" data-act="frReport" data-u="${esc(u)}">${ic('bell')}<span class="rl">Report name<small>For a rude or harmful name</small></span></button>
      </div><button class="btn ghost sm" data-act="close">Close</button></div></div>`;
  }

  // ------------------------------------------------------------------ settings
  function settings() {
    const a = A(), L = H(), cfg = root.LIMPA_CONFIG || {};
    const acctRows = !a || !a.configured ? '<p class="fine">Accounts are not switched on in this version.</p>'
      : a.state === 'in' ? `<div class="rows">
          <button class="row" data-act="goMe"><span class="ava sm">${ava(a.profile.avatar)}</span><span class="rl">${esc(a.profile.username)}<small>${esc(a.session.email || a.showPhone(a.session.phone) || '')}</small></span>${ic('chev', 'go')}</button>
          ${L.swRow('showOnline', '', a.profile.show_online !== false, 'users', 'Show friends when I am online')}
          <button class="row" data-act="exportData">${ic('down')}<span class="rl">Download my data</span></button>
          <button class="row" data-act="signOut">${ic('out')}<span class="rl">Sign out</span></button>
          <button class="row danger" data-act="deleteAsk">${ic('trash')}<span class="rl">Delete my account<small>Your rating and friends go too</small></span></button></div>`
      : `<div class="rows"><button class="row" data-act="goAcct">${ic('user')}<span class="rl">Sign in<small>For your rating, the leaderboard and friends</small></span>${ic('chev', 'go')}</button></div>`;
    const shop = root.Shop && root.Shop.settingsHTML ? root.Shop.settingsHTML() : '';
    return screen('settings', `${top('Settings')}
      <h2 class="sh">Account</h2>${acctRows}
      <h2 class="sh">Appearance</h2><div class="rows">${L.themeRow()}</div>
      <h2 class="sh">Game</h2>${L.settingsRows()}
      ${shop}
      <h2 class="sh">About</h2><div class="rows">
        <button class="row" data-act="legal" data-doc="privacy">${ic('shield')}<span class="rl">Privacy policy</span>${ic('chev', 'go')}</button>
        <button class="row" data-act="legal" data-doc="terms">${ic('doc')}<span class="rl">Terms of use</span>${ic('chev', 'go')}</button>
        <button class="row" data-act="rules">${ic('cards')}<span class="rl">How to play</span>${ic('chev', 'go')}</button>
        <button class="row" data-act="shareApp" data-from="settings">${ic('share')}<span class="rl">Share Limpa Canasta<small>A QR code and an invite for friends</small></span>${ic('chev', 'go')}</button>
        ${rateRow()}
        ${root.Metrics && Metrics.usable ? L.swRow('metrics', '', Metrics.on(), 'shield', 'Share usage counts', 'Daily totals only, never who you are') : ''}
        ${cfg.supportEmail ? `<a class="row" href="mailto:${esc(cfg.supportEmail)}">${ic('mail')}<span class="rl">Contact us<small>${esc(cfg.supportEmail)}</small></span></a>` : ''}
      </div>
      <p class="fine center">Limpa Canasta ${esc(root.LIMPA_VERSION || '')}${L.netNote && L.netNote() ? `<br>${esc(L.netNote())}` : ''}</p>`);
  }

  // ------------------------------------------------------------------ privacy policy and terms, from privacy.html / terms.html
  const DOCS = {};
  function legal() {
    const which = H().UI.legalDoc || 'privacy', d = DOCS[which];
    if (!d) {
      DOCS[which] = { html: '<div class="skel"></div><div class="skel"></div>' };
      fetch(which + '.html').then((r) => r.text()).then((t) => {
        const m = t.match(/<main[^>]*>([\s\S]*?)<\/main>/i), mail = (root.LIMPA_CONFIG || {}).supportEmail;
        let html = m ? m[1] : '<p>Could not load this page.</p>';
        // the pages say "the support email" until one is set in js/config.js; show the address itself when there is one
        if (mail) html = html.replace(/<span class="email" data-support-email>[^<]*<\/span>/g, `<span class="email">${esc(mail)}</span>`);
        // links between the two pages open in the app, not as a web page
        html = html.replace(/<a href="(privacy|terms)\.html">([^<]*)<\/a>/g, '<button class="link inl" data-act="legal" data-doc="$1">$2</button>');
        DOCS[which] = { html }; render();
      }).catch(() => { DOCS[which] = { html: '<p>Could not load this page. You can read it at raghavsamodia1.github.io/limpa/' + which + '.html</p>' }; render(); });
    }
    return screen('legal', `${top(which === 'terms' ? 'Terms of use' : 'Privacy policy', 'legalBack')}<article class="doc">${DOCS[which].html}</article>`);
  }

  // ------------------------------------------------------------------ pop-ups and banners
  // ------------------------------------------------------------------ asking: sign in, share the app, and a rating in the stores
  // Sign in: see the schedule below. Share: see "sharing the app" further down.
  // Rating: Apple's own rating window (Google's in the Android app) after a win, from the 5th finished game, at most once per
  // version and 60 days apart. Apple shows it at most 3 times a year and may not show it at all (and never in TestFlight).
  // Apple doesn't allow an app's own "rate us" pop-up (App Review Guideline 5.6.1), so there is none; Settings has a Rate row.
  // The sign-in reminder (Raghav, 24 Dec 2026: "Add a frequent reminder to make account"; it was the 3rd, 10th and 25th
  // game, 3 days apart, 3 times at most): from the 2nd finished game, then every 3 games after the last time, at most once
  // a day, for as long as the player stays signed out. Only on the menu, never over a game.
  const SIGN_FIRST = 2, SIGN_EVERY = 3, SIGN_GAP = 20 * 36e5, DAY = 864e5;
  const num = (k) => +(H().store.get(k) || 0);
  const tally = (k) => { if (root.Metrics) Metrics.count('screen', k); };   // the server's 'screen' list; keys 'ask.*'
  const reviewer = () => { const C = root.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.InAppReview; };
  function gameDone(win) {   // app.js, once for each finished game on this phone
    const L = H(); L.store.set('done', num('done') + 1); L.store.set('lastWin', win ? '1' : '0');
    if (win) setTimeout(askRating, 1800);   // once the confetti and the totals counting up are done
  }
  function askRating() {
    const L = H(), R = reviewer(), v = root.LIMPA_VERSION || '';
    if (!R || num('done') < 5 || L.store.get('rateAskV') === v || Date.now() - num('rateAskAt') < 60 * DAY) return;
    if (!L.UI.modal || L.UI.modal.type !== 'results' || (root.document && document.hidden)) return;   // they've moved on
    L.store.set('rateAskV', v); L.store.set('rateAskAt', String(Date.now())); tally('ask.rating');
    try { Promise.resolve(R.requestReview()).catch(() => {}); } catch (e) {}
  }
  function onMenu() {   // app.js, a moment after the menu shows: one ask at most
    const UI = H().UI;
    if (UI.screen !== 'menu' || UI.modal || UI.net || UI.addCode || (root.document && document.hidden)) return;
    if (!askSignIn()) askShare();
    H().store.set('lastWin', '0');   // a win gets one chance at the share ask, right after it
  }
  function askSignIn() {
    const a = A(), L = H(), UI = L.UI, n = num('signAsks'), done = num('done');
    if (!a || !a.configured || a.state !== 'out') return false;
    if (done < SIGN_FIRST || (n > 0 && done - num('signAskDone') < SIGN_EVERY) || Date.now() - num('signAskAt') < SIGN_GAP) return false;
    L.store.set('signAsks', String(n + 1)); L.store.set('signAskAt', String(Date.now())); L.store.set('signAskDone', String(done)); tally('ask.signin');
    UI.modal = { type: 'askSignIn' }; render(); return true;
  }
  // Share: on the menu right after a win (a happy moment), from the 3rd finished game, then at least 8 games and 4 days after
  // the last time; not within an hour of another ask (the sign-in sheet or Apple's rating window). "Not now" always.
  const SHARE_FIRST = 3, SHARE_EVERY = 8, SHARE_GAP = 4 * DAY;
  function askShare() {
    const L = H(), UI = L.UI, n = num('shareAsks'), done = num('done'), now = Date.now();
    if (L.store.get('lastWin') !== '1' || done < SHARE_FIRST) return false;
    if (n > 0 && (done - num('shareAskDone') < SHARE_EVERY || now - num('shareAskAt') < SHARE_GAP)) return false;
    if (now - num('signAskAt') < 36e5 || now - num('rateAskAt') < 36e5) return false;
    L.store.set('shareAsks', String(n + 1)); L.store.set('shareAskAt', String(now)); L.store.set('shareAskDone', String(done));
    tally('ask.share'); openShare('ask'); return true;
  }

  // ------------------------------------------------------------------ sharing the app
  // Raghav, 26 Dec 2026: "add quick way to refer people and share this app, ie want more download". Menu > Share the app,
  // Settings > Share Limpa Canasta, and the ask above. The sheet has a QR code for the person sitting next to you (it opens
  // get.html: iPhones go to the App Store, other phones and computers to the game) and sends a WhatsApp-ready invite with
  // the store banner (icons/og.jpg) where the phone can share pictures. The links carry ?from=share / ?from=qr, so the usage
  // counts see who came through a share; App Store downloads too once LIMPA_CONFIG.appStoreProvider is filled in.
  const storeLink = (ct) => { const C = root.LIMPA_CONFIG || {}, id = C.appStoreId || '6848096141', pt = String(C.appStoreProvider || '').replace(/\D/g, '');
    return pt ? `https://apps.apple.com/app/apple-store/id${id}?pt=${pt}&ct=${ct}&mt=8` : `https://apps.apple.com/app/id${id}`; };
  function appMsg() {
    const a = A(), p = a && a.state === 'in' && a.profile;
    return 'Come play Limpa Canasta with me 🃏\nThe team card game: grab a partner, build melds together and outscore the other team.\n\n' +
      `iPhone: ${storeLink('share')}\nAndroid or computer, play in the browser: ${H().siteBase()}?from=share` +
      (p && p.friend_code ? `\n\nAdd me as a friend in the game: *${p.username}*, code \`\`\`${p.friend_code}\`\`\`` : '');
  }
  let bannerP = null;   // fetched when the sheet opens, so the Share tap goes straight to the phone's share sheet
  const banner = () => bannerP || (bannerP = (root.fetch ? fetch('icons/og.jpg') : Promise.reject())
    .then((r) => (r.ok ? r.blob() : null)).then((b) => (b && root.File ? new File([b], 'limpa-canasta.jpg', { type: 'image/jpeg' }) : null)).catch(() => null)
    .then((f) => { if (!f) bannerP = null; return f; }));   // offline: try again next time
  function openShare(from) {
    const UI = H().UI; banner();
    UI.modal = { type: 'shareApp', from }; render();
  }
  async function sendApp(from) {
    const text = appMsg();
    if (root.navigator && navigator.share) {
      let files = null;
      try { const f = await banner(); if (f && navigator.canShare && navigator.canShare({ files: [f] })) files = [f]; } catch (e) { /* text alone */ }
      try { await navigator.share(files ? { files, text } : { text }); tally('share.' + from + '.sent'); return; }
      catch (e) {
        if (e && e.name === 'AbortError') return;
        if (files) { try { await navigator.share({ text }); tally('share.' + from + '.sent'); } catch (e2) { /* closed */ } return; }
      }
    }
    copyApp(from);
  }
  function copyApp(from) {
    const t = appMsg(), done = () => { tally('share.' + from + '.copy'); H().toast('Invite copied. Paste it into a message.', 'good'); };
    const old = () => {   // web views without the clipboard API
      const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0';
      document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove();
      if (ok) done(); else H().toast("Couldn't copy here. Use WhatsApp or Send an invite.");
    };
    (root.navigator && navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(done, old);
  }
  function shareSheet(M) {
    const ask = M.from === 'ask', canShare = !!(root.navigator && navigator.share);
    const wa = 'https://wa.me/?text=' + encodeURIComponent(appMsg());
    return `<div class="ov"><div class="modal sheet center shareapp">
      <h2>${ask ? 'Good game! Who else plays cards?' : 'Share Limpa Canasta'}</h2>
      <p class="lede">${ask ? 'Send it to your family and friends, then play them online or round one phone.' : 'Free on iPhone, and in any phone or computer browser.'}</p>
      <figure class="qrtile"><img src="icons/get-qr.svg" width="168" height="168" alt="QR code that opens Limpa Canasta">
        <figcaption>Sitting together? Scan with a phone's camera. iPhones get the app, other phones and computers play in the browser.</figcaption></figure>
      <div class="bigrow">${canShare ? `<button class="btn" data-act="shareAppSend">${ic('share')}Send an invite</button>`
        : `<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener" data-act="shareAppWa">${ic('share')}WhatsApp</a>`}
        <button class="btn ghost" data-act="shareAppCopy">${ic('copy')}Copy invite</button></div>
      <button class="link" data-act="shareAppClose">${ask ? 'Not now' : 'Close'}</button></div></div>`;
  }
  // Settings > About: rate the app (a plain link to the store's review page, which Apple allows; only in the store apps)
  function rateRow() {
    const C = root.Capacitor, p = C && C.isNativePlatform && C.isNativePlatform() ? C.getPlatform() : '', id = (root.LIMPA_CONFIG || {}).appStoreId;
    const url = p === 'ios' && id ? `https://apps.apple.com/app/id${id}?action=write-review` : p === 'android' ? 'https://play.google.com/store/apps/details?id=io.github.raghavsamodia1.limpa' : '';
    return url ? `<a class="row" href="${esc(url)}" data-act="rateTap">${ic('star')}<span class="rl">Rate Limpa Canasta<small>${p === 'ios' ? 'On the App Store' : 'On Google Play'}</small></span>${ic('chev', 'go')}</a>` : '';
  }

  function modal(M) {
    if (M.type === 'shareApp') return shareSheet(M);
    if (M.type === 'askSignIn') return `<div class="ov"><div class="modal sheet center asksign"><div class="hero-ic">${ic('trophy')}</div>
      <h2>Play ranked, add friends</h2>
      <ul class="perks"><li>${ic('trophy')}<span><b>A rating</b> that rises as you win ranked games, and a place on the leaderboard</span></li>
        <li>${ic('friends')}<span><b>Friends</b>: see who's online and invite them to your table</span></li>
        <li>${ic('user')}<span><b>Your name and look</b> on any phone you sign in on</span></li></ul>
      <p class="fine">We send you a code. No password, and your games on this phone stay as they are.</p>
      <div class="bigrow"><button class="btn" data-act="askSignInYes">Sign in</button><button class="btn ghost" data-act="askSignInNo">Not now</button></div></div></div>`;
    if (M.type === 'friend') return friendSheet();
    if (M.type === 'rename') return `<div class="ov"><div class="modal sheet"><h2>Change your name</h2>
      <input id="rnIn" class="textin" maxlength="16" enterkeyhint="done" data-enter="renameDo" autocorrect="off" value="${esc(A().profile.username)}" autocapitalize="off" spellcheck="false" aria-label="New name" />
      ${M.msg ? `<p class="formmsg">${esc(M.msg)}</p>` : '<p class="fine">3 to 16 letters, numbers or _.</p>'}
      <div class="bigrow"><button class="btn" data-act="renameDo">Save</button><button class="btn ghost" data-act="close">Cancel</button></div></div></div>`;
    if (M.type === 'deleteAsk') return `<div class="ov"><div class="modal sheet center"><div class="hero-ic danger">${ic('trash')}</div><h2>Delete your account?</h2>
      <p class="lede">Your account, name, rating, games and friends are deleted for good. Games on this phone stay. This cannot be undone.</p>
      ${A().needsApple && A().needsApple() ? '<p class="fine">Apple asks you to confirm, so Limpa Canasta also comes off your Apple ID.</p>' : ''}
      ${M.msg ? `<p class="formmsg">${esc(M.msg)}</p>` : ''}
      <div class="bigrow"><button class="btn red" data-act="deleteDo" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Deleting…' : 'Delete for good'}</button><button class="btn ghost" data-act="close">Keep my account</button></div></div></div>`;
    if (M.type === 'export') return `<div class="ov"><div class="modal sheet"><h2>Your data</h2><p class="lede">Everything we hold about you, as text. Share or save it.</p>
      <textarea class="exportbox" readonly aria-label="Your data">${esc(M.text)}</textarea>
      <div class="bigrow"><button class="btn" data-act="exportShare">${ic('share')}Share</button><button class="btn ghost" data-act="close">Close</button></div></div></div>`;
    return null;
  }
  function overlay() {
    const UI = H().UI, a = A(); if (!a || a.state !== 'in' || !UI.inviteNow || ['game', 'friends', 'lobby'].includes(UI.screen) || UI.net) return '';
    const i = UI.inviteNow;
    return `<div class="invbar" role="alert"><span class="ava">${ava(i.avatar)}</span><span class="ln"><b>${esc(i.username)}</b><small>invited you to play · room ${esc(i.room)}</small></span>
      <button class="btn sm green" data-act="invJoin" data-room="${esc(i.room)}" data-id="${i.id}">Join</button><button class="iconbtn tiny" data-act="invClose" data-id="${i.id}" aria-label="Dismiss">${ic('x')}</button></div>`;
  }
  function resultLine() {
    const a = A(), G = H().UI.G; if (!a || !a.configured || !G) return '';
    const r = a.lastResult && a.lastResult.game === gameKey(G) ? a.lastResult : null;
    if (a.state !== 'in') return G.phase !== 'over' ? '' : rateable(G) ? `<button class="rated out" data-act="goAcct">${ic('trophy')}Sign in to get a rating for games like this</button>`
      : soloVsComputer(G) ? `<button class="rated out" data-act="goAcct">${ic('trophy')}Sign in to play ranked and get a rating</button>` : '';
    if (!G.ranked) return G.phase === 'over' ? `<div class="rated wait">Practice game · not rated</div>` : '';
    if (!r) return rateable(G) ? `<div class="rated wait">${ic('trophy')}Rating…</div>` : '';
    const duo = r.duo ? `<div class="rated duo ${r.duo.delta >= 0 ? 'up' : 'down'}">${ic('users')}You &amp; ${esc(r.duo.partner)} <b>${r.duo.delta >= 0 ? '+' : ''}${r.duo.delta}</b> · duo ${r.duo.rating}</div>` : '';
    if (r.status === 'rated') { const k = a.rankOf(r.rating); return `<div class="rated ${r.delta >= 0 ? 'up' : 'down'}">${ic('trophy')}<b>${r.delta >= 0 ? '+' : ''}${r.delta}</b> rating · now ${r.rating} <span class="rank r${k.tier}">${esc(k.title)}</span></div>${duo}`; }
    if (r.status === 'daily_limit') return `<div class="rated wait">${ic('trophy')}Not rated: today's 40 games against computer players are used up</div>`;
    if (r.status === 'waiting') return `<div class="rated wait">${ic('trophy')}Rated once the other team's phone confirms the result</div>`;
    if (r.status === 'too_short') return `<div class="rated wait">${ic('trophy')}Too short to be rated</div>`;
    return '';
  }

  // ------------------------------------------------------------------ rated games
  const gameKey = (G) => (G.gameId || 'g') + '-' + (G.startedAt || 0);
  function seatsOf(G, viewer) {
    const UI = H().UI, L = UI.lobby, a = A(), me = viewer === undefined ? UI.viewer : viewer;
    return G.seats.map((s, i) => {
      if (s.bot) return { bot: true, level: s.level || (L && L.level) || 'expert' };
      if (!UI.net) return i === me ? { uid: a.session.uid } : {};
      const uid = L && L.seats[i] && L.seats[i].uid; return uid ? { uid } : {};
    });
  }
  const soloVsComputer = (G, viewer) => !H().UI.net && G.seats.filter((s) => !s.bot).length === 1 && !G.seats[viewer === undefined ? H().UI.viewer : viewer].bot;
  function rateable(G, viewer) {             // practice games are never sent; ranked ones are online or one person against the computer
    if (!G.startedAt || !G.ranked || G.seats.length !== 4) return false;   // the server rates the classic 2 v 2 game only
    return !!H().UI.net || soloVsComputer(G, viewer);
  }
  const reported = new Set();
  // Leaving a ranked game against the computer before the end counts as a loss (the server still needs 8 turns and 2 minutes).
  // viewer and why: a game saved on the phone that was never finished (js/app.js dropLocal), not the one on screen.
  function forfeit(G, viewer, why) {
    const UI = H().UI, a = A(), me = viewer === undefined ? UI.viewer : viewer;
    if (!G || !a || a.state !== 'in' || UI.net || G.phase === 'over' || !G.seats[me] || !rateable(G, me)) return;
    const key = gameKey(G); if (reported.has(key)) return; reported.add(key);
    const seats = seatsOf(G, me); if (!seats.some((s) => s.uid === a.session.uid)) return;
    a.reportGame({ id: key, kind: 'computer', seats, winner: 1 - G.seats[me].team, turns: G.turnNo || 0, secs: Math.round((Date.now() - G.startedAt) / 1000) })
      .then((r) => { if (r && r.status === 'rated') H().toast((why || 'Left a ranked game') + ': ' + r.delta + ' rating'); });
  }
  // After signing in from the Ranked button on New game, go back there with Ranked picked.
  // From an online room, go back to it and tell the room who you are now, so the game counts for you.
  function landing(UI) {
    const back = S.ret; S.ret = null; S.hist = null; S.duos = null;
    if (back === 'room' && UI.net) {
      const L = H();
      if (L.isHost()) L.broadcastLobby(); else L.guestSend({ t: 'profile', ...L.profile(), uid: L.myUid() });
      return UI.G ? 'game' : 'room';
    }
    if (UI.addCode) { Promise.resolve().then(() => A().beat()); return 'friends'; }   // came from a friend's "add me" link
    if (back !== 'lobby' || !UI.lobby) return 'me';
    const a = A(), solo = UI.lobby.seats.filter((x) => !x.bot);
    if (solo.length === 1 && a.profile) { solo[0].name = a.profile.username.slice(0, 14); if (a.profile.avatar) solo[0].avatar = a.profile.avatar; }
    UI.lobby.ranked = true; H().store.set('ranked', 'on');
    return 'lobby';
  }
  function afterRender() {
    const UI = H().UI, a = A(), G = UI.G;
    if (a && a.configured && a.state === 'in') {
      const want = UI.screen === 'game' && G && G.phase !== 'over' ? 'playing' : 'online';
      const room = UI.net && UI.net.code && (H().isHost() ? UI.net.code : null);
      a.setPresence(want, room);
    }
    if (!G || G.phase !== 'over' || !a || a.state !== 'in' || !rateable(G)) return;
    const key = gameKey(G); if (reported.has(key)) return; reported.add(key);
    const seats = seatsOf(G); if (!seats.some((s) => s.uid === a.session.uid)) return;
    a.reportGame({ id: key, kind: UI.net ? 'online' : 'computer', seats, winner: G.result ? G.result.winner : null, turns: G.turnNo || 0, secs: Math.round((Date.now() - G.startedAt) / 1000) });
  }

  // ------------------------------------------------------------------ what each button does
  const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  async function busy(fn) { if (S.busy) return; S.busy = true; render(); try { await fn(); } finally { S.busy = false; render(); } }
  function joinRoom(code) { const L = H(); L.UI.inviteNow = null; if (L.UI.net) { L.toast('Leave this room first'); return; } L.UI.joinCode = code; L.joinRoom(code); }
  // The message is written for WhatsApp, where most of it goes: *bold* name, the code alone on its own line in
  // ```monospace``` (a long press on it picks just the code), and a link that opens Friends with the code filled in.
  // A banner picture goes with it where the phone can share pictures from a web page.
  const shareMsg = (p) => `Add me on Limpa Canasta 🃏\nName: *${p.username}*\nFriend code:\n\`\`\`${p.friend_code}\`\`\`\nOr tap to add me: ${H().siteBase()}#add=${p.friend_code}`;
  async function shareCode() {
    const p = A().profile; if (!p) return;
    const text = shareMsg(p);
    if (navigator.share) {
      let files = null;
      try { const f = await codeBanner(p); if (f && navigator.canShare && navigator.canShare({ files: [f] })) files = [f]; } catch (e) { /* text alone */ }
      try { await navigator.share(files ? { files, text } : { text }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; if (files) { try { await navigator.share({ text }); return; } catch (e2) { return; } } return; }
    }
    try { await navigator.clipboard.writeText(text); H().toast('Friend code copied'); } catch (e) { H().toast('Friend code ' + p.friend_code); }
  }
  // 1200 x 630 card: the player's picture and name, and the friend code big, in the app icon's colours
  async function codeBanner(p) {
    const W = 1200, Hh = 630, c = document.createElement('canvas'); c.width = W; c.height = Hh;
    const g = c.getContext('2d'); if (!g || !c.toBlob) return null;
    try { await Promise.all(['800 80px Eczar', '800 80px Figtree', '600 40px Figtree'].map((f) => document.fonts.load(f))); } catch (e) {}
    const bg = g.createRadialGradient(W * .3, Hh * .45, 40, W * .45, Hh * .5, W * .75);
    bg.addColorStop(0, '#C8325E'); bg.addColorStop(.65, '#7E1A47'); bg.addColorStop(1, '#4A0F2E');
    g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
    g.save(); g.globalAlpha = .07; g.fillStyle = '#FFC98A';
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, b = a + Math.PI / 22; g.beginPath(); g.moveTo(270, 315); g.lineTo(270 + 1400 * Math.cos(a), 315 + 1400 * Math.sin(a)); g.lineTo(270 + 1400 * Math.cos(b), 315 + 1400 * Math.sin(b)); g.closePath(); g.fill(); }
    g.restore();
    const glow = g.createRadialGradient(270, 315, 10, 270, 315, 260); glow.addColorStop(0, 'rgba(255,244,200,.55)'); glow.addColorStop(1, 'rgba(255,176,112,0)');
    g.fillStyle = glow; g.fillRect(0, 0, 600, Hh);
    // the player's picture (their breakfast character), in a cream ring
    const pic = await new Promise((res) => {
      const svg = root.LimpaAvatars && root.LimpaAvatars.has(p.avatar) ? root.LimpaAvatars.html(p.avatar).replace('<svg ', '<svg width="512" height="512" ') : '';
      if (!svg) return res(null);
      const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    g.fillStyle = '#FFF8EE'; g.beginPath(); g.arc(270, 315, 166, 0, Math.PI * 2); g.fill();
    if (pic) { g.save(); g.beginPath(); g.arc(270, 315, 152, 0, Math.PI * 2); g.clip(); g.drawImage(pic, 118, 163, 304, 304); g.restore(); }
    // words
    const x = 510; g.textBaseline = 'alphabetic';
    g.fillStyle = '#FFE2BE'; g.font = '600 38px Figtree, sans-serif'; g.fillText("Add me on Limpa Canasta", x, 150);
    g.fillStyle = '#FFFFFF'; g.font = '800 88px Eczar, Georgia, serif';
    let name = p.username; while (g.measureText(name).width > W - x - 60 && name.length > 3) name = name.slice(0, -2) + '…';
    g.fillText(name, x, 250);
    g.fillStyle = '#FFE2BE'; g.font = '600 34px Figtree, sans-serif'; g.fillText('Friend code', x, 345);
    // the code on a cream card, letters spaced out so it reads at a glance
    const code = String(p.friend_code); g.font = '800 92px Figtree, sans-serif';
    const gap = 14, ws = [...code].map((ch) => g.measureText(ch).width), tw = ws.reduce((s, w) => s + w, 0) + gap * (code.length - 1);
    const bx = x, by = 370, bw = tw + 72, bh = 132, r = 26;
    g.fillStyle = 'rgba(42,6,25,.35)'; g.beginPath(); g.roundRect ? g.roundRect(bx, by + 10, bw, bh, r) : g.rect(bx, by + 10, bw, bh); g.fill();
    g.fillStyle = '#FFF8EE'; g.beginPath(); g.roundRect ? g.roundRect(bx, by, bw, bh, r) : g.rect(bx, by, bw, bh); g.fill();
    g.fillStyle = '#7E1A47'; let cx = bx + 36; [...code].forEach((ch, i) => { g.fillText(ch, cx, by + 100); cx += ws[i] + gap; });
    g.fillStyle = '#FFD58A'; g.font = '600 30px Figtree, sans-serif'; g.fillText('Friends > Add, then type the code', x, 568);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', .9));
    return blob ? new File([blob], `limpa-friend-${code}.jpg`, { type: 'image/jpeg' }) : null;
  }
  const RESULT = { requested: 'Request sent', accepted: 'You are now friends', pending: 'Already asked, waiting for them', already: 'Already friends', self: "That's you", not_found: 'No one by that name or code', slow_down: 'Too many requests today' };

  function act(name, el) {
    const a = A(), L = H(), UI = L.UI;
    switch (name) {
      case 'goAcct': { const from = el && el.dataset.from; UI.acct = null; S.ret = UI.screen === 'lobby' && from === 'ranked' ? 'lobby' : UI.screen === 'room' && from === 'room' && UI.net ? 'room' : null; go(a.state === 'in' ? 'me' : 'acct'); return true; }
      case 'goMe': S.hist = null; S.duos = null; go(a.state === 'in' ? 'me' : 'acct'); return true;
      case 'goBoard': if (a.state !== 'in') { go('acct'); return true; } S.board = {}; go('board'); return true;
      case 'goFriends': if (a.state !== 'in') { if (UI.addCode) L.toast('Sign in to add your friend'); go('acct'); return true; } a.beat().then(render); go('friends'); return true;
      case 'goSettings': go('settings'); return true;
      case 'askSignInYes': tally('ask.signin.yes'); S.fromAsk = true; UI.acct = null; S.ret = null; go('acct'); return true;
      case 'askSignInNo': tally('ask.signin.no'); UI.modal = null; render(); return true;
      case 'shareApp': { const from = el.dataset.from === 'settings' ? 'settings' : 'menu'; tally('share.' + from); openShare(from); return true; }
      case 'shareAppSend': sendApp((UI.modal && UI.modal.from) || 'menu'); return true;
      case 'shareAppCopy': copyApp((UI.modal && UI.modal.from) || 'menu'); return true;
      case 'shareAppWa': tally('share.' + ((UI.modal && UI.modal.from) || 'menu') + '.whatsapp'); return false;   // the link itself opens WhatsApp
      case 'getApp': tally('getapp.menu'); return false;   // the website's "Get the iPhone app": the link opens the App Store
      case 'shareAppClose': if (UI.modal && UI.modal.from === 'ask') tally('ask.share.no'); UI.modal = null; render(); return true;
      case 'rateTap': tally('ask.rating.settings'); return false;   // the link itself opens the store
      case 'socBack': { const back = ['menu', 'settings', 'me', 'room', 'friends', 'lobby'].includes(UI.prevScreen) && UI.prevScreen !== UI.screen ? UI.prevScreen : 'menu'; UI.prevScreen = 'menu'; UI.screen = UI.net && back === 'menu' ? 'room' : back; render(); return true; }
      case 'legal': UI.legalDoc = el.dataset.doc; if (UI.screen !== 'legal') UI.legalFrom = UI.screen; UI.screen = 'legal'; UI.modal = null; render(); return true;
      case 'legalBack': UI.screen = UI.legalFrom || 'settings'; render(); return true;
      case 'acctResend': if (a.pendingVia !== 'email' && a.pendingPhone) return act(a.pendingVia === 'whatsapp' ? 'acctWa' : 'acctSms', { again: true });
      // falls through: a new code to the same email
      case 'acctSend': {
        const email = name === 'acctSend' ? val('acEmail').trim() : a.pendingEmail;
        if (name === 'acctSend') UI.acct.email = email;   // kept through the redraw if sending fails
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { UI.acct.msg = 'That email address does not look right.'; render(); return true; }
        // the server takes one code request per address a minute: the resend link waits the same minute, counting down
        busy(async () => { try { await a.sendCode(email); UI.acct.step = 'code'; UI.acct.msg = name === 'acctResend' ? 'A new code is on its way.' : ''; S.cool = Date.now() + 60000; coolTick(); }
          catch (e) { const w = /security purposes.*?(\d+) seconds?/i.exec(String(e && e.message));
            if (w && email === a.pendingEmail) { UI.acct.step = 'code'; S.cool = Date.now() + (+w[1]) * 1000; coolTick(); }   // a code to this address is already on its way
            UI.acct.msg = a.say(e); } });
        return true;
      }
      case 'acctPhone': UI.acct.step = 'phone'; UI.acct.msg = ''; render(); return true;
      case 'acctWith': {
        const p = el.dataset.p; S.with = p; UI.acct.msg = '';
        busy(async () => { try { const st = await a.signInWith(p); if (!st || st === 'away') return;   // cancelled, or the provider's page took over
          if (root.Metrics) Metrics.count('signin', (st === 'in' ? 'returning' : 'new') + '.' + p + (S.fromAsk ? '.ask' : ''));
          if (st === 'in') { L.toast('Welcome back, ' + a.profile.username, 'good'); UI.screen = landing(UI); } else UI.acct.step = 'name'; } catch (e) { UI.acct.msg = a.say(e); } });
        return true;
      }
      case 'acctSms': case 'acctWa': {
        const via = name === 'acctWa' ? 'whatsapp' : 'sms', again = !!(el && el.again);
        if (!again) UI.acct.phone = val('acPhone');   // kept through the redraw if sending fails
        const phone = again ? a.pendingPhone : a.cleanPhone(val('acPhone'));
        if (!phone) { UI.acct.msg = 'That number does not look right. Put the country code first, like +91.'; render(); return true; }
        S.via = via;
        busy(async () => { try { await a.sendPhoneCode(phone, via); UI.acct.step = 'code'; UI.acct.msg = again ? 'A new code is on its way.' : ''; S.cool = Date.now() + 60000; coolTick(); }
          catch (e) { const w = /security purposes.*?(\d+) seconds?/i.exec(String(e && e.message));
            if (w && phone === a.pendingPhone && via === a.pendingVia) { UI.acct.step = 'code'; S.cool = Date.now() + (+w[1]) * 1000; coolTick(); }
            UI.acct.msg = a.say(e); } });
        return true;
      }
      case 'acctVerify': {
        const code = val('acCode').replace(/\D/g, '');
        if (code.length < 6 || code.length > 10) { UI.acct.msg = 'Type the 6-digit code.'; render(); return true; }   // Supabase can send 6 to 10 digits
        busy(async () => { try { const st = await a.verify(code); UI.acct.msg = ''; if (root.Metrics) Metrics.count('signin', (st === 'in' ? 'returning' : 'new') + '.' + (a.pendingVia || 'email') + (S.fromAsk ? '.ask' : '')); if (st === 'in') { L.toast('Welcome back, ' + a.profile.username, 'good'); UI.screen = landing(UI); } else UI.acct.step = 'name'; } catch (e) { UI.acct.msg = a.say(e); } });
        return true;
      }
      case 'acctEmail': UI.acct.step = 'email'; UI.acct.msg = ''; render(); return true;
      case 'acctAva': UI.acct.ava = el.dataset.a; UI.acct.name = val('acName'); UI.acct.age = document.getElementById('acAge').checked; UI.acct.agree = document.getElementById('acAgree').checked; render(); return true;
      case 'acctClaim': {
        const st = UI.acct, name = val('acName').trim(); st.name = name; st.age = document.getElementById('acAge').checked; st.agree = document.getElementById('acAgree').checked;
        if (!st.age) { st.msg = 'Accounts are for people aged 18 or older. You can still play on this phone without one.'; render(); return true; }
        if (!st.agree) { st.msg = 'Please agree to the Terms and Privacy policy.'; render(); return true; }
        if (!/^[A-Za-z][A-Za-z0-9_]{2,15}$/.test(name)) { st.msg = 'Names are 3 to 16 letters, numbers or _, starting with a letter.'; render(); return true; }
        busy(async () => { try { await a.claim(name, st.ava || L.profile().avatar, true); L.store.set('name', name.slice(0, 14)); if (st.ava) L.store.set('avatar', st.ava); st.msg = ''; if (root.Metrics) Metrics.count('signup', ''); UI.screen = landing(UI); L.toast('Account created', 'good'); } catch (e) { st.msg = a.say(e); } });
        return true;
      }
      case 'signOut': a.signOut(); UI.acct = null; UI.screen = 'menu'; L.toast('Signed out'); render(); return true;
      case 'rename': UI.modal = { type: 'rename' }; render(); return true;
      case 'renameDo': { const v = val('rnIn').trim(); busy(async () => { try { await a.update({ username: v }); L.store.set('name', v.slice(0, 14)); UI.modal = null; } catch (e) { UI.modal = { type: 'rename', msg: a.say(e) }; } }); return true; }
      case 'boardTab': S.tab = el.dataset.tab; render(); return true;
      case 'shareCode': shareCode(); return true;
      case 'frAdd': { const h = val('frIn').trim(); if (!h) return true; UI.addCode = null; busy(async () => { try { L.toast(RESULT[await a.addFriend(h)] || 'Done'); } catch (e) { L.toast(a.say(e)); } }); return true; }
      case 'frAccept': a.respond(el.dataset.u, true).then(() => { L.toast('You are now friends with ' + el.dataset.u, 'good'); render(); }).catch((e) => L.toast(a.say(e))); return true;
      case 'frDecline': a.respond(el.dataset.u, false).then(render).catch((e) => L.toast(a.say(e))); return true;
      case 'frCard': S.friend = el.dataset.u; UI.modal = { type: 'friend' }; render(); return true;
      case 'frRemove': a.removeFriend(el.dataset.u).then(() => { UI.modal = null; render(); }); return true;
      case 'frBlock': a.block(el.dataset.u).then(() => { UI.modal = null; L.toast(el.dataset.u + ' is blocked'); render(); }); return true;
      case 'frReport': a.report(el.dataset.u, 'name').then((r) => { L.toast(r === 'reported' ? 'Thanks. We will look at this name.' : RESULT[r] || 'Done'); }); return true;
      case 'frInvite': {
        const u = el.dataset.u;
        if (!(UI.net && L.isHost())) { if (UI.net) { L.toast('Only the host can invite'); return true; } L.createRoom(); }
        const send = (tries) => { const code = UI.net && UI.net.code; if (!code) { if (tries > 0) setTimeout(() => send(tries - 1), 300); return; }
          a.setPresence('online', code); a.invite(u, code).then((r) => L.toast(r === 'sent' ? 'Invite sent to ' + u : r === 'slow_down' ? 'Invite already sent' : 'Could not invite ' + u)).catch((e) => L.toast(a.say(e))); };
        send(20); return true;
      }
      case 'invJoin': { if (el.dataset.id) a.dismissInvite(+el.dataset.id).catch(() => {}); joinRoom(el.dataset.room); return true; }
      case 'pushOn': a.enablePush().then((st) => { L.toast(st === 'on' ? 'Invite notices are on' : st === 'denied' ? 'Notices are off in your phone\'s Settings' : 'Notices are not available here'); render(); }); return true;
      case 'invClose': UI.inviteNow = null; a.dismissInvite(+el.dataset.id).then(render).catch(() => {}); render(); return true;
      case 'metrics': Metrics.setOn(!Metrics.on()); render(); return true;
      case 'showOnline': a.update({ showOnline: a.profile.show_online === false }).then(render).catch((e) => L.toast(a.say(e))); return true;
      case 'exportData': busy(async () => { try { const d = await a.exportData(); UI.modal = { type: 'export', text: JSON.stringify(d, null, 2) }; } catch (e) { L.toast(a.say(e)); } }); return true;
      case 'exportShare': { const t = UI.modal && UI.modal.text; if (!t) return true;
        (async () => { try { if (navigator.share) { await navigator.share({ title: 'My Limpa data', text: t }); return; } } catch (e) { return; }
          try { await navigator.clipboard.writeText(t); L.toast('Your data is copied'); } catch (e) { L.toast('Select the text to copy it'); } })(); return true; }
      case 'deleteAsk': UI.modal = { type: 'deleteAsk' }; render(); return true;
      case 'deleteDo': busy(async () => { try { await a.deleteAccount(); UI.modal = null; UI.screen = 'menu'; L.toast('Your account is deleted'); } catch (e) { UI.modal = { type: 'deleteAsk', msg: a.say(e) }; } }); return true;
    }
    return !!(root.Shop && root.Shop.act && root.Shop.act(name, el));   // Looks and the Supporter pack (js/shop.js)
  }

  function init() {
    const a = A(); if (!a) return;
    a.on((what) => {
      const UI = H().UI;
      // tapped a notice: straight into that room
      if (what && what.openInvite) { setTimeout(() => joinRoom(what.openInvite.room), 300); return; }
      if (what === 'push' && UI.screen === 'friends') { render(); return; }
      // the heartbeat brings the same friends list every 20 s: redraw only when something in it changed, and never Settings,
      // which shows none of it (a redraw there stopped a scroll mid-swipe and, until 21 Dec 2026, jumped back to the top)
      if (what === 'inbox') { const sig = JSON.stringify(a.inbox); if (sig === S.inboxSig) return; S.inboxSig = sig; if (!['menu', 'friends', 'me'].includes(UI.screen)) return; }
      if (what && what.invite) { UI.inviteNow = what.invite; clearTimeout(S.invT); S.invT = setTimeout(() => { if (UI.inviteNow === what.invite) { UI.inviteNow = null; if (UI.screen !== 'game') render(); } }, 45000); try { H().Sound.play('turn', true); } catch (e) {} if (navigator.vibrate) try { navigator.vibrate(60); } catch (e) {} }
      if (what === 'signedOut' && ['me', 'board', 'friends'].includes(UI.screen)) UI.screen = 'menu';
      // signed in: rooms and the New game table use the account's name and picture, so friends see the same player everywhere
      if ((what === 'profile' || what === 'signedIn') && a.state === 'in' && a.profile) {
        const L = H(); if (L.store.get('name') !== a.profile.username) L.store.set('name', a.profile.username);
        if (a.profile.avatar && L.store.get('avatar') !== a.profile.avatar) L.store.set('avatar', a.profile.avatar);
        if (UI.addCode && UI.screen !== 'friends') { setTimeout(() => act('goFriends'), 300); }
      }
      // signed in from the link in the email: pick a name, or welcome back
      if (what && what.linkIn && what.via && root.Metrics) Metrics.count('signin', (what.linkIn === 'in' ? 'returning' : 'new') + '.' + what.via + (S.fromAsk ? '.ask' : ''));
      if (what && what.linkIn) { if (what.linkIn === 'name') { UI.acct = { step: 'name', msg: '' }; go('acct'); } else { H().toast('Welcome back, ' + a.profile.username, 'good'); go('me'); } return; }
      if (what && what.linkError) { H().toast(what.linkError, 'err'); return; }
      const typing = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);   // never redraw under someone's typing
      if (typing) return;
      if ((what && what.rated) || (what && what.invite) || ['menu', 'friends', 'me', 'settings', 'acct'].includes(UI.screen)) render();
    });
    a.init();
    // opened from a friend's "add me" link: straight to Friends with their code filled in (or sign in first)
    if (H().UI.addCode) setTimeout(() => act('goFriends'), 500);
  }

  root.Social = { screens: { acct, me, board, friends, settings, legal }, menuBar, modal, overlay, resultLine, afterRender, forfeit, act, init, gameDone, onMenu, _S: S };
})(window);
