'use strict';
// Idempotent: an Ansible automation puzzle. One offline file, no network calls.
// Every rule the simulation follows is listed with its source in docs/facts.md.

// ================= tiny helpers =================
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}
const btn = (text, fn, cls = 'sec', attrs = {}) => h('button', { class: cls, type: 'button', onclick: fn, ...attrs }, text);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);
const show = (v) => (v == null ? '(not set)' : String(v));

// ================= saved settings =================
const KEY = 'idempotent-v1';
let store = {};
try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { store = {}; }
// localStorage can hold anything (an old version, a hand edit): keep only values of the right shape,
// so one bad value can't stop the game from starting.
{
  const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x), num = (x) => typeof x === 'number' && Number.isFinite(x), str = (x) => typeof x === 'string';
  if (!obj(store)) store = {};
  const keep = (k, ok) => { if (store[k] != null && !ok(store[k])) delete store[k]; };
  for (const k of ['booth', 'coached', 'lookPinned', 'music', 'sfx', 'openAll', 'yamlOpen']) keep(k, (x) => typeof x === 'boolean');
  keep('theme', (x) => x === 'dark' || x === 'light'); keep('motion', (x) => x === 'paused' || x === 'on'); keep('mode', (x) => x === 'easy' || x === 'expert');
  keep('look', str); keep('lastName', (x) => str(x) && x.length <= 16); keep('pickerUsed', num); keep('pinMiss', num); keep('pinLockUntil', num);
  keep('staffPin', (x) => obj(x) && num(x.salt) && str(x.hash));
  keep('stars', (x) => obj(x) && Object.values(x).every((v) => Array.isArray(v) && v.length === 3 && v.every((b) => typeof b === 'boolean')));
  keep('vol', (x) => obj(x) && num(x.music) && num(x.sfx));
  for (const k of ['board', 'boothBoard']) { keep(k, Array.isArray); if (store[k]) store[k] = store[k].filter((e) => obj(e) && str(e.name) && num(e.score) && str(e.date)); }
}
const save = () => { if (DEMO.on || DEMO.url) return; try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} }; // the demo saves nothing
store.stars = store.stars || {};          // level id -> best stars [a, b, c]
store.board = store.board || [];          // local top 10
store.boothBoard = store.boothBoard || []; // booth runs
store.vol = store.vol || { music: 60, sfx: 70 };

const params = new URLSearchParams(location.search);
// attract mode (see "attract mode" below): ?demo=1 plays the demo in a loop for the arcade site, &label=0 hides its label
const DEMO = { on: false, url: params.get('demo') === '1', loop: params.get('demo') === '1', label: params.get('label') !== '0', run: 0, lastInput: Date.now(), titleAt: Date.now(), snap: null, swallowPointer: false, swallowUntil: 0, swallowKey: null };
// ?booth turns booth mode on; ?booth=off leaves it only when no staff PIN guards it (the staff menu does that)
if (params.has('booth') && (params.get('booth') !== 'off' || !store.staffPin)) { store.booth = params.get('booth') !== 'off'; save(); }
let booth = !!store.booth;

// ================= theme, motion, look =================
const LOOKS = {
  diorama: { name: 'Workbench', blurb: 'A lamp-lit model data center on a table', world: 'bench' },
  hall: { name: 'Data hall', blurb: 'A quiet server hall at night', world: 'hall' },
  control: { name: 'Control room', blurb: 'A painted operations room at dusk', world: 'control' },
};
function setTheme(t) { document.documentElement.dataset.theme = t; store.theme = t; save(); syncHud(); }
function setMotion(p) { document.documentElement.dataset.motion = p ? 'paused' : 'on'; store.motion = p ? 'paused' : 'on'; save(); syncHud(); }
function setLook(l) { if (!LOOKS[l]) l = 'diorama'; document.documentElement.dataset.look = l; store.look = l; save(); syncHud(); }
const motionPaused = () => document.documentElement.dataset.motion === 'paused';
setTheme(store.theme || 'dark');
setMotion(store.motion ? store.motion === 'paused' : matchMedia('(prefers-reduced-motion: reduce)').matches);
setLook(store.look || 'diorama');
document.documentElement.dataset.booth = booth ? 'on' : 'off';
function say(t) { const l = $('#live'); l.textContent = ''; setTimeout(() => { l.textContent = t; }, 30); }
function toast(t, ms = 3200) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms); say(t); }

// ================= the simulated fleet =================
// A host knows its packages, running services (and the config they loaded), services enabled at boot, file lines and users.
const SVC = {
  nginx: { pkg: 'nginx', conf: '/etc/nginx/nginx.conf' },
  httpd: { pkg: 'httpd', conf: '/etc/httpd/conf/httpd.conf' },
  mariadb: { pkg: 'mariadb-server', conf: '/etc/my.cnf.d/mariadb-server.cnf' },
};
const FILES = { '/etc/motd': null };
for (const s of Object.values(SVC)) FILES[s.conf] = s.pkg;
const confSnap = (x, svc) => JSON.stringify(x.lines[SVC[svc].conf] || []);
function mkHost(d, group) {
  const x = {
    name: d.n, group: d.g || group || 'web', down: !!d.down,
    pkgs: new Set(d.pkgs || []), running: new Set(d.run || []), enabled: new Set(d.en || []),
    lines: Object.fromEntries(Object.entries(d.lines || {}).map(([k, v]) => [k, [...v]])), users: new Set(d.users || []), loaded: {},
  };
  for (const s of x.running) x.loaded[s] = confSnap(x, s);
  x.sig0 = hostSig(x);
  return x;
}
function cloneHost(x) {
  const c = mkHost({ n: x.name, g: x.group, down: x.down, pkgs: [...x.pkgs], run: [...x.running], en: [...x.enabled], lines: x.lines, users: [...x.users] });
  c.loaded = { ...x.loaded }; c.sig0 = x.sig0; return c;
}
function hostSig(x) { return JSON.stringify([[...x.pkgs].sort(), [...x.running].sort(), [...x.enabled].sort(), x.lines, [...x.users].sort()]); }
const fileExists = (x, path) => FILES[path] === null || x.pkgs.has(FILES[path]);
function removePkg(x, p) {
  x.pkgs.delete(p);
  for (const [s, d] of Object.entries(SVC)) if (d.pkg === p) { x.running.delete(s); x.enabled.delete(s); delete x.loaded[s]; }
  for (const [f, owner] of Object.entries(FILES)) if (owner === p) delete x.lines[f];
}
function startSvc(x, s) { x.running.add(s); x.loaded[s] = confSnap(x, s); }

// Desired-state checks, shown on the card and on every host.
const CHECKS = {
  pkg: { label: (c) => `${c.v} installed`, ico: '📦', test: (x, c) => x.pkgs.has(c.v) },
  nopkg: { label: (c) => `${c.v} not installed`, ico: '🚫', test: (x, c) => !x.pkgs.has(c.v) },
  run: { label: (c) => `${c.v} running`, ico: '▶', test: (x, c) => x.running.has(c.v) },
  boot: { label: (c) => `${c.v} starts at boot`, ico: '⏻', test: (x, c) => x.enabled.has(c.v) },
  line: { label: (c) => `${c.v} in ${c.f.split('/').pop()}`, ico: '📝', test: (x, c) => (x.lines[c.f] || []).includes(c.v) },
  user: { label: (c) => `user ${c.v} exists`, ico: '👤', test: (x, c) => x.users.has(c.v) },
  fresh: { label: (c) => `${c.v} runs the latest config`, ico: '🔄', test: (x, c) => x.running.has(c.v) && x.loaded[c.v] === confSnap(x, c.v) },
  same: { label: () => 'left untouched tonight', ico: '🔒', test: (x) => hostSig(x) === x.sig0 },
};
const checkText = (c) => CHECKS[c.k].label(c);
const wantFor = (x) => { const w = L().want; return Array.isArray(w) ? w : (w[x.group] || []); };
const hostOk = (x) => wantFor(x).every((c) => CHECKS[c.k].test(x, c));

// variables: "{{ name }}" is looked up in the host's group_vars
function resolve(v, x) {
  if (typeof v !== 'string') return v;
  return v.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, n) => {
    const val = ((L().vars || {})[x.group] || {})[n];
    if (val == null) throw { undef: n };
    return val;
  });
}

// ================= modules (the tiles) =================
// Each returns {r: 'ok' | 'changed' | 'failed', msg}. Results follow the module docs (docs/facts.md).
const SHELL = {
  'dnf -y install nginx': (x) => { x.pkgs.add('nginx'); return { r: 'changed' }; },
  'systemctl start nginx': (x) => x.pkgs.has('nginx') ? (x.running.has('nginx') || startSvc(x, 'nginx'), { r: 'changed' }) : { r: 'failed', msg: 'Failed to start nginx.service: Unit nginx.service not found.' },
  'systemctl enable --now nginx': (x) => x.pkgs.has('nginx') ? (x.running.has('nginx') || startSvc(x, 'nginx'), x.enabled.add('nginx'), { r: 'changed' }) : { r: 'failed', msg: 'Failed to enable unit: Unit file nginx.service does not exist.' },
  'systemctl restart nginx': (x) => x.pkgs.has('nginx') ? (startSvc(x, 'nginx'), { r: 'changed' }) : { r: 'failed', msg: 'Failed to restart nginx.service: Unit nginx.service not found.' },
  "echo 'server_tokens off;' >> /etc/nginx/nginx.conf": (x) => {
    if (!fileExists(x, '/etc/nginx/nginx.conf')) return { r: 'failed', msg: '/bin/sh: /etc/nginx/nginx.conf: No such file or directory' };
    (x.lines['/etc/nginx/nginx.conf'] ||= []).push('server_tokens off;'); return { r: 'changed' };
  },
  'useradd deploy': (x) => x.users.has('deploy') ? { r: 'failed', msg: "useradd: user 'deploy' already exists" } : (x.users.add('deploy'), { r: 'changed' }),
  'dnf -y remove telnet': (x) => { removePkg(x, 'telnet'); return { r: 'changed' }; },
  'dnf -y install mariadb-server': (x) => { x.pkgs.add('mariadb-server'); return { r: 'changed' }; },
};
const MODULES = {
  dnf: {
    fq: 'ansible.builtin.dnf', blurb: 'install or remove a package',
    fields: [['name', 'pkg'], ['state', ['present', 'absent']]],
    def: (lv) => ({ name: lv.vals.pkg[0], state: 'present' }),
    title: (t) => `${t.state === 'absent' ? 'Remove' : 'Install'} ${t.name}`,
    run(t, x) {
      const has = x.pkgs.has(t.name);
      if (t.state === 'absent') { if (!has) return { r: 'ok' }; removePkg(x, t.name); return { r: 'changed' }; }
      if (has) return { r: 'ok' }; x.pkgs.add(t.name); return { r: 'changed' };
    },
  },
  service: {
    fq: 'ansible.builtin.service', blurb: 'start, stop or enable a service',
    fields: [['name', 'svc'], ['state', ['started', 'restarted', 'stopped', null]], ['enabled', [null, true, false]]],
    def: (lv) => ({ name: lv.vals.svc[0], state: 'started', enabled: null }),
    title: (t) => [t.state && `${t.state === 'started' ? 'Start' : t.state === 'stopped' ? 'Stop' : 'Restart'} ${t.name}`, t.enabled === true && `enable ${t.name} at boot`, t.enabled === false && `disable ${t.name} at boot`].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()) || `Service ${t.name}`,
    invalid: (t) => (t.state == null && t.enabled == null) ? 'The service module needs state or enabled (at least one).' : null,
    run(t, x) {
      const d = SVC[t.name];
      if (!d || !x.pkgs.has(d.pkg)) return { r: 'failed', msg: `Could not find the requested service ${t.name}: host` };
      let ch = false;
      if (t.state === 'started' && !x.running.has(t.name)) { startSvc(x, t.name); ch = true; }
      if (t.state === 'stopped' && x.running.has(t.name)) { x.running.delete(t.name); ch = true; }
      if (t.state === 'restarted') { startSvc(x, t.name); ch = true; } // restarted always bounces the service
      if (t.enabled === true && !x.enabled.has(t.name)) { x.enabled.add(t.name); ch = true; }
      if (t.enabled === false && x.enabled.has(t.name)) { x.enabled.delete(t.name); ch = true; }
      return { r: ch ? 'changed' : 'ok' };
    },
  },
  lineinfile: {
    fq: 'ansible.builtin.lineinfile', blurb: 'make sure a line is in a file', notifiable: true,
    fields: [['path', 'file'], ['line', 'line']],
    def: (lv) => ({ path: lv.vals.file[0], line: lv.vals.line[0], notify: null }),
    title: (t) => `Set ${t.line} in ${t.path.split('/').pop()}`,
    run(t, x) {
      if (!fileExists(x, t.path)) return { r: 'failed', msg: `Destination ${t.path} does not exist !` };
      const ls = (x.lines[t.path] ||= []);
      if (ls.includes(t.line)) return { r: 'ok' }; ls.push(t.line); return { r: 'changed' };
    },
  },
  user: {
    fq: 'ansible.builtin.user', blurb: 'make sure a user account exists',
    fields: [['name', 'user']],
    def: (lv) => ({ name: lv.vals.user[0] }),
    title: (t) => `Add user ${t.name}`,
    run(t, x) { if (x.users.has(t.name)) return { r: 'ok' }; x.users.add(t.name); return { r: 'changed' }; },
  },
  shell: {
    fq: 'ansible.builtin.shell', blurb: 'run any command (the shortcut)',
    fields: [['cmd', 'cmd']],
    def: (lv) => ({ cmd: lv.vals.cmd[0] }),
    title: (t) => `Run ${t.cmd.split(' ').slice(0, 3).join(' ')}`,
    run(t, x) { const r = SHELL[t.cmd](x); return r.r === 'failed' ? r : { r: 'changed', msg: r.msg }; }, // shell can't tell if it changed anything
  },
  ping: { fq: 'ansible.builtin.ping', blurb: 'check the connection', fields: [], def: () => ({}), title: () => 'Ping my hosts', run: () => ({ r: 'ok' }) },
  debug: { fq: 'ansible.builtin.debug', blurb: 'print a message', fields: [['msg', ['Hello world']]], def: () => ({ msg: 'Hello world' }), title: () => 'Print message', run: () => ({ r: 'ok' }) },
};
const HANDLER = { name: 'Restart app', svc: '{{ app_svc }}' };
function fieldsOf(t) {
  const m = MODULES[t.m]; const f = [...m.fields];
  if (m.notifiable && L() && L().handlers) f.push(['notify', [null, HANDLER.name]]);
  return f;
}
const fieldVals = (f) => (Array.isArray(f[1]) ? f[1] : L().vals[f[1]]);

