/* walk-kit: what the walks through the app share, so that each of them is only its story.

     const app = await openApp({ width: 360, scale: 1.8 });
     await app.go('volume-one');                     a page by its name (utils/page-names.js)
     await app.tap('.sty-row');                      a finger on it, once it stands still and nothing covers it
     await app.until(() => document.title.startsWith('A Word'), 'the letter is open');
     await app.look('a letter');                     what would look wrong to a reader (walk-look.js)
     end('every page opens');

   Nothing here waits for a length of time: a walk goes on when the thing it waits for is there, and the one long limit
   (PATIENCE) only says when it never came. So a busy PC makes a walk slower, not red. What the app itself reports (an error on
   the page or in the console, a file of its own that is not there) is a fault wherever it happens. */
import http from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { ASSETS } from './e2e-read-serve.mjs';
import { ANDROID_FONTS, serveAndroidFaces } from './e2e-faces.mjs';
import { applyFloorShim, NEWER_THAN_FLOOR } from './floor-shim.js';
import { installLook } from './walk-look.js';
import { leaveWalk } from './e2e-walk-lib.mjs';
import { answerOutside } from './walk-world.mjs';

export const PATIENCE = 45000;
const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'e2e-shots');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };

/** What only the deploy writes (utils/whats-new.js). */
const NEWS = JSON.stringify({ items: [{ t: 2, text: 'Search finds a verse by the words you remember.' }, { t: 1, text: 'The tab pictures show the page as you left it.' }] });
/** The letter the reader has marked (settleIn). */
export const MARKED = 'the-seventh-day';

/** The browsers' profiles, for as long as the walk runs. */
const FILES = mkdtempSync(join(tmpdir(), 'vot-walk-'));
/** @type {import('puppeteer').Browser[]} */ const browsers = [];

const leave = (/** @type {number} */ code) => leaveWalk(code, browsers, FILES);

/** This tree's app on a port of its own. `android` sets the phone's wide serif in place of this machine's, which finds the cuts
 *  this machine does not. @param {{ android?: boolean, missing?: (path: string) => void }} o */
async function serve({ android = false, missing = () => {} }) {
  const faces = android ? serveAndroidFaces(ANDROID_FONTS) : null;
  /** @type {Map<string, Buffer>} */ const kept = new Map();
  const server = http.createServer((req, res) => {
    let path = decodeURIComponent((req.url || '/').split('?')[0]);
    if (path.startsWith('/outside/')) { answerOutside(path.slice(9), req, res); return; }
    if (faces && faces.font(path, res)) return;
    if (path === '/whats-new.json') { res.writeHead(200, { 'Content-Type': MIME['.json'] }); res.end(NEWS); return; }
    if (path === '/' || (/^\/[\w-]+$/.test(path) && !existsSync(resolve(ASSETS, '.' + path)))) path = '/index.html';   // a page's own address
    const file = normalize(resolve(ASSETS, '.' + path));
    if (!file.startsWith(ASSETS) || !existsSync(file) || !statSync(file).isFile()) { missing(path); res.writeHead(404); res.end(); return; }
    let body = kept.get(file);
    if (!body) { body = readFileSync(file); if (faces) body = faces.body(body, extname(file)); kept.set(file, body); }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(null)));
  return { server, url: `http://127.0.0.1:${/** @type {any} */ (server.address()).port}` };
}

/** In the page: what it takes to know that it has come to rest. */
function installRest() {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
  const moving = () => document.getAnimations().some((a) => {
    if (a.playState !== 'running' || !a.effect) return false;
    const t = a.effect.getComputedTiming(), e = /** @type {any} */ (a.effect).target;
    return t.iterations !== Infinity && !!e && e.isConnected && e.checkVisibility();
  });
  const why = () => {
    if (document.fonts.status !== 'loaded') return 'its letters are not there yet';
    const r = document.getElementById('root');
    if (!r || !r.children.length) return 'nothing is drawn';
    if (/(^|\n)\s*Loading\b.{0,40}(…|\.\.\.)/.test(r.innerText)) return 'it says Loading…';
    return moving() ? 'something still moves' : '';
  };
  /** Waits until nothing has changed for two frames, nothing moves and nothing loads. Gives what was still going on at the limit. */
  const rest = async (/** @type {number} */ limit) => {
    const began = performance.now(); let last = 0, n = 0;
    const seen = new MutationObserver(() => { last = n; });
    seen.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      for (;;) {
        await frame(); n++;
        const w = n - last > 2 ? why() : 'the page keeps changing';
        if (!w) return '';
        if (performance.now() - began > limit) return w;
      }
    } finally { seen.disconnect(); }
  };
  /** @type {any} */ (window).__rest = { rest, frame, moving };
}

