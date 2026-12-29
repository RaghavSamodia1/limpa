/*!
 * Limpa Canasta — Rules Engine (2v2)
 * Pure, serialisable game logic. Runs in the browser today and can be moved
 * unchanged into a Firebase Cloud Function (server-authoritative) later.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LimpaEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CFG = {
    players: 4, handSize: 13, extraDeckSize: 11, completeAt: 7, maxLen: 13, maxSets: 3, maxWilds: 1,
    pts: { pure: 200, impure: 100, timpa: 500, goOut: 100, deckPenalty: -100 },
    drawSeconds: 60,
    // Computer players only build sets from edge ranks; middle ranks (5-10) are kept for sequences.
    botSetRanks: [1, 13, 12, 11, 3, 4],
    // Computer players: picking up the pile for a low-value use of the top card (adding it to a
    // completed impure meld, or a new impure meld built with a wildcard from hand) is only allowed
    // if another pile card also gets melded that turn, or the player goes out. false = old behaviour.
    botPilePayoff: true,
  };
  /* House rules (22 Dec 2026). Each game carries its own rules in state.rules; a game saved before then has none and
     plays the standard 2v2 rules. 6 players (3v3) play with 3 decks, 15-card hands, 13-card extra decks and melds of 9. */
  const RULES4 = { players: 4, decks: 2, handSize: 13, extraDeckSize: 11, completeAt: 7, outMelds: 2, outPure: 1, deckToCentre: true, cardPoints: false };
  const RULES6 = { players: 6, decks: 3, handSize: 15, extraDeckSize: 13, completeAt: 9, outMelds: 3, outPure: 1, deckToCentre: true, cardPoints: false };
  const MELD_SIZES = [5, 6, 7, 8, 9, 10];
  // A full, checked rule set from any partial one: the table size picks the cards; the rest may be changed within limits.
  function makeRules(o) {
    o = o || {};
    const base = o.players === 6 ? RULES6 : RULES4, int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
    const r = Object.assign({}, base);
    r.completeAt = MELD_SIZES.includes(o.completeAt) ? o.completeAt : base.completeAt;
    r.outMelds = int(o.outMelds, 1, 4, base.outMelds);
    r.outPure = int(o.outPure, 0, r.outMelds, Math.min(base.outPure, r.outMelds));
    r.deckToCentre = o.deckToCentre === undefined ? base.deckToCentre : !!o.deckToCentre;
    r.cardPoints = !!o.cardPoints;
    return r;
  }
  const rulesOf = (state) => (state && state.rules) || RULES4;
  // The standard rules for that table size: only these games are rated
  const isStandard = (r) => { r = makeRules(r); const b = r.players === 6 ? RULES6 : RULES4; return ['completeAt', 'outMelds', 'outPure', 'deckToCentre', 'cardPoints'].every((k) => r[k] === b[k]); };
  /* Card points (house rule, Raghav 21 Dec 2026): on top of the classic points every card is worth something. Each card
     in a team's melds (finished or not) counts for that team; at the end each card left in a hand counts for the other
     team. An extra deck nobody claimed counts for nobody, nor do the centre stack and the pile. */
  const cardValue = (c) => (c.s === 'J' ? 3 : c.r === 2 ? 2 : c.r === 1 || c.r === 14 ? 1.5 : c.r <= 7 ? .5 : 1);
  const cardsValue = (list) => list.reduce((a, c) => a + (c ? cardValue(c) : 0), 0);
  const nSeats = (state) => state.seats.length;
  const needOf = (state) => rulesOf(state).completeAt;
  // cards in the centre stack after the deal: the game's clock (33 for 2v2, 45 for 3v3)
  const stackStart = (r) => r.decks * 54 - r.players * r.handSize - 2 * r.extraDeckSize - 1;

  const WILD_ERR = 'Only one wildcard (Joker or 2) is allowed per meld.';
  const SUITS = ['S', 'H', 'D', 'C'];
  const SUIT_IX = { S: 0, H: 1, D: 2, C: 3 };
  const SUIT_SYM = { S: '♠', H: '♥', D: '♦', C: '♣', J: '★' };
  const RANK_TXT = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

  const rankTxt = (r) => RANK_TXT[r] || String(r);
  const rankPlural = (r) => ({ A: 'aces', J: 'jacks', Q: 'queens', K: 'kings' }[rankTxt(r)] || rankTxt(r) + 's');   // "a set of aces", not "a set of As"
  const cardName = (c) => (c.s === 'J' ? 'Joker' : rankTxt(c.r) + SUIT_SYM[c.s]);
  const isWildType = (c) => c.s === 'J' || c.r === 2;
  const teamOf = (seat) => seat % 2;
  const jclone = (o) => JSON.parse(JSON.stringify(o));
  // Copy of a game state. Card objects and the card lists inside melds are never edited in place (they are replaced),
  // so they are shared; every container that does get edited in place is copied. Much faster than a JSON round trip.
  function clone(st) {
    if (!st || !st.seats || !st.teams) return jclone(st);
    const s = Object.assign({}, st);
    s.seats = st.seats.map((p) => Object.assign({}, p, { hand: p.hand.slice() }));
    s.teams = st.teams.map((t) => Object.assign({}, t, { deck: t.deck.slice(), penalties: t.penalties.slice(), melds: t.melds.map((m) => Object.assign({}, m)) }));
    s.stack = st.stack.slice(); s.discard = st.discard.slice();
    return s;                                         // state.minds and state.log are copy-on-write (see witness, log), so they are shared
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildCards(decks) {
    const cards = []; let id = 0;
    for (let d = 0; d < (decks || 2); d++) {
      for (const s of SUITS) for (let r = 1; r <= 13; r++) cards.push({ id: 'c' + id++, s, r });
      cards.push({ id: 'c' + id++, s: 'J', r: 0 });
      cards.push({ id: 'c' + id++, s: 'J', r: 0 });
    }
    return cards; // 108 (162 with 3 decks)
  }

  /* ---------------- Meld validation ---------------- */
  const isNaturalAt = (c, r, suit) => c.s === suit && (c.r === r || (c.r === 1 && r === 14));

  function validateSeq(slots, suit) {
    if (slots.length < 3) return { ok: false, error: 'A meld needs at least 3 cards.' };
    let wilds = 0, nat = 0;
    const has = new Set();
    for (let i = 0; i < slots.length; i++) {
      const { c, r } = slots[i];
      if (r < 1 || r > 14) return { ok: false, error: 'The sequence runs past the Ace.' };
      if (i > 0 && r !== slots[i - 1].r - 1) return { ok: false, error: 'That would leave a gap in the sequence.' };
      has.add(r);
      if (isNaturalAt(c, r, suit)) { nat++; continue; }
      if (isWildType(c)) { wilds++; continue; }
      return { ok: false, error: cardName(c) + " doesn't fit this " + SUIT_SYM[suit] + ' sequence.' };
    }
    if (has.has(14) && has.has(1)) return { ok: false, error: "Sequences can't wrap around (K-A-2)." };
    if (wilds > CFG.maxWilds) return { ok: false, error: WILD_ERR };
    if (nat < 1) return { ok: false, error: 'A meld needs natural cards.' };
    return { ok: true, pure: wilds === 0, wilds };
  }

  function permutations(arr) {
    if (arr.length <= 1) return [arr.slice()];
    const out = [];
    arr.forEach((x, i) => {
      const rest = arr.slice(0, i).concat(arr.slice(i + 1));
      for (const p of permutations(rest)) out.push([x].concat(p));
    });
    return out;
  }

  // Best valid arrangement of `cards` as a sequence of `suit`. Existing cards keep
  // their place where possible; a displaced wildcard prefers the low end, then the high end.
  function arrangeSeq(cards, suit, prevSlots, accept, collect) {
    const L = cards.length;
    if (L < 3) return { ok: false, error: 'A meld needs at least 3 cards.' };
    if (L > CFG.maxLen) return { ok: false, error: 'A sequence can hold at most 13 cards.' };
    const fixed = cards.filter((c) => !isWildType(c));
    const flex = cards.filter(isWildType);
    for (const c of fixed) if (c.s !== suit) return { ok: false, error: cardName(c) + " isn't " + SUIT_SYM[suit] + '.' };
    if (flex.length > CFG.maxWilds + 1) return { ok: false, error: WILD_ERR };
    const prev = {};
    (prevSlots || []).forEach((s) => { prev[s.c.id] = s.r; });
    let best = null, lastErr = 'These cards do not form a valid sequence.';
    for (let T = 14; T - L + 1 >= 1; T--) {
      const lo = T - L + 1;
      if (T === 14 && lo === 1) continue;
      const pos = {};
      let fail = false;
      for (const c of fixed) {
        let r = c.r;
        if (c.r === 1) r = T === 14 ? 14 : 1;
        if (r < lo || r > T || pos[r]) { fail = true; break; }
        pos[r] = c;
      }
      if (fail) continue;
      const free = [];
      for (let r = T; r >= lo; r--) if (!pos[r]) free.push(r);
      for (const perm of permutations(flex)) {
        const slots = [];
        for (let r = T; r >= lo; r--) slots.push({ c: pos[r] || perm[free.indexOf(r)], r });
        const v = validateSeq(slots, suit);
        if (!v.ok) { lastErr = v.error; continue; }
        if (accept && !accept(slots)) { lastErr = 'The wildcard cannot go in that spot.'; continue; }
        if (collect) collect.push({ slots, pure: v.pure });
        let score = 0;
        for (const s of slots) {
          if (prev[s.c.id] !== undefined && prev[s.c.id] === s.r) score += 1000;
          if (s.c.r === 2 && s.c.s === suit && s.r === 2) score += 100;
        }
        score -= T;
        if (!best || score > best.score) best = { score, slots, pure: v.pure };
      }
    }
    if (!best) return { ok: false, error: lastErr };
    return { ok: true, slots: best.slots, pure: best.pure };
  }

  function validateSet(cards, rank) {
    if (cards.length < 3) return { ok: false, error: 'A meld needs at least 3 cards.' };
    if (cards.length > CFG.maxLen) return { ok: false, error: 'A meld can hold at most 13 cards.' };
    let wilds = 0;
    for (const c of cards) {
      if (c.s !== 'J' && c.r === rank) continue;
      if (isWildType(c)) { wilds++; continue; }
      return { ok: false, error: cardName(c) + " doesn't match this set of " + rankPlural(rank) + '.' };
    }
    if (wilds > CFG.maxWilds) return { ok: false, error: WILD_ERR };
    return { ok: true, pure: wilds === 0 };
  }

  function setRankOf(cards) {
    const nat = new Set(cards.filter((c) => !isWildType(c)).map((c) => c.r));
    if (nat.size > 1) return null;
    if (nat.size === 1) return [...nat][0];
    return cards.some((c) => c.r === 2 && c.s !== 'J') ? 2 : null;
  }

  function wildSig(slots, ids) {
    return slots.filter((x) => ids.includes(x.c.id)).map((x) => x.c.id + '@' + x.r).sort().join('|');
  }

  function newMeldOptions(cards, setsOnTable) {
    const v = checkNewMeld(cards, setsOnTable);
    if (!v.ok || v.meld.type !== 'seq') return [];
    const ids = cards.filter(isWildType).map((c) => c.id);
    if (!ids.length) return [];
    const all = []; arrangeSeq(cards, v.meld.suit, null, null, all);
    const seen = {}; const out = [];
    for (const l of all) {
      const sig = wildSig(l.slots, ids);
      if (seen[sig]) continue; seen[sig] = 1;
      out.push({
        sig, pure: l.pure, suit: v.meld.suit,
        label: l.slots.filter((x) => ids.includes(x.c.id)).map((x) =>
          cardName(x.c) + (isNaturalAt(x.c, x.r, v.meld.suit) ? ' as itself' : ' as ' + rankTxt(x.r))).join(', '),
        cards: l.slots.map((x) => ({ c: x.c, r: x.r })),
      });
    }
    return out;
  }

  function checkNewMeld(cards, setsOnTable, choice) {
    if (cards.length < 3) return { ok: false, error: 'Select at least 3 cards to start a meld.' };
    let suits = [...new Set(cards.filter((c) => !isWildType(c)).map((c) => c.s))];
    if (!suits.length) suits = [...new Set(cards.filter((c) => c.s !== 'J').map((c) => c.s))];
    let seqErr = null;
    if (suits.length === 1) {
      const ids = cards.filter(isWildType).map((c) => c.id);
      const a = arrangeSeq(cards, suits[0], null, choice ? (sl) => wildSig(sl, ids) === choice : null);
      if (a.ok) return { ok: true, meld: { type: 'seq', suit: suits[0], slots: a.slots, pure: a.pure } };
      seqErr = a.error;
    }
    const rank = setRankOf(cards);
    if (rank !== null) {
      const v = validateSet(cards, rank);
      if (v.ok) {
        if ((setsOnTable || 0) >= CFG.maxSets) return { ok: false, error: 'Your team already has ' + CFG.maxSets + ' sets on the table.' };
        return { ok: true, meld: { type: 'set', rank, cards: cards.slice(), pure: v.pure } };
      }
      if (!seqErr || v.error === WILD_ERR) seqErr = v.error;
    }
    return { ok: false, error: seqErr || 'These cards do not form a sequence or a set.' };
  }

  function meldCards(m) { return m.type === 'seq' ? m.slots.map((s) => s.c) : m.cards; }
  function meldPure(m) {
    return m.type === 'seq' ? validateSeq(m.slots, m.suit).pure : validateSet(m.cards, m.rank).pure;
  }
  function isTimpa(m) {
    return m.type === 'seq' && m.slots.length === 13 && m.slots.every((s) => isNaturalAt(s.c, s.r, m.suit));
  }
  function isClosed(m) { return meldCards(m).length >= CFG.maxLen; }
  function isComplete(m) { return meldCards(m).length >= (m.need || CFG.completeAt); }   // m.need: the game's meld size
  function countsPure(m) { return m.scored === 'timpa' || (m.scored !== 'impure' && meldPure(m)); }

  function checkAdd(meld, cards, wildPos) {
    if (!cards.length) return { ok: false, error: 'No cards selected.' };
    if (isClosed(meld)) return { ok: false, error: isTimpa(meld) ? 'This Timpa is complete and locked.' : 'This meld has 13 cards and is closed.' };
    if (meld.type === 'seq') {
      const wild = cards.find(isWildType);
      const ranks = meld.slots.map((x) => x.r);
      const hi = Math.max(...ranks), lo = Math.min(...ranks);
      let accept = null;
      if (wild && wildPos) {
        accept = (sl) => {
          const r = sl.find((x) => x.c.id === wild.id).r;
          if (wildPos === 'high') return r > hi;
          if (wildPos === 'low') return r < lo;
          return r < wildPos.below && r > wildPos.above;
        };
      }
      const all = meldCards(meld).concat(cards);
      const a = arrangeSeq(all, meld.suit, meld.slots, accept);
      if (a.ok) return { ok: true, slots: a.slots, pure: a.pure };
      if (wild && wildPos && arrangeSeq(all, meld.suit, meld.slots).ok)
        return { ok: false, error: cardName(wild) + " can't go in that spot. Drop it at a valid end or gap." };
      const displaced = meld.slots.find((x) => !isNaturalAt(x.c, x.r, meld.suit) &&
        cards.some((c) => isNaturalAt(c, x.r, meld.suit)));
      if (displaced) return { ok: false, error: 'No valid spot for the displaced ' + cardName(displaced.c) + ', so this move is blocked.' };
      return a;
    }
    const all = meld.cards.concat(cards);
    const v = validateSet(all, meld.rank);
    return v.ok ? { ok: true, cards: all, pure: v.pure } : v;
  }

  // checkAdd for one card, for the computer players: rules out the plain misfits (wrong suit or rank) without the full check.
  function addOne(meld, c) {
    if (!isWildType(c)) {
      if (meld.type === 'set') { if (c.r !== meld.rank) return NO_ADD; }
      else {
        if (c.s !== meld.suit) return NO_ADD;
        let lo = 99, hi = 0, has = false, wild = false;               // with a wildcard or a 2 in it the run can shift, so leave that to checkAdd
        for (const x of meld.slots) { if (x.r < lo) lo = x.r; if (x.r > hi) hi = x.r; if (x.r === c.r || (c.r === 1 && x.r === 14)) has = true; if (isWildType(x.c)) wild = true; }
        if (!wild && !has && c.r !== lo - 1 && c.r !== hi + 1 && !(c.r === 1 && hi === 13)) return NO_ADD;
      }
    }
    return checkAdd(meld, [c]);
  }
  const NO_ADD = { ok: false, error: 'That card does not fit this meld.' };

  function breaksPure(meld, result) {
    return isComplete(meld) && countsPure(meld) && meld.scored !== 'timpa' && !result.pure;
  }

  /* ---------------- Game state ---------------- */
  function createGame(opts) {
    const o = opts || {}, R = makeRules(o.rules), N = R.players;
    const deck = shuffle(buildCards(R.decks));
    // Each game gives its cards new ids, in an order of their own (not the deal's): an id says nothing about the card or
    // where it lies, so an id that ever reached another phone could not name a hidden card (online play, Open Items 10)
    const newIds = shuffle(deck.map((c) => c.id)); deck.forEach((c, i) => { c.id = newIds[i]; });
    const seats = Array.from({ length: N }, (_, i) => ({
      name: (o.seats && o.seats[i] && o.seats[i].name) || 'Player ' + (i + 1),
      avatar: (o.seats && o.seats[i] && o.seats[i].avatar) || '🥞',
      bot: !!(o.seats && o.seats[i] && o.seats[i].bot),
      level: (o.seats && o.seats[i] && o.seats[i].level) || 'smart',
      params: (o.seats && o.seats[i] && o.seats[i].params) || null,
      team: teamOf(i), hand: [],
    }));
    for (let k = 0; k < R.handSize; k++) for (let i = 0; i < N; i++) seats[i].hand.push(deck.pop());
    const teams = [0, 1].map((t) => ({
      name: (o.teamNames && o.teamNames[t]) || (t === 0 ? 'Bhujia' : 'Kachori'),
      deck: deck.splice(deck.length - R.extraDeckSize, R.extraDeckSize),
      deckStatus: 'unclaimed', deckUsed: false, melds: [], penalties: [], bonus: 0,
      ...(R.cardPoints ? { cardPts: true, fromHands: 0 } : {}),
    }));
    const discard = [deck.pop()];
    const state = {
      v: 1, gameId: o.gameId || null, rules: R, seats, teams, stack: deck, discard,
      turn: Math.floor(Math.random() * N), phase: 'draw', turnNo: 0,
      mustUse: null, pileBackup: null, drewFrom: null, pileRefused: false,
      finalTurn: false, nextMeldId: 1, log: [], result: null,
    };
    mindsOf(state);
    startTurn(state, state.turn, []);
    return state;
  }

  /* A game's starting position as card ids, small enough to keep, with what each id is (a game's ids are its own since
     14 Dec 2026; older records used the fixed 'c0'..'c107' of buildCards). With the list of moves it replays the game
     exactly (tools/analyze-games.js replays the games in records/). */
  function dealOf(state) {
    const ids = (a) => a.map((c) => c.id), kinds = {};
    const note = (a) => a.forEach((c) => { kinds[c.id] = ctype(c); });
    state.seats.forEach((p) => note(p.hand)); state.teams.forEach((t) => note(t.deck)); note(state.stack); note(state.discard);
    return { hands: state.seats.map((p) => ids(p.hand)), decks: state.teams.map((t) => ids(t.deck)), stack: ids(state.stack), discard: ids(state.discard), turn: state.turn, kinds };
  }
  const fromKind = (id, k) => (k === 'J' ? { id, s: 'J', r: 0 } : { id, s: k[0], r: +k.slice(1) });
  function fromDeal(deal, opts) {
    const byId = deal.kinds ? new Map(Object.keys(deal.kinds).map((id) => [id, fromKind(id, deal.kinds[id])])) : new Map(buildCards().map((c) => [c.id, c]));
    const get = (id) => { const c = byId.get(id); if (!c) throw new Error('unknown card ' + id); return c; };
    const s = createGame(opts);
    s.seats.forEach((p, i) => { p.hand = deal.hands[i].map(get); });
    s.teams.forEach((t, i) => { t.deck = deal.decks[i].map(get); });
    s.stack = deal.stack.map(get); s.discard = deal.discard.map(get); s.turn = deal.turn;
    return s;
  }
  const cardNo = (c) => +String(c.id).slice(1);
  const cardById = (() => { let m = null; return (id) => { if (!m) m = new Map(buildCards().map((c) => [c.id, c])); return m.get(id); }; })();

  // a team's melded cards under card points (live during the game: the melds are on the table for all to see)
  const meldedValue = (t) => t.melds.reduce((a, m) => a + cardsValue(meldCards(m)), 0);
  function teamScore(t) {
    return t.melds.reduce((a, m) => a + (m.points || 0), 0) + t.bonus + t.penalties.reduce((a, p) => a + p.pts, 0) +
      (t.cardPts ? meldedValue(t) + (t.fromHands || 0) : 0);
  }

  function completedInfo(t) {
    let count = 0, pure = 0;
    for (const m of t.melds) {
      if (!isComplete(m)) continue;
      count++;
      if (countsPure(m)) pure++;
    }
    return { count, pure };
  }

  function canGoOut(state, team) {
    const t = state.teams[team], R = rulesOf(state);
    if (t.deckStatus !== 'claimed' || !t.deckUsed) return false;
    const ci = completedInfo(t);
    return ci.count >= R.outMelds && ci.pure >= R.outPure;
  }

  function goOutBlockers(state, team) {
    const t = state.teams[team]; const out = [];
    if (t.deckStatus === 'forfeited') return ['your extra deck was forfeited, so your team cannot go out'];
    if (t.deckStatus === 'unclaimed') out.push('claim your extra deck');
    else if (!t.deckUsed) out.push('meld at least one extra-deck card');
    const ci = completedInfo(t), R = rulesOf(state), np = R.outPure - ci.pure, nm = R.outMelds - ci.count;
    if (nm > 0) out.push('complete ' + nm + ' more meld' + (nm > 1 ? 's' : ''));
    if (np > 0) out.push(np === 1 && R.outPure === 1 ? 'complete a pure meld' : 'complete ' + np + ' more pure meld' + (np > 1 ? 's' : ''));
    return out;
  }

  function log(state, events, text, kind) {
    const e = { text, kind: kind || 'info', turnNo: state.turnNo };
    state.log = (state.log.length >= 60 ? state.log.slice(1) : state.log.slice()).concat([e]);   // replaced, never edited: copies share it
    events.push(e);
  }

  function startTurn(state, seat, events) {
    state.turn = seat; state.phase = 'draw'; state.turnNo++;
    state.mustUse = null; state.pileBackup = null; state.drewFrom = null; state.pileRefused = false;
    state.finalTurn = state.stack.length === 0;
    if (state.finalTurn) {
      log(state, events, 'The centre stack is empty. ' + state.seats[seat].name + ' takes the final turn.', 'warn');
      if (!state.discard.length) finish(state, events, 'stack');
    }
  }

  function scoreMelds(state, team, events) {
    const t = state.teams[team];
    for (const m of t.melds) {
      if (!isComplete(m)) continue;
      if (!m.scored) {
        if (isTimpa(m)) { m.scored = 'timpa'; m.points = CFG.pts.timpa; log(state, events, t.name + ' completed a TIMPA! +500', 'good'); }
        else if (meldPure(m)) { m.scored = 'pure'; m.points = CFG.pts.pure; log(state, events, t.name + ' completed a pure meld +200', 'good'); }
        else { m.scored = 'impure'; m.points = CFG.pts.impure; log(state, events, t.name + ' completed an impure meld +100', 'good'); }
      } else if (m.scored !== 'timpa' && isTimpa(m)) {
        const add = CFG.pts.timpa - m.points;
        m.points = CFG.pts.timpa; m.scored = 'timpa';
        log(state, events, t.name + ' upgraded a meld to a TIMPA! +' + add, 'good');
      } else if (m.scored === 'pure' && !meldPure(m)) {
        m.scored = 'impure'; m.points = CFG.pts.impure;
        log(state, events, t.name + "'s pure meld became impure: 200 → 100", 'bad');
      }
    }
  }

  function checkStackEmpty(state, events) {
    if (state.stack.length) return;
    const pending = [0, 1].filter((i) => state.teams[i].deckStatus === 'unclaimed');
    if (!pending.length) { log(state, events, 'The centre stack is empty and no extra decks remain.', 'warn'); return; }
    // house rule: unclaimed decks stay out of the centre (they still cost −100 at the end, as never claimed)
    if (!rulesOf(state).deckToCentre) { log(state, events, 'The centre stack is empty. Extra decks stay out this game.', 'warn'); return; }
    for (const i of pending) {
      const t = state.teams[i];
      t.penalties.push({ reason: 'Extra deck forfeited (centre ran out)', pts: CFG.pts.deckPenalty });
      t.deckStatus = 'forfeited';
      state.stack.push(...t.deck); t.deck = [];
      log(state, events, t.name + "'s unclaimed extra deck moved to the centre. −100", 'bad');
    }
    shuffle(state.stack);
  }

  function claimDeck(state, seat, events, sameTurn) {
    const team = teamOf(seat); const t = state.teams[team];
    const cards = t.deck.map((c) => Object.assign({}, c, { x: team }));
    state.seats[seat].hand.push(...cards);
    t.deck = []; t.deckStatus = 'claimed';
    log(state, events, state.seats[seat].name + ' claimed ' + t.name + "'s extra deck" +
      (sameTurn ? ' and keeps playing.' : ' (playable next turn).'), 'good');
  }

  function finish(state, events, reason, outSeat) {
    for (const t of state.teams) {
      if (t.deckStatus === 'unclaimed') { t.penalties.push({ reason: 'Extra deck never claimed', pts: CFG.pts.deckPenalty }); t.deckStatus = 'forfeited'; }
      else if (t.deckStatus === 'claimed' && !t.deckUsed) t.penalties.push({ reason: 'No extra-deck card melded', pts: CFG.pts.deckPenalty });
    }
    if (reason === 'out') {
      const t = state.teams[teamOf(outSeat)];
      t.bonus += CFG.pts.goOut;
      log(state, events, state.seats[outSeat].name + ' went out! ' + t.name + ' +100', 'good');
    } else {
      log(state, events, 'Game over: the centre stack ran out.', 'warn');
    }
    if (rulesOf(state).cardPoints) state.teams.forEach((t, i) => {   // cards still in a hand count for the other team
      t.fromHands = state.seats.reduce((a, p) => a + (p.team !== i ? cardsValue(p.hand) : 0), 0);
      if (t.fromHands) log(state, events, t.name + ' +' + t.fromHands + ' from the cards left in the other team\'s hands', 'info');
    });
    state.phase = 'over';
    const scores = state.teams.map(teamScore);
    state.result = {
      reason, outSeat: outSeat === undefined ? null : outSeat, scores,
      winner: scores[0] === scores[1] ? null : (scores[0] > scores[1] ? 0 : 1),
      breakdown: state.teams.map((t) => ({
        name: t.name,
        completed: t.melds.filter((m) => m.scored).length,
        pure: t.melds.filter((m) => m.scored === 'pure').length,
        impure: t.melds.filter((m) => m.scored === 'impure').length,
        timpas: t.melds.filter((m) => m.scored === 'timpa').length,
        meldPoints: t.melds.reduce((a, m) => a + (m.points || 0), 0),
        bonus: t.bonus, penalties: t.penalties.slice(), total: teamScore(t),
        ...(t.cardPts ? { cardsMelded: meldedValue(t), fromHands: t.fromHands || 0 } : {}),
      })),
    };
  }

  function endTurn(state, events) {
    scoreMelds(state, teamOf(state.turn), events);
    if (state.phase === 'over') return;
    if (state.finalTurn) { finish(state, events, 'stack'); return; }
    startTurn(state, (state.turn + 1) % nSeats(state), events);
  }

  function takeFromHand(hand, ids) {
    if (new Set(ids).size !== ids.length) return null;
    const out = [];
    for (const id of ids) {
      const c = hand.find((x) => x.id === id);
      if (!c) return null;
      out.push(c);
    }
    return out;
  }

  // mustName: set when this move used a picked-up top card, so the advice can't say "discard" (not allowed yet)
  function afterMeld(state, seat, events, mustName) {
    const team = teamOf(seat); const t = state.teams[team];
    const n = state.seats[seat].hand.length;
    const why = () => goOutBlockers(state, team).join(', ');
    const pileTip = () => ' Keep at least 2 cards: add the ' + mustName + ' to one of your melds, or tap Return.';
    if (n === 0) {
      if (t.deckStatus === 'unclaimed') { claimDeck(state, seat, events, true); return { ok: true }; }
      if (canGoOut(state, team)) { scoreMelds(state, team, events); finish(state, events, 'out', seat); return { ok: true }; }
      return { ok: false, error: "You can't empty your hand yet (" + why() + ').' + (mustName ? pileTip() : ' Keep a card and discard instead.') };
    }
    if (n === 1 && t.deckStatus !== 'unclaimed' && !canGoOut(state, team) && !state.finalTurn) {
      return { ok: false, error: (mustName ? "Your team can't go out yet (" + why() + ').' + pileTip()
        : 'That would leave one card and then an empty hand, but your team cannot go out yet (' + why() + '). Discard instead.') };
    }
    return { ok: true };
  }

  function markDeckUse(state, seat, cards) {
    const team = teamOf(seat);
    if (cards.some((c) => c.x === team)) state.teams[team].deckUsed = true;
  }

  /* ---------------- Memories ----------------
     Every player has their own memory (state.minds[seat]) of what they saw happen at the table. A computer player reads
     only its own. Everyone sees the same table, so what they note down is the same public play:
     known    - for each player, cards seen going into their hand with the face-up pile (dropped when melded or thrown)
     passed   - top cards each player chose not to take (drew from the centre instead, or returned the pile)
     threw    - cards each player threw
     took     - how many times each player took the pile
     lastMeld - the turn each player last put cards on the table (a long gap with a big hand: sitting on something)
     lastPlay - the turn of each player's latest meld/throw step (to read "they would have added that by now")
     Memories are copy-on-write: an update replaces the lists it changes, so copies of a game can share them. */
  const ctype = (c) => (c.s === 'J' ? 'J' : c.s + c.r);
  const newMind = (n) => { const a = (v) => Array.from({ length: n }, () => (Array.isArray(v) ? [] : v));
    return { known: a([]), passed: a([]), threw: a([]), took: a(0), lastPlay: a(-1), lastMeld: a(-1) }; };
  function mindsOf(state) { if (!state.minds) state.minds = state.seats.map(() => newMind(state.seats.length)); return state.minds; }
  const mindOf = (state, seat) => mindsOf(state)[seat];
  // Everyone at the table watches player p do something; each writes it into their own memory.
  function witness(state, p, changes) {
    state.minds = mindsOf(state).map((m) => {
      if (!m) return m;                               // a phone in an online game only holds its own player's memory
      const n = Object.assign({}, m);
      for (const f in changes) n[f] = (m[f] || state.seats.map(() => -1)).map((x, i) => (i === p ? changes[f](x) : x));   // (a game saved before a field existed)
      return n;
    });
  }
  const noted = (c, t, max) => (list) => list.concat([{ k: ctype(c), s: c.s, r: c.r, t }]).slice(-max);
  const dropIds = (ids) => (list) => list.filter((x) => !ids.includes(x.id));

  /* ---------------- apply() ---------------- */
  function apply(state, seat, action) {
    const events = [];
    if (!action || !action.type) return { ok: false, error: 'Unknown action.', events };
    if (state.phase === 'over') return { ok: false, error: 'The game is over.', events };
    if (seat !== state.turn) return { ok: false, error: "It isn't your turn.", events };
    let snap = null;                                  // taken just before a change that may still be refused
    const save = () => { snap = clone(state); };
    const fail = (error, code) => {
      if (snap) { Object.keys(state).forEach((k) => delete state[k]); Object.assign(state, snap); }
      return { ok: false, error, code, events: [] };
    };
    const me = state.seats[seat]; const team = teamOf(seat); const T = state.teams[team];

    switch (action.type) {
      case 'draw': {
        if (state.phase !== 'draw') return fail('You have already drawn this turn.');
        if (!state.stack.length) return fail('The centre stack is empty. Pick up the discard pile or end the game.');
        const t0 = state.turnNo;
        witness(state, seat, Object.assign({ lastPlay: () => t0 },
          state.discard.length && !state.pileRefused ? { passed: noted(state.discard[state.discard.length - 1], t0, 10) } : {}));
        const c = state.stack.pop(); me.hand.push(c);
        state.phase = 'play'; state.drewFrom = 'stack'; state.lastDrawn = c.id;
        log(state, events, me.name + ' drew from the centre.');
        checkStackEmpty(state, events);
        return { ok: true, events, drawn: c.id };
      }
      case 'pickup': {
        if (state.phase !== 'draw') return fail('You have already drawn this turn.');
        if (!state.discard.length) return fail('The discard pile is empty.');
        if (state.pileRefused) return fail('You already returned the pile this turn. Draw from the centre.');
        const top = state.discard[state.discard.length - 1];
        state.pileBackup = state.discard.map((c) => c.id);
        const seenPile = state.discard.map((c) => ({ id: c.id, k: ctype(c) })), t0 = state.turnNo;
        witness(state, seat, { known: (l) => l.concat(seenPile), took: (n) => n + 1, lastPlay: () => t0 });
        me.hand.push(...state.discard); state.discard = [];
        state.mustUse = top.id; state.phase = 'play'; state.drewFrom = 'pile';
        log(state, events, me.name + ' picked up the discard pile (' + state.pileBackup.length + ' cards).');
        return { ok: true, events };
      }
      case 'returnPile': {
        if (state.drewFrom !== 'pile' || !state.mustUse) return fail('Nothing to return.');
        const back = state.pileBackup.map((id) => me.hand.find((c) => c.id === id));
        me.hand = me.hand.filter((c) => !state.pileBackup.includes(c.id));
        witness(state, seat, { known: dropIds(state.pileBackup), took: (n) => n - 1, passed: noted(back[back.length - 1], state.turnNo, 10) });   // looked, and could not use it
        state.discard = back; state.mustUse = null; state.pileBackup = null;
        state.drewFrom = null; state.phase = 'draw'; state.pileRefused = true;
        log(state, events, me.name + " couldn't use the top card and returned the pile.", 'warn');
        if (state.finalTurn) finish(state, events, 'stack');
        return { ok: true, events };
      }
      case 'newMeld': {
        if (state.phase !== 'play') return fail('Draw or pick up first.');
        const ids = action.cardIds || [];
        const cards = takeFromHand(me.hand, ids);
        if (!cards) return fail('Those cards are not in your hand.');
        if (state.mustUse && !ids.includes(state.mustUse)) return fail('First use the top card from the discard pile.');
        const sets = T.melds.filter((m) => m.type === 'set').length;
        const v = checkNewMeld(cards, sets, action.choice);
        if (!v.ok) return fail(v.error);
        save();
        const vm = v.meld;                              // one fixed shape for every meld (a deleted key makes copies slow)
        const m = { id: 'm' + state.nextMeldId++, team, scored: null, points: 0, lt: state.turnNo, type: vm.type,
          suit: vm.suit, rank: vm.rank, slots: vm.slots, cards: vm.cards, need: needOf(state) };
        T.melds.push(m);
        const mustName = state.mustUse ? cardName(cards.find((c) => c.id === state.mustUse)) : null;
        me.hand = me.hand.filter((c) => !ids.includes(c.id));
        witness(state, seat, { known: dropIds(ids), lastMeld: () => state.turnNo });
        markDeckUse(state, seat, cards);
        state.mustUse = null;
        const r = afterMeld(state, seat, events, mustName);
        if (!r.ok) return fail(r.error);
        log(state, events, me.name + ' started a new ' + (m.type === 'seq' ? SUIT_SYM[m.suit] + ' sequence' : 'set of ' + rankPlural(m.rank)) + '.');
        return { ok: true, events, meldId: m.id };
      }
      case 'addToMeld': {
        if (state.phase !== 'play') return fail('Draw or pick up first.');
        const m = T.melds.find((x) => x.id === action.meldId);
        if (!m) return fail("You can only add to your own team's melds.");
        const ids = action.cardIds || [];
        const cards = takeFromHand(me.hand, ids);
        if (!cards) return fail('Those cards are not in your hand.');
        if (state.mustUse && !ids.includes(state.mustUse)) return fail('First use the top card from the discard pile.');
        const v = checkAdd(m, cards, action.wildPos);
        if (!v.ok) return fail(v.error);
        if (breaksPure(m, v) && !action.confirmImpure)
          return fail('This wildcard will make your pure meld impure (200 → 100 at the end of your turn).', 'confirmImpure');
        save();                                       // the snapshot holds its own copy of every meld
        if (m.type === 'seq') m.slots = v.slots; else m.cards = v.cards;
        m.lt = state.turnNo; witness(state, seat, { known: dropIds(ids), lastMeld: () => state.turnNo });
        const mustName = state.mustUse ? cardName(cards.find((c) => c.id === state.mustUse)) : null;
        me.hand = me.hand.filter((c) => !ids.includes(c.id));
        markDeckUse(state, seat, cards);
        state.mustUse = null;
        const r = afterMeld(state, seat, events, mustName);
        if (!r.ok) return fail(r.error);
        log(state, events, me.name + ' added ' + cards.map(cardName).join(' ') + ' to a meld.');
        if (isTimpa(m)) log(state, events, 'TIMPA! The ' + SUIT_SYM[m.suit] + ' sequence is complete and locked.', 'good');
        return { ok: true, events };
      }
      case 'moveWild':
        return fail('Wildcards only move when a natural card takes their spot.');
      case 'discard': {
        if (state.phase !== 'play') return fail('Draw or pick up first.');
        if (state.mustUse) return fail('First use the top card from the discard pile (or return the pile).');
        const i = me.hand.findIndex((c) => c.id === action.cardId);
        if (i < 0) return fail('That card is not in your hand.');
        if (me.hand.length === 1 && !state.finalTurn && T.deckStatus !== 'unclaimed' && !canGoOut(state, team))
          return fail("You can't empty your hand yet (" + goOutBlockers(state, team).join(', ') + ').');
        const c = me.hand.splice(i, 1)[0];
        state.discard.push(c);
        witness(state, seat, { known: dropIds([c.id]), threw: noted(c, state.turnNo, 14) });
        log(state, events, me.name + ' discarded ' + cardName(c) + '.');
        if (state.finalTurn) { scoreMelds(state, team, events); finish(state, events, 'stack'); return { ok: true, events }; }
        if (me.hand.length === 0) {
          if (T.deckStatus === 'unclaimed') claimDeck(state, seat, events, false);
          else if (canGoOut(state, team)) { scoreMelds(state, team, events); finish(state, events, 'out', seat); return { ok: true, events }; }
          else return fail("You can't empty your hand yet (" + goOutBlockers(state, team).join(', ') + ').');
        }
        endTurn(state, events);
        return { ok: true, events };
      }
      case 'endGame': {
        if (!state.finalTurn) return fail('You can only end the game on the final turn.');
        if (state.mustUse) return fail('First use the top card (or return the pile).');
        scoreMelds(state, team, events);
        finish(state, events, 'stack');
        return { ok: true, events };
      }
      case 'timeout': {
        if (state.phase !== 'draw') return fail('Timer only applies to the draw step.');
        log(state, events, me.name + ' ran out of time: a card was drawn and thrown for them.', 'warn');
        if (state.finalTurn || !state.stack.length) { finish(state, events, 'stack'); return { ok: true, events }; }
        const c = state.stack.pop(); me.hand.push(c); state.phase = 'play'; state.drewFrom = 'stack';
        checkStackEmpty(state, events);
        me.hand = me.hand.filter((x) => x.id !== c.id); state.discard.push(c);
        witness(state, seat, { threw: noted(c, state.turnNo, 14) });
        endTurn(state, events);
        return { ok: true, events };
      }
      default: return fail('Unknown action.');
    }
  }

  /* ---------------- Utilities ---------------- */
  function redact(state, seat) {
    const s = clone(state);
    s.seats.forEach((p, i) => { if (i !== seat) { p.handCount = p.hand.length; p.hand = []; } });
    s.stackCount = s.stack.length; s.stack = [];
    s.teams.forEach((t) => { t.deckCount = t.deck.length; t.deck = []; });
    delete s.finishPlan;                                  // a computer player's private plan (card ids of its hand)
    if (s.minds) s.minds = s.minds.map((m, i) => (i === seat ? m : null));   // each phone gets only its own player's memory
    // only the phone holding the card learns which one it drew: lastDrawn stays set after the turn passes, so the next
    // player's phone was told the previous player's draw (found by test/redact.js, 14 Dec 2026)
    if (!state.seats[seat] || !state.seats[seat].hand.some((c) => c.id === s.lastDrawn)) delete s.lastDrawn;
    return s;
  }

  function countCards(state) {
    let n = state.stack.length + state.discard.length;
    state.seats.forEach((p) => { n += p.hand.length; });
    state.teams.forEach((t) => { n += t.deck.length; t.melds.forEach((m) => { n += meldCards(m).length; }); });
    return n;
  }

  /* ---------------- Basic computer player ---------------- */
  const goodSetRank = (r) => CFG.botSetRanks.includes(r);
  function tryOn(state, seat, act) { return apply(clone(state), seat, act).ok; }

  function combos(arr, k, cap) {
    const out = [];
    (function rec(start, cur) {
      if (out.length >= cap) return;
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let i = start; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); }
    })(0, []);
    return out;
  }

  const TIER = { addPureSeq: 0, newPureSeq: 1, addPureSet: 2, newPureSet: 3, addImpureSeq: 4, newImpureSeq: 5, impureEdgeSet: 6, middleSet: 7, breakPure: 8 };

  function rankAdd(m, v) {
    if (breaksPure(m, v) || (countsPure(m) && !v.pure)) return TIER.breakPure;
    if (m.type === 'set') {
      if (!goodSetRank(m.rank)) return TIER.middleSet;
      return v.pure ? TIER.addPureSet : TIER.impureEdgeSet;
    }
    return v.pure ? TIER.addPureSeq : TIER.addImpureSeq;
  }
  function rankNew(meld) {
    if (meld.type === 'set') {
      if (!goodSetRank(meld.rank)) return TIER.middleSet;
      return meld.pure ? TIER.newPureSet : TIER.impureEdgeSet;
    }
    return meld.pure ? TIER.newPureSeq : TIER.newImpureSeq;
  }

  function findUseFor(state, seat, cardId, maxTier) {
    const limit = maxTier === undefined ? TIER.breakPure : maxTier;
    const me = state.seats[seat]; const T = state.teams[teamOf(seat)];
    const card = me.hand.find((c) => c.id === cardId);
    const cands = [];
    for (const m of T.melds) {
      const v = addOne(m, card);
      if (!v.ok) continue;
      const act = { type: 'addToMeld', meldId: m.id, cardIds: [cardId] };
      const tier = rankAdd(m, v), PG = state.seats[seat] ? smartParams(state, seat) : CFG.smart;
      if (PG.twoGuard && onTwoWild(m, v, card)) continue;
      if (PG.pureGuard && meldPure(m) && !v.pure) continue;              // the pile's card spoiling a pure meld: hand the pile back instead
      if (tier === TIER.breakPure) act.confirmImpure = true;
      const two = isWildType(card) && meldCards(m).some((x) => x.r === 2) && PG.wild2;
      cands.push({ tier: two ? Math.min(TIER.breakPure, tier + 3) : tier, act });
    }
    const others = me.hand.filter((c) => c.id !== cardId), P0 = state.seats[seat] ? smartParams(state, seat) : CFG.smart;
    // the top card together with cards from the hand, onto a run already down: with 7-6-5-4 of spades on the table and the
    // 3 and 2 of spades in hand, the ace from the pile goes on as 3-2-A (a 7-card pure run) instead of opening a separate
    // 3-2-A run beside it (Raghav's screenshot, 15 Dec 2026). The fewest cards that do it; the rest follow in the turn.
    for (const m of T.melds) {
      if (!P0.pileJoin || m.type !== 'seq' || isClosed(m) || card.s !== m.suit) continue;
      const one = addOne(m, card), best = one.ok ? rankAdd(m, one) : Infinity;
      const mine = me.hand.filter((c) => c.id !== cardId && c.s === m.suit);
      let found = null;
      for (let k = 1; k <= 3 && !found && best > TIER.addPureSeq; k++) {
        for (const extra of combos(mine, k, 200)) {
          const v = checkAdd(m, [card].concat(extra));
          if (!v.ok) continue;
          const tier = rankAdd(m, v);
          if (tier < best && tier < TIER.breakPure && (!found || tier < found.tier)) found = { tier, act: { type: 'addToMeld', meldId: m.id, cardIds: [cardId].concat(extra.map((c) => c.id)) } };
        }
      }
      if (found) cands.push(found);
    }
    // cards that can make a meld with it: for a natural card, wildcards and close cards; for a wildcard (a Joker or 2 taken
    // from the pile), any two natural cards it can join (before, a wildcard was only paired with other wildcards, so the
    // computers almost never took a Joker from the pile)
    const near = isWildType(card) ? (P0.wildPick ? others.filter((c) => !isWildType(c)) : others.filter(isWildType))
      : others.filter((c) => isWildType(c) || c.r === card.r || (c.s === card.s && Math.abs(c.r - card.r) <= 2));
    const sets = T.melds.filter((m) => m.type === 'set').length;
    const P = P0, open = T.melds.filter((m) => m.type === 'seq' && !isComplete(m));
    for (const pair of combos(near, 2, 400)) {
      const cards = [card].concat(pair);
      const v = checkNewMeld(cards, sets);
      if (!v.ok) continue;
      let tier = rankNew(v.meld);
      if (P.earlyImpure && !v.meld.pure && completedInfo(T).pure === 0 && T.melds.every((m) => !meldPure(m))) tier += P.earlyImpure;   // no pure meld building yet: don't open an impure one with the top card
      // a new run whose natural cards could extend a run of the same suit already on the table splits one long run into
      // two short ones (Raghav's friend, 29 Nov 2026: "10-9-8 was down, Munnu opened 7-6-5"): try other uses first
      if (P.splitPen && v.meld.type === 'seq' && cards.some((c) => !isWildType(c) && open.some((m) => m.suit === v.meld.suit && addOne(m, c).ok))) tier += P.splitPen;
      cands.push({ tier, act: { type: 'newMeld', cardIds: cards.map((c) => c.id) } });
    }
    cands.sort((a, b) => a.tier - b.tier);
    for (const c of cands) if (c.tier <= limit && tryOn(state, seat, c.act)) return c.act;
    return null;
  }

  // Low-value use of the picked-up top card: adding it to a completed (7+) impure meld (scores
  // nothing more), or starting a new impure meld that spends a wildcard from the hand.
  function isLowValueUse(state, seat, act) {
    const T = state.teams[teamOf(seat)];
    if (act.type === 'addToMeld') {
      const m = T.melds.find((x) => x.id === act.meldId);
      return !!m && isComplete(m) && !countsPure(m);
    }
    if (act.type === 'newMeld') {
      const hand = state.seats[seat].hand;
      const cards = act.cardIds.map((id) => hand.find((c) => c.id === id));
      const v = checkNewMeld(cards, T.melds.filter((m) => m.type === 'set').length);
      if (!v.ok || v.meld.pure) return false;
      return cards.some((c) => c.id !== state.mustUse && isWildType(c));
    }
    return false;
  }

  // Plays out the rest of this turn on a copy after picking up the pile and reports
  // whether the low-value use pays off: another pile card gets melded, or the player goes out.
  function pilePaysOff(state, seat) {
    const s = clone(state);
    if (!apply(s, seat, { type: 'pickup' }).ok) return { ok: false };
    const pileIds = s.pileBackup.slice();
    const topId = s.mustUse;
    const first = findUseFor(s, seat, topId, TIER.impureEdgeSet);
    if (!first) return { ok: false };
    if (!isLowValueUse(s, seat, first)) return { ok: true, reason: 'good use' };
    if (!apply(s, seat, first).ok) return { ok: false };
    const turnNo = s.turnNo;
    for (let i = 0; i < 40 && s.phase === 'play' && s.turn === seat && s.turnNo === turnNo; i++) {
      const a = botNextAction(s, seat, true);
      if (!a || a.type === 'discard' || a.type === 'endGame') {
        if (a) apply(s, seat, a);
        break;
      }
      if (!apply(s, seat, a).ok) break;
    }
    if (s.phase === 'over' && s.result && s.result.reason === 'out' && s.result.outSeat === seat) return { ok: true, reason: 'goes out' };
    const melded = new Set();
    s.teams[teamOf(seat)].melds.forEach((m) => meldCards(m).forEach((c) => melded.add(c.id)));
    const others = pileIds.filter((id) => id !== topId && melded.has(id));
    return others.length ? { ok: true, reason: 'other pile cards melded' } : { ok: false };
  }

  function findNewMelds(hand, setsOnTable) {
    const seqs = [], sets = [];
    const nat = hand.filter((c) => !isWildType(c));
    for (const s of SUITS) {
      const byRank = {};
      nat.filter((c) => c.s === s).forEach((c) => { byRank[c.r] = byRank[c.r] || c; if (c.r === 1) byRank[14] = byRank[14] || c; });
      let run = [];
      for (let r = 14; r >= 0; r--) {
        if (byRank[r] && !run.some((c) => c.id === byRank[r].id)) run.push(byRank[r]);
        else { if (run.length >= 3) seqs.push(run.slice()); run = byRank[r] ? [byRank[r]] : []; }
      }
    }
    if (setsOnTable < CFG.maxSets) {
      const byR = {};
      nat.forEach((c) => { (byR[c.r] = byR[c.r] || []).push(c); });
      Object.keys(byR).forEach((r) => { if (byR[r].length >= 3 && goodSetRank(+r)) sets.push(byR[r]); });
    }
    seqs.sort((a, b) => b.length - a.length);
    sets.sort((a, b) => b.length - a.length);
    return seqs.concat(sets);
  }

  function hasSeqNeighbour(hand, c) {
    return hand.some((o) => o.id !== c.id && !isWildType(o) && o.s === c.s && Math.abs(o.r - c.r) <= 2);
  }

  function discardChoice(state, seat) {
    const me = state.seats[seat]; const T = state.teams[teamOf(seat)];
    let best = null;
    for (const c of me.hand) {
      let score = 0;
      if (isWildType(c)) score += 100;
      for (const o of me.hand) {
        if (o.id === c.id) continue;
        if (o.r === c.r && c.s !== 'J') score += goodSetRank(c.r) ? 2 : 1;
        if (o.s === c.s && c.s !== 'J' && Math.abs(o.r - c.r) <= 2) score += 3;
      }
      if (T.melds.some((m) => addOne(m, c).ok)) score += 40;
      if (c.x !== undefined) score += 5;
      if (!best || score < best.score) best = { score, id: c.id };
    }
    return best && best.id;
  }

  // 'easy' level: the original prototype computer player, unchanged.
  function botEasy(state, seat, simulating) {
    if (state.phase === 'over' || state.turn !== seat) return null;
    const me = state.seats[seat]; const T = state.teams[teamOf(seat)];
    if (state.phase === 'draw') {
      if (state.discard.length && !state.pileRefused) {
        const test = clone(state);
        if (apply(test, seat, { type: 'pickup' }).ok && findUseFor(test, seat, test.mustUse, TIER.impureEdgeSet)) {
          if (!CFG.botPilePayoff || simulating || pilePaysOff(state, seat).ok) return { type: 'pickup' };
        }
      }
      if (!state.stack.length) return { type: 'endGame' };
      return { type: 'draw' };
    }
    if (state.mustUse) return findUseFor(state, seat, state.mustUse) || { type: 'returnPile' };
    const melds = T.melds.filter((m) => m.type === 'seq').concat(T.melds.filter((m) => m.type === 'set'));
    for (const m of melds) {
      const len = meldCards(m).length;
      for (const c of me.hand) {
        if (isWildType(c) && (len < 5 || countsPure(m) || (CFG.smart.twoGuard && meldCards(m).some((x) => x.r === 2)))) continue;
        if (m.type === 'set' && !goodSetRank(m.rank) && hasSeqNeighbour(me.hand, c)) continue;
        const v = addOne(m, c);
        if (!v.ok || breaksPure(m, v) || (countsPure(m) && !v.pure)) continue;
        const act = { type: 'addToMeld', meldId: m.id, cardIds: [c.id] };
        if (tryOn(state, seat, act)) return act;
      }
    }
    const sets = T.melds.filter((m) => m.type === 'set').length;
    for (const g of findNewMelds(me.hand, sets)) {
      const act = { type: 'newMeld', cardIds: g.map((c) => c.id) };
      if (checkNewMeld(g, sets).ok && tryOn(state, seat, act)) return act;
    }
    // The extra deck (Open Items 3): on about half its turns Easy looks for melds that empty its hand and claim it,
    // as Smart and Expert do on every turn. Which turns depends only on the turn number, so a plan isn't dropped midway.
    // Measured (15 Dec 2026): decks never claimed 47 -> 24 per 100 team-games; new Easy beats old Easy 60.9% of decisive
    // games (2400), and Smart's lead over Easy is unchanged (75.5% vs 75.9% before, 800 games), so Easy stays the easy one.
    if (T.deckStatus === 'unclaimed' && !simulating && (state.turnNo + seat) % 2 === 0 && (me.params || NOPARAMS).claim !== 0) {
      const steps = findGoOut(state, seat, CFG.smart, 'claim');
      if (steps && steps.length && tryOn(state, seat, steps[0])) return steps[0];
    }
    if (state.finalTurn) return { type: 'endGame' };
    const ordered = [discardChoice(state, seat)].concat(me.hand.map((c) => c.id));
    for (const id of ordered) {
      const act = { type: 'discard', cardId: id };
      if (tryOn(state, seat, act)) return act;
    }
    return { type: 'discard', cardId: me.hand[0].id };
  }

  /* ---------------- Smart computer player ----------------
     Same rules as everyone else; it just plays better. It uses wildcards instead of hoarding them,
     starts melds from any rank (and from two cards plus a wildcard), dumps junk it can no longer use,
     avoids throwing cards the opponents can build on, and won't go out if that would lose the game. */
  // Tunable weights (found by self-play in test/bot-tune.js). A seat can override any of them with seat.params.
  CFG.smart = {
    allSets: 0, wildNew: 1, wildAdd: 1, danger: 1, spendWild: 1, goOutCheck: 1,
    wildNewHand: 8, wildNewU: .3, wildAddLen: 4, wildAddU: .35, wildAddAny: .7,
    dangerW: 30, wildKeep: 70, wildBase: 15, sameRankW: 12, adjW: 26, gapW: 15, fitW: 60,
    addBase: 50, addLenW: 6, newBase: 60, newLenW: 12, wildNewBase: 28, completeW: 90, pureW: 80, pickTier: 6, pilePayoff: 1, wildStrict: 1, joinFirst: 1, joinWild: 1, doneLast: 1, wildOwn: 1, splitPen: 4, outOrder: 1, wildPick: 1, pileJoin: 1, claimPureU: .75, wild2: 1, wild2U: .85, wild2Pen: 40, jokerFirst: 0, followMul: 1, pileWild: 0, dangerShort: 0, bigPile: 0, earlyImpure: 0, raceHand: 0, raceU: .9, wildDead: .35, wildLateU: .88, wildSlim: 0, wildSlimU: .6,
    // pure melds and the partner (Raghav, 29 Dec 2026): see "guarding pure melds" below
    pureGuard: 1, twoGuard: 1, mateRead: 1, mateShort: 4, mateHoldF: .7, guardLateU: .95,
    // a pile whose top card finishes one of our melds is always taken (Raghav, 29 Dec 2026): see finishesOurs
    finishTake: 1,
    // expert play: sets only from edge ranks (A K Q J 3 4) until the game is nearly over, card counting for outs,
    // and keeping a wildcard back while the natural card that would finish a pure meld is still likely to come
    pureFirst: 1, pureU: .95, pureNewU: .6, pureLive: 1, finish: 1, outMaxHand: 9, outBudget: 400, outBranch: 7, outDepth: 5, team: 0, claim: 0, rollMarginW: .0004, dangerUse: 90, dangerPile: .4, dangerDone: 30, infMeld: .15, infPass: .75, infThrow: .55, infAge: 16, infHold: 1, infSit: 1, infSitHand: 9, infSitTurns: 12, rollouts: 0, rollMs: 0, rollCands: 4, expertMs: 300, plan: 0, planDrawMs: 0, planThrows: 4, planThrowsAlt: 2, planNoWild: 1, planLoose: 0, planStep: 4, planMinDeals: 2, planMaxDeals: 400, stopZ: 0, stopMin: 12, setMode: 1, midSetU: .85, midSetHand: 3, setKeepRuns: 1, outsW: 9, setOutsW: 4, dangerGapW: 10, waitLive: 2, waitU: .55,
  };
  // Settings for one seat. Asked for many times a move, so kept per seat settings, level and think time (never edited by callers).
  const PCACHE = new WeakMap(), NOPARAMS = {};
  const smartParams = (state, seat) => {
    const st = state.seats[seat], own = st.params || NOPARAMS, key = st.level + '|' + CFG.smart.expertMs;
    let byKey = PCACHE.get(own); if (!byKey) PCACHE.set(own, byKey = {});
    return byKey[key] || (byKey[key] = makeParams(state, seat));
  };
  const makeParams = (state, seat) => {
    const P = Object.assign({}, CFG.smart, state.seats[seat].params || null);
    if (state.seats[seat].level === 'expert') {                     // the Expert level adds lookahead, reads the table and plays for the team
      if (!P.rollouts && !P.rollMs) P.rollMs = P.expertMs;
      const own = state.seats[seat].params || {};
      if (own.team === undefined) P.team = 1;
      if (own.claim === undefined) P.claim = 1;
      if (own.plan === undefined) P.plan = 1;
      if (own.planDrawMs === undefined) P.planDrawMs = Math.round(P.rollMs * .6);   // take the pile or draw: searched too
    } else if (state.seats[seat].level === 'smart' && (state.seats[seat].params || {}).claim === undefined) P.claim = 1;   // goes for the extra deck too (Open Items 3): 54.8% of decisive games vs without (1600), decks never claimed 31 -> 17 per 100
    return P;
  };
  const urgency = (state) => Math.max(0, Math.min(1, 1 - state.stack.length / stackStart(rulesOf(state))));   // 0 at the start, 1 when the centre is empty

  // Card counting: two decks, so each suited card exists twice. What the player can see: its own hand, the
  // discard pile and every meld. The rest is unseen (in the stack, the extra decks or other players' hands).
  function seenCounts(state, seat) {
    const m = new Int8Array(53); m.decks = rulesOf(state).decks; const add = (c) => { m[c.s === 'J' ? 0 : SUIT_IX[c.s] * 13 + c.r]++; };   // typed array: much faster than string keys
    state.seats[seat].hand.forEach(add); state.discard.forEach(add);
    state.teams.forEach((t) => t.melds.forEach((mm) => meldCards(mm).forEach(add)));
    return m;
  }
  const unseen = (seen, s, r) => Math.max(0, (seen.decks || 2) - seen[SUIT_IX[s] * 13 + r]);   // each suited card exists once per deck
  const nbrs = (r) => r === 1 ? [[2, 1], [3, 2], [13, 1], [12, 2]] : r === 2 ? [[1, 1], [3, 1], [4, 2]] : r === 13 ? [[12, 1], [1, 1], [11, 2]] : r === 12 ? [[11, 1], [13, 1], [10, 2], [1, 2]]
    : [[r - 1, 1], [r + 1, 1], [r - 2, 2], [r + 2, 2]].filter((x) => x[0] >= 1 && x[0] <= 13);
  const edgeRank = (r) => goodSetRank(r) || r === 2;

  /* Reading the other hands. For every other player: the cards everyone saw them pick up (certain), and for each card
     nobody has seen, how likely it is to sit in their hand rather than in the centre stack, an extra deck or another hand.
     Each player's share starts equal per hidden card and is lowered for cards their own play argues against:
       - they would have added it: a natural card that extends one of their team's melds, after they have had a turn since
       - they passed on a top card: cards that would have let them use it
       - they threw a card: its close neighbours (players keep connected cards) */
  const TYPES = (() => { const t = ['J']; for (const su of SUITS) for (let r = 1; r <= 13; r++) t.push(su + r); return t; })();
  function beliefs(state, seat, P) {
    P = P || CFG.smart;
    const D = rulesOf(state).decks, typeTotal = (k) => (k === 'J' ? 2 * D : D), N = nSeats(state);
    const mem = mindOf(state, seat), turn = state.turnNo;          // this player's own memory, nobody else's
    const seen = {}; const see = (k) => { seen[k] = (seen[k] || 0) + 1; };
    state.seats[seat].hand.forEach((c) => see(ctype(c)));
    state.discard.forEach((c) => see(ctype(c)));
    state.teams.forEach((t) => t.melds.forEach((m) => meldCards(m).forEach((c) => see(ctype(c)))));
    const seats = state.seats.map((_, p) => {
      if (p === seat) return null;
      const known = {}; mem.known[p].forEach((x) => { known[x.k] = (known[x.k] || 0) + 1; see(x.k); });
      const n = state.seats[p].hand.length;
      return { n, known, unk: Math.max(0, n - mem.known[p].length), w: {} };
    });
    const mul = (b, k, f) => { b.w[k] = (b.w[k] === undefined ? 1 : b.w[k]) * f; };
    for (let p = 0; p < N; p++) {
      const b = seats[p]; if (!b || !b.unk) continue;
      // their team's melds: anything natural they held that fits would normally have been added already
      // (not of a human, who holds cards on purpose, nor of a big hand being kept back: Raghav, 29 Dec 2026)
      if (b.n > 2 && !(P.mateRead && (!state.seats[p].bot || b.n >= holdN(state, P)))) for (const m of state.teams[teamOf(p)].melds) {
        if ((m.lt || 0) >= mem.lastPlay[p] || isClosed(m)) continue;
        const suits = m.type === 'seq' ? [m.suit] : SUITS;
        for (const su of suits) for (let r = 1; r <= 13; r++) {
          if (r === 2 || (m.type === 'set' && r !== m.rank)) continue;
          if (addOne(m, { id: '?', s: su, r }).ok) mul(b, su + r, P.infMeld);
        }
      }
      // hoarding: cards they took from the pile and still hold are being kept for something, so the cards that would
      // go with them (same suit next door, same rank) are more likely in that hand too
      if (P.infHold !== 1) for (const x of mem.known[p]) {
        const c = fromKind(x.id, x.k); if (isWildType(c)) continue;   // the type it was seen as: ids are a game's own
        for (const [r2, d] of nbrs(c.r)) if (r2 !== 2) mul(b, c.s + r2, d === 1 ? P.infHold : (1 + P.infHold) / 2);
        for (const su of SUITS) if (su !== c.s) mul(b, su + c.r, (1 + P.infHold) / 2);
      }
      // a long hold: a big hand and no meld step for many turns suggests waiting on wildcards and near-finished melds
      if (P.infSit !== 1 && b.n >= P.infSitHand && turn - Math.max(0, (mem.lastMeld || [])[p] || 0) >= P.infSitTurns) for (const k of ['J', 'S2', 'H2', 'D2', 'C2']) mul(b, k, P.infSit);
      for (const e of mem.passed[p]) {
        if (e.s === 'J' || e.r === 2 || turn - e.t > P.infAge) continue;
        for (const [r2, d] of nbrs(e.r)) if (r2 !== 2) mul(b, e.s + r2, d === 1 ? P.infPass : (1 + P.infPass) / 2);
        for (const su of SUITS) if (su !== e.s) mul(b, su + e.r, (1 + P.infPass) / 2);
      }
      for (const e of mem.threw[p]) {
        if (e.s === 'J' || e.r === 2 || turn - e.t > P.infAge) continue;
        for (const [r2, d] of nbrs(e.r)) if (r2 !== 2) mul(b, e.s + r2, d === 1 ? P.infThrow : (1 + P.infThrow) / 2);
      }
    }
    const rest = state.stack.length + state.teams.reduce((a, t) => a + t.deck.length, 0);
    const cache = {};
    // share: chance that one particular unseen copy of k is in p's hand; u: unseen copies of k
    const info = (p, k) => {
      const key = p + k; if (cache[key]) return cache[key];
      let den = rest; for (const q of seats) if (q) den += q.unk * (q.w[k] === undefined ? 1 : q.w[k]);
      const b = seats[p], u = Math.max(0, typeTotal(k) - (seen[k] || 0));
      const share = den > 0 && b ? b.unk * (b.w[k] === undefined ? 1 : b.w[k]) / den : 0;
      return (cache[key] = { u, share });
    };
    return {
      seats,
      // probability that player p holds at least one card of type k ('J' or suit+rank, e.g. 'H7')
      has(p, k) { const b = seats[p]; if (!b) return 0; if (b.known[k]) return 1; const i = info(p, k); return 1 - Math.pow(1 - i.share, i.u); },
      // expected number of such cards in p's hand
      count(p, k) { const b = seats[p]; if (!b) return 0; const i = info(p, k); return (b.known[k] || 0) + i.u * i.share; },
      // probability p holds at least one wildcard (Joker or any 2)
      wild(p) { let none = 1; for (const k of ['J', 'S2', 'H2', 'D2', 'C2']) none *= 1 - this.has(p, k); return 1 - none; },
      // copies of k that can still help this player's team: not seen anywhere and not likely in an opponent's hand,
      // plus the ones the partner is known to hold (the partner can add them to the team's melds)
      free(k) {
        let opp = 0, mate = 0, u = 0;
        for (let q = 0; q < N; q++) {
          if (q === seat) continue;
          if (teamOf(q) === teamOf(seat)) { mate += (seats[q] && seats[q].known[k]) || 0; continue; }
          const i = info(q, k); u = i.u; opp += i.share;
        }
        return Math.max(0, u * (1 - opp)) + mate;
      },
    };
  }

  // How likely player q can use card c as the top of the pile (and so take the whole pile): it fits one of q's team
  // melds, or q holds cards that make a new meld with it.
  function useChance(state, B, q, c) {
    const T = state.teams[teamOf(q)];
    if (T.melds.some((m) => addOne(m, c).ok)) return 1;
    const has = (k) => B.has(q, k), pw = B.wild(q);
    const sets = T.melds.filter((m) => m.type === 'set').length;
    let none = 1;
    if (isWildType(c)) {                                   // a wildcard joins any two natural cards of a run (or a pair)
      for (const su of SUITS) for (let r = 1; r <= 13; r++) {
        if (r === 2) continue; const a = has(su + r); if (a < .01) continue;
        for (const d of [1, 2]) { let r2 = r + d; if (r2 === 14) r2 = 1; if (r2 > 13 || r2 === 2) continue; none *= 1 - a * has(su + r2); }
      }
      return 1 - none;
    }
    const s = c.s, nat = (x) => { if (x === 14) x = 1; return (x < 1 || x > 13 || x === 2) ? 0 : has(s + x); };
    for (const pos of (c.r === 1 ? [1, 14] : [c.r])) {
      for (const [a, b] of [[pos - 2, pos - 1], [pos - 1, pos + 1], [pos + 1, pos + 2]]) none *= 1 - nat(a) * nat(b);   // two naturals
      let noNb = 1; for (const x of [pos - 2, pos - 1, pos + 1, pos + 2]) noNb *= 1 - nat(x);
      none *= 1 - pw * (1 - noNb);                                                                        // one natural + a wildcard
    }
    if (sets < CFG.maxSets) {                                                                             // a set of this rank
      const ps = SUITS.map((su) => has(su + c.r));
      const p0 = ps.reduce((a, x) => a * (1 - x), 1);
      const p1 = ps.reduce((a, x, i) => a + x * ps.reduce((b, y, j) => (j === i ? b : b * (1 - y)), 1), 0);
      none *= 1 - Math.max(0, 1 - p0 - p1); none *= 1 - pw * (1 - p0);
    }
    return 1 - none;
  }

  // Would going out right now (scoring this team's melds first) win the game?
  function goOutWins(state, seat) {
    const s = clone(state); const team = teamOf(seat);
    scoreMelds(s, team, []);
    finish(s, [], 'out', seat);
    return s.result.winner === team;
  }
  function endsGameBadly(state, seat, act) {
    const s = clone(state);
    if (!apply(s, seat, act).ok) return true;
    return s.phase === 'over' && s.result && s.result.reason === 'out' && s.result.winner !== teamOf(seat);
  }

  function findNewMeldsAll(hand, setsOnTable, P, late) {
    const seqs = [], sets = [];
    const nat = hand.filter((c) => !isWildType(c));
    for (const s of SUITS) {
      const byRank = {};
      nat.filter((c) => c.s === s).forEach((c) => { byRank[c.r] = byRank[c.r] || c; if (c.r === 1) byRank[14] = byRank[14] || c; });
      let run = [];
      for (let r = 14; r >= 0; r--) {
        if (byRank[r] && !run.some((c) => c.id === byRank[r].id)) run.push(byRank[r]);
        else { if (run.length >= 3) seqs.push(run.slice()); run = byRank[r] ? [byRank[r]] : []; }
      }
    }
    if (setsOnTable < CFG.maxSets) {
      const byR = {};
      nat.forEach((c) => { (byR[c.r] = byR[c.r] || []).push(c); });
      Object.keys(byR).forEach((r) => {
        if (!(P.allSets || !P.setMode || late || edgeRank(+r))) return;                    // no 777 or 888 until the game is nearly over
        let g = byR[r];
        if (P.setKeepRuns && !late) g = g.filter((c) => !nat.some((o) => o.s === c.s && Math.abs(o.r - c.r) === 1));   // those cards are worth more in a run
        if (g.length >= 3) sets.push(g);
      });
    }
    seqs.sort((a, b) => b.length - a.length);
    sets.sort((a, b) => b.length - a.length);
    return seqs.concat(sets);
  }

  // New melds that spend one wildcard: two to four natural cards plus a Joker or 2.
  function findWildMelds(hand, setsOnTable, P, late) {
    const wild = (P.jokerFirst && hand.find((c) => c.s === 'J')) || hand.find(isWildType); if (!wild) return [];   // spend a Joker before a 2: a 2 can still be a real card later
    const nat = hand.filter((c) => !isWildType(c)); const out = [];
    for (const s of SUITS) {
      const cs = []; const seen = new Set();
      nat.filter((c) => c.s === s).forEach((c) => { if (!seen.has(c.r)) { seen.add(c.r); cs.push(c); } });
      for (let k = 2; k <= Math.min(4, cs.length); k++) {
        for (const g of combos(cs, k, 120)) {
          const lo = Math.min(...g.map((c) => c.r === 1 ? 1 : c.r)), hi = Math.max(...g.map((c) => c.r));
          if (hi - lo > k + 1 && !g.some((c) => c.r === 1)) continue;
          const v = checkNewMeld(g.concat([wild]), setsOnTable);
          if (!v.ok || v.meld.type !== 'seq') continue;
          if (P.wildOwn) {                                         // the wildcard would stand in for a card this hand holds: lay the natural card instead
            const sl = v.meld.slots.find((x) => x.c.id === wild.id);
            if (sl && !isNaturalAt(wild, sl.r, s) && nat.some((c) => c.s === s && (c.r === sl.r || (c.r === 1 && sl.r === 14)))) continue;
          }
          out.push(g.concat([wild]));
        }
      }
    }
    if (setsOnTable < CFG.maxSets) {
      const byR = {}; nat.forEach((c) => { (byR[c.r] = byR[c.r] || []).push(c); });
      Object.keys(byR).forEach((r) => { if (byR[r].length >= 2 && (P.allSets || !P.setMode || late || edgeRank(+r))) out.push(byR[r].concat([wild])); });
    }
    out.sort((a, b) => b.length - a.length);
    return out;
  }

  // The other team can go out and one of them is down to a few cards: the end may come before this player's next turn,
  // and wildcards left in hand score nothing, so play as if the game were nearly over.
  function raceOn(state, seat, P) {
    if (!P.raceHand) return false;
    const o = 1 - teamOf(seat);
    return canGoOut(state, o) && state.seats.some((p, i) => teamOf(i) === o && p.hand.length <= P.raceHand);
  }
  /* ---------------- guarding pure melds ----------------
     Raghav, 29 Dec 2026: "There are a lot of complain that the computer adds a joker to pure", "And it adds joker when a
     meld already has a 2", and "The computer should be able to judge whether the human is hoarding the cards or trying
     to pick up extra deck or go out". Measured before (all-computer games): a wildcard went into a pure meld about 1.1
     times a game in ordinary play, 3 in 4 of them while the team had no pure meld yet, and half of those melds never
     reached 7 cards. Now, outside a plan that goes out this turn:
     - a wildcard goes into a pure meld only to finish it, once the team has a pure meld already (or in the last turns),
       with the natural cards gone (wildStrict, counted as below), and never while a teammate is close to emptying the hand
     - never a wildcard onto a meld that already holds a 2 (its wildcard, or a natural 2 it would spoil)
     - reading the partner: a teammate with a big hand may be holding the natural cards on purpose, and a human holds
       cards on purpose anyway, so "they'd have played it by now" isn't assumed of them (beliefs); a teammate down to a few
       cards is emptying the hand to claim the extra deck or to go out, and the team needs its pure melds for that. */
  // whether a card added to a meld ends up standing in for another card (a same-suit 2 in its own place is natural)
  function actsWild(m, v, c) {
    if (!isWildType(c)) return false;
    if (m.type === 'set') return !(m.rank === 2 && c.r === 2);
    const sl = v.slots && v.slots.find((x) => x.c.id === c.id);
    return !sl || !isNaturalAt(sl.c, sl.r, m.suit);
  }
  // a wildcard onto a meld that already holds a 2: either the meld's wildcard, or a natural 2 in a pure meld it would spoil
  const onTwoWild = (m, v, c) => actsWild(m, v, c) && meldCards(m).some((x) => x.r === 2 && x.id !== c.id);
  // a teammate (not this seat) down to a few cards: emptying the hand for the extra deck, or about to go out
  function mateShort(state, seat, P) {
    const t = teamOf(seat);
    return state.seats.some((s, p) => p !== seat && teamOf(p) === t && s.hand.length <= P.mateShort);
  }
  const holdN = (state, P) => Math.round(rulesOf(state).handSize * P.mateHoldF);   // 9 of 13 cards, 11 of 15
  // may this wildcard go into this meld that is still pure, in ordinary play (not a plan that goes out this turn)?
  function pureSpoilOk(state, seat, P, m, len, u) {
    if (len + 1 < needOf(state)) return false;                                   // only to finish it: 100 points now
    if (P.mateRead && mateShort(state, seat, P)) return false;                   // the partner is going for the deck or out
    if (completedInfo(state.teams[teamOf(seat)]).pure === 0 && u < P.guardLateU) return false;   // it may be the team's only pure meld
    return true;
  }

  function smartMeldMoves(state, seat, P, B) {
    const me = state.seats[seat], T = state.teams[teamOf(seat)], u = raceOn(state, seat, P) ? Math.max(urgency(state), P.raceU) : urgency(state);
    const sets = T.melds.filter((m) => m.type === 'set').length, hand = me.hand, moves = [];
    const late = u > P.midSetU || hand.length <= P.midSetHand, seen = seenCounts(state, seat);
    const unseenB = (su, r) => (B ? B.free(su + r) : unseen(seen, su, r));
    for (const m of T.melds) {
      const len = meldCards(m).length, wasPure = meldPure(m);
      for (const c of hand) {
        const v = addOne(m, c); if (!v.ok) continue;
        const usesWild = wasPure && !v.pure;
        // A meld that already holds a 2 has its wildcard (or soon will): a Joker or another 2 on top of it is spent for one
        // card. Hesitate: only to finish the meld or near the end, and rank it lower (Raghav, 4 Dec 2026: "if there is
        // already a 2, try and avoid an additional Joker")
        const onTwo = P.wild2 && isWildType(c) && meldCards(m).some((x) => x.r === 2);
        if (P.twoGuard && onTwoWild(m, v, c)) continue;                                   // never a second wildcard, never one beside a natural 2
        if (onTwo && !((len + 1 >= needOf(state) && !isComplete(m)) || u > P.wild2U)) continue;
        let score = P.addBase + len * P.addLenW + (m.type === 'set' ? 4 : 0) - (onTwo ? P.wild2Pen : 0) - (P.jokerFirst && isWildType(c) && c.s !== 'J' ? 2 : 0);
        if (len + 1 === needOf(state)) score += P.completeW + (v.pure ? P.pureW : 0);
        if (P.doneLast && isComplete(m)) score = P.addBase - 10 + (len >= 10 && meldPure(m) ? len : 0);   // a finished meld scores nothing more (a long pure run may still grow into a Timpa): unfinished melds take the card first
        const act = { type: 'addToMeld', meldId: m.id, cardIds: [c.id] };
        if (usesWild) {
          if (!P.wildAdd) continue;
          const finishing = len + 1 >= needOf(state) && !isComplete(m);
          if (isComplete(m)) continue;                            // would turn a scored pure meld impure for nothing
          if (P.pureGuard && !pureSpoilOk(state, seat, P, m, len, u)) continue;
          if (P.wildStrict) {
            // A meld that is still pure is worth double, so a wildcard needs a solid reason to go in (Raghav, 10 Nov 2026):
            // the natural cards that could still fit are gone, or the game is nearly over. (Claiming the extra deck and
            // going out are planned separately by findGoOut and may still spend it.) With one pure meld already banked
            // the team can afford to finish a second one impure when only a slim chance of the natural card is left.
            let live;
            if (m.type === 'seq') {
              const rs1 = m.slots.map((x) => x.r), hi1 = Math.max(...rs1), lo1 = Math.min(...rs1);
              live = (hi1 < 14 ? unseenB(m.suit, hi1 === 13 ? 1 : hi1 + 1) : 0) + (lo1 > 1 ? unseenB(m.suit, lo1 - 1) : 0);
            } else live = SUITS.reduce((a, su) => a + unseenB(su, m.rank), 0);
            const dead = live < P.wildDead, banked = completedInfo(T).pure > 0;
            if (P.pureGuard ? !(dead || u > P.guardLateU) : !(dead || u > P.wildLateU || (finishing && banked && live < P.wildSlim && u > P.wildSlimU))) continue;
          }
          if (!(finishing || (len >= P.wildAddLen && u > P.wildAddU) || u > P.wildAddAny)) continue;
          if (m.type === 'seq' && P.pureFirst && u < P.pureU && completedInfo(T).pure === 0) {     // the team needs one pure meld to go out: protect it
            const rs0 = m.slots.map((x) => x.r), hi0 = Math.max(...rs0), lo0 = Math.min(...rs0);
            const live0 = (hi0 < 14 ? unseenB(m.suit, hi0 === 13 ? 1 : hi0 + 1) : 0) + (lo0 > 1 ? unseenB(m.suit, lo0 - 1) : 0);
            if (live0 >= P.pureLive) continue;
          }
          if (m.type === 'seq' && u < P.waitU) {                  // a pure meld is worth double: wait while the natural card is still likely to come
            const rs = m.slots.map((x) => x.r), hi = Math.max(...rs), lo = Math.min(...rs);
            const live = (hi < 14 ? unseenB(m.suit, hi === 13 ? 1 : hi + 1) : 0) + (lo > 1 ? unseenB(m.suit, lo - 1) : 0);
            if (live >= P.waitLive) continue;
          }
          score -= 55; act.confirmImpure = true;
        }
        moves.push({ score, act });
      }
    }
    const handHasWild = hand.some(isWildType);
    // One long meld beats two short ones (a meld scores at 7 cards): cards that fit a team meld still being built go
    // onto it, they do not open a second meld beside it (Raghav, 11 Nov 2026: partner opened 10-9-8 of clubs next to 8-7-6).
    const open = P.joinFirst ? T.melds.filter((m) => !isComplete(m)) : [];
    const joins = (g) => open.length && g.some((c) => !isWildType(c) && open.some((m) => addOne(m, c).ok));
    for (const g of findNewMeldsAll(hand, sets, P, late)) {
      if (!checkNewMeld(g, sets).ok) continue;
      if (joins(g)) continue;
      moves.push({ score: P.newBase + g.length * P.newLenW, act: { type: 'newMeld', cardIds: g.map((c) => c.id) } });
    }
    const needPure = P.pureFirst && completedInfo(T).pure === 0 && u < P.pureNewU;
    if (P.wildNew && !needPure && handHasWild && (hand.length >= P.wildNewHand || u > P.wildNewU || T.deckStatus === 'unclaimed' && hand.length <= 5)) {
      for (const g of findWildMelds(hand, sets, P, late)) if (!P.joinWild || !joins(g)) moves.push({ score: P.wildNewBase + g.length * 10, act: { type: 'newMeld', cardIds: g.map((c) => c.id) } });
    }
    moves.sort((a, b) => b.score - a.score);
    return moves;
  }

  // How much the player wants to keep a card: part of a meld in the making, a wildcard, or something
  // the other team could use. The lowest value is thrown.
  function smartKeep(state, seat, P, c, ctx) {
    const me = state.seats[seat], team = teamOf(seat), T = state.teams[team], O = state.teams[1 - team];
    ctx = ctx || { u: urgency(state), seen: seenCounts(state, seat) };
    const u = ctx.u, seen = ctx.seen, B = ctx.B;
    const live = (su, r) => (B ? B.free(su + r) : unseen(seen, su, r));
    let keep = 0;
    if (B && P.danger) {                                     // the next player is an opponent: what this card would hand them
      const q = (seat + 1) % nSeats(state), pile = state.discard.length + 1;
      let use = useChance(state, B, q, c);
      if (P.followMul !== 1 && !isWildType(c)) {                // the next player threw this very card, or declined it on the pile, not long ago: they have no use for it
        const mem = mindOf(state, seat), k = ctype(c), recent = (l) => l && l[q] && l[q].some((e) => e.k === k && state.turnNo - e.t <= P.infAge);
        if (recent(mem.threw) || recent(mem.passed)) use *= P.followMul;
      }
      if (P.dangerShort && state.seats[q].hand.length <= 4) use *= P.dangerShort;   // the next player is close to going out
      keep += P.dangerUse * use * (1 + P.dangerPile * (pile - 1));
      if (!isWildType(c) && O.melds.some((m) => !isComplete(m) && meldCards(m).length === needOf(state) - 1 && addOne(m, c).ok)) keep += P.dangerDone;
    }
    if (isWildType(c)) keep += (P.spendWild ? P.wildKeep * (1 - u) + P.wildBase : 100) + (P.jokerFirst && c.s !== 'J' ? 3 : 0);
    else {
      for (const o of me.hand) {
        if (o.id === c.id || isWildType(o)) continue;
        if (o.r === c.r) keep += P.sameRankW;
        if (o.s === c.s) { const d = Math.abs(o.r - c.r); const dd = (o.r === 1 || c.r === 1) ? Math.min(d, 13 - d) : d; if (dd === 1) keep += P.adjW; else if (dd === 2) keep += P.gapW; }
      }
      if (T.melds.some((m) => addOne(m, c).ok)) keep += P.fitW;
      // live outs: neighbours of this card that can still turn up (not in sight yet) make it worth keeping
      const edge = edgeRank(c.r);
      nbrs(c.r).forEach(([r2, d]) => { keep += P.outsW * live(c.s, r2) * (d === 1 ? 1 : .55); });
      keep += P.setOutsW * (edge ? 1 : .3) * SUITS.reduce((a, su) => a + (su === c.s ? 0 : live(su, c.r)), 0) / 3;
      if (P.danger && !B) {
        if (O.melds.some((m) => addOne(m, c).ok)) keep += P.dangerW;                  // would feed the other team
        else if (P.dangerGapW) O.melds.forEach((m) => {                                  // or sit one gap away from the end of their run
          if (m.type !== 'seq' || m.suit !== c.s) return;
          const rs = m.slots.map((x) => x.r), hi = Math.max(...rs), lo = Math.min(...rs);
          if (c.r === hi + 2 || c.r === lo - 2 || (c.r === 1 && hi === 12)) keep += P.dangerGapW;
        });
      }
    }
    return keep;
  }
  function smartDiscard(state, seat, P, B) {
    const ctx = { u: urgency(state), seen: seenCounts(state, seat), B };
    let best = null;
    for (const c of state.seats[seat].hand) { const keep = smartKeep(state, seat, P, c, ctx); if (!best || keep < best.keep) best = { keep, id: c.id }; }
    return best && best.id;
  }

  /* Lookahead by simulation. Everything the player cannot see (the stack, the other hands, the extra decks) is shuffled
     and dealt out again, in many plausible ways; for each candidate throw the rest of the game is then played out with the
     fast Smart player, and the throw that wins most often is chosen. The same deals are used for every candidate. */
  function determinize(state, seat, B) {
    const s = clone(state), pool = s.stack.slice();
    s.seats.forEach((p, i) => { if (i !== seat) pool.push(...p.hand); });
    s.teams.forEach((t) => pool.push(...t.deck));
    pool.sort((a, b) => cardNo(a) - cardNo(b));           // a fixed order first, so the deals depend only on what this player knows (test/no-peek.js)
    shuffle(pool); let k = 0;
    if (B) {
      const mem = mindOf(state, seat), byId = new Map(pool.map((c) => [c.id, c])), used = new Set();
      const hands = s.seats.map((_, i) => (i === seat ? null : mem.known[i].map((x) => byId.get(x.id)).filter(Boolean)));
      hands.forEach((h) => h && h.forEach((c) => used.add(c.id)));
      for (const i of shuffle(s.seats.map((_, x) => x).filter((x) => x !== seat))) {
        const need = s.seats[i].hand.length - hands[i].length, w = B.seats[i] ? B.seats[i].w : {};
        const pick = pool.filter((c) => !used.has(c.id)).map((c) => ({ c, key: Math.pow(Math.random(), 1 / Math.max(.02, w[ctype(c)] === undefined ? 1 : w[ctype(c)])) }))
          .sort((a, b) => b.key - a.key).slice(0, need).map((x) => x.c);
        pick.forEach((c) => used.add(c.id)); s.seats[i].hand = hands[i].concat(pick);
      }
      const left = pool.filter((c) => !used.has(c.id));
      s.teams.forEach((t) => { const n = t.deck.length; t.deck = left.slice(k, k + n); k += n; });
      s.stack = left.slice(k);
      return s;
    }
    s.seats.forEach((p, i) => { if (i !== seat) { const n = p.hand.length; p.hand = pool.slice(k, k + n); k += n; } });
    s.teams.forEach((t) => { const n = t.deck.length; t.deck = pool.slice(k, k + n); k += n; });
    s.stack = pool.slice(k);
    return s;
  }
  function playOut(s) {
    for (let g = 0; s.phase !== 'over' && g < 500; g++) {
      const p = s.turn; let r = apply(s, p, botSmart(s, p, true));
      if (!r.ok) r = apply(s, p, { type: s.phase === 'draw' ? 'timeout' : 'discard', cardId: s.seats[p].hand[0] && s.seats[p].hand[0].id });
      if (!r.ok) break;
    }
    return s.result;
  }
  function rolloutDiscard(state, seat, P, fallback, B) {
    const me = state.seats[seat], team = teamOf(seat), ctx = { u: urgency(state), seen: seenCounts(state, seat), B };
    const seenKey = {}, cands = me.hand.map((c) => ({ c, k: smartKeep(state, seat, P, c, ctx) })).sort((a, b) => a.k - b.k)
      .filter((x) => { const key = x.c.s + x.c.r; if (seenKey[key]) return false; seenKey[key] = 1; return true; }).slice(0, P.rollCands).map((x) => x.c);
    if (cands.length < 2) return fallback;
    const tot = cands.map(() => 0), t0 = Date.now();
    let done = 0;
    const minDeals = P.rollouts || 2;
    for (let r = 0; r < minDeals || (P.rollMs && Date.now() - t0 < P.rollMs && r < 200); r++) {
      const base = determinize(state, seat, B);
      cands.forEach((c, i) => {
        const s2 = clone(base);
        if (!apply(s2, seat, { type: 'discard', cardId: c.id }).ok) return;
        const R = s2.phase === 'over' ? s2.result : playOut(s2);
        if (!R) return;
        tot[i] += outcome(R, team, P);
      });
      done++;
    }
    let bi = 0; tot.forEach((v, i) => { if (v > tot[bi]) bi = i; });
    return done ? cands[bi].id : fallback;
  }
  // value of a finished (simulated) game for a team: a win, plus a little for the margin
  const outcome = (R, team, P) => (R.winner === null ? .5 : R.winner === team ? 1 : 0) + P.rollMarginW * (R.scores[team] - R.scores[1 - team]);

  /* For studying recorded games: how good each of several moves is for the player's team, judged the way the Expert judges
     its throws. The cards that player cannot see are dealt out in plausible ways from their point of view (their own
     memory), and every option is played to the end on the same deals. Returns the average result per option (about the
     chance to win), or null for an option the rules refuse. */
  function compareMoves(state, seat, options, deals) {
    const team = teamOf(seat), P = smartParams(state, seat), B = beliefs(state, seat, P);
    const tot = options.map(() => 0), cnt = options.map(() => 0);
    for (let r = 0; r < (deals || 16); r++) {
      const base = determinize(state, seat, B);
      options.forEach((a, i) => {
        const s2 = clone(base);
        if (!apply(s2, seat, a).ok) return;
        const R = s2.phase === 'over' ? s2.result : playOut(s2);
        if (R) { tot[i] += outcome(R, team, P); cnt[i]++; }
      });
    }
    return tot.map((t, i) => (cnt[i] ? t / cnt[i] : null));
  }

  /* ---------------- Planning (Expert) ----------------
     Chess engines search ahead and judge where each line leads. Here the cards are hidden, so the Expert does what strong
     card-game programs do: it deals the unseen cards out in many plausible ways (weighted by what it has read of each
     hand) and plays every candidate plan to the end of the game on the same deals. A plan is a whole turn, not one move:
     which melds to lay down now, which to keep in hand for later, and which card to throw. Weak plans are dropped as the
     evidence comes in (successive halving), so the time goes to the close calls. Before that, at the start of the turn,
     it weighs taking the pile against drawing the same way. */

  // The next meld step the plain Smart player would make (null: none). skip(act) leaves a move out.
  function nextMeld(state, seat, P, B, skip) {
    const me = state.seats[seat], team = teamOf(seat);
    const mayWin = !P.goOutCheck || !canGoOut(state, team) || goOutWins(state, seat);
    for (const mv of smartMeldMoves(state, seat, P, B)) {
      if (skip && skip(mv.act)) continue;
      if (!mayWin && me.hand.length - mv.act.cardIds.length < 2) continue;
      if (!tryOn(state, seat, mv.act)) continue;
      if (P.goOutCheck && endsGameBadly(state, seat, mv.act)) continue;
      return mv.act;
    }
    return null;
  }
  // Throws worth considering from this position: the least useful cards (one per card type), legal and not game-losing.
  function throwCands(state, seat, P, B, n) {
    const me = state.seats[seat], ctx = { u: urgency(state), seen: seenCounts(state, seat), B }, seenKey = {}, out = [];
    const ranked = me.hand.map((c) => ({ c, k: smartKeep(state, seat, P, c, ctx) })).sort((a, b) => a.k - b.k);
    for (const x of ranked) {
      const key = x.c.s + x.c.r; if (seenKey[key]) continue; seenKey[key] = 1;
      const act = { type: 'discard', cardId: x.c.id };
      if (!tryOn(state, seat, act)) continue;
      if (P.goOutCheck && endsGameBadly(state, seat, act) && me.hand.length > 1) continue;
      out.push(act); if (out.length >= n) break;
    }
    return out;
  }
  // Candidate plans for the rest of this turn: the Smart line, the same line stopped early (keep melds in hand), the line
  // without wildcard melds, each followed by its best few throws.
  function turnPlans(state, seat, P, B) {
    const lines = [], keyOf = (acts) => acts.map((a) => a.type + (a.meldId || '') + (a.cardIds || [a.cardId]).join()).join('|');
    const walk = (skip, Q) => {
      const acts = []; let s = state;
      for (let i = 0; i < 12; i++) {
        const a = nextMeld(s, seat, Q || P, B, skip); if (!a) break;
        const s2 = clone(s); if (!apply(s2, seat, a).ok) break;
        acts.push(a); s = s2;
        if (s.phase === 'over' || s.turn !== seat) break;
      }
      return acts;
    };
    const full = walk(null);
    for (let k = full.length; k >= 0; k--) lines.push(full.slice(0, k));
    if (P.planNoWild) lines.push(walk((a) => a.confirmImpure || (a.type === 'newMeld' && a.cardIds.some((id) => isWildType(state.seats[seat].hand.find((c) => c.id === id) || {})))));
    // the bold line: spend wildcards on melds now, where the cautious rules would wait for natural cards
    if (P.planLoose) lines.push(walk(null, Object.assign({}, P, { pureFirst: 0, wildNewHand: 0, wildNewU: -1, wildAddAny: -1, wildAddU: -1, wildAddLen: 3, waitU: -1 })));
    const plans = [], seen = {};
    lines.forEach((acts, li) => {
      let s = clone(state);
      for (const a of acts) if (!apply(s, seat, a).ok) return;
      if (s.phase === 'over' || s.turn !== seat) { const k = keyOf(acts); if (!seen[k]) { seen[k] = 1; plans.push({ acts, base: li === 0 }); } return; }
      throwCands(s, seat, P, B, li === 0 ? P.planThrows : P.planThrowsAlt).forEach((t, ti) => {
        const all = acts.concat([t]), k = keyOf(all);
        if (!seen[k]) { seen[k] = 1; plans.push({ acts: all, base: li === 0 && ti === 0 }); }
      });
    });
    return plans;
  }
  // Plays every option to the end on shared deals and keeps the best half each round. run(base, option) -> finished game
  // result, or null when the option can't be played on that deal. Returns the index of the best option.
  function searchOptions(state, seat, P, B, n, run, ms, stats) {
    const team = teamOf(seat), tot = new Array(n).fill(0), cnt = new Array(n).fill(0), t0 = Date.now();
    if (stats) { stats.tot = tot; stats.cnt = cnt; }
    let alive = [...Array(n).keys()], step = P.planStep, deals = 0;
    const mean = (i) => (cnt[i] ? tot[i] / cnt[i] : -1);
    const vals = P.stopZ ? Array.from({ length: n }, () => new Float64Array(P.planMaxDeals).fill(NaN)) : null;   // each option's result on each deal
    while (alive.length > 1 && deals < P.planMaxDeals && (deals < P.planMinDeals || Date.now() - t0 < ms)) {
      const base = determinize(state, seat, B);
      for (const i of alive) { const R = run(base, i); if (R) { const v = outcome(R, team, P); tot[i] += v; cnt[i]++; if (vals) vals[i][deals] = v; } }
      deals++;
      if (deals >= step && alive.length > 2) { alive.sort((a, b) => mean(b) - mean(a)); alive = alive.slice(0, Math.ceil(alive.length / 2)); step *= 2; }
      if (vals && deals >= P.stopMin && settled(vals, alive, mean, deals, P)) break;
    }
    return alive.reduce((b, i) => (mean(i) > mean(b) ? i : b), alive[0]);
  }
  // Stop thinking early: the leader beats the runner-up on the same deals by more than chance would (a paired test), or
  // the two always come out the same. Off (stopZ 0): tried 15 Dec 2026, only 10-25% quicker since most decisions are not
  // clear before time is up, and no measurable gain (vault Computer Players, Open Items 9).
  function settled(vals, alive, mean, deals, P) {
    let a = alive[0], b = -1;
    for (const i of alive) if (mean(i) > mean(a)) a = i;
    for (const i of alive) if (i !== a && (b < 0 || mean(i) > mean(b))) b = i;
    if (b < 0) return true;
    let k = 0, s = 0, s2 = 0;
    for (let d = 0; d < deals; d++) { const x = vals[a][d] - vals[b][d]; if (x === x) { k++; s += x; s2 += x * x; } }
    if (k < P.stopMin) return false;
    const m = s / k, v = Math.max(0, s2 / k - m * m) * k / (k - 1);
    return v === 0 || m > P.stopZ * Math.sqrt(v / k);
  }
  // Several threads can think about one decision: one lists the options (prepare), every thread plays them out on its own
  // deals (runLines), and the totals are pooled (pickLine). Inside a thread a search request is passed out by throwing.
  let COLLECT = false;
  const NEED = {};
  function searchLines(state, seat, P, B, lines, ms, kind) {
    if (COLLECT) { NEED.req = { kind, lines, ms }; throw NEED; }
    return searchOptions(state, seat, P, B, lines.length, (base, i) => playLine(base, seat, lines[i]), ms);
  }
  function prepare(state, seat) {
    COLLECT = true;
    try { const action = botNextAction(state, seat); return { action, plan: state.finishPlan || null }; }
    catch (e) { if (e === NEED) return { search: NEED.req }; throw e; }
    finally { COLLECT = false; NEED.req = null; }
  }
  function runLines(state, seat, lines, ms) {
    const P = smartParams(state, seat), B = P.team ? beliefs(state, seat, P) : null, stats = {};
    searchOptions(state, seat, Object.assign({}, P, { planMinDeals: 1 }), B, lines.length, (base, i) => playLine(base, seat, lines[i]), ms, stats);
    return stats;
  }
  // Pools the threads' totals; the winner is the best average among options that were played out often enough.
  function pickLine(all) {
    const n = all[0].tot.length, tot = new Array(n).fill(0), cnt = new Array(n).fill(0);
    all.forEach((st) => st.tot.forEach((v, i) => { tot[i] += v; cnt[i] += st.cnt[i]; }));
    const most = Math.max(...cnt); let best = 0, bv = -1;
    for (let i = 0; i < n; i++) if (cnt[i] >= most / 2 && tot[i] / cnt[i] > bv) { bv = tot[i] / cnt[i]; best = i; }
    return best;
  }
  const playLine = (base, seat, acts) => {
    const s2 = clone(base);
    for (const a of acts) { if (s2.phase === 'over' || s2.turn !== seat) break; if (!apply(s2, seat, a).ok) return null; }
    return s2.phase === 'over' ? s2.result : playOut(s2);
  };
  function planTurn(state, seat, P, B) {
    const plans = turnPlans(state, seat, P, B);
    if (!plans.length) return null;
    if (plans.length === 1) return plans[0].acts;
    return plans[searchLines(state, seat, P, B, plans.map((x) => x.acts), P.rollMs, 'plan')].acts;
  }
  // Take the pile or draw: both played out on the same deals (the turn after either is played by the fast Smart player).
  // A top card that finishes one of our melds (its last card, natural) is always worth the pile: the meld scores at once,
  // 200 if it stays pure, and a card passed by is there for the other team. The lookahead sometimes chose a plain draw
  // (in its played-out games a partner picks the card up later), 1 to 3 times in 10. Raghav, 29 Dec 2026: "Munnu left
  // both the ace of spades... even if it's our pure" (7-6-5-4-3-2 of spades), and the other team took them.
  function finishesOurs(state, seat) {
    const top = state.discard[state.discard.length - 1], need = needOf(state);
    if (!top || isWildType(top)) return false;
    return state.teams[teamOf(seat)].melds.some((m) => {
      if (isComplete(m) || meldCards(m).length !== need - 1) return false;
      const v = addOne(m, top); return v.ok && (v.pure || !meldPure(m));
    });
  }
  function searchDraw(state, seat, P, B, plain) {
    if (!state.discard.length || state.pileRefused || !state.stack.length) return plain;
    const test = clone(state); if (!apply(test, seat, { type: 'pickup' }).ok) return plain;
    if (!findUseFor(test, seat, test.mustUse, P.pickTier)) return plain;         // can't use the top card: taking the pile would only mean putting it back
    if (P.finishTake && finishesOurs(state, seat)) return { type: 'pickup' };
    const opts = [{ type: 'pickup' }, { type: 'draw' }];
    return opts[searchLines(state, seat, P, B, opts.map((a) => [a]), P.planDrawMs, 'draw')];
  }

  function smartDraw(state, seat, simulating, P) {
    if (state.discard.length && !state.pileRefused) {
      const test = clone(state);
      if (apply(test, seat, { type: 'pickup' }).ok && findUseFor(test, seat, test.mustUse, P.pickTier)) {
        if (!CFG.botPilePayoff || !P.pilePayoff || simulating || pilePaysOff(state, seat).ok) return { type: 'pickup' };
        if (P.pileWild && state.discard.slice(0, -1).some(isWildType)) return { type: 'pickup' };
        if (P.bigPile && state.discard.length >= P.bigPile) return { type: 'pickup' };            // a big pile is worth a modest use of its top card   // a Joker or 2 buried in the pile comes with it
      }
    }
    if (!state.stack.length) return { type: 'endGame' };
    return { type: 'draw' };
  }

  /* Finish drive: when the team is able to go out, look for a run of melds this turn that empties the hand
     (wildcards may be spent freely for it). Small depth-first search on copies of the game. */
  // goal 'claim': empty the hand while the team's extra deck is unclaimed (claims it), without spoiling a pure meld
  // The order a careful player tries steps in when emptying the hand: natural cards onto unfinished melds, then new melds
  // that don't split a run, then wildcard melds and finished melds, and last anything that spoils a pure meld. The search
  // takes the first plan that works, so this decides which plan that is (it used to try the biggest new meld first).
  function orderSteps(st, list) {
    const seat = st.turn, T = st.teams[teamOf(seat)], hand = st.seats[seat].hand;
    const card = (id) => hand.find((c) => c.id === id);
    const open = T.melds.filter((m) => m.type === 'seq' && !isComplete(m));
    const rank = (a) => {
      if (a.type === 'addToMeld') {
        const m = T.melds.find((x) => x.id === a.meldId), c = card(a.cardIds[0]), v = m && c ? addOne(m, c) : null;
        if (!v || !v.ok) return 9;
        if (meldPure(m) && !v.pure) return 8;                       // spoils a pure meld
        if (isWildType(c) && meldCards(m).some((x) => x.r === 2)) return 7;   // a wildcard onto a meld that already has a 2
        if (isComplete(m)) return 5;
        return isWildType(c) ? 4 : 0;
      }
      const cs = a.cardIds.map(card), wild = cs.some(isWildType);
      const v = checkNewMeld(cs, T.melds.filter((m) => m.type === 'set').length);
      const splits = v.ok && v.meld.type === 'seq' && cs.some((c) => !isWildType(c) && open.some((m) => m.suit === v.meld.suit && addOne(m, c).ok));
      return (splits ? 3 : 1) + (wild ? 2 : 0) - cs.length * .01;
    };
    return list.map((a) => ({ a, k: rank(a) })).sort((x, y) => x.k - y.k).map((x) => x.a);
  }
  function findGoOut(state, seat, P, goal) {
    const team = teamOf(seat), me = state.seats[seat], claim = goal === 'claim';
    if (me.hand.length > P.outMaxHand) return null;
    const t = state.teams[team];
    if (t.deckStatus === 'forfeited' || (claim && t.deckStatus !== 'unclaimed')) return null;
    const done = (s2) => (claim ? s2.teams[team].deckStatus === 'claimed'
      : s2.phase === 'over' && s2.result && s2.result.reason === 'out' && s2.result.winner === team);
    let budget = P.outBudget;
    const cands = (st) => {
      const hand = st.seats[seat].hand, T = st.teams[team], sets = T.melds.filter((m) => m.type === 'set').length, out = [];
      for (const m of T.melds.slice().sort((a, b) => isComplete(a) - isComplete(b))) for (const c of hand) {     // unfinished melds take a card first
        const v = addOne(m, c); if (!v.ok || (claim && breaksPure(m, v))) continue;
        // claiming the extra deck early is not worth spoiling a meld that is still pure (Raghav's friend, 29 Nov: a Joker
        // went onto a pure run with no show on); late in the game it may be
        if (claim && P.claimPureU && meldPure(m) && !v.pure && urgency(st) < P.claimPureU) continue;
        // claiming the deck: not with a wildcard onto a 2, and not spoiling a pure meld before the team has one finished
        // pure or while the partner is close to emptying the hand too (going out this turn may still do either)
        if (claim && P.twoGuard && onTwoWild(m, v, c)) continue;
        if (claim && P.pureGuard && meldPure(m) && !v.pure && (completedInfo(T).pure === 0 || (P.mateRead && mateShort(st, seat, P)))) continue;
        out.push({ type: 'addToMeld', meldId: m.id, cardIds: [c.id], confirmImpure: true });
      }
      for (const g of findNewMeldsAll(hand, sets, P, true)) if (checkNewMeld(g, sets).ok) out.push({ type: 'newMeld', cardIds: g.map((c) => c.id) });
      for (const g of findWildMelds(hand, sets, P, true)) out.push({ type: 'newMeld', cardIds: g.map((c) => c.id) });
      return out;
    };
    const rec = (st, depth) => {
      if (budget-- <= 0) return null;
      const hand = st.seats[seat].hand;
      if (hand.length === 1) {                                           // throwing the last card ends it too
        const s2 = clone(st);
        if (apply(s2, seat, { type: 'discard', cardId: hand[0].id }).ok && done(s2)) return [{ type: 'discard', cardId: hand[0].id }];
      }
      if (depth <= 0 || !hand.length) return null;
      const list = (P.outOrder ? orderSteps(st, cands(st)) : cands(st).sort((a, b) => b.cardIds.length - a.cardIds.length)).slice(0, P.outBranch);
      for (const act of list) {
        const s2 = clone(st), r = apply(s2, seat, act);
        if (!r.ok) continue;
        if (done(s2)) return [act];
        if (s2.phase === 'over') continue;
        const rest = rec(s2, depth - 1);
        if (rest) return [act].concat(rest);
      }
      return null;
    };
    return rec(state, P.outDepth);
  }

  function botSmart(state, seat, simulating) {
    if (state.phase === 'over' || state.turn !== seat) return null;
    const me = state.seats[seat], team = teamOf(seat), P = smartParams(state, seat);
    if (state.phase === 'draw') {
      const plain = smartDraw(state, seat, simulating, P);
      return P.plan && P.planDrawMs && !simulating ? searchDraw(state, seat, P, P.team ? beliefs(state, seat, P) : null, plain) : plain;
    }
    if (state.mustUse) return findUseFor(state, seat, state.mustUse) || { type: 'returnPile' };
    const mayWin = !P.goOutCheck || !canGoOut(state, team) || goOutWins(state, seat);
    const B = P.team && !simulating ? beliefs(state, seat, P) : null;
    if (P.finish && !simulating) {
      const plan = (state.finishPlan && state.finishPlan.turn === state.turnNo && state.finishPlan.seat === seat) ? state.finishPlan : null;
      let steps = plan ? plan.steps : findGoOut(state, seat, P);
      if (!plan && !steps && P.claim) steps = findGoOut(state, seat, P, 'claim');
      if (!plan && !steps && P.plan && (P.rollouts || P.rollMs)) steps = planTurn(state, seat, P, B);     // the Expert plans its whole turn
      if (steps && steps.length && !tryOn(state, seat, steps[0])) steps = null;                            // the table changed: think again
      if (steps && steps.length) { const nxt = steps[0]; state.finishPlan = { turn: state.turnNo, seat, steps: steps.slice(1) }; return nxt; }
    }
    for (const mv of smartMeldMoves(state, seat, P, B)) {
      if (!mayWin && me.hand.length - mv.act.cardIds.length < 2) continue;        // keep a card rather than end a losing game
      if (!tryOn(state, seat, mv.act)) continue;
      if (P.goOutCheck && endsGameBadly(state, seat, mv.act)) continue;
      return mv.act;
    }
    if (state.finalTurn) return { type: 'endGame' };
    let first = smartDiscard(state, seat, P, B);
    if ((P.rollouts || P.rollMs) && !simulating) first = rolloutDiscard(state, seat, P, first, B);   // simulations themselves use the plain fast player
    const ordered = [first].concat(me.hand.map((c) => c.id));
    for (const id of ordered) {
      const act = { type: 'discard', cardId: id };
      if (!tryOn(state, seat, act)) continue;
      if (P.goOutCheck && endsGameBadly(state, seat, act) && me.hand.length > 1) continue;
      return act;
    }
    return { type: 'discard', cardId: me.hand[0].id };
  }


  function botNextAction(state, seat, simulating) {
    const lv = state.seats[seat] && state.seats[seat].level;
    return lv === 'easy' ? botEasy(state, seat, simulating) : botSmart(state, seat, simulating);
  }

  return {
    CFG, RULES4, RULES6, MELD_SIZES, makeRules, rulesOf, isStandard, SUIT_SYM, rankTxt, rankPlural, cardName, isWildType, isNaturalAt, teamOf,
    createGame, apply, checkNewMeld, newMeldOptions, checkAdd, meldCards, meldPure, isTimpa, dealOf, fromDeal, cardById, compareMoves,
    beliefs, addOne, prepare, runLines, pickLine,
    isClosed, isComplete, countsPure, breaksPure,
    canGoOut, goOutBlockers, completedInfo, teamScore, cardValue, cardsValue, redact, countCards,
    botNextAction, pilePaysOff, validateSeq, arrangeSeq, validateSet,
  };
});

