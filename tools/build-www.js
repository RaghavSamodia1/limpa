#!/usr/bin/env node
// Copies the game's site files into www/, the folder the App Store and Play Store apps are built from (capacitor.config.json).
// The same list as the web site (.github/workflows/pages.yml). Run before `npx cap sync`:  node tools/build-www.js
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'www');
const FILES = ['index.html', 'privacy.html', 'terms.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'fonts', 'icons'];
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
for (const f of FILES) fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
fs.rmSync(path.join(out, 'icons', 'og.jpg'), { force: true });   // the site's link-preview banner: the apps don't need it
const cfg = fs.readFileSync(path.join(root, 'js', 'config.js'), 'utf8');
const warn = [];
if (/supabaseUrl:\s*''/.test(cfg)) warn.push('js/config.js has no supabaseUrl: accounts, ratings and friends are off in this build.');
if (/supportEmail:\s*''/.test(cfg)) warn.push('js/config.js has no supportEmail: the privacy policy and store listing need one.');
console.log('www/ ready' + (warn.length ? '\n  ! ' + warn.join('\n  ! ') : ''));
