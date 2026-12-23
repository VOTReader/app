/* e2e-route-focus — lw-ui-10 (lw-check-12): focus follows the reader from screen to screen, in a real browser.

   Serves the committed tree, boots a fresh profile in headless Chrome and walks:
     K1  by keyboard: Home > Quick settings > Settings > Your data > Back > Back   (lw-check-12's walk)
     K2  by keyboard: Home > Volumes > a letter > Back > Back
     P   the place: a long letter scrolled down, Settings opened from it and Back: the letter lands where it was,
         to the pixel, with focus back on the control that opened Settings
     S   keyboard scroll: PageDown with focus on the letter's heading moves the page as it does from <body>
     T   by touch/mouse: the same opens draw no focus ring (:focus-visible stays off) and scroll nothing
   Each step prints where focus is. Exit 0 = every expectation held; 1 = a FAIL line; 2 = not drivable.
   --shots <dir> writes a picture of the keyboard open (ring) and the pointer open (no ring). */

import http from 'node:http';
import { resolve, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import puppeteer from 'puppeteer';
import { throughFirstRun, declineTourOffer } from './first-run.mjs';

const argv = process.argv.slice(2);
const shotsDir = argv.includes('--shots') ? argv[argv.indexOf('--shots') + 1] : null;
const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..', 'app', 'src', 'main', 'assets');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4' };
const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/' || urlPath === '') urlPath = '/index.html';
  const filePath = normalize(resolve(ASSETS, '.' + urlPath));
  if (!filePath.startsWith(ASSETS) || !existsSync(filePath) || !statSync(filePath).isFile()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(readFileSync(filePath));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const failures = [];
const fail = (m) => { failures.push(m); console.log('FAIL ' + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LETTER = /^(Letter 12)?Regarding the Celebration of Christmas/; // a long letter (Volume One, Letter 12)
const BACK = /^(Back|Back to .+|Home)$/;
const SCROLLER = '.pager-page.is-active .screen-scroll, .screen-layout > .screen-scroll';
let exitCode = 0;

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=d3d11', '--window-size=412,915'] });
console.log(`browser ${await browser.version()}`);
try {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 412, height: 860, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));

  /** Where focus is: tag, name, ring on or off, and whether it sits in a sheet. */
  const where = () => page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return { at: 'BODY', ring: false };
    const name = (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50);
    return { at: a.tagName + ':' + name, ring: a.matches(':focus-visible'), outline: getComputedStyle(a).outlineStyle, sheet: !!a.closest('[role="dialog"], [role="menu"]') };
  });
  const st = () => page.evaluate((sel) => { const el = document.querySelector(sel); return el ? Math.round(el.scrollTop) : null; }, SCROLLER);
  const settled = async () => {
    await page.waitForFunction(() => !document.body.classList.contains('scroll-restoring'), { timeout: 15000 }).catch(() => {});
    await sleep(900);
  };
  /** Focus the first visible control whose name matches (outside sheets unless asked), then press a key on it. */
  const kbd = async (re, { key = 'Enter', inSheet = false, sel = 'button, a, [role="button"], [role="menuitem"], [role="link"], [role="tab"]' } = {}) => {
    const ok = await page.evaluate((src, sel, inSheet) => {
      const rx = new RegExp(src);
      const live = [...document.querySelectorAll(sel)].filter((b) => !b.closest('.tab-bg-draw, [inert], [aria-hidden="true"]')
        && (!!b.closest('[role="dialog"], [role="menu"]') === inSheet) && b.getClientRects().length);
      const b = live.find((x) => rx.test((x.getAttribute('aria-label') || x.textContent || '').replace(/\s+/g, ' ').trim()));
      if (b) b.focus();
      return b ? (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50) : null;
    }, re.source, sel, inSheet);
    if (!ok) {
      const seen = await page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((b) => b.getClientRects().length && !b.closest('.tab-bg-draw, [inert]'))
        .map((b) => (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30)).slice(0, 30), sel);
      fail(`no control /${re.source}/ to press; seen: ${JSON.stringify(seen)}`); return null;
    }
    await page.keyboard.press(key);
    await sleep(650);
    return ok;
  };
  /** A mouse click on a control (pointerdown, focus by the browser, click), as a touch or mouse reader does. */
  const tap = async (re, sel = 'button, a, [role="button"]') => {
    const box = await page.evaluate((src, sel) => {
      const rx = new RegExp(src);
      const b = [...document.querySelectorAll(sel)].filter((x) => !x.closest('.tab-bg-draw, [inert], [aria-hidden="true"], [role="dialog"], [role="menu"]') && x.getClientRects().length)
        .find((x) => rx.test((x.getAttribute('aria-label') || x.textContent || '').replace(/\s+/g, ' ').trim()));
      if (!b) return null;
      const r = b.getClientRects()[0];
      return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 };
    }, re.source, sel);
    if (!box) { fail(`no control /${re.source}/ to tap`); return false; }
    await page.mouse.click(box.x, box.y);
    await sleep(650);
    return true;
  };
  const expectAt = async (step, want, { ring } = {}) => {
    const w = await where();
    const ok = typeof want === 'string' ? w.at === want : want.test(w.at);
    console.log(`${ok ? '  ok ' : '  !! '} ${step}: ${w.at}  ring=${w.ring} outline=${w.outline || '-'}`);
    if (!ok) fail(`${step}: focus at ${w.at}, wanted ${want}`);
    if (ring !== undefined && w.ring !== ring) fail(`${step}: ring ${w.ring}, wanted ${ring}`);
    return w;
  };

  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('#root') && document.querySelector('#root').children.length > 0, { timeout: 30000 });
  await throughFirstRun(page);
  await sleep(800);
  await declineTourOffer(page);
  await sleep(500);
  const boot = await where();
  console.log(`  boot (no key or touch yet in this walk's Home): ${boot.at}`);

  // K1: lw-check-12's walk, all by keyboard.
  console.log('K1 Home > Quick settings > Settings > Your data > Back > Back (keyboard)');
  await page.keyboard.press('Tab');
  await kbd(/^Quick settings$/);
  await expectAt('Quick settings open', /./);
  await kbd(/^Settings$/, { inSheet: true });
  await expectAt('Settings opened', 'H1:Settings', { ring: true });
  await kbd(/^Your data/);
  await expectAt('Your data opened', 'H1:Your data', { ring: true });
  await kbd(/^Back to Settings$/);
  await expectAt('Back to Settings', /^BUTTON:Your data/);
  await page.keyboard.press('Escape'); // the phone's and the browser's Back take the same road (a bare screen change)
  await sleep(650);
  await expectAt('Escape back to Home', /^BUTTON:Quick settings$/);

  // K2: a volume, a letter, Back, Back.
  console.log('K2 Home > Volumes > a letter > Back > Back (keyboard)');
  await kbd(/The Volumes of Truth/);
  await expectAt('Volumes opened', /^H1:/, { ring: true });
  await kbd(/^Volume One/);
  const vol = await expectAt('Volume One opened', /^H1:/, { ring: true });
  const letterName = await kbd(LETTER);
  if (!letterName) { exitCode = 2; throw new Error('no letter row in ' + vol.at); }
  await settled();
  await expectAt(`letter opened (${letterName})`, /^(H1|BUTTON):/, { ring: true });

  // S: keyboard scroll from the heading vs from <body> (where focus used to fall).
  console.log('S PageDown from the heading and from <body>');
  const s0 = await st();
  await page.keyboard.press('PageDown'); await sleep(700);
  const s1 = await st();
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('PageDown'); await sleep(700);
  const s2 = await st();
  console.log(`  heading: ${s0} -> ${s1} (${s1 - s0} px); body: ${s1} -> ${s2} (${s2 - s1} px)`);
  if (!(s1 > s0)) fail(`PageDown from the letter's heading moved ${s1 - s0} px`);

  // P: the place survives a screen opened from the letter and Back, by the bar's Back and by the "Back to" road.
  const leaveAndBack = async (label, open, wantOpen, back = BACK) => {
    console.log('P ' + label);
    await page.evaluate((sel) => { const el = document.querySelector(sel); el.scrollTop = 2600; el.dispatchEvent(new Event('scroll')); }, SCROLLER);
    await sleep(1800); // the place is written
    const opener = await open();
    if (!opener) return;
    const y = await page.evaluate(() => window.__rfLeftAt);
    await settled();
    await expectAt('opened from the letter', wantOpen);
    await kbd(back);
    await settled();
    const yb = await st();
    console.log(`  place: left at ${y}, back at ${yb} (${yb - y} px)`);
    if (Math.abs(yb - y) > 1) fail(`${label}: place after Back ${yb}, left at ${y}`);
    await expectAt('focus back on the opener', new RegExp('^(BUTTON|A):' + opener.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 20)));
    await sleep(1500);
    const yl = await st();
    if (yl !== yb) fail(`${label}: the place moved after the landing: ${yb} -> ${yl}`);
  };
  /** Focus a control quietly (as Tab would bring it into view), note the place, press Enter. */
  const openBy = (re) => async () => {
    const name = await page.evaluate((src, sel) => {
      const rx = new RegExp(src);
      const b = [...document.querySelectorAll('button, a')].filter((x) => !x.closest('.tab-bg-draw, [inert], [aria-hidden="true"]') && x.getClientRects().length)
        .find((x) => rx.test((x.getAttribute('aria-label') || x.textContent || '').replace(/\s+/g, ' ').trim()));
      if (!b) return null;
      b.focus();
      const sc = document.querySelector(sel); window.__rfLeftAt = sc ? Math.round(sc.scrollTop) : null;
      return (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50);
    }, re.source, SCROLLER);
    if (!name) { fail(`no control /${re.source}/ in the letter`); return null; }
    await sleep(300);
    await page.evaluate((sel) => { const sc = document.querySelector(sel); window.__rfLeftAt = sc ? Math.round(sc.scrollTop) : null; }, SCROLLER);
    await page.keyboard.press('Enter');
    await sleep(700);
    return name;
  };
  await leaveAndBack('Search from the letter\'s bar, then the bar\'s Back', openBy(/^Search$/), /^INPUT:/);
  await openBy(/^Footnote 2, Hosea 4:6$/)();   // the row in the list of footnotes opens in place
  await leaveAndBack('a footnote\'s Read chapter (Hosea 4:6), then Back to the letter', openBy(/^Read chapter$/), /^SPAN:6 My people/, /^Back to Volume One · Regarding/); // the from-letter pill
  await kbd(BACK);
  await expectAt('Back to the volume: the letter row', new RegExp('^BUTTON:' + letterName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 20)));
  if (shotsDir) await page.screenshot({ path: resolve(shotsDir, 'keyboard-back-to-row.png') });

  // T: a touch or mouse reader sees nothing new.
  console.log('T the same by mouse');
  // A touch or mouse reader: their last focus came from a pointer, not a key (a click on the page's words).
  const words = await page.evaluate(() => { const p = [...document.querySelectorAll('.screen-scroll h2, .screen-scroll p, .screen-scroll .ui-section-title')].find((e) => e.getClientRects().length);
    if (!p) return null; const r = p.getClientRects()[0]; return { x: r.left + 4, y: r.top + r.height / 2 }; });
  if (words) { await page.mouse.click(words.x, words.y); await sleep(300); }
  await tap(LETTER);
  await settled();
  const tp = await expectAt('letter opened by mouse', /^(H1|BUTTON):/, { ring: false });
  if (tp.outline && tp.outline !== 'none') fail(`a pointer open drew an outline: ${tp.outline}`);
  const t0 = await st();
  if (shotsDir) await page.screenshot({ path: resolve(shotsDir, 'pointer-open-no-ring.png') });
  await sleep(800);
  if ((await st()) !== t0) fail('the page moved after a pointer open');
  await tap(BACK);
  await expectAt('Back by mouse', /^BUTTON:/, { ring: false });
  await page.keyboard.press('Tab');
  await sleep(300);
  await expectAt('the next Tab goes on from the row', /./);

  if (errors.length) fail('page errors: ' + errors.join(' | '));
} catch (e) {
  console.log('ERR ' + (e && e.stack ? e.stack : e));
  if (!exitCode) exitCode = 2;
} finally {
  await browser.close();
  server.close();
}
if (failures.length && !exitCode) exitCode = 1;
console.log(exitCode === 0 ? 'PASS route focus' : `FAIL route focus (${failures.length})`);
process.exit(exitCode);
