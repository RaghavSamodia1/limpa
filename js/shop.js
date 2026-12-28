/* Limpa Canasta: looks and the Supporter pack.
   The game is free in full, with no ads. One optional purchase, the Supporter pack, unlocks extra card backs and table
   colours (looks only, never an edge in the game), and two tips say thank you. It is there to pay the yearly store fees
   and the server, nothing more (vault/Launch.md has the sums).
   Purchases only exist in the App Store and Google Play apps, through cordova-plugin-purchase (window.CdvPurchase) in
   the Capacitor build. The web version shows the looks you own and says where the pack is sold. ?demo uses a pretend
   store so the screens can be tried and tested. Nothing about purchases is sent to our server: Apple or Google know,
   and this phone keeps a "supporter" flag that Restore purchases can rebuild. */
(function (root) {
  'use strict';
  const H = () => root.__limpa;
  const KEY = 'limpa.shop.';
  const get = (k) => { try { return localStorage.getItem(KEY + k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(KEY + k, v); } catch (e) {} };

  // product ids, the same in App Store Connect and the Play Console
  const PACK = 'supporter_pack', TIPS = ['tip_small', 'tip_large'];
  const TIP_NAME = { tip_small: 'Chai tip', tip_large: 'Breakfast tip' };
  // ?demo only (screenshots, tests); the store apps show the player's own price from Apple or Google. In rupees, as set in the stores (India is the base country).
  const FALLBACK_PRICE = { supporter_pack: '₹199', tip_small: '₹99', tip_large: '₹499' };

  // looks: the first of each is free; the rest come with the Supporter pack. Colours are [deep, light].
  const BACKS = [
    { id: 'berry', name: 'Berry', c: ['#8E1F4F', '#C2335E'] },
    { id: 'espresso', name: 'Espresso', c: ['#3A1F12', '#7A4426'] },
    { id: 'indigo', name: 'Indigo', c: ['#28286E', '#4F4DB8'] },
    { id: 'leaf', name: 'Leaf', c: ['#1D5537', '#2F8A57'] },
    { id: 'saffron', name: 'Saffron', c: ['#A9470A', '#E07A1F'] },
  ];
  const TABLES = [
    { id: 'peach', name: 'Peach', c: ['#FFE7C4', '#FFC9A0'], d: ['#4A2B1D', '#2C1911'] },   // d: the same felt in dark mode
    { id: 'mint', name: 'Mint', c: ['#E3F5E6', '#B9E3C4'], d: ['#22402D', '#14281C'] },
    { id: 'sky', name: 'Sky', c: ['#E4EEFF', '#BFD3F7'], d: ['#24304C', '#161D31'] },
    { id: 'rose', name: 'Rose', c: ['#FFE6EC', '#F7BED0'], d: ['#4A2532', '#2D1620'] },
  ];

  const S = { store: null, kind: 'none', prices: {}, busy: false, ready: false };
  const supporter = () => get('supporter') === '1';
  const free = (list, id) => list[0].id === id;
  const pick = (list, id) => list.find((x) => x.id === id) || list[0];
  const current = () => ({ back: pick(BACKS, get('back')), table: pick(TABLES, get('table')) });
  const canUse = (list, id) => free(list, id) || supporter();

  const felt = (t) => (document.documentElement.getAttribute('data-theme') === 'dark' ? t.d : t.c);   // Settings > Appearance
  // paint the chosen looks: the card back and table colours are CSS variables (css/style.css)
  function apply() {
    const cur = current(), st = document.documentElement.style;
    const back = canUse(BACKS, cur.back.id) ? cur.back : BACKS[0], table = canUse(TABLES, cur.table.id) ? cur.table : TABLES[0];
    if (back === BACKS[0]) { st.removeProperty('--back'); st.removeProperty('--back-2'); } else { st.setProperty('--back', back.c[0]); st.setProperty('--back-2', back.c[1]); }
    const tc = felt(table);
    if (table === TABLES[0]) { st.removeProperty('--table'); st.removeProperty('--table-2'); } else { st.setProperty('--table', tc[0]); st.setProperty('--table-2', tc[1]); }
  }

  function grant(id) {
    if (id === PACK) { if (!supporter()) { set('supporter', '1'); apply(); thanks('You are a Supporter. Thank you! New card backs and tables are open.'); } }
    else if (TIPS.includes(id)) thanks('Thank you for the ' + (TIP_NAME[id] || 'tip').toLowerCase() + '! It keeps the game running.');
  }
  function thanks(msg) { try { H().toast(msg, 'good'); H().Sound.play('win', true); } catch (e) {} redraw(); }
  function redraw() { try { const L = H(); if (L && L.UI.screen === 'settings') L.render(); } catch (e) {} }

  // ---------------------------------------------------------------- the store
  // cordova-plugin-purchase v13 in the Capacitor app
  function nativeStore() {
    const C = root.CdvPurchase; if (!C || !C.store) return null;
    const plat = root.Capacitor && root.Capacitor.getPlatform ? root.Capacitor.getPlatform() : (root.cordova && root.cordova.platformId);
    const platform = plat === 'ios' ? C.Platform.APPLE_APPSTORE : plat === 'android' ? C.Platform.GOOGLE_PLAY : null;
    if (!platform) return null;
    const store = C.store;
    store.register([{ id: PACK, type: C.ProductType.NON_CONSUMABLE, platform }]
      .concat(TIPS.map((id) => ({ id, type: C.ProductType.CONSUMABLE, platform }))));
    // no receipt server: the store has already charged, so grant and finish (finishing consumes a tip, acknowledges the pack)
    store.when()
      // only our three products: the App Store's receipt for the app itself also arrives here, as a product named
      // io.github.raghavsamodia1.limpa, and was counted as a purchase (22 Dec 2026: 11 "purchases", none real)
      .approved((t) => { (t.products || []).filter((p) => p.id === PACK || TIPS.includes(p.id)).forEach((p) => { if (root.Metrics && (p.id !== PACK || !supporter())) Metrics.count('purchase', p.id); grant(p.id); }); t.finish(); })
      .productUpdated((p) => { const o = p.getOffer && p.getOffer(); const pr = o && o.pricingPhases && o.pricingPhases[0]; if (pr && pr.price) S.prices[p.id] = pr.price; if (p.id === PACK && p.owned) grant(PACK); redraw(); });
    store.error((e) => { if (e && e.code !== C.ErrorCode.PAYMENT_CANCELLED) { try { H().toast('The store said: ' + (e.message || 'something went wrong'), 'err'); } catch (x) {} } });
    store.initialize([platform]).then(() => { S.ready = true; if (store.owned(PACK)) grant(PACK); redraw(); });
    return {
      kind: 'native',
      buy: (id) => { const p = store.get(id, platform), o = p && p.getOffer(); if (!o) return Promise.reject(new Error('This is not available right now.')); return o.order().then((err) => { if (err && err.code !== C.ErrorCode.PAYMENT_CANCELLED) throw new Error(err.message || 'The purchase did not go through.'); }); },
      restore: () => store.restorePurchases().then(() => { if (store.owned(PACK)) grant(PACK); return store.owned(PACK); }),
    };
  }
  // ?demo: a pretend store that says yes, for trying the screens and for tests
  function fakeStore() {
    S.ready = true;
    return {
      kind: 'fake',
      buy: (id) => new Promise((ok) => setTimeout(() => { grant(id); ok(); }, 300)),
      restore: () => Promise.resolve(supporter()),
    };
  }

  // ---------------------------------------------------------------- Settings: Looks and Support the game
  const price = (id) => S.prices[id] || (S.kind === 'fake' ? FALLBACK_PRICE[id] : '');
  function swatches(list, which, curId) {
    return `<div class="looks" role="radiogroup" aria-label="${which === 'back' ? 'Card back' : 'Table colour'}">${list.map((x) => {
      const locked = !canUse(list, x.id), on = x.id === curId;
      const art = which === 'back'
        ? `<span class="lk-back" style="--b1:${x.c[0]};--b2:${x.c[1]}"></span>`
        : `<span class="lk-table" style="--t1:${felt(x)[0]};--t2:${felt(x)[1]}"></span>`;
      return `<button class="lk${on ? ' on' : ''}${locked ? ' locked' : ''}" role="radio" aria-checked="${on}" data-act="shopLook" data-kind="${which}" data-id="${x.id}" aria-label="${x.name}${locked ? ', Supporter pack' : ''}"><span class="lk-art">${art}${locked ? `<i class="lk-lock">${H().ic('lock')}</i>` : ''}</span><small>${x.name}</small></button>`;
    }).join('')}</div>`;
  }
  // the chosen card back on the chosen table, so the two can be judged together
  const preview = (cur) => `<div class="lk-prev" aria-hidden="true" style="--t1:${felt(cur.table)[0]};--t2:${felt(cur.table)[1]};--b1:${cur.back.c[0]};--b2:${cur.back.c[1]}">${
    [0, 1, 2, 3].map((i) => `<span class="lk-back" style="--i:${i}"></span>`).join('')}</div>`;
  function settingsHTML() {
    const cur = current(), L = H(), has = supporter();
    let sell;
    if (has) sell = `<div class="supcard own">${L.ic('heart')}<div><b>You are a Supporter</b><small>Thank you. Every card back and table colour is yours.</small></div></div>`;
    else if (S.store) sell = `<div class="supcard"><div class="sup-art">${BACKS.slice(1, 4).map((b, i) => `<span class="lk-back" style="--b1:${b.c[0]};--b2:${b.c[1]};--i:${i}"></span>`).join('')}</div>
        <div class="sup-txt"><b>Supporter pack</b><small>Limpa Canasta is free with no ads. The pack adds ${BACKS.length - 1} card backs and ${TABLES.length - 1} table colours, and pays for the servers.</small></div>
        <button class="btn sm" data-act="shopBuy" data-id="${PACK}" ${S.busy || !S.ready ? 'disabled' : ''}>${price(PACK) ? 'Get it · ' + L.esc(price(PACK)) : 'Get it'}</button></div>`;
    else sell = `<p class="fine">The Supporter pack, which opens every card back and table colour, is in the App Store and Google Play apps.</p>`;
    const tips = S.store ? `<div class="tips">${TIPS.map((id) => `<button class="btn ghost sm" data-act="shopBuy" data-id="${id}" ${S.busy || !S.ready ? 'disabled' : ''}>${L.esc(TIP_NAME[id])}${price(id) ? ' · ' + L.esc(price(id)) : ''}</button>`).join('')}</div>
        <div class="rows"><button class="row" data-act="shopRestore" ${S.busy ? 'disabled' : ''}>${L.ic('restore')}<span class="rl">Restore purchases<small>Bought the pack before? Get it back</small></span></button></div>` : '';
    return `<h2 class="sh">Looks</h2>
      <div class="lookbox">${preview(cur)}
        <div><p class="lk-h">Card back<b>${cur.back.name}</b></p>${swatches(BACKS, 'back', cur.back.id)}</div>
        <div><p class="lk-h">Table<b>${cur.table.name}</b></p>${swatches(TABLES, 'table', cur.table.id)}</div></div>
      <h2 class="sh">Support the game</h2>${sell}${tips}`;
  }

  function act(name, el) {
    const L = H();
    switch (name) {
      case 'shopLook': {
        const kind = el.dataset.kind, list = kind === 'back' ? BACKS : TABLES, id = el.dataset.id;
        if (!canUse(list, id)) { L.toast(S.store ? 'This one comes with the Supporter pack' : 'This one comes with the Supporter pack, in the store apps'); return true; }
        set(kind, id); apply(); L.render(); return true;
      }
      case 'shopBuy': {
        if (!S.store || S.busy) return true;
        S.busy = true; L.render();
        S.store.buy(el.dataset.id).catch((e) => L.toast(e.message || 'The purchase did not go through', 'err'))
          .then(() => { S.busy = false; L.render(); });
        return true;
      }
      case 'shopRestore': {
        if (!S.store || S.busy) return true;
        S.busy = true; L.render();
        S.store.restore().then((had) => L.toast(had ? 'Supporter pack restored' : 'No Supporter pack found on this store account'))
          .catch((e) => L.toast(e.message || 'Could not reach the store', 'err'))
          .then(() => { S.busy = false; L.render(); });
        return true;
      }
    }
    return false;
  }

  function init() {
    apply();
    const demo = /[?&]demo\b/.test(root.location ? root.location.search : '');
    let started = false;
    const start = () => { if (started) return; started = true; try { S.store = demo ? fakeStore() : nativeStore(); } catch (e) { S.store = null; } S.kind = S.store ? S.store.kind : 'none'; redraw(); };
    // In the store apps the purchase plugin can appear a moment after this runs, and Cordova's deviceready may
    // already have fired by then, so wait for whichever comes first: deviceready, or the plugin showing up
    // (checked every 200 ms for up to 15 s). Only then decide there is no store.
    const native = root.Capacitor && root.Capacitor.isNativePlatform && root.Capacitor.isNativePlatform();
    if (demo || !native || root.CdvPurchase) return start();
    document.addEventListener('deviceready', () => setTimeout(start, 0), { once: true });
    let tries = 0;
    const poll = setInterval(() => { if (started || root.CdvPurchase || ++tries >= 75) { clearInterval(poll); start(); } }, 200);
  }

  root.Shop = { settingsHTML, act, init, apply, supporter, BACKS, TABLES, PACK, TIPS, _S: S };
})(window);
