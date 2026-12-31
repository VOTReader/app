/**
 * e2e-tour — "Show me around", and every task of "What you can do", walked by a clumsy hand, in a real browser, with real taps.
 *
 *   npm run build && node tools/e2e-tour.mjs            # serves its own tree on an ephemeral port
 *   node tools/e2e-tour.mjs --shots DIR [--only 360]    # a picture per stop; only the frames whose name holds 360
 *
 * The reader stands in the middle of a letter, opens Settings and taps Show me around. In every frame (small phone,
 * phone, on its side, text at 180 %, computer), at every stop:
 *   - the rings are around what the stop names, on the screen; the card covers none of them, stands whole on the
 *     screen, cuts no word and never scrolls;
 *   - a tap beside the ring, a long press, a drag and a swipe do nothing, to the tour or to the page behind;
 *   - turning the phone and turning it back leaves card and ring in place;
 *   - a double tap in the ring is one Next.
 * And however the tour is left (Done, Skip, Back, Escape, a reload; each at any stop), it is as if it had not been:
 * no shade, ring, card or mark, his page, his place in the letter, his tabs, History, what is read, what is saved.
 * The same for a task's one card, whose ring is open: there a finger on the thing does it, and the page is then his.
 * `--part tour|tasks` walks one half. The walk mostly waits, so four readers walk at a time, each in a window of its own.
 */
