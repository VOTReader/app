/* ═══════════════════════════════════════════════════════════════════════
   plan-builder — "Choose for yourself": picks, and what they make
   ═══════════════════════════════════════════════════════════════════════
   Corbin 10-22: "a custom reading plan where you personally select what you
   want, whether the whole bible, or a bible book or a few chapters and a few
   letters or any kind of combination".

   A PICK is one book, collection or study, whole or some of it. Picks are
   read in the order the app lists them, never in the order they were tapped
   (untick and tick Matthew again and it would have gone last). The Bible is
   one track, everything else the other, so a mix can give some of each every
   day or one after the other.

   Pure.
   ═══════════════════════════════════════════════════════════════════════ */

import { BIBLE_BOOKS } from './canon-books.js';
import { bibleItems, collectionItems, studyItems, gardenItems, bookTitle, chapterCount, bookAt, planStudies, LETTER_CHAIN, nounOf } from './plan-catalog.js';
import { COL_BY_KEY, COL_BY_READ_KEY, OWN_LETTER_COLS } from './scripture-resolution.js';
import { MATTHEW_STUDY, GARDEN_NAME } from '../utils/reading-order.js';
import { chapterName } from '../utils/chapter-name.js';

/** @typedef {import('./plan-engine.js').PlanItem} PlanItem */
/** @typedef {import('./plan-engine.js').PlanTrack} PlanTrack */
/**
 * `some` null = all of it; else the chapters (numbers) or the pages' ids.
 * @typedef {{ t: 'b' | 'l' | 's' | 'g', id: string, some: (number | string)[] | null }} Pick
 *   b a Bible book, l a collection (volKey; 'answers' too), s a study, g the Garden
 */

const NT_FROM = bookAt('matthew-plain');
export const OLD_TESTAMENT = BIBLE_BOOKS.slice(0, NT_FROM).map((b) => String(b[0]));
export const NEW_TESTAMENT = BIBLE_BOOKS.slice(NT_FROM).map((b) => String(b[0]));

/** The pages a book, a collection or a study has. @param {{ t: string, id: string }} p @returns {PlanItem[]} */
export function wholeItems(p) {
  return p.t === 'b' ? bibleItems(p.id) : p.t === 's' ? studyItems(p.id) : p.t === 'g' ? gardenItems() : collectionItems(p.id);
}
/** An item's own id inside its pick: a chapter's number, a letter's id. @param {PlanItem} it */
export const itemId = (it) => { const c = it.k.slice(it.k.lastIndexOf(':') + 1); return it.t ? c : Number(c); };

/** The items one pick stands for. @param {Pick} p @returns {PlanItem[]} */
export function pickItems(p) {
  const all = wholeItems(p);
  if (!p.some) return all;
  const want = new Set(p.some.map(String));
  return all.filter((it) => want.has(String(itemId(it))));
}

/** Where a pick stands in the app's own lists. @param {Pick} p */
function rank(p) {
  if (p.t === 'b') return bookAt(p.id);
  if (p.t === 'l') return 100 + (p.id === 'answers' ? 900 : LETTER_CHAIN.indexOf(p.id));
  if (p.t === 'g') return 2000;
  return 500 + planStudies().findIndex((s) => s.id === p.id);
}
/** The picks as they are read. @param {Pick[]} picks */
export const inOrder = (picks) => picks.slice().sort((a, b) => rank(a) - rank(b));

/** "1-11", "1, 3, 5-7". @param {number[]} ch */
export function chapterRanges(ch) {
  const s = [...new Set(ch)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(i === j ? String(s[i]) : s[i] + '-' + s[j]);
    i = j;
  }
  return out.join(', ');
}

/** "a, b and c". @param {string[]} parts */
export const listOf = (parts) => (parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]);

/**
 * What the picks are, in a few words: the plan's name and the line under Choose for yourself. "The Bible", "New
 * Testament", "Genesis to Deuteronomy", "Genesis 1-11 and John", "Genesis, John and 2 letters", "Volume Two and 3 more".
 * @param {Pick[]} picks
 */
