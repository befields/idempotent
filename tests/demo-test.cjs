// Attract mode: ?demo=1 plays real puzzles by itself, shows a label, saves nothing, makes no sound and loops;
// a key or a click ends it and only goes back to the title; the idle demo starts after 20 s unless motion is paused.
const { ok, launch, open, clean, done } = require('./lib.cjs');
const KEY = 'idempotent-v1';
const kind = (p) => p.evaluate(() => (cardOpen() ? document.querySelector('#screen').dataset.kind : 'none'));
(async () => {
  const b = await launch();
  try {
    // ?demo=1 with sound on: a whole demo run, then the loop starts again
    const seed = { motion: 'paused', music: true, sfx: true, coached: true, mode: 'easy', stars: { 'w1-1': [true, false, false] } };
    const p = await open(b, { query: '?demo=1', store: seed });
    const before = await p.evaluate((k) => localStorage.getItem(k), KEY);
    await p.waitForFunction(() => DEMO.on && S.level, { timeout: 5000 });
    ok(true, '?demo=1 starts the demo within a few seconds');
    await p.waitForFunction(() => S.play.length > 0, { timeout: 10000 });
    ok(true, 'the demo plays: it adds tasks to the play');
    const tag = await p.$eval('#demoTag', (e) => ({ shown: !e.hidden && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0, text: e.textContent }));
    ok(tag.shown && tag.text === 'DEMO · press any key', `the DEMO label shows ${JSON.stringify(tag)}`);
    await p.waitForFunction(() => /changed=0\. Gold\./.test(document.querySelector('#card h2')?.textContent || ''), { timeout: 30000 });
    ok(await p.evaluate(() => L().id === 'w1-4' && S.play.map((t) => t.m).join() === 'dnf,lineinfile,service' && S.play[2].enabled === true), 'puzzle 1: the demo builds a right play (dnf, lineinfile, service enabled at boot) and earns the gold');
    await p.waitForFunction(() => L() && L().id === 'w2-3' && /Gold\./.test(document.querySelector('#card h2')?.textContent || ''), { timeout: 30000 });
    ok(await p.evaluate(() => S.play.length === 1 && S.play[0].notify === 'Restart app'), 'puzzle 2: the demo restarts nginx with a handler and earns the gold');
    await p.waitForFunction(() => !DEMO.on, { timeout: 15000 });
    ok(await kind(p) === 'title', 'after the demo the game is back on the title screen');
    ok(await p.evaluate((s) => JSON.stringify(store.stars) === JSON.stringify(s.stars) && store.mode === 'easy', seed), 'the demo’s stars and expert mode are put back: they never reach the player’s settings');
    const runs = await p.evaluate(() => DEMO.run);
    await p.waitForFunction((r) => DEMO.on && DEMO.run > r, { timeout: 5000 }, runs);
    ok(true, '?demo=1 loops: the demo starts again after a short stay on the title');
    ok(await p.evaluate((k) => localStorage.getItem(k), KEY) === before, 'the demo left localStorage exactly as it was');
    ok(await p.evaluate(() => ac === null), 'the demo made no sound (no audio context was ever created)');
    // a key ends it, back to the title, and the key does nothing else
    await p.keyboard.press('Enter');
    ok(await p.evaluate(() => !DEMO.on && !S.level), 'a key press ends the demo');
    await new Promise((r) => setTimeout(r, 500));
    ok(await kind(p) === 'title' && await p.evaluate(() => !S.level), 'the key only goes back to the title: it doesn’t also press a button');
    ok(await p.$eval('#demoTag', (e) => e.hidden), 'the label is gone');
    await new Promise((r) => setTimeout(r, 2600));
    ok(await p.evaluate(() => !DEMO.on), 'after a key press the loop stops, so a player can play');
    ok(await p.evaluate((k) => localStorage.getItem(k), KEY) === before, 'storage is still unchanged after the key press');
    clean(p, 'demo=1');
    await p.close();

    // a click ends it, and the click doesn't land on the title's buttons
    const c = await open(b, { query: '?demo=1&label=0' });
    await c.waitForFunction(() => DEMO.on && S.level, { timeout: 5000 });
    ok(await c.$eval('#demoTag', (e) => e.hidden), '&label=0 hides the label for clean captures');
    const play = await c.evaluate(() => { const r = [...document.querySelectorAll('#card button')].find((x) => x.textContent === 'Start').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await c.mouse.click(play[0], play[1]);
    ok(await c.evaluate(() => !DEMO.on), 'a click ends the demo');
    await new Promise((r) => setTimeout(r, 500));
    ok(await kind(c) === 'title' && await c.evaluate(() => !S.level), 'the click only goes back to the title');
    clean(c, 'click');
    await c.close();

    // the idle demo: 20 s on the title with motion on; never with Pause motion
    const m = await open(b, { store: { motion: 'on' } });
    ok(await m.evaluate(() => !DEMO.on), 'no demo straight away without ?demo=1');
    await m.evaluate(() => { DEMO.lastInput = DEMO.titleAt = Date.now() - 19000; });
    await new Promise((r) => setTimeout(r, 400));
    ok(await m.evaluate(() => !DEMO.on), 'no demo before 20 s idle');
    await m.waitForFunction(() => DEMO.on, { timeout: 3000 });
    ok(true, 'after 20 s idle on the title the demo starts by itself');
    await m.keyboard.press('Escape');
    ok(await m.evaluate(() => !DEMO.on) && await kind(m) === 'title', 'Escape ends the idle demo too');
    clean(m, 'idle');
    await m.close();
    const q = await open(b, { store: { motion: 'paused' } });
    await q.evaluate(() => { DEMO.lastInput = DEMO.titleAt = Date.now() - 60000; });
    await new Promise((r) => setTimeout(r, 1000));
    ok(await q.evaluate(() => !DEMO.on), 'with Pause motion on, the idle demo doesn’t start by itself');
    await q.close();
    const r = await b.newPage();
    await r.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await r.goto('file://' + require('./lib.cjs').FILE);
    await r.evaluate(() => { DEMO.lastInput = DEMO.titleAt = Date.now() - 60000; });
    await new Promise((res) => setTimeout(res, 1000));
    ok(await r.evaluate(() => !DEMO.on), 'with prefers-reduced-motion, the idle demo doesn’t start by itself');
    await r.close();
  } finally { await b.close(); done(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
