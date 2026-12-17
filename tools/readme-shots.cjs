// Captures the four README screenshots from the built game in headless Chrome:
// title, gameplay, learning (a run's why card) and results (World 1's end screen).
// Usage: node tools/readme-shots.cjs [out-dir]   (PNG files; then, for each one,
//   magick out/<name>.png -resize 1280x -strip -quality 82 docs/screenshots/<name>.webp)
// IDEM_FILE picks another copy of the game; CHROME_PATH another Chrome.
const fs = require('fs');
const path = require('path');
const { launch, open } = require('../tests/lib.cjs');

const OUT = path.resolve(process.argv[2] || 'shots');
const size = { w: 1280, h: 800 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (p, name) => { await wait(1200); await p.screenshot({ path: path.join(OUT, name + '.png') }); console.log('wrote ' + name + '.png'); };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await launch();
  try {
    // 1. the title screen, as a new player sees it (Easy is the default)
    let p = await open(b, { ...size, store: { mode: 'easy', coached: false } });
    await shot(p, 'title');
    await p.close();

    // 2. gameplay: a World 2 puzzle in Easy, ready to edit: the desired state, the fleet, the play and its YAML
    p = await open(b, { ...size, store: { mode: 'easy' } });
    await p.evaluate(() => { store.stars = {}; startLevel('w2-3'); hideCard(); });
    await shot(p, 'gameplay');
    await p.close();

    // 3. learning: the first puzzle in Easy starts with shell, so the second run changes things again and the card says why
    p = await open(b, { ...size, store: { mode: 'easy' } });
    await p.evaluate(async () => { store.stars = {}; startLevel('w1-1'); hideCard(); await runPlay(); });
    await shot(p, 'learning');
    await p.close();

    // 4. results: World 1 finished, its check answered, then the world's end screen
    p = await open(b, { ...size, store: { mode: 'easy' } });
    await p.evaluate(async () => {
      SESSION.misses = []; store.stars = {}; startLevel('w1-5'); hideCard(); S.play = EASY['w1-5'].sol.map(([t]) => ({ ...t })); render(); await runPlay();
      [...document.querySelectorAll('#card button')].find((x) => /^Finish/.test(x.textContent)).click();
      for (let i = 0; i < 10 && document.querySelector('#screen').dataset.kind === 'check'; i++) { const o = document.querySelector('#card .opt-a'); if (o) answer(CHECKQ[CHK.cur.id].a); else nextQuestion(); }
    });
    await shot(p, 'results');
    await p.close();
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
