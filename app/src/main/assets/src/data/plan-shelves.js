/* ═══════════════════════════════════════════════════════════════════════
   plan-shelves — everything there is to read, as a plan's reader picks it
   ═══════════════════════════════════════════════════════════════════════
   Six shelves (Corbin's layout of 12-28; "obviously we want to include the
   whole corpus so it would include studies and other volume albums"): the
   Bible, the seven Volumes, the other collections, the studies, Answers and
   the Garden. A shelf holds works, a work its pages; what is chosen is a
   list of picks (plan-builder.js). A new text on the site is on its shelf
   as soon as the app has it: every list here is the app's own.

   Pure.
   ═══════════════════════════════════════════════════════════════════════ */

import { bookTitle, chapterCount, planStudies, LETTER_CHAIN, nounOf } from './plan-catalog.js';
import { OLD_TESTAMENT, NEW_TESTAMENT, wholeItems, itemId, pickItems, picksName, inOrder } from './plan-builder.js';
import { COL_BY_KEY } from './scripture-resolution.js';
import { studyUnit, GARDEN_NAME } from '../utils/reading-order.js';
import { chapterName } from '../utils/chapter-name.js';
import { readingName } from '../utils/plan-now.js';

/** @typedef {import('./plan-builder.js').Pick} Pick */
/** @typedef {{ t: Pick['t'], id: string, name: string }} Work */
/** @typedef {{ id: string, name: string, sub: string, works: Work[], sets: { name: string, works: Work[] }[], one: boolean }} Shelf  one: what is picked of it reads on as one part */

const SEVEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
const book = (/** @type {string} */ id) => ({ t: /** @type {'b'} */ ('b'), id, name: bookTitle(id) });
const col = (/** @type {string} */ id) => ({ t: /** @type {'l'} */ ('l'), id, name: COL_BY_KEY.get(id).label });
const between = (/** @type {string[]} */ ids, /** @type {string} */ a, /** @type {string} */ z) => ids.slice(ids.indexOf(a), ids.indexOf(z) + 1).map(book);

/** @type {Shelf[] | null} */
let _shelves = null;
/** @returns {Shelf[]} */
export function shelves() {
  if (_shelves) return _shelves;
  const ot = OLD_TESTAMENT.map(book), nt = NEW_TESTAMENT.map(book), volumes = SEVEN.map(col), rest = LETTER_CHAIN.filter((v) => !SEVEN.includes(v)).map(col);
  const studies = planStudies().map((s) => ({ t: /** @type {'s'} */ ('s'), id: s.id, name: s.name })), pages = (/** @type {Work} */ w) => wholeItems(w).length;
  const garden = { t: /** @type {'g'} */ ('g'), id: 'garden', name: GARDEN_NAME }, answers = col('answers');
  return (_shelves = [
    { id: 'bible', name: 'The Bible', sub: ot.length + nt.length + ' books', works: [...ot, ...nt], one: true, sets: [{ name: 'The whole Bible', works: [...ot, ...nt] }, { name: 'Old Testament', works: ot }, { name: 'New Testament', works: nt },
      { name: 'The Law', works: between(OLD_TESTAMENT, 'genesis', 'deuteronomy') }, { name: 'The Prophets', works: between(OLD_TESTAMENT, 'isaiah', 'malachi') }, { name: 'The Gospels', works: nt.slice(0, 4) }] },
    { id: 'volumes', name: 'The Volumes of Truth', sub: volumes.length + ' Volumes', works: volumes, one: true, sets: [{ name: 'All seven Volumes', works: volumes }] },
    { id: 'collections', name: 'Collections', sub: rest.length + ' collections', works: rest, one: false, sets: [] },
    { id: 'studies', name: 'Studies', sub: studies.length + ' studies', works: studies, one: false, sets: [] },
    { id: 'answers', name: answers.name, sub: pages(answers) + ' topics', works: [answers], one: false, sets: [] },
    { id: 'garden', name: GARDEN_NAME, sub: pages(garden) + ' pages', works: [garden], one: false, sets: [] },
  ]);
}
/** Every work there is. */
export const allWorks = () => shelves().flatMap((s) => s.works);
export const workKey = (/** @type {{ t: string, id: string }} */ w) => w.t + ':' + w.id;
/** @param {string} key @returns {Work | null} */
export const workOf = (key) => allWorks().find((w) => workKey(w) === key) || null;
/** What a work calls one of its pages. @param {{ t: string, id: string }} w */
export const unitOf = (w) => (w.t === 'b' ? (w.id === 'psalms' ? 'psalm' : 'chapter') : w.t === 's' ? studyUnit(w.id) : nounOf(wholeItems(/** @type {any} */ (w))));

