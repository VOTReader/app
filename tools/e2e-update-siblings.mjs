#!/usr/bin/env node
/* e2e-update-siblings: a release that has something to tell tells it once, and a tap opens it.
 *
 *   npm run build && node tools/e2e-update-siblings.mjs [--shots DIR]
 *
 * A reader has the app open in two tabs. A release comes with one thing a reader notices. Both tabs reload onto it,
 * once each; "Updated · See what's new" comes in one of them, not in both and not again after another reload; a tap on
 * it opens the list, and the list holds the words of this release and none of the one he had. A release with nothing
 * to tell reloads both and says nothing.
 *
 * Serves the built tree with the real service worker; a release is service-worker.js with a longer CACHE_VERSION and
 * a whats-new.json with one more item, which is how a deploy differs from what a reader has. */
import http from 'node:http';
import { resolve, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import puppeteer from 'puppeteer';
import { installFailureReport } from './e2e-walk-lib.mjs';

installFailureReport('e2e-update-siblings');

const argv = process.argv.slice(2);
const shots = argv.includes('--shots') ? argv[argv.indexOf('--shots') + 1] : null;
if (shots) mkdirSync(shots, { recursive: true });
const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

const OLD = 'What the release before this one brought', NEW = 'What this release brings', T = 1_700_000_000_000;
let release = '', notes = { since: T, items: [{ t: T, text: OLD }] };
const server = http.createServer((req, res) => {
  const path = decodeURIComponent((req.url || '/').split('?')[0]);
  const send = (/** @type {string | Buffer} */ body, /** @type {string} */ ext) => { res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(body); };
  if (path === '/whats-new.json') { send(JSON.stringify(notes), '.json'); return; }
  const file = normalize(resolve(ASSETS, '.' + (path === '/' ? '/index.html' : path)));
  if (!file.startsWith(ASSETS) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  if (path === '/service-worker.js') send(readFileSync(file, 'utf8').replace(/(CACHE_VERSION = '[^']+)'/, `$1${release}'`), '.js');
  else send(readFileSync(file), extname(file).toLowerCase());
});
await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}/index.html`;

let failures = 0;
const check = (/** @type {boolean} */ good, /** @type {string} */ what) => { console.log((good ? 'ok   ' : 'FAIL ') + what); if (!good) failures++; };
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.createBrowserContext();

/** A tab that counts its documents and hears every update message the reader is shown. @param {string} name */
async function tab(name) {
  const page = await ctx.newPage();
  const it = { page, name, loads: 0, said: /** @type {string[]} */ ([]) };
  await page.setViewport({ width: 412, height: 860, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  page.on('domcontentloaded', () => { it.loads++; });
  page.on('pageerror', (e) => check(false, `${name}: the page threw ${e.message}`));
  await page.exposeFunction('__said', (/** @type {string} */ t) => { it.said.push(t); });
  await page.evaluateOnNewDocument(() => {
    let last = '';
    setInterval(() => {
      const e = document.getElementById('vot-toast-updated'), now = e && e.classList.contains('show') ? (e.textContent || '').trim() : '';
      if (now && now !== last) /** @type {any} */ (window).__said(now);
      last = now;
    }, 50);
  });
  await page.goto(BASE, { waitUntil: 'load' });
  await up(it);
  return it;
}
const up = (/** @type {any} */ it) => it.page.waitForFunction(() => (document.querySelector('#root')?.children.length || 0) > 0 && !!navigator.serviceWorker.controller, { timeout: 30000 });
/** A release goes out, and both tabs come up on it. @param {any[]} tabs @param {string} name */
async function publish(tabs, name) {
  release = '-' + name;
  for (const t of tabs) { t.loads = 0; t.said = []; }
  await tabs[0].page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => { r?.update(); }));
  for (let i = 0; i < 300 && !tabs.every((t) => t.loads); i++) await sleep(100);
  await Promise.all(tabs.map(up));
  await sleep(3000);   // time for a message, or for a second reload that must not come
  check(tabs.every((t) => t.loads === 1), `${name}: each tab reloads once (${tabs.map((t) => t.loads)})`);
}

try {
  const one = await tab('tab 1'), two = await tab('tab 2'), tabs = [one, two];
  await sleep(1000);
  check(!one.said.length && !two.said.length, 'a new reader is told of no update');
  /* He had the release before this one, and was told of it. */
  await publish(tabs, 'quiet');
  check(!one.said.length && !two.said.length, `a release with nothing new to tell says nothing (${[...one.said, ...two.said]})`);

  notes = { since: T, items: [{ t: T + 5000, text: NEW }, ...notes.items] };
  await publish(tabs, 'told');
  const said = [...one.said, ...two.said];
  check(said.length === 1 && said[0] === 'Updated · See what’s new', `a release with something to tell says it in one tab (${JSON.stringify(said)})`);
  const at = one.said.length ? one : two;
  await at.page.bringToFront();
  if (shots) await at.page.screenshot({ path: resolve(shots, 'message.png') });
  const box = await at.page.evaluate(() => { const r = document.getElementById('vot-toast-updated')?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null; });
  if (box) await at.page.touchscreen.tap(box[0], box[1]);
  await sleep(1200);
  const sheet = await at.page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].map((d) => d.textContent || '').join('|'));
  if (shots) await at.page.screenshot({ path: resolve(shots, 'list.png') });
  check(sheet.includes(NEW) && !sheet.includes(OLD), `a tap on it opens what this release brings, and only that (${sheet.slice(0, 120)})`);

  at.said = [];
  await at.page.reload({ waitUntil: 'load' });
  await up(at);
  await sleep(2500);
  check(!at.said.length, `it is not told twice (${at.said})`);
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `\ne2e-update-siblings: ${failures} FAILED` : '\ne2e-update-siblings PASS');
process.exit(failures ? 1 : 0);