/**
 * @typedef {object} Opts
 * @property {number} [width] @property {number} [height] @property {number} [scale] the text size the reader chose
 * @property {'dark'|'light'} [theme]
 * @property {any} [state] more of what the app has saved about the reader (vot-state), or null for somebody new
 * @property {boolean} [android] the phone's own serif
 * @property {boolean} [floor] without what browsers newer than the oldest we serve have (Chrome 108)
 * @property {boolean} [drawn3d] with what the Scripture Web is drawn by; every other page is quicker without
 * @property {boolean} [still] the reader has asked for less motion (the default: pictures come to rest at once)
 * @property {string} [at] the address to open, "/" if none
 * @property {(url: string, req: any) => any} [net] the walk's own answer for an address outside (a puppeteer response, or the promise of one), or null for walk-world.mjs's
 * @property {any} [before] runs in the page before the app
 */

const NAME = (process.argv[1] || '').replace(/^.*[\\/]|\.\w+$/g, '');
/** What is wrong, of all the readers of this walk. @type {string[]} */
const faults = [];
/** @param {string} what @param {string} at */
export const wrong = (what, at) => { const s = `${at}: ${what}`; if (!faults.includes(s)) { faults.push(s); console.log('FAIL ' + s); } };

/** The app on its address and a browser for it: one of each for all the readers of a walk who want the same. @type {Map<string, Promise<any>>} */
const hosts = new Map();
/** @param {boolean} android @param {boolean} drawn3d */
function host(android, drawn3d) {
  const key = `${android} ${drawn3d}`;
  if (!hosts.has(key)) hosts.set(key, (async () => {
    const { url } = await serve({ android, missing: (p) => wrong(`the app asks for ${p}, which is not there`, 'the app') });
    const browser = await puppeteer.launch({ headless: true, userDataDir: mkdtempSync(join(FILES, 'profile-')), protocolTimeout: 4 * PATIENCE, args: ['--no-sandbox', '--mute-audio', '--autoplay-policy=no-user-gesture-required', ...(drawn3d ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-gpu'])] });
    browsers.push(browser);
    // Nothing is saved to this machine. It holds as long as the session that said so: this one is never let go.
    const all = await browser.target().createCDPSession(), deny = (/** @type {string | undefined} */ id) => all.send('Browser.setDownloadBehavior', { behavior: 'deny', browserContextId: id });
    await deny(undefined);
    return { url, browser, deny };
  })());
  return /** @type {Promise<{ url: string, browser: import('puppeteer').Browser, deny: (id?: string) => Promise<any> }>} */ (hosts.get(key));
}

/** Opens the app as a reader has it: each time a reader of his own, with nothing of another's. @param {Opts} [o] */
export async function openApp(o = {}) {
  const { width = 360, height = 800, scale = 1, theme = 'dark', android = false, floor = false, drawn3d = false, still = true, at = '/' } = o;
  let where = 'opening';
  /** @param {string} what @param {string} [at] */
  const fault = (what, at = where) => wrong(what, at);
  const { url, browser, deny } = await host(android, drawn3d), context = await browser.createBrowserContext();
  await deny(context.id);

  /** One more window of this reader's. @param {Opts} more */
  const open = async (more = {}) => {
    const q = { ...o, ...more }, page = await context.newPage();
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: still ? 'reduce' : 'no-preference' }]);
    await page.setViewport({ width: q.width || width, height: q.height || height, deviceScaleFactor: drawn3d ? 1 : 2, isMobile: true, hasTouch: true });
    page.on('pageerror', (e) => fault('an error on the page: ' + /** @type {any} */ (e).message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fault('the console says: ' + m.text().slice(0, 300)); });
    page.on('dialog', (d) => { fault(`the browser's own box asks: ${d.message().slice(0, 120)}`); d.dismiss().catch(() => {}); });
    await page.setRequestInterception(true);
    page.on('request', async (r) => {
      const u = r.url();
      if (u.startsWith(url) || /^(data|blob):/.test(u)) { r.continue(); return; }
      const said = q.net && await q.net(u, r);
      if (said) r.respond(said); else r.continue({ url: `${url}/outside/${u.replace(/^\w+:\/\//, '')}` });   // nothing of the real world: walk-world.mjs
    });
    if (floor) await page.evaluateOnNewDocument(applyFloorShim, NEWER_THAN_FLOOR.map(([p]) => p));
    await page.evaluateOnNewDocument(installLook);
    await page.evaluateOnNewDocument(installRest);
    await page.evaluateOnNewDocument((state) => {
      // No service worker of its own: the page under test is the one on the disk, not one kept from before. To the app it seems there,
      // for without one it writes no addresses (use-page-address.js). No way out of the app, and no box of the browser's over it.
      const never = () => new Promise(() => {}), worker = Object.assign(new EventTarget(), { state: 'activated', postMessage() {} });
      const workers = Object.assign(new EventTarget(), { controller: worker, ready: never(), register: never, getRegistration: async () => undefined, getRegistrations: async () => [], startMessages() {} });
      Object.defineProperty(Navigator.prototype, 'serviceWorker', { configurable: true, get: () => workers });
      addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); e.stopImmediatePropagation(); });
      window.open = () => null; window.print = () => {};
      addEventListener('click', (e) => { const a = /** @type {any} */ (e.target).closest && /** @type {any} */ (e.target).closest('a[href]'); if (a && (a.target === '_blank' || a.hasAttribute('download') || a.origin !== location.origin)) e.preventDefault(); }, true);
      if (state) try { if (!localStorage.getItem('vot-state')) localStorage.setItem('vot-state', JSON.stringify(state)); } catch (_e) { /* an empty page has no storage */ }
    }, q.state === null ? null : { theme: q.theme || theme, hasSeenWelcome: true, ...(q.state || {}), settings: { fontScale: String(q.scale || scale), ...((q.state || {}).settings || {}) } });
    if (q.before) await page.evaluateOnNewDocument(q.before);
    await page.goto(url + (q.at || at), { waitUntil: 'domcontentloaded', timeout: 2 * PATIENCE });
    return page;
  };
  let page = await open(), last = { x: 0, y: 0, t: 0 };

  const app = {
    page, url, fault, open,
    /** Names the place: what goes wrong from here on is said of it. @param {string} at */
    at(at) { where = at; },
    /** Waits until the page says yes. @param {any} fn @param {string} what @param {...any} args */
    async until(fn, what, ...args) {
      try { return await (await page.waitForFunction(fn, { timeout: PATIENCE, polling: 50 }, ...args)).jsonValue(); }
      catch (e) { if (!/imeout|Waiting failed/.test(String(e))) throw e; await app.picture(where); throw new Error(`${where}: waited ${PATIENCE / 1000} s for this, and it did not come: ${what}`); }
    },
    /** Waits until the page has come to rest. */
    async rest() {
      const why = await page.evaluate((ms) => /** @type {any} */ (window).__rest.rest(ms), PATIENCE);
      if (why) throw new Error(`${where}: not at rest after ${PATIENCE / 1000} s: ${why}`);
    },
    /** The app is up and can be told to open a page. */
    async up() { await app.until(() => typeof (/** @type {any} */ (window).__openPage) === 'function' && !!document.querySelector('#root > *'), 'the app is up'); },
    /** Opens a page by its name. @param {string} name */
    async go(name) {
      where = name;
      if (!(await page.evaluate((n) => /** @type {any} */ (window).__openPage(n), name))) fault('there is no such page');
      await app.rest();
    },
    /** Opens an address, as a link from outside does. @param {string} address */
    async visit(address) {
      where = address;
      await page.goto(url + address, { waitUntil: 'domcontentloaded', timeout: 2 * PATIENCE });
      await app.up(); await app.rest();
    },
    /** The reader has been here for a while. Opens the letter he marked and stays on it. */
    async settleIn() {
      await app.visit('/' + MARKED);
      await app.until(() => document.querySelectorAll('[data-hl-key]').length > 4, 'the letter is there');
      await page.evaluate(belongings);
      await app.rest();
    },
    /** The walk's own text size again, when a button has changed it: loads the page anew for it, and says so. */
    async keepSize() {
      if (await page.evaluate((s) => Math.abs(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--font-scale')) - s) < 0.01, scale)) return false;
      await page.evaluate((s) => {
        const w = /** @type {any} */ (window);
        w.__flushPersistState((/** @type {any} */ u) => ({ ...u, settings: { ...u.settings, fontScale: s } }));
        w.__freezePersistState(true);   // or the page, drawn once more before it goes, writes its own size over it
        return w.StateStore.whenSaved();
      }, String(scale));
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 2 * PATIENCE });
      await app.up(); await app.rest(); return true;
    },
    /** A finger on the first thing that answers to `what`: it has to be there, at rest, and under the finger.
     * @param {string | { role?: string, name: RegExp }} what @param {{ rest?: boolean }} [more] */
    async tap(what, { rest = true } = {}) {
      const said = typeof what === 'string' ? what : `${what.role || 'button'} ${what.name}`;
      const spot = await app.until(find, `“${said}” can be pressed`, typeof what === 'string' ? { css: what } : { role: what.role || 'button', name: what.name.source, flags: what.name.flags });
      await app.touch(spot.x, spot.y);
      if (rest) await app.rest();
      return spot.name;
    },
    /** A finger there and up again. Two in one place would be a double tap, which turns the whole screen on: the second one waits. @param {number} x @param {number} y */
    async touch(x, y) {
      if (Math.hypot(x - last.x, y - last.y) < 40) await new Promise((r) => setTimeout(r, Math.max(0, last.t + 450 - Date.now())));
      await page.touchscreen.tap(x, y); last = { x, y, t: Date.now() };
    },
    /** What would look wrong here. @param {string} [at] */
    async look(at = where) {
      const bad = await page.evaluate((s) => { const L = /** @type {any} */ (window).__look; return [...L.fit(), ...L.words(), ...L.colours(s)]; }, scale);
      for (const b of bad) fault(b, at);
      if (bad.length) await app.picture(at);
      return bad;
    },
    /** @param {string} at */
    async picture(at) {
      mkdirSync(SHOTS, { recursive: true });
      const file = resolve(SHOTS, `${NAME}-${at.replace(/[^\w-]+/g, '_').slice(0, 80)}.png`);
      try { writeFileSync(file, await page.screenshot()); } catch (_e) { /* the page is gone: there is nothing to show */ }
      return file;
    },
    /** From here on the walk is about another window. @param {any} p */
    turnTo(p) { page = app.page = p; },
  };
  return app;
}