import http from 'node:http';
import { resolve, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import puppeteer from 'puppeteer';
import { TOUR_STEPS, TOUR_TASKS } from '../app/src/main/assets/src/utils/tour-steps.js';
import { installFailureReport } from './e2e-walk-lib.mjs';
import { holdWord } from './select-driver.mjs';

installFailureReport('e2e-tour');

const argv = process.argv.slice(2);
const arg = (/** @type {string} */ name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const shots = arg('--shots'), only = arg('--only'), part = arg('--part');
if (shots) mkdirSync(shots, { recursive: true });

const FRAMES = [
  { name: '360x640', w: 360, h: 640 },
  { name: '412x860', w: 412, h: 860, exits: true },
  { name: '412x860-parchment', w: 412, h: 860, theme: 'light' },
  { name: '360x640-text180', w: 360, h: 640, scale: 1.8 },
  { name: '412x860-text180', w: 412, h: 860, scale: 1.8 },
  { name: '800x360-side', w: 800, h: 360 },
  { name: '800x360-side-text180', w: 800, h: 360, scale: 1.8 },
  { name: '1280x800-computer', w: 1280, h: 800, mouse: true },
];

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const path = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = normalize(resolve(ASSETS, '.' + (path === '/' ? '/index.html' : path)));
  if (!file.startsWith(ASSETS) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)));
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}/index.html`;

let failures = 0, checks = 0;
const check = (/** @type {boolean} */ good, /** @type {string} */ what) => { checks++; if (!good) { failures++; console.log('FAIL ' + what); } };
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--mute-audio'] });

/** What there is to walk, each with a reader of its own. @type {Array<() => Promise<void>>} */
const todo = [];

/** A reader in the middle of a letter, with Settings open. */
async function reader(f) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.on('pageerror', (e) => check(false, `${f.name}: the page threw ${e.message}`));
  await page.setViewport({ width: f.w, height: f.h, deviceScaleFactor: 1, isMobile: !f.mouse, hasTouch: !f.mouse });
  await page.evaluateOnNewDocument((theme, fontScale) => { try {
    if (sessionStorage.getItem('walk')) return;   // a reload finds what the app kept, not this again
    sessionStorage.setItem('walk', '1');
    localStorage.setItem('vot-about-seen', '1'); localStorage.setItem('vot-tour-done', '1');   // he took the tour of an earlier version
    localStorage.setItem('vot-state', JSON.stringify({ theme, settings: { fontStyle: 'source-serif-4', fontScale } }));
  } catch (_e) { /* */ } }, f.theme || 'dark', String(f.scale || 1));
  await page.goto(BASE + '?p=letter:the-wide-path:1', { waitUntil: 'load' });
  await page.waitForSelector('.letter-para', { timeout: 30000 });
  const hand = {
    page, f,
    tap: async (x, y, times = 1) => { for (let i = 0; i < times; i++) { if (f.mouse) await page.mouse.click(x, y); else await page.touchscreen.tap(x, y); if (i + 1 < times) await sleep(90); } },
    hold: async (x, y) => { if (f.mouse) { await page.mouse.move(x, y); await page.mouse.down(); await sleep(700); await page.mouse.up(); } else { const t = await page.touchscreen.touchStart(x, y); await sleep(700); await t.end(); } },
    drag: async (x, y, dx, dy) => { if (f.mouse) { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 6 }); await page.mouse.up(); } else { const t = await page.touchscreen.touchStart(x, y); for (let i = 1; i <= 6; i++) { await t.move(x + dx * i / 6, y + dy * i / 6); await sleep(16); } await t.end(); } },
    press: async (/** @type {string} */ re, times = 1, inside = '') => {
      const at = await page.evaluate((r, s) => {
        const b = [...document.querySelectorAll(s + ' button')].filter((x) => x.getClientRects().length).find((x) => new RegExp(r).test((x.getAttribute('aria-label') || '') + '|' + (x.textContent || '').trim()));
        if (!b) return null;
        if (!s && (b.getBoundingClientRect().top < 0 || b.getBoundingClientRect().bottom > innerHeight - 90)) b.scrollIntoView({ block: 'center' });
        const q = b.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2];
      }, re, inside);
      if (!at) throw new Error(`${f.name}: no button ${re}`);
      await hand.tap(at[0], at[1], times);
    },
    close: () => context.close(),
  };
  await page.evaluate(() => { const s = document.querySelector('.screen-scroll'); if (s) s.scrollTop = 600; });
  await sleep(700);
  hand.place = await page.evaluate(() => document.querySelector('.screen-scroll').scrollTop);
  await hand.press('^(More|More options)');
  await sleep(500);
  await hand.press('\\|Settings');
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /Show me around/.test(b.textContent || '')), { timeout: 15000 });
  await sleep(500);
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Show me around/.test(b.textContent)).scrollIntoView({ block: 'center' }));
  await sleep(900);
  return hand;
}

/** What must be the same afterwards: the page, its place and everything kept. */
const kept = (page) => page.evaluate(() => {
  window.__flushPersistState?.((u) => u);   // the place on screen is written down a moment after the scroll: now, for both readings
  const s = document.querySelector('.screen-scroll');
  const st = /** @type {any} */ (StateStore.get());
  const place = ([page, at]) => [page, Math.round(at.y), at.anchorKey, Math.round(at.anchorOff)];   // where; not when it was noted
  const ls = {};   // a place at the top of a page is no place, and when it was noted does not matter
  for (const k of Object.keys(localStorage).sort()) if (!/tour-done|about-seen|resume|last-active|stats|build|diag|orphans|sung/i.test(k)) ls[k] = (localStorage.getItem(k) || '').length < 4000 ? localStorage.getItem(k) : String((localStorage.getItem(k) || '').length);
  return {
    heading: [...document.querySelectorAll('h1,h2')].filter((h) => h.getClientRects().length).map((h) => h.textContent).slice(0, 3).join('|'),
    scroll: s ? Math.round(s.scrollTop) : 0,
    body: [...document.body.classList].filter((c) => !/scroll-restoring|keyboard-nav/.test(c)).sort().join(' '),
    tabs: JSON.stringify(st.tabs, (k, v) => (k === 'scrollPositions' ? Object.entries(v).filter(([, at]) => at.y).map(place) : k === 'leftAt' && v ? place(v) : v)), tab: st.activeTabIdx, key: JSON.stringify(st.activeReadKey), letters: JSON.stringify(st.lastReadLetterMap),
    chapters: JSON.stringify(st.lastReadChapters), read: JSON.stringify(st.readItems), history: JSON.stringify(HistoryStore.getAll ? HistoryStore.getAll() : HistoryStore._cache),
    progress: JSON.stringify((typeof ReadingStatsStore !== 'undefined' && ReadingStatsStore._cache || {}).progress || {}),
    marks: JSON.stringify(typeof AnnotationStore !== 'undefined' && AnnotationStore._cache || null),
    playing: AudioPlayer.getState().status, ls: JSON.stringify(ls),
  };
});
const leftOver = (page) => page.evaluate(() => [...document.querySelectorAll('.tour-shade, .tour-ring, .tour-card, .tour-mark, [style*="scroll-margin"]')].map((e) => e.className.baseVal || e.className));

/** The tour as it is drawn now. */
const look = (page) => page.evaluate(() => {
  const c = document.querySelector('.tour-card');
  if (!c) return null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const words = [...c.querySelectorAll('.tour-count, .tour-title, .tour-text, button')];
  return {
    title: c.querySelector('.tour-title').textContent, count: c.querySelector('.tour-count')?.textContent || '', card: box(c), rings: [...document.querySelectorAll('.tour-ring')].map(box),
    vw: innerWidth, vh: innerHeight, words: words.map(box),
    cut: [c, ...words].filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.className),
    focus: c.contains(document.activeElement),
  };
});
/** Is each ring around one of the things the stop names, or around all of them, and is that what the page shows there? */
const ringed = (page, parts) => page.evaluate((ps) => {
  const things = ps.flatMap(([sel, text]) => [...document.querySelectorAll(sel)].filter((e) => {
    if (text && !e.textContent.includes(text)) return false;
    const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    return b.width > 0 && document.elementsFromPoint(x, y).some((q) => e.contains(q) || q.contains(e) && q !== document.documentElement && q !== document.body);
  })).map((e) => e.getBoundingClientRect());
  const all = { left: Math.min(...things.map((b) => b.left)), right: Math.max(...things.map((b) => b.right)), top: Math.min(...things.map((b) => b.top)), bottom: Math.max(...things.map((b) => b.bottom)) };
  return [...document.querySelectorAll('.tour-ring')].every((ring) => {
    const r = ring.getBoundingClientRect();
    return [...things, all].some((b) => Math.abs(r.left + r.right - b.left - b.right) < 16 && Math.abs(r.top + r.bottom - b.top - b.bottom) < 16
      && r.right - r.left >= Math.min(b.right - b.left, innerWidth - 8) - 1 && r.bottom - r.top >= Math.min(b.bottom - b.top, innerHeight - 8) - 1);
  });
}, parts);

const over = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
/** @param {any} hand @param {number | (typeof TOUR_TASKS)[number]} at the stop's number, or a task */
async function drawn(hand, at) {
  const step = typeof at === 'number' ? TOUR_STEPS[at] : at, count = typeof at === 'number' ? `${at + 1} of ${TOUR_STEPS.length}` : '';
  const { page, f } = hand, v = await look(page), where = `${f.name}, ${count || 'task'} (${step.title})`;
  check(!!v, `${where}: there is no card`);
  if (!v) return null;
  check(v.count === count && v.title === step.title, `${where}: the card says ${v.count}, ${v.title}`);
  check(v.rings.length >= 1, `${where}: nothing is ringed`);
  check(await ringed(page, step.parts.map((p) => [p.selector, p.text || ''])), `${where}: a ring is not around what the stop names`);
  check(v.rings.every((r) => r.l >= 0 && r.t >= 0 && r.r <= v.vw && r.b <= v.vh), `${where}: a ring leaves the screen ${JSON.stringify(v.rings)}`);
  check(!v.rings.some((r) => over(r, v.card)), `${where}: the card covers what it speaks of`);
  check(v.card.l >= 0 && v.card.t >= 0 && v.card.r <= v.vw && v.card.b <= v.vh, `${where}: the card leaves the screen ${JSON.stringify(v.card)} of ${v.vw}x${v.vh}`);
  check(!v.cut.length && v.words.every((b) => b.l >= v.card.l && b.r <= v.card.r && b.t >= v.card.t && b.b <= v.card.b), `${where}: words are cut (${v.cut})`);
  check(v.focus, `${where}: the keyboard is not in the card`);
  return v;
}
const same = (a, b, where) => { for (const k of Object.keys(a)) { const x = String(a[k]), y = String(b[k]); let i = 0; while (i < x.length && x[i] === y[i]) i++; check(x === y, `${where}: ${k} changed\n     was ${x.slice(Math.max(0, i - 80), i + 160)}\n     is  ${y.slice(Math.max(0, i - 80), i + 160)}`); }; };
async function gone(hand, before, where) {
  await sleep(900);
  const left = await leftOver(hand.page);
  check(!left.length, `${where}: left behind: ${left}`);
  same(before, await kept(hand.page), where);
}
async function backToLetter(hand, where) {
  await hand.page.goBack({ waitUntil: 'domcontentloaded', timeout: 3000 }).catch(() => null);
  await sleep(1200);
  const at = await hand.page.evaluate(() => ({ y: document.querySelector('.screen-scroll')?.scrollTop, text: !!document.querySelector('.letter-para') }));
  check(at.text && Math.abs(at.y - hand.place) < 4, `${where}: Back does not return to his place in the letter (${JSON.stringify(at)}, was ${hand.place})`);
}
const middle = (b) => [(b.l + b.r) / 2, (b.t + b.b) / 2];
/** Points on the shade that are neither ring nor card. */
const beside = (v) => [[8, v.vh / 2], [v.vw / 2, 8], [v.vw / 2, v.vh - 90], [v.vw - 8, v.vh - 8], [v.vw * 0.3, v.vh * 0.45], [v.vw * 0.7, v.vh * 0.8], [40, 30]]
  .filter(([x, y]) => ![v.card, ...v.rings].some((b) => x >= b.l - 1 && x <= b.r + 1 && y >= b.t - 1 && y <= b.b + 1));

for (const f of FRAMES.filter((x) => part !== 'tasks' && (!only || x.name.includes(only)))) todo.push(async () => {
  console.log('== ' + f.name);
  const hand = await reader(f), { page } = hand;
  const before = await kept(page);
  await hand.press('Show me around', 2);                       // twice: it still begins at the first stop
  for (let i = 0; i < TOUR_STEPS.length; i++) {
    await sleep(900);
    const v = await drawn(hand, i);
    if (!v) break;
    if (shots) await page.screenshot({ path: resolve(shots, `${f.name}-${i + 1}.png`) });
    const under = () => page.evaluate(() => [document.querySelector('.screen-scroll')?.scrollTop, document.querySelectorAll('[aria-modal="true"]').length, [...document.querySelectorAll('h1')].map((h) => h.textContent).join()].join());
    const was = await under(), free = beside(v);
    for (const [x, y] of free) await hand.tap(x, y);
    const [x, y] = free[free.length - 1];
    await hand.tap(x, y, 2);
    await hand.hold(x, y);
    await hand.drag(v.vw * 0.8, y, -v.vw * 0.6, 0);
    await hand.drag(x, y, 0, y > v.vh / 2 ? -200 : 200);
    await sleep(300);
    check(await under() === was, `${f.name}, stop ${i + 1}: a tap beside the ring reached the page behind (${was} -> ${await under()})`);
    await page.setViewport({ width: f.h, height: f.w, deviceScaleFactor: 1, isMobile: !f.mouse, hasTouch: !f.mouse });
    await sleep(700);
    if (!f.mouse) await drawn({ page, f: { name: f.name + ' turned' } }, i);
    await page.setViewport({ width: f.w, height: f.h, deviceScaleFactor: 1, isMobile: !f.mouse, hasTouch: !f.mouse });
    await sleep(700);
    const again = await drawn(hand, i);
    if (again && again.rings[0]) await hand.tap(...middle(again.rings[again.rings.length - 1]), 2);
  }
  await gone(hand, before, `${f.name}, after Done`);
  await backToLetter(hand, f.name);
  await hand.close();
}, ...(f.exits ? ['Skip', 'Back', 'Escape', 'reload'] : []).map((way) => async () => {
  const h = await reader(f), b = await kept(h.page);
  for (let at = 0; at < TOUR_STEPS.length; at++) {
    const where = `${f.name}, ${way} at stop ${at + 1}`;
    await h.press('Show me around');
    await sleep(700);
    for (let k = 0; k < at; k++) { await h.press('Next', 1, '.tour-card'); await sleep(600); }
    if (at) { await h.press('\\|Back$', 1, '.tour-card'); await sleep(500); await drawn(h, at - 1); await h.press('Next', 1, '.tour-card'); await sleep(500); }
    await drawn(h, at);
    if (way === 'Skip') await h.press('Skip', 2, '.tour-card');
    else if (way === 'Back') await h.page.goBack({ timeout: 2000 }).catch(() => null);
    else if (way === 'Escape') await h.page.keyboard.press('Escape');
    else { await h.page.reload({ waitUntil: 'load' }); await h.page.waitForSelector('.screen-scroll', { timeout: 30000 }); await sleep(1500); }
    await gone(h, b, where);
  }
  await backToLetter(h, `${f.name}, after ${way}`);
  await h.close();
}));

/* What you can do: each task's card, and the three ways back to the list. */
const list = async (hand) => { await hand.press('What you can do'); await hand.page.waitForFunction(() => /What you can do/.test(document.querySelector('h1')?.textContent || ''), { timeout: 5000 }); await sleep(600); };
const row = (/** @type {any} */ t) => '^\\|' + t.title;
const SHOWN = ['360x640', '412x860-parchment', '360x640-text180', '1280x800-computer'];   // each phone is turned too, so its side is seen
for (const f of FRAMES.filter((x) => part !== 'tour' && SHOWN.includes(x.name) && (!only || x.name.includes(only)))) todo.push(async () => {
  console.log('== ' + f.name + ', what you can do');
  const hand = await reader(f), { page } = hand;
  await list(hand);
  for (const [i, t] of TOUR_TASKS.entries()) {
    const where = `${f.name}, ${t.title}`;
    await page.evaluate((title) => [...document.querySelectorAll('button')].find((b) => (b.textContent || '').startsWith(title))?.scrollIntoView({ block: 'center' }), t.title);
    await page.evaluate(() => { const s = document.querySelector('.screen-scroll'); if (s && s.scrollTop < 60) s.scrollTop = 0; });   // a page a hair down is given back at its top, by the app's own rule
    await sleep(500);
    const before = await kept(page);
    await hand.press(row(t), 2);
    await page.waitForSelector('.tour-ring', { timeout: 5000 }).catch(() => null);
    await sleep(700);
    const v = await drawn(hand, t);
    if (!v) break;
    if (shots) await page.screenshot({ path: resolve(shots, `${f.name}-task-${t.id}.png`) });
    for (const [x, y] of beside(v)) await hand.tap(x, y);
    await hand.hold(...beside(v)[0]);
    if (!f.mouse) {
      await page.setViewport({ width: f.h, height: f.w, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      await sleep(700);
      await drawn({ page, f: { name: f.name + ' turned' } }, t);
      await page.setViewport({ width: f.w, height: f.h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      await sleep(700);
    }
    await drawn(hand, t);
    if (i % 3 === 0) await page.goBack({ timeout: 2000 }).catch(() => null);
    else if (i % 3 === 1) await page.keyboard.press('Escape');
    else await hand.press('Done', 2, '.tour-card');
    await gone(hand, before, `${where}, after ${['Back', 'Escape', 'Done'][i % 3]}`);
  }
  await hand.close();
});

/* A finger on the thing itself does it, and from then on the page is his: it is written down, and nothing of the card is left. */
const DOES = {
  larger: () => /Text size/.test(document.body.innerText) && /A\+/.test(document.body.innerText),
  continue: () => /The Wide Path/.test(document.querySelector('h1')?.textContent || '') && !!document.querySelector('.letter-para'),
  find: () => !!document.querySelector('input[type="search"], .search-input'),
  translation: () => /Bible translation/.test(document.querySelector('[role="dialog"]')?.textContent || ''),
  bookmark: () => !!document.querySelector('.nav-bookmark-btn-active'),
  plan: () => !!document.querySelector('.plans-screen'),
  hear: () => AudioPlayer.getState().status !== 'idle',
  voice: () => AudioPlayer.getState().status !== 'idle',
  offline: () => /Downloads/.test(document.querySelector('h1')?.textContent || ''),
  songs: () => /Songs/.test(document.querySelector('h1')?.textContent || ''),
  highlight: () => !!document.querySelector('.sel-toolbar'),
  journal: () => !!document.querySelector('[contenteditable="true"], textarea'),
  backup: () => true,   // with nothing written there is nothing to save
};
if (part !== 'tour' && (!only || '412x860'.includes(only))) {
  const f = FRAMES[1];
  for (const t of TOUR_TASKS) todo.push(async () => {
    const hand = await reader(f), { page } = hand;
    await list(hand);
    await hand.press(row(t));
    await page.waitForSelector('.tour-shade.is-live .tour-ring', { timeout: 6000 });
    await sleep(500);
    const v = await look(page), at = middle(v.rings[0]);
    if (t.mark) await page.evaluate(holdWord, { x: at[0], y: at[1] });   // a Chrome without a phone chooses no word at a hold
    else await hand.tap(...at);
    await sleep(1500);
    if (shots) await page.screenshot({ path: resolve(shots, `did-${t.id}.png`) });
    const left = await leftOver(page);
    check(!left.length, `${t.title}: left behind after a tap on it: ${left}`);
    check(await page.evaluate(`(${DOES[t.id]})()`), `${t.title}: a tap on it did not do it`);
    const saved = await page.evaluate(() => { window.__flushPersistState?.((u) => u); const s = StateStore.get(); return s.tabs[s.activeTabIdx].screen; });
    check(t.id === 'backup' ? saved === 'settings' : !/about|settings/.test(saved), `${t.title}: the page he is on is not written down (${saved})`);
    await hand.close();
  });
}

/* From the welcome page: the tour leads into the app, and its end leaves the reader on Home. */
if (part !== 'tasks') todo.push(async () => {
  const f = { name: 'welcome', w: 360, h: 640 };
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width: f.w, height: f.h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /Show me around/.test(b.textContent)), { timeout: 30000 });
  await sleep(500);
  check(!(await look(page)), 'welcome: the tour opened by itself');
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Show me around/.test(b.textContent)).click());
  for (let i = 0; i < TOUR_STEPS.length; i++) {
    await sleep(900);
    await drawn({ page, f }, i);
    await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('.tour-card .primary')).click());
  }
  await sleep(900);
  check(!(await leftOver(page)).length && await page.evaluate(() => !!document.querySelector('.home-tile') && !HistoryStore._cache?.length), 'welcome: Done does not leave the reader on a clean Home');
});

await Promise.all(Array.from({ length: 4 }, async () => { for (let walk = todo.shift(); walk; walk = todo.shift()) await walk(); }));

await browser.close();
server.close();
console.log(failures ? `\ne2e-tour: ${failures} of ${checks} checks FAILED` : `\ne2e-tour PASS (${checks} checks)`);
process.exit(failures ? 1 : 0);
