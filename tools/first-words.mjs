#!/usr/bin/env node
// @ts-check
/**
 * tools/first-words.mjs — the page a shared link names, written out beside the app, one small file a page.
 *
 *   node tools/first-words.mjs --site _site            (the deploy, after staging)
 *   node tools/first-words.mjs --site app/src/main/assets --out <a folder of your own> --only letter:the-wide-path,bible:john:3
 *
 * Why (newcomer, 12-22): somebody taps a link to one letter. Until he can read it his phone has 1.7 MB of app and
 * corpus to fetch: 14 s on a slow line, and he gives it ten. The letter itself is 4 KB. So index.html asks for
 * first/<kind>/<id>.json before anything else and shows it in the opening page (utils/opening.js) with the app's own
 * stylesheet; the app takes over under his eyes when it is ready.
 *
 * What is in a file: the very markup the app drew for that page (this tool drives the built app in headless Chrome
 * and copies it), up to the end of the reading: nothing written here, nothing cut out of the words. Controls that need
 * the app keep their room and are not shown. Hidden Manna is left out: it is in no list of ours.
 * A page this tool could not write is simply not there: the link then opens as it did, under the splash.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { entryHlBase } from '../app/src/main/assets/src/utils/hl-keys.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(HERE, '../app/src/main/assets/src/data');
const SHOWN = ['letter', 'wtlb', 'study', 'bible'];   // the spaces the reading pages paint their blocks in

/** Where the page of a passage key is written: bible:john:3:16 -> bible/john-3, letter:<id>:4 -> letter/<id>.
 *  index.html works out the same name for itself (first-words.test.js holds the two together). @param {string} key */
export function pageOf(key) {
  const [kind, id, n] = String(key).split(':');
  if (!SHOWN.includes(kind) || !id) return '';
  return kind + '/' + id + (kind === 'bible' ? '-' + n : '');
}

/** @param {string} file @returns {any} */
function globalsOf(file) {
  /** @type {any} */ const ctx = {};
  runInNewContext(readFileSync(join(DATA, file), 'utf8'), ctx);
  return ctx;
}
/** @param {any} v @returns {any[]} every entry of a corpus global: a list of them, or one (a preface) */
const entriesOf = (v) => (Array.isArray(v) ? v : [v]).filter((e) => e && typeof e.id === 'string');

/** The first block of every page a link may name, from the corpus the app itself reads. */
export function everyPage() {
  /** @type {Set<string>} */ const keys = new Set();
  const letters = [...readdirSync(DATA).filter((f) => /^volume-[a-z]+\.js$/.test(f)), 'letters-flock.js', 'letters-timothy.js', 'lords-rebuke.js'];
  for (const f of letters) for (const v of Object.values(globalsOf(f))) for (const e of entriesOf(v)) keys.add('letter:' + e.id + ':0');
  for (const f of ['wtlb-one.js', 'wtlb-two.js', 'the-blessed.js', 'answers.js']) for (const v of Object.values(globalsOf(f))) for (const e of entriesOf(v)) keys.add('wtlb:' + e.id + ':0');
  for (const e of entriesOf(globalsOf('holy-days.js').HOLY_DAYS)) keys.add(entryHlBase('holy-days', e.id) + ':0');
  for (const s of globalsOf('bible-studies.js').BIBLE_STUDIES) for (const c of s.chapters || []) keys.add('letter:' + c.id + ':0');
  for (let n = 1; n <= 28; n++) keys.add('study:matthew-' + n + ':1');   // the Matthew study's chapters (hl-keys.js studyHlKey)
  const hidden = new Set(Object.values(globalsOf('hidden-manna.js')).flatMap(entriesOf).map((e) => e.id));
  return [...keys].filter((k) => !hidden.has(k.split(':')[1]));
}

