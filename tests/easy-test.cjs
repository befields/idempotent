// Easy mode (the default): every puzzle starts almost done with a real job to do, its fix earns three stars,
// Show me reaches a working play, plain words in tiles, tasks and the picker, the warm-up, and booth uses Easy.
const { ok, launch, open, clean, done } = require('./lib.cjs');
(async () => {
  const b = await launch();
  try {
    const p = await open(b, { store: { mode: 'easy' } });
    ok(await p.$eval('#card .modes .sec[aria-pressed=true]', (e) => e.textContent) === 'Easy', 'Easy mode is the default, shown on the title card');
    const ids = await p.evaluate(() => Object.keys(EASY));
    ok(ids.length === 16 && await p.evaluate(() => ALL_LEVELS.every((l) => EASY[l.id])), 'every puzzle (and the warm-up) has an Easy version');
    const solve = (id, how) => p.evaluate(async (id, how) => {
      store.stars = {}; startLevel(id); hideCard(); const ez = L().easy;
      if (how === 'fix') {
        if (L().aap) { if (L().checkFirst) { Object.assign(S.jt, ez.solJt, { job_type: 'Check' }); await runJob(); hideCard(); S.jt.job_type = 'Run'; } else Object.assign(S.jt, ez.solJt); }
        else { S.play = ez.sol.map(([t]) => ({ ...t })); if (ez.solHosts) S.playHosts = ez.solHosts[0]; render(); }
      }
      const start = L().aap ? null : S.play.length;
      if (L().aap) { if (L().jt.every((k) => S.jt[k] != null)) await runJob(); } else await runPlay();
      return { stars: store.stars[id] || [false, false, false], start };
    }, id, how);
    for (const id of ids) {
      const asIs = await solve(id, 'as-is');
      if (id === 'w1-0') ok(asIs.stars.every(Boolean), 'w1-0: the warm-up play earns three stars just by pressing Run');
      else if (id.startsWith('w3')) ok(!asIs.stars.every(Boolean), `${id}: the starting job template misses a star (there is a real job to do)`);
      else if (await p.evaluate((id) => !!EASY[id].keyMistake, id)) ok(asIs.stars[0] && !asIs.stars[2], `${id}: the starting play uses shell: it reaches the desired state, but the second run changes something (the key mistake stays in Easy)`);
      else ok(!asIs.stars.every(Boolean), `${id}: the starting play is not finished yet (there is a real job to do)`);
      ok((await solve(id, 'fix')).stars.every(Boolean), `${id}: doing the job earns all three stars`);
    }
    // Show me: after two misses it fills in, step by step, a play that works
    for (const id of ids.filter((x) => x !== 'w1-0' && x !== 'w3-3')) {
      const r = await p.evaluate(async (id) => {
        store.stars = {}; startLevel(id); hideCard();
        const before = canShowMe(); S.misses = 2; render(); const btnShown = !!document.querySelector('#showB');
        for (let i = 0; i < 12; i++) { showMe(); const t = document.querySelector('#card h2').textContent; hideCard(); if (t === 'Run' || t === 'Launch') break; }
        if (L().aap) await runJob(); else await runPlay();
        return { before, btnShown, stars: store.stars[id] || [false, false, false] };
      }, id);
      ok(!r.before && r.btnShown && r.stars[0] && !r.stars[1] && r.stars[2], `${id}: Show me appears after two misses, reaches the desired state, and costs only the middle star`);
    }
    const sm = await p.evaluate(async () => { store.stars = {}; startLevel('w3-3'); hideCard(); S.misses = 2; showMe(); const a = S.jt.job_type; hideCard(); await runJob(); hideCard(); showMe(); const c = S.jt.job_type; hideCard(); await runJob(); return [a, c, store.stars['w3-3']]; });
    ok(sm[0] === 'Check' && sm[1] === 'Run' && sm[2][0] && sm[2][2], 'w3-3: Show me sets a dry run first, then Run');
    // misses really count: two failed runs show the button
    const miss = await p.evaluate(async () => { startLevel('w1-2'); hideCard(); await runPlay(); hideCard(); backToEdit(); const one = !!document.querySelector('#showB'); await runPlay(); hideCard(); backToEdit(); return [one, !!document.querySelector('#showB'), [...document.querySelectorAll('#card button, #main button')].some((x) => x.textContent === 'Show me')]; });
    ok(!miss[0] && miss[1], 'Show me stays hidden after one miss and appears after the second');
    // plain words
    const pw = await p.evaluate(() => { startLevel('w1-3'); hideCard(); return { tile: document.querySelector('#tray .tile[data-m=service] b').textContent, sub: document.querySelector('#tray .tile[data-m=service] small').textContent, task: document.querySelector('#tasks .plainT').textContent, todo: document.querySelector('.play .todo').textContent }; });
    ok(pw.tile === '＋ Start or stop a service' && pw.sub === 'service', 'tiles say what they do in plain words, with the module name underneath');
    ok(pw.task === 'Install nginx' && /^Your job: /.test(pw.todo), 'each task has a plain title, and the board says what your job is');
    await p.click('#tasks [data-i="0"] .pv:nth-child(2)');
    ok(await p.$$eval('.picker .opt .hint', (h) => h.map((x) => x.textContent).join()) === 'install it,remove it', 'the picker explains each value in plain words');
    await p.keyboard.press('Escape');
    // warm-up only in Easy; Expert hides it and empties the plays
    const lists = await p.evaluate(() => { const easy = levelsOf(WORLDS[0]).map((l) => l.id); store.mode = 'expert'; const exp = levelsOf(WORLDS[0]).map((l) => l.id); startLevel('w1-2'); hideCard(); const play = S.play.length; const tile = document.querySelector('#tray .tile b').textContent; store.mode = 'easy'; return { easy, exp, play, tile }; });
    ok(lists.easy[0] === 'w1-0' && lists.easy.length === 6 && lists.exp.length === 5 && !lists.exp.includes('w1-0'), 'the warm-up shows in Easy mode only');
    ok(lists.play === 0 && lists.tile === '＋ dnf', 'Expert mode starts with an empty play and module names');
    const next = await p.evaluate(async () => { store.stars = {}; startLevel('w1-0'); hideCard(); await runPlay(); document.querySelector('#card .cta').click(); return document.querySelector('#card h2').textContent; });
    ok(next === 'First play', 'after the warm-up, Next puzzle opens First play');
    await p.evaluate(() => { startLevel('w1-3'); hideCard(); setMode('expert'); });
    await p.waitForFunction(() => L().id === 'w1-3' && S.play.length === 0 && !L().easy, { timeout: 5000 });
    await p.evaluate(() => { hideCard(); setMode('easy'); });
    await p.waitForFunction(() => L().easy && S.play.length === 2, { timeout: 5000 });
    ok(true, 'switching mode during a puzzle restarts it in the new mode');
    clean(p, 'easy');
    const q = await open(b, { query: '?booth', store: { mode: 'expert' } });
    ok(await q.evaluate(() => { boothStart(); return isEasy() && S.play.length === 1 && S.play[0].m === 'shell'; }), 'booth mode always uses Easy (and starts with the shell play), even if Expert was chosen');
    clean(q, 'easy booth');
  } finally { await b.close(); done(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
