// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   verse-about — what stands around a verse (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   The verses related to one (VerseSheet's first list), from
   src/data/verse-related.js: up to eight for every verse of the Bible, the
   ones readers found nearest first, written by tools/gen-scripture-web.mjs
   from the cross references the Scripture Web draws. The file is injected
   the first time somebody asks. The Scripture Web's own file keeps only the
   strong links, and four verses in ten have none there.

   A passage is a list of parts, one per chapter it is in.
   ═══════════════════════════════════════════════════════════════════════ */

import { bookTitle } from '../data/plan-catalog.js';
import { addScript } from './add-script.js';
import { verseIdOf } from './scripture-web/verse-cites.js';
import { chapterName } from './chapter-name.js';

/** @typedef {{ bookId: string, chapter: number, verse: number, verseEnd: number }} VersePart */
/** @typedef {{ bookId: string, chapter: number, verse: number, verseEnd: number, label: string }} RelatedVerse  verseEnd: the
 *   last verse in this chapter; `label` names the whole passage ("Genesis 1:1-2:3") */

/** The most a passage of several verses lists: the first few of each. */
export const RELATED_SHOWN = 12;

/** The parts a run of verse keys makes ("bible:john:3:16", "study:matthew-5:3", with a mark's range or without, or a link's
 *  "bible:john:3:16-18"), in the page's order.
 *  @param {string[]} keys @returns {VersePart[]} */
export function partsOf(keys) {
  /** @type {VersePart[]} */
  const parts = [];
  for (const key of keys) {
    const m = /^(?:bible:([^:]+):|study:([^:]+)-)(\d+):(\d+)(?:-(\d+))?(?::|$)/.exec(key);
    if (!m) continue;
    const at = { bookId: m[1] || m[2], chapter: Number(m[3]), verse: Number(m[4]), verseEnd: Number(m[5] || m[4]) };
    const last = parts[parts.length - 1];
    if (last && last.bookId === at.bookId && last.chapter === at.chapter) last.verseEnd = Math.max(last.verseEnd, at.verseEnd);
    else parts.push(at);
  }
  return parts;
}

/** "John 3:16", "John 3:16-18". @param {VersePart} p */
export const partLabel = (p) => chapterName(bookTitle(p.bookId), p.chapter + ':' + p.verse + (p.verseEnd > p.verse ? '-' + p.verseEnd : ''));

/** @type {Promise<any> | null} */
let _loading = null;

/** Inject src/data/verse-related.js once; resolves with VERSE_RELATED, or null when it cannot load. */
export function ensureVerseRelated() {
  const w = /** @type {any} */ (window);
  if (w.VERSE_RELATED) return Promise.resolve(w.VERSE_RELATED);
  if (!_loading) {
    _loading = new Promise((resolve) => {
      addScript('src/data/verse-related.js', () => resolve(w.VERSE_RELATED || null), () => { _loading = null; resolve(null); });
    });
  }
  return _loading;
}

/** @typedef {{ words: Uint16Array, from: Uint32Array, chapters: [number, number, number][] }} Read
 *  from: where each verse's words begin; chapters: [book index, chapter, its first verse's id] */
/** @type {WeakMap<object, Read>} */
const READ = new WeakMap();
const RUN = 0x8000;   // the word's top bit: the passage goes on, by as many verses as the next word says

/** @param {any} data VERSE_RELATED @returns {Read} */
function read(data) {
  let r = READ.get(data);
  if (!r) {
    const bytes = Uint8Array.from(atob(data.words64), (c) => c.charCodeAt(0));
    const words = new Uint16Array(bytes.buffer);
    const from = new Uint32Array(data.counts.length + 1);
    for (let v = 0, at = 0; v < data.counts.length; v++) {
      for (let k = parseInt(data.counts[v], 36); k > 0; k--) at += words[at] & RUN ? 2 : 1;
      from[v + 1] = at;
    }
    /** @type {[number, number, number][]} */
    const chapters = [];
    let id = 0;
    data.verses.forEach((/** @type {number[]} */ lens, /** @type {number} */ b) => lens.forEach((n, i) => { chapters.push([b, i + 1, id]); id += n; }));
    r = { words, from, chapters };
    READ.set(data, r);
  }
  return r;
}

/**
 * The verses related to a passage, nearest first; of several verses, the first of each, then the second of each.
 * None that touches the passage itself, and none twice.
 * @param {any} data VERSE_RELATED @param {VersePart[]} parts @returns {RelatedVerse[]}
 */
export function relatedVerses(data, parts) {
  const { words, from, chapters } = read(data);
  /** @param {number} id */
  const chapterOf = (id) => { let i = chapters.length - 1; while (chapters[i][2] > id) i--; return chapters[i]; };
  /** @type {[number, number][]} */
  const own = parts.map((p) => { const at = verseIdOf(data, p.bookId, p.chapter, p.verse); return [at, at + p.verseEnd - p.verse]; });
  /** @type {[number, number][][]} */
  const lists = [];
  for (const [a, z] of own) {
    for (let v = a; a >= 0 && v <= z; v++) {
      /** @type {[number, number][]} */
      const list = [];
      for (let at = from[v]; at < from[v + 1]; at++) {
        const first = words[at] & ~RUN;
        list.push([first, words[at] & RUN ? first + words[++at] : first]);
      }
      lists.push(list);
    }
  }
  /** @type {[number, number][]} */
  const kept = [];
  for (let rank = 0; rank < 36 && kept.length < RELATED_SHOWN; rank++) {
    for (const list of lists) {
      const r = list[rank];
      if (r && kept.length < RELATED_SHOWN && ![...own, ...kept].some(([a, z]) => r[0] <= z && r[1] >= a)) kept.push(r);
    }
  }
  return kept.map(([first, last]) => {
    const [b, chapter, start] = chapterOf(first), [toBook, toChapter, toStart] = chapterOf(last);
    const verse = first - start + 1, to = last - toStart + 1, here = start === toStart;
    const p = { bookId: data.books[b], chapter, verse, verseEnd: here ? to : data.verses[b][chapter - 1] };
    // On into another chapter, and nine times into another book ("2 Chronicles 36:22-Ezra 1:3").
    return { ...p, label: here ? partLabel(p) : partLabel({ ...p, verseEnd: 0 }) + '-' + (toBook === b ? '' : bookTitle(data.books[toBook]) + ' ') + toChapter + ':' + to };
  });
}
