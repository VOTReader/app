/* ═══════════════════════════════════════════════════════════════════════
   made-place — where the things a reader made stand in the reading order
   ═══════════════════════════════════════════════════════════════════════
   A highlight, a note and a bookmark each hold a key (utils/hl-keys.js). Of a year of them a reader remembers when, or
   where: "somewhere in Isaiah". This names the page a key is on, its shelf (the book, the volume, the study), and the
   order of two keys as they are read. It asks the reading index (utils/reading-order.js), which is there before the text
   files are, so a list never sorts itself again when a corpus lands; only two marks of one letter look into the letter.

   What stands in no order (a page the site took away) is Elsewhere, last; what he marked in his own journal is before it.
   ═══════════════════════════════════════════════════════════════════════ */
import { COLLECTIONS } from '../data/scripture-resolution.js';
import { parseReference } from '../search/ref-parser.js';
import { foldLower } from './fold-accents.js';
import { keyReadingPlace, sharedIdOf } from './hl-keys.js';
import { MATTHEW_STUDY, indexOfPlace, placeName, readingOrder, sectionOf } from './reading-order.js';

/**
 * at: the page's number in the reading order; words: "volume two letter 5", as a search compares them
 * @typedef {{ id: string, part: string, label: string }} Shelf
 * @typedef {{ at: number, shelf: Shelf, words: string }} MadePlace
 */

/** @type {MadePlace} */
const JOURNAL = { at: 1e6, shelf: { id: 'journal', part: 'journal', label: 'Your journal' }, words: 'your journal' };
/** @type {MadePlace} */
const ELSEWHERE = { at: 2e6, shelf: { id: 'elsewhere', part: 'elsewhere', label: 'Elsewhere' }, words: '' };

/** The kinds of collection an entry's key can be in, the first one first (findEntryContext's own order). @type {Record<string, string[]>} */
const KINDS = { letter: ['letter', 'holy-days'], wtlb: ['wtlb', 'blessed', 'holy-days'], blessed: ['blessed'], 'holy-days': ['holy-days'] };

/** @type {Map<string, any>} a study's own chapters by their id */
let chapters = new Map();
/** @param {string} kind @param {string} id @param {string} n @returns {any} */
function pageOf(kind, id, n) {
  if (kind === 'bible') return id === 'matthew' ? { kind: 'study', studyId: MATTHEW_STUDY, chapterId: +n } : { kind, bookId: id, chapter: +n };
  if (kind === 'study') return { kind, studyId: MATTHEW_STUDY, chapterId: +id.replace(/^matthew-/, '') };
  const own = sharedIdOf(id);   // the key says which book's Introduction
  if (own) return { kind: 'letter', col: own[1], id: own[2] };
  for (const k of KINDS[kind] || []) for (const c of COLLECTIONS) {
    const place = { kind: /** @type {const} */ ('letter'), col: c.volKey, id };
    if (c.kind === k && indexOfPlace(place) >= 0) return place;
  }
  if (!chapters.size) chapters = new Map(readingOrder().flatMap((p) => (p.kind === 'study' ? [[String(p.chapterId), p]] : [])));
  return chapters.get(id) || null;
}

/** @type {Map<string, MadePlace>} */
const known = new Map();
/** Where a key stands. @param {string} key @returns {MadePlace} */
export function madePlace(key) {
  const [kind, id, n] = String(key || '').split(':');
  if (kind === 'journal') return JOURNAL;
  const page = kind + ':' + id + (kind === 'bible' ? ':' + n : '');
  let is = known.get(page);
  if (!is) {
    const place = pageOf(kind, id || '', n), at = indexOfPlace(place), s = at < 0 ? null : sectionOf(place), name = placeName(place);
    is = s ? { at, shelf: s, words: foldLower(name.collection + ' ' + name.sub) } : ELSEWHERE;
    known.set(page, is);
  }
  return is;
}

/* Two keys of one page, as they are read. Every key ends in its block, verse or paragraph, so the parts compare one by
   one, numbers as numbers ('9' before '10', '12' before '12-s0' before '13'). A prophecy group's cards render intro, ot,
   nt, vot (ProphecyGroup.jsx), which is not alphabetical, so they compare by that. A letter's or a WTLB entry's number is
   its block's id, which an inserted block leaves out of reading order: two keys of one entry compare by where their
   blocks sit today (keyReadingPlace), and by the key only when the entry or the block is not at hand (sweep v067). */
