/* e2e-reading-chain: open Genesis 1, press Next to the very last page, then Previous all the way back (Corbin 2026-12-21:
   "someone could start at Genesis and then go all the way to the end").
   Every page is checked against the reading order (src/utils/reading-order.js): its heading, whose words are under it (the
   first block's data-hl-key names the chapter, letter or part), and what its Next and Previous say before they are pressed.
   Then the Garden: its door opens the pictures, Back returns to the door, and the last picture leads on to the page after it.
   Run (after npm run build):
     node tools/e2e-reading-chain.mjs                every page, both ways (2,147 pages, about 6 minutes)
     node tools/e2e-reading-chain.mjs --edges        only the pages on each side of every section's edge (about 20 s)
     --from KEY    start elsewhere ("volume-two:the-wide-path"); --json FILE keeps what was seen; --w N the width
   Exit 1 at the first page that is not the one the order names, saying which. */
import { createRequire } from 'node:module'; const puppeteer = createRequire('/home/user/app/package.json')('puppeteer');
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { serveOwnTree } from '/home/user/app/tools/e2e-read-serve.mjs';
import { installFailureReport, WalkFailure } from '/home/user/app/tools/e2e-walk-lib.mjs';
import * as O from '/home/user/app/app/src/main/assets/src/utils/reading-order.js';
import { pageEnds } from '/home/user/app/app/src/main/assets/src/ui/pager/page-ends.js';
import { GARDEN_TOTAL } from '/home/user/app/app/src/main/assets/src/utils/garden.js';

installFailureReport('reading-chain');
const argv = process.argv.slice(2);
const opt = (/** @type {string} */ k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const EDGES = argv.includes('--edges');
const order = O.readingOrder();
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** The start of the data-hl-key every block of this page carries, or null where the page has none. @param {any} p */
function keyOf(p) {
  if (p.kind === 'bible') return `bible:${p.bookId}:${p.chapter}:`;
  if (p.kind === 'study') return p.studyId === O.MATTHEW_STUDY ? `study:matthew-${p.chapterId}:` : `letter:${p.chapterId}:`;
  if (p.kind !== 'letter') return null;
  return `:${p.id}:`;   // letter:, wtlb:, blessed: or holy-days:, by collection and format
}
/** What a page must show. @param {any} p */
function wanted(p) {
  const ends = pageEnds({ place: p });
  const say = (/** @type {any} */ e) => (e ? { label: e.label, title: e.title } : null);
  return { key: O.placeKey(p), title: O.placeName(p).title, hl: keyOf(p), prev: say(ends.prev), next: say(ends.next) };
}
const want = order.map(wanted);

const { server, url } = await serveOwnTree();
const browser = await puppeteer.launch({ headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'vot-chain-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'] });
/** @type {any[]} */ const errors = [];
let page;

