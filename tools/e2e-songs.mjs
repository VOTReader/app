/* e2e-songs: a letter several people sing, walked as a reader goes among its versions (songs pass, 2026-12-27).
   "I next-songed into more versions, but those versions weren't actually selectable on the letter itself but the app
   clearly knew about [them] cuz when I clicked the next song button they came up" (Corbin). So, over a small catalog of
   its own (the letter's real lines, silent sound, nothing fetched):

     1. the letter's card counts everyone who sings it, the whole letter first; other people's own words are not among them
     2. Hear it sung opens the whole letter, and its page counts the same
     3. Next: the page says what it will bring, that is what comes, and what comes can be chosen on the page; at the end
        nothing is said and Next is off. Previous goes back the same way
     4. every version in the sheet can be chosen, and each goes on at the line that was being sung: the first line lit
     5. a tap on a line it sings goes there; on one it leaves out it stays and says so; a song whose words have no times
        says that
     6. on its side the page has room for all it says of the version, the count with it
     7. The Lord's Word only: the letter's songs in that order, a part says so

   Exit 0 = every assertion held; 1 = a FAIL line says which; 2 = the walk could not be driven. --shots <dir> keeps
   pictures. SONGS_WEBKIT=1 walks in Safari's own engine, where playwright is installed. */

