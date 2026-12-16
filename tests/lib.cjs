// Shared test helpers: launch headless Chrome, open the game with a seeded store, fail on errors or network use.
const path = require('path');
const puppeteer = require('puppeteer-core');
const FILE = process.env.IDEM_FILE || path.join(__dirname, '..', 'idempotent.html');
let passed = 0;
function ok(cond, msg) { if (!cond) { console.error(`FAIL: ${msg}`); process.exitCode = 1; throw new Error(msg); } passed++; console.log(`ok  ${msg}`); }
async function launch() {
  return puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
}
async function open(browser, { w = 1440, h = 900, store = {}, query = '' } = {}) {
  const page = await browser.newPage();
  page.errors = []; page.net = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('request', (r) => { if (!/^(data|file|blob|about):/.test(r.url())) page.net.push(r.url()); });
  await page.setViewport({ width: w, height: h });
  const seed = { motion: 'paused', music: false, sfx: false, coached: true, mode: 'expert', ...store };
  await page.evaluateOnNewDocument((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('idempotent-v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, seed);
  await page.goto('file://' + FILE + query);
  return page;
}
function clean(page, what) { ok(page.errors.length === 0, `${what}: no page errors ${page.errors.join(' | ')}`); ok(page.net.length === 0, `${what}: no network requests ${page.net.join(' ')}`); }
function done() { console.log(`${passed} passed`); }
module.exports = { ok, launch, open, clean, done, FILE };
