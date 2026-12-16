// The Arcade learning standard: says what you'll learn, the key mistake survives Easy and booth mode,
// the YAML is visible, on-screen prompts alone don't win, every miss teaches and comes back,
// check mode is honest, and the end screen teaches after a win, a loss or a quit.
const fs = require('fs'); const path = require('path');
const { ok, launch, open, clean, done } = require('./lib.cjs');
const kind = (p) => p.evaluate(() => cardOpen() && document.querySelector('#screen').dataset.kind);
const text = (p) => p.evaluate(() => document.querySelector('#card').textContent);
(async () => {
  const b = await launch();
  try {
    // ---------- says what you'll learn ----------
    const p = await open(b, { store: { mode: 'easy' } });
    ok(await p.$$eval('#card .learn li', (l) => l.length) === 3 && /You’ll learn/.test(await text(p)), 'the title card says in three lines what you’ll learn');
    const W = await p.evaluate(() => WORLDS.map((w) => ({ learn: w.learn.length, canNow: w.canNow.length })));
    ok(W.every((w) => w.learn >= 2 && w.learn <= 3 && w.canNow >= 2 && w.canNow <= 3), 'every world has two or three objectives and two or three “You can now…” lines');
    ok(await p.evaluate(() => { levelSelect(WORLDS[1]); return [...document.querySelectorAll('#card .learn li')].map((l) => l.textContent).join('|') === WORLDS[1].learn.join('|'); }), 'each world card shows its objectives');
    ok(await p.evaluate(() => ALL_LEVELS.every((l) => { startLevel(l.id); const t = document.querySelector('#card .lv-learn'); return l.learn && t && t.textContent.includes(l.learn); })), 'every puzzle’s opening card says what you’ll learn in it');
    const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8').split('## 🎓 What you\'ll learn')[1].split('\n## ')[0];
    const lines = await p.evaluate(() => [...YOU_LEARN, ...WORLDS.flatMap((w) => w.learn)]);
    ok(lines.every((l) => readme.includes(l)), 'the README “What you’ll learn” lists the same lines as the game');

    // ---------- Easy keeps the key mistake; the why stays until the player moves on ----------
    const w11 = await p.evaluate(async () => {
      store.stars = {}; startLevel('w1-1'); hideCard(); await runPlay();
      const log = document.querySelector('#out').innerText.split('Run it again')[1] || '';
      return { stars: store.stars['w1-1'], log, why: document.querySelector('#card .why-line').textContent, facts: document.querySelectorAll('#card .facts li').length, kind: document.querySelector('#screen').dataset.kind };
    });
    ok(w11.stars[0] && !w11.stars[2] && /web2\s+: ok=\d+\s+changed=1/.test(w11.log), 'Easy w1-1 starts with shell: the second run visibly changes web2, which already had nginx');
    ok(/shell: dnf -y install nginx/.test(w11.why) && /dnf module/.test(w11.why), 'the why line names the shell task and the module to use instead');
    await new Promise((r) => setTimeout(r, 5200));
    ok(await kind(p) === 'other' && await p.evaluate(() => S.phase === 'done' && !!document.querySelector('#card .why-line')), 'the why card is still there after five seconds: it waits for the player');
    const w14 = await p.evaluate(async () => { store.stars = {}; startLevel('w1-4'); hideCard(); await runPlay(); return { stars: store.stars['w1-4'], why: document.querySelector('#card .why-line').textContent, note: document.querySelector('#card .note')?.textContent || '' }; });
    ok(w14.stars[0] && !w14.stars[2] && /echo >> really added a second copy/.test(w14.why) && /lineinfile/.test(w14.why), 'Easy w1-4 starts with echo >>: the second run adds a duplicate line and the why says use lineinfile');
    ok(/Simplification/.test(w14.note) && /handler/.test(w14.note), 'w1-4 says on its card that skipping the restart is a simplification');

    // ---------- the YAML is open by default and shows each pick ----------
    const y = await p.evaluate(() => {
      startLevel('w1-3'); hideCard(); const open = document.querySelector('details.yamlbox').open;
      const btn = [...document.querySelectorAll('#tasks [data-i="1"] button.pv')].find((x) => x.textContent.startsWith('enabled:')); btn.click();
      [...document.querySelectorAll('.picker .opt')].find((o) => o.textContent.includes('true')).click();
      return { open, hl: [...document.querySelectorAll('#yaml .hl')].map((x) => x.textContent) };
    });
    ok(y.open, 'the YAML panel is open by default');
    ok(y.hl.length === 1 && /enabled: true/.test(y.hl[0]), 'the setting just picked is highlighted in the YAML');

    // ---------- on-screen prompts alone don't win ----------
    const leaks = await p.evaluate(() => {
      const out = [];
      for (const [id, ez] of Object.entries(EASY)) {
        if (id === 'w1-0') continue;
        const todo = ez.todo; const start = ez.start || [];
        if (ez.sol) for (const [st] of ez.sol) {
          if (start.some((t) => t.m === st.m && Object.keys(st).every((k) => (t[k] ?? null) === (st[k] ?? null)))) continue;
          if (!start.some((t) => t.m === st.m) && (todo.includes(PLAIN[st.m]) || todo.includes(`＋ ${st.m}`))) out.push(`${id}: names the tile ${st.m}`);
          for (const [k, v] of Object.entries(st)) if (k !== 'm' && v != null && todo.includes(`${k}: ${v}`)) out.push(`${id}: says ${k}: ${v}`);
        }
        if (ez.solHosts && ez.solHosts[0] !== ez.hosts && todo.includes(`hosts: ${ez.solHosts[0]}`)) out.push(`${id}: says hosts: ${ez.solHosts[0]}`);
        if (ez.solJt) for (const [k, v] of Object.entries(ez.solJt)) if ((ez.jt || {})[k] !== v && (todo.includes(v) || todo.includes(`${JT[k].label}: ${v}`))) out.push(`${id}: names ${JT[k].label} ${v}`);
      }
      return out;
    });
    ok(leaks.length === 0, `no Easy “Your job” box names the fix: it states the problem ${leaks.join('; ')}`);
    const q = await open(b, { query: '?booth', store: { coached: false } });
    const bot = await q.evaluate(async () => {
      // a player who only presses what the screen points at: the coach highlight, Run, and the card's main button
      boothStart(); const res = {};
      for (const id of ['w1-1', 'w1-2', 'w1-4']) {
        for (let n = 0; n < 8 && L().id === id; n++) {
          if (cardOpen()) { const c = document.querySelector('#card .cta'); if (/Start|Edit the play/.test(c.textContent)) c.click(); else break; continue; }
          const m = document.querySelector('button.coach:not([disabled])'); if (m) { if (m.id === 'runB') await runPlay(); else m.click(); continue; }
          const r = document.querySelector('#runB'); if (r && !r.disabled) await runPlay(); else break;
        }
        res[id] = store.stars[id] || [false, false, false];
        hideCard(); boothNext();
      }
      return res;
    });
    ok(!bot['w1-1'][2] && !bot['w1-4'][2], 'following only the on-screen prompts in booth mode never earns the gold on the shell puzzles');
    const firstBot = await p.evaluate(() => Object.fromEntries(Object.entries(WORLD_CHECK).map(([w, ids]) => [w, ids.filter((id) => CHECKQ[id].a === 0).length])));
    ok(Object.values(firstBot).every((n) => n < 3), 'always picking the first answer fails part of every world check');
    ok(await p.evaluate(() => Object.values(CHECKQ).every((qd) => new Set(qd.opts.map((o) => Math.round(o.length / 40))).size >= 1 && qd.opts.length === 3 && qd.a >= 0 && qd.a < 3)), 'every check question has three answers');
    const look = await p.evaluate(() => { runCheck(['w1-idem'], 'Test', () => {}); document.activeElement.blur(); const bs = [...document.querySelectorAll('#card .opt-a')]; const st = bs.map((x) => { const c = getComputedStyle(x); return [x.className, c.backgroundColor, c.color, c.borderColor, c.fontWeight].join(); }); return new Set(st).size; });
    ok(look === 1, 'check answers all look the same: no colour gives the answer away');

    // ---------- missed questions come back ----------
    const back = await p.evaluate(() => {
      let ended = false; runCheck(['w1-idem', 'w1-recap'], 'Test', () => { ended = true; });
      answer((CHECKQ['w1-idem'].a + 1) % 3); const why = document.querySelector('#card').textContent; nextQuestion();
      answer(CHECKQ['w1-recap'].a); nextQuestion();
      const again = CHK.cur && CHK.cur.id === 'w1-idem' && CHK.cur.second && /second try/.test(document.querySelector('#card .kicker').textContent);
      answer(CHECKQ['w1-idem'].a); nextQuestion();
      return { why, again, ended };
    });
    ok(/Right answer:/.test(back.why) && /appends another copy/.test(back.why) && /comes back/.test(back.why), 'a wrong answer shows the right one and why, and says it will come back');
    ok(back.again && back.ended, 'the missed question comes back for a second try before the check ends');
    const cross = await p.evaluate(async () => {
      SESSION.misses = []; store.mode = 'expert'; startLevel('w2-5'); hideCard(); S.playHosts = 'all';
      for (const [m, o] of [['dnf', {}], ['shell', { cmd: 'dnf -y remove telnet' }], ['lineinfile', { notify: 'Restart app' }], ['service', { enabled: true }]]) { addTask(m); Object.assign(S.play.at(-1), o); }
      render(); await runPlay(); store.mode = 'easy';
      return checkFor(WORLD_CHECK.hall, (m) => m.world === 'hall');
    });
    ok(cross.includes('w1-idem') && cross.length === 4, 'a shell miss in World 2 brings the idempotent-task question back in World 2’s check');
    const order = await q.evaluate(async () => {
      boothStart(); hideCard(); await runPlay(); hideCard(); backToEdit(); // w1-1 as it starts: the shell mistake
      boothNext(); hideCard(); S.play.push({ m: 'dnf', name: 'nginx', state: 'present' }); render(); await runPlay(); // w1-2: dnf after service
      return checkFor(BOOTH_CHECK, () => true);
    });
    ok(order.includes('w1-order'), 'an order mistake in the booth run brings the order question into the booth’s check');

    // ---------- lose on purpose: the end screen still teaches ----------
    const lose = await p.evaluate(async () => {
      SESSION.misses = []; SESSION.runs = 0; store.mode = 'expert'; startLevel('w1-2'); hideCard();
      addTask('service'); render(); await runPlay(); store.mode = 'easy';
      return { stars: store.stars['w1-2'] || [], why: document.querySelector('#card .why-line').textContent, facts: document.querySelectorAll('#card .facts li').length, links: document.querySelectorAll('#card .facts a').length };
    });
    ok(!lose.stars.some(Boolean) && lose.facts === 3 && lose.links === 3, 'a lost puzzle still shows its three fact cards with doc links');
    ok(/Could not find the requested service nginx/.test(lose.why), 'the loss says what failed and why');
    const quit = await p.evaluate(() => { hideCard(); menu(); [...document.querySelectorAll('#card button')].find((x) => x.textContent === 'Quit to title').click(); const c = document.querySelector('#card'); return { kind: document.querySelector('#screen').dataset.kind, t: c.textContent, can: c.querySelectorAll('.learn li').length, miss: [...c.querySelectorAll('.misses li')].map((l) => l.textContent), links: c.querySelectorAll('.deeper a').length }; });
    ok(quit.kind === 'debrief' && quit.can === 3 && /You can now/.test(quit.t), 'quitting shows the end screen with three “You can now…” lines');
    ok(quit.miss.length === 1 && /Right: /.test(quit.miss[0]) && /Why: /.test(quit.miss[0]), 'the end screen lists the miss with the right answer and why');
    ok(quit.links >= 2 && /ansible-doc ansible\.builtin\.dnf/.test(quit.t) && /Next in the arcade/.test(quit.t), 'the end screen points to the docs, ansible-doc and the next game');

    // ---------- a world ends with a check, then the end screen ----------
    const world = await p.evaluate(async () => {
      SESSION.misses = []; store.stars = {}; startLevel('w1-5'); hideCard(); S.play = EASY['w1-5'].sol.map(([t]) => ({ ...t })); render(); await runPlay();
      [...document.querySelectorAll('#card button')].find((x) => /^Finish/.test(x.textContent)).click();
      const first = { kind: document.querySelector('#screen').dataset.kind, total: CHK.total };
      for (let i = 0; i < 10 && document.querySelector('#screen').dataset.kind === 'check'; i++) { const o = document.querySelector('#card .opt-a'); if (o) answer(CHECKQ[CHK.cur.id].a); else nextQuestion(); }
      return { first, end: document.querySelector('#screen').dataset.kind, t: document.querySelector('#card').textContent };
    });
    ok(world.first.kind === 'check' && world.first.total === 3, 'finishing World 1 starts its three-question check');
    ok(world.end === 'debrief' && /The Workbench: done/.test(world.t) && /3 of 3 right first time/.test(world.t) && /Next: The Data Hall/.test(world.t), 'then the world’s end screen, with the check score and the next step');

    // ---------- check mode is honest ----------
    const chk = await p.evaluate(async () => {
      store.mode = 'expert'; startLevel('w3-3'); hideCard(); const sig = S.hosts.map(hostSig).join();
      Object.assign(S.jt, { inventory: 'Production fleet', project: 'Web platform (Git)', playbook: 'site.yml', credential: 'Fleet SSH (Machine)', job_type: 'Check' });
      await runJob(); store.mode = 'easy';
      return { log: document.querySelector('#out').innerText, same: S.hosts.map(hostSig).join() === sig, card: document.querySelector('#card').textContent };
    });
    ok(/fatal: \[web2\]: FAILED!.*does not exist/.test(chk.log) && /changed: \[web1\]/.test(chk.log) && chk.same, 'a Check job on a bare host fails the task that needs the package, as real check mode does, and changes nothing');
    ok(/would fail/.test(chk.card) && /when: not ansible_check_mode/.test(chk.card), 'the dry-run card explains the expected failure and when: not ansible_check_mode');
    clean(p, 'learning'); clean(q, 'learning booth');
  } finally { await b.close(); done(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
