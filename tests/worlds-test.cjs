// Worlds 2 and 3: groups, variables, handlers, unreachable hosts, job templates, limits, check mode,
// schedules and drift, unlocking, and one music piece per world. Rules are in docs/facts.md.
const { ok, launch, open, clean, done } = require('./lib.cjs');
(async () => {
  const b = await launch();
  try {
    const p = await open(b);
    const play = (id, sol, hostsPat) => p.evaluate(async (id, sol, hostsPat) => {
      store.stars = {}; startLevel(id); hideCard(); if (hostsPat) S.playHosts = hostsPat;
      for (const [m, o] of sol) { addTask(m); Object.assign(S.play[S.play.length - 1], o); }
      render(); await runPlay();
      return { stars: store.stars[id], log: document.querySelector('#out').innerText, yaml: yamlText(S.play, S.playHosts).map((l) => l[1]).join('\n'),
        hosts: S.hosts.map((x) => ({ n: x.name, g: x.group, pkgs: [...x.pkgs], ok: x.down ? null : hostOk(x) })) };
    }, id, sol, hostsPat);
    const GOOD = { inventory: 'Production fleet', project: 'Web platform (Git)', playbook: 'site.yml', credential: 'Fleet SSH (Machine)' };
    // launches: a list of S.jt settings, launched in order (a card between launches is closed)
    const job = (id, launches) => p.evaluate(async (id, launches) => {
      store.stars = {}; startLevel(id); hideCard();
      const sig0 = Object.fromEntries(S.hosts.map((x) => [x.name, hostSig(x)]));
      const logs = [];
      for (const jt of launches) { Object.assign(S.jt, jt); await runJob(); logs.push(document.querySelector('#out').innerText); if (S.phase !== 'done') hideCard(); }
      return { stars: store.stars[id] || [false, false, false], logs, failedLaunch: S.failedLaunch,
        changed: S.hosts.filter((x) => hostSig(x) !== sig0[x.name]).map((x) => x.name), groups: Object.fromEntries(S.hosts.map((x) => [x.name, x.group])) };
    }, id, launches);

    // ---------- World 2: The Data Hall ----------
    const SOL2 = {
      'w2-1': [[['dnf', {}]], 'db'],
      'w2-2': [[['dnf', { name: '{{ app_pkg }}' }]], 'all'],
      'w2-3': [[['lineinfile', { notify: 'Restart app' }]]],
      'w2-4': [[['dnf', {}], ['service', { enabled: true }]], 'all'],
      'w2-5': [[['dnf', {}], ['dnf', { name: 'telnet', state: 'absent' }], ['lineinfile', { notify: 'Restart app' }], ['service', { enabled: true }]], 'all'],
    };
    for (const [id, [sol, hp]] of Object.entries(SOL2)) ok((await play(id, sol, hp)).stars.every(Boolean), `${id}: the intended play earns all three stars`);

    let r = await play('w2-1', [['dnf', {}]], 'all');
    ok(!r.stars[0] && r.hosts.filter((x) => x.g === 'web').every((x) => x.pkgs.includes('mariadb-server')), 'hosts: all puts the database package on the web servers too');
    r = await play('w2-1', [['dnf', {}]], 'db');
    ok(!/\[web\d\]/.test(r.log), 'hosts: db leaves the web servers out of the run entirely');
    ok(/hosts: db/.test(r.yaml), 'the YAML shows the chosen hosts: pattern');

    r = await play('w2-2', [['dnf', { name: '{{ app_pkg }}' }]], 'all');
    ok(r.hosts.find((x) => x.n === 'web1').pkgs.includes('nginx') && r.hosts.find((x) => x.n === 'db1').pkgs.includes('mariadb-server'), '{{ app_pkg }} takes each host’s own group variable');
    const undef = await p.evaluate(async () => {
      startLevel('w2-2'); hideCard(); S.level = { ...S.level, vars: { web: S.level.vars.web } }; S.playHosts = 'all';
      addTask('dnf'); S.play[0].name = '{{ app_pkg }}'; render(); await runPlay();
      return document.querySelector('#out').innerText;
    });
    ok(/fatal: \[db1\]: FAILED!.*'app_pkg' is undefined/.test(undef) && /changed: \[web1\]/.test(undef), 'a variable a group doesn’t define fails the task on that group’s hosts only');

    r = await play('w2-3', [['lineinfile', { notify: 'Restart app' }]]);
    const h1 = r.log.split('Run it again')[0];
    ok((h1.match(/RUNNING HANDLER \[Restart app\]/g) || []).length === 1, 'the handler runs once, after the tasks');
    const handler1 = h1.split('RUNNING HANDLER [Restart app]')[1].split('PLAY RECAP')[0];
    ok(/\[web1\]/.test(handler1) && !/\[web3\]/.test(handler1), 'the handler runs only on hosts where the notifying task changed something (not web3)');
    ok(!/RUNNING HANDLER/.test(r.log.split('Run it again')[1]), 'on the second run nothing changed, so the handler doesn’t run');
    ok(/notify: Restart app/.test(r.yaml) && /handlers:/.test(r.yaml), 'the YAML shows notify and the handlers section');
    r = await play('w2-3', [['lineinfile', {}]]);
    ok(!r.stars[0], 'without notify the config changes but nginx keeps running the old config');
    r = await play('w2-3', [['lineinfile', {}], ['service', { state: 'restarted' }]]);
    ok(r.stars[0] && !r.stars[1] && !r.stars[2], 'a plain restart task reaches the state but changes every run: no gold');
    const two = await p.evaluate(async () => {
      store.stars = {}; startLevel('w2-5'); hideCard(); S.playHosts = 'all';
      for (const [m, o] of [['dnf', {}], ['lineinfile', { notify: 'Restart app' }], ['dnf', { name: 'telnet', state: 'absent' }], ['lineinfile', { notify: 'Restart app' }], ['service', { enabled: true }]]) { addTask(m); Object.assign(S.play.at(-1), o); }
      render(); await runPlay(); return document.querySelector('#out').innerText.split('Run it again')[0];
    });
    ok((two.match(/RUNNING HANDLER/g) || []).length === 1, 'two tasks notifying the same handler still run it only once');

    r = await play('w2-5', SOL2['w2-5'][0], 'all');
    ok(/fatal: \[db3\]: UNREACHABLE!/.test(r.log) && /db3\s+: ok=0  changed=0  unreachable=1  failed=0/.test(r.log), 'a host that is down is UNREACHABLE at Gathering Facts and counted as unreachable=1');
    ok(!/\[db3\]/.test(r.log.split('Run it again')[0].split('TASK [Gathering Facts]')[1].split('PLAY RECAP')[0].split('\nTASK [').slice(1).join('')), 'the unreachable host takes no part in the tasks');
    ok(r.stars.every(Boolean), 'an unreachable host doesn’t count against the desired state');

    // ---------- World 3: The Control Room ----------
    let j = await job('w3-1', [GOOD]);
    ok(j.stars.every(Boolean), 'w3-1: the right job template earns all three stars');
    j = await job('w3-1', [{ ...GOOD, credential: '(none)' }]);
    ok(j.failedLaunch && /UNREACHABLE!.*Permission denied \(publickey,gssapi-keyex,gssapi-with-mic,password\)/.test(j.logs[0]) && j.changed.length === 0, 'no credential: every host is unreachable and nothing changes');
    j = await job('w3-1', [{ ...GOOD, inventory: 'Staging lab' }]);
    ok(j.failedLaunch && /stg-web1/.test(j.logs[0]) && j.changed.length === 0, 'the staging inventory runs on staging hosts and leaves the fleet untouched');
    j = await job('w3-1', [{ ...GOOD, playbook: 'ping.yml' }]);
    ok(j.failedLaunch && /Ping my hosts/.test(j.logs[0]) && j.changed.length === 0, 'ping.yml runs but changes nothing');
    j = await job('w3-1', [{ ...GOOD, project: 'Sandbox experiments' }]);
    ok(j.failedLaunch && /could not be found/.test(j.logs[0]), 'a playbook that isn’t in the chosen project can’t be found');
    j = await job('w3-1', [{ ...GOOD, credential: '(none)' }, GOOD]);
    ok(j.stars[0] && !j.stars[1] && j.stars[2], 'fixing the template after a failed launch loses only the first-time star');

    j = await job('w3-2', [{ ...GOOD, limit: 'web' }]);
    ok(j.stars.every(Boolean) && j.changed.every((n) => j.groups[n] === 'web') && j.changed.length > 0, 'w3-2: Limit web changes web servers only; every database server is untouched');
    j = await job('w3-2', [{ ...GOOD, limit: '(none)' }]);
    ok(!j.stars[0] && j.changed.some((n) => j.groups[n] === 'db'), 'without a limit the database servers change too: not tonight');

    j = await job('w3-3', [{ ...GOOD, job_type: 'Check' }]);
    ok(j.changed.length === 0 && /Check mode: nothing on the hosts was changed/.test(j.logs[0]) && /changed: \[/.test(j.logs[0]), 'job type Check reports what would change and changes nothing');
    j = await job('w3-3', [{ ...GOOD, job_type: 'Check' }, { job_type: 'Run' }]);
    ok(j.stars.every(Boolean), 'w3-3: a Check job then a Run job earns all three stars');
    j = await job('w3-3', [{ ...GOOD, job_type: 'Run' }]);
    ok(j.stars[0] && !j.stars[1], 'running without a dry run first misses the change-board star');

    j = await job('w3-4', [{ ...GOOD, schedule: 'Every 15 minutes' }]);
    ok(j.stars.every(Boolean), 'w3-4: with a schedule the drift is fixed: all three stars');
    const sched = j.logs[0].split('launches the job again')[1];
    ok(/web2\s+: ok=\d+\s+changed=[1-9]/.test(sched) && /db1\s+: ok=\d+\s+changed=[1-9]/.test(sched) && /web1\s+: ok=\d+\s+changed=0/.test(sched), 'the scheduled run changes only the drifted hosts (web2, db1)');
    j = await job('w3-4', [GOOD]);
    ok(j.stars[0] && !j.stars[2], 'without a schedule the drift stays: no gold');

    j = await job('w3-5', [{ ...GOOD, job_type: 'Run', limit: '(none)', schedule: 'Daily at 02:00' }]);
    ok(j.stars.every(Boolean) && (j.logs[0].match(/launches the job again/g) || []).length === 3, 'w3-5: the boss fixes three waves of drift with three scheduled runs');

    // ---------- unlocking and music ----------
    const lock = await p.evaluate(() => {
      store.stars = {}; store.openAll = false; const a = [worldOpen(1), worldOpen(2)];
      store.stars['w1-5'] = [true, false, false]; const b = [worldOpen(1), worldOpen(2)];
      store.stars['w2-5'] = [true, false, false]; const c = worldOpen(2); return { a, b, c };
    });
    ok(lock.a.join() === 'false,false' && lock.b.join() === 'true,false' && lock.c, 'each world opens when the previous boss has a star');
    const kick = await p.evaluate(() => { startLevel('w3-2'); return document.querySelector('#card .kicker').textContent; });
    ok(/^World 3 · The Control Room · Puzzle 2 of 5$/.test(kick), 'the puzzle intro names the right world and puzzle');
    const tunes = await p.evaluate(() => ['w1-1', 'w2-1', 'w3-1'].map((id) => { startLevel(id); hideCard(); return music.theme(); }));
    ok(tunes.join() === 'bench,hall,control', 'each world plays its own music');
    ok(await p.evaluate(() => THEMES.bench.bpm === 76 && THEMES.bench.ch[0].join() === '48,55,59,64'), 'World 1 keeps its original relaxing piece');
    ok(await p.evaluate(() => new Set(Object.values(THEMES).map((t) => t.bpm + t.ch.flat().join())).size === 3), 'the three pieces are different');
    // a quit in the middle of a job stops it: nothing it would still do reaches the next puzzle
    const quitJob = await p.evaluate(async (GOOD) => {
      store.stars = {}; startLevel('w3-4'); hideCard(); Object.assign(S.jt, { ...GOOD, schedule: 'Every 15 minutes' });
      runJob(); await new Promise((r) => setTimeout(r, 300));
      title(); startLevel('w3-1'); hideCard();
      const sig0 = S.hosts.map(hostSig).join();
      await new Promise((r) => setTimeout(r, 6000));
      return { same: S.hosts.map(hostSig).join() === sig0, phase: S.phase, card: cardOpen(), star: !!store.stars['w3-4'] };
    }, GOOD);
    ok(quitJob.same && quitJob.phase === 'edit' && !quitJob.card && !quitJob.star, `a job stopped by Quit changes nothing in the next puzzle and awards nothing (${JSON.stringify(quitJob)})`);
    // the replay shows each host as it was after each task, not its final state from the first line
    const replay = await p.evaluate(() => {
      startLevel('w1-1'); hideCard(); addTask('dnf'); Object.assign(S.play[0], { name: 'nginx', state: 'present' });
      const hs = S.hosts.map(cloneHost), before = hs.map(hostSig).join(), r = runOnce(hs, { tasks: S.play });
      return { facts: Object.values(r.steps[0].snap).map(hostSig).join() === before, last: Object.values(r.steps.at(-1).snap).map(hostSig).join() === hs.map(hostSig).join(), moved: before !== hs.map(hostSig).join() };
    });
    ok(replay.facts && replay.last && replay.moved, `each replay step carries the hosts as they were then (${JSON.stringify(replay)})`);
    // booth: a zero-star fail earns no time bonus, so retries can't farm points
    const farm = await p.evaluate(() => {
      booth = true; S.boothRun = { i: 0, score: 0 }; startLevel('w1-1'); hideCard(); S.clock = 50;
      levelEnd([false, false, false]); const fail = S.boothRun.score; hideCard();
      S.clock = 50; S.tries = 2; levelEnd([true, false, false]); const win = S.boothRun.score - fail; hideCard();
      booth = false; S.boothRun = null; stopClock(); return { fail, win };
    });
    ok(farm.fail === 0 && farm.win === 150, `booth: a failed puzzle scores 0, a one-star win 100 plus the 50 s left (${JSON.stringify(farm)})`);
    clean(p, 'worlds');
    // saved data of the wrong shape is dropped: the game still starts
    const bad = await open(b, { store: { stars: 'all', board: { a: 1 }, boothBoard: [null, 7], vol: 5, staffPin: 'x', theme: 3, mode: ['expert'] } });
    await bad.waitForSelector('#card');
    ok(await bad.evaluate(() => cardOpen() && $('#screen').dataset.kind === 'title' && typeof store.stars === 'object' && Array.isArray(store.board) && store.boothBoard.length === 0 && !store.staffPin),
      'malformed saved data is dropped and the title shows');
    clean(bad, 'bad saved data');
  } finally { await b.close(); done(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
