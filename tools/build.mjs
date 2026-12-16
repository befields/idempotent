// Builds idempotent.html from src/: inlines the fonts, the art, the logos, the QR encoder and the game.
// It also writes idempotent-open.html, the general edition: the same game with no Red Hat or product
// logos and no Red Hat wording in the game's own branding. Facts that name Red Hat products stay.
// No dependencies. Run: node tools/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => readFileSync(join(root, 'src', f), 'utf8');
const LOOKS = { diorama: 'b-diorama', hall: 'a-hall', control: 'c-control' };

let art = ':root {\n';
for (const [look, file] of Object.entries(LOOKS)) {
  for (const [theme, suffix] of [['dark', ''], ['light', '-light']]) {
    const b64 = readFileSync(join(root, 'src', 'art', `${file}${suffix}.webp`)).toString('base64');
    art += `  --art-${look}-${theme}: url(data:image/webp;base64,${b64});\n`;
  }
}
art += '}\n';
for (const look of Object.keys(LOOKS)) for (const theme of ['dark', 'light']) {
  art += `[data-look=${look}]${theme === 'light' ? '[data-theme=light]' : ''} #art .layer { --art: var(--art-${look}-${theme}); }\n`;
}

const redhat = src('shell.html')
  .replace('/*@FONTS@*/', () => src('fonts.css'))
  .replace('/*@ART@*/', () => art)
  .replace('/*@STYLE@*/', () => src('style.css'))
  .replace('/*@LOGOS@*/', () => src('logos.json'))
  .replace('/*@QR@*/', () => src('qr.js'))
  .replace('/*@GAME@*/', () => src('game.js'));

// The general edition: every change must match exactly once.
const once = (s, a, b) => {
  if (s.split(a).length !== 2) throw new Error(`general edition: expected one match for ${a.slice(0, 60)}`);
  return s.replace(a, () => b);
};
let open = once(redhat, `const LOGOS = ${src('logos.json').trim()};`, 'const LOGOS = {};');
open = once(open, 'Idempotent: a Red Hat Ansible automation puzzle game.', 'Idempotent: an Ansible automation puzzle game.');
open = open.replace(/^function logo\(k, cls, alt\) \{.*$/m, "function logo() { return document.createElement('span'); } // general edition: no logos");
if (/svg\+xml/.test(open)) throw new Error('general edition: an embedded SVG logo is still present');

for (const [file, out] of [['idempotent.html', redhat], ['idempotent-open.html', open]]) {
  if (/@(FONTS|ART|STYLE|LOGOS|QR|GAME)@/.test(out)) throw new Error('a placeholder was not filled');
  if (/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/.test(out)) throw new Error('network API found: the game must stay offline');
  writeFileSync(join(root, file), out);
  console.log(`${file}: ${(out.length / 1024 / 1024).toFixed(2)} MB`);
}
