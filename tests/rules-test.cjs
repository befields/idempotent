// The simulation follows the module rules in docs/facts.md, and every puzzle can earn three stars.
const { ok, launch, open, clean, done } = require('./lib.cjs');
(async () => {
  const b = await launch();
  try {
    const p = await open(b);
    const play = (id, sol) => p.evaluate(async (id, sol) => {
      store.stars = {}; startLevel(id); hideCard();
      for (const [m, o] of sol) { addTask(m); Object.assign(S.play[S.play.length - 1], o); }
      render(); await runPlay();
      return { stars: store.stars[id], log: document.querySelector('#out').innerText, hosts: S.hosts.map((x) => ({ n: x.name, lines: x.lines, users: [...x.users] })) };
    }, id, sol);
    const SOL = {
      'w1-1': [['dnf', {}]],
      'w1-2': [['dnf', {}], ['service', {}]],
      'w1-3': [['dnf', {}], ['service', { enabled: true }]],
      'w1-4': [['dnf', {}], ['lineinfile', {}], ['service', { enabled: true }]],
      'w1-5': [['dnf', {}], ['dnf', { name: 'telnet', state: 'absent' }], ['lineinfile', {}], ['service', { enabled: true }], ['user', {}]],
    };
    for (const [id, sol] of Object.entries(SOL)) {
      const r = await play(id, sol);
      ok(r.stars.every(Boolean), `${id}: the intended play earns all three stars`);
    }
    let r = await play('w1-1', [['dnf', {}]]);
    ok(/TASK \[Gathering Facts\]/.test(r.log), 'every run starts with Gathering Facts');
    ok(/web2\s+: ok=2  changed=0  unreachable=0  failed=0  skipped=0  rescued=0  ignored=0/.test(r.log), 'PLAY RECAP: web2 already had nginx, so ok=2 changed=0 (facts + dnf)');
    ok(/web1\s+: ok=1  changed=1/.test(r.log), 'PLAY RECAP: web1 got nginx installed, changed=1');
    ok(/second run/.test(r.log) || /Run it again/.test(r.log), 'a reached desired state triggers the second run');

    r = await play('w1-2', [['service', {}], ['dnf', {}]]);
    ok(r.stars[0] === false, 'starting a service before installing it does not reach the desired state');
    ok(/fatal: \[web3\]: FAILED!.*Could not find the requested service nginx/.test(r.log), 'service fails on a host without the package');
    const afterFail = r.log.split('TASK [Install nginx]')[1].split('PLAY RECAP')[0];
    ok(/\[web1\]/.test(afterFail) && !/\[web3\]/.test(afterFail) && !/\[web4\]/.test(afterFail), 'a failed host drops out of the rest of the play, the others carry on');

    r = await play('w1-1', [['shell', {}]]);
    ok(r.stars[0] && !r.stars[2], 'shell reaches the desired state but never earns the gold');
    r = await play('w1-2', [['dnf', {}], ['service', { state: 'restarted' }]]);
    ok(r.stars[0] && !r.stars[2], 'service state restarted always reports changed, so no gold');
    r = await play('w1-3', [['dnf', {}], ['service', {}]]);
    ok(!r.stars[0], 'started without enabled: true misses "starts at boot"');
    r = await play('w1-4', [['lineinfile', {}], ['dnf', {}], ['service', { enabled: true }]]);
    ok(!r.stars[0] && /Destination \/etc\/nginx\/nginx.conf does not exist/.test(r.log), 'lineinfile fails when the file does not exist yet');
    r = await play('w1-4', [['dnf', {}], ['shell', {}], ['service', { enabled: true }]]);
    ok(r.stars[0] && !r.stars[2], 'echo >> config reaches the state but changes on the second run');
    ok(r.hosts.find((x) => x.n === 'web1').lines['/etc/nginx/nginx.conf'].filter((l) => l === 'server_tokens off;').length === 2, 'echo >> appends a duplicate line on the second run');
    r = await play('w1-5', [['dnf', {}], ['dnf', { name: 'telnet', state: 'absent' }], ['lineinfile', {}], ['service', { enabled: true }], ['shell', { cmd: 'useradd deploy' }]]);
    ok(!r.stars[0] && /useradd: user 'deploy' already exists/.test(r.log), 'useradd in shell fails where the user already exists');

    const blocked = await p.evaluate(() => { startLevel('w1-2'); hideCard(); addTask('service'); S.play[0].state = null; S.play[0].enabled = null; render(); return { dis: document.querySelector('#runB').disabled, why: document.querySelector('.task .why')?.textContent }; });
    ok(blocked.dis && /at least one/.test(blocked.why), 'a service task with neither state nor enabled cannot run');
    const par = await p.evaluate(async () => { store.stars = {}; startLevel('w1-1'); hideCard(); addTask('dnf'); addTask('dnf'); render(); await runPlay(); return store.stars['w1-1']; });
    ok(par[0] && !par[1] && par[2], 'two tasks on a par-1 puzzle lose only the par star');
    clean(p, 'rules');
  } finally { await b.close(); done(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