// ================= the worlds =================
const HALL_VARS = {
  web: { app_pkg: 'nginx', app_svc: 'nginx', conf_file: '/etc/nginx/nginx.conf', conf_line: 'server_tokens off;' },
  db: { app_pkg: 'mariadb-server', app_svc: 'mariadb', conf_file: '/etc/my.cnf.d/mariadb-server.cnf', conf_line: 'bind-address=127.0.0.1' },
};
const FULL_WANT = {
  web: [{ k: 'pkg', v: 'nginx' }, { k: 'nopkg', v: 'telnet' }, { k: 'line', f: '/etc/nginx/nginx.conf', v: 'server_tokens off;' }, { k: 'fresh', v: 'nginx' }, { k: 'boot', v: 'nginx' }],
  db: [{ k: 'pkg', v: 'mariadb-server' }, { k: 'nopkg', v: 'telnet' }, { k: 'line', f: '/etc/my.cnf.d/mariadb-server.cnf', v: 'bind-address=127.0.0.1' }, { k: 'fresh', v: 'mariadb' }, { k: 'boot', v: 'mariadb' }],
};
// site.yml: the World 2 boss play, which World 3 runs from Ansible Automation Platform
const SITE_PLAY = [
  { m: 'dnf', name: '{{ app_pkg }}', state: 'present' },
  { m: 'dnf', name: 'telnet', state: 'absent' },
  { m: 'lineinfile', path: '{{ conf_file }}', line: '{{ conf_line }}', notify: 'Restart app' },
  { m: 'service', name: '{{ app_svc }}', state: 'started', enabled: true },
];
const W1_TILES = { pkg: ['nginx', 'httpd'], svc: ['nginx', 'httpd'] };
const JT = {
  inventory: { label: 'Inventory', opts: ['Production fleet', 'Staging lab'] },
  project: { label: 'Project', opts: ['Web platform (Git)', 'Sandbox experiments'] },
  playbook: { label: 'Playbook', opts: ['site.yml', 'ping.yml', 'scratch.yml'] },
  credential: { label: 'Credentials', opts: ['Fleet SSH (Machine)', '(none)'] },
  job_type: { label: 'Job type', opts: ['Run', 'Check'] },
  limit: { label: 'Limit', opts: ['(none)', 'web', 'db', 'web2'] },
  schedule: { label: 'Schedule', opts: ['(none)', 'Every 15 minutes', 'Daily at 02:00'] },
};
const W3_HOSTS = [
  { n: 'web1', pkgs: ['nginx', 'telnet'], run: ['nginx'] }, { n: 'web2' }, { n: 'web3', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'] },
  { n: 'db1', g: 'db', pkgs: ['mariadb-server'], run: ['mariadb'] }, { n: 'db2', g: 'db', pkgs: ['telnet'] }, { n: 'db3', g: 'db', pkgs: ['mariadb-server'], run: ['mariadb'], en: ['mariadb'], lines: { '/etc/my.cnf.d/mariadb-server.cnf': ['bind-address=127.0.0.1'] } },
];
const W3_GOALS = ['Every host matches the desired state', 'The job template was right the first launch', 'The second run changes nothing'];

const WORLDS = [
  {
    id: 'bench', name: 'The Workbench', look: 'diorama', blurb: 'One group of web servers. Learn ok, changed and failed.',
    
    learn: ['Read ok, changed and failed, and a PLAY RECAP.', 'Choose a module over shell, so the second run changes nothing.', 'Put tasks in an order where each has what it needs.'],
    canNow: ['spot a task that isn’t idempotent: shell, echo >> or state: restarted.', 'read a PLAY RECAP, and say what changed=1 on a second run means.', 'order tasks so a package is installed before it is configured or started.'],
    levels: [
      {
        id: 'w1-0', learn: 'What ok and changed mean, and why the play runs twice.', title: 'Warm-up: press Run', par: 1, easyOnly: true,
        intro: 'Three web servers need nginx. One already has it. The play is ready: press Run and watch each server.',
        newHere: ['Green ok: the server was already right, so Ansible left it alone.', 'Amber changed: Ansible fixed it.', 'Then the play runs a second time. If nothing changes, that’s idempotency, and you win the gold star.'],
        hosts: [{ n: 'web1' }, { n: 'web2', pkgs: ['nginx'] }, { n: 'web3' }],
        want: [{ k: 'pkg', v: 'nginx' }],
        tiles: ['dnf'], vals: { pkg: ['nginx'] },
        hints: ['Just press Run.'],
        facts: ['idem', 'recap'],
      },
      {
        id: 'w1-1', learn: 'Why a module beats a shell command: the second run tells you.', title: 'First play', par: 1,
        intro: 'Four web servers. Get nginx installed on all of them. One already has it: watch what Ansible does there.',
        newHere: ['Tap a module to add it to your play as a task.', 'Every setting (name:, state:) is a choice: tap it to see all its values and pick one.', 'Press Run. Green ok means already right, amber changed means fixed.'],
        hosts: [{ n: 'web1' }, { n: 'web2', pkgs: ['nginx'] }, { n: 'web3' }, { n: 'web4' }],
        want: [{ k: 'pkg', v: 'nginx' }],
        tiles: ['dnf', 'shell'], vals: { ...W1_TILES, cmd: ['dnf -y install nginx'] },
        hints: ['Tap the dnf module to add it to your play.', 'Tap the name: setting to choose nginx (it is a list of choices), keep state: present, then press Run.'],
        facts: ['idem', 'recap', 'shell'],
      },
      {
        id: 'w1-2', learn: 'Tasks run in the order you write them, and a failed host leaves the play.', title: 'Up and running', par: 2,
        intro: 'nginx must be installed and running. Some servers are halfway there. Tasks run in the order you write them.',
        hosts: [{ n: 'web1', pkgs: ['nginx'], run: ['nginx'] }, { n: 'web2', pkgs: ['nginx'] }, { n: 'web3' }, { n: 'web4' }],
        want: [{ k: 'pkg', v: 'nginx' }, { k: 'run', v: 'nginx' }],
        tiles: ['dnf', 'service', 'shell'], vals: { ...W1_TILES, cmd: ['systemctl start nginx', 'dnf -y install nginx'] },
        hints: ['You need two tasks: one to install, one to start.', 'You can only start a service that is installed. Put dnf first, then service with state: started.'],
        facts: ['order', 'failhost', 'svc'],
      },
      {
        id: 'w1-3', learn: 'One service task can start a service now and at every boot.', title: 'Start at boot', par: 2,
        intro: 'After a reboot nginx must come back by itself. One task can start a service and enable it at boot.',
        hosts: [{ n: 'web1', pkgs: ['nginx'], run: ['nginx'] }, { n: 'web2', pkgs: ['nginx'], en: ['nginx'] }, { n: 'web3' }, { n: 'web4', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'] }, { n: 'web5' }],
        want: [{ k: 'pkg', v: 'nginx' }, { k: 'run', v: 'nginx' }, { k: 'boot', v: 'nginx' }],
        tiles: ['dnf', 'service', 'shell'], vals: { ...W1_TILES, cmd: ['systemctl enable --now nginx', 'dnf -y install nginx'] },
        hints: ['The service task has two settings that matter here: state and enabled. Tap enabled: to choose true.', 'Install with dnf, then one service task with state: started and enabled: true.'],
        facts: ['svc', 'idem', 'module'],
      },
      {
        id: 'w1-4', learn: 'Put a line in a file once, however often the play runs.', title: 'One line of config', par: 3,
        intro: 'Security wants nginx to stop advertising its version: server_tokens off; must be in nginx.conf. The file only exists once nginx is installed.',
        hosts: [{ n: 'web1', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'] }, { n: 'web2', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'], lines: { '/etc/nginx/nginx.conf': ['server_tokens off;'] } }, { n: 'web3' }, { n: 'web4', pkgs: ['nginx'] }],
        want: [{ k: 'pkg', v: 'nginx' }, { k: 'line', f: '/etc/nginx/nginx.conf', v: 'server_tokens off;' }, { k: 'run', v: 'nginx' }, { k: 'boot', v: 'nginx' }],
        tiles: ['dnf', 'lineinfile', 'service', 'shell'],
        vals: { ...W1_TILES, file: ['/etc/nginx/nginx.conf', '/etc/httpd/conf/httpd.conf', '/etc/motd'], line: ['server_tokens off;', 'ServerTokens Prod'], cmd: ["echo 'server_tokens off;' >> /etc/nginx/nginx.conf", 'systemctl enable --now nginx'] },
        hints: ['Install first, then set the line, then start and enable.', 'lineinfile adds a line only when it is missing. A restarted service always reports changed, even when nothing else did.'],
        facts: ['line', 'svc', 'shell'],
        note: 'Simplification: a real nginx reads a changed config only after a reload or a restart. Here it doesn’t matter yet; in World 2 you do it properly, with a handler.',
      },
      {
        id: 'w1-5', learn: 'Remove a package and add a user, the idempotent way.', title: 'The whole bench', par: 5, boss: true,
        intro: 'Six servers, all different. Bring every one to the full desired state, and remove telnet: it sends passwords in clear text.',
        hosts: [
          { n: 'web1', pkgs: ['nginx', 'telnet'], run: ['nginx'] },
          { n: 'web2', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'], users: ['deploy'] },
          { n: 'web3', pkgs: ['telnet'] },
          { n: 'web4', pkgs: ['nginx'], en: ['nginx'], lines: { '/etc/nginx/nginx.conf': ['server_tokens off;'] } },
          { n: 'web5' },
          { n: 'web6', pkgs: ['nginx', 'telnet'], run: ['nginx'], en: ['nginx'], users: ['deploy'], lines: { '/etc/nginx/nginx.conf': ['server_tokens off;'] } },
        ],
        want: [{ k: 'pkg', v: 'nginx' }, { k: 'nopkg', v: 'telnet' }, { k: 'line', f: '/etc/nginx/nginx.conf', v: 'server_tokens off;' }, { k: 'run', v: 'nginx' }, { k: 'boot', v: 'nginx' }, { k: 'user', v: 'deploy' }],
        tiles: ['dnf', 'lineinfile', 'service', 'user', 'shell'],
        vals: { pkg: ['nginx', 'telnet', 'httpd'], svc: ['nginx', 'httpd'], file: ['/etc/nginx/nginx.conf', '/etc/motd'], line: ['server_tokens off;'], user: ['deploy', 'admin'], cmd: ['useradd deploy', 'dnf -y remove telnet', "echo 'server_tokens off;' >> /etc/nginx/nginx.conf"] },
        hints: ['dnf can remove a package too: tap state: and choose absent.', 'Five tasks: install nginx, remove telnet, set the line, start and enable nginx, add the deploy user. useradd fails if the user already exists.'],
        facts: ['idem', 'shell', 'failhost'],
      },
    ],
  },
  {
    id: 'hall', name: 'The Data Hall', look: 'hall', blurb: 'Web and database groups, variables, handlers and a host that’s down.',
    
    learn: ['Aim a play at a group with its hosts: pattern.', 'Write one task for two groups with group_vars.', 'Restart a service only when its config changed, with a handler.'],
    canNow: ['point at the line that fires a handler (notify), and say when it runs.', 'aim a play at a group with hosts:, and fit both groups with {{ app_pkg }}.', 'explain why one host that is down doesn’t stop the play.'],
    levels: [
      {
        id: 'w2-1', learn: 'A play’s hosts: pattern decides which servers it touches.', title: 'Pick your hosts', par: 1, hostsChoice: ['all', 'web', 'db'], defHosts: 'all',
        intro: 'The hall has two groups: web and db. The database servers need mariadb-server. The web servers must not get it.',
        newHere: ['Hosts now belong to groups: web and db.', 'Your play’s hosts: setting chooses which group the play runs on. Tap it to choose.'],
        hosts: [{ n: 'web1' }, { n: 'web2' }, { n: 'web3' }, { n: 'db1', g: 'db' }, { n: 'db2', g: 'db', pkgs: ['mariadb-server'] }],
        want: { web: [{ k: 'nopkg', v: 'mariadb-server' }], db: [{ k: 'pkg', v: 'mariadb-server' }] },
        tiles: ['dnf', 'shell'], vals: { pkg: ['mariadb-server', 'nginx'], cmd: ['dnf -y install mariadb-server'] },
        hints: ['A play runs on the hosts its hosts: pattern names. Which group needs the package?', 'Set the play’s hosts: to db, then one dnf task for mariadb-server.'],
        facts: ['pattern', 'order', 'idem'],
      },
      {
        id: 'w2-2', learn: 'Group variables let one task fit two kinds of server.', title: 'One play, two apps', par: 1, hostsChoice: ['all', 'web', 'db'], defHosts: 'all', vars: HALL_VARS,
        intro: 'Web servers need nginx, database servers need mariadb-server, and neither may get the other’s. Do it with one task in one play.',
        newHere: ['Each group has its own variables (group_vars), shown on the left.', 'A setting can be a variable like {{ app_pkg }}: every host fills in its own group’s value.'],
        hosts: [{ n: 'web1' }, { n: 'web2', pkgs: ['nginx'] }, { n: 'web3' }, { n: 'db1', g: 'db' }, { n: 'db2', g: 'db' }],
        want: { web: [{ k: 'pkg', v: 'nginx' }, { k: 'nopkg', v: 'mariadb-server' }], db: [{ k: 'pkg', v: 'mariadb-server' }, { k: 'nopkg', v: 'nginx' }] },
        tiles: ['dnf', 'shell'], vals: { pkg: ['nginx', 'mariadb-server', '{{ app_pkg }}'], cmd: ['dnf -y install nginx'] },
        hints: ['Look at group_vars: web and db each define app_pkg.', 'hosts: all, and one dnf task with name: {{ app_pkg }}.'],
        facts: ['groupvars', 'pattern', 'idem'],
      },
      {
        id: 'w2-3', learn: 'Handlers restart a service only when its config changed.', title: 'Restart only on change', par: 1, vars: HALL_VARS, handlers: true,
        intro: 'nginx is running on every web server, but server_tokens off; must be in its config, and nginx must be running that latest config. web3 already is.',
        newHere: ['A task can notify a handler. The handler runs once, at the end, and only on hosts where that task changed something.', 'This play has one handler: Restart app, which restarts {{ app_svc }}.'],
        hosts: [{ n: 'web1', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'] }, { n: 'web2', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'] }, { n: 'web3', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'], lines: { '/etc/nginx/nginx.conf': ['server_tokens off;'] } }, { n: 'web4', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'] }],
        want: [{ k: 'line', f: '/etc/nginx/nginx.conf', v: 'server_tokens off;' }, { k: 'fresh', v: 'nginx' }],
        tiles: ['lineinfile', 'service', 'shell'],
        vals: { file: ['/etc/nginx/nginx.conf', '{{ conf_file }}'], line: ['server_tokens off;', '{{ conf_line }}'], svc: ['nginx', '{{ app_svc }}'], cmd: ['systemctl restart nginx'] },
        hints: ['Changing the config isn’t enough: a running nginx keeps its old config until it restarts.', 'One lineinfile task with notify: Restart app. A plain restart task works, but changes every run.'],
        facts: ['handler', 'svc', 'idem'],
      },
      {
        id: 'w2-4', learn: 'Variables work in any module, not just dnf.', title: 'Both tiers up', par: 2, hostsChoice: ['all', 'web', 'db'], defHosts: 'all', vars: HALL_VARS,
        intro: 'Each tier needs its app installed, running and starting at boot: nginx on web, mariadb on db. Two tasks, one play.',
        hosts: [{ n: 'web1' }, { n: 'web2', pkgs: ['nginx'], run: ['nginx'] }, { n: 'db1', g: 'db', pkgs: ['mariadb-server'] }, { n: 'db2', g: 'db' }],
        want: { web: [{ k: 'pkg', v: 'nginx' }, { k: 'run', v: 'nginx' }, { k: 'boot', v: 'nginx' }], db: [{ k: 'pkg', v: 'mariadb-server' }, { k: 'run', v: 'mariadb' }, { k: 'boot', v: 'mariadb' }] },
        tiles: ['dnf', 'service', 'shell'], vals: { pkg: ['{{ app_pkg }}', 'nginx', 'mariadb-server'], svc: ['{{ app_svc }}', 'nginx', 'mariadb'], cmd: ['systemctl enable --now nginx'] },
        hints: ['group_vars has app_pkg and app_svc for both groups.', 'hosts: all; dnf {{ app_pkg }}; service {{ app_svc }} with state: started and enabled: true.'],
        facts: ['groupvars', 'svc', 'module'],
      },
      {
        id: 'w2-5', learn: 'A host that is down is unreachable, and the play carries on.', title: 'The whole hall', par: 4, boss: true, hostsChoice: ['all', 'web', 'db'], defHosts: 'all', vars: HALL_VARS, handlers: true,
        intro: 'Six servers, two tiers, one play. Every host: its app installed, its config line in place and loaded, running at boot, and no telnet. db3 is down for maintenance tonight.',
        newHere: ['A host Ansible can’t reach is reported as unreachable. The play carries on with the others.'],
        hosts: [
          { n: 'web1', pkgs: ['nginx', 'telnet'], run: ['nginx'] }, { n: 'web2' }, { n: 'web3', pkgs: ['nginx'], run: ['nginx'], en: ['nginx'], lines: { '/etc/nginx/nginx.conf': ['server_tokens off;'] } },
          { n: 'db1', g: 'db', pkgs: ['mariadb-server', 'telnet'], run: ['mariadb'], en: ['mariadb'] }, { n: 'db2', g: 'db' }, { n: 'db3', g: 'db', down: true },
        ],
        want: FULL_WANT,
        tiles: ['dnf', 'lineinfile', 'service', 'shell'],
        vals: { pkg: ['{{ app_pkg }}', 'telnet', 'nginx', 'mariadb-server'], svc: ['{{ app_svc }}', 'nginx', 'mariadb'], file: ['{{ conf_file }}', '/etc/nginx/nginx.conf'], line: ['{{ conf_line }}', 'server_tokens off;'], cmd: ['dnf -y remove telnet', 'systemctl restart nginx'] },
        hints: ['Four tasks, all with variables: install the app, remove telnet, set the config line, start and enable the app.', 'The lineinfile task should notify Restart app, so a host restarts only when its config changed. db3 will be unreachable: that’s fine.'],
        facts: ['unreach', 'handler', 'groupvars'],
      },
    ],
  },
  {
    id: 'control', name: 'The Control Room', look: 'control', aap: true, blurb: 'Ansible Automation Platform: job templates, limits, check mode and schedules.',
    
    learn: ['Fill in a job template in Ansible Automation Platform.', 'Narrow a job with Limit, and dry-run it with Check.', 'Let a schedule put drift right.'],
    canNow: ['fill in a job template: inventory, project, playbook and credentials.', 'use Limit and a Check dry run before a change, and read what a dry run can’t know.', 'explain why a scheduled, idempotent job changes only what drifted.'],
    levels: [
      {
        id: 'w3-1', learn: 'A job template ties a playbook, an inventory and credentials together.', title: 'Your first job template', aap: true, jt: ['inventory', 'project', 'playbook', 'credential'],
        intro: 'Your play from the Data Hall is now site.yml in a Git project. Run it from Ansible Automation Platform: fill in a job template and launch it.',
        newHere: ['You don’t write tasks here: site.yml is ready (tap View site.yml).', 'A job template ties a project’s playbook to an inventory and credentials. Tap each field to choose.', 'Launch runs the job. A wrong field fails the job, and costs the second star.'],
        hosts: W3_HOSTS, want: FULL_WANT, vars: HALL_VARS, handlers: true, goals: W3_GOALS,
        hints: ['Pick the production inventory, the Git project, site.yml, and the Machine credential.', 'Without a credential, Ansible can’t log in to the hosts.'],
        facts: ['jt', 'machine', 'idem'],
      },
      {
        id: 'w3-2', learn: 'Limit narrows a job to some of its hosts.', title: 'Tonight: web only', aap: true, jt: ['inventory', 'project', 'playbook', 'credential', 'limit'],
        intro: 'Tonight’s change window covers the web servers only. Bring the web tier to its desired state and leave every database server untouched.',
        newHere: ['A job template’s Limit is a host pattern that narrows which hosts the job runs on.'],
        hosts: W3_HOSTS, want: { web: FULL_WANT.web, db: [{ k: 'same' }] }, vars: HALL_VARS, handlers: true, goals: W3_GOALS,
        hints: ['The database servers must not change, so the job must not run on them.', 'Set Limit to web.'],
        facts: ['limit', 'pattern', 'jt'],
      },
      {
        id: 'w3-3', learn: 'A Check job shows what would change, and changes nothing.', title: 'Dry run first', aap: true, jt: ['inventory', 'project', 'playbook', 'credential', 'job_type'], checkFirst: true,
        intro: 'The change board wants to see what will change before anything does. Launch a Check job first, read it, then launch the Run.',
        newHere: ['Job type Check is a dry run: it reports what would change and changes nothing.'],
        hosts: W3_HOSTS, want: FULL_WANT, vars: HALL_VARS, handlers: true,
        goals: ['Every host matches the desired state', 'A Check job ran before the Run', 'The second run changes nothing'],
        hints: ['Set Job type to Check and launch. Then switch it to Run and launch again.'],
        facts: ['check', 'jt', 'idem'],
      },
      {
        id: 'w3-4', learn: 'A schedule runs the job again; an idempotent play fixes only the drift.', title: 'Drift happens', aap: true, jt: ['inventory', 'project', 'playbook', 'credential', 'schedule'],
        intro: 'After your job runs, people will change servers by hand. Give the job template a schedule, so the job runs again by itself and puts things back.',
        newHere: ['A schedule launches the job template again and again. Because site.yml is idempotent, each run fixes only what drifted.'],
        hosts: W3_HOSTS, want: FULL_WANT, vars: HALL_VARS, handlers: true,
        drift: [[{ h: 'web2', op: 'stop', v: 'nginx', text: 'Someone logs in to web2 and stops nginx by hand.' }, { h: 'db1', op: 'install', v: 'telnet', text: 'Someone installs telnet on db1 to debug something.' }]],
        goals: ['Every host matches the desired state', 'The job template was right the first launch', 'The scheduled run fixes only what drifted'],
        hints: ['Set Schedule to Every 15 minutes (or daily).'],
        facts: ['schedule', 'idem', 'jt'],
      },
      {
        id: 'w3-5', learn: 'Set up one job that keeps a fleet right with nobody watching.', title: 'Lights-out operations', aap: true, boss: true, jt: ['inventory', 'project', 'playbook', 'credential', 'job_type', 'limit', 'schedule'],
        intro: 'Twelve hosts, every field, and three waves of hand-made drift through the night. Set it up once, launch it once, and let the schedule keep the fleet right.',
        hosts: [
          ...[1, 2, 3, 4, 5, 6].map((i) => ({ n: `web${i}`, pkgs: i % 2 ? ['nginx'] : ['telnet'], run: i % 3 === 0 ? ['nginx'] : [] })).map((d) => (d.run.length && !d.pkgs.includes('nginx') ? { ...d, run: [] } : d)),
          ...[1, 2, 3, 4, 5, 6].map((i) => ({ n: `db${i}`, g: 'db', pkgs: i % 2 ? [] : ['mariadb-server'], run: i === 4 ? ['mariadb'] : [] })),
        ],
        want: FULL_WANT, vars: HALL_VARS, handlers: true,
        drift: [
          [{ h: 'web3', op: 'stop', v: 'nginx', text: 'Wave 1: web3’s nginx is stopped for a test and forgotten.' }],
          [{ h: 'db5', op: 'dropline', v: '/etc/my.cnf.d/mariadb-server.cnf', text: 'Wave 2: someone edits db5’s config by hand and drops the bind-address line.' }, { h: 'web6', op: 'install', v: 'telnet', text: 'Wave 2: telnet appears on web6.' }],
          [{ h: 'db2', op: 'disable', v: 'mariadb', text: 'Wave 3: mariadb on db2 is disabled at boot.' }],
        ],
        goals: ['Every host matches the desired state', 'The job template was right the first launch', 'Every scheduled run fixes only what drifted'],
        hints: ['Production inventory, the Git project, site.yml, the Machine credential, Run, no limit, and a schedule.'],
        facts: ['schedule', 'jt', 'handler'],
      },
    ],
  },
];
// Easy mode (the default): each puzzle starts with the play almost done, fewer choices, plain words,
// and Show me after two misses. Expert mode is the puzzles as written above, from an empty play.
const T = { // full tasks, for starting plays and Show me
  dnf: (name, state = 'present') => ({ m: 'dnf', name, state }),
  svc: (name, state = 'started', enabled = null) => ({ m: 'service', name, state, enabled }),
  line: (path, line, notify) => (notify === undefined ? { m: 'lineinfile', path, line } : { m: 'lineinfile', path, line, notify }),
  user: (name) => ({ m: 'user', name }),
};
const NGX = '/etc/nginx/nginx.conf', TOK = 'server_tokens off;';
const W3_GOOD = { inventory: 'Production fleet', project: 'Web platform (Git)', playbook: 'site.yml', credential: 'Fleet SSH (Machine)' };
const SHELL_NGX = (cmd) => ({ m: 'shell', cmd });
const ECHO = "echo 'server_tokens off;' >> /etc/nginx/nginx.conf";
// "todo" states the problem, never the fix: the player still decides which module, setting or field.
const EASY = {
  'w1-0': { todo: 'Your play is ready. Press Run.', start: [T.dnf('nginx')],
    sol: [[T.dnf('nginx'), 'dnf installs nginx only where it is missing.']] },
  'w1-1': { todo: 'This play uses a shell command. Run it and watch the second run. Then change the play so the second run changes nothing.', start: [SHELL_NGX('dnf -y install nginx')], vals: { pkg: ['httpd', 'nginx'], cmd: ['dnf -y install nginx'] }, tiles: ['dnf', 'shell'], keyMistake: true,
    sol: [[T.dnf('nginx'), 'The dnf module checks first: name: nginx with state: present installs nginx only where it is missing.']] },
  'w1-2': { todo: 'This play starts nginx, but three servers don’t have it yet. Add what is missing, and think about the order.', start: [T.svc('nginx')], vals: { pkg: ['httpd', 'nginx'], svc: ['nginx'] }, tiles: ['dnf', 'service'],
    sol: [[T.dnf('nginx'), 'First install nginx: a service can only start once its package is there.'], [T.svc('nginx'), 'Then start it: state: started starts nginx only where it is stopped.']] },
  'w1-3': { todo: 'nginx runs now, but after a reboot it won’t come back. Fix the play so it does.', start: [T.dnf('nginx'), T.svc('nginx')], vals: { pkg: ['nginx'], svc: ['nginx'] }, tiles: ['dnf', 'service'],
    sol: [[T.dnf('nginx'), 'Install nginx.'], [T.svc('nginx', 'started', true), 'enabled: true makes nginx start at boot, in the same task that starts it now.']] },
  'w1-4': { todo: 'The config line goes in with a shell echo. Run it twice and look at the second run. Then make the play idempotent.', start: [T.dnf('nginx'), T.svc('nginx', 'started', true), SHELL_NGX(ECHO)], keyMistake: true,
    vals: { pkg: ['nginx'], svc: ['nginx'], file: [NGX, '/etc/motd'], line: [TOK], cmd: [ECHO] }, tiles: ['dnf', 'lineinfile', 'service', 'shell'],
    sol: [[T.dnf('nginx'), 'Install nginx.'], [T.svc('nginx', 'started', true), 'Start nginx and enable it at boot.'], [T.line(NGX, TOK), 'lineinfile puts server_tokens off; in nginx.conf, and adds it only if it’s missing. echo >> adds another copy on every run.']] },
  'w1-5': { todo: 'Compare the desired state with the play: two of its lines aren’t handled yet. Add them.', start: [T.dnf('nginx'), T.line(NGX, TOK), T.svc('nginx', 'started', true)],
    vals: { pkg: ['nginx', 'telnet'], svc: ['nginx'], file: [NGX], line: [TOK], user: ['deploy'], cmd: ['useradd deploy', 'dnf -y remove telnet'] }, tiles: ['dnf', 'lineinfile', 'service', 'user', 'shell'],
    sol: [[T.dnf('nginx'), 'Install nginx.'], [T.line(NGX, TOK), 'Set the config line.'], [T.svc('nginx', 'started', true), 'Start and enable nginx.'], [T.dnf('telnet', 'absent'), 'state: absent removes telnet where it is installed.'], [T.user('deploy'), 'The user module adds deploy only where it is missing.']] },
  'w2-1': { todo: 'Only the database servers may get mariadb-server. Run it as it is and see where it lands, then fix where the play runs.', start: [T.dnf('mariadb-server')], vals: { pkg: ['mariadb-server'] }, tiles: ['dnf'], hosts: 'all',
    solHosts: ['db', 'hosts: db runs the play on the database servers only.'], sol: [[T.dnf('mariadb-server'), 'Install mariadb-server.']] },
  'w2-2': { todo: 'This task puts nginx everywhere. Each group must get its own app, from one task. group_vars on the left has what you need.', start: [T.dnf('nginx')], vals: { pkg: ['nginx', 'mariadb-server', '{{ app_pkg }}'] }, tiles: ['dnf'], hosts: 'all',
    solHosts: ['all', 'hosts: all runs on both groups.'], sol: [[T.dnf('{{ app_pkg }}'), '{{ app_pkg }} is nginx on web servers and mariadb-server on database servers (see group_vars).']] },
  'w2-3': { todo: 'The line goes in, but nginx keeps running its old config. Make nginx load it, without a restart on every run.', start: [T.line(NGX, TOK, null)], vals: { file: [NGX], line: [TOK], svc: ['nginx'] }, tiles: ['lineinfile', 'service'],
    sol: [[T.line(NGX, TOK, 'Restart app'), 'notify: Restart app restarts nginx once at the end, only on servers where the line was added.']] },
  'w2-4': { todo: 'Both apps get installed, but each must also run now and after a reboot, on both tiers. One more task.', start: [T.dnf('{{ app_pkg }}')], vals: { pkg: ['{{ app_pkg }}'], svc: ['nginx', '{{ app_svc }}'] }, tiles: ['dnf', 'service'], hosts: 'all',
    solHosts: ['all', 'hosts: all runs on both groups.'], sol: [[T.dnf('{{ app_pkg }}'), 'Install each group’s app.'], [T.svc('{{ app_svc }}', 'started', true), 'Start each group’s app and enable it at boot.']] },
  'w2-5': { todo: 'Almost there: one line of the desired state isn’t handled by the play yet.', start: [T.dnf('{{ app_pkg }}'), T.line('{{ conf_file }}', '{{ conf_line }}', 'Restart app'), T.svc('{{ app_svc }}', 'started', true)],
    vals: { pkg: ['{{ app_pkg }}', 'telnet'], svc: ['{{ app_svc }}'], file: ['{{ conf_file }}'], line: ['{{ conf_line }}'], cmd: ['dnf -y remove telnet'] }, tiles: ['dnf', 'lineinfile', 'service', 'shell'], hosts: 'all',
    solHosts: ['all', 'hosts: all runs on both groups.'], sol: [[T.dnf('{{ app_pkg }}'), 'Install each group’s app.'], [T.line('{{ conf_file }}', '{{ conf_line }}', 'Restart app'), 'Set each group’s config line, and restart only where it changed.'], [T.svc('{{ app_svc }}', 'started', true), 'Start and enable each app.'], [T.dnf('telnet', 'absent'), 'Remove telnet.']] },
  'w3-1': { todo: 'The project and playbook are filled in. Two fields are empty: choose them so the job reaches your real servers and can log in.', jt: { project: W3_GOOD.project, playbook: 'site.yml' }, solJt: W3_GOOD },
  'w3-2': { todo: 'The template is ready, but tonight no database server may change. One field decides which hosts the job touches.', jt: W3_GOOD, solJt: { ...W3_GOOD, limit: 'web' } },
  'w3-3': { todo: 'The change board wants to see what would change before anything does, and then the real change.', jt: W3_GOOD, solJt: W3_GOOD },
  'w3-4': { todo: 'After this job runs, people will change servers by hand. Make the template put that right by itself.', jt: W3_GOOD, solJt: { ...W3_GOOD, schedule: 'Every 15 minutes' } },
  'w3-5': { todo: 'Inventory, project, playbook and credentials are set. Choose the rest for a night with nobody at the keyboard.', jt: W3_GOOD, solJt: { ...W3_GOOD, job_type: 'Run', limit: '(none)', schedule: 'Every 15 minutes' } },
};
const JT_WHY = {
  inventory: 'Production fleet is the inventory with your real servers; Staging lab is a different set of hosts.',
  project: 'site.yml lives in the Web platform Git project.',
  playbook: 'site.yml is the play from the Data Hall that brings every server to its desired state.',
  credential: 'Fleet SSH is the Machine credential that lets the job log in to the servers.',
  job_type: 'Run makes the changes; Check only reports what would change.',
  limit: 'The limit decides which servers in the inventory the job touches.',
  schedule: 'A schedule launches the job again by itself, so drift gets fixed with nobody at the keyboard.',
};
const isEasy = () => booth || store.mode !== 'expert';
const PLAIN = { dnf: 'Install or remove a package', service: 'Start or stop a service', lineinfile: 'Put a line in a file', user: 'Add a user account', shell: 'Run a command (shortcut)' };
const VALHINT = {
  state: { present: 'install it', absent: 'remove it', started: 'start it if it is stopped', restarted: 'restart it on every run', stopped: 'stop it', null: 'leave it as it is' },
  enabled: { true: 'start at boot', false: 'don’t start at boot', null: 'leave it as it is' },
  notify: { 'Restart app': 'restart the app if this task changed something', null: 'no restart' },
  hosts: { all: 'every server', web: 'web servers only', db: 'database servers only' },
  Inventory: { 'Production fleet': 'your real servers', 'Staging lab': 'a separate test lab' },
  Project: { 'Web platform (Git)': 'where site.yml lives', 'Sandbox experiments': 'someone’s experiments' },
  Playbook: { 'site.yml': 'the play from the Data Hall', 'ping.yml': 'only checks the connection', 'scratch.yml': 'just prints a message' },
  Credentials: { 'Fleet SSH (Machine)': 'lets the job log in', '(none)': 'no way to log in' },
  'Job type': { Run: 'make the changes', Check: 'dry run: only report' },
  Limit: { '(none)': 'every server in the inventory', web: 'web servers only', db: 'database servers only', web2: 'just web2' },
  Schedule: { '(none)': 'run once', 'Every 15 minutes': 'run again every 15 minutes', 'Daily at 02:00': 'run again every night' },
};
const valHint = (label, v) => { if (!isEasy()) return ''; if (typeof v === 'string' && v.startsWith('{{')) return 'each group’s own value'; return (VALHINT[label] || {})[String(v)] || ''; };
const ALL_LEVELS = WORLDS.flatMap((w, wi) => w.levels.map((l, idx) => ({ ...l, world: w, wi, idx })));
const levelsOf = (w) => w.levels.filter((l) => !l.easyOnly || isEasy());
const posOf = (lv) => levelsOf(lv.world).findIndex((l) => l.id === lv.id);
const levelById = (id) => ALL_LEVELS.find((l) => l.id === id);

// ================= the facts (checked against the docs, see docs/facts.md) =================
const DOC = {
  intro: 'https://docs.ansible.com/projects/ansible/latest/playbook_guide/playbooks_intro.html',
  rhpb: 'https://docs.redhat.com/en/documentation/red_hat_ansible_automation_platform/2.7/get_started-assembly_intro_to_playbooks',
  rhwrite: 'https://docs.redhat.com/en/documentation/red_hat_ansible_automation_platform/2.7/get_started-proc_gs_write_playbook',
  lint: 'https://docs.ansible.com/projects/lint/rules/no-changed-when/',
  svc: 'https://docs.ansible.com/projects/ansible/latest/collections/ansible/builtin/service_module.html',
  line: 'https://docs.ansible.com/projects/ansible/latest/collections/ansible/builtin/lineinfile_module.html',
  handlers: 'https://docs.ansible.com/projects/ansible/latest/playbook_guide/playbooks_handlers.html',
  inventory: 'https://docs.ansible.com/projects/ansible/latest/inventory_guide/intro_inventory.html',
  patterns: 'https://docs.ansible.com/projects/ansible/latest/inventory_guide/intro_patterns.html',
  check: 'https://docs.ansible.com/projects/ansible/latest/playbook_guide/playbooks_checkmode.html',
  jt: 'https://docs.redhat.com/en/documentation/red_hat_ansible_automation_platform/2.7/get_started-con_gs_auto_dev_job_templates',
  sched: 'https://docs.redhat.com/en/documentation/red_hat_ansible_automation_platform/2.7/develop-assembly_ug_controller_schedules',
  machine: 'https://docs.redhat.com/en/documentation/red_hat_ansible_automation_platform/2.7/secure-con_controller_access_machine_credentials_playbook',
};
const FACT = {
  idem: { t: 'Most Ansible modules check whether the desired state is already reached and do nothing if it is. That is idempotency: run a play once or many times, the outcome is the same.', u: DOC.intro, s: 'Ansible playbooks: desired state and idempotency' },
  recap: { t: 'At the end of every run, PLAY RECAP counts each host’s results: ok, changed, unreachable, failed, skipped, rescued and ignored.', u: DOC.rhwrite, s: 'Red Hat Ansible Automation Platform 2.7: Write a playbook' },
  shell: { t: 'shell and command run any command, so they can’t tell whether anything changed. Prefer a module that checks the state; if you must use shell, tell Ansible when it really changed something (changed_when, creates).', u: DOC.lint, s: 'Ansible Lint: no-changed-when' },
  order: { t: 'Tasks run in the order they are written. Each task calls one module, and a play maps an ordered list of tasks to a group of hosts.', u: DOC.rhpb, s: 'Red Hat Ansible Automation Platform 2.7: Get started with playbooks' },
  failhost: { t: 'If a task fails on a host, Ansible takes that host out of the rest of the playbook. The other hosts carry on.', u: DOC.intro, s: 'Ansible playbooks: task execution' },
  svc: { t: 'In the service module, started and stopped run commands only when needed. restarted always bounces the service, so it reports changed every time.', u: DOC.svc, s: 'ansible.builtin.service module' },
  module: { t: 'A module is the unit of code Ansible runs on a managed node. Thousands of them ship in collections, each with a fully qualified name like ansible.builtin.service.', u: DOC.rhpb, s: 'Red Hat Ansible Automation Platform 2.7: Get started with playbooks' },
  line: { t: 'lineinfile makes sure a particular line is in a file, and adds it only when it’s missing. An echo >> in shell adds it again on every run.', u: DOC.line, s: 'ansible.builtin.lineinfile module' },
  pattern: { t: 'A play’s hosts: line is a pattern: a host, a group, several groups, or all. Ansible runs the play on every inventory host the pattern matches.', u: DOC.patterns, s: 'Patterns: targeting hosts and groups' },
  groupvars: { t: 'When every host in a group shares a value, set it once as a group variable. A task written with {{ app_pkg }} then fits every group.', u: DOC.inventory, s: 'How to build your inventory: group variables' },
  handler: { t: 'Handlers are tasks that run only when notified by a task that changed something. They run after the play’s tasks, and only once, however many tasks notified them.', u: DOC.handlers, s: 'Handlers: running operations on change' },
  unreach: { t: 'A host Ansible can’t connect to is counted as unreachable, apart from failures. The play carries on with the hosts it can reach.', u: DOC.intro, s: 'Ansible playbooks: task execution' },
  jt: { t: 'A job template combines a playbook from a project with the inventory to run against, the credentials to log in with, and other settings, so the same job runs the same way every time.', u: DOC.jt, s: 'Red Hat Ansible Automation Platform 2.7: job templates' },
  machine: { t: 'Machine credentials let automation controller log in to the hosts it manages: an SSH user name with a password or SSH key, and privilege escalation.', u: DOC.machine, s: 'Red Hat Ansible Automation Platform 2.7: Machine credential type' },
  limit: { t: 'A job template’s Limit is a host pattern that narrows the hosts the playbook manages: web runs on the web group only.', u: DOC.jt, s: 'Red Hat Ansible Automation Platform 2.7: job templates (Limit)' },
  check: { t: 'Job type Check is a dry run: it reports the changes the playbook would make without making them. Because nothing is installed, a task that needs an earlier change (a service whose package isn’t there yet) fails in a dry run; a playbook can skip such a task with when: not ansible_check_mode.', u: DOC.check, s: 'Ansible: Validating tasks: check mode' },
  schedule: { t: 'A job template can have schedules that launch it again by themselves. With an idempotent playbook, each run changes only what drifted.', u: DOC.sched, s: 'Red Hat Ansible Automation Platform 2.7: Schedule recurring automation' },
};
const FACTS_CHECKED = '2026-12-14';

// ================= state of the current level =================
const S = { gen: 0, level: null, hosts: [], play: [], phase: 'edit', tries: 0, hintN: 0, sel: -1, clock: 0, clockT: null, boothRun: null, playHosts: 'web', jt: {}, launches: 0, failedLaunch: false, checked: false, res: null, misses: 0, shown: false };
const L = () => S.level;
const isAap = () => !!(L() && L().aap);
const freshHosts = () => L().hosts.map((d) => mkHost(d));

function startLevel(id) {
  const raw = levelById(id); if (!raw) return;
  const ez = isEasy() ? EASY[id] : null;
  const lv = ez ? { ...raw, easy: ez, tiles: ez.tiles || raw.tiles, vals: { ...raw.vals, ...(ez.vals || {}) } } : raw;
  S.gen++; S.level = lv; S.hosts = freshHosts(); S.play = ez && ez.start ? ez.start.map((t) => ({ ...t })) : []; S.misses = 0; S.shown = false; S.hl = null; S.phase = 'edit'; S.tries = 0; S.hintN = 0; S.sel = -1; S.res = null;
  S.playHosts = lv.defHosts || (lv.want && !Array.isArray(lv.want) ? 'all' : 'web');
  S.jt = {}; S.launches = 0; S.failedLaunch = false; S.checked = false;
  if (lv.aap) for (const k of lv.jt) S.jt[k] = (ez && ez.jt && ez.jt[k]) || ((k === 'job_type') ? 'Run' : (k === 'limit' || k === 'schedule') ? '(none)' : null);
  if (ez && ez.hosts) S.playHosts = ez.hosts;
  if (!store.lookPinned) setLook(lv.world.look);
  hideCard(); render(); music.start(lv.world.id);
  if (booth) startClock(75);
  showCard(() => [
    h('div', { class: 'kicker', text: `World ${lv.wi + 1} · ${lv.world.name} · Puzzle ${posOf(lv) + 1} of ${levelsOf(lv.world).length}` }),
    h('h2', { text: lv.title }), h('p', { class: 'lead', text: lv.intro }),
    h('p', { class: 'lv-learn' }, h('b', { text: 'You’ll learn: ' }), lv.learn),
    posOf(lv) === 0 || (S.boothRun && S.boothRun.i === 0) ? h('details', { class: 'world-goals' }, h('summary', { text: `${lv.world.name}: what this world teaches` }), h('ul', { class: 'learn' }, lv.world.learn.map((t) => h('li', { text: t })))) : null,
    lv.note ? h('p', { class: 'note', text: lv.note }) : null,
    lv.newHere ? h('div', { class: 'newhere' }, h('b', { text: posOf(lv) === 0 && lv.wi === 0 ? 'How it works' : 'New here' }), h('ul', null, lv.newHere.map((t) => h('li', { text: t })))) : null,
    ez ? h('p', { class: 'todo' }, h('b', { text: 'Your job: ' }), ez.todo) : null,
    h('div', { class: 'row' }, btn('Start', () => { hideCard(); coach(); }, 'cta')),
  ], false, 'other');
}
function resetBench() { S.hosts = freshHosts(); S.phase = 'edit'; S.res = null; render(); }

// ================= the settings picker: every choice visible =================
let picker = null;
function closePicker(refocus = true) { if (!picker) return; const a = picker.anchor; picker.el.remove(); picker = null; if (refocus && a && a.isConnected) a.focus(); }
function openPicker(anchor, label, opts, cur, onPick) {
  const hintOf = (v) => valHint(label, v);
  closePicker(false);
  const el = h('div', { class: 'picker panel', role: 'listbox', 'aria-label': `Choose ${label}` },
    h('div', { class: 'kicker', style: 'padding:4px 6px 6px', text: `Choose ${label}` }),
    opts.map((v) => h('button', {
      type: 'button', role: 'option', class: `opt ${v === cur ? 'cur' : ''}`, 'aria-selected': String(v === cur),
      onclick: () => { closePicker(false); onPick(v); },
    }, h('span', { class: 'tick', 'aria-hidden': 'true', text: v === cur ? '✓' : '' }), h('span', { class: 'mono', text: show(v) }), hintOf(v) ? h('span', { class: 'hint', text: hintOf(v) }) : null)));
  document.body.append(el);
  const r = anchor.getBoundingClientRect(); const W = innerWidth, H = innerHeight;
  if (W <= 600) { el.classList.add('sheet'); }
  else {
    const w = Math.max(220, Math.min(380, el.offsetWidth)); el.style.width = w + 'px';
    let left = Math.min(Math.max(8, r.left), W - w - 8); let top = r.bottom + 6;
    if (top + el.offsetHeight > H - 8) top = Math.max(8, r.top - el.offsetHeight - 6);
    el.style.left = left + 'px'; el.style.top = top + 'px';
  }
  picker = { el, anchor };
  const first = el.querySelector('.opt.cur') || el.querySelector('.opt'); first.focus();
  store.pickerUsed = (store.pickerUsed || 0) + 1; save();
  sfx(600, .05, 'sine');
}
document.addEventListener('pointerdown', (e) => { if (picker && !picker.el.contains(e.target) && e.target !== picker.anchor && !picker.anchor.contains(e.target)) closePicker(false); }, true);

// ================= rendering the board =================
function hostCard(x, res) {
  const want = wantFor(x);
  const r = res && res.r;
  const compact = S.hosts.length * Math.max(...S.hosts.map((y) => wantFor(y).length)) > 30;
  return h('div', { class: `host ${compact ? 'compact' : ''} ${r || ''} ${(res && res.out) || (x.down && !r) ? 'out' : ''}`, 'data-host': x.name, role: 'listitem', 'aria-label': `${x.name}, group ${x.group}${x.down ? ', unreachable' : ''}: ${want.map((c) => `${checkText(c)} ${CHECKS[c.k].test(x, c) ? 'yes' : 'no'}`).join(', ')}` },
    h('div', { class: 'hn' }, x.name, r ? h('span', { class: `chip ${r}`, text: r }) : x.down ? h('span', { class: 'chip unreachable', text: 'down' }) : null),
    h('div', { class: 'grp', text: `group: ${x.group}` }),
    h('ul', { 'aria-hidden': compact ? 'true' : null }, want.map((c) => { const y = CHECKS[c.k].test(x, c); return h('li', { class: y ? 'y' : 'n', title: compact ? checkText(c) : null }, compact ? h('span', { class: 'ci', text: CHECKS[c.k].ico }) : null, h('span', { class: 'm', 'aria-hidden': 'true', text: y ? '✓' : '✗' }), compact ? null : checkText(c)); })),
  );
}
function taskEl(t, i) {
  const m = MODULES[t.m]; const bad = m.invalid && m.invalid(t);
  return h('li', { class: `task ${bad ? 'err' : ''} ${S.sel === i ? 'sel' : ''}`, 'data-i': i, 'aria-label': `Task ${i + 1}: ${m.fq}` },
    h('div', { class: 'num', title: 'Drag to reorder', 'aria-hidden': 'true', text: i + 1 }),
    h('div', null,
      isEasy() ? h('div', { class: 'plainT', text: m.title(t) }) : null,
      h('div', { class: 'mod', text: m.fq.replace('ansible.builtin.', '') }),
      h('div', { class: 'params' }, fieldsOf(t).map((f) => {
        const v = t[f[0]]; const vs = fieldVals(f);
        if (vs.length <= 1 && v === vs[0]) return h('span', { class: 'pv fixed', 'aria-label': `${f[0]}: ${show(v)}` }, h('span', { class: 'k', text: `${f[0]}:` }), h('span', { class: 'v', text: show(v) }));
        return h('button', {
          class: `pv ${v == null ? 'off' : ''}`, type: 'button', 'aria-haspopup': 'listbox', 'aria-label': `${f[0]}: ${show(v)}. Tap to choose a value.`,
          onclick: (e) => choose(i, f, e.currentTarget),
        }, h('span', { class: 'k', text: `${f[0]}:` }), h('span', { class: 'v', text: show(v) }), h('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' }));
      })),
    ),
    h('div', { class: 'acts' },
      btn('↑', () => move(i, -1), 'ib', { 'aria-label': `Move task ${i + 1} up`, disabled: i === 0 }),
      btn('✕', () => removeTask(i), 'ib', { 'aria-label': `Remove task ${i + 1}` }),
    ),
    bad ? h('div', { class: 'why', text: bad }) : null,
  );
}
const yq = (v) => (typeof v === 'string' && /[:'#{]/.test(v) ? `"${v}"` : v);
function yamlText(tasks, hostsPat, editable) {
  const lv = L(); const out = [];
  out.push(['c', isAap() ? '# site.yml (in the Web platform Git project)' : `# ${lv.title}`]);
  out.push(['', `- name: ${lv.world.name}`], [editable && S.hl && S.hl.i === 'hosts' ? 'hl' : '', `  hosts: ${hostsPat}`], ['', '  become: true'], ['', '  tasks:']);
  if (!tasks.length) out.push(['c', '    # add a task']);
  // the task (or the one setting) you just changed is highlighted, so every pick shows up in the YAML
  const hl = editable && S.hl ? S.hl : null;
  const mark = (c, i, f) => (hl && hl.i === i && (hl.f == null || hl.f === f) ? `${c} hl`.trim() : c);
  tasks.forEach((t, i) => {
    const m = MODULES[t.m];
    out.push([mark('', i, 'name:'), `    - name: ${m.title(t)}`], [mark('k', i, 'mod'), `      ${m.fq}:`]);
    for (const [k] of MODULES[t.m].fields) if (t[k] != null) out.push([mark('', i, k), `        ${k}: ${yq(t[k])}`]);
    if (t.notify || (hl && hl.i === i && hl.f === 'notify')) out.push([mark('', i, 'notify'), `      notify: ${t.notify || '(none)'}`]);
  });
  if (lv.handlers && (tasks.some((t) => t.notify) || isAap())) {
    out.push(['', '  handlers:'], ['', `    - name: ${HANDLER.name}`], ['k', '      ansible.builtin.service:'], ['', `        name: "${HANDLER.svc}"`], ['', '        state: restarted']);
  }
  return out;
}
function fillYaml(pre, lines) {
  pre.textContent = ''; for (const [c, s] of lines) pre.append(c ? h('span', { class: c, text: s }) : s, '\n');
  const hl = pre.querySelector('.hl'); if (hl) pre.scrollTop = Math.max(0, hl.offsetTop - pre.clientHeight / 3);
}
function renderYaml() { const pre = $('#yaml'); if (pre) fillYaml(pre, isAap() ? yamlText(SITE_PLAY, 'all', false) : yamlText(S.play, S.playHosts, true)); }
function wantPanel(lv) {
  const rows = (list) => h('ul', null, list.map((c) => h('li', null, h('span', { class: 'ico', 'aria-hidden': 'true', text: CHECKS[c.k].ico }), h('code', { text: checkText(c) }))));
  const grouped = !Array.isArray(lv.want);
  return h('section', { class: 'panel want', 'aria-labelledby': 'wantH' },
    h('h2', { id: 'wantH' }, 'Desired state'),
    h('div', { class: 'body' },
      grouped ? Object.entries(lv.want).map(([g, list]) => [h('div', { class: 'kicker grp-h', text: `group ${g}` }), rows(list)]) : rows(lv.want),
      h('div', { class: 'par', text: lv.aap ? 'Each group has its own desired state.' : `${grouped ? '' : 'On every host. '}Par: ${lv.par} task${lv.par > 1 ? 's' : ''}.` }),
      lv.hosts.length > 6 ? h('div', { class: 'par', text: 'With this many hosts, each one shows these icons with ✓ done or ✗ not yet.' }) : null),
  );
}
function varsPanel(lv) {
  if (!lv.vars) return null;
  return h('section', { class: 'panel', 'aria-labelledby': 'varsH' },
    h('h2', { id: 'varsH' }, 'group_vars'),
    h('div', { class: 'body' }, Object.entries(lv.vars).map(([g, vs]) => h('div', { class: 'vars' }, h('div', { class: 'kicker grp-h', text: `group ${g}` }),
      h('div', { class: 'mono vlist' }, Object.entries(vs).map(([k, v]) => h('div', null, h('span', { class: 'k', text: `${k}: ` }), v)))))));
}
function render() {
  const lv = L(); if (!lv) return;
  closePicker(false);
  $('#where').textContent = `${lv.world.name} · ${lv.title}`;
  const main = $('#main'); main.textContent = '';
  const left = [wantPanel(lv), varsPanel(lv)];
  if (!lv.aap) {
    left.push(h('section', { class: 'panel', 'aria-labelledby': 'trayH' },
      h('h2', { id: 'trayH' }, isEasy() ? 'Tasks you can add ' : 'Modules ', h('span', { class: 'kicker', text: 'tap to add' })),
      h('div', { class: 'body' }, h('div', { class: 'tray', id: 'tray' }, lv.tiles.map((k, n) => h('button', {
        class: `tile ${k}`, type: 'button', 'data-m': k, 'aria-label': `Add ${MODULES[k].fq}: ${MODULES[k].blurb}`, 'aria-keyshortcuts': String(n + 1),
      }, isEasy() ? [h('b', { class: 'plain', text: `＋ ${PLAIN[k]}` }), h('small', { class: 'mono', text: k })] : [h('b', { text: `＋ ${k}` }), h('small', { text: MODULES[k].blurb })])))),
      h('div', { class: 'body nobooth row', style: 'padding-top:0' }, btn('Hint', hint, 'sec', { id: 'hintB' }), showMeBtn())));
  } else left.push(h('div', { class: 'nobooth row' }, btn('Hint', hint, 'sec', { id: 'hintB' }), showMeBtn()));
  const fleet = h('section', { class: 'panel fleet', 'aria-labelledby': 'fleetH' },
    h('h2', { id: 'fleetH', style: 'padding:0 0 10px' }, 'Fleet ', h('span', { class: 'kicker', text: `${S.hosts.length} hosts` })),
    h('div', { class: 'hosts', role: 'list', id: 'hosts' }, S.hosts.map((x) => hostCard(x, S.res && S.res[x.name]))),
  );
  main.append(h('div', { class: 'board' },
    h('div', { class: 'col want-col' }, left),
    h('div', { class: 'col fleet-col' }, fleet),
    h('div', { class: 'col play-col', id: 'playCol' }, lv.aap ? jtPanel(lv) : playPanel(lv)),
  ));
  renderYaml(); wireTray();
}
function playPanel(lv) {
  const invalid = S.play.some((t) => MODULES[t.m].invalid && MODULES[t.m].invalid(t));
  const tasks = h('ol', { class: 'tasks', id: 'tasks', 'aria-label': 'Your play' }, S.play.length ? S.play.map(taskEl) : h('li', { class: 'empty', text: 'Tap a module to add a task, or drag it here.' }));
  const hostsRow = h('div', { class: 'hostsrow' }, h('span', { class: 'k mono', text: 'hosts:' }),
    lv.hostsChoice ? h('button', { class: 'pv', id: 'hostsB', type: 'button', 'aria-haspopup': 'listbox', 'aria-label': `Play hosts: ${S.playHosts}. Tap to choose.`, onclick: (e) => { if (S.phase !== 'edit') return; openPicker(e.currentTarget, 'hosts', lv.hostsChoice, S.playHosts, (v) => { S.playHosts = v; S.hl = { i: 'hosts' }; S.res = null; render(); say(`hosts: ${v}`); $('#hostsB').focus(); coach(); }); } },
      h('span', { class: 'v', text: S.playHosts }), h('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' }))
      : h('span', { class: 'mono', text: S.playHosts }));
  return h('section', { class: 'panel play', 'aria-labelledby': 'playH' },
    h('h2', { id: 'playH' }, 'Your play ', h('span', { class: 'kicker', text: `${S.play.length} task${S.play.length === 1 ? '' : 's'} · par ${lv.par}` })),
    lv.easy ? h('p', { class: 'todo', style: 'margin:0 14px 10px' }, h('b', { text: 'Your job: ' }), lv.easy.todo) : null,
    hostsRow, tasks,
    S.play.length ? h('p', { class: 'tip', text: '▾ Tap any setting to choose another value.' }) : null,
    h('details', { class: 'yamlbox', open: booth || store.yamlOpen !== false ? true : null, ontoggle: (e) => { if (!booth) { store.yamlOpen = e.target.open; save(); } } },
      h('summary', { class: 'sum' }, 'Your play as Ansible YAML'), h('pre', { class: 'yaml', id: 'yaml', 'aria-label': 'Your play as Ansible YAML. The line you just changed is highlighted.' })),
    h('div', { class: 'foot' },
      h('button', { class: 'cta', type: 'button', id: 'runB', onclick: runPlay, disabled: !S.play.length || invalid || S.phase !== 'edit' ? true : null, 'aria-keyshortcuts': 'R' }, '▶ Run'),
      booth ? h('span', { class: 'clock', id: 'clock', 'aria-live': 'off', text: fmtClock() }) : null,
      S.tries ? btn('Reset the bench', () => { resetBench(); toast('A fresh copy of the fleet.'); }, 'sec') : null,
    ),
  );
}
function jtPanel(lv) {
  const ready = lv.jt.every((k) => S.jt[k] != null);
  return h('section', { class: 'panel play', 'aria-labelledby': 'playH' },
    h('h2', { id: 'playH' }, 'Job template ', h('span', { class: 'kicker', text: 'Templates' })),
    lv.easy ? h('p', { class: 'todo', style: 'margin:0 14px 10px' }, h('b', { text: 'Your job: ' }), lv.easy.todo) : null,
    h('div', { class: 'jt', id: 'jt' }, lv.jt.map((k) => h('div', { class: 'jtrow' },
      h('span', { class: 'jl', text: JT[k].label }),
      h('button', { class: `pv ${S.jt[k] == null ? 'off' : ''}`, type: 'button', 'data-f': k, 'aria-haspopup': 'listbox', 'aria-label': `${JT[k].label}: ${S.jt[k] == null ? 'not chosen' : S.jt[k]}. Tap to choose.`,
        onclick: (e) => { if (S.phase !== 'edit') return; openPicker(e.currentTarget, JT[k].label, JT[k].opts, S.jt[k], (v) => { S.jt[k] = v; render(); const b = $(`#jt [data-f="${k}"]`); if (b) b.focus(); say(`${JT[k].label}: ${v}`); coach(); }); } },
        h('span', { class: 'v', text: S.jt[k] == null ? 'Choose…' : S.jt[k] }), h('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' }))))),
    h('p', { class: 'tip', text: '▾ Tap each field to choose. Every field must be chosen before you can launch.' }),
    h('details', { class: 'yamlbox', open: booth || store.yamlOpen !== false ? true : null, ontoggle: (e) => { if (!booth) { store.yamlOpen = e.target.open; save(); } } },
      h('summary', { class: 'sum' }, 'site.yml, the play this job runs'), h('pre', { class: 'yaml', id: 'yaml' })),
    h('div', { class: 'foot' },
      h('button', { class: 'cta', type: 'button', id: 'runB', onclick: runJob, disabled: !ready || S.phase !== 'edit' ? true : null, 'aria-keyshortcuts': 'R' }, '🚀 Launch'),
      booth ? h('span', { class: 'clock', id: 'clock', text: fmtClock() }) : null,
      S.launches ? h('span', { class: 'par', text: `${S.launches} launch${S.launches > 1 ? 'es' : ''}` }) : null,
    ),
  );
}

