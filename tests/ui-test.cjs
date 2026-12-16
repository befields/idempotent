// Real input: taps, drag and drop, every key, and a gamepad.
const { ok, launch, open, clean, done } = require('./lib.cjs');
(async () => {
  const b = await launch();
  try {
    const p = await open(b, { store: { coached: false } });
    ok(await p.$eval('#card h1', (e) => e.textContent) === 'Idempotent', 'the title card opens');
    await p.click('#card .cta'); // Play -> worlds
    ok(await p.$$eval('#card .world', (w) => w.length) === 3, 'the world map shows three worlds');
    ok(await p.$$eval('#card .world[aria-disabled=true]', (w) => w.length) === 2, 'worlds 2 and 3 stay locked until the previous boss has a star');
    await p.click('#card .world'); await p.click('#card .lvl');
    ok(await p.$eval('#card h2', (e) => e.textContent) === 'First play', 'puzzle 1 opens with its intro');
    await p.click('#card .cta');
    await p.click('#tray .tile[data-m=dnf]');
    ok(await p.evaluate(() => S.play.length === 1 && S.play[0].m === 'dnf'), 'tapping a module adds a task');
    ok(await p.$eval('#tasks [data-i="0"] .pv', (e) => e.classList.contains('coach') && e.textContent.includes('▾')), 'the first puzzle points at the setting, which shows a ▾ caret');
    ok(await p.$eval('#tasks + .tip', (e) => /Tap any setting/.test(e.textContent)), 'a tip under the play says to tap a setting to choose');
    await p.click('#tasks [data-i="0"] .pv');
    const pk = await p.evaluate(() => { const e = document.querySelector('.picker[role=listbox]'); return e && { opts: [...e.querySelectorAll('[role=option]')].map((o) => o.textContent), cur: e.querySelector('[aria-selected=true]').textContent, focus: e.contains(document.activeElement) }; });
    ok(pk && pk.opts.join() === '✓nginx,httpd' && pk.cur.includes('nginx') && pk.focus, 'tapping a setting opens a picker listing every value, the current one marked and focused');
    await p.evaluate(() => [...document.querySelectorAll('.picker .opt')].find((o) => o.textContent.includes('httpd')).click());
    ok(await p.evaluate(() => S.play[0].name === 'httpd' && !document.querySelector('.picker') && document.activeElement.classList.contains('pv')), 'picking a value sets it, closes the picker and returns focus to the setting');
    await p.keyboard.press('Enter');
    ok(await p.evaluate(() => !!document.querySelector('.picker')), 'Enter on a setting opens the picker');
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
    ok(await p.evaluate(() => S.play[0].name === 'nginx'), 'arrow keys and Enter choose a value in the picker');
    await p.click('#tasks [data-i="0"] .pv'); await p.keyboard.press('Escape');
    ok(await p.evaluate(() => !document.querySelector('.picker') && S.play[0].name === 'nginx' && !cardOpen()), 'Esc closes the picker without changing anything');
    await p.click('#tasks [data-i="0"] .pv'); await p.mouse.click(5, 300);
    ok(await p.evaluate(() => !document.querySelector('.picker')), 'tapping outside closes the picker');
    // drag the shell tile above task 1
    const src = await (await p.$('#tray .tile[data-m=shell]')).boundingBox();
    const dst = await (await p.$('#tasks [data-i="0"]')).boundingBox();
    await p.mouse.move(src.x + 20, src.y + 20); await p.mouse.down();
    await p.mouse.move(src.x + 60, src.y + 40, { steps: 4 }); await p.mouse.move(dst.x + 40, dst.y + 5, { steps: 8 }); await p.mouse.up();
    ok(await p.evaluate(() => S.play.map((t) => t.m).join() === 'shell,dnf'), 'dragging a module drops it at the line shown');
    await p.click('#tasks [data-i="1"] .acts .ib'); // move dnf up
    ok(await p.evaluate(() => S.play.map((t) => t.m).join() === 'dnf,shell'), 'the up arrow moves a task');
    await p.click('#tasks [data-i="1"] .acts .ib:last-child');
    ok(await p.evaluate(() => S.play.length === 1), 'the cross removes a task');
    await p.keyboard.press('2');
    ok(await p.evaluate(() => S.play.length === 2 && S.play[1].m === 'shell'), 'key 2 adds the second module');
    await p.click('#tasks [data-i="1"] .acts .ib:last-child');
    ok(await p.evaluate(() => document.querySelector('pre#yaml').textContent.includes('ansible.builtin.dnf:') && document.querySelector('pre#yaml').textContent.includes('state: present')), 'the YAML shows the real module and its settings');
    await p.keyboard.press('r');
    await p.waitForFunction(() => S.phase === 'done', { timeout: 30000 });
    ok(await p.$eval('#card h2', (e) => e.textContent) === 'changed=0. Gold.', 'key R runs the play and the result card shows gold');
    ok(await p.$$eval('#card .facts li', (l) => l.length) === 3, 'the result card shows three fact cards with links');
    ok(await p.$$eval('#card .facts a', (a) => a.every((x) => x.rel.includes('noopener') && x.target === '_blank')), 'fact links open safely in a new tab');
    await p.click('#card .cta');
    ok(await p.$eval('#card h2', (e) => e.textContent) === 'Up and running', 'Next puzzle opens puzzle 2');
    await p.click('#card .cta');
    await p.keyboard.press('Escape');
    ok(await p.$eval('#card h2', (e) => e.textContent) === 'Paused', 'Esc opens the menu');
    await p.keyboard.press('Escape');
    ok(await p.evaluate(() => !cardOpen()), 'Esc again closes it');
    const th0 = await p.evaluate(() => document.documentElement.dataset.theme);
    await p.keyboard.press('l');
    ok(await p.evaluate((t) => document.documentElement.dataset.theme !== t && store.theme !== t, th0), 'L switches light and dark and remembers it');
    ok(await p.$eval('#bTheme', (e) => e.getAttribute('aria-pressed')) === 'true', 'the light button shows its state');
    await p.keyboard.press('m');
    ok(await p.evaluate(() => document.documentElement.dataset.motion === 'on'), 'M turns motion back on');
    await p.keyboard.press('m');
    ok(await p.evaluate(() => document.documentElement.dataset.motion === 'paused' && store.motion === 'paused'), 'M pauses motion again and remembers it');
    await p.keyboard.press('o');
    ok(await p.evaluate(() => store.sfx === true), 'O toggles sound effects');
    await p.keyboard.down('Shift'); await p.keyboard.press('O'); await p.keyboard.up('Shift');
    ok(await p.evaluate(() => store.music === true), 'Shift+O toggles music');
    await p.keyboard.down('Shift'); await p.keyboard.press('O'); await p.keyboard.up('Shift');
    // Look switch
    await p.click('#bLook');
    await p.click('#card .look:nth-child(3)');
    ok(await p.evaluate(() => document.documentElement.dataset.look === 'control' && store.lookPinned), 'the Look card switches to the control room and keeps it');
    const bg = await p.evaluate(() => getComputedStyle(document.querySelector('#art .layer')).backgroundImage.slice(0, 30));
    ok(bg.startsWith('url("data:image/webp'), 'the painted background is an embedded WebP');
    await p.keyboard.press('Escape');
    // How to play says plainly that settings are choices
    await p.evaluate(() => howTo());
    ok(await p.$eval('#card', (e) => /Tap a setting to change it\./.test(e.textContent) && /list of choices/.test(e.textContent)), 'How to play says to tap a setting to see and pick its values');
    await p.evaluate(() => hideCard());
    // Settings: open every world for a demo
    await p.evaluate(() => settings());
    await p.evaluate(() => [...document.querySelectorAll('#card .setrow')].find((r) => /Open every world/.test(r.textContent)).querySelector('button').click());
    await p.evaluate(() => worldMap());
    ok(await p.$$eval('#card .world[aria-disabled=true]', (w) => w.length) === 0, 'Settings → Open every world unlocks every world');
    await p.evaluate(() => { store.openAll = false; save(); hideCard(); });
    // focus trap in a card
    await p.keyboard.press('Escape');
    const trapped = await p.evaluate(async () => { const f = [...document.querySelectorAll('#card button')]; f[f.length - 1].focus(); return f.length; });
    await p.keyboard.press('Tab');
    ok(await p.evaluate(() => document.querySelector('#card').contains(document.activeElement)), `Tab stays inside an open card (${trapped} buttons)`);
    await p.keyboard.press('Escape');
    // gamepad: fake one pad and press A on the focused tile, then Y to run
    await p.evaluate(() => {
      window.__pad = { buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0] };
      navigator.getGamepads = () => [window.__pad];
      S.play = []; render(); document.querySelector('#tray .tile[data-m=dnf]').focus();
    });
    const press = async (i) => { await p.evaluate((i) => { __pad.buttons[i].pressed = true; }, i); await new Promise((r) => setTimeout(r, 120)); await p.evaluate((i) => { __pad.buttons[i].pressed = false; }, i); await new Promise((r) => setTimeout(r, 120)); };
    await press(0);
    ok(await p.evaluate(() => S.play.length === 1), 'gamepad A presses the focused module');
    await p.evaluate(() => document.querySelector('#tray .tile[data-m=dnf]').focus());
    await press(15);
    ok(await p.evaluate(() => document.activeElement.dataset.m === 'service'), 'gamepad D-pad right moves focus to the next module');
    await press(1);
    ok(await p.evaluate(() => cardOpen() && document.querySelector('#card h2').textContent === 'Paused'), 'gamepad B opens the menu');
    await press(1);
    await p.evaluate(() => { S.play = [{ m: 'dnf', name: 'nginx', state: 'present' }, { m: 'service', name: 'nginx', state: 'started', enabled: null }]; render(); });
    await press(3);
    await p.waitForFunction(() => S.phase === 'done', { timeout: 30000 });
    ok(await p.evaluate(() => store.stars['w1-2'].every(Boolean)), 'gamepad Y runs the play');
    clean(p, 'ui');
  } finally { await b.close(); done(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