/** Several readers side by side, each in a window of his own, share what there is to do. @template T @param {number} n how many
 *  @param {Opts} o @param {T[]} todo it may grow while they are at it @param {(app: Awaited<ReturnType<typeof openApp>>, item: T) => Promise<any>} work
 *  @param {(app: Awaited<ReturnType<typeof openApp>>) => Promise<any>} [ready] before a reader takes his first */
export async function share(n, o, todo, work, ready) {
  let busy = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    const app = await openApp(o);
    if (ready) await ready(app);
    while (todo.length || busy) {
      if (!todo.length) { await new Promise((r) => setTimeout(r, 20)); continue; }   // another may still find something to do
      const item = /** @type {T} */ (todo.shift());
      busy++; try { await work(app, item); } finally { busy--; }
    }
  }));
}

/** The walk is done: says how it went and ends the process. @param {string} said @returns {never} */
export function end(said) {
  if (faults.length) console.log(`\n${faults.length} thing${faults.length > 1 ? 's' : ''} wrong (pictures in e2e-shots/${NAME}-*.png)`); else console.log('ok: ' + said);
  return leave(faults.length ? 1 : 0);
}

/** In the page, on a letter: what a reader leaves behind him. Marks of every kind in all ten colours, two notes, a notebook, a link, a
 *  bookmark, a journal entry with a photo and a voice note, and the places he has been. */