/** Open the app fresh on a page (a shared link's way in: it needs no tapping through the first run). @param {any} p */
async function openAt(p) {
  const k = p.kind === 'bible' ? `bible:${p.bookId}:${p.chapter}:1` : p.kind === 'study' ? (p.studyId === O.MATTHEW_STUDY ? `study:matthew-${p.chapterId}:1` : `letter:${p.chapterId}:0`) : p.kind === 'letter' ? (/^(wtlb|answers)/.test(p.col) ? 'wtlb' : p.col === 'blessed' ? 'blessed' : /^holy/.test(p.col) ? 'holy-days' : 'letter') + ':' + p.id + ':1' : null;
  if (!k) throw new WalkFailure(`cannot open ${O.placeKey(p)} by a link`, { fix: 'start the walk at a chapter of the Bible or of a study' });
  await page.goto(url + '?p=' + encodeURIComponent(k), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction((t) => window.__chain && window.__chain.see().title === t, { timeout: 60000 }, O.placeName(p).title);
}

/** Runs in the page: what the live page shows, and one press of its Next or Previous. */
function install() {
  const live = (/** @type {Element} */ e) => e.getClientRects().length > 0 && !e.closest('[inert]');
  const all = (/** @type {string} */ s) => [...document.querySelectorAll(s)].filter(live);
  const text = (/** @type {Element | null | undefined} */ e) => (e ? (e.textContent || '').replace(/\s+/g, ' ').trim() : '');
  const card = (/** @type {'prev' | 'next'} */ way) => all(way === 'next' ? '.bottom-nav-card.next' : '.bottom-nav-card:not(.next)')[0] || null;
  /** The control that turns the page: its end card; in Answers, whose topics end in rows of their own, that
      row (a button: the last page's "Proceed to" is a link out to another site). */
  const control = (/** @type {'prev' | 'next'} */ way) => card(way)
    || all('.ans-foot-nav button').find((b) => (way === 'next' ? /^(Next|Proceed to:)/ : /^Previous/).test(b.getAttribute('aria-label') || text(b))) || null;
  const see = () => {
    const say = (/** @type {'prev' | 'next'} */ way) => { const c = card(way); return c ? { label: text(c.querySelector('.bottom-nav-label')), title: text(c.querySelector('.bottom-nav-title')) } : null; };
    const b = all('[data-hl-key]').find((e) => /^(bible|study|letter|wtlb|blessed|holy-days):/.test(e.getAttribute('data-hl-key') || ''));
    return { title: text(all('h1')[0]), hl: b ? b.getAttribute('data-hl-key') : null, prev: say('prev'), next: say('next'), ways: { prev: !!control('prev'), next: !!control('next') } };
  };
  const same = (/** @type {string} */ a, /** @type {string} */ b) => String(a || '').replace(/\s+/g, ' ').trim().toLowerCase() === String(b || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const cardOk = (/** @type {any} */ got, /** @type {any} */ w) => !got || (!!w && same(got.label, w.label) && same(got.title, w.title));
  /** What is wrong with the page on screen, or null. */
  const wrong = (/** @type {any} */ w, waited = 0) => {
    const s = see();
    if (!same(s.title, w.title)) { const bare = (x) => String(x || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase(); if (bare(s.title) !== bare(w.title)) return { what: 'heading', got: s.title, want: w.title }; (window.__odd = window.__odd || {})[w.key] = [s.title, w.title]; }
    if (w.hl && s.hl && !(w.hl[0] === ':' ? s.hl.includes(w.hl.slice(1)) : s.hl.startsWith(w.hl))) return { what: 'words', got: s.hl, want: w.hl };
    // Its words may still be loading. A part that is only an opening (More Than a Man, Section Twelve) has no keyed block at all.
    if (w.hl && !s.hl && waited < 1200) return { what: 'words', got: 'none yet', want: w.hl };
    for (const way of /** @type {const} */ (['prev', 'next'])) {
      if (!cardOk(s[way], w[way])) return { what: way + ' card', got: JSON.stringify(s[way]), want: JSON.stringify(w[way]) };
      if (s.ways[way] !== !!w[way]) return { what: way, got: s.ways[way] ? 'a way on' : 'no way on', want: w[way] ? w[way].title : 'no way on' };
    }
    return null;
  };
  const settle = async (/** @type {any} */ w, ms = 15000) => {
    const t0 = performance.now();
    for (;;) {
      const bad = wrong(w, performance.now() - t0);
      if (!bad) return { ms: Math.round(performance.now() - t0) };
      if (performance.now() - t0 > ms) return { bad, key: w.key };
      await new Promise((r) => setTimeout(r, 12));
    }
  };
  /** Press through `list` (what each page after the press must show). */
  const walk = async (/** @type {any[]} */ list, /** @type {'prev' | 'next'} */ way) => {
    const ms = [];
    for (const w of list) {
      const c = control(way);
      if (!c) return { ms, bad: { what: way, got: 'no way on', want: w.title }, key: w.key };
      /** @type {HTMLElement} */ (c).click();
      const r = await settle(w);
      if (r.bad) return { ms, ...r };
      ms.push(r.ms);
    }
    return { ms };
  };
  /** @type {any} */ (window).__chain = { see, settle, walk, control };
}

/** Walk from the page at `i` to the one at `to`, checking each; throws at the first wrong one. @param {number} i @param {number} to */
async function run(i, to) {
  const way = to > i ? 'next' : 'prev', by = to > i ? 1 : -1;
  const list = [];
  for (let k = i + by; k !== to + by; k += by) list.push(want[k]);
  /** @type {number[]} */ const ms = [];
  for (let at = 0; at < list.length; at += 60) {
    const r = await page.evaluate((l, w) => /** @type {any} */ (window).__chain.walk(l, w), list.slice(at, at + 60), way);
    ms.push(...r.ms);
    if (r.bad) {
      const done = ms.length ? list[ms.length - 1].key : want[i].key;
      throw new WalkFailure(`${way === 'next' ? 'Next' : 'Previous'} after ${done}: page ${r.key} has the wrong ${r.bad.what}: "${r.bad.got}", the order says "${r.bad.want}"`,
        { fix: 'the page and src/utils/reading-order.js disagree: if the order is right, fix the view that drew the page; if the page is right, fix the data or the order' });
    }
    if (list.length > 200 && at % 480 === 0) console.log(`  ${way} ${ms.length} / ${list.length}  ${list[Math.min(at + 59, list.length - 1)].key}`);
  }
  return ms;
}

const line = (/** @type {number[]} */ ms) => { const s = [...ms].sort((a, b) => a - b); return `${ms.length} pages, half within ${s[s.length >> 1]} ms, the slowest ${s[s.length - 1]} ms`; };
/** @type {any} */ const report = {};
try {
  page = (await browser.pages())[0];
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.setViewport({ width: Number(opt('--w')) || 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(install);
  if (EDGES) {
    // From Genesis 50 to the first page of Exodus and back, and so on, then every later edge in one walk each way.
    const sections = O.readingSections();
    /** @type {number[]} */ const ms = [];
    for (const s of sections.slice(1).filter((x) => x.part !== 'bible' || x.id === 'exodus' || x.id === 'matthew-plain' || x.id === 'revelation')) {
      const from = order[s.at - 1].kind === 'bible' || order[s.at - 1].kind === 'study' ? s.at - 1 : null;
      if (from === null) continue;   // reached below, in the walk from the last study or chapter before it
      await openAt(order[from]);
      ms.push(...await run(from, from + 1), ...await run(from + 1, from));
    }
    console.log('[reading-chain] edges from a chapter or a study, both ways: ' + line(ms));
  }
  const LO = Number(opt('--lo') || 0), HI = Math.min(Number(opt('--hi') || order.length - 1), order.length - 1); const start = LO;
  if (!EDGES) {
    await openAt(order[start]);
    const first = await page.evaluate((w) => /** @type {any} */ (window).__chain.settle(w), want[start]);
    if (first.bad) throw new WalkFailure(`the first page ${first.key} has the wrong ${first.bad.what}: "${first.bad.got}", the order says "${first.bad.want}"`, { fix: 'open that page by hand: the walk starts on it' });
    report.next = await run(start, HI);
    console.log('[reading-chain] Next, ' + want[start].key + ' to ' + want[HI].key + ': ' + line(report.next));
    report.prev = await run(HI, start); console.log('odd headings', JSON.stringify(await page.evaluate(() => window.__odd || {}))); if (opt('--garden') === null) { await browser.close(); server.close(); process.exit(0); }
    console.log('[reading-chain] Previous, all the way back: ' + line(report.prev));
  }

  // The Garden, from its door (reached by Previous from the first study).
  const door = O.indexOfPlace(O.GARDEN_DOOR);
  await openAt(order[door + 1]);
  await run(door + 1, door);
  const press = (/** @type {string} */ re) => page.evaluate((src) => { const b = [...document.querySelectorAll('button')].find((x) => x.getClientRects().length && new RegExp(src).test((x.getAttribute('aria-label') || x.textContent || '').trim())); if (b) b.click(); return !!b; }, re);
  const until = async (/** @type {string} */ what, /** @type {() => Promise<boolean>} */ f) => { for (let i = 0; i < 80; i++) { if (await f()) return; await sleep(100); } throw new WalkFailure('the Garden: ' + what + ' did not happen', { fix: 'open the Garden from its page after the Holy Days by hand and see where it stops (ui/screens/GardenDoor.jsx, GardenView.jsx)' }); };
  const on = (/** @type {string} */ sel) => page.evaluate((s) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length > 0), sel);
  await press('^Open the Garden$');
  await until('the pictures', () => on('.garden-fullscreen'));
  const counter = () => page.evaluate(() => (document.querySelector('.garden-page-counter') || { textContent: '' }).textContent.trim());
  // The page is told two frames into its slide (ui/pager/page-engine.js), so each picture is waited for.
  for (let n = 1; n < GARDEN_TOTAL; n++) { await until(`picture ${n}`, async () => (await counter()).startsWith(`Page ${n} of`)); await press('^Next page$'); }
  await until('the last picture', async () => (await counter()).startsWith(`Page ${GARDEN_TOTAL} of`));
  await press('^Next page$');
  await until('the page after the last picture', async () => !(await page.evaluate((w) => /** @type {any} */ (window).__chain.settle(w, 100), want[door + 1])).bad);
  await run(door + 1, door);
  await press('^Open the Garden$');
  await until('the pictures again', () => on('.garden-fullscreen'));
  await press('^Back$');
  await until('its Back returns to the door', async () => !(await page.evaluate((w) => /** @type {any} */ (window).__chain.settle(w, 100), want[door])).bad);
  console.log(`[reading-chain] the Garden: all ${GARDEN_TOTAL} pictures from its door, on to ${want[door + 1].key}, and Back to the door`);
  if (errors.length) throw new WalkFailure(`${errors.length} errors in the console, the first: ${errors[0]}`, { fix: 'run the walk with --from near the page named above and read the console' });
  if (opt('--json')) writeFileSync(/** @type {string} */ (opt('--json')), JSON.stringify(report));
  console.log('[reading-chain] OK');
} catch (e) {
  if (page) await page.screenshot({ path: join(tmpdir(), 'reading-chain-failed.png') }).then(() => console.log('  picture: ' + join(tmpdir(), 'reading-chain-failed.png')), () => {});
  throw e;
} finally { await browser.close().catch(() => {}); server.close(); }
process.exit(0);