// ================= editing the play =================
function addTask(m, at = S.play.length) {
  if (S.phase !== 'edit' || isAap() || !L().tiles.includes(m)) return;
  if (S.play.length >= 9) { toast('Nine tasks is the limit here.'); return; }
  S.play.splice(at, 0, { m, ...MODULES[m].def(L()) }); S.sel = at; S.hl = { i: at, f: null }; S.res = null; sfx(520, .08, 'sine');
  render(); say(`Added ${MODULES[m].fq} as task ${at + 1}. Tap its settings to choose values.`); coach();
  const el = $(`#tasks [data-i="${at}"] .pv`); if (el && !matchMedia('(pointer: coarse)').matches) el.focus();
}
function choose(i, f, anchor) {
  if (S.phase !== 'edit') return;
  const t = S.play[i];
  openPicker(anchor, f[0], fieldVals(f), t[f[0]], (v) => {
    t[f[0]] = v; S.sel = i; S.hl = { i, f: f[0] }; S.res = null; sfx(660, .05, 'sine'); render();
    const b = $$(`#tasks [data-i="${i}"] .pv`)[fieldsOf(t).findIndex((x) => x[0] === f[0])]; if (b && b.tagName === 'BUTTON') b.focus();
    say(`${f[0]}: ${show(v)}`); coach();
  });
}
// keyboard and test shortcut: step a setting to its next value
function cycle(i, f) { const t = S.play[i]; const vals = fieldVals(f); t[f[0]] = vals[(vals.indexOf(t[f[0]]) + 1) % vals.length]; render(); }
function move(i, d) {
  const j = i + d; if (S.phase !== 'edit' || j < 0 || j >= S.play.length) return;
  [S.play[i], S.play[j]] = [S.play[j], S.play[i]]; S.sel = j; S.hl = { i: j, f: null }; render();
  const b = $(`#tasks [data-i="${j}"] .acts .ib`); if (b && !b.disabled) b.focus(); say(`Moved to position ${j + 1}.`);
}
function removeTask(i) {
  if (S.phase !== 'edit') return; S.play.splice(i, 1); S.hl = null; S.sel = Math.min(i, S.play.length - 1); render(); say('Task removed.');
  const next = $(`#tasks [data-i="${S.sel}"] .pv`) || $('#tray .tile'); if (next) next.focus();
}
function hint() {
  const hs = L().hints; const t = hs[Math.min(S.hintN, hs.length - 1)]; S.hintN++;
  showCard(() => [h('h2', { text: 'Hint' }), h('p', { text: t }), h('div', { class: 'row' }, btn('Got it', hideCard, 'cta'))], false, 'other');
}

