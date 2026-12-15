#!/usr/bin/env node
// Makes the Claude preview of the game (https://claude.ai/artifact/3GCRtJhYkp8ArtqYMycgYF) from the current site files.
// The preview can't reach other servers, so accounts and online rooms are off there, and tapping an online button says
// where the full game is. Publish the folder's index.html to that link with every other file in it as a supporting file.
//   node tools/build-preview.js <folder>
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.resolve(process.argv[2] || 'preview');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'js'), { recursive: true });
for (const f of ['index.html', 'privacy.html', 'terms.html', 'css', 'fonts', 'icons']) fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
for (const f of fs.readdirSync(path.join(root, 'js'))) if (f.endsWith('.js')) fs.copyFileSync(path.join(root, 'js', f), path.join(out, 'js', f));
for (const f of fs.readdirSync(path.join(out, 'fonts'))) if (f.endsWith('.txt')) fs.rmSync(path.join(out, 'fonts', f));
const mail = (/supportEmail:\s*'([^']*)'/.exec(fs.readFileSync(path.join(root, 'js', 'config.js'), 'utf8')) || [])[1] || '';
fs.writeFileSync(path.join(out, 'js', 'config.js'), `// The Claude preview: accounts and online rooms are off here (the preview can't reach other servers). Full game: raghavsamodia1.github.io/limpa
window.LIMPA_VERSION = '1.0.0';
window.LIMPA_CONFIG = { supabaseUrl: '', supabaseKey: '', supportEmail: '${mail}', relayUrl: '' };
`);
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
html = html.replace("<title>Limpa's Breakfast</title>", `<title>Limpa's Breakfast</title>
<meta name="claude:search" content="Limpa's Breakfast, a 2v2 team card game in the rummy family played with two decks and Jokers. Play on one phone against Easy, Smart or Expert computer players, or pass the phone between friends; build runs and sets, claim your team's extra deck and go out. Warm morning colours, drawn cards and a tilted table. Preview build: online rooms and accounts are in the full game.">`);
html = html.replace('</body>', `<script>
/* Claude preview only: online rooms and accounts need other servers, which the preview can't reach. */
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-act="createRoom"],[data-act="join"],[data-act="install"]');
  if (!b) return;
  e.stopPropagation(); e.preventDefault();
  var L = window.__limpa; if (L && L.toast) L.toast('Online rooms and Add to home screen are in the full game: raghavsamodia1.github.io/limpa');
}, true);
</script>
</body>`);
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('preview ready in ' + out);
