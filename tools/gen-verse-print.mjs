/* tools/gen-verse-print.mjs: what a printed Bible sets apart inside its verses, written to src/data/print-<edition>.js and
   drawn by src/ui/components/VersePrint.jsx: `jesus`, the words of Jesus (red), and `added`, the words the translators
   added (italics). And its translators' own notes ("Or from above"), to src/data/notes-<edition>.js.

   NOTHING IS GUESSED: both come from the edition's own publisher, out of the same pages and files as its lines
   (tools/gen-verse-lines.mjs --fetch DIR):
     NKJV   BibleGateway's pages, which print Thomas Nelson's (class "woj", <i>)
     KJV    eBible.org's eng-kjv2006 (\wj, \add); BSB its publisher's USFM (\wj, \add)
     WEB, HNV  their USFM (\wj; they add no words); ASV its USFM (\add; it marks no words of Jesus)
   The restored-name NKJV and KJV have the places again in their own strings. So has a verse that is spelled a little
   otherwise here ("Judaea"); one that differs by more is left plain, and listed.
   Notes: the NKJV, KJV (the margin of 1611, all at a verse's end), BSB, WEB and HNV. The ASV's file has sixteen, left out.

   Usage:  node tools/gen-verse-print.mjs DIR      (again after any change of a verse in one of these)

   A chapter is one string, its verses parted by ";": "5:37-83,90-" is verse 5, its characters 37 to 83 and from 90 to its end.
   A chapter's notes are [verse, the character its sign stands before, the words], with *stars* around what is printed in italics. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { USFM, appText } from './gen-verse-lines.mjs';
import { BIBLE_BOOKS } from '../app/src/main/assets/src/data/canon-books.js';

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app/src/main/assets');
const IDS = BIBLE_BOOKS.map(([id]) => id);
/** Where a run of each kind begins and ends in a verse as it is read here: characters no Bible has. */
const MARK = { jesus: ['\u0001', '\u0002'], added: ['\u0003', '\u0004'] };
const NOTE = '\u0005';
const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': '\'' };

/** @typedef {Record<string, string>} Verses  "john 6:5" → its words, with the marks */
/** The notes of each verse read, in the order of their signs. @type {WeakMap<Verses, Record<string, string[]>>} */
const NOTES = new WeakMap();
const neat = (/** @type {string} */ s) => s.replace(/\*\s*\*/g, ' ').replace(/\*(\s*)([^*]*?)(\s*)\*/g, '$1*$2*$3').replace(/\s+/g, ' ').replace(/ ([;,.:)])/g, '$1').replace(/(\d)[–—](?=\d)/g, '$1-').trim();