// Show me (Easy mode, after two misses): fixes the next thing that differs from a working play and says why
const canShowMe = () => isEasy() && !!L() && !!L().easy && S.misses >= 2 && !S.boothRun;
function showMeBtn() { return canShowMe() && S.phase === 'edit' ? btn('Show me', showMe, 'sec', { id: 'showB' }) : null; }
const sameTask = (t, st) => !!t && t.m === st.m && Object.keys(st).every((k) => (t[k] ?? null) === (st[k] ?? null));
function showMe() {
  const lv = L(); if (!lv || !lv.easy || S.phase !== 'edit') return;
  const ez = lv.easy; let what = null, why = '';
  if (lv.aap) {
    const target = { ...ez.solJt }; if (lv.checkFirst) target.job_type = S.checked ? 'Run' : 'Check';
    const k = lv.jt.find((f) => (target[f] ?? S.jt[f]) !== S.jt[f]);
    if (k) { S.jt[k] = target[k]; what = `${JT[k].label}: ${target[k]}`; why = lv.checkFirst && k === 'job_type' ? (target[k] === 'Check' ? 'Launch a dry run first: Check reports what would change and changes nothing.' : 'The dry run is done: now Run makes the changes.') : JT_WHY[k]; }
    else { what = 'Launch'; why = 'Every field is right. Press Launch.'; }
  } else if (ez.solHosts && S.playHosts !== ez.solHosts[0]) { S.playHosts = ez.solHosts[0]; what = `hosts: ${ez.solHosts[0]}`; why = ez.solHosts[1]; }
  else {
    const i = ez.sol.findIndex(([st], j) => !sameTask(S.play[j], st));
    if (i < 0) { if (S.play.length > ez.sol.length) { const sh = S.play.slice(ez.sol.length).some((t) => t.m === 'shell'); S.play.length = ez.sol.length; what = sh ? 'Remove the shell task' : 'Remove the extra tasks'; why = sh ? 'The module task above already does its job and checks first. The shell task would report changed on every run.' : 'The play already does everything it needs; extra tasks only cost the par star.'; } else { what = 'Run'; why = 'The play is right. Press Run.'; } }
    else {
      const [st, w] = ez.sol[i]; const later = S.play.findIndex((t, j) => j > i && sameTask(t, st));
      if (later > 0) S.play.splice(later, 1);
      if (S.play[i] && S.play[i].m === st.m && later < 0) S.play[i] = { ...st }; else S.play.splice(i, 0, { ...st });
      what = `Task ${i + 1}: ${MODULES[st.m].title(st)}`; why = w;
    }
  }
  S.shown = true; S.res = null; render();
  showCard(() => [h('div', { class: 'kicker', text: 'Show me' }), h('h2', { text: what }), h('p', { text: why }), h('p', { class: 'par', text: 'Using Show me costs the middle star, not the gold.' }),
    h('div', { class: 'row' }, btn('Got it', hideCard, 'cta'))], false, 'other');
}

