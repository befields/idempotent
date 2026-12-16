// Every screen size in the matrix, in one theme (dark or light, from argv): nothing sideways, Run reachable,
// targets at least 44 px, no text under 12 px, cards fit. Screenshots go to shots/ (git-ignored).
const fs = require('fs'); const path = require('path');
const { ok, launch, open, clean, done } = require('./lib.cjs');
const theme = process.argv[2] || 'dark';
const SIZES = [[390, 844], [844, 390], [768, 1024], [1024, 768], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440]];
const LOOKS = ['diorama', 'hall', 'control'];
const OUT = path.join(__dirname, '..', 'shots'); fs.mkdirSync(OUT, { recursive: true });
const MEASURE = () => {
  const W = innerWidth, bad = [], small = [], tiny = [];
  for (const e of document.querySelectorAll('#main *, #hud *, .picker *')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if (r.right > W + 1 || r.left < -1) bad.push(e.className || e.tagName);
    if (e.matches('button') && (e.offsetParent || e.closest('.picker')) && (r.width < 44 || r.height < 44)) small.push(`${e.className}:${Math.round(r.width)}x${Math.round(r.height)}`);
    const fs = parseFloat(getComputedStyle(e).fontSize);
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && fs < 12) tiny.push(`${e.className || e.tagName}:${fs}`);
  }
  const run = document.querySelector('#runB').getBoundingClientRect();
  return { sw: document.documentElement.scrollWidth, W, bad: [...new Set(bad)], small: [...new Set(small)], tiny: [...new Set(tiny)], run: { top: run.top, bottom: run.bottom }, H: innerHeight };
};
(async () => {
  const b = await launch();
  try {
    for (const mode of ['easy', 'expert']) for (const [w, h] of SIZES) {
      const look = LOOKS[SIZES.findIndex((s) => s[0] === w && s[1] === h) % 3];
      const p = await open(b, { w, h, store: { theme, look, lookPinned: true, mode } });
      const tag = `${w}x${h} ${theme} ${look} ${mode}`;
      const fitCard = await p.evaluate(() => { const r = document.querySelector('#card').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1; });
      ok(fitCard, `${tag}: the title card fits the screen`);
      await p.screenshot({ path: path.join(OUT, `${w}x${h}-${theme}-${mode}-title.png`) });
      await p.evaluate(() => { startLevel('w1-5'); hideCard(); addTask('dnf'); addTask('dnf'); addTask('lineinfile'); addTask('service'); addTask('user'); window.scrollTo(0, 0); document.activeElement.blur(); });
      const m = await p.evaluate(MEASURE);
      ok(m.sw <= m.W && m.bad.length === 0, `${tag}: nothing runs off the side ${m.bad.join(' ')}`);
      ok(m.small.length === 0, `${tag}: every button is at least 44x44 ${m.small.join(' ')}`);
      ok(m.tiny.length === 0, `${tag}: no text under 12 px ${m.tiny.join(' ')}`);
      const runVisible = (m.run.top >= 0 && m.run.bottom <= m.H + 1) || await p.evaluate(() => { const e = document.querySelector('#runB'); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; });
      ok(runVisible, `${tag}: the Run button is on screen (or one scroll away)`);
      if (w <= 600 || h <= 520) ok(m.run.top >= 0 && m.run.bottom <= m.H + 1, `${tag}: on a phone the Run bar stays on screen`);
      await p.screenshot({ path: path.join(OUT, `${w}x${h}-${theme}-${mode}-board.png`) });
      await p.evaluate(async () => { await runPlay(); });
      const fitEnd = await p.evaluate(() => { const r = document.querySelector('#card').getBoundingClientRect(); const c = document.querySelector('#card'); return r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && c.scrollWidth <= c.clientWidth + 1; });
      ok(fitEnd, `${tag}: the result card fits (it scrolls inside if tall)`);
      await p.screenshot({ path: path.join(OUT, `${w}x${h}-${theme}-${mode}-end.png`) });
      // World 2 with an open value picker, and the World 3 job template with twelve hosts
      for (const [lvl, setup] of [['w2-5', () => { startLevel('w2-5'); hideCard(); addTask('dnf'); addTask('lineinfile'); window.scrollTo(0, 0); }], ['w3-5', () => { store.lookPinned = true; startLevel('w3-5'); hideCard(); window.scrollTo(0, 0); }]]) {
        await p.evaluate(setup);
        const sel = lvl === 'w2-5' ? '#tasks .task:nth-last-child(2) button.pv' : '#jt [data-f="playbook"]';
        await p.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), sel);
        await p.click(sel);
        const pk = await p.evaluate(() => { const e = document.querySelector('.picker'); if (!e) return null; const r = e.getBoundingClientRect(); return { fit: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1, n: e.querySelectorAll('[role=option]').length }; });
        ok(pk && pk.fit && pk.n >= 2, `${tag} ${lvl}: the value picker opens fully on screen with every choice`);
        const m2 = await p.evaluate(MEASURE);
        ok(m2.sw <= m2.W && m2.bad.length === 0, `${tag} ${lvl}: nothing runs off the side ${m2.bad.join(' ')}`);
        ok(m2.small.length === 0, `${tag} ${lvl}: every button is at least 44x44 ${m2.small.join(' ')}`);
        ok(m2.tiny.length === 0, `${tag} ${lvl}: no text under 12 px ${m2.tiny.join(' ')}`);
        await p.screenshot({ path: path.join(OUT, `${w}x${h}-${theme}-${mode}-${lvl}.png`) });
        await p.keyboard.press('Escape');
        ok(await p.evaluate(() => !document.querySelector('.picker')), `${tag} ${lvl}: Esc closes the picker`);
      }
      clean(p, tag); await p.close();
    }
  } finally { await b.close(); done(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
