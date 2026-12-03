/* e2e-clock: the app on a day that is not today (lw-engine-11, 2026-12-02).
   Boots a fresh profile in a real Chrome with the page's clock moved (tools/clock-shift.js: Date only, ticking, in TZ,
   default America/Denver), seeds History visits and reading days dated around that moment through the app's own stores,
   reloads, and reads what a reader sees: Home, and History's day groups.
   K1 History: the visit minutes ago sits under Today, last evening's under Yesterday (on the 1st of a month or year it
      is in last month's / last year's group, still open), the 400-day-old one under its year; no visit lost.
   K2 no page error on boot or on either screen.
   Run: node tools/e2e-clock.mjs --clock 2027-01-01T00:30 [--shots DIR] [--json FILE]   (after npm run build; ~30 s)
   Exit 1 on a finding. */
import puppeteer from 'puppeteer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { serveOwnTree } from './e2e-read-serve.mjs';
import { clockFromArgs, shiftPageClock } from './clock-shift.js';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const CLOCK = clockFromArgs(argv) || { offset: 0, tz: process.env.TZ || 'America/Denver' };
const SHOTS = opt('--shots') ? resolve(opt('--shots')) : null;
const JSON_OUT = opt('--json') ? resolve(opt('--json')) : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const need = (ok, msg) => { if (!ok) fails.push(msg); };

