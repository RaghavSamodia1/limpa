/* Limpa's Breakfast: the players' pictures. Each avatar is still stored (and sent online) as its emoji, so saved profiles,
   records and rooms keep working; this draws a breakfast character with a face for each one instead of the plain emoji.
   LimpaAvatars.html('🥞') returns an inline SVG (a gradient circle with the character); an unknown value comes back as
   escaped text, so any other emoji still shows. */
(function (root) {
  'use strict';
  const INK = '#3A1F12';
  // a friendly face centred at (x, y), s = scale; mood 'smile' | 'grin' | 'wink' | 'calm'
  const face = (x, y, s, mood) => {
    s = s || 1;
    const e = 5.6 * s, r = 2.3 * s, my = y + 4.6 * s;
    const eye = (cx, wink) => (wink
      ? `<path d="M${cx - r} ${y} q${r} ${-r} ${2 * r} 0" fill="none" stroke="${INK}" stroke-width="${1.7 * s}" stroke-linecap="round"/>`
      : `<ellipse cx="${cx}" cy="${y}" rx="${r * .9}" ry="${r}" fill="${INK}"/><circle cx="${cx + .7 * s}" cy="${y - .8 * s}" r="${.75 * s}" fill="#fff"/>`);
    const mouth = mood === 'grin'
      ? `<path d="M${x - 3.6 * s} ${my - .6 * s} q${3.6 * s} ${5.2 * s} ${7.2 * s} 0 z" fill="${INK}"/><path d="M${x - 1.8 * s} ${my + 1.4 * s} q${1.8 * s} ${1.4 * s} ${3.6 * s} 0" fill="#F2789A"/>`
      : mood === 'calm'
        ? `<path d="M${x - 2.6 * s} ${my} q${2.6 * s} ${2 * s} ${5.2 * s} 0" fill="none" stroke="${INK}" stroke-width="${1.7 * s}" stroke-linecap="round"/>`
        : `<path d="M${x - 3.4 * s} ${my - .4 * s} q${3.4 * s} ${4 * s} ${6.8 * s} 0" fill="none" stroke="${INK}" stroke-width="${1.8 * s}" stroke-linecap="round"/>`;
    return eye(x - e, false) + eye(x + e, mood === 'wink') + mouth
      + `<ellipse cx="${x - e - 2.6 * s}" cy="${my + .2 * s}" rx="${2.4 * s}" ry="${1.6 * s}" fill="#FF7A8A" opacity=".45"/><ellipse cx="${x + e + 2.6 * s}" cy="${my + .2 * s}" rx="${2.4 * s}" ry="${1.6 * s}" fill="#FF7A8A" opacity=".45"/>`;
  };
  const bg = (id, a, b) => `<defs><radialGradient id="${id}" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient></defs><circle cx="32" cy="32" r="32" fill="url(#${id})"/>`;
  const svg = (inner) => `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${inner}</svg>`;

  const ART = {
    // pancake stack with butter and a syrup drip
    '🥞': (k) => svg(bg(k, '#FFF1D6', '#FFC79A')
      + '<ellipse cx="32" cy="50" rx="21" ry="5" fill="#B9632A" opacity=".25"/>'
      + '<rect x="11" y="40" width="42" height="9" rx="4.5" fill="#E09A45"/><rect x="11" y="40" width="42" height="4" rx="2" fill="#F4BE6A"/>'
      + '<rect x="12" y="31" width="40" height="10" rx="5" fill="#E8A54E"/><rect x="12" y="31" width="40" height="4" rx="2" fill="#F7C978"/>'
      + '<rect x="13" y="22" width="38" height="10" rx="5" fill="#EDB25B"/><rect x="13" y="22" width="38" height="4" rx="2" fill="#FBD88C"/>'
      + '<path d="M18 23c4-3 24-3 28 0 0 3-2 3-3 7-1 3-3 3-3 0 0-2-2-3-4-1-2 2-4 1-5-1-1-2-3-2-5 0-2 2-4 1-4-2-1-2-3-1-4-3z" fill="#9C4A1F"/>'
      + '<rect x="27" y="16" width="10" height="7" rx="2" fill="#FFE27A"/><rect x="28" y="16" width="8" height="2.5" rx="1" fill="#FFF3B8"/>'
      + face(32, 35.5, .78, 'smile')),
    // fried egg, the yolk does the smiling
    '🍳': (k) => svg(bg(k, '#E4F7F3', '#9ED9CF')
      + '<path d="M14 34c-4-9 4-17 12-16 5-6 15-5 18 1 8 0 12 8 9 14 4 6-1 14-9 13-4 6-14 6-18 1-8 1-14-6-12-13z" fill="#fff"/>'
      + '<path d="M14 34c-4-9 4-17 12-16 5-6 15-5 18 1 8 0 12 8 9 14 4 6-1 14-9 13-4 6-14 6-18 1-8 1-14-6-12-13z" fill="none" stroke="#D7EDE9" stroke-width="1.2"/>'
      + '<circle cx="33" cy="33" r="12.5" fill="#FFB52E"/><circle cx="33" cy="33" r="12.5" fill="url(#' + k + 'y)"/>'
      + '<defs><radialGradient id="' + k + 'y" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#FFE07A"/><stop offset="1" stop-color="#FFA41B"/></radialGradient></defs>'
      + '<ellipse cx="28.5" cy="27.5" rx="3.2" ry="2" fill="#fff" opacity=".6"/>'
      + face(33, 32.5, .82, 'grin')),
    // chai in a clay kulhad, steaming
    '☕': (k) => svg(bg(k, '#FFE6EC', '#F7A9BD')
      + '<path d="M26 12c-3 3 3 5 0 8M33 10c-3 3 3 5 0 8M40 12c-3 3 3 5 0 8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>'
      + '<path d="M15 24h34l-4 26a5 5 0 0 1-5 4H24a5 5 0 0 1-5-4z" fill="#C9673A"/><path d="M15 24h34l-.8 5H15.8z" fill="#B0552C"/>'
      + '<ellipse cx="32" cy="24" rx="17" ry="4.2" fill="#D9824E"/><ellipse cx="32" cy="24.6" rx="14" ry="2.8" fill="#C98A4E"/><ellipse cx="29" cy="24" rx="5" ry="1" fill="#E3B07A"/>'
      + face(32, 37.5, .85, 'smile')),
    // croissant
    '🥐': (k) => svg(bg(k, '#F1E9FF', '#C9B4F2')
      + '<path d="M8 40c2-12 12-20 24-20s22 8 24 20c-3 3-7 2-9-1l-4-6-4 9c-2 3-12 3-14 0l-4-9-4 6c-2 3-6 4-9 1z" fill="#E59A3F"/>'
      + '<path d="M20 25l4 15M32 21v20M44 25l-4 15" stroke="#C4762A" stroke-width="2" stroke-linecap="round" fill="none"/>'
      + '<path d="M13 32c4-6 12-10 19-10s15 4 19 10" stroke="#F8C77B" stroke-width="2.2" stroke-linecap="round" fill="none"/>'
      + face(32, 31, .75, 'wink')),
    // waffle
    '🧇': (k) => svg(bg(k, '#E3F8E8', '#A6E0B5')
      + '<rect x="12" y="13" width="40" height="40" rx="11" fill="#E8A54E"/><rect x="12" y="13" width="40" height="40" rx="11" fill="none" stroke="#C9822F" stroke-width="2"/>'
      + '<path d="M22 14v38M32 13v40M42 14v38M13 23h38M12 33h40M13 43h38" stroke="#C9822F" stroke-width="1.6" opacity=".55"/>'
      + '<path d="M38 16c5 0 10 2 12 6-1 4-4 3-5 6-1 2-3 2-3 0 0-2-2-3-3-1-1 2-3 1-3-1z" fill="#FFE27A"/>'
      + face(32, 33.5, .85, 'grin')),
    // donut with pink icing and sprinkles
    '🍩': (k) => svg(bg(k, '#FFF6CC', '#FFDD6E')
      + '<circle cx="32" cy="34" r="20" fill="#D98A3E"/>'
      + '<path d="M12.6 32c0-11 8.6-18 19.4-18s19.4 7 19.4 18c0 3-2 4-3.4 2-1.4-2-3.2-1-3.6 1-.6 3-3.4 3-4 0-.4-2-2.6-2-3.4 0-1 2.6-4.6 2.6-5.6 0-.8-2-3-2-3.6 0-.6 3-3.4 3-4 0-.4-2-2.2-3-3.6-1s-3.4 1-3.6-2z" fill="#FF8FB1"/>'
      + '<ellipse cx="32" cy="26" rx="5.5" ry="3.6" fill="#FFDD6E"/>'
      + '<path d="M19 26l2 2M44 23l1 3M24 19l3 1M38 18l2 2M47 30l-2 2" stroke="#6DD3C8" stroke-width="2" stroke-linecap="round"/><path d="M21 33l3-1M42 30l3 1M30 18l2-1" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'
      + face(32, 41, .72, 'smile')),
    // samosa
    '🥟': (k) => svg(bg(k, '#FFE9DD', '#FFB38F')
      + '<path d="M32 10c3 0 5 2 6.5 4.5l14 25c2.5 4.5-.5 9.5-5.5 9.5h-30c-5 0-8-5-5.5-9.5l14-25C27 12 29 10 32 10z" fill="#E5953F"/>'
      + '<path d="M32 10c3 0 5 2 6.5 4.5l14 25c2.5 4.5-.5 9.5-5.5 9.5h-30c-5 0-8-5-5.5-9.5l14-25C27 12 29 10 32 10z" fill="none" stroke="#C06F24" stroke-width="2"/>'
      + '<path d="M18 46h28" stroke="#C06F24" stroke-width="2" stroke-dasharray="2 3" stroke-linecap="round"/>'
      + '<circle cx="26" cy="22" r="1.1" fill="#C06F24"/><circle cx="38" cy="22" r="1.1" fill="#C06F24"/><circle cx="20" cy="36" r="1.1" fill="#C06F24"/><circle cx="44" cy="36" r="1.1" fill="#C06F24"/>'
      + face(32, 33, .8, 'grin')),
    // cookie
    '🍪': (k) => svg(bg(k, '#E5F1FF', '#A9C8F5')
      + '<circle cx="32" cy="33" r="20" fill="#D99A55"/><circle cx="32" cy="33" r="20" fill="none" stroke="#B7793A" stroke-width="2"/>'
      + '<path d="M47 20a6 6 0 0 0 5 6" stroke="#B7793A" stroke-width="2" fill="none"/>'
      + '<circle cx="21" cy="25" r="2.4" fill="#5A321C"/><circle cx="42" cy="22" r="2" fill="#5A321C"/><circle cx="45" cy="40" r="2.4" fill="#5A321C"/><circle cx="20" cy="42" r="2" fill="#5A321C"/><circle cx="31" cy="47" r="2.2" fill="#5A321C"/>'
      + face(32, 32, .82, 'calm')),
    // teapot
    '🫖': (k) => svg(bg(k, '#E0F5F4', '#93D3D0')
      + '<path d="M47 30c6-2 9 4 4 9" fill="none" stroke="#1E8E8A" stroke-width="3.4" stroke-linecap="round"/>'
      + '<path d="M17 33l-6-5c-1.5-1 0-3 1.5-2l6 4z" fill="#1E8E8A"/>'
      + '<path d="M16 34c0-9 7-15 16-15s16 6 16 15c0 9-6 16-16 16S16 43 16 34z" fill="#2BA9A4"/>'
      + '<path d="M18 29h28" stroke="#fff" stroke-width="1.6" opacity=".55"/><path d="M17 40h30" stroke="#1E8E8A" stroke-width="1.6" opacity=".5"/>'
      + '<ellipse cx="32" cy="19.5" rx="9" ry="3" fill="#1E8E8A"/><circle cx="32" cy="15" r="3" fill="#FFB52E"/>'
      + face(32, 33.5, .85, 'smile')),
    // honey pot
    '🍯': (k) => svg(bg(k, '#FFF0D6', '#FFC36B')
      + '<path d="M18 24h28c4 0 6 4 6 9 0 11-8 19-20 19S12 44 12 33c0-5 2-9 6-9z" fill="#F0A21B"/>'
      + '<path d="M18 24h28c4 0 6 4 6 9 0 11-8 19-20 19S12 44 12 33c0-5 2-9 6-9z" fill="none" stroke="#C9800A" stroke-width="1.8"/>'
      + '<rect x="16" y="17" width="32" height="8" rx="4" fill="#C9800A"/><rect x="21" y="13" width="22" height="6" rx="3" fill="#E7B25A"/>'
      + '<path d="M20 25v4c0 2 3 2 3 0v-2c0-1.5 3-1.5 3 0v5c0 2 3 2 3 0v-7" fill="#FFD25A"/>'
      + '<path d="M44 14l6-5" stroke="#B5865A" stroke-width="2.4" stroke-linecap="round"/>'
      + face(32, 37, .82, 'wink')),
    // an empty seat: a plate, no face
    '🍽️': (k) => svg(bg(k, '#F7F1EA', '#E5D8C8')
      + '<circle cx="32" cy="32" r="17" fill="#fff"/><circle cx="32" cy="32" r="11.5" fill="none" stroke="#E5D8C8" stroke-width="2"/>'
      + '<path d="M10 20v10M8 20v6a2 2 0 0 0 4 0v-6M54 20v20M54 20c-3 2-3 9 0 10" stroke="#B9A894" stroke-width="2" stroke-linecap="round" fill="none"/>'),
  };
  let n = 0;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  root.LimpaAvatars = {
    keys: Object.keys(ART).filter((k) => k !== '🍽️'),
    has: (a) => !!ART[a],
    name: (a) => ({ '🥞': 'Pancake', '🍳': 'Egg', '☕': 'Chai', '🥐': 'Croissant', '🧇': 'Waffle', '🍩': 'Donut', '🥟': 'Samosa', '🍪': 'Cookie', '🫖': 'Teapot', '🍯': 'Honey', '🍽️': 'Plate' }[a] || 'Picture'),
    // every call gets its own gradient ids, so many pictures on one screen never share (and break) a definition
    html: (a) => (ART[a] ? ART[a]('av' + (++n)) : `<span class="ava-emoji">${esc(a || '🙂')}</span>`),
  };
})(typeof window !== 'undefined' ? window : globalThis);
