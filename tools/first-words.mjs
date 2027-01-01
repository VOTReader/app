#!/usr/bin/env node
// @ts-check
/**
 * tools/first-words.mjs — the page a shared link names, written out beside the app, one small file a page.
 *
 *   tools/publish.mjs runs it on the site it is about to publish; by hand:
 *   node tools/first-words.mjs --site app/src/main/assets --out <a folder of your own> --only letter:the-wide-path,bible:john:3
 *
 * Why (newcomer, 12-22): somebody taps a link to one letter. Until he can read it his phone has 1.7 MB of app and
 * corpus to fetch: 14 s on a slow line, and he gives it ten. The letter itself is 4 KB. So index.html asks for
 * first/<kind>/<id>.json before anything else and shows it in the opening page (utils/opening.js) with the app's own
 * stylesheet; the app takes over under his eyes when it is ready.
 *
 * What is in a file: the very markup the app drew for that page (this tool drives the built app in headless Chrome
 * and copies it), up to the end of the reading: nothing written here, nothing cut out of the words. Controls that need
 * the app keep their room and are not shown.
 * So every letter, entry, study and chapter is opened in the very files readers will get, half a minute before they do:
 * when the app does not open, or not one page in fifty does, nothing is published. That is the publish's own test.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { entryHlBase, keyIdOf } from '../app/src/main/assets/src/utils/hl-keys.js';
import { chrome } from './chrome.mjs';
import { serve } from './serve.mjs';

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
  for (const [f, col] of [['wtlb-one.js'], ['wtlb-two.js', 'wtlb2'], ['the-blessed.js', 'blessed'], ['answers.js']]) for (const v of Object.values(globalsOf(f))) for (const e of entriesOf(v)) keys.add('wtlb:' + keyIdOf(e.id, col) + ':0');
  for (const e of entriesOf(globalsOf('holy-days.js').HOLY_DAYS)) keys.add(entryHlBase('holy-days', e.id) + ':0');
  for (const s of globalsOf('bible-studies.js').BIBLE_STUDIES) for (const c of s.chapters || []) keys.add('letter:' + c.id + ':0');
  for (let n = 1; n <= 28; n++) keys.add('study:matthew-' + n + ':1');   // the Matthew study's chapters (hl-keys.js studyHlKey)
  return [...keys];
}

/** In the page: open the passage, wait for its page, copy it. @param {string} key */
/* c8 ignore start -- runs in the browser */
async function copyPage(key) {
  const w = /** @type {any} */ (window);
  const base = key.slice(0, key.lastIndexOf(':') + 1);
  const page = () => { const s = document.querySelector('.pager-page.is-active .screen-scroll'); return s && s.querySelector('[data-hl-key^="' + CSS.escape(base).replace(/\\([:.-])/g, '$1') + '"]') ? s : null; };
  if (w.__votOpenSharedPassage(key) === false) return null;
  for (let i = 0; i < 1000 && !page(); i++) await new Promise((r) => { setTimeout(r, 4); });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const live = page();
  if (!live) return null;
  const c = /** @type {HTMLElement} */ (live.cloneNode(true));
  const end = c.querySelector('.reading-end');
  if (!end) return null;
  for (let e = /** @type {Element} */ (end); e !== c; e = /** @type {Element} */ (e.parentElement)) while (e.nextSibling) e.nextSibling.remove();
  c.querySelectorAll('.mini-title').forEach((e) => e.classList.remove('shown'));
  c.querySelectorAll('button').forEach((e) => { e.tabIndex = -1; });
  // what only the app can answer keeps its room and is not shown; a chapter's own headings, notes and cards are words
  c.querySelectorAll('.hero-play-row, .hero-study-link, .rd-study-switch, .ans-textbtn, .ans-contents-line').forEach((e) => { /** @type {HTMLElement} */ (e).style.visibility = 'hidden'; });
  for (const e of c.querySelectorAll('*')) {
    const k = e.getAttribute('data-hl-key');
    if (k) e.setAttribute('data-k', k);   // not the app's own name for it: the app looks its blocks up by that, page-wide
    for (const a of [...e.attributes]) if (/^(id|href|role|title|on.*|aria-.*|data-(?!k$).*)$/.test(a.name) || (a.name === 'tabindex' && e.tagName !== 'BUTTON')) e.removeAttribute(a.name);
    if (e.getAttribute('class') === '') e.removeAttribute('class');
  }
  return c.innerHTML;
}
/* c8 ignore stop */