// drag a tile from the tray (or a task by its number) into the play
let drag = null;
function wireTray() {
  for (const t of $$('#tray .tile')) {
    t.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = { kind: 'new', m: t.dataset.m, x: e.clientX, y: e.clientY, el: t, on: false }; });
    t.addEventListener('click', () => { if (t._dragged) { t._dragged = false; return; } addTask(t.dataset.m); });
  }
  for (const n of $$('#tasks .task .num')) {
    n.addEventListener('pointerdown', (e) => { const i = +n.parentElement.dataset.i; drag = { kind: 'move', i, x: e.clientX, y: e.clientY, el: n.parentElement, on: false }; });
  }
}
function dropIndex(y) {
  const items = $$('#tasks .task'); for (const it of items) { const r = it.getBoundingClientRect(); if (y < r.top + r.height / 2) return +it.dataset.i; } return items.length;
}
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
    drag.on = true; drag.ghost = drag.el.cloneNode(true); drag.ghost.classList.add('ghost'); drag.ghost.style.width = drag.el.offsetWidth + 'px'; document.body.append(drag.ghost);
  }
  if (!drag.on) return;
  e.preventDefault();
  drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
  $$('.drop-line').forEach((d) => d.remove());
  const list = $('#tasks'); if (!list) return; const r = list.getBoundingClientRect();
  if (e.clientX >= r.left - 20 && e.clientX <= r.right + 20 && e.clientY >= r.top - 30 && e.clientY <= r.bottom + 30) {
    const at = dropIndex(e.clientY); const items = $$('#tasks .task'); const line = h('li', { class: 'drop-line', 'aria-hidden': 'true' });
    if (items[at]) items[at].before(line); else list.append(line);
    drag.at = at;
  } else drag.at = null;
});
document.addEventListener('pointerup', () => {
  if (!drag) return; const d = drag; drag = null;
  $$('.drop-line').forEach((x) => x.remove()); if (d.ghost) d.ghost.remove();
  if (!d.on) return;
  d.el._dragged = true; setTimeout(() => { d.el._dragged = false; }, 50);
  if (d.at == null) return;
  if (d.kind === 'new') addTask(d.m, d.at);
  else { const [t] = S.play.splice(d.i, 1); const at = d.at > d.i ? d.at - 1 : d.at; S.play.splice(at, 0, t); S.sel = at; S.hl = { i: at, f: null }; render(); say(`Moved to position ${at + 1}.`); }
});

// ================= running a play =================
const STARS = '*'.repeat(30);
// Runs tasks on hosts (changed in place unless check mode). Returns the log, stats and per-step results.
function runOnce(hosts, { tasks, check = false, name, failAll = null, only = null } = {}) {
  const lv = L(); const lines = []; const stats = {}; const out = new Set(); const steps = []; const notified = new Set();
  const inPlay = hosts.filter((x) => !only || only(x));
  // Check mode changes nothing, so every task sees the host as it really is: a package an earlier task
  // "would install" isn't there, and a task that needs it fails, as it does with real check mode.
  const H = (x) => (check ? cloneHost(x) : x);
  for (const x of inPlay) stats[x.name] = { ok: 0, changed: 0, unreachable: 0, failed: 0, skipped: 0, rescued: 0, ignored: 0 };
  lines.push(['h', `PLAY [${name || lv.world.name}] ${STARS}`], ['', '']);
  if (!inPlay.length) lines.push(['changed', 'skipping: no hosts matched'], ['', '']);
  lines.push(['h', `TASK [Gathering Facts] ${STARS}`]);
  const g = {};
  for (const x of inPlay) {
    if (x.down || failAll) {
      stats[x.name].unreachable++; out.add(x.name); g[x.name] = { r: 'unreachable' };
      lines.push(['failed', `fatal: [${x.name}]: UNREACHABLE! => {"changed": false, "msg": ${JSON.stringify(failAll || `Failed to connect to the host via ssh: ssh: connect to host ${x.name} port 22: No route to host`)}, "unreachable": true}`]);
    } else { stats[x.name].ok++; g[x.name] = { r: 'ok' }; lines.push(['ok', `ok: [${x.name}]`]); }
  }
  // runOnce changes the hosts at once; each step keeps a copy of them as they were after it, so the
  // replay in showRun paints the fleet task by task instead of showing the final state from the start
  const snapAll = () => Object.fromEntries(hosts.map((x) => [x.name, cloneHost(x)]));
  steps.push({ task: 'Gathering Facts', res: g, snap: snapAll() }); lines.push(['', '']);
  const runTask = (t, title, onlyHosts) => {
    const m = MODULES[t.m]; const res = {};
    lines.push(['h', `${onlyHosts ? 'RUNNING HANDLER' : 'TASK'} [${title}] ${STARS}`]);
    for (const x of inPlay) {
      if (out.has(x.name) || (onlyHosts && !onlyHosts.has(x.name))) { res[x.name] = out.has(x.name) ? { r: null, out: true } : null; continue; }
      let r;
      try { const tr = { m: t.m }; for (const k of Object.keys(t)) tr[k] = resolve(t[k], x); r = m.run(tr, H(x)); }
      catch (e) { if (!e.undef) throw e; r = { r: 'failed', msg: `The task includes an option with an undefined variable. The error was: '${e.undef}' is undefined` }; }
      res[x.name] = r; stats[x.name][r.r]++;
      if (r.r === 'failed') { out.add(x.name); lines.push(['failed', `fatal: [${x.name}]: FAILED! => {"changed": false, "msg": ${JSON.stringify(r.msg || 'failed')}}`]); }
      else { lines.push([r.r, `${r.r}: [${x.name}]`]); if (r.r === 'changed' && t.notify) notified.add(x.name); }
    }
    steps.push({ task: title, res, snap: snapAll() }); lines.push(['', '']);
  };
  for (const t of tasks) runTask(t, MODULES[t.m].title(t));
  if (notified.size && lv.handlers) runTask({ m: 'service', name: HANDLER.svc, state: 'restarted', enabled: null }, HANDLER.name, notified);
  if (check) lines.push(['c', '# Check mode: nothing on the hosts was changed. "changed" means: would change.'], ['c', '# "failed" can mean: needs something an earlier task would have done (check mode installs nothing).'], ['', '']);
  lines.push(['h', `PLAY RECAP ${STARS}`]);
  for (const x of inPlay) {
    const s = stats[x.name]; const cls = s.failed || s.unreachable ? 'failed' : s.changed ? 'changed' : 'ok';
    lines.push([cls, `${x.name.padEnd(8)}: ok=${s.ok}  changed=${s.changed}  unreachable=${s.unreachable}  failed=${s.failed}  skipped=0  rescued=0  ignored=0`]);
  }
  const tot = Object.values(stats).reduce((a, s) => ({ changed: a.changed + s.changed, failed: a.failed + s.failed, unreachable: a.unreachable + s.unreachable }), { changed: 0, failed: 0, unreachable: 0 });
  const changedHosts = Object.entries(stats).filter(([, s]) => s.changed).map(([n]) => n);
  return { lines, stats, steps, tot, out, changedHosts, inPlay };
}
const matchHosts = (pat) => (x) => pat === 'all' || pat === '(none)' || x.group === pat || x.name === pat;
const reached = (hosts) => hosts.filter((x) => !x.down).every(hostOk);