export function picksName(picks) {
  const list = inOrder(picks).filter((p) => pickItems(p).length);
  /** @type {string[]} */ const parts = [];
  const whole = new Set(list.filter((p) => p.t === 'b' && !p.some).map((p) => p.id));
  /** @type {Set<string>} */ const said = new Set();
  const group = (/** @type {string} */ name, /** @type {string[]} */ books) => { if (books.every((b) => whole.has(b) && !said.has(b))) { parts.push(name); books.forEach((b) => said.add(b)); } };
  group('The Bible', OLD_TESTAMENT.concat(NEW_TESTAMENT));
  group('Old Testament', OLD_TESTAMENT);
  const books = list.filter((p) => p.t === 'b');
  for (let i = 0; i < books.length; i++) {
    const p = books[i];
    if (p.id === NEW_TESTAMENT[0]) group('New Testament', NEW_TESTAMENT);
    if (said.has(p.id)) continue;
    let j = i;
    while (!p.some && j + 1 < books.length && !books[j + 1].some && bookAt(books[j + 1].id) === bookAt(books[j].id) + 1 && !said.has(books[j + 1].id)) j++;
    if (j - i >= 2) { parts.push(bookTitle(p.id) + ' to ' + bookTitle(books[j].id)); i = j; continue; }
    parts.push(p.some ? chapterName(bookTitle(p.id), chapterRanges(p.some.map(Number))) : bookTitle(p.id));
  }
  const rest = list.filter((p) => p.t !== 'b');
  if (OWN_LETTER_COLS.every((v) => rest.some((p) => p.t === 'l' && p.id === v && !p.some))) { parts.push('The Volumes of Truth'); for (const v of LETTER_CHAIN) said.add(v); }
  /** @type {PlanItem[]} */ const loose = [];
  for (const p of rest) {
    if (p.t === 'l' && said.has(p.id)) continue;
    if (p.some && p.t !== 'g') loose.push(...pickItems(p)); else parts.push(p.t === 'g' ? GARDEN_NAME : p.t === 'l' ? COL_BY_KEY.get(p.id).label : (planStudies().find((s) => s.id === p.id) || { name: '' }).name);
  }
  if (loose.length === 1) parts.push(String(loose[0].t || 'Matthew ' + itemId(loose[0]))); else if (loose.length) parts.push(loose.length + ' ' + (nounOf(loose) === 'entry' ? 'entries' : rest.every((p) => p.t === 'l' && p.id !== 'answers') ? 'letters' : 'readings'));
  return parts.length > 3 ? parts[0] + ', ' + parts[1] + ' and ' + (parts.length - 2) + ' more' : listOf(parts);
}

/**
 * The picks as a plan's tracks: the Bible, and everything else; one after the other when `serial`.
 * @param {Pick[]} picks @returns {PlanTrack[]}
 */
export function picksTracks(picks) {
  const list = inOrder(picks);
  const b = list.filter((p) => p.t === 'b').flatMap(pickItems), l = list.filter((p) => p.t !== 'b').flatMap(pickItems);
  /** @type {PlanTrack[]} */ const out = [];
  if (b.length) out.push({ kind: 'bible', by: 'words', items: b });
  if (l.length) out.push({ kind: 'letters', by: 'words', items: l });
  return out;
}

/** The collections picked whole: a letter added to one of them later joins the plan. @param {Pick[]} picks */
export const picksWhole = (picks) => picks.filter((p) => p.t === 'l' && !p.some).map((p) => p.id);

/**
 * What a run reads, as picks ("What you read" on its page): a book or collection it holds all of is a whole pick.
 * @param {import('./plan-engine.js').PlanRun} run @returns {Pick[]}
 */
export function picksOfRun(run) {
  /** @type {Map<string, Pick>} */ const at = new Map();
  for (const tr of run.tracks || []) for (const it of tr.items || []) {
    const bid = it.k.slice(0, it.k.lastIndexOf(':'));
    const col = COL_BY_READ_KEY.get(bid);
    /** @type {[Pick['t'], string]} */
    const [t, id] = bid === 'garden' ? ['g', bid] : bid === 'matthew' ? ['s', MATTHEW_STUDY] : bid.startsWith('bible-study-') ? ['s', bid.slice(12)] : col ? ['l', col.volKey] : ['b', bid];
    const key = t + ':' + id;
    let p = at.get(key);
    if (!p) { p = { t, id, some: [] }; at.set(key, p); }
    /** @type {any[]} */ (p.some).push(itemId(it));
  }
  const out = [...at.values()].filter((p) => (p.t === 'b' ? chapterCount(p.id) > 0 : wholeItems(p).length > 0));
  for (const p of out) if (p.some && new Set(p.some).size >= wholeItems(p).length) p.some = null;
  return inOrder(out);
}
