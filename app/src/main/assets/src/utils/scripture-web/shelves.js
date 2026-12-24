/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/shelves — My Web's two shelves, read. Cluster F (bundle-d)
   ═══════════════════════════════════════════════════════════════════════

   The Volumes stand along the top of My Web and the Bible along its foot. A
   tap on either opens what stands there (a book or a chapter, a collection or
   a letter): its threads light, and the panel lists what they lead to on the
   other shelf. A stretch of a shelf is { rail, lo, hi }: rail 0 the Bible by
   verse id, rail 1 the Volumes by letter, both ends in it. A letter keeps the
   panel it has on the Scripture Web (its verses), with its stretch beside it.
   Pure: no DOM, no React.
   ═══════════════════════════════════════════════════════════════════════ */

import { chapterRange } from './pick.js';
import { letterPassages, passageLabel } from './panel-model.js';
import { letterKeyOf } from './vot-citations.js';
import { chapterEndpoint } from './describe.js';
import { chapterName } from '../chapter-name.js';

/** @typedef {{ rail: number, lo: number, hi: number }} Shelf */

/** Names a row holds before "2 more". */
const NAMED = 2;
/** @param {string[]} list */
const someOf = (list) => list.slice(0, NAMED).concat(list.length > NAMED ? [(list.length - NAMED) + '\u00a0more'] : []).join(' · ');

/** Whether a foot stands on this stretch. @param {Shelf | null | undefined} s @param {number} rail @param {number} pos */
export const onShelf = (s, rail, pos) => !!s && s.rail === rail && pos >= s.lo && pos <= s.hi;

/** The notes that touch it. @param {any} underlay @param {Shelf} s @returns {number[]} */
export function shelfNotes(underlay, s) {
  const out = [], feet = underlay ? (s.rail ? underlay.votPos : underlay.versePos) : [];
  for (let i = 0; i < feet.length; i++) if (feet[i] >= s.lo && feet[i] <= s.hi) out.push(i);
  return out;
}

/** Whether one of the reader's links touches it. @param {any} graph @param {number} i @param {Shelf | null | undefined} s */
export const linkOnShelf = (graph, i, s) => onShelf(s, graph.aRail[i], graph.aPos[i]) || onShelf(s, graph.bRail[i], graph.bPos[i]);

/** The ones that do. @param {any} graph @param {Shelf} s @returns {number[]} */
export function shelfLinks(graph, s) {
  const out = [];
  for (let i = 0; graph && i < graph.count; i++) if (linkOnShelf(graph, i, s)) out.push(i);
  return out;
}

/** @type {WeakMap<object, Map<number, string>>} */
const KEYS = new WeakMap();
/** The letters of the rail that cite scripture, by their place on it. @param {any} underlay */
export function letterKeys(underlay) {
  if (!underlay) return new Map();
  let m = KEYS.get(underlay);
  if (!m) {
    m = new Map();
    for (let i = 0; i < underlay.count; i++) {
      const e = underlay.records[i];
      if (!m.has(underlay.votPos[i])) m.set(underlay.votPos[i], e.key || letterKeyOf(e));
    }
    KEYS.set(underlay, m);
  }
  return m;
}

/** A letter's own stretch of the Volumes, or null when it has none here.
 * @param {any} personal @param {string} letterKey @returns {Shelf | null} */
export function letterShelf(personal, letterKey) {
  for (const [pos, key] of letterKeys(personal && personal.underlay)) if (key === letterKey) return { rail: 1, lo: pos, hi: pos };
  return null;
}

/** The note that joins a letter to a passage it cites; -1 for none.
 * @param {any} underlay @param {Shelf} s @param {{ verse: number, verseEnd: number }} p */
export const noteAt = (underlay, s, p) => shelfNotes(underlay, s)
  .find((i) => underlay.versePos[i] >= p.verse && underlay.versePos[i] <= p.verseEnd) ?? -1;

/**
 * What a tap on a shelf found, for describe.js: the letter when it cites scripture; else the book
 * (its chapters the letters cite), the chapter, or the collection (its letters), each row naming
 * what is across from it.
 * @param {{ chapterIndex?: number, book?: number, segment?: number, letter?: number }} at
 * @param {any} g @param {any} personal @returns {any}
 */
export function describeShelf(at, g, personal) {
  const { votRail, underlay } = personal || {};
  const of = (/** @type {Shelf} */ shelf, /** @type {any} */ what) => Object.assign({ kind: 'shelf', shelf, rows: [] }, what);
  if (at.segment != null) {
    const seg = votRail && votRail.segments[at.segment];
    if (!seg) return null;
    const keys = letterKeys(underlay), rows = [];
    for (let i = seg.start; i < seg.start + seg.count; i++) {
      const letterKey = keys.get(i);
      if (letterKey) rows.push({ title: votRail.nodes[i].title, text: someOf(letterPassages(g, letterKey).map((p) => passageLabel(g, p.verse, p.verseEnd))), to: { kind: 'letter', letterKey } });
    }
    return of({ rail: 1, lo: seg.start, hi: seg.start + seg.count - 1 }, { title: seg.label, rows });
  }
  const chapters = [];
  g.chapters.forEach((/** @type {any} */ c, /** @type {number} */ i) => { if (c[0] === at.book) chapters.push(i); });
  const ci = chapters.length === 1 ? chapters[0] : at.chapterIndex;
  if (ci != null) {
    const [lo, hi] = chapterRange(g, ci), c = g.chapters[ci], book = g.books[c[0]];
    return of({ rail: 0, lo, hi }, { title: chapterName(book.title, c[1]), chapterIndex: ci,
      endpoint: chapterEndpoint(book, c[1], c[3]) });
  }
  if (!chapters.length) return null;
  const rows = [];
  for (const i of chapters) {
    const [lo, hi] = chapterRange(g, i);
    const names = new Set(shelfNotes(underlay, { rail: 0, lo, hi }).map((k) => votRail.nodes[underlay.votPos[k]].title));
    if (names.size) rows.push({ title: chapterName(g.books[at.book].title, g.chapters[i][1]), text: someOf([...names]), to: { kind: 'shelf', chapterIndex: i } });
  }
  return of({ rail: 0, lo: chapterRange(g, chapters[0])[0], hi: chapterRange(g, chapters[chapters.length - 1])[1] },
    { title: g.books[at.book].title, rows });
}