async function belongings() {
  const w = /** @type {any} */ (window), now = Date.now(), DAY = 864e5;
  const at = [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-hl-key]'))].filter((e) => (e.textContent || '').trim().length > 60).slice(0, 4).map((e) => ({ key: e.dataset.hlKey, text: e.textContent || '' }));
  const title = (document.querySelector('h1') || { textContent: '' }).textContent, id = location.pathname.slice(1);
  /** @param {number} i @param {string} kind @param {string} color @param {number} a @param {number} b */
  const mark = (i, kind, color, a, b) => { const id = ['m', i, color, a].join('-'); w.AnnotationStore.add(at[i].key, { id, groupId: id, kind, color, start: a, end: b, text: at[i].text.slice(a, b) }); return id; };
  const words = [...at[0].text.matchAll(/\S+/g)], first = (/** @type {string} */ t) => t.slice(0, t.slice(0, 41).lastIndexOf(' '));   // whole words, as a finger chooses them
  ['yellow', 'green', 'pink', 'red', 'orange', 'blue', 'purple', 'teal', 'brown', 'gray'].forEach((c, k) => mark(0, ['highlight', 'underline', 'squiggle'][k % 3], c, words[k].index, words[k].index + words[k][0].length));
  const book = w.NotebookStore.add('Steadfast');
  for (const [i, body] of /** @type {[number, string][]} */ ([[1, 'Be steadfast. He strengthens the weak.'], [2, '']])) {
    await new Promise((r) => setTimeout(r, 10));   // one after the other: the lists are in the order of their times
    const t = first(at[i].text), g = mark(i, 'highlight', 'yellow', 0, t.length);
    w.NoteStore.set(g, { color: 'yellow', fullText: t, keys: [at[i].key], body, notebookIds: i === 1 && book ? [book.id || book] : [] });
  }
  w.persistLink({ type: 'letter', key: at[1].key, label: title, collection: 'Volume Two', letterId: id, text: first(at[1].text), preview: first(at[1].text), start: 0, end: first(at[1].text).length },
    { type: 'bible', key: 'bible:john:15:5', label: 'John 15:5', bookId: 'john', chapter: 15, verse: 5, verseEnd: 5, preview: 'I am the vine, you are the branches.' });
  w.BookmarkStore.add({ id: 'b1', hlKey: at[0].key, label: title, thought: '' });
  const cv = Object.assign(document.createElement('canvas'), { width: 320, height: 200 }), c = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d')), sky = c.createLinearGradient(0, 0, 0, 180);
  sky.addColorStop(0, '#35587a'); sky.addColorStop(1, '#f0b76a'); c.fillStyle = sky; c.fillRect(0, 0, 320, 200);   // a morning sky over a hill
  c.fillStyle = '#1d2b22'; c.beginPath(); c.ellipse(190, 250, 290, 100, 0, 0, 7); c.fill();
  const photo = await w.JournalMediaStore.put({ type: 'image', blob: await new Promise((r) => cv.toBlob(r, 'image/png')), mime: 'image/png', width: 320, height: 200 });
  const voice = await w.JournalMediaStore.put({ type: 'audio', blob: new Blob([new Uint8Array(2048)], { type: 'audio/webm' }), mime: 'audio/webm', duration: 12 });
  w.JournalStore.add({ title: 'Morning reading', blocks: [{ type: 'p', text: 'Grace and peace to you from the Lord.' }, { type: 'image', mediaId: photo }, { type: 'audio', mediaId: voice, duration: 12, samples: null }, { type: 'quote', text: 'Be steadfast.' }] });
  for (const [i, n] of [[1, 1], [2, 2], [3, 9]]) w.HistoryStore.add({ type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: n, chapter: n, bookLabel: 'John' }, now - i * DAY);
  await Promise.all([w.__loadBibleCorpus(), w.__loadVotCorpus(), w.__loadMatthewCorpus()].map((p) => Promise.resolve(p).catch(() => null)));   // the lists name their places from these
}

