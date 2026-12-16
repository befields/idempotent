// Builds idempotent.html from src/: inlines the fonts, the art, the logos, the QR encoder and the game.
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

const out = src('shell.html')
  .replace('/*@FONTS@*/', () => src('fonts.css'))
  .replace('/*@ART@*/', () => art)
  .replace('/*@STYLE@*/', () => src('style.css'))
  .replace('/*@LOGOS@*/', () => src('logos.json'))
  .replace('/*@QR@*/', () => src('qr.js'))
  .replace('/*@GAME@*/', () => src('game.js'));

if (/@(FONTS|ART|STYLE|LOGOS|QR|GAME)@/.test(out)) throw new Error('a placeholder was not filled');
if (/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/.test(out)) throw new Error('network API found: the game must stay offline');
writeFileSync(join(root, 'idempotent.html'), out);
console.log(`idempotent.html: ${(out.length / 1024 / 1024).toFixed(2)} MB`);