/** Writes them. @param {string} site the staged site @param {{ out?: string, only?: string[], tabs?: number, browser?: Awaited<ReturnType<typeof chrome>> }} [o]
 *  @returns {Promise<{ written: number, missed: string[] }>} */
export async function firstWords(site, { out = join(site, 'first'), only = [], tabs = 4, browser } = {}) {
  const own = browser ? null : await chrome({ args: FAST }), b = /** @type {Awaited<ReturnType<typeof chrome>>} */ (browser || own), { url, close } = await serve(site);
  const missed = /** @type {string[]} */ ([]);
  let written = 0;
  try {
    const open = async () => {
      const tab = await b.tab();
      await tab.open(url);
      const ready = await tab.run(async () => {
        const w = /** @type {any} */ (window);
        for (let i = 0; i < 600 && typeof w.__votOpenSharedPassage !== 'function'; i++) await new Promise((r) => { setTimeout(r, 50); });
        if (typeof w.__votOpenSharedPassage !== 'function') return null;
        await w.__loadBibleCorpus(); await w.__loadVotCorpus();
        await Promise.race([w.SongCatalog.load(), new Promise((r) => { setTimeout(r, 5000); })]);   // a letter with songs keeps the room of their button
        return w.BIBLE_BOOK_LIST.flatMap((/** @type {any} */ x) => Array.from({ length: w.BOOKS[x.id].chapters.length }, (_, i) => 'bible:' + x.id + ':' + (i + 1) + ':1'));
      });
      if (!ready) throw new Error('the app does not open: ' + (b.faults[0] || 'no fault was thrown') + '\n' + await tab.run('document.body.innerText.slice(0, 400)'));
      return { tab, chapters: /** @type {string[]} */ (ready) };
    };
    const first = await open();
    const keys = [...everyPage(), ...first.chapters].filter((k) => !only.length || only.some((o) => (k + ':').startsWith(o + ':')));
    const todo = [...keys];
    const work = async (/** @type {{ tab: import('./chrome.mjs').Tab }} */ { tab }) => {
      for (let key = todo.shift(); key; key = todo.shift()) {
        const html = await tab.run(copyPage, key).catch(() => null);
        if (!html) { missed.push(key); continue; }
        const file = join(out, pageOf(key) + '.json');
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, JSON.stringify({ html }));
        written++;
      }
    };
    await Promise.all([work(first), ...Array.from({ length: Math.min(tabs, Math.ceil(keys.length / 20)) - 1 }, async () => work(await open()))]);
  } finally { close(); if (own) await own.close(); }
  return { written, missed };
}
/** Frames as fast as the machine draws them: a page is copied when it stands, not at the next sixtieth of a second. */
export const FAST = ['--disable-frame-rate-limit', '--disable-gpu-vsync'];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (/** @type {string} */ n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? '' : process.argv[i + 1] || ''; };
  const t = Date.now(), { written, missed } = await firstWords(resolve(arg('site') || '_site'), { ...(arg('out') ? { out: resolve(arg('out')) } : {}), only: arg('only').split(',').filter(Boolean), tabs: Number(arg('tabs')) || 4 });
  console.log(written + ' pages, ' + Math.round((Date.now() - t) / 1000) + ' s' + (missed.length ? '; not written: ' + missed.length + ' (' + missed.slice(0, 8).join(', ') + ')' : ''));
  process.exitCode = written ? 0 : 1;
}