// ── picking ──────────────────────────────────────────────────────────────

/** @param {Pick[]} picks @param {{ t: string, id: string }} w */
export const pickOf = (picks, w) => picks.find((p) => p.t === w.t && p.id === w.id);
/** How many pages of a work are picked. @param {Pick[]} picks @param {Work} w */
export const pickedIn = (picks, w) => { const p = pickOf(picks, w); return !p ? 0 : p.some ? p.some.length : wholeItems(w).length; };
/** @param {Pick[]} picks @param {Work[]} works @returns {boolean | 'some'} */
export function stateOf(picks, works) {
  const got = works.map((w) => pickOf(picks, w));
  return got.every((p) => p && !p.some) || (got.some(Boolean) ? 'some' : false);
}
/** Whole works picked, or taken out. @param {Pick[]} picks @param {Work[]} works @param {boolean} on @returns {Pick[]} */
export const setAll = (picks, works, on) => picks.filter((p) => !works.some((w) => w.t === p.t && w.id === p.id)).concat(on ? works.map((w) => ({ t: w.t, id: w.id, some: null })) : []);
/** One page picked or taken out. @param {Pick[]} picks @param {Work} w @param {number | string} id @returns {Pick[]} */
export function toggleOne(picks, w, id) {
  const all = wholeItems(w).map(itemId), p = pickOf(picks, w), had = p ? (p.some || all) : [];
  const next = had.includes(id) ? had.filter((x) => x !== id) : all.filter((x) => x === id || had.includes(x));
  return setAll(picks, [w], false).concat(next.length ? [{ t: w.t, id: w.id, some: next.length === all.length ? null : next }] : []);
}

/** The picks as parts of a plan: a shelf that reads on as one is one part, each work of the others its own. @param {Pick[]} picks @returns {{ name: string, picks: Pick[], n: number, at: null }[]} */
export function partsOf(picks) {
  return shelves().flatMap((s) => {
    const mine = inOrder(picks.filter((p) => s.works.some((w) => w.t === p.t && w.id === p.id)));
    return (s.one && mine.length ? [mine] : mine.map((p) => [p])).map((ps) => {
      const set = s.sets.find((x) => x.works.length === ps.length && stateOf(ps, x.works) === true), size = ps.reduce((n, p) => n + pickItems(p).length, 0);
      return { name: set ? (set.name === 'The whole Bible' ? s.name : set.name) : picksName(ps), picks: ps, n: Math.min(size, ps[0].t === 'b' ? 3 : ps[0].t === 'g' ? 4 : 1), at: null };
    });
  });
}
/** What a plan of these parts is called until its reader names it. @param {{ name: string, picks?: Pick[] }[]} parts */
export function nameOf(parts) {
  const all = stateOf(parts.flatMap((p) => p.picks || []), allWorks()) === true;
  return (all ? 'Everything' : parts.length < 3 ? parts.map((p) => p.name).join(' and ') : parts[0].name + ' and ' + (parts.length - 1) + ' more').slice(0, 60);
}

/** @type {{ w: Work, id: number | string, name: string, low: string }[] | null} */
let _titles = null;
const plain = (/** @type {string} */ s) => s.toLowerCase().replace(/[’‘]/g, "'").normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/**
 * What a few words find: works by name, and pages by title or as "John 3".
 * @param {string} text @returns {{ works: Work[], pages: { w: Work, id: number | string, name: string }[] }}
 */
export function findWorks(text) {
  const q = plain(text).trim().replace(/\s+/g, ' ');
  if (q.length < 2) return { works: [], pages: [] };
  if (!_titles) _titles = allWorks().filter((w) => w.t !== 'b' && w.t !== 'g').flatMap((w) => wholeItems(w).map((it) => { const { name } = readingName(it); return { w, id: itemId(it), name, low: plain(name) }; }));
  const at = /^(.*\S) (\d+)$/.exec(q), chapter = at ? allWorks().filter((w) => w.t === 'b' && (plain(w.name).startsWith(at[1]) || (w.id === 'psalms' && at[1] === 'psalm')) && +at[2] >= 1 && +at[2] <= chapterCount(w.id)) : [];
  const starts = (/** @type {{ low: string }} */ x) => (x.low.startsWith(q) ? 0 : 1);
  return {
    works: allWorks().filter((w) => plain(w.name).includes(q)).slice(0, 12),
    pages: [...chapter.map((w) => ({ w, id: Number(/** @type {any} */ (at)[2]), name: chapterName(w.name, Number(/** @type {any} */ (at)[2])) })), ..._titles.filter((x) => x.low.includes(q)).sort((a, b) => starts(a) - starts(b)).slice(0, 40)],
  };
}