function openLog(title) {
  const col = $('#playCol'); const old = $('#playCol .log'); if (old) old.remove();
  col.append(h('div', { class: 'log', role: 'region', 'aria-label': 'Run output' },
    h('div', { class: 'out', id: 'out', 'aria-live': 'off' }), h('div', { class: 'bar' }, h('span', { id: 'runTitle', class: 'mono', text: title }))));
}
async function runPlay() {
  if (S.phase !== 'edit' || !S.play.length || isAap()) return;
  if (S.play.some((t) => MODULES[t.m].invalid && MODULES[t.m].invalid(t))) return;
  S.phase = 'run'; S.tries++; clearCoach(); closePicker(false); stopClock();
  S.hosts = freshHosts(); S.res = null; render();
  openLog('$ ansible-playbook -i inventory site.yml');
  const only = matchHosts(S.playHosts); const gen = S.gen; // a quit to the title (or the end of the demo) stops the run
  const r1 = runOnce(S.hosts, { tasks: S.play, only });
  await showRun(r1, 1); if (gen !== S.gen) return;
  const ok1 = reached(S.hosts) && r1.tot.failed === 0;
  let r2 = null;
  if (ok1) {
    await printLine(['h', '\n# Run it again: nothing should change.'], 500); if (gen !== S.gen) return;
    $('#runTitle').textContent = '$ ansible-playbook -i inventory site.yml   # second run';
    r2 = runOnce(S.hosts, { tasks: S.play, only });
    await showRun(r2, 2); if (gen !== S.gen) return;
  }
  S.phase = 'done';
  const stars = [ok1, ok1 && S.play.length <= L().par && !S.shown, !!(r2 && r2.tot.changed === 0 && r2.tot.failed === 0)];
  if (!ok1) S.misses++;
  SESSION.runs++;
  levelEnd(stars, analyzePlay(stars, r1, r2));
}
// ================= what went wrong, and the lesson for it =================
// Every miss is named, explained in the moment (the result card stays until the player moves on),
// kept for the end screen, and comes back as a check question later in the same visit.
const CONCEPT = {
  shell: { q: 'w1-idem', right: 'Use a module that checks the state first (dnf, service, lineinfile, user) instead of shell.', why: 'shell can’t tell whether it changed anything, so it reports changed on every run.' },
  restarted: { q: 'w2-restart', right: 'Use state: started, and restart only through a handler, when the config changed.', why: 'state: restarted bounces the service on every run, so it always reports changed.' },
  order: { q: 'w1-order', right: 'Install the package first, then configure and start it.', why: 'Tasks run in the order they are written, and a host whose task fails leaves the play.' },
  hosts: { q: 'w2-pattern', right: 'Set the play’s hosts: to the group that needs the change.', why: 'A play runs only on the hosts its hosts: pattern matches.' },
  notify: { q: 'w2-handler', right: 'Add notify: Restart app to the task that changes the config.', why: 'A running service keeps its old config until it restarts; a handler restarts it only where the config changed.' },
  state: { q: null, right: 'Give every line of the desired state a task.', why: 'A play does only what its tasks say.' },
  limit: { q: 'w3-limit', right: 'Set Limit to the group that may change.', why: 'Limit is a host pattern that narrows the hosts a job runs on.' },
  check: { q: 'w3-check', right: 'Launch a Check job first, read it, then launch the Run.', why: 'Job type Check reports what would change without changing anything.' },
  drift: { q: 'w3-schedule', right: 'Give the job template a schedule.', why: 'A schedule launches the job again; an idempotent play then fixes only what drifted.' },
  jt: { q: null, right: '', why: '' },
};
const SESSION = { runs: 0, misses: [] }; // this visit only, never saved
function noteMiss(m) {
  const lv = L(); const c = CONCEPT[m.c] || {};
  if (SESSION.misses.some((x) => x.lv === lv.id && x.c === m.c && x.what === m.what)) return;
  SESSION.misses.push({ lv: lv.id, world: lv.world.id, where: lv.title, c: m.c, what: m.what, right: m.right || c.right, why: m.why || c.why, q: m.q !== undefined ? m.q : c.q, shown: false });
}
const SHELL_FIX = [['dnf -y install', 'the dnf module with state: present'], ['dnf -y remove', 'the dnf module with state: absent'], ['systemctl enable', 'the service module with state: started and enabled: true'], ['systemctl start', 'the service module with state: started'], ['systemctl restart', 'a handler, notified only when the config changed'], ['echo', 'the lineinfile module'], ['useradd', 'the user module']];
const shellFix = (cmd) => (SHELL_FIX.find(([k]) => cmd.startsWith(k)) || [0, 'a module that checks first'])[1];
const hitsOn = (r, k, what) => { const st = r && r.steps[k + 1]; return st ? Object.values(st.res).filter((x) => x && x.r === what).length : 0; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function analyzePlay(stars, r1, r2) {
  const lv = L(); const tasks = S.play; const bad = S.hosts.filter((x) => !x.down && !hostOk(x));
  const title = (k) => MODULES[tasks[k].m].title(tasks[k]);
  if (!stars[0] && r1.tot.failed) {
    const failed = [...r1.out].filter((n) => !S.hosts.find((x) => x.name === n).down);
    for (let k = 0; k < tasks.length; k++) {
      if (!hitsOn(r1, k, 'failed')) continue;
      const f = Object.values(r1.steps[k + 1].res).find((x) => x && x.r === 'failed');
      const later = tasks.findIndex((t, j) => j > k && t.m === 'dnf' && t.state !== 'absent');
      if (later > k && tasks[k].m !== 'shell' && /Could not find the requested service|does not exist/.test(f.msg || '')) return { why: `${failed.join(', ')} failed at task ${k + 1} (${title(k)}): “${f.msg}” The package it needs is installed by task ${later + 1}, which comes after it. Tasks run top to bottom, and a host that fails leaves the play.`, miss: { c: 'order', what: `Task ${k + 1} (${title(k)}) ran before its package was installed` } };
      if (tasks[k].m === 'shell') return { why: `${failed.join(', ')} failed at task ${k + 1}, shell: ${tasks[k].cmd}: “${f.msg}” A shell command doesn’t check first. ${shellFix(tasks[k].cmd).replace(/^./, (c) => c.toUpperCase())} would.`, miss: { c: 'shell', what: `shell: ${tasks[k].cmd} failed where the job was already done` } };
      return { why: `${failed.join(', ')} failed at task ${k + 1} (${title(k)}): “${f.msg}” A host that fails leaves the rest of the play. Read the run output.`, miss: { c: 'state', what: `Task ${k + 1} (${title(k)}) failed on ${failed.join(', ')}` } };
    }
  }
  if (!stars[0]) {
    const missing = [...new Set(bad.flatMap((x) => wantFor(x).filter((c) => !CHECKS[c.k].test(x, c)).map(checkText)))];
    const base = `${bad.map((x) => x.name).join(', ')} still ${bad.length > 1 ? 'miss' : 'misses'}: ${missing.join(', ')}.`;
    if (lv.hostsChoice && bad.some((x) => !matchHosts(S.playHosts)(x) || wantFor(x).some((c) => c.k === 'nopkg' && !CHECKS.nopkg.test(x, c)))) return { why: `${base} The play’s hosts: pattern decides which servers it runs on.`, miss: { c: 'hosts', what: `hosts: ${S.playHosts} ran the play on the wrong servers` } };
    if (lv.handlers && bad.some((x) => wantFor(x).some((c) => c.k === 'fresh' && !CHECKS.fresh.test(x, c)))) return { why: `${base} The config file changed, but a running service keeps its old config until it restarts.`, miss: { c: 'notify', what: 'The config changed, but the service never restarted to load it' } };
    return { why: base, miss: { c: 'state', what: `The play left out: ${missing.join(', ')}` } };
  }
  if (!stars[2]) {
    const again = tasks.map((t, k) => ({ t, k, n: hitsOn(r2, k, 'changed'), f: hitsOn(r2, k, 'failed') })).filter((x) => x.n || x.f);
    const lines = again.map(({ t, k, n, f }) => (t.m === 'shell'
      ? `Task ${k + 1}, shell: ${t.cmd}, ${n ? `reported changed on ${plural(n, 'host')} again` : `failed on ${plural(f, 'host')}`}. A shell command can’t tell whether anything changed${t.cmd.startsWith('echo') ? ', and echo >> really added a second copy of the line' : ''}. Use ${shellFix(t.cmd)}.`
      : t.m === 'service' && t.state === 'restarted' ? `Task ${k + 1} restarts ${t.name} on every run (state: restarted), so it always reports changed. Use state: started${lv.handlers ? ', and let a handler restart it only when the config changed' : ''}.`
        : `Task ${k + 1} (${title(k)}) changed ${plural(n, 'host')} again.`));
    const first = again[0];
    const c = again.some((x) => x.t.m === 'shell') ? 'shell' : 'restarted';
    const what = !first ? 'The second run changed something' : first.t.m === 'shell' ? `shell: ${first.t.cmd} changed again on the second run` : `state: restarted restarted ${first.t.name} again on the second run`;
    return { why: `The second run changed ${plural(r2.tot.changed, 'thing')}${r2.tot.failed ? ` and failed ${r2.tot.failed} time${r2.tot.failed > 1 ? 's' : ''}` : ''}: the play isn’t idempotent. ${lines.join(' ')}`, miss: { c, what } };
  }
  if (!stars[1]) return { why: `Idempotent! Now try it in ${plural(lv.par, 'task')}.` };
  const down = S.hosts.filter((x) => x.down).map((x) => x.name);
  return { why: down.length ? `${down.join(', ')} was unreachable and didn’t count. When it’s back, the same play brings it in line.` : '' };
}

// ================= World 3: launching a job template =================
async function runJob() {
  const lv = L(); if (S.phase !== 'edit' || !isAap() || !lv.jt.every((k) => S.jt[k] != null)) return;
  S.phase = 'run'; S.launches++; clearCoach(); closePicker(false); stopClock();
  const jt = S.jt; const type = jt.job_type || 'Run'; const limit = jt.limit || '(none)';
  const gen = S.gen, gone = () => gen !== S.gen; // a quit, or another puzzle, stops the job where it is
  openLog(`Job #${100 + S.launches} · ${type}`);
  const fail = async (lines, msg, field) => {
    for (const l of lines) { await printLine(l, 60); if (gone()) return; }
    S.failedLaunch = true; S.phase = 'edit'; S.misses++; SESSION.runs++;
    noteMiss({ c: 'jt', what: `${JT[field].label}: ${jt[field]}. ${msg.split('. ')[0].replace(/\.$/, '')}`, right: `${JT[field].label}: ${(lv.easy && lv.easy.solJt[field]) || W3_GOOD[field]}`, why: JT_WHY[field], q: null });
    showCard(() => [h('div', { class: 'kicker', text: `Job #${100 + S.launches}` }), h('h2', { text: 'The job didn’t do what you wanted' }), h('p', { text: msg }),
      h('div', { class: 'row' }, btn('Fix the job template', () => { hideCard(); render(); }, 'cta'), btn('Hint', () => { hideCard(); render(); hint(); }), canShowMe() ? btn('Show me', () => { hideCard(); render(); showMe(); }) : null)], false, 'other');
  };
  const goodProject = jt.project === 'Web platform (Git)';
  const files = goodProject ? ['site.yml', 'ping.yml'] : ['scratch.yml'];
  if (!files.includes(jt.playbook)) return fail([['failed', `ERROR! the playbook: ${jt.playbook} could not be found`]], `${jt.playbook} isn’t in the ${jt.project} project. A job template runs a playbook from its project.`, jt.project === 'Web platform (Git)' ? 'playbook' : 'project');
  if (jt.playbook !== 'site.yml') {
    const tasks = jt.playbook === 'ping.yml' ? [{ m: 'ping' }] : [{ m: 'debug', msg: 'Hello world' }];
    const r = runOnce(S.hosts.map(cloneHost), { tasks, only: matchHosts(limit), failAll: jt.credential === '(none)' ? 'Failed to connect to the host via ssh: Permission denied (publickey,gssapi-keyex,gssapi-with-mic,password).' : null });
    return fail(r.lines, `${jt.playbook} ran, but it only ${jt.playbook === 'ping.yml' ? 'pings the hosts' : 'prints a message'}. Nothing moved toward the desired state: the play you need is site.yml.`, 'playbook');
  }
  if (jt.inventory !== 'Production fleet') {
    const stg = [mkHost({ n: 'stg-web1' }), mkHost({ n: 'stg-db1', g: 'db' })];
    const r = runOnce(stg, { tasks: SITE_PLAY, only: matchHosts(limit) });
    return fail(r.lines, 'The job ran against the Staging lab inventory: stg-web1 and stg-db1 got fixed, your fleet didn’t change at all. The inventory decides which hosts a job runs on.', 'inventory');
  }
  if (jt.credential === '(none)') {
    const r = runOnce(S.hosts.map(cloneHost), { tasks: SITE_PLAY, only: matchHosts(limit), failAll: 'Failed to connect to the host via ssh: Permission denied (publickey,gssapi-keyex,gssapi-with-mic,password).' });
    return fail(r.lines, 'Every host was unreachable: without a Machine credential, automation controller can’t log in to them.', 'credential');
  }
  if (type === 'Check') {
    const r = runOnce(S.hosts, { tasks: SITE_PLAY, only: matchHosts(limit), check: true });
    await showRun(r, 0); if (gone()) return;
    const first = S.launches === 1 || !S.ranReal; S.checked = S.checked || first;
    S.phase = 'edit'; SESSION.runs++;
    const wouldFail = Object.entries(r.stats).filter(([, s]) => s.failed).map(([n]) => n);
    showCard(() => [h('div', { class: 'kicker', text: `Job #${100 + S.launches} · Check` }), h('h2', { text: 'Dry run done' }),
      h('p', { text: `Check mode reported ${plural(r.tot.changed, 'change')} it would make on ${plural(r.changedHosts.length, 'host')}, and changed nothing. The fleet is exactly as it was.` }),
      wouldFail.length ? h('p', { class: 'checkfail', text: `${wouldFail.join(' and ')} would fail: a dry run installs nothing, so the config file and service that the package brings aren’t there yet, and the next task can’t find them. On the real run, dnf installs the package first. Real playbooks often skip such tasks in a dry run with when: not ansible_check_mode.` }) : null,
      h('p', { class: 'lead', text: 'Now set Job type to Run and launch.' }),
      h('div', { class: 'row' }, btn('Back to the job template', () => { hideCard(); render(); }, 'cta'))], false, 'other');
    return;
  }
  // a real run
  S.ranReal = true;
  const only = matchHosts(limit);
  const r1 = runOnce(S.hosts, { tasks: SITE_PLAY, only });
  await showRun(r1, 1); if (gone()) return;
  const ok1 = reached(S.hosts) && r1.tot.failed === 0;
  const firstRight = !S.failedLaunch;
  SESSION.runs++;
  if (!ok1) {
    S.phase = 'done'; S.misses++;
    return levelEnd([false, false, false], { miss: limit !== '(none)' || lv.jt.includes('limit') ? { c: 'limit', what: `Limit ${limit} ran the job on the wrong hosts` } : { c: 'state', what: 'The job left hosts out of their desired state' }, why: `${S.hosts.filter((x) => !x.down && !hostOk(x)).map((x) => x.name).join(', ')} don’t match the desired state. ${limit !== '(none)' ? `The Limit ${limit} kept the job off some hosts, or let it onto hosts that had to stay untouched.` : 'Read the job output.'}` });
  }
  let third = false; let why = '';
  if (lv.drift) {
    third = true;
    for (const [wi, wave] of lv.drift.entries()) {
      await printLine(['', ''], 300); if (gone()) return;
      for (const d of wave) { applyDrift(d); await printLine(['changed', `# ${d.text}`], 700); if (gone()) return; }
      paintHosts({}); await sleep(motionPaused() ? 100 : 500); if (gone()) return;
      if (jt.schedule === '(none)') { third = false; why = 'Nobody launched the job again, so the drift stayed. A schedule would have put it back by itself.'; noteMiss({ c: 'drift', what: 'No schedule, so the hand-made changes stayed' }); break; }
      await printLine(['h', `\n# Schedule "${jt.schedule}" launches the job again`], 500); if (gone()) return;
      $('#runTitle').textContent = `Job #${100 + S.launches}.${wi + 1} · scheduled`;
      const rn = runOnce(S.hosts, { tasks: SITE_PLAY, only });
      await showRun(rn, 2); if (gone()) return;
      const drifted = new Set(wave.map((d) => d.h));
      if (!reached(S.hosts) || rn.tot.failed || rn.changedHosts.some((n) => !drifted.has(n))) { third = false; why = 'A scheduled run changed hosts that hadn’t drifted, or didn’t fix them all.'; break; }
    }
    if (third) why = `Every scheduled run changed only the host${lv.drift.flat().length > 1 ? 's' : ''} that drifted. That’s idempotency at work, all night, with nobody at the keyboard.`;
  } else {
    await printLine(['h', '\n# Launch it again: nothing should change.'], 500); if (gone()) return;
    $('#runTitle').textContent = `Job #${100 + S.launches + 1} · ${type}`;
    const r2 = runOnce(S.hosts, { tasks: SITE_PLAY, only });
    await showRun(r2, 2); if (gone()) return;
    third = r2.tot.changed === 0 && r2.tot.failed === 0;
  }
  S.phase = 'done';
  const second = (lv.checkFirst ? S.checked : firstRight) && !S.shown;
  if (!why) why = !second ? (lv.checkFirst ? 'It worked, but the change board wanted a Check job first.' : 'It worked in the end. Get every field right on the first launch for the second star.') : '';
  if (lv.checkFirst && !S.checked) noteMiss({ c: 'check', what: 'The change went in with no dry run first' });
  levelEnd([true, second, third], { why });
}
function applyDrift(d) {
  const x = S.hosts.find((y) => y.name === d.h); if (!x) return;
  if (d.op === 'stop') x.running.delete(d.v);
  if (d.op === 'install') x.pkgs.add(d.v);
  if (d.op === 'disable') x.enabled.delete(d.v);
  if (d.op === 'dropline') x.lines[d.v] = [];
}

// ================= showing a run =================
async function printLine([c, s], wait) {
  const out = $('#out'); if (!out) return;
  out.append(c ? h('span', { class: c, text: s }) : s, '\n'); out.scrollTop = out.scrollHeight;
  if (wait) await sleep(motionPaused() ? Math.min(wait, 120) : wait);
}
async function showRun(r, n) {
  const fast = motionPaused() ? 0.35 : 1;
  let si = 0; const gen = S.gen;
  for (const line of r.lines) {
    if (gen !== S.gen) return;
    const isTask = line[0] === 'h' && /^(TASK|RUNNING HANDLER)/.test(line[1]);
    await printLine(line, isTask ? 0 : (line[0] && line[0] !== 'h' ? 60 * fast : 0));
    if (isTask) { const st = r.steps[si++]; if (!st) continue; paintHosts(st.res, st.snap); sweep(st.res); await sleep(340 * fast); }
  }
  say(`${n === 0 ? 'Dry run' : n === 1 ? 'First run' : 'Next run'}: changed ${r.tot.changed}, failed ${r.tot.failed}, unreachable ${r.tot.unreachable}.`);
  await sleep(450 * fast);
}
function paintHosts(res, snap = null) {
  for (const x of S.hosts) {
    const el = $(`#hosts [data-host="${x.name}"]`); if (!el) continue;
    const r = res[x.name]; el.replaceWith(hostCard((snap && snap[x.name]) || x, r && (r.r || r.out) ? r : null));
    if (r && r.r) sfx(r.r === 'ok' ? 880 : r.r === 'changed' ? 660 : 196, .09, r.r === 'ok' || r.r === 'changed' ? 'sine' : 'sawtooth');
  }
}
function sweep(res) {
  const s = $('#art .sweep'); if (!s || motionPaused()) return;
  const v = Object.values(res).filter(Boolean).map((r) => r.r);
  const col = v.includes('failed') || v.includes('unreachable') ? 'var(--fail)' : v.includes('changed') ? 'var(--chg)' : 'var(--ok)';
  s.style.background = `linear-gradient(100deg, transparent 20%, ${col} 50%, transparent 80%)`;
  s.classList.remove('go'); void s.offsetWidth; s.classList.add('go');
}

// ================= after a run =================
function levelEnd(stars, { why = '', miss = null } = {}) {
  const lv = L(); const n = stars.filter(Boolean).length;
  if (miss) noteMiss(miss); const prev = store.stars[lv.id] || [false, false, false];
  store.stars[lv.id] = prev.map((p, i) => p || stars[i]); save();
  if (n) { sfx(784, .12, 'sine'); setTimeout(() => sfx(988, .12, 'sine'), 120); if (stars[2]) setTimeout(() => sfx(1319, .25, 'sine'), 260); }
  else sfx(220, .2, 'triangle');
  const score = n * 100 + ((lv.aap ? S.launches : S.tries) === 1 && n ? 50 : 0) + (booth && n ? Math.max(0, S.clock) : 0); // no time bonus on a fail: retries can't farm it
  if (S.boothRun) S.boothRun.score += score;
  const goals = lv.goals || ['Every host matches the desired state', `In ${lv.par} task${lv.par > 1 ? 's' : ''} or fewer (you used ${S.play.length})`, 'The second run changes nothing'];
  const next = levelsOf(lv.world)[posOf(lv) + 1];
  const nextWorld = WORLDS[lv.wi + 1];
  const nextFn = S.boothRun ? boothNext : next ? () => startLevel(next.id) : worldDone;
  const again = () => { hideCard(); backToEdit(); };
  showCard(() => [
    h('div', { class: 'kicker', text: `${lv.world.name} · ${lv.title}` }),
    h('h2', { text: stars[2] ? (lv.drift ? 'Drift fixed. Gold.' : 'changed=0. Gold.') : stars[0] ? 'Desired state reached' : 'Not there yet' }),
    h('div', { class: 'stars', 'aria-label': `${n} of 3 stars` }, stars.map((s) => h('span', { class: s ? 'on' : '', text: '★' }))),
    h('ul', { class: 'goals' }, goals.map((g, i) => h('li', null, h('span', { class: `s ${stars[i] ? 'on' : ''}`, text: '★' }), g))),
    why ? h('p', { class: 'why-line', text: why }) : null,
    lv.note ? h('p', { class: 'note', text: lv.note }) : null,
    factList(lv.facts, n ? 'What you just practised' : 'What this puzzle is about'),
    h('div', { class: 'row' },
      n ? btn(S.boothRun ? 'Next' : next ? 'Next puzzle' : nextWorld ? `Finish ${lv.world.name}` : 'Finish the game', nextFn, 'cta') : btn(lv.aap ? 'Fix the job template' : 'Edit the play', again, 'cta'),
      !n && S.boothRun ? btn('Skip to the next puzzle', boothNext) : null,
      n && !stars.every(Boolean) && !S.boothRun ? btn('Try for three stars', again) : null,
      !n && !S.boothRun ? btn('Hint', () => { again(); hint(); }) : null,
      !n && canShowMe() ? btn('Show me', () => { again(); showMe(); }) : null,
      !S.boothRun ? btn('Puzzles', () => levelSelect(lv.world)) : null,
    ),
  ], true, 'other');
}
function backToEdit() {
  S.phase = 'edit'; S.res = null; S.hosts = freshHosts();
  if (isAap()) { S.launches = 0; S.failedLaunch = false; S.checked = false; S.ranReal = false; }
  render(); if (booth) startClock(Math.max(20, S.clock));
  coach();
}
function factList(keys, head = 'What you just practised') {
  return [h('h3', { style: 'margin-top:14px', text: head }),
    h('ul', { class: 'facts' }, keys.map((k) => {
      const f = FACT[k];
      return h('li', null, h('div', null, h('p', { style: 'margin:0 0 4px', text: f.t }),
        booth ? h('small', { class: 'mono', text: f.s }) : h('a', { href: f.u, target: '_blank', rel: 'noopener noreferrer', text: f.s })),
        booth ? h('div', { class: 'qr', 'aria-label': `QR code: ${f.s}` }, qrSvg(f.u)) : null);
    })),
    h('p', { class: 'par', text: `Checked against the official docs on ${FACTS_CHECKED}.` })];
}
const worldStars = (w) => levelsOf(w).reduce((a, l) => a + (store.stars[l.id] || []).filter(Boolean).length, 0);
function worldDone() {
  const w = L().world; addScore(worldStars(w) * 100);
  runCheck(checkFor(WORLD_CHECK[w.id], (m) => m.world === w.id), `${w.name}: check`, () => debrief('world'));
}

// ================= checks: three questions per world, two in booth mode =================
// Every option is plain text in the same style: no colour or position gives the answer away.
// A missed question comes back at the end of the same check; a miss from a puzzle brings its question in.
const CHECKQ = {
  'w1-idem': { q: 'Which task is idempotent: safe to run again and again?', opts: ["ansible.builtin.shell:\n  cmd: echo 'server_tokens off;' >> /etc/nginx/nginx.conf", "ansible.builtin.lineinfile:\n  path: /etc/nginx/nginx.conf\n  line: 'server_tokens off;'", 'ansible.builtin.service:\n  name: nginx\n  state: restarted'], a: 1,
    why: 'lineinfile checks the file and adds the line only when it’s missing. echo >> appends another copy on every run, and state: restarted bounces nginx on every run.' },
  'w1-recap': { q: 'This is the PLAY RECAP of a second run. What does it tell you?', code: 'web1    : ok=3  changed=0  unreachable=0  failed=0\nweb2    : ok=3  changed=1  unreachable=0  failed=0', opts: ['web2 failed on the second run.', 'web2 was already right, so Ansible skipped it.', 'A task did work on web2 again although nothing had drifted: the play isn’t idempotent there.'], a: 2,
    why: 'changed=1 on a second run means a task changed web2 again. An idempotent play reports changed=0 the second time. Look for shell or state: restarted.' },
  'w1-order': { q: 'This play fails on every server that doesn’t have nginx yet. Why?', code: 'tasks:\n  - ansible.builtin.service:\n      name: nginx\n      state: started\n  - ansible.builtin.dnf:\n      name: nginx\n      state: present', opts: ['The service task runs before nginx is installed.', 'The service task also needs enabled: true.', 'dnf needs state: latest to install nginx.'], a: 0,
    why: 'Tasks run in the order they are written. Starting nginx fails where it isn’t installed, and a host that fails leaves the rest of the play, so dnf never runs there.' },
  'w2-handler': { q: 'Which line makes the handler run?', code: 'tasks:\n  - ansible.builtin.lineinfile:\n      path: /etc/nginx/nginx.conf\n      line: server_tokens off;\n    notify: Restart app\nhandlers:\n  - name: Restart app\n    ansible.builtin.service:\n      name: nginx\n      state: restarted', opts: ['handlers:', 'notify: Restart app', 'state: restarted'], a: 1,
    why: 'notify: queues the handler, only on hosts where that task changed something. handlers: only defines it, and state: restarted is what it does when it runs.' },
  'w2-pattern': { q: 'group_vars: web has app_pkg: nginx, db has app_pkg: mariadb-server. A play with hosts: db runs dnf with name: {{ app_pkg }}. What happens on web1?', opts: ['web1 gets nginx.', 'web1 gets mariadb-server.', 'Nothing: web1 isn’t in the db group, so the play doesn’t run there.'], a: 2,
    why: 'hosts: is a pattern, and the play runs only on the hosts it matches. Each matched host fills in {{ app_pkg }} from its own group.' },
  'w2-restart': { q: 'On every second run, every web server shows changed=1 from this task. What’s the best fix?', code: '- name: Restart nginx\n  ansible.builtin.service:\n    name: nginx\n    state: restarted', opts: ['Remove it, and add notify: Restart app to the task that changes the config.', 'Run the play a third time.', 'Add changed_when: false so the recap shows changed=0.'], a: 0,
    why: 'A handler restarts nginx only when its config changed. changed_when: false would only hide it: nginx would still restart on every run.' },
  'w3-check': { q: 'A Check job reaches a server with no nginx yet. dnf says it would install nginx, then the service task fails. Why?', opts: ['The server is broken and must be fixed by hand.', 'Check mode installs nothing, so the service isn’t there for the next task.', 'Check mode can’t use the Machine credential.'], a: 1,
    why: 'In check mode Ansible changes nothing: dnf only reports it would install nginx, so the service task can’t find it. On a real run dnf installs it first. A playbook can skip such a task in a dry run with when: not ansible_check_mode.' },
  'w3-limit': { q: 'Tonight only the web servers may change. Which job template setting does that?', opts: ['Inventory: Staging lab', 'Job type: Check', 'Limit: web'], a: 2,
    why: 'Limit is a host pattern that narrows the hosts a job runs on. Staging lab is a different set of hosts, and Check changes nothing at all.' },
  'w3-schedule': { q: 'A schedule launches site.yml every 15 minutes. Nobody has touched a server since the last run. What should the recap show?', opts: ['changed=0 on every host.', 'changed=1 on every host: it applies everything again.', 'failed on every host: there is nothing to do.'], a: 0,
    why: 'site.yml is idempotent: with no drift, every task finds the state already right and reports ok.' },
};
const WORLD_CHECK = { bench: ['w1-idem', 'w1-recap', 'w1-order'], hall: ['w2-handler', 'w2-pattern', 'w2-restart'], control: ['w3-check', 'w3-limit', 'w3-schedule'] };
const BOOTH_CHECK = ['w1-idem', 'w1-recap'];
// a check's questions, plus the question for every miss that has one (the comeback), each once
function checkFor(base, pick) {
  const ids = [...base];
  for (const m of SESSION.misses) if (pick(m) && m.q && !ids.includes(m.q)) ids.push(m.q);
  return ids;
}
const CHK = { queue: [], cur: null, right: 0, asked: [], done: null }; // the check in progress (tests read it)
function runCheck(ids, head, done) {
  Object.assign(CHK, { queue: ids.map((id) => ({ id, second: false })), cur: null, right: 0, asked: [], head, done, total: ids.length });
  nextQuestion();
}
function nextQuestion() {
  const item = CHK.queue.shift(); CHK.cur = item;
  if (!item) { const d = CHK.done; CHK.done = null; return d && d(); }
  const qd = CHECKQ[item.id];
  showCard(() => [h('div', { class: 'kicker', text: `${CHK.head} · ${item.second ? 'second try' : `question ${CHK.asked.filter((a) => !a.second).length + 1} of ${CHK.total}`}` }),
    h('div', { class: 'check-q' }, h('h2', { text: qd.q }), qd.code ? h('pre', { text: qd.code }) : null),
    h('div', { class: 'check-opts', role: 'group', 'aria-label': 'Answers' }, qd.opts.map((o, i) => btn(o, () => answer(i), 'sec opt-a', { 'data-i': i })))], true, 'check');
}
function answer(i) {
  const item = CHK.cur; if (!item) return; const qd = CHECKQ[item.id]; const good = i === qd.a;
  CHK.asked.push({ id: item.id, second: item.second, good });
  if (good) CHK.right++;
  else if (!item.second) CHK.queue.push({ id: item.id, second: true }); // it comes back at the end of this check
  else if (!SESSION.misses.some((m) => m.c === 'q:' + item.id)) SESSION.misses.push({ lv: S.level ? S.level.id : '', world: S.level ? S.level.world.id : 'bench', where: 'Check question', c: 'q:' + item.id, what: qd.q, right: qd.opts[qd.a].replace(/\n\s*/g, ' '), why: qd.why, q: null, shown: false });
  sfx(good ? 880 : 220, .12, good ? 'sine' : 'triangle');
  showCard(() => [h('div', { class: 'kicker', text: CHK.head }), h('p', { class: 'verdict', text: good ? 'Right.' : `Not quite. You picked: ${qd.opts[i].replace(/\n\s*/g, ' ')}` }),
    h('h2', { text: qd.q }), !good ? h('p', null, h('b', { text: 'Right answer: ' }), qd.opts[qd.a].replace(/\n\s*/g, ' ')) : null,
    h('p', { class: 'why-line', text: qd.why }),
    !good && !item.second ? h('p', { class: 'par', text: 'This question comes back before the end of the check.' }) : null,
    h('div', { class: 'row' }, btn('Next', nextQuestion, 'cta'))], true, 'check');
}

// ================= the end screen: after a world, a booth run, or a quit =================
const DEEPER = {
  bench: [['Red Hat Ansible Automation Platform 2.7: Get started automating with playbooks', DOC.rhpb], ['ansible.builtin.lineinfile module', DOC.line]],
  hall: [['Handlers: running operations on change', DOC.handlers], ['How to build your inventory (group variables)', DOC.inventory]],
  control: [['Red Hat Ansible Automation Platform 2.7: Job templates', DOC.jt], ['Validating tasks: check mode', DOC.check]],
};
function debrief(kind, then) {
  const lv = L(); const w = lv ? lv.world : WORLDS[0]; const nextW = lv ? WORLDS[lv.wi + 1] : WORLDS[1];
  const mine = SESSION.misses.filter((m) => !m.shown && (kind !== 'world' || m.world === w.id));
  mine.forEach((m) => { m.shown = true; });
  const head = { world: `${w.name}: done`, booth: 'Your run', quit: 'Before you go' }[kind];
  const total = worldStars(w);
  const deeper = DEEPER[w.id];
  showCard(() => [h('div', { class: 'kicker', text: kind === 'world' ? `World ${lv.wi + 1}` : 'Idempotent' }), h('h2', { text: head }),
    kind === 'world' ? h('div', { class: 'stars', text: `★ ${total} / ${levelsOf(w).length * 3}` }) : null,
    CHK.asked.length && kind !== 'quit' ? h('p', { class: 'par', text: `Check: ${CHK.asked.filter((a) => a.good && !a.second).length} of ${CHK.total} right first time${CHK.asked.some((a) => a.second && a.good) ? ', the rest on the second try' : ''}.` }) : null,
    h('h3', { text: 'You can now…' }), h('ul', { class: 'learn' }, w.canNow.map((t) => h('li', { text: t }))),
    h('h3', { text: mine.length ? 'What you missed, and the right answer' : 'What you missed' }),
    mine.length ? h('ul', { class: 'misses' }, mine.map((m) => h('li', null, h('b', { text: `${m.where}: ` }), `${m.what}. `, m.right ? [h('b', { text: 'Right: ' }), `${m.right} `] : null, m.why ? h('span', { class: 'par', text: `Why: ${m.why}` }) : null)))
      : h('p', { text: SESSION.runs ? 'Nothing: every run and answer was right. Nice.' : 'Nothing yet: you haven’t run a play. The ideas above are what the first world teaches.' }),
    h('h3', { text: 'Go deeper' }),
    h('ul', { class: 'deeper' },
      deeper.map(([t, u], i) => h('li', null, booth ? [h('span', { class: 'mono', text: t }), i === 0 ? h('span', { class: 'qr', 'aria-label': `QR code: ${t}` }, qrSvg(u)) : null] : h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: t }))),
      h('li', null, 'On any machine with Ansible: ', h('code', { text: 'ansible-doc ansible.builtin.dnf' }), ' shows a module’s options and examples.'),
      h('li', { text: kind === 'world' && nextW ? `Next: ${nextW.name}. ${nextW.blurb}` : 'Next in the arcade: $ exit 0, to name the right command-line tool, ansible-playbook and ansible-doc among them.' })),
    h('div', { class: 'row' }, kind === 'world'
      ? [nextW ? btn(`Go to ${nextW.name}`, () => levelSelect(nextW), 'cta') : btn('World map', worldMap, 'cta'), nextW ? btn('World map', worldMap) : null]
      : btn(kind === 'booth' ? 'Next' : 'Back to the title', then || title, 'cta')),
  ], true, 'debrief');
}