const CARD_ORDER = ['intro', 'ot', 'nt', 'vot'];
/** The entry a key names, from the text files (data/scripture-resolution.js, a global). @param {string} id @param {string} kind */
const entryOf = (id, kind) => { const c = typeof findEntryContext === 'function' ? findEntryContext(id, kind) : null; return c ? c.entry : null; };
/** @param {string} a @param {string} b @returns {number} */
export function keyOrder(a, b) {
  const pa = a.split(':'), pb = b.split(':');
  if (pa[0] === pb[0] && pa[1] === pb[1]) {
    const qa = keyReadingPlace(a, entryOf), qb = qa && keyReadingPlace(b, entryOf);
    if (qa && qb) {
      for (let j = 0; j < qa.length && j < qb.length; j++) if (qa[j] !== qb[j]) return qa[j] - qb[j];
      return qa.length - qb.length;
    }
  }
  for (let i = 0; i < pa.length && i < pb.length; i++) {
    if (pa[i] === pb[i]) continue;
    const ca = CARD_ORDER.indexOf(pa[i]), cb = CARD_ORDER.indexOf(pb[i]);
    return ca >= 0 && cb >= 0 ? ca - cb : pa[i].localeCompare(pb[i], 'en', { numeric: true });
  }
  return pa.length - pb.length;
}
/** Two keys anywhere, as they are read. @param {string} a @param {string} b */
export const readOrder = (a, b) => madePlace(a).at - madePlace(b).at || keyOrder(a, b);

/**
 * What "isa 40", "1 cor 13:4-7" or "the beatitudes" names: whether a key is there, and the place written out ("isaiah 40") as
 * his own words say it; null for words that name no place in the Bible. A chapter's own key answers for the chapter, never
 * for a verse of it.
 * @param {string} typed @returns {{ is: (key: string) => boolean, said: string } | null}
 */
export function placeNamed(typed) {
  /** @type {any} */ let r = null;
  try { r = parseReference(typed, { corpus: 'scriptures' }); } catch (_e) { /* no tables: words only */ }
  if (!r || (r.kind !== 'ref-bible' && r.kind !== 'named-passage')) return null;
  const book = String(r.bookId).replace('-plain', ''), last = r.chapterEnd || r.chapter;
  const from = r.chapter * 1000 + (r.verseStart || 0), to = last * 1000 + (r.verseEnd || (r.verseStart && !r.chapterEnd ? r.verseStart : 999));
  return {
    said: foldLower(r.bookTitle) + ' ' + r.chapter + (r.verseStart ? ':' + r.verseStart + (r.verseEnd && r.verseEnd !== r.verseStart ? '-' + r.verseEnd : '') : ''),
    is: (key) => {
      const m = /^(?:bible|study):([^:]+?)(?:-plain)?[:-](\d+)(?::(\d+)(?:-(\d+))?)?/.exec(key);   // "3:16-18": a link's passage of three verses
      const at = m ? +m[2] * 1000 + +(m[3] || 0) : 0, end = m && m[4] ? +m[2] * 1000 + +m[4] : at;
      return !!m && m[1] === book && end >= from && at <= to;
    },
  };
}

/** The heading a group of the Bible, the Volumes and the studies has in the picker, and the choice of all of it. @type {Record<string, [string, string]>} */
const PARTS = { bible: ['The Bible', 'All of the Bible'], volumes: ['The Volumes of Truth', 'All the Volumes'], studies: ['Studies', 'All the studies'], answers: ['Answers', ''], journal: ['Journal', ''], elsewhere: ['Elsewhere', ''] };
/**
 * The shelves these places are on, in reading order, as the choices of a sheet: everywhere, then each part's own, a part
 * with more than one shelf also whole ("part:bible") while there are others. Empty when there is nothing to choose between.
 * @param {MadePlace[][]} made each thing's places: one, or a link's two ends @returns {{ id: string, label: string, meta: string, group?: string }[]}
 */
export function shelfChoices(made) {
  /** @type {Map<string, { at: number, shelf: Shelf, of: Set<number> }>} */
  const on = new Map();
  made.forEach((places, i) => places.forEach((p) => { const s = on.get(p.shelf.id) || { at: p.at, shelf: p.shelf, of: new Set() }; on.set(p.shelf.id, s); s.of.add(i); }));
  if (on.size < 2) return [];
  const rows = [...on.values()].sort((a, b) => a.at - b.at);
  const out = [{ id: '', label: 'Everywhere', meta: String(made.length) }];
  for (const part of new Set(rows.map((s) => s.shelf.part))) {
    const of = rows.filter((s) => s.shelf.part === part), [group, all] = PARTS[part];
    if (of.length > 1 && of.length < on.size) out.push(/** @type {any} */ ({ id: 'part:' + part, label: all, meta: String(new Set(of.flatMap((s) => [...s.of])).size), group }));
    for (const s of of) out.push(/** @type {any} */ ({ id: s.shelf.id, label: s.shelf.label, meta: String(s.of.size), group }));
  }
  return out;
}
/** Is one of a thing's places on the shelf (or in the part) that was picked? @param {MadePlace[]} places @param {string} picked */
export const onShelf = (places, picked) => !picked || places.some((p) => p.shelf.id === picked || 'part:' + p.shelf.part === picked);