/** The NKJV's pages. @param {string} dir */
function gateway(dir) {
  /** @type {Verses} */ const out = {}, /** @type {Record<string, string[]>} */ notes = {};
  NOTES.set(out, notes);
  const plain = (/** @type {string} */ s) => s.replace(/&#?\w+;/g, (e) => ENTITIES[/** @type {keyof typeof ENTITIES} */ (e)] || e);
  for (const f of fs.readdirSync(dir).filter((x) => /^\d\d-\d{3}\.html$/.test(x))) {
    const id = IDS[Number(f.slice(0, 2)) - 1];
    const html = fs.readFileSync(path.join(dir, f), 'utf8'), end = html.search(/<div class="footnotes/);
    /** @type {Record<string, string>} */ const said = {};
    for (const m of html.matchAll(/<li[^>]*id="(fen-NKJV-\d+[a-z]+)"[^>]*>[\s\S]*?class=['"]footnote-text['"]>([\s\S]*?)<\/li>/g)) said[m[1]] = neat(plain(m[2].replace(/<\/?i>/g, '*').replace(/<[^>]+>/g, '')));
    const body = (end > 0 ? html.slice(0, end) : html).replace(/<sup data-fn='#(fen-NKJV-\d+[a-z]+)'[\s\S]*?<\/sup>/g, '<fn $1>').replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, '').replace(/<(h\d)(?![^>]*psalm-title)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<span class="chapternum">[\s\S]*?<\/span>/g, '');
    let at = '';
    /** @type {(() => void)[]} */ const open = [];
    const put = (/** @type {string} */ s) => { if (at) out[at] = (out[at] || '') + s; };
    for (const m of body.matchAll(/<(\/?)(span|i)\b([^>]*)>|<[^>]+>|([^<]+)/g)) {
      const fn = /^<fn (\S+)>$/.exec(m[0]);
      if (m[4] !== undefined) put(plain(m[4]));
      else if (fn) { if (at && said[fn[1]]) { put(NOTE); (notes[at] ||= []).push(said[fn[1]]); } }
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
  /** @type {Verses} */ const out = {}, /** @type {Record<string, string[]>} */ notes = {};
  NOTES.set(out, notes);
  for (const f of fs.readdirSync(dir)) {
    const text = /\.(usfm|sfm)$/.test(f) ? fs.readFileSync(path.join(dir, f), 'utf8') : '', id = IDS[USFM.indexOf((/\\id (\w+)/.exec(text) || [])[1])];
    if (!id) continue;
    let ch = '', at = '';
    /** @type {string[]} */ const said = [];
    const body = text.replace(/\\f\s([\s\S]*?)\\f\*/g, (_, /** @type {string} */ s) => NOTE + said.push(noteWords(s)) + NOTE).replace(/\\(x|fe)\s[\s\S]*?\\\1\*/g, '').replace(/\\\+?w\s+([^|\\]*)(?:\|[^\\]*)?\\\+?w\*/g, '$1');
    for (const line of body.split(/\r?\n/)) {
      if (/^\\(s\d?|ms\d?|mr|r|sp|qa|cl|cp|cd|h|toc\d|mt\d?|rem|ide|id|qc)\b/.test(line)) continue;
      const c = /^\\c (\d+)/.exec(line);
      if (c) { ch = c[1]; at = ''; continue; }
      for (const part of line.split(/(?=\\v \d+)/)) {
        const v = /^\\v (\d+)\s*/.exec(part);
        if (v) at = id + ' ' + ch + ':' + v[1];
        for (const m of at ? part.matchAll(SIGN) : []) (notes[at] ||= []).push(said[Number(m[1]) - 1]);
        if (at) out[at] = (out[at] || '') + ' ' + part.replace(SIGN, NOTE).slice(v ? v[0].length : 0).replace(/\\\+?wj\*/g, MARK.jesus[1]).replace(/\\\+?wj\s/g, MARK.jesus[0]).replace(/\\\+?add\*/g, MARK.added[1]).replace(/\\\+?add\s/g, MARK.added[0]).replace(/\\\+?\w+\*?/g, '');
      }
    }
  }
  return out;
}

/** The NKJV sets a note's sign in front of its word. */
const FRONT = /nkjv$/;
const SIGN = new RegExp(NOTE + '(\\d+)' + NOTE, 'g');
/** A note's words out of its USFM, another reading between stars. @param {string} s */
const noteWords = (s) => neat(s.replace(/^[+-]\s*/, '').replace(/\\ref ([^|\\]*)(?:\|[^\\]*)?\\ref\*/g, '$1').replace(/\\fv\s*(\d+)\\fv\*/g, '$1 ').replace(/\\\+(\w+)\s([^\\|]*)(?:\|[^\\]*)?\\\+\1\*/g, '$2')
  .split(/(?=\\f\w+\s)/).map((p) => { const [, kind, words] = /^\\(f\w+)\s([\s\S]*)$/.exec(p) || ['', 'ft', p]; return kind === 'fr' ? '' : /^fqa?$/.test(kind) && words.trim() ? '*' + words + '*' : words; }).join(''));

const letter = (/** @type {string} */ c) => /[\p{L}\p{N}]/u.test(c);
const fold = (/** @type {string} */ s) => s.normalize('NFD').toLowerCase();

/** @typedef {{ key: string, i: number, end: number }} Word  its letters, and where they stand */
/** The words of a string, by its letters. @param {string[]} chars @returns {Word[]} */
function wordsIn(chars) {
  /** @type {Word[]} */ const out = [];
  let open = false;
  chars.forEach((c, i) => {
    if (Object.values(MARK).flat().concat('’', '\'', NOTE).includes(c)) return;   // a mark, or an apostrophe, parts no word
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
 * a word that is another here ("HaMashiach" for "the Christ") taken whole; null when too many are. Of each note, the character
 * its sign stands before: the NKJV sets it in front of a word, the others behind one.
 * @param {string} marked @param {string} text @param {boolean} [near] the restored names: words of it are others
 * @param {boolean} [front] the signs stand in front
 * @returns {{ jesus: number[][], added: number[][], notes: number[] } | null}
 */
function place(marked, text, near = false, front = false) {
  const chars = [...marked], all = [...text], letters = (/** @type {string[]} */ of) => of.flatMap((c, i) => (letter(c) ? [i] : []));
  const its = letters(chars), ours = letters(all), same = its.length === ours.length && its.every((i, k) => fold(chars[i]) === fold(all[ours[k]]));
  const own = wordsIn(chars), app = wordsIn(all), to = same ? [] : alike(own, app);
  if (!same && !near && to.filter((x) => x >= 0).length < 0.7 * own.length) return null;
  /** Where the first word behind s begins in ours. @param {number} s */
  const begins = (s) => {
    const a = its.findIndex((i) => i > s), first = own.findIndex((x) => x.end > s);
    if (a < 0) return text.length;
    if (same) return ours[a];
    let p = first;
    while (p >= 0 && to[p] < 0) p--;
    if (p === first) { const x = own[first]; return app[to[p]].i + (s > x.i ? chars.slice(x.i, s).filter(letter).length : 0); }
    return (app[(p < 0 ? -1 : to[p]) + first - p] || { i: text.length }).i;
  };
  /** Where the last word before z ends in ours. @param {number} z */
  const ends = (z) => {
    const b = its.findLastIndex((i) => i < z), last = own.findLastIndex((x) => x.i < z);
    if (b < 0) return 0;
    if (same) return ours[b] + 1;
    let n = last;
    while (n < own.length && to[n] < 0) n++;
    if (n === last) { const x = own[last]; return app[to[n]].end - (z < x.end ? chars.slice(z, x.end).filter(letter).length : 0); }
    return (app[(n === own.length ? app.length : to[n]) - 1] || { end: 0 }).end;
  };
  const out = { jesus: /** @type {number[][]} */ ([]), added: /** @type {number[][]} */ ([]), notes: /** @type {number[]} */ ([]) };
  chars.forEach((c, s) => {
    if (c !== NOTE) return;
    let i = front ? begins(s) : ends(s);
    // a mark of speech or a stop between the word and its sign stays between them
    if (front) { const gap = chars.slice(s + 1, its.find((x) => x > s)).join(''); if (/[“‘"'([]/.test(gap)) while (i > 0 && /[“‘"'([]/.test(text[i - 1])) i--; }
    else for (const g of chars.slice((its.findLast((x) => x < s) ?? -1) + 1, s)) if (!Object.values(MARK).flat().includes(g) && /[^\s\p{L}\p{N}]/u.test(g) && text[i] === g) i++;
    out.notes.push(i);
  });
  for (const kind of /** @type {const} */ (['jesus', 'added'])) for (let s = chars.indexOf(MARK[kind][0]); s >= 0; s = chars.indexOf(MARK[kind][0], s + 1)) {
    const e = chars.indexOf(MARK[kind][1], s), z = e < 0 ? chars.length : e;
    if (its.findLastIndex((i) => i < z) < its.findIndex((i) => i > s)) continue;
    let from = begins(s), till = ends(z);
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

/** @typedef {Record<string, [number, number, string][][]>} Notes  book → chapters → its notes */

/** @param {Verses} verses @param {string} code @param {boolean} [near] @returns {{ print: Print, notes: Notes, lost: string[], runs: Record<string, number> }} */
function build(verses, code, near = false) {
  const text = appText(code), lost = [], runs = { jesus: 0, added: 0, notes: 0 }, said = NOTES.get(verses) || {};
  /** @type {Notes} */ const notes = {};
  /** @type {Print} */ const print = { jesus: {}, added: {} };
  for (const id of IDS) for (const [ch, vs] of Object.entries(text[id] || {})) for (const [n, words] of Object.entries(vs)) {
    const marked = verses[id + ' ' + ch + ':' + n];
    if (!marked || ![NOTE, ...Object.values(MARK).map((m) => m[0])].some((c) => marked.includes(c))) continue;
    const at = place(marked, /** @type {string} */ (words), near, FRONT.test(code));
    if (!at) { lost.push(id + ' ' + ch + ':' + n); continue; }
    at.notes.forEach((i, k) => {
      const its = (said[id + ' ' + ch + ':' + n] || [])[k], chapters = (notes[id] ||= []);
      if (!its) return;
      while (chapters.length < +ch) chapters.push([]);
      chapters[+ch - 1].push([+n, i, its]); runs.notes++;
    });
    for (const kind of /** @type {const} */ (['jesus', 'added'])) {
      if (!at[kind].length) continue;
      runs[kind] += at[kind].length;
      const chapters = (print[kind][id] ||= []), said = n + ':' + at[kind].map(([a, b]) => (a || '') + '-' + (b >= String(words).length ? '' : b)).join(',');
      while (chapters.length < +ch) chapters.push('');
      chapters[+ch - 1] += (chapters[+ch - 1] ? ';' : '') + said;
    }
  }
  return { print, notes, lost, runs };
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

/** As `other`, for the notes: all of a verse when one of its signs stands elsewhere. @param {Notes} own @param {Notes} base */
function otherNotes(own, base) {
  /** @type {Notes} */ const out = {};
  for (const [id, chapters] of Object.entries(own)) {
    const its = chapters.map((c, i) => { const has = new Set(((base[id] || [])[i] || []).map((n) => n.join())), moved = new Set(c.filter((n) => !has.has(n.join())).map((n) => n[0])); return c.filter((n) => moved.has(n[0])); });
    while (its.length && !its[its.length - 1].length) its.pop();
    if (its.length) out[id] = its;
  }
  return out;
}

const dir = process.argv[2];
for (const [code, read, restored] of /** @type {[string, () => Verses, string?][]} */ ([
  ['nkjv', () => gateway(path.join(dir, 'nkjv')), 'rnkjv'], ['kjv', () => usfm(path.join(dir, 'eng-kjv2006')), 'rkjv'], ['bsb', () => usfm(path.join(dir, 'bsb-usfm'))],
  ['web', () => usfm(path.join(dir, 'eng-web'))], ['hnv', () => usfm(path.join(dir, 'engwmb'))], ['asv', () => usfm(path.join(dir, 'eng-asv'))]])) {
  const verses = read(), { print, notes, lost, runs } = build(verses, code), own = restored ? build(verses, restored, true) : null;
  /** @param {string} name @param {string} what @param {string} held @param {any} file @returns {number} its size */
  const write = (name, what, held, file) => {
    const out = path.join(ASSETS, `src/data/${name}-${code}.js`);
    fs.writeFileSync(out, `// ${what}: tools/gen-verse-print.mjs writes this file.\n(window.${held} = window.${held} || {}).${code} = ${JSON.stringify(file)};\n`);
    return fs.statSync(out).size;
  };
  const size = write('print', `What the ${code.toUpperCase()} sets apart inside its verses`, 'BIBLE_PRINT', { ...print, ...(own ? { restored: other(own.print, print) } : null) });
  const noted = runs.notes > 1000 ? write('notes', `The ${code.toUpperCase()}'s own notes`, 'BIBLE_NOTES', { ...notes, ...(own ? { restored: otherNotes(own.notes, notes) } : null) }) : 0;
  console.log(code, 'words of Jesus', runs.jesus, 'added', runs.added, 'bytes', size, 'notes', runs.notes, 'bytes', noted, 'left plain', lost.length, lost.slice(0, 12).join(', '));
}