// ================= screens =================
function showCard(build, wide, kind = 'other') {
  closePicker(false);
  const scr = $('#screen'), card = $('#card'); card.textContent = ''; card.className = wide ? 'wide' : '';
  card.append(...build().flat().filter(Boolean)); scr.classList.add('on'); scr.dataset.kind = kind; card.scrollTop = 0;
  setTimeout(() => { const f = card.querySelector('input, .cta, button'); if (f) f.focus(); }, 20);
}
function hideCard() { $('#screen').classList.remove('on'); }
const cardOpen = () => $('#screen').classList.contains('on');
function title() {
  S.gen++; DEMO.titleAt = Date.now(); S.level = null; S.boothRun = null; stopClock(); $('#main').textContent = ''; $('#where').textContent = '';
  if (booth) return boothTitle();
  showCard(() => [
    h('div', { class: 'row', style: 'margin:0 0 10px' }, logo('aap', 'big', 'Red Hat Ansible Automation Platform')),
    h('h1', { text: 'Idempotent' }),
    h('p', { class: 'lead', text: 'Bring a fleet of servers to its desired state with a short Ansible play. Then run it again: if nothing changes, you win the gold.' }),
    youLearn(),
    h('div', { class: 'row' }, btn('Play', worldMap, 'cta'), btn('How to play', howTo), btn('Look', looks), btn('Settings', settings), btn('Scores', scores)),
    h('div', { class: 'setrow modes', role: 'group', 'aria-label': 'Puzzle mode' }, h('span', { text: isEasy() ? 'Easy mode: plays start almost done, in plain words.' : 'Expert mode: every play starts empty.' }),
      h('span', { class: 'row', style: 'margin:0' }, ['easy', 'expert'].map((m) => btn(m === 'easy' ? 'Easy' : 'Expert', () => { setMode(m); title(); }, 'sec', { 'aria-pressed': String((m === 'easy') === isEasy()) })))),
  ], false, 'title');
}
const YOU_LEARN = ['Why a good Ansible play changes nothing the second time it runs, and why a shell command can’t promise that.', 'How to read a PLAY RECAP: ok, changed, failed and unreachable.', 'Modules, handlers, host groups, and job templates in Ansible Automation Platform.'];
function youLearn(n = 3) { return [h('h3', { class: 'learn-h', text: 'You’ll learn' }), h('ul', { class: 'learn' }, YOU_LEARN.slice(0, n).map((t) => h('li', { text: t })))]; }
function howTo() {
  showCard(() => [h('h2', { text: 'How to play' }),
    h('ol', { class: 'howto' },
      h('li', null, 'Read the ', h('b', { text: 'desired state' }), ': what every server must look like.'),
      h('li', null, h('b', { text: 'Tap a module' }), ' (＋ dnf, ＋ service…) to add it to your play as a task. You can also drag it into place.'),
      h('li', null, h('b', { text: 'Tap a setting to change it.' }), ' Every setting in a task, like ', h('span', { class: 'pv demo' }, h('span', { class: 'k', text: 'name:' }), h('span', { class: 'v', text: 'nginx' }), h('span', { class: 'caret', text: '▾' })), ', is a list of choices. Tap it to see them all and pick one. Tasks run top to bottom: ↑ moves one up, ✕ removes it.'),
      h('li', null, 'Press ', h('b', { text: 'Run' }), '. Each server lights up: ', h('span', { class: 'chip ok', text: 'ok' }), ' was already right, ', h('span', { class: 'chip changed', text: 'changed' }), ' was fixed, ', h('span', { class: 'chip failed', text: 'failed' }), ' broke and leaves the play.'),
      h('li', null, 'If every server is right, the play ', h('b', { text: 'runs again' }), '. Nothing should change the second time: that is idempotency, and it earns the gold star.')),
    h('p', null, h('b', { text: 'World 3' }), ' runs a finished play from Ansible Automation Platform: instead of tasks, you tap the job template’s fields to choose them, then Launch.'),
    h('p', null, h('b', { text: 'Keys: ' }), '1–5 add a module · Enter opens a setting, ↑ ↓ pick, Enter chooses · R run · Esc menu · L light or dark · M Pause motion · O sound · Shift+O music. A gamepad works too: D-pad to move, A to press, Y to run, Start for the menu.'),
    h('div', { class: 'row' }, btn('Back', () => (S.level ? hideCard() : title()), 'cta'))], true, 'other');
}
const worldOpen = (wi) => store.openAll || wi === 0 || (store.stars[WORLDS[wi - 1].levels.at(-1).id] || []).some(Boolean);
function worldMap() {
  showCard(() => [h('h2', { text: 'Worlds' }),
    h('div', { class: 'worlds' }, WORLDS.map((w, wi) => {
      const open = worldOpen(wi);
      return h('button', { class: 'world', type: 'button', 'aria-disabled': open ? null : 'true', onclick: () => { if (open) levelSelect(w); else toast(`Earn a star on ${WORLDS[wi - 1].name}’s boss puzzle to open ${w.name}.`); }, style: `--pic: var(--art-${w.look}-${document.documentElement.dataset.theme})` },
        h('span', { class: 'pic', 'aria-hidden': 'true' }), open ? null : h('span', { class: 'soon', text: '🔒 Locked' }),
        h('span', { class: 'cap' }, h('b', { text: `${wi + 1}. ${w.name}` }), h('small', { text: `${w.blurb} ★ ${worldStars(w)} / ${levelsOf(w).length * 3}` })));
    })),
    h('div', { class: 'row' }, btn('Back', title))], true, 'other');
}
function levelSelect(w) {
  const wi = WORLDS.indexOf(w);
  showCard(() => [h('div', { class: 'kicker', text: `World ${wi + 1}` }), h('h2', { text: w.name }), h('p', { class: 'lead', text: w.blurb }),
    h('h3', { class: 'learn-h', text: 'In this world you’ll learn to' }), h('ul', { class: 'learn' }, w.learn.map((t) => h('li', { text: t }))),
    h('div', { class: 'levels' }, levelsOf(w).map((l, i, ls) => {
      const prev = store.openAll || i === 0 || (store.stars[ls[i - 1].id] || []).some(Boolean) || (ls[i - 1].easyOnly); const st = store.stars[l.id] || [];
      return h('button', { class: 'lvl', type: 'button', 'aria-disabled': prev ? null : 'true', onclick: () => prev ? startLevel(l.id) : toast('Earn a star on the puzzle before to open this one.') },
        h('span', { class: 'kicker', text: `${i + 1}${l.boss ? ' · boss' : ''}` }), h('b', { text: l.title }),
        h('span', { class: 'st', 'aria-label': `${st.filter(Boolean).length} stars` }, [0, 1, 2].map((k) => (st[k] ? '★' : '☆')).join('')));
    })),
    h('div', { class: 'row' }, btn('Worlds', worldMap))], true, 'other');
}
function looks() {
  const th = document.documentElement.dataset.theme;
  showCard(() => [h('h2', { text: 'Look' }), h('p', { class: 'lead', text: 'Each world has its own painted place. Pick any of them to play in.' }),
    h('div', { class: 'looks' }, Object.entries(LOOKS).map(([k, v]) => h('button', { class: 'look', type: 'button', 'aria-pressed': String(document.documentElement.dataset.look === k), onclick: () => { setLook(k); store.lookPinned = true; save(); looks(); } },
      h('div', { class: 'pic', style: `--pic: var(--art-${k}-${th})`, 'aria-hidden': 'true' }), h('span', { text: v.name })))),
    h('label', { class: 'setrow' }, h('span', { text: 'Keep this look in every world (off: each world uses its own place)' }),
      h('input', { type: 'checkbox', checked: store.lookPinned ? true : null, onchange: (e) => { store.lookPinned = e.target.checked; save(); } })),
    h('div', { class: 'row' }, btn('Done', () => (S.level ? hideCard() : title()), 'cta'))], true, 'other');
}
function settings() {
  const row = (label, ctl) => h('div', { class: 'setrow' }, h('span', { text: label }), ctl);
  const range = (k) => h('input', { type: 'range', min: 0, max: 100, value: store.vol[k], 'aria-label': `${k} volume`, oninput: (e) => { store.vol[k] = +e.target.value; save(); music.setVol(); } });
  showCard(() => [h('h2', { text: 'Settings' }),
    row('Light mode (L)', btn(document.documentElement.dataset.theme === 'light' ? 'On' : 'Off', () => { setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'); settings(); })),
    row('Pause motion (M)', btn(motionPaused() ? 'On' : 'Off', () => { setMotion(!motionPaused()); settings(); })),
    row('Music (Shift+O)', h('span', null, btn(store.music === false ? 'Off' : 'On', () => { toggleMusic(); settings(); }), ' ', range('music'))),
    row('Sound effects (O)', h('span', null, btn(store.sfx === false ? 'Off' : 'On', () => { store.sfx = store.sfx === false; save(); syncHud(); settings(); }), ' ', range('sfx'))),
    row('Puzzle mode', btn(isEasy() ? 'Easy' : 'Expert', () => { setMode(isEasy() ? 'expert' : 'easy'); settings(); })),
    row('Open every world and puzzle (for demos)', btn(store.openAll ? 'On' : 'Off', () => { store.openAll = !store.openAll; save(); settings(); })),
    row('Progress', btn('Reset stars', (e) => { if (confirmTwice(e.target)) { store.stars = {}; save(); toast('Stars reset.'); } })),
    h('div', { class: 'row' }, btn('Done', () => (S.level ? hideCard() : title()), 'cta'))], false, 'other');
}
function setMode(m) { store.mode = m; save(); if (S.level) { const id = levelsOf(L().world).some((l) => l.id === L().id) ? L().id : levelsOf(L().world)[0].id; toast(m === 'easy' ? 'Easy mode: the puzzle restarts with the play almost done.' : 'Expert mode: the puzzle restarts with an empty play.'); setTimeout(() => startLevel(id), 0); } }
function confirmTwice(b) { if (b.dataset.sure) return true; b.dataset.sure = '1'; b.textContent = 'Tap again to confirm'; return false; }
function scores() {
  const list = booth ? todayList() : store.board.slice(0, 10);
  showCard(() => [h('h2', { text: booth ? 'Today’s top 10' : 'Top 10' }),
    list.length ? h('table', { class: 'board-list' }, h('thead', null, h('tr', null, h('th', { text: '#' }), h('th', { text: 'Name' }), h('th', { text: 'Score' }))),
      h('tbody', null, list.map((e, i) => h('tr', null, h('td', { text: i + 1 }), h('td', { class: 'mono', text: e.name }), h('td', { text: e.score })))))
      : h('p', { class: 'lead', text: 'No scores yet.' }),
    h('div', { class: 'row' }, btn('Back', () => (S.level ? hideCard() : title()), 'cta'), !booth && list.length ? btn('Export JSON', () => exportScores(store.board, 'idempotent-scores.json')) : null)], false, 'other');
}
function addScore(score, name) {
  const e = { name: (name || store.lastName || 'YOU').slice(0, 3).toUpperCase(), score, date: today() };
  store.board.push(e); store.board.sort((a, b) => b.score - a.score); store.board = store.board.slice(0, 10); save();
}
function exportScores(list, file) {
  const blob = new Blob([JSON.stringify({ game: 'idempotent', exported: new Date().toISOString(), booth, scores: list }, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: file }); document.body.append(a); a.click(); a.remove();
}
function menu() {
  if (!S.level) return title();
  showCard(() => [h('h2', { text: 'Paused' }),
    h('div', { class: 'row' }, btn('Resume', hideCard, 'cta'), btn('How to play', howTo), btn('Look', looks), btn('Settings', settings),
      btn('Puzzles', () => levelSelect(L().world)), btn('Quit to title', quit))], false, 'other');
}
function quit() {
  if (SESSION.runs || SESSION.misses.some((m) => !m.shown)) return debrief('quit', title);
  title();
}
function escape() {
  if (picker) return closePicker();
  if (booth) return;
  if (cardOpen() && ['check', 'debrief'].includes($('#screen').dataset.kind)) return; // answer or use the buttons
  if (cardOpen() && $('#screen').dataset.kind !== 'title') { if (S.level && S.phase !== 'done') hideCard(); else title(); return; }
  if (S.level) menu();
}

// ================= coaching: the first puzzle of each world =================
function clearCoach() { $$('.coach').forEach((e) => e.classList.remove('coach')); }
function coach() {
  clearCoach(); const lv = L(); if (!lv || S.phase !== 'edit' || cardOpen()) return;
  const mark = (el, tip) => { if (!el) return; el.classList.add('coach'); if (tip && coach.last !== tip) { coach.last = tip; toast(tip, 5000); } };
  if (lv.id === 'w1-0') return mark($('#runB'), 'Press Run.');
  // coaching points at the controls, never at the answer: which module and which value is the player's call
  if (lv.id === 'w1-1' && !store.coached) {
    if (!S.play.length) return mark($('#tray'), 'Tap a task in this tray to add it to your play. Which one checks before it acts?');
    if (S.play[0].m === 'shell' && !S.tries) return mark($('#runB'), 'Press Run and watch the second run.');
    if (S.play[0].m === 'shell') return mark($('#tray'), 'The shell task changed every server again. Add a different task from the tray, and remove the shell one with ✕.');
    const t = S.play.find((x) => x.m !== 'shell');
    if (t && (store.pickerUsed || 0) < 1) return mark($(`#tasks [data-i="${S.play.indexOf(t)}"] .pv`), 'Settings are choices: tap one to see every value.');
    const r = $('#runB'); if (r && !r.disabled) { mark(r, 'Press Run when your play is ready.'); store.coached = true; save(); }
    return;
  }
  if (lv.id === 'w2-1' && S.playHosts === 'all' && !S.play.length) return mark($('#hostsB'), 'Tap hosts: to choose which group this play runs on.');
  if (lv.id === 'w3-1') { const k = lv.jt.find((f) => S.jt[f] == null); if (k) return mark($(`#jt [data-f="${k}"]`), `Tap ${JT[k].label} to choose it.`); return mark($('#runB'), 'Every field is set: Launch the job.'); }
}

// ================= booth mode =================
function boothTitle() {
  stopClock(); music.start(LOOKS[document.documentElement.dataset.look].world);
  showCard(() => [h('div', { class: 'row', style: 'margin:0 0 10px' }, logo('aap', 'big', 'Red Hat Ansible Automation Platform')),
    h('h1', { text: 'Idempotent' }), h('p', { class: 'lead', text: 'Three quick puzzles. Write an Ansible play, run it twice. If the second run changes nothing, you win.' }), youLearn(2),
    h('div', { class: 'row' }, btn('Touch to play', boothStart, 'cta'), btn('Today’s top 10', scores))], false, 'title');
}
const BOOTH_RUN = ['w1-1', 'w1-2', 'w1-4'];
function boothStart() { S.boothRun = { i: 0, score: 0 }; SESSION.runs = 0; SESSION.misses = []; startLevel(BOOTH_RUN[0]); }
function boothNext() {
  const b = S.boothRun; b.i++;
  if (b.i < BOOTH_RUN.length) return startLevel(BOOTH_RUN[b.i]);
  stopClock();
  runCheck(checkFor(BOOTH_CHECK, () => true).slice(0, 3), 'Quick check', () => {
    b.score += CHK.right * 50;
    debrief('booth', () => initials(b.score));
  });
}
function initials(score) {
  let name = '';
  const draw = () => showCard(() => [h('h2', { text: `Score: ${score}` }), h('p', { class: 'lead', text: 'Your initials for today’s top 10 (no names, please).' }),
    h('div', { class: 'initials', 'aria-live': 'polite', text: (name + '___').slice(0, 3) }),
    h('div', { class: 'keys' }, [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => btn(c, () => { if (name.length < 3) { name += c; draw(); } }, '', { 'aria-label': c })),
      btn('⌫', () => { name = name.slice(0, -1); draw(); }, '', { 'aria-label': 'Delete' })),
    h('div', { class: 'row' }, btn('Save', () => { const e = { name: name || 'AAA', score, date: today() }; store.boothBoard.push(e); store.boothBoard = store.boothBoard.slice(-2000); save(); S.boothRun = null; scores(); setTimeout(() => { if (booth && !S.level) title(); }, 8000); }, 'cta', { disabled: name.length ? null : true }))], false, 'other');
  draw();
}
const todayList = () => store.boothBoard.filter((e) => e.date === today()).sort((a, b) => b.score - a.score).slice(0, 10);
function fmtClock() { const s = Math.max(0, S.clock); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function startClock(s) { stopClock(); S.clock = s; S.clockT = setInterval(() => { if (cardOpen()) return; S.clock--; const c = $('#clock'); if (c) c.textContent = fmtClock(); if (S.clock <= 0) { stopClock(); if (S.phase === 'edit') { toast('Time! Running your play.'); if (S.play.length && !$('#runB').disabled) runPlay(); else levelEnd([false, false, false], { why: 'Time ran out before the play had a task.' }); } } }, 1000); }
function stopClock() { clearInterval(S.clockT); S.clockT = null; }
let idleAt = Date.now();
const poke = () => { idleAt = Date.now(); $('#idle').classList.remove('on'); };
setInterval(() => {
  if (!booth) return; const idle = (Date.now() - idleAt) / 1000;
  if (!S.level && !S.boothRun) { if (idle > 12 && cardOpen() && $('#screen').dataset.kind === 'title') { idleAt = Date.now(); scores(); } else if (idle > 12 && $('#screen').dataset.kind !== 'pin' && $('#screen').dataset.kind !== 'staff') { idleAt = Date.now(); title(); } return; }
  if (idle > 50) { const e = $('#idle'); e.classList.add('on'); e.textContent = `Still there? Back to the start in ${Math.max(0, Math.ceil(60 - idle))} s. Touch to keep playing.`; }
  if (idle > 60) { poke(); title(); }
}, 1000);
// staff menu: Ctrl+Alt+S, or hold the top-left corner for 3 s. A 4-digit PIN guards it.
function pinHash(pin, salt) { let x = 2166136261 ^ salt; for (let r = 0; r < 5000; r++) for (const c of pin + ':' + salt) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619) >>> 0; } return x.toString(16); }
function staffGate() {
  let pin = ''; const set = !store.staffPin;
  const draw = (msg) => showCard(() => [h('h2', { text: set ? 'Set a staff PIN' : 'Staff PIN' }), h('p', { text: msg || (set ? 'Choose 4 digits. You will need them to leave booth mode.' : 'Enter the 4-digit PIN.') }),
    h('div', { class: 'initials', text: '•'.repeat(pin.length).padEnd(4, '_') }),
    h('div', { class: 'keys', style: 'grid-template-columns:repeat(5,1fr)' }, [...'1234567890'].map((c) => btn(c, () => { if (pin.length < 4) { pin += c; if (pin.length === 4) done(); else draw(); } }, '', { 'aria-label': c }))),
    h('div', { class: 'row' }, btn('Cancel', title))], false, 'pin');
  const done = () => {
    if (set) { const salt = (Math.random() * 1e9) | 0; store.staffPin = { salt, hash: pinHash(pin, salt) }; save(); return staffMenu(); }
    if (Date.now() < (store.pinLockUntil || 0)) { pin = ''; return draw('Locked for a minute after 3 wrong tries.'); }
    if (pinHash(pin, store.staffPin.salt) === store.staffPin.hash) { store.pinMiss = 0; save(); return staffMenu(); }
    store.pinMiss = (store.pinMiss || 0) + 1; if (store.pinMiss >= 3) { store.pinMiss = 0; store.pinLockUntil = Date.now() + 60000; }
    save(); pin = ''; draw(store.pinLockUntil > Date.now() ? 'Locked for a minute after 3 wrong tries.' : 'Wrong PIN.');
  };
  draw();
}
function staffMenu() {
  showCard(() => [h('h2', { text: 'Staff' }),
    h('div', { class: 'row' }, btn(booth ? 'Leave booth mode' : 'Start booth mode', () => { setBooth(!booth); title(); }, 'cta'),
      btn('Export today’s scores', () => exportScores(store.boothBoard, `idempotent-booth-${today()}.json`)),
      btn('Clear today’s scores', (e) => { if (confirmTwice(e.target)) { store.boothBoard = store.boothBoard.filter((x) => x.date !== today()); save(); toast('Cleared.'); } }),
      btn('Light / dark', () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light')),
      btn('Change look', looks), btn('Back', title))], false, 'staff');
}
function setBooth(on) { booth = on; store.booth = on; save(); document.documentElement.dataset.booth = on ? 'on' : 'off'; }

// ================= audio: soft effects and one ambient piece per world (all synthesized, no files) =================
let ac = null;
const audio = () => { try { ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume(); } catch { ac = null; } return ac; };
const vol = (k) => Math.max(0, Math.min(100, store.vol[k] ?? 60)) / 100;
function sfx(f, d, type) {
  if (DEMO.on || store.sfx === false || !audio()) return;
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(Math.max(.0002, .06 * vol('sfx')), ac.currentTime + .01);
  g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + d + .15); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + d + .2);
}
// Three original pieces, each for its world's place:
// bench   "Lamplight": warm Cmaj7 - Am7 - Fmaj7 - G6 pads and a slow pluck, 76 bpm.
// hall    "Cold Aisle": Am7 - Fmaj7 - Dm7 - Em7 at 66 bpm, glassy echoing drops over a low air-handling hum and a soft pulse.
// control "Dusk Shift": Dmaj7 - Bm7 - Gmaj7 - A6sus at 84 bpm, soft electric piano, round bass and brushed hats.
const THEMES = {
  bench: { bpm: 76, ch: [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 52, 59]], pad: .022, pl: [0, null, 2, null, 3, null, 1, null, 2, null, 3, null, 1, null, null, null], plOct: 24, plType: 'triangle', plDecay: 1.2, lp: 2200 },
  hall: { bpm: 66, ch: [[45, 52, 55, 60], [41, 48, 52, 57], [38, 45, 48, 53], [40, 47, 50, 55]], pad: .018, pl: [3, null, null, 1, null, null, 2, null, null, 0, null, null, null, 2, null, null], plOct: 36, plType: 'sine', plDecay: 1.6, lp: 1800, echo: { t: .45, fb: .42 }, hum: .012, pulse: true },
  control: { bpm: 84, ch: [[50, 57, 61, 66], [47, 54, 57, 62], [43, 50, 54, 61], [45, 52, 54, 59]], pad: .012, ep: [0, 6], pl: [null, null, 3, null, null, null, 2, null, null, null, 1, null, null, 3, null, null], plOct: 24, plType: 'sine', plDecay: .9, lp: 3200, bass: true, hat: true, echo: { t: .36, fb: .25 } },
};
const music = (() => {
  let timer = null, master = null, bus = null, next = 0, step = 0, th = null, cur = null, hum = null;
  const N = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const mv = () => (booth ? .3 : .7) * vol('music');
  const tone = (type, f, t, a, peak, d, dest = bus) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(dest); o.start(t); o.stop(t + d + .05); return o; };
  function pad(ns, t, d) { for (const n of ns) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = N(n); o.detune.value = (Math.random() - .5) * 8; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(th.pad, t + 1.4); g.gain.linearRampToValueAtTime(.0001, t + d); o.connect(g).connect(bus); o.start(t); o.stop(t + d + .1); } }
  function noise(t, d, hp, peak) { const len = Math.floor(ac.sampleRate * d), b = ac.createBuffer(1, len, ac.sampleRate), c = b.getChannelData(0); for (let i = 0; i < len; i++) c[i] = (Math.random() * 2 - 1) * (1 - i / len); const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = peak; s.connect(f).connect(g).connect(bus); s.start(t); }
  function tick() {
    if (!ac || !th) return;
    const ST = 60 / th.bpm / 2;
    while (next < ac.currentTime + .25) {
      const bar = Math.floor(step / 16) % 4, s = step % 16, ch = th.ch[bar];
      if (s === 0) pad(ch, next, ST * 16 + .8);
      if (th.pl[s] != null) tone(th.plType, N(ch[th.pl[s]] + th.plOct), next, .005, .05, th.plDecay);
      if (th.ep && th.ep.includes(s)) for (const n of ch) { tone('triangle', N(n + 12), next, .01, .022, 1.4); tone('sine', N(n + 24), next, .005, .008, .6); }
      if (th.bass && (s === 0 || s === 8)) tone('sine', N(ch[0] - 12), next, .02, .09, ST * 6);
      if (th.pulse && (s === 0 || s === 8)) tone('sine', N(ch[0] - 12), next, .3, .05, ST * 7);
      if (th.hat && s % 4 === 2) noise(next, .06, 6500, .02);
      next += ST; step++;
    }
  }
  return {
    on: () => !!timer, theme: () => cur,
    start(id) {
      if (DEMO.on) return this.stop(); // the demo is silent
      id = THEMES[id] ? id : (cur || 'bench');
      if (timer && cur === id) return;
      this.stop(); cur = id; th = THEMES[id];
      if (store.music === false || !audio()) return;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = th.lp;
      master = ac.createGain(); master.gain.value = mv(); master.connect(ac.destination); lp.connect(master);
      bus = ac.createGain(); bus.connect(lp);
      if (th.echo) { const d = ac.createDelay(1), fb = ac.createGain(); d.delayTime.value = th.echo.t; fb.gain.value = th.echo.fb; bus.connect(d); d.connect(fb).connect(d); d.connect(lp); }
      if (th.hum) { const len = ac.sampleRate * 2, b = ac.createBuffer(1, len, ac.sampleRate), c = b.getChannelData(0); for (let i = 0; i < len; i++) c[i] = Math.random() * 2 - 1; hum = ac.createBufferSource(); hum.buffer = b; hum.loop = true; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; const g = ac.createGain(); g.gain.value = th.hum; hum.connect(f).connect(g).connect(master); hum.start(); }
      next = ac.currentTime + .1; step = 0; timer = setInterval(tick, 60); tick();
    },
    stop() { if (timer) clearInterval(timer); timer = null; if (hum) { try { hum.stop(); } catch {} hum = null; } if (master) { try { master.disconnect(); } catch {} master = null; } },
    setVol() { if (master) master.gain.value = mv(); },
  };
})();
const worldMusic = () => (L() ? L().world.id : LOOKS[document.documentElement.dataset.look].world);
function toggleMusic() { store.music = store.music === false; save(); if (store.music) music.start(worldMusic()); else music.stop(); syncHud(); }

