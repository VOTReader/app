/* tools/gen-heading-passages.mjs: the other passages the NKJV prints under a heading ("Matthew 14:13-21; Mark 6:30-44;
   Luke 9:10-17" over John 6:1), laid to the headings the app has: src/data/heading-passages.js.

   Read from BibleGateway's pages of the NKJV, which tools/gen-verse-lines.mjs --fetch DIR nkjv brings. A section of the
   NKJV that begins where one of ours does belongs to it; any other goes to the section it shares the most verses with.
   Every passage is written by the chapter, as the app opens them: "Genesis 1:1-2:3" is "Genesis 1" and "Genesis 2:1-3".

   Usage:  node tools/gen-heading-passages.mjs DIR */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBundles } from './gen-bible-words.mjs';
import { BIBLE_BOOKS } from '../app/src/main/assets/src/data/canon-books.js';
import { chapterName } from '../app/src/main/assets/src/utils/chapter-name.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app/src/main/assets/src/data/heading-passages.js');
/** The books as the page's verse classes name them, in the canon's order. */
const CLASSES = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split(' ');

const { BOOKS, MATTHEW } = loadBundles();
/** Our sections, chapter by chapter: their first and last verse. */
const ours = BIBLE_BOOKS.map(([id]) => (id === 'matthew-plain' ? MATTHEW : BOOKS[id]).chapters.map((/** @type {any} */ c) => c.sections.map((/** @type {any} */ s) => ({ a: s.verses[0].n, b: s.verses.at(-1).n, headed: !!s.heading }))));
const lastVerse = (/** @type {number} */ book, /** @type {number} */ ch) => ours[book][ch - 1].at(-1).b;

/** "Genesis 1:1-Genesis 2:3, Psalm 96" → the verses of each chapter. @param {string} refs */
function chaptersOf(refs) {
  return refs.split(/, (?=\d? ?[A-Z])/).flatMap((ref) => {
    const [from, to] = ref.split(/-(?=\d? ?[A-Z])/).map((r) => {
      const m = /^(.+) (\d+)(?::(\d+))?$/.exec(r);
      const book = m ? BIBLE_BOOKS.findIndex(([, title]) => title === m[1] || title === m[1] + 's') : -1;
      if (!m || book < 0) throw new Error('not a passage: ' + ref);
      return { book, ch: +m[2], v: m[3] ? +m[3] : 0 };
    });
    const end = to || from, out = [];
    for (let ch = from.ch; ch <= end.ch; ch++) out.push({ book: from.book, ch, a: ch === from.ch && from.v ? from.v : 1, b: ch === end.ch && end.v ? end.v : lastVerse(from.book, ch) });
    return out;
  });
}

/** In the Bible's order, what touches put together. @param {ReturnType<typeof chaptersOf>} list */
function joined(list) {
  /** @type {typeof list} */
  const out = [];
  for (const p of [...list].sort((x, y) => x.book - y.book || x.ch - y.ch || x.a - y.a)) {
    const last = out.at(-1);
    if (last && last.book === p.book && last.ch === p.ch && p.a <= last.b + 1) last.b = Math.max(last.b, p.b);
    else out.push({ ...p });
  }
  return out;
}

const named = (/** @type {{ book: number, ch: number, a: number, b: number }} */ p) => chapterName(BIBLE_BOOKS[p.book][1], p.a === 1 && p.b === lastVerse(p.book, p.ch) ? p.ch : p.ch + ':' + p.a + (p.b > p.a ? '-' + p.b : ''));

/** The NKJV's headings of every chapter: the verse each stands over, and its passages. @param {string} dir */
function theirs(dir) {
  /** @type {Map<string, { a: number, refs: string }[]>} */
  const chapters = new Map();
  for (const f of fs.readdirSync(dir).filter((x) => /^\d\d-\d{3}\.html$/.test(x)).sort()) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const notes = new Map([...html.matchAll(/<li id="(cen-[^"]+)">.*?data-bibleref="([^"]+)"/gs)].map((m) => [m[1], m[2]]));
    for (const [, heading] of html.matchAll(/<h3[^>]*>(.*?)<\/h3>/gs)) {
      const at = /class="text (\w+)-(\d+)-(\d+)"/.exec(heading);
      if (!at) continue;
      const key = CLASSES.indexOf(at[1]) + ' ' + at[2], refs = [...heading.matchAll(/data-cr='#(cen-[^']+)'/g)].map((m) => notes.get(m[1])).filter(Boolean).join(', ');
      chapters.set(key, [...(chapters.get(key) || []), { a: +at[3], refs }]);
    }
  }
  return chapters;
}

/** @type {Record<string, Record<string, ReturnType<typeof chaptersOf>>>} */
const found = {};
for (const [key, list] of theirs(path.join(process.argv[2], 'nkjv'))) {
  const [book, ch] = key.split(' ').map(Number), sections = ours[book][ch - 1];
  list.sort((x, y) => x.a - y.a).forEach(({ a, refs }, i) => {
    if (!refs) return;
    const b = i + 1 < list.length ? list[i + 1].a - 1 : lastVerse(book, ch);
    const shared = (/** @type {{ a: number, b: number }} */ s) => Math.min(s.b, b) - Math.max(s.a, a) + 1;
    const its = sections.find((/** @type {any} */ s) => s.a === a) || sections.reduce((/** @type {any} */ best, /** @type {any} */ s) => (shared(s) > shared(best) ? s : best));
    if (its.headed) ((found[BIBLE_BOOKS[book][0]] ||= {})[ch + ':' + its.a] ||= []).push(...chaptersOf(refs));
  });
}

let n = 0;
const body = Object.entries(found).map(([id, rows]) => `  '${id}': {\n` + Object.entries(rows).map(([at, list]) => { n++; return `    '${at}': '${joined(list).map(named).join('; ')}',\n`; }).join('') + '  },\n').join('');
fs.writeFileSync(OUT, `/* The same told elsewhere, by the first verse of the section: what the NKJV prints under its headings. Made by
   tools/gen-heading-passages.mjs; not to be edited by hand. */
/** @type {Record<string, Record<string, string>>} */
export const HEADING_PASSAGES = {
${body}};
`);
console.log(n + ' headings, ' + fs.statSync(OUT).size + ' bytes');
