/* e2e-plans-lib: a reader with a plan, on a phone, over many days. The walk (tools/e2e-plans.mjs) says what is done; this
   file is the hands and the eyes: real touches through Chrome's own input path, the phone's Back, the app closed and
   opened again on another day (a new page on the same profile with the clock moved, tools/clock-shift.js), and what is
   on the glass, in the store and in the reader's own reading afterwards.

   Also good by hand:  const d = await openReader({ at: '2026-12-22T09:30', theme: 'light', runs: [...] });
                       await d.plan(); await d.tap('Read'); await d.shot('x'); await d.close(); */
import puppeteer from 'puppeteer';
import { mkdirSync, rmSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { serveOwnTree } from './e2e-read-serve.mjs';
import { parseInstant, shiftPageClock } from './clock-shift.js';

export const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const TZ = 'America/Denver';
const FIXTURE = resolve(import.meta.dirname, '../app/src/main/assets/src/stores/plan-runs-31a76523e.fixture.json');

/** The plans of readers from before the overhaul, as that code stored them (stores/plan-runs-31a76523e.fixture.json). @param {string} id @param {any} [over] */
export function oldRun(id, over) {
  const run = JSON.parse(readFileSync(FIXTURE, 'utf8')).runs.find((/** @type {any} */ r) => r.id === 'st-' + id);
  if (!run) throw new Error('no stored plan ' + id);
  return { ...run, ...over };
}

/** A silent recording of `s` seconds (8-bit mono at 4 kHz). @param {number} s */
function silence(s) {
  const n = s * 4000, b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(4000, 24); b.writeUInt32LE(4000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36, 'ascii'); b.writeUInt32LE(n, 40);
  return b;
}

/** What the page says about itself. Runs in the page. */
function look() {
  const w = /** @type {any} */ (window), words = (/** @type {any} */ n) => (n ? (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim() : '');
  const frame = /** @type {any} */ (document.querySelector('.screen-layout')), page = document.querySelector('.pager-page.is-active') || frame;
  const col = page && page.querySelector('.screen-scroll'), nav = frame && frame.querySelector(':scope > .top-nav'), st = w.StateStore.get() || {}, tab = (st.tabs || [])[st.activeTabIdx || 0] || {};
  return {
    screen: tab.screen, tabs: (st.tabs || []).length, plan: !!frame && frame.dataset.list === 'plan', side: !!frame && !!frame.dataset.side, bar: words(nav), barH: nav ? Math.round(nav.getBoundingClientRect().height * 10) / 10 : 0,
    h1: words(page && page.querySelector('h1')), top: col ? Math.round(col.scrollTop) : 0, max: col ? col.scrollHeight - col.clientHeight : 0,
    cards: page ? [...page.querySelectorAll('.bottom-nav-card')].map(words) : [], parts: [...document.querySelectorAll('.pm-strip > button')].map((b) => /** @type {any} */ (b).dataset.state || (b.hasAttribute('aria-current') ? 'here' : '-')).join(' '),
    lit: words(document.querySelector('.pm-strip > [aria-current]')),
    listId: tab.listId || '', listAt: tab.listAt || '', open: [...document.querySelectorAll('[role="dialog"]')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).map((x) => x.id || x.className).join(' '),
  };
}

/** The reader's own reading: what a plan must never move. Runs in the page. */
function outside() {
  const w = /** @type {any} */ (window), st = w.StateStore.get() || {}, notPages = /^(plan:|home$|library$|listen$|settings|history|search|reading-plans|journal|bible-idx)/;
  const own = (/** @type {any} */ o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !notPages.test(k)).sort());
  return JSON.stringify({ history: w.HistoryStore.list().map((/** @type {any} */ e) => e.key), at: st.activeReadKey || null, chapters: st.lastReadChapters || null, letters: st.lastReadLetterMap || null,
    places: (st.tabs || []).map((/** @type {any} */ t) => Object.fromEntries(Object.entries(own(t.scrollPositions)).map(([k, v]) => [k, Math.round(/** @type {any} */ (v).y)]))) });
}

/**
 * @param {{ at?: string, w?: number, h?: number, dpr?: number, theme?: string, scale?: string, runs?: any[], nav?: any, settings?: any, places?: any, out?: string, sound?: number, desktop?: boolean, full?: boolean }} [o]
 *   sound: every recording is this many seconds of silence (0: none plays); full: the phone is nearly full, so the app's notice stands under the bar
 */
export async function openReader(o = {}) {
  const { w = 412, h = 915, dpr = 1, theme = 'dark', scale = '1', runs = [], nav = {}, settings = {}, places = {}, out = '', sound = 0, desktop = false, full = false } = o;
  if (out) mkdirSync(out, { recursive: true });
  const { server, url } = await serveOwnTree(), profile = join(tmpdir(), 'plan-walk-' + process.pid + '-' + Date.now());
  const browser = await puppeteer.launch({ headless: true, userDataDir: profile, protocolTimeout: 120000, args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--force-color-profile=srgb'] });
  /** @type {string[]} */ const errors = [];
  const wav = sound ? silence(sound) : null;
  const d = {
    page: /** @type {any} */ (null), browser, url, errors, sleep, now: o.at || '2026-12-22T09:30',
    /** The app opened (again) at this moment of the reader's clock: what was on screen before is gone, what was kept is there. @param {string} [at] */
    async open(at = d.now) {
      const old = d.page, page = await browser.newPage();
      d.page = page; d.now = at;
      if (old) await old.close();
      else for (const p of await browser.pages()) if (p !== page) await p.close();
      page.setDefaultTimeout(30000);
      page.on('pageerror', (/** @type {any} */ e) => errors.push('page error: ' + String(e && e.message || e).slice(0, 240)));
      page.on('console', (/** @type {any} */ m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push('console: ' + m.text().slice(0, 240)); });
      if (process.env.TZ !== TZ) process.env.TZ = TZ;
      await shiftPageClock(page, parseInstant(at) - Date.now(), TZ);
      await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr, isMobile: !desktop, hasTouch: true });
      if (full) await page.evaluateOnNewDocument(() => { navigator.storage.estimate = async () => ({ quota: 1e9, usage: 0.88e9 }); });
      if (wav) {
        await page.setRequestInterception(true);
        page.on('request', (/** @type {any} */ req) => {
          // Where the internet is shut out (a cloud machine) the app's look for it is answered too, or nothing plays "offline".
          if (!/\.mp3(\?|$)/.test(req.url())) { (req.url().startsWith('http') && !req.url().startsWith(url.replace(/([^/])\/[^/].*$/, '$1')) ? req.respond({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' }) : req.continue()).catch(() => {}); return; }
          const m = /bytes=(\d+)-(\d*)/.exec(req.headers().range || ''), a = m ? Number(m[1]) : 0, z = m && m[2] ? Number(m[2]) : wav.length - 1;
          req.respond({ status: m ? 206 : 200, headers: { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${a}-${z}/${wav.length}` } : {}) }, body: wav.subarray(a, z + 1) }).catch(() => {});
        });
      }
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await d.ready();
    },
    async ready() { await d.page.waitForFunction(() => { const x = /** @type {any} */ (window); return x.ReadingPlanStore && x.ReadingPlanStore.getState() === 'loaded' && x.StateStore && x.StateStore.get() && document.querySelector('.screen-layout, .welcome'); }); await sleep(500); },
    /** Put these plans, this page and these settings in the app, and open it on them. @param {{ runs?: any[], nav?: any, settings?: any, places?: any, theme?: string }} s */
    async seed(s) {
      await d.page.evaluate(seenEverything); await sleep(250);
      if (s.runs) await d.page.evaluate(async (/** @type {any} */ r) => { const st = /** @type {any} */ (window).ReadingPlanStore; st.replaceAll(r); await st.whenSaved(); }, s.runs);
      await d.page.evaluate(putReader, { nav: s.nav || {}, places: s.places || {}, theme: s.theme || theme, settings: { fontScale: scale, ...(s.settings || {}) } });
      await d.page.reload({ waitUntil: 'domcontentloaded' });
      await d.ready();
    },
    /** Where a control stands: the first whose name or words begin with t, brought on screen. @param {string} t @param {string} [sel] */
    find: (t, sel = 'button, a, [role="button"], [role="radio"]') => d.page.evaluate((/** @type {string} */ t2, /** @type {string} */ s) => {
      const words = (/** @type {any} */ x) => (x || '').replace(/\s+/g, ' ').trim();
      const all = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length && !x.closest('[inert]') && getComputedStyle(x).visibility !== 'hidden' && !(/** @type {any} */ (x).disabled)
        && (!t2 || words(x.getAttribute('aria-label')).startsWith(t2) || words(/** @type {any} */ (x).innerText).startsWith(t2)));
      // A sheet or a menu that is open lies over the rest: what it holds comes first.
      const el = all.find((x) => x.closest('[role="dialog"], [role="menu"]')) || all[0]; if (!el) return null;
      const hit = () => { const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, on = document.elementFromPoint(x, y); return { x, y, ok: !!on && (el.contains(on) || on.contains(el)), what: words(/** @type {any} */ (el).innerText || el.getAttribute('aria-label')).slice(0, 80), over: on ? on.className || on.tagName : 'nothing' }; };
      let p = hit(); if (!p.ok || p.y < 60 || p.y > innerHeight - 12) { el.scrollIntoView({ block: 'center', behavior: 'instant' }); p = hit(); } return p;
    }, t, sel),
    /** Press it with a finger. @param {string} t @param {string} [sel] @param {number} [wait] */
    async tap(t, sel, wait = 450) {
      /** @type {any} */ let p = null;
      for (let i = 0; i < 40; i++) { p = await d.find(t, sel); if (p && p.ok) break; await sleep(150); }
      if (!p || !p.ok) { await d.shot('FAIL'); throw new Error(p ? `"${t}" lies under ${p.over}` : `nothing to press says "${t}" ${sel || ''}`); }
      await sleep(40); await d.page.touchscreen.tap(p.x, p.y); await sleep(wait); return p.what;
    },
    /** A second tab beside this one, as left on this page, and the first one on screen. @param {any} nav */
    async secondTab(nav) {
      await d.page.evaluate(async (/** @type {any} */ n) => { const x = /** @type {any} */ (window), st = x.StateStore.get(), t = st.tabs[0]; x.__freezePersistState(true);
        x.StateStore.set({ ...st, tabs: [t, { ...t, id: 'walk-2', listId: null, listAt: null, fromLetterStack: [], navOrigin: null, scrollPositions: {}, bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, ...n }], activeTabIdx: 0 }); await x.StateStore.whenSaved(); }, nav);
      await d.page.reload({ waitUntil: 'domcontentloaded' }); await d.ready();
    },
    has: async (/** @type {string} */ t, /** @type {string} */ sel) => !!(await d.find(t, sel)),
    /** A finger drawn across the page. @param {'next' | 'prev'} way @param {{ ms?: number, y?: number, wait?: number }} [s] */
    async swipe(way, { ms = 130, y = 0.55, wait = 750 } = {}) {
      const a = way === 'next' ? w * 0.85 : w * 0.15, b = way === 'next' ? w * 0.15 : w * 0.85, c = await d.page.createCDPSession();
      // A row that scrolls sideways (the covers of a letter's songs) keeps the finger for itself: the page is turned beside it.
      const free = await d.page.evaluate((/** @type {number} */ x, /** @type {number} */ y0) => [y0, 0.3, 0.42, 0.68, 0.8].find((f) => {
        for (let e = document.elementFromPoint(x, innerHeight * f); e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1) return false;
        return true;
      }) || y0, a, y);
      const at = (/** @type {string} */ type, /** @type {number | null} */ x) => c.send('Input.dispatchTouchEvent', { type, touchPoints: x === null ? [] : [{ x, y: h * free }] });
      await at('touchStart', a); for (let i = 1; i <= 8; i++) { await at('touchMove', a + (b - a) * i / 8); await sleep(ms / 8); } await at('touchEnd', null);
      await c.detach(); await sleep(wait);
    },
    /** Read the page down to its end and stay there a moment; one that stands whole on the screen, as long as its words take
        (ui/pager/use-page-end.js leastLook). @param {number} [stay] */
    async read(stay = 1250) {
      const least = await d.page.evaluate(async () => {
        const col = () => /** @type {any} */ (document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'));
        for (let i = 0; i < 40 && !(col() && col().querySelector('.reading-end, .bottom-nav, .pm-title')); i++) await new Promise((r) => setTimeout(r, 100));
        for (let i = 0; i < 80 && col().scrollTop + col().clientHeight < col().scrollHeight - 2; i++) { col().scrollTop += col().clientHeight * 0.9; await new Promise((r) => setTimeout(r, 16)); }
        const words = [...col().querySelectorAll('[data-hl-key]')].reduce((n, el) => n + (el.textContent.match(/\S+/g) || []).length, 0);
        return col().scrollTop > 8 ? 0 : words * 100 + 250;
      });
      await sleep(Math.max(stay, least));
    },
    /** @param {number} y */
    scrollTo: async (y) => { await d.page.evaluate((/** @type {number} */ y2) => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); if (c) c.scrollTop = y2; }, y); await sleep(350); },
    /** The phone's Back. */
    async back() { await d.page.evaluate(() => history.back()); await sleep(700); },
    where: () => d.page.evaluate(look),
    outside: () => d.page.evaluate(outside),
    text: (/** @type {string} */ sel) => d.page.evaluate((/** @type {string} */ s) => { const e = /** @type {any} */ ([...document.querySelectorAll(s)].find((x) => x.getClientRects().length && !x.closest('[inert]'))); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, sel),
    runs: () => d.page.evaluate(() => /** @type {any} */ (window).ReadingPlanStore.all()),
    /** To a main tab, from wherever the app is. @param {'Read' | 'Listen' | 'Yours'} name */
    async root(name) {
      for (let i = 0; i < 8 && !(await d.has(name, '.tabbar-tab')); i++) await d.back();
      await d.tap(name, '.tabbar-tab');
    },
    /** Reading plans, by its door in the Yours tab. */
    async plans() { await d.root('Yours'); await d.tap('Reading plans'); await d.page.waitForSelector('.plans-screen'); await sleep(250); },
    /** A plan's own page, by its card in the list: the one whose name begins so, else the first. @param {string} [name] */
    async plan(name = '') { await d.plans(); await d.tap(name, '.pl-card-open'); await sleep(250); },
    /** @param {string} name */
    async shot(name) { if (!out) return ''; const f = join(out, name + '.png'); await d.page.screenshot({ path: f }); return f; },
    async close() { await browser.close().catch(() => {}); server.close(); try { rmSync(profile, { recursive: true, force: true }); } catch (_e) { /* Windows still holds a file */ } },
  };
  await d.open();
  await d.seed({ runs, nav, settings, places });
  return d;
}

/* ── seeds, through the app's own stores ── */
/** The first-run flags, so a fresh profile opens where it is told. */
function seenEverything() {
  const w = /** @type {any} */ (window);
  for (const n of ['AboutSeenFlagStore', 'WelcomedFlagStore', 'TourDoneFlagStore', 'AnnHintDismissedFlagStore', 'GardenWarningFlagStore']) { const s = w[n]; if (s && typeof s.set === 'function') s.set(true); else if (s && typeof s.mark === 'function') s.mark(); }
}

/**
 * Put the reader on a page, with these settings, the way an import does: hold the app's own writes, replace the saved
 * state through its store, reload. @param {{ nav: any, settings?: any, theme?: string, places?: any }} s  (runs in the page)
 */
async function putReader(s) {
  const w = /** @type {any} */ (window);
  const cur = w.StateStore.get() || {};
  const tab = { ...((cur.tabs && cur.tabs[0]) || {}), screen: 'home', bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, surpriseAnchor: null, fromLetterStack: [], navOrigin: null, fromSearch: false, fromSurprise: false, scrollPositions: s.places || {}, ...s.nav };
  w.__freezePersistState(true);
  w.StateStore.set({ ...cur, tabs: [tab], activeTabIdx: 0, theme: s.theme || 'dark', settings: { ...(cur.settings || {}), fontScale: '1', autoScroll: false, arrowLayout: 'off', ...(s.settings || {}) } });
  await w.StateStore.whenSaved();
  try { sessionStorage.clear(); } catch (_e) { /* nothing kept there */ }
}
