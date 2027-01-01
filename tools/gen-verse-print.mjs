/* tools/gen-verse-print.mjs: what a printed Bible sets apart inside its verses, written to src/data/print-<edition>.js and
   drawn by src/ui/components/VersePrint.jsx: `jesus`, the words of Jesus (red), and `added`, the words the translators
   added (italics).

   NOTHING IS GUESSED: both come from the edition's own publisher, out of the same pages and files as its lines
   (tools/gen-verse-lines.mjs --fetch DIR):
     NKJV   BibleGateway's pages, which print Thomas Nelson's (class "woj", <i>)
     KJV    eBible.org's eng-kjv2006 (\wj, \add); BSB its publisher's USFM (\wj, \add)
     WEB, HNV  their USFM (\wj; they add no words); ASV its USFM (\add; it marks no words of Jesus)
   The restored-name NKJV and KJV have the places again in their own strings. So has a verse that is spelled a little
   otherwise here ("Judaea"); one that differs by more is left plain, and listed.

   Usage:  node tools/gen-verse-print.mjs DIR      (again after any change of a verse in one of these)

   A chapter is one string, its verses parted by ";": "5:37-83,90-" is verse 5, its characters 37 to 83 and from 90 to its end. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { USFM, appText } from './gen-verse-lines.mjs';
import { BIBLE_BOOKS } from '../app/src/main/assets/src/data/canon-books.js';

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app/src/main/assets');
const IDS = BIBLE_BOOKS.map(([id]) => id);
/** Where a run of each kind begins and ends in a verse as it is read here: characters no Bible has. */
const MARK = { jesus: ['\u0001', '\u0002'], added: ['\u0003', '\u0004'] };
const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': '\'' };

/** @typedef {Record<string, string>} Verses  "john 6:5" → its words, with the marks */