/** In the page: the first thing that answers to `o` and can be pressed, and where; false while there is none. @param {any} o */
function find(o) {
  const L = /** @type {any} */ (window).__look, root = L.root();
  const ROLE = /** @type {any} */ ({ button: 'button,[role=button]', link: 'a[href],[role=link]', tab: '[role=tab]', item: '[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox]', switch: '[role=switch]', field: 'input,textarea', any: 'button,a[href],[role=button],[role=link],[role=tab],[role=menuitem],[role=menuitemradio],[role=switch]' });
  const all = [...root.querySelectorAll(o.css || ROLE[o.role] || `[role=${o.role}]`)].filter((e) => L.drawn(e) && !e.disabled);
  const re = o.name && new RegExp(o.name, o.flags);
  const e = re ? all.find((x) => re.test((x.getAttribute('aria-label') || x.textContent || '').trim().replace(/\s+/g, ' '))) : all[0];
  if (!e) return false;
  const at = () => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); };
  let r = e.getBoundingClientRect();
  if (r.top < 60 || r.bottom > innerHeight - 90 || r.left < 0 || r.right > innerWidth) { e.scrollIntoView({ block: 'center', behavior: 'instant' }); r = e.getBoundingClientRect(); }
  const key = at(), w = /** @type {any} */ (window); const was = w.__tapAt; w.__tapAt = { e, key };
  if (!was || was.e !== e || was.key !== key) return false;   // still on its way
  const lines = e.getClientRects(), q = lines.length ? lines[0] : r, x = Math.max(1, Math.min(innerWidth - 2, q.left + q.width / 2)), y = q.top + q.height / 2;
  const hit = document.elementFromPoint(x, y);
  if (!hit || !(hit === e || e.contains(hit) || hit.contains(e))) return false;   // under something
  w.__tapAt = null;
  return { x, y, name: L.nameOf(e) };
}

/** A walk that breaks off says where, and fails. */
for (const how of ['uncaughtException', 'unhandledRejection']) process.on(how, (e) => { console.log('FAIL ' + ((e || {}).stack || e)); leave(1); });