/** In the page: open the passage, wait for its page, copy it. @param {string} key */
/* c8 ignore start -- runs in the browser */
async function copyPage(key) {
  const w = /** @type {any} */ (window);
  const base = key.slice(0, key.lastIndexOf(':') + 1);
  const page = () => { const s = document.querySelector('.pager-page.is-active .screen-scroll'); return s && s.querySelector('[data-hl-key^="' + CSS.escape(base).replace(/\\([:.-])/g, '$1') + '"]') ? s : null; };
  if (w.__votOpenSharedPassage(key) === false) return null;
  for (let i = 0; i < 100 && !page(); i++) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const live = page();
  if (!live) return null;
  const c = /** @type {HTMLElement} */ (live.cloneNode(true));
  const end = c.querySelector('.reading-end');
  if (!end) return null;
  for (let e = /** @type {Element} */ (end); e !== c; e = /** @type {Element} */ (e.parentElement)) while (e.nextSibling) e.nextSibling.remove();
  c.querySelectorAll('.shared-flash').forEach((e) => e.classList.remove('shared-flash', 'letter-highlight'));
  c.querySelectorAll('.mini-title').forEach((e) => e.classList.remove('shown'));
  c.querySelectorAll('button').forEach((e) => { e.tabIndex = -1; });
  // what only the app can answer keeps its room and is not shown; a chapter's own headings, notes and cards are words
  c.querySelectorAll('.hero-play-row, .hero-study-link, .rd-study-switch, .ans-textbtn, .ans-contents-line').forEach((e) => { /** @type {HTMLElement} */ (e).style.visibility = 'hidden'; });
  for (const e of c.querySelectorAll('*')) {
    const k = e.getAttribute('data-hl-key');
    if (k) e.setAttribute('data-k', k);   // not the app's own name for it: the app looks its blocks up by that, page-wide
    for (const a of [...e.attributes]) if (/^(id|href|role|title|on.*|aria-.*|data-(?!k$).*)$/.test(a.name)) e.removeAttribute(a.name);
    if (e.getAttribute('class') === '') e.removeAttribute('class');
  }
  return c.innerHTML;
}
/* c8 ignore stop */

const MIME = /** @type {Record<string, string>} */ ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2' });
/** @param {string} root @returns {Promise<{ url: string, close: () => void }>} */
async function serve(root) {
  const server = createServer((req, res) => {
    const p = decodeURIComponent((req.url || '/').split('?')[0]);
    const file = normalize(join(root, p.endsWith('/') ? p + 'index.html' : p));
    try {
      if (!file.startsWith(normalize(root))) throw new Error('outside');
      const body = readFileSync(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(null)));
  return { url: 'http://127.0.0.1:' + /** @type {any} */ (server.address()).port + '/', close: () => { server.closeAllConnections(); server.close(); } };
}

async function main() {
  const arg = (/** @type {string} */ n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? '' : process.argv[i + 1] || ''; };
  const site = resolve(arg('site') || '_site');
  const dir = resolve(arg('out') || join(site, 'first'));
  const only = arg('only').split(',').filter(Boolean);
  const t0 = Date.now();
  const { default: puppeteer } = await import('puppeteer');
  const { url, close } = await serve(site);
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  let written = 0, bytes = 0;
  /** @type {string[]} */ const missed = [];
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 412, height: 915, isMobile: true, hasTouch: true });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof (/** @type {any} */ (window).__votOpenSharedPassage) === 'function', { timeout: 60000 });
    const chapters = await page.evaluate(async () => {
      const w = /** @type {any} */ (window);
      await w.__loadBibleCorpus(); await w.__loadVotCorpus();
      return w.BIBLE_BOOK_LIST.flatMap((/** @type {any} */ b) => Array.from({ length: w.BOOKS[b.id].chapters.length }, (_, i) => 'bible:' + b.id + ':' + (i + 1) + ':1'));
    });
    const keys = [...everyPage(), ...chapters].filter((k) => !only.length || only.some((o) => (k + ':').startsWith(o + ':')));
    for (const key of keys) {
      const html = await page.evaluate(copyPage, key).catch(() => null);
      if (!html) { missed.push(key); continue; }
      const out = join(dir, pageOf(key) + '.json');
      mkdirSync(dirname(out), { recursive: true });
      const body = JSON.stringify({ html });
      writeFileSync(out, body);
      written++; bytes += body.length;
    }
  } finally { await browser.close(); close(); }
  console.log('[first-words] ' + written + ' pages, ' + (bytes / 1048576).toFixed(1) + ' MB, ' + Math.round((Date.now() - t0) / 1000) + ' s'
    + (missed.length ? '; not written: ' + missed.length + ' (' + missed.slice(0, 8).join(', ') + ')' : ''));
  if (!written) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