// ================= HUD buttons =================
function syncHud() {
  const set = (id, on) => { const b = document.getElementById(id); if (b) b.setAttribute('aria-pressed', String(on)); };
  set('bMusic', store.music !== false); set('bSound', store.sfx !== false); set('bTheme', document.documentElement.dataset.theme === 'light'); set('bMotion', !motionPaused());
  const lk = document.getElementById('bLook'); if (lk) lk.textContent = LOOKS[document.documentElement.dataset.look]?.name || 'Look';
}

// ================= input =================
document.addEventListener('keydown', (e) => {
  poke();
  if (e.ctrlKey && e.altKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); staffGate(); return; }
  if (e.key === 'Escape') { e.preventDefault(); escape(); return; }
  if (picker) { // arrow keys move inside the open picker
    const opts = $$('.opt', picker.el); const i = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); opts[(i + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length].focus(); }
    if (e.key === 'Tab') { e.preventDefault(); closePicker(); }
    return;
  }
  if (e.key === 'Tab' && cardOpen()) { // keep focus inside the open card
    const f = $$('#card button, #card a, #card input, #card summary').filter((x) => !x.disabled); if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    return;
  }
  if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!booth) {
    if (e.key === 'l' || e.key === 'L') { setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'); return; }
    if (e.key === 'm' || e.key === 'M') { setMotion(!motionPaused()); toast(motionPaused() ? 'Pause motion on' : 'Motion on'); return; }
    if (e.key === 'O') { toggleMusic(); return; }
    if (e.key === 'o') { store.sfx = store.sfx === false; save(); syncHud(); return; }
  }
  if (cardOpen() || !S.level) return;
  if (/^[1-9]$/.test(e.key) && !isAap()) { const m = L().tiles[+e.key - 1]; if (m) { e.preventDefault(); addTask(m); } return; }
  if (e.key === 'r' || e.key === 'R') { e.preventDefault(); if (isAap()) runJob(); else runPlay(); }
});
document.addEventListener('pointerdown', () => { poke(); audio(); if (!music.on() && store.music !== false) music.start(worldMusic()); }, true);
// gamepad: D-pad moves focus, A presses, B goes back, Y runs, Start opens the menu
const padPrev = {};
function focusables() {
  const sel = picker ? '.picker .opt' : cardOpen() ? '#card button:not([disabled]), #card a, #card input' : '#main button:not([disabled]), #hud button';
  return $$(sel).filter((x) => x.offsetParent !== null || x.closest('.picker'));
}
function moveFocus(dir) {
  const f = focusables(); if (!f.length) return; const cur = document.activeElement; const i = f.indexOf(cur);
  if (i < 0) return f[0].focus();
  const r0 = cur.getBoundingClientRect(); const c0 = [r0.left + r0.width / 2, r0.top + r0.height / 2];
  let best = null, bd = Infinity;
  for (const el of f) {
    if (el === cur) continue; const r = el.getBoundingClientRect(); const c = [r.left + r.width / 2, r.top + r.height / 2];
    const dx = c[0] - c0[0], dy = c[1] - c0[1];
    const ok = dir === 'l' ? dx < -4 : dir === 'r' ? dx > 4 : dir === 'u' ? dy < -4 : dy > 4; if (!ok) continue;
    const d = (dir === 'l' || dir === 'r') ? Math.abs(dx) + Math.abs(dy) * 2.5 : Math.abs(dy) + Math.abs(dx) * 2.5;
    if (d < bd) { bd = d; best = el; }
  }
  (best || f[(i + (dir === 'u' || dir === 'l' ? -1 : 1) + f.length) % f.length]).focus();
}
function pollPad() {
  let pads = []; try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch { /* blocked by a permissions policy */ }
  const p = [...(pads || [])].find(Boolean);
  if (p) {
    const b = (i) => !!(p.buttons[i] && p.buttons[i].pressed);
    const ax = p.axes || [];
    const now = { u: b(12) || ax[1] < -.6, d: b(13) || ax[1] > .6, l: b(14) || ax[0] < -.6, r: b(15) || ax[0] > .6, a: b(0), bk: b(1), y: b(3), st: b(9) };
    const edge = (k) => now[k] && !padPrev[k];
    if (Object.values(now).some(Boolean)) { poke(); DEMO.lastInput = Date.now(); DEMO.loop = false; }
    if (DEMO.on && Object.entries(now).some(([k, v]) => v && !padPrev[k])) { endDemo(); Object.assign(padPrev, now); return requestAnimationFrame(pollPad); } // the button ends the demo and does nothing else
    for (const k of ['u', 'd', 'l', 'r']) if (edge(k)) moveFocus(k);
    if (edge('a') && document.activeElement && document.activeElement.click) document.activeElement.click();
    if (edge('y') && !cardOpen()) { if (isAap()) runJob(); else runPlay(); }
    if (edge('st') || edge('bk')) escape();
    Object.assign(padPrev, now);
  }
  requestAnimationFrame(pollPad);
}

// ================= attract mode: the game plays itself =================
// Left on the title screen for 20 s with no input, the game plays two puzzles by itself, the way a good player
// would, with the game's own engine: it builds each play task by task, picks the right settings, runs it twice and
// earns the gold. Then it goes back to the title and the idle clock starts again.
// Any key, click, tap or gamepad button ends the demo at once and goes back to the title; that input does nothing else.
// It doesn't start by itself in booth mode (booth has its own idle screens) or when motion is paused or reduced.
// ?demo=1 starts it after about 2 s on the title and loops it, for the arcade site; &label=0 hides the DEMO label.
// The demo saves nothing (the settings are copied before and put back after, and save() does nothing while it runs),
// and it makes no sound.
const DEMO_STOP = Symbol('demo stopped');
const DEMO_PLAN = [
  // World 1: install, configure and start nginx, idempotently, in three module tasks
  { level: 'w1-4', steps: [['tile', 'dnf'], ['tile', 'lineinfile'], ['tile', 'service'], ['pick', 2, 'enabled', 'true'], ['run']] },
  // World 2: change the config and restart only where it changed, with a handler
  { level: 'w2-3', steps: [['tile', 'lineinfile'], ['pick', 0, 'notify', 'Restart app'], ['run']] },
];
function demoEl(id, make) { let e = document.getElementById(id); if (!e) { e = make(); document.body.append(e); } return e; }
function demoChrome(on) {
  document.documentElement.dataset.demo = on ? 'on' : 'off';
  const tag = demoEl('demoTag', () => h('div', { id: 'demoTag', class: 'panel', role: 'status', text: 'DEMO · press any key' }));
  tag.hidden = !on || !DEMO.label;
  const cur = demoEl('demoCursor', () => h('div', { id: 'demoCursor', 'aria-hidden': 'true' }));
  if (!cur.firstChild) { const NS = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M4 2l15 11.5-6.6 1 3.9 7.3-2.9 1.5-3.9-7.4L4 20.5z'); svg.append(p); cur.append(svg); }
  cur.hidden = !on;
}
async function demoWait(run, ms) { await sleep(ms); if (run !== DEMO.run) throw DEMO_STOP; }
async function demoUntil(run, test, ms = 30000) { const t0 = Date.now(); while (!test()) { if (Date.now() - t0 > ms) throw DEMO_STOP; await demoWait(run, 120); } }
// move the pretend pointer to an element, then press it
async function demoPress(run, el) {
  if (!el) throw DEMO_STOP;
  const r0 = el.getBoundingClientRect(); // on a phone the board scrolls: bring the target into view first
  if (r0.top < 60 || r0.bottom > innerHeight - 10) { el.scrollIntoView({ block: 'center', behavior: motionPaused() ? 'auto' : 'smooth' }); await demoWait(run, motionPaused() ? 60 : 500); }
  const cur = $('#demoCursor'); const r = el.getBoundingClientRect();
  cur.style.left = `${Math.round(r.left + Math.min(r.width * .6, r.width - 8))}px`; cur.style.top = `${Math.round(r.top + r.height * .6)}px`;
  await demoWait(run, motionPaused() ? 150 : 650);
  cur.classList.add('press'); await demoWait(run, 160); cur.classList.remove('press');
  el.click();
}
async function demoStep(run, [kind, a, b, c]) {
  if (kind === 'tile') return demoPress(run, $(`#tray .tile[data-m="${a}"]`));
  if (kind === 'pick') { // open a setting's list of choices and pick the right value
    const field = $$(`#tasks [data-i="${a}"] button.pv`).find((x) => (x.getAttribute('aria-label') || '').startsWith(`${b}:`));
    await demoPress(run, field); await demoWait(run, 700);
    return demoPress(run, $$('.picker .opt').find((o) => o.querySelector('.mono').textContent === c));
  }
  if (kind === 'run') { await demoPress(run, $('#runB')); return demoUntil(run, () => S.phase === 'done' && cardOpen()); }
}
async function startDemo() {
  if (DEMO.on || S.level) return;
  DEMO.snap = JSON.stringify(store); DEMO.session = JSON.stringify(SESSION);
  DEMO.on = true; const run = ++DEMO.run;
  music.stop(); store.mode = 'expert'; store.coached = true; // expert: every play starts empty, so the demo builds it
  demoChrome(true); const cur = $('#demoCursor'); cur.style.left = `${innerWidth / 2}px`; cur.style.top = `${innerHeight * .7}px`;
  try {
    for (const p of DEMO_PLAN) {
      startLevel(p.level);
      await demoWait(run, 2600); await demoPress(run, $('#card .cta')); // read the puzzle card, then Start
      await demoWait(run, 900);
      for (const st of p.steps) { await demoStep(run, st); await demoWait(run, 900); }
      await demoWait(run, 3600); // read the result
    }
  } catch (e) { if (e !== DEMO_STOP) throw e; if (run === DEMO.run) endDemo(); return; }
  if (run === DEMO.run) endDemo();
}
function endDemo() {
  if (!DEMO.on) return;
  DEMO.on = false; DEMO.run++;
  store = JSON.parse(DEMO.snap); Object.assign(SESSION, JSON.parse(DEMO.session)); // put everything back as it was
  document.documentElement.dataset.look = LOOKS[store.look] ? store.look : 'diorama'; syncHud();
  closePicker(false); clearCoach(); demoChrome(false); stopClock();
  title();
}
// any key, click, tap or gamepad button (see pollPad) ends the demo; moving the mouse only resets the idle clock
for (const t of ['keydown', 'keyup', 'pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click', 'contextmenu', 'wheel', 'pointermove']) {
  window.addEventListener(t, (e) => {
    if (!e.isTrusted) return; // the demo's own presses
    DEMO.lastInput = Date.now();
    if (t === 'pointermove' || t === 'wheel') return;
    const start = t === 'keydown' || t === 'pointerdown' || t === 'mousedown' || t === 'touchstart';
    if (start && !e.repeat) DEMO.loop = false;
    let swallow = false;
    if (DEMO.on && start) { endDemo(); swallow = true; if (t === 'keydown') DEMO.swallowKey = e.key; else DEMO.swallowPointer = true; }
    else if (t === 'keydown' || t === 'keyup') { if (DEMO.swallowKey === e.key) { swallow = true; if (t === 'keyup') DEMO.swallowKey = null; } }
    else if (DEMO.swallowPointer || Date.now() < DEMO.swallowUntil) { swallow = true; if (t === 'pointerup' || t === 'touchend' || t === 'mouseup') { DEMO.swallowPointer = false; DEMO.swallowUntil = Date.now() + 80; } }
    if (swallow) { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); }
  }, { capture: true, passive: false });
}
setInterval(() => {
  if (DEMO.on || (booth && !DEMO.loop)) return;
  if (S.level || picker || !cardOpen() || $('#screen').dataset.kind !== 'title') return;
  const quiet = Date.now() - Math.max(DEMO.lastInput, DEMO.titleAt);
  if (DEMO.loop ? quiet >= 2000 : quiet >= 20000 && !motionPaused() && !matchMedia('(prefers-reduced-motion: reduce)').matches) startDemo();
}, 250);

// ================= start =================
function wireHud() {
  $('#bMenu').onclick = () => (S.level ? menu() : title());
  $('#bLook').onclick = looks;
  $('#bTheme').onclick = () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  $('#bMotion').onclick = () => setMotion(!motionPaused());
  $('#bMusic').onclick = toggleMusic;
  $('#bSound').onclick = () => { store.sfx = store.sfx === false; save(); syncHud(); };
  $('#hudLogo').append(logo('rh', '', 'Red Hat'));
  let holdT = null; const hot = $('#hot');
  hot.addEventListener('pointerdown', () => { holdT = setTimeout(staffGate, 3000); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) hot.addEventListener(ev, () => clearTimeout(holdT));
}
wireHud(); syncHud(); title(); requestAnimationFrame(pollPad);