/** The NKJV's pages. @param {string} dir */
function gateway(dir) {
  /** @type {Verses} */ const out = {};
  for (const f of fs.readdirSync(dir).filter((x) => /^\d\d-\d{3}\.html$/.test(x))) {
    const id = IDS[Number(f.slice(0, 2)) - 1];
    const html = fs.readFileSync(path.join(dir, f), 'utf8'), end = html.search(/<div class="footnotes/);
    const body = (end > 0 ? html.slice(0, end) : html).replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, '').replace(/<(h\d)(?![^>]*psalm-title)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<span class="chapternum">[\s\S]*?<\/span>/g, '');
    let at = '';
    /** @type {(() => void)[]} */ const open = [];
    const put = (/** @type {string} */ s) => { if (at) out[at] = (out[at] || '') + s; };
    for (const m of body.matchAll(/<(\/?)(span|i)\b([^>]*)>|<[^>]+>|([^<]+)/g)) {
      if (m[4] !== undefined) put(m[4].replace(/&#?\w+;/g, (e) => ENTITIES[/** @type {keyof typeof ENTITIES} */ (e)] || e));
      else if (!m[2]) put(' ');
      else if (m[1]) (open.pop() || (() => {}))();
      else {
        const v = /\btext [0-9A-Za-z]+-(\d+)-(\d+)\b/.exec(m[3]), kind = m[2] === 'i' ? MARK.added : /\bwoj\b/.test(m[3]) ? MARK.jesus : null;
        if (v) { const was = at; at = id + ' ' + v[1] + ':' + v[2]; open.push(() => { at = was; }); }
        else if (kind) { put(kind[0]); open.push(() => put(kind[1])); } else open.push(() => {});
      }
    }
  }
  return out;
}

/** A folder of USFM. @param {string} dir */
function usfm(dir) {
  /** @type {Verses} */ const out = {};
  for (const f of fs.readdirSync(dir)) {
    const text = /\.(usfm|sfm)$/.test(f) ? fs.readFileSync(path.join(dir, f), 'utf8') : '', id = IDS[USFM.indexOf((/\\id (\w+)/.exec(text) || [])[1])];
    if (!id) continue;
    let ch = '', at = '';
    const body = text.replace(/\\(f|x|fe)\s[\s\S]*?\\\1\*/g, '').replace(/\\\+?w\s+([^|\\]*)(?:\|[^\\]*)?\\\+?w\*/g, '$1');
    for (const line of body.split(/\r?\n/)) {
      if (/^\\(s\d?|ms\d?|mr|r|sp|qa|cl|cp|cd|h|toc\d|mt\d?|rem|ide|id|qc)\b/.test(line)) continue;
      const c = /^\\c (\d+)/.exec(line);
      if (c) { ch = c[1]; at = ''; continue; }
      for (const part of line.split(/(?=\\v \d+)/)) {
        const v = /^\\v (\d+)\s*/.exec(part);
        if (v) at = id + ' ' + ch + ':' + v[1];
        if (at) out[at] = (out[at] || '') + ' ' + part.slice(v ? v[0].length : 0).replace(/\\\+?wj\*/g, MARK.jesus[1]).replace(/\\\+?wj\s/g, MARK.jesus[0]).replace(/\\\+?add\*/g, MARK.added[1]).replace(/\\\+?add\s/g, MARK.added[0]).replace(/\\\+?\w+\*?/g, '');
      }
    }
  }
  return out;
}

const letter = (/** @type {string} */ c) => /[\p{L}\p{N}]/u.test(c);
const fold = (/** @type {string} */ s) => s.normalize('NFD').toLowerCase();

/** @typedef {{ key: string, i: number, end: number }} Word  its letters, and where they stand */
/** The words of a string, by its letters. @param {string[]} chars @returns {Word[]} */
function wordsIn(chars) {
  /** @type {Word[]} */ const out = [];
  let open = false;
  chars.forEach((c, i) => {
    if (Object.values(MARK).flat().concat('’', '\'').includes(c)) return;   // a mark, or an apostrophe, parts no word
    if (!letter(c)) { open = false; return; }
    if (open) { const last = out[out.length - 1]; last.key += fold(c); last.end = i + 1; } else out.push({ key: fold(c), i, end: i + 1 });
    open = true;
  });
  return out;
}

/** The longest run of words two strings share, in order: each of a's → b's, or -1. @param {Word[]} a @param {Word[]} b */
function alike(a, b) {
  const w = b.length + 1, t = new Uint16Array((a.length + 1) * w), to = new Array(a.length).fill(-1);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i * w + j] = a[i].key === b[j].key ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  for (let i = 0, j = 0; i < a.length && j < b.length;) { if (a[i].key === b[j].key) to[i++] = j++; else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++; }
  return to;
}

/**
 * Where the runs of a marked verse stand in the app's string of it: by its letters, and where those are not the same word by word,
 * a word that is another here ("HaMashiach" for "the Christ") taken whole; null when too many are.
 * @param {string} marked @param {string} text @param {boolean} [near] the restored names: words of it are others
 * @returns {{ jesus: number[][], added: number[][] } | null}
 */
function place(marked, text, near = false) {
  const chars = [...marked], all = [...text], letters = (/** @type {string[]} */ of) => of.flatMap((c, i) => (letter(c) ? [i] : []));
  const its = letters(chars), ours = letters(all), same = its.length === ours.length && its.every((i, k) => fold(chars[i]) === fold(all[ours[k]]));
  const own = wordsIn(chars), app = wordsIn(all), to = same ? [] : alike(own, app);
  if (!same && !near && to.filter((x) => x >= 0).length < 0.7 * own.length) return null;
  const out = { jesus: /** @type {number[][]} */ ([]), added: /** @type {number[][]} */ ([]) };
  for (const kind of /** @type {const} */ (['jesus', 'added'])) for (let s = chars.indexOf(MARK[kind][0]); s >= 0; s = chars.indexOf(MARK[kind][0], s + 1)) {
    const e = chars.indexOf(MARK[kind][1], s), z = e < 0 ? chars.length : e;
    const a = its.findIndex((i) => i > s), b = its.findLastIndex((i) => i < z), first = own.findIndex((x) => x.end > s), last = own.findLastIndex((x) => x.i < z);
    if (a < 0 || b < a) continue;
    let p = first, n = last, from, till;
    while (p >= 0 && to[p] < 0) p--;
    while (n < own.length && to[n] < 0) n++;
    if (same) { from = ours[a]; till = ours[b] + 1; } else {
    if (p === first) { const x = own[first], cut = s > x.i ? chars.slice(x.i, s).filter(letter).length : 0; from = app[to[p]].i + cut; } else from = (app[(p < 0 ? -1 : to[p]) + first - p] || { i: text.length }).i;
    if (n === last) { const x = own[last], cut = z < x.end ? chars.slice(z, x.end).filter(letter).length : 0; till = app[to[n]].end - cut; } else till = (app[(n === own.length ? app.length : to[n]) - 1] || { end: 0 }).end;
    }
    if (till <= from) continue;
    if (kind === 'jesus') {   // the marks of speech and the stops are his words' own
      while (from > 0 && /[“‘"'(]/.test(text[from - 1])) from--;
      while (till < text.length && /[”’"'),.;:!?—]/.test(text[till])) till++;
    }
    const list = out[kind], before = list[list.length - 1];
    if (before && from <= before[1] + 1) before[1] = Math.max(before[1], till); else list.push([from, till]);
  }
  return out;
}

/** @typedef {{ jesus: Record<string, string[]>, added: Record<string, string[]> }} Print */

/** @param {Verses} verses @param {string} code @param {boolean} [near] @returns {{ print: Print, lost: string[], runs: Record<string, number> }} */
function build(verses, code, near = false) {
  const text = appText(code), lost = [], runs = { jesus: 0, added: 0 };
  /** @type {Print} */ const print = { jesus: {}, added: {} };
  for (const id of IDS) for (const [ch, vs] of Object.entries(text[id] || {})) for (const [n, words] of Object.entries(vs)) {
    const marked = verses[id + ' ' + ch + ':' + n];
    if (!marked || !Object.values(MARK).some(([begins]) => marked.includes(begins))) continue;
    const at = place(marked, /** @type {string} */ (words), near);
    if (!at) { lost.push(id + ' ' + ch + ':' + n); continue; }
    for (const kind of /** @type {const} */ (['jesus', 'added'])) {
      if (!at[kind].length) continue;
      runs[kind] += at[kind].length;
      const chapters = (print[kind][id] ||= []), said = n + ':' + at[kind].map(([a, b]) => (a || '') + '-' + (b >= String(words).length ? '' : b)).join(',');
      while (chapters.length < +ch) chapters.push('');
      chapters[+ch - 1] += (chapters[+ch - 1] ? ';' : '') + said;
    }
  }
  return { print, lost, runs };
}

/** Only the verses that are not as in the base: the restored-name text has no others of its own. @param {Print} own @param {Print} base */
function other(own, base) {
  /** @type {Print} */ const out = { jesus: {}, added: {} };
  for (const kind of /** @type {const} */ (['jesus', 'added'])) for (const [id, chapters] of Object.entries(own[kind])) {
    const its = chapters.map((c, i) => { const has = new Set(((base[kind][id] || [])[i] || '').split(';')); return c.split(';').filter((v) => v && !has.has(v)).join(';'); });
    while (its.length && !its[its.length - 1]) its.pop();
    if (its.length) out[kind][id] = its;
  }
  return out;
}

const dir = process.argv[2];
for (const [code, read, restored] of /** @type {[string, () => Verses, string?][]} */ ([
  ['nkjv', () => gateway(path.join(dir, 'nkjv')), 'rnkjv'], ['kjv', () => usfm(path.join(dir, 'eng-kjv2006')), 'rkjv'], ['bsb', () => usfm(path.join(dir, 'bsb-usfm'))],
  ['web', () => usfm(path.join(dir, 'eng-web'))], ['hnv', () => usfm(path.join(dir, 'engwmb'))], ['asv', () => usfm(path.join(dir, 'eng-asv'))]])) {
  const verses = read(), { print, lost, runs } = build(verses, code);
  const file = { ...print, ...(restored ? { restored: other(build(verses, restored, true).print, print) } : null) };
  const out = path.join(ASSETS, `src/data/print-${code}.js`);
  fs.writeFileSync(out, `// What the ${code.toUpperCase()} sets apart inside its verses: tools/gen-verse-print.mjs writes this file.\n(window.BIBLE_PRINT = window.BIBLE_PRINT || {}).${code} = ${JSON.stringify(file)};\n`);
  console.log(code, 'words of Jesus', runs.jesus, 'added', runs.added, 'bytes', fs.statSync(out).size, 'left plain', lost.length, lost.slice(0, 12).join(', '));
}
