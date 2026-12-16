// One offline file: a strict CSP, no network APIs, every fact sourced in docs/facts.md, QR codes that decode the same as qrencode.
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
const { ok, launch, open, clean, done, FILE } = require('./lib.cjs');
(async () => {
  const html = fs.readFileSync(FILE, 'utf8');
  ok(/http-equiv="Content-Security-Policy" content="default-src 'none'/.test(html), 'a Content-Security-Policy with default-src none');
  ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/.test(html), 'no network APIs in the file');
  ok(!/<script[^>]+src=|<link[^>]+href=["']https?:/.test(html), 'no external scripts or stylesheets');
  ok(!/innerHTML\s*=/.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'game.js'), 'utf8')), 'the game never writes innerHTML');
  const facts = fs.readFileSync(path.join(__dirname, '..', 'docs', 'facts.md'), 'utf8');
  const b = await launch();
  try {
    const p = await open(b);
    const F = await p.evaluate(() => ({ facts: FACT, checked: FACTS_CHECKED, used: [...new Set(ALL_LEVELS.flatMap((l) => l.facts))] }));
    for (const [k, f] of Object.entries(F.facts)) {
      ok(/^https:\/\/docs\.(redhat|ansible)\.com\//.test(f.u), `fact ${k} links to the official docs`);
      ok(facts.includes(f.u) && facts.includes(`\`${k}\``), `fact ${k} and its link are listed in docs/facts.md`);
    }
    ok(F.used.every((k) => F.facts[k]), 'every fact a puzzle names exists');
    ok(facts.includes(F.checked), 'the check date in the game matches docs/facts.md');
    const reference = (t) => execFileSync('qrencode', ['-8', '-l', 'L', '-m', '0', '-t', 'ASCII', '-o', '-', t], { encoding: 'utf8' })
      .split('\n').filter((l) => l.length).map((l) => Array.from({ length: l.length / 2 }, (_, i) => (l[i * 2] === '#' ? 1 : 0)).join('')).join('/');
    for (const [k, f] of Object.entries(F.facts)) {
      const ref = reference(f.u);
      const forced = await p.evaluate((t) => { const r = []; for (let m = 0; m < 8; m++) { const q = QR.encode(t, m); r.push(q ? q.mod.map((row) => row.map((x) => (x ? 1 : 0)).join('')).join('/') : null); } return r; }, f.u);
      ok(forced.includes(ref), `QR for fact ${k} matches qrencode module for module`);
    }
    clean(p, 'offline');
    // Gamepads blocked by a permissions policy (an embed without allow="gamepad"): the pad poll must not throw.
    const gp = await b.newPage(); const gpErrs = []; gp.on('pageerror', (e) => gpErrs.push(e.message));
    await gp.evaluateOnNewDocument(() => { navigator.getGamepads = () => { throw new DOMException("Failed to execute 'getGamepads' on 'Navigator': Access to the feature \"gamepad\" is disallowed by permissions policy.", 'SecurityError'); }; });
    await gp.goto('file://' + FILE); await new Promise((r) => setTimeout(r, 800));
    ok(gpErrs.length === 0, `with gamepads blocked by a permissions policy there are no page errors ${gpErrs.join(' | ')}`);
    await gp.close();
  } finally { await b.close(); done(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
