// Booth mode: attract screen, a three-puzzle run, initials, today's top 10, idle reset, staff PIN.
const { ok, launch, open, clean, done } = require('./lib.cjs');
(async () => {
  const b = await launch();
  try {
    const p = await open(b, { query: '?booth' });
    ok(await p.evaluate(() => booth && document.documentElement.dataset.booth === 'on'), '?booth turns booth mode on');
    ok(await p.$eval('#card .cta', (e) => e.textContent) === 'Touch to play', 'the booth title says Touch to play');
    ok(await p.$eval('#bTheme', (e) => getComputedStyle(e).display) === 'none', 'settings buttons are hidden from visitors');
    await p.keyboard.press('l');
    ok(await p.evaluate(() => document.documentElement.dataset.theme === 'dark'), 'L does nothing in booth mode');
    await p.click('#card .cta');
    ok(await p.evaluate(() => S.boothRun && L().id === 'w1-1'), 'Touch to play starts the booth run at puzzle 1');
    await p.click('#card .cta');
    ok(await p.$eval('#clock', (e) => /^\d:\d\d$/.test(e.textContent)), 'a relaxed clock shows in booth mode');
    const sols = { 'w1-1': [['dnf', { name: 'nginx' }]], 'w1-2': [['dnf', {}], ['service', {}]], 'w1-4': [['dnf', {}], ['lineinfile', {}], ['service', { enabled: true }]] };
    for (const id of ['w1-1', 'w1-2', 'w1-4']) {
      await p.evaluate(async (sol) => { hideCard(); S.play = []; for (const [m, o] of sol) { addTask(m); Object.assign(S.play[S.play.length - 1], o); } render(); await runPlay(); }, sols[id]);
      ok(await p.$$eval('#card .facts .qr svg', (q) => q.length) === 3, `${id}: booth fact cards show QR codes instead of links`);
      ok(await p.$$eval('#card .facts a', (a) => a.length) === 0, `${id}: no links that would leave the kiosk`);
      await p.click('#card .cta');
    }
    ok(await p.$eval('#card .initials', (e) => e.textContent) === '___', 'after three puzzles it asks for initials');
    for (const c of ['B', 'F', 'Z']) await p.evaluate((c) => [...document.querySelectorAll('#card .keys button')].find((x) => x.textContent === c).click(), c);
    ok(await p.$eval('#card .initials', (e) => e.textContent) === 'BFZ', 'the on-screen keyboard types initials');
    await p.click('#card .cta');
    ok(await p.evaluate(() => todayList()[0].name === 'BFZ' && todayList()[0].score > 0), 'the score lands on today’s top 10');
    ok(await p.$eval('#card h2', (e) => e.textContent) === 'Today’s top 10', 'today’s top 10 is shown');
    // idle reset in the middle of a puzzle
    await p.evaluate(() => { boothStart(); hideCard(); idleAt = Date.now() - 61000; });
    await p.waitForFunction(() => !S.level, { timeout: 5000 });
    ok(true, 'after a minute idle the game goes back to the start');
    // staff PIN: set, then verify, then lock after three misses
    await p.keyboard.down('Control'); await p.keyboard.down('Alt'); await p.keyboard.press('s'); await p.keyboard.up('Alt'); await p.keyboard.up('Control');
    ok(await p.$eval('#card h2', (e) => e.textContent) === 'Set a staff PIN', 'Ctrl+Alt+S asks to set a staff PIN the first time');
    const typePin = (pin) => p.evaluate((pin) => { for (const c of pin) [...document.querySelectorAll('#card .keys button')].find((x) => x.textContent === c).click(); }, pin);
    await typePin('2468');
    ok(await p.$eval('#card h2', (e) => e.textContent) === 'Staff', 'a new PIN opens the staff menu');
    ok(await p.evaluate(() => store.staffPin && !JSON.stringify(store).includes('2468')), 'the PIN is stored only as a salted hash');
    await p.evaluate(() => staffGate()); await typePin('2468');
    ok(await p.$eval('#card h2', (e) => e.textContent) === 'Staff', 'the right PIN opens the staff menu');
    await p.evaluate(() => staffGate());
    for (let i = 0; i < 3; i++) await typePin('1111');
    await typePin('2468');
    ok(await p.$eval('#card p', (e) => /Locked/.test(e.textContent)), 'three wrong PINs lock the staff menu for a minute');
    await p.evaluate(() => { store.pinLockUntil = 0; save(); staffGate(); }); await typePin('2468');
    await p.evaluate(() => [...document.querySelectorAll('#card button')].find((x) => x.textContent === 'Leave booth mode').click());
    ok(await p.evaluate(() => !booth && document.documentElement.dataset.booth === 'off'), 'staff can leave booth mode');
    clean(p, 'booth');
  } finally { await b.close(); done(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