const { server, url } = await serveOwnTree();
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] });
const out = { clock: null, home: null, history: null, errors: [] };
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(30000);
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => out.errors.push(String(e).slice(0, 300)));
  await shiftPageClock(page, CLOCK.offset, CLOCK.tz);
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: resolve(SHOTS, name + '.png') }); };
  const clickText = async (re, sel = 'button, [role="button"], a') => {
    for (let i = 0; i < 60; i++) {
      const ok = await page.evaluate((src, s) => {
        const rx = new RegExp(src, 'i');
        const el = [...document.querySelectorAll(s)].find((b) => b.getClientRects().length > 0 && !b.closest('[inert]')
          && (rx.test((b.textContent || '').trim()) || rx.test((b.getAttribute('aria-label') || '').trim())));
        if (!el) return false;
        el.scrollIntoView({ block: 'center' }); el.click(); return true;
      }, re.source, sel);
      if (ok) { await sleep(600); return; }
      await sleep(250);
    }
    throw new Error(`no control matching ${re}`);
  };
  const loaded = () => page.waitForFunction(() => ['HistoryStore', 'ReadingStreakStore'].every((n) => window[n] && window[n]._state === 'loaded'));
  const home = async () => {
    for (let i = 0; i < 10 && !(await page.evaluate(() => !!document.querySelector('.home-root'))); i++) {
      await page.evaluate(() => {
        const b = [...document.querySelectorAll('.tabbar-tab')].find((x) => /^Home$/.test((x.textContent || '').trim()))
          || document.querySelector('button[title="Home"]')
          || [...document.querySelectorAll('button')].find((x) => /^(Continue|Maybe later)$/.test((x.textContent || '').trim()));
        if (b) b.click(); else history.back();
      });
      await sleep(700);
    }
  };

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; });
  await clickText(/Begin Reading/);
  await clickText(/^Maybe later$/).catch(() => {});
  await loaded();
  out.clock = await page.evaluate(() => ({ now: new Date().toString(), shifted: Date.__clockShift !== undefined }));
  const seed = () => page.evaluate(() => {
    window.HistoryStore.clear();
    const now = new Date(), y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
    const at = (back, h) => new Date(y, m, d - back, h, 0, 0).getTime();
    const V = [   // oldest first: add() puts each on top
      [{ type: 'chapter', bookId: 'psalms', bookTitle: 'Psalms', chapterNum: 90 }, at(400, 10)],
      [{ type: 'chapter', bookId: 'ruth', bookTitle: 'Ruth', chapterNum: 1 }, at(35, 10)],
      [{ type: 'chapter', bookId: 'jonah', bookTitle: 'Jonah', chapterNum: 2 }, at(6, 10)],
      [{ type: 'chapter', bookId: 'esther', bookTitle: 'Esther', chapterNum: 4 }, at(2, 9)],
      [{ type: 'chapter', bookId: 'romans', bookTitle: 'Romans', chapterNum: 8 }, at(1, 21)],
      [{ type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: 3 }, Math.max(Date.now() - 60000, at(0, 0))],   // a minute ago, never before today's midnight
    ];
    V.forEach(([e, t]) => window.HistoryStore.add(e, t));
    [2, 1].forEach((b) => window.ReadingStreakStore.recordReadingDay(at(b, 12)));
    return { n: V.length, oldYear: new Date(V[0][1]).getFullYear(), yest: new Date(V[4][1]).toDateString(), day: now.toDateString() };
  });
  /* lw-engine-17b (review 12-03): the clock ticks from 23:59:30, so midnight can pass between the seeding and the
     reading (a slow runner: John 3 then sits under Yesterday and K1 fails a blocking step). The page's day is taken at
     both; when it moved, the walk seeds again on the new day (the next midnight is a day away) and reads once more. */
  let seeded = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    seeded = await seed();
    await sleep(1500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await loaded();
    await sleep(1200);
    await home();
    await sleep(800);
    out.home = await page.evaluate(() => (document.querySelector('.home-root') || document.body).innerText.replace(/\n+/g, ' | ').slice(0, 900));
    await shot('home');

    await clickText(/^Library$/, '.tabbar-tab, button');
    await page.waitForSelector('.library-root');
    await clickText(/^See all$/);
    await page.waitForSelector('button[aria-label$=" from history"]');
    await sleep(600);
    out.history = await page.evaluate(() => {
      const root = document.querySelector('.history-root') || document.querySelector('main') || document.body;
      const rows = [...document.querySelectorAll('button[aria-label$=" from history"]')].map((b) => b.getAttribute('aria-label'));
      return { text: root.innerText.replace(/\n+/g, ' | ').slice(0, 1500), rows };
    });
    await shot('history');
    const readDay = await page.evaluate(() => new Date().toDateString());
    if (readDay === seeded.day) break;
    console.log(`midnight passed between seeding (${seeded.day}) and reading (${readDay}): seeding again`);
    if (attempt === 2) fails.push(`K1 the day moved twice in one walk (${seeded.day} -> ${readDay})`);
    await home();
  }
  out.seeded = seeded;

  const t = out.history.text;
  need(out.clock.shifted || CLOCK.offset === 0, `K0 the page clock did not move: ${out.clock.now}`);
  // Group headers are upper-cased by CSS (innerText carries it); a row reads 'Chapter N | Book'.
  const at = (re) => { const m = re.exec(t); return m ? m.index : -1; };
  const today = at(/(^|\| )today \|/i), yest = at(/\| yesterday \|/i), john = t.indexOf('Chapter 3 | John'), romans = t.indexOf('Chapter 8 | Romans');
  need(today >= 0 && john > today && (yest < 0 || john < yest), `K1 John 3 (a minute ago) is not under Today: ${t.slice(0, 300)}`);
  need(yest >= 0 && romans > yest, `K1 last evening's Romans 8 (${seeded.yest}) is not open under Yesterday: ${t.slice(0, 400)}`);
  need(t.includes(`| ${seeded.oldYear} |`), `K1 no ${seeded.oldYear} group for the 400-day-old visit: ${t.slice(0, 600)}`);
  need(out.errors.length === 0, `K2 page errors: ${JSON.stringify(out.errors)}`);
} catch (e) {
  fails.push(`walk: ${e && e.message}`);
} finally {
  await browser.close();
  server.close();
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ ...out, fails }, null, 1));
console.log(JSON.stringify(out));
if (fails.length) { console.log(`${fails.length} finding(s):\n  ` + fails.join('\n  ')); console.log('FAIL'); process.exit(1); }
console.log('PASS');