import http from 'node:http';
import { resolve, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { exitAfterThrow } from './e2e-exit.mjs';
import { throughFirstRun } from './first-run.mjs';
import { failureReport, installFailureReport, noControl, waitTimedOut } from './e2e-walk-lib.mjs';
import { appWords } from './song-sort/times.mjs';

installFailureReport('e2e-songs');
const argv = process.argv.slice(2), shotsDir = argv.includes('--shots') ? argv[argv.indexOf('--shots') + 1] : null;
const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets');
const HOST = 'https://votreader.github.io', LETTER = 'and-he-shall-be-called-i-am', KEY = 'one:' + LETTER, TITLE = 'And He Shall Be Called I AM';
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/* ── the catalog, its words and its sound ───────────────────────────────── */

const lines = (await appWords()).linesOf(KEY).clauses, src = { k: 'letter', id: KEY, c: 'h' };
const song = (/** @type {any} */ o) => ({ v: 'Folk', dl: 'sung', lang: 'en', src, d: 400, b: 1e6, sh: 1, lyr: 2, rd: null, fs: '2026-06-01', hid: false, dup: null, vb: 1, vs: true, bs: 'letter-words', dv: 'sung', w: 'only', k: 'letter', ...o });
/** The four who sing the letter's words, in the order the app is to have them. */
const FOUR = [
  song({ id: 'dddd00000001', t: TITLE, f: 'and-he-shall-be-called-i-am', cr: 'Ann', g: 'folk', st: ['folk'], pt: 0 }),
  song({ id: 'cccc00000001', t: 'I Am The Amen', f: 'i-am-the-amen', cr: 'Ben', g: 'pop', st: ['pop'], pt: [50, 0] }),
  song({ id: 'aaaa00000001', t: 'I AM', f: 'i-am', cr: 'Cid', g: 'rock', st: ['rock'], pt: [25, 0] }),
  song({ id: 'aaaa00000002', t: 'I AM', f: 'i-am', cr: 'Cid', g: 'metal', st: ['metal'], pt: [25, 0], lyr: 1 }),
];
const OTHERS = [
  song({ id: 'eeee00000001', t: 'You Are', f: 'you-are', cr: 'Dan', g: 'pop', st: ['pop'], w: 'own', bs: 'letter-inspired', vs: false }),
  song({ id: 'ffff00000001', t: 'YO SOY', f: 'yo-soy', cr: 'Eva', g: 'pop', st: ['pop'], lang: 'es', vs: false }),
];
const songs = [...OTHERS, FOUR[2], FOUR[3], FOUR[1], FOUR[0]];   // not in the order wanted
const families = [...new Map(songs.map((s) => [s.f, { id: s.f, t: s.t, feat: s.id, n: 1, col: 'one', src, lb: 'letter words', vs: s.vs, vfeat: s.vs ? s.id : null, nvs: 1 }])).values()];
const CATALOG = JSON.stringify({ schema: 1, version: 'walk.1', generated: '2026-12-27T00:00:00Z', songs, families, readings: [], styles: { folk: 'Folk', pop: 'Pop', rock: 'Rock', metal: 'Metal' } });
/** How much of the letter each sings, and how many seconds a line takes it. @type {Record<string, [number, number]>} */
const SINGS = { dddd00000001: [1, 3], cccc00000001: [0.5, 4], aaaa00000001: [0.25, 5], aaaa00000002: [0.25, 6] };
/** @param {string} id */
function words(id) {
  const [share, pace] = SINGS[id] || [0, 0], sung = share ? lines.slice(0, Math.round(lines.length * share)) : ['My own words about it'];
  return JSON.stringify({ v: 1, id, synced: id !== 'aaaa00000002', offset: 0, source: 'suno', lines: sung.map((/** @type {string} */ t, /** @type {number} */ i) => ({ t, s: 2 + i * (pace || 4), e: 2 + (i + 1) * (pace || 4) })) });
}
/** Silence, 8 kHz, 8-bit, one channel. @param {number} seconds */
function wav(seconds) {
  const n = 8000 * seconds, b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
}
const SOUND = wav(400);
/** What the songs' host answers. @param {string} url @param {string} range @returns {{ status: number, headers: Record<string, string>, body: any } | null} */
function answer(url, range) {
  if (!url.startsWith(HOST + '/songs')) return null;
  const path = new URL(url).pathname, open = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  const said = /^\/songs\/lyrics\/(\w+)\.json$/.exec(path);
  if (path === '/songs/catalog.json' || said) return { status: 200, headers: { ...open, 'Content-Type': 'application/json' }, body: said ? words(said[1]) : CATALOG };
  if (!/\.mp3$/.test(path)) return { status: 404, headers: open, body: '' };
  const m = /bytes=(\d+)-(\d*)/.exec(range), head = { ...open, 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes' };
  if (!m) return { status: 200, headers: head, body: SOUND };
  const a = Number(m[1]), z = m[2] ? Math.min(Number(m[2]), SOUND.length - 1) : SOUND.length - 1;
  return { status: 206, headers: { ...head, 'Content-Range': `bytes ${a}-${z}/${SOUND.length}` }, body: SOUND.subarray(a, z + 1) };
}

/* ── the app, served as it is built, and a browser ──────────────────────── */

const MIME = /** @type {Record<string, string>} */ ({ '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' });
const server = http.createServer((req, res) => {
  const path = decodeURIComponent((req.url || '/').split('?')[0]), file = normalize(resolve(ASSETS, '.' + (path === '/' ? '/index.html' : path)));
  if (!file.startsWith(ASSETS) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(readFileSync(file));
});
await new Promise((r) => { server.listen(0, '127.0.0.1', () => r(null)); });
const BASE = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}/index.html`;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

/** One page in either engine: what the walk needs of puppeteer's and playwright's is the same but for how it answers. */
async function open() {
  if (process.env.SONGS_WEBKIT) {
    const { webkit } = createRequire(import.meta.url)('playwright'), browser = await webkit.launch();
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' })).newPage();
    await page.route('**/*', (/** @type {any} */ r) => { const a = answer(r.request().url(), r.request().headers().range || ''); return a ? r.fulfill(a) : r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort(); });
    return { browser, page, tap: (/** @type {number} */ x, /** @type {number} */ y) => page.touchscreen.tap(x, y), resize: (/** @type {number} */ width, /** @type {number} */ height) => page.setViewportSize({ width, height }) };
  }
  const { default: puppeteer } = await import('puppeteer');
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const page = await (await browser.createBrowserContext()).newPage();
  const resize = (/** @type {number} */ width, /** @type {number} */ height) => page.setViewport({ width, height, isMobile: true, hasTouch: true });
  await resize(390, 844);
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', (r) => { const a = answer(r.url(), r.headers().range || ''); if (a) r.respond(a); else if (r.url().startsWith('http://127.0.0.1') || r.url().startsWith('data:') || r.url().startsWith('blob:')) r.continue(); else r.abort(); });
  return { browser, page, resize, tap: (/** @type {number} */ x, /** @type {number} */ y) => page.touchscreen.tap(x, y) };
}

/** @type {string[]} */
const failures = [];
const same = (/** @type {string} */ what, /** @type {any} */ is, /** @type {any} */ want) => {
  const ok = JSON.stringify(is) === JSON.stringify(want);
  console.log((ok ? '  ok ' : 'FAIL ') + what + (ok ? '' : `: ${JSON.stringify(is)}, wanted ${JSON.stringify(want)}`));
  if (!ok) failures.push(what);
};
let exitCode = 0;
const { browser, page, tap, resize } = await open();
/** @type {string[]} */
const errors = [];
page.on('pageerror', (/** @type {any} */ e) => {
  const said = String((e && e.message) || e);
  // What Safari's engine says of a file of ours still loading when the walk leaves the page.
  if (!/^\/127\.0\.0\.1:\S+ due to access control checks/.test(said)) errors.push(said);
});
try {
  const shot = async (/** @type {string} */ name) => { if (shotsDir) await page.screenshot({ path: resolve(shotsDir, name + '.png') }); };
  const until = async (/** @type {string} */ what, /** @type {(arg?: any) => any} */ test, /** @type {any} */ arg = null, ms = 15000) => {
    for (const end = Date.now() + ms; ;) { const v = await page.evaluate(test, arg); if (v) return v; if (Date.now() > end) throw waitTimedOut({ what, ms }); await sleep(60); }
  };
  /** Press the button in `at` whose name is or begins with `label`. @param {string} label @param {string} [at] */
  const press = async (label, at = 'body') => {
    const seen = await page.evaluate(([l, a]) => {
      const all = [...document.querySelectorAll(a + ' button, ' + a + ' [role=radio]')].filter((b) => b.getBoundingClientRect().width > 0), name = (/** @type {Element} */ b) => (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim();
      const b = all.find((x) => name(x) === l) || all.find((x) => name(x).startsWith(l));
      if (b) /** @type {HTMLElement} */ (b).click();
      return b ? null : all.map(name);
    }, [label, at]);
    if (seen) throw noControl({ wording: JSON.stringify(label), seen });
  };
  /** What the song's page says now. */
  const now = () => page.evaluate(() => {
    const st = /** @type {any} */ (globalThis).AudioPlayer.getState(), one = (/** @type {string} */ q) => { const n = document.querySelector(q); return n ? (n.textContent || '').replace(/\u00a0/g, ' ') : null; };
    const next = /** @type {any} */ ([...document.querySelectorAll('.audio-manager-sheet button')].find((b) => b.getAttribute('aria-label') === 'Next song'));
    return { id: st.queue[st.qi].key.slice(5), queue: st.queue.map((/** @type {any} */ t) => t.key.slice(5)), next: one('.sp-next'), off: !next || next.disabled, count: one('.sp-count'), line: one('.sp-text .is-now'),
      title: one('.sp-title .sp-steady > :not([aria-hidden])') || one('.sp-title'), people: [...document.querySelectorAll('.sp-tile, .sp-chip')].map((x) => (x.getAttribute('aria-label') || '').replace(/\u00a0/g, ' ')) };
  });
  const playing = (/** @type {string} */ id) => until(id + ' playing with its words', (want) => { const st = /** @type {any} */ (globalThis).AudioPlayer.getState(), t = st.queue[st.qi]; return !!t && t.key === 'song:' + want && !!document.querySelector('.sp-text .is-sung, .sp-text [data-c]'); }, id);
  const seek = (/** @type {number} */ s) => page.evaluate((t) => { /** @type {any} */ (globalThis).AudioPlayer.seek(t); }, s);
  /** The page writes down every line it lights and whose, so that none is missed on a busy machine. */
  const listen = () => page.evaluate(() => {
    const w = /** @type {any} */ (globalThis); w.lit = [];
    let last = '';
    new MutationObserver(() => {
      const n = document.querySelector('.sp-text .is-now'), st = w.AudioPlayer.getState(), t = st.queue[st.qi], here = n && t ? t.key + n.textContent : last;
      if (here !== last) w.lit.push([t.key, /** @type {any} */ (n).textContent]);
      last = here;
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
  /** The first line lit in this song after `act`. @param {string} id @param {() => Promise<any>} act */
  const firstLit = async (id, act) => {
    await page.evaluate(() => { /** @type {any} */ (globalThis).lit.length = 0; });
    await act();
    return until('a line of ' + id + ' lit', (key) => (/** @type {any} */ (globalThis).lit.find((/** @type {string[]} */ x) => x[0] === key) || [])[1], 'song:' + id);
  };

  await page.goto(BASE, { waitUntil: 'load' });
  await until('the app', () => { const r = document.querySelector('#root'); return !!r && r.children.length > 0; });
  await throughFirstRun(page);
  await page.goto(BASE + '?p=letter:' + LETTER + ':1', { waitUntil: 'load' });

  console.log('1. the letter');
  await until('Hear it sung', () => !!document.querySelector('.letter-sung-pill') && !!document.querySelector('.letter-songs-card .sg-face'));
  same('the card counts everyone who sings it', await page.evaluate(() => (/** @type {any} */ (document.querySelector('.letter-songs-card .sg-card-n')).textContent || '').split(' · ')[0].replace(/\u00a0/g, ' ')), '4 versions');
  same('the whole letter first, then the larger part', await page.evaluate(() => [...document.querySelectorAll('.letter-songs-card .sg-face-name')].map((n) => n.textContent)), ['Ann', 'Ben', 'Cid']);
  await page.evaluate(() => { /** @type {any} */ (document.querySelector('.letter-songs-card')).scrollIntoView({ block: 'center' }); }); await shot('1-card');

  console.log('2. Hear it sung');
  await page.evaluate(() => { /** @type {any} */ (document.querySelector('.letter-sung-pill')).click(); });
  await until('the song’s page', () => !!document.querySelector('.audio-manager-sheet .sp-count'));
  await playing(FOUR[0].id); await listen();
  const first = await now();
  same('it opens the one that sings all of it', [first.id, first.title, first.count], [FOUR[0].id, TITLE, '4 versions']);
  same('they are lined up as the card has them', first.queue, FOUR.map((s) => s.id));
  await shot('2-page');

  console.log('3. Next, and back');
  const SAYS = ['Next: I Am The Amen', 'Next: I AM', 'Next: Metal · 6:40'];
  for (let i = 0; i < 3; i++) {
    same('it says ' + SAYS[i], (await now()).next, SAYS[i]);
    await press('Next song', '.audio-manager-sheet'); await playing(FOUR[i + 1].id);
    const here = await now();
    same('that is what comes, and it stands among the versions on the page', [here.id, here.people.some((/** @type {string} */ p) => p.startsWith(FOUR[i + 1].cr)), here.count], [FOUR[i + 1].id, true, '4 versions']);
  }
  const last = await now();
  same('after the last nothing is said, and Next is off', [last.next, last.off], [null, true]);
  await seek(0); await press('Previous song', '.audio-manager-sheet'); await playing(FOUR[2].id);
  await press('Next: ', '.audio-manager-sheet'); await until('Up next', () => !!document.querySelector('.np-upnext-list')); await shot('3-up-next');
  await page.keyboard.press('Escape'); await until('Up next closed', () => !document.querySelector('.np-upnext-list'));

  console.log('4. each can be chosen, and goes on at the line');
  await press('4 versions', '.audio-manager-sheet').catch(() => press('4\u00a0versions', '.audio-manager-sheet'));
  await until('the versions', () => document.querySelectorAll('.sp-versions [role=radio]').length === 4); await shot('4-versions');
  const LINE = 6;
  await firstLit(FOUR[2].id, () => seek(2 + LINE * SINGS[FOUR[2].id][1] + 1));
  for (const i of [0, 1, 2]) {
    let was = '';   // the line lit as it is chosen: a busy machine may have reached the next one
    const line = await firstLit(FOUR[i].id, async () => {
      was = await page.evaluate((k) => { const n = document.querySelector('.sp-text .is-now'); /** @type {any} */ (document.querySelectorAll('.sp-versions [role=radio]')[k]).click(); return n ? n.textContent || '' : ''; }, i);
      await playing(FOUR[i].id);
    });
    same(FOUR[i].t + ' goes on at the same line', [line, lines.indexOf(line) >= LINE], [was, true]);
  }
  await page.keyboard.press('Escape'); await until('the versions closed', () => !document.querySelector('.sp-versions'));

  console.log('5. a tap on a line');
  /** @param {string} text */
  const tapLine = async (text) => {
    const at = await page.evaluate((t) => { const n = [...document.querySelectorAll('.sp-text [data-c]')].find((x) => x.textContent === t); if (!n) return null; n.scrollIntoView({ block: 'center' }); const r = n.getClientRects()[0]; return [r.left + r.width / 2, r.top + r.height / 2]; }, text);
    if (!at) throw noControl({ wording: JSON.stringify(text) });
    await sleep(350);
    const spot = await page.evaluate((t) => { const n = /** @type {Element} */ ([...document.querySelectorAll('.sp-text [data-c]')].find((x) => x.textContent === t)), r = n.getClientRects()[0]; return [r.left + r.width / 2, r.top + r.height / 2]; }, text);
    await tap(spot[0], spot[1]);
  };
  const toast = () => page.evaluate(() => (document.getElementById('vot-toast-audio') || { textContent: '' }).textContent);
  same('a line it sings: it goes there', await firstLit(FOUR[2].id, () => tapLine(lines[9])), lines[9]);
  const out = lines[Math.round(lines.length * 0.25) + 2];
  await tapLine(out); await until('a word about it', () => !!(document.getElementById('vot-toast-audio') || { textContent: '' }).textContent);
  same('a line it leaves out: it stays, and says so', [await toast(), (await now()).id], ['Not sung in this version', FOUR[2].id]);
  await shot('5-not-sung');
  await press('Next song', '.audio-manager-sheet'); await playing(FOUR[3].id);
  await tapLine(lines[4]); await until('a word about its times', () => /yet$/.test((document.getElementById('vot-toast-audio') || { textContent: '' }).textContent || ''));
  same('words without times say that', await toast(), 'This song can’t jump to a line yet');

  console.log('6. on its side');
  for (const [w, h] of [[844, 390], [667, 375], [740, 360]]) {
    await resize(w, h);
    const whole = await until('the count whole', (/** @type {number} */ wide) => {
      const n = document.querySelector('.sp.is-side .sp-count'), box = document.querySelector('.sp-hero');
      if (!n || !box || innerWidth !== wide) return false;
      const words = document.createRange(); words.selectNodeContents(n);
      return box.getBoundingClientRect().bottom >= words.getBoundingClientRect().bottom - 1;
    }, w, 4000).catch(() => false);
    await shot('6-side-' + w);
    same('the count stands whole at ' + w + ' x ' + h, whole, true);
  }

  await resize(390, 844);

  console.log('7. The Lord’s Word only');
  await page.goto(BASE + '?songs=only', { waitUntil: 'load' });
  await until('the list, its letters named', () => document.querySelectorAll('.sg-row').length > 2 && /Volume One/.test((/** @type {any} */ (document.querySelector('.sg-row'))).textContent));
  const rows = await page.evaluate(() => [...document.querySelectorAll('.sg-row')].map((r) => [/** @type {any} */ (r.querySelector('.sg-row-title')).textContent, ([...r.querySelectorAll('.sg-row-line')].pop() || { textContent: '' }).textContent.replace(/\u00a0/g, ' ')]));
  same('the letter’s songs in the same order, a part says so', rows.slice(0, 3), [[TITLE, 'Volume One · 10'], ['I Am The Amen', 'Volume One · 10, in part'], ['I AM', 'Volume One · 10, in part']]);
  await shot('7-list');
  same('no page error', errors, []);
} catch (e) {
  exitCode = exitAfterThrow(exitCode, failures.length);
  if (shotsDir) await page.screenshot({ path: resolve(shotsDir, 'stopped.png') }).catch(() => {});
  console.log(failureReport(/** @type {any} */ (e), 'e2e-songs'));
} finally {
  await browser.close().catch(() => {});
  server.close();
}
if (failures.length || exitCode) { console.log(`\n${failures.length} FAIL`); process.exit(exitCode || 1); }
console.log('\nPASS e2e-songs');
process.exit(0);
