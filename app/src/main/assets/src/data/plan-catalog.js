/* ═══════════════════════════════════════════════════════════════════════
   plan-catalog — what a reading plan can hold, and the plans there are
   ═══════════════════════════════════════════════════════════════════════
   A plan reads pages of the app: chapters of the Bible, letters, study
   chapters, Answers pages. This file turns them into plan items ({ k, w },
   plan-engine.js PlanItem) and knows the ready-made plans.

   Everything here comes from the tables the build writes (reading-index.js
   through utils/reading-order.js, reading-words.js, plan-bible-words.js), so
   a plan starts, and takes in a new letter, before any text file has loaded.

   PLAN_KINDS is the start page's list (12-22: a few things, no shop; John
   for somebody who has not kept a long one yet). The plans offered before (Bible in a Year, The Gospels, Letters by date ...)
   are not offered any more, but people are reading them: OLD_PLANS keeps
   their names and says which letters each one reads whole, so a new letter
   still joins them (utils/plan-edit.js).

   Pure: no state, no storage.
   ═══════════════════════════════════════════════════════════════════════ */

import { BIBLE_BOOKS } from './canon-books.js';
import { BIBLE_CHAPTER_WORDS } from './plan-bible-words.js';
import { READING_WORDS } from './reading-words.js';
import { COL_BY_KEY, OWN_LETTER_COLS, READING_CHAIN } from './scripture-resolution.js';
import { readingOrder, readingSections, placeKey, placeName, MATTHEW_STUDY, GARDEN_NAME, studyUnit } from '../utils/reading-order.js';
import { GARDEN_TOTAL } from '../utils/garden.js';
import { psalmName } from '../utils/chapter-name.js';
import { newRun, runStatus, todayKey, startFrom } from './plan-engine.js';

/** @typedef {import('./plan-engine.js').PlanItem} PlanItem */
/** @typedef {import('./plan-engine.js').PlanTrack} PlanTrack */
/** @typedef {import('./plan-engine.js').PlanPace} PlanPace */
/** @typedef {import('./plan-engine.js').PlanRun} PlanRun */

const BOOK_INDEX = new Map(BIBLE_BOOKS.map((b, i) => [String(b[0]), i]));

/** A Bible book's title ("Genesis"); '' for an unknown id. 'matthew' (the study) is Matthew too. @param {string} bid */
export function bookTitle(bid) {
  const i = BOOK_INDEX.get(bid === 'matthew' ? 'matthew-plain' : bid);
  return i == null ? '' : String(BIBLE_BOOKS[i][1]);
}

/** A book's chapter count; 0 for an unknown id. @param {string} bid */
export const chapterCount = (bid) => { const i = BOOK_INDEX.get(bid === 'matthew' ? 'matthew-plain' : bid); return i == null ? 0 : Number(BIBLE_BOOKS[i][2]); };

/** Where a book stands in the Bible, from 0; -1 for an unknown id. @param {string} bid */
export const bookAt = (bid) => BOOK_INDEX.get(bid === 'matthew' ? 'matthew-plain' : bid) ?? -1;

/**
 * Chapters as plan items, in canonical order, from book `a` chapter `ac` through book `z` chapter `zc`
 * (zc 0 = the book's last chapter). Words from the generated NKJV table.
 * @param {string} a @param {number} ac @param {string} z @param {number} zc
 * @returns {PlanItem[]}
 */
export function bibleItems(a, ac = 1, z = a, zc = 0) {
  const i0 = BOOK_INDEX.get(a), i1 = BOOK_INDEX.get(z);
  if (i0 == null || i1 == null || i1 < i0) return [];
  const out = [];
  for (let i = i0; i <= i1; i++) {
    const bid = String(BIBLE_BOOKS[i][0]), n = Number(BIBLE_BOOKS[i][2]);
    const words = BIBLE_CHAPTER_WORDS[bid] || [];
    const first = i === i0 ? Math.max(1, ac) : 1;
    const last = i === i1 && zc > 0 ? Math.min(n, zc) : n;
    for (let c = first; c <= last; c++) out.push({ k: bid + ':' + c, w: words[c - 1] || 650 });
  }
  return out;
}

/** The items of one section of the reading order, with their words. @param {string} id @param {number[]} words @param {string} [short] @returns {PlanItem[]} */
function sectionItems(id, words, short) {
  const s = readingSections().find((x) => x.id === id);
  if (!s) return [];
  return readingOrder().slice(s.at, s.at + s.count).map((place, i) => {
    const name = placeName(place);
    /** @type {PlanItem} */ const it = { k: /** @type {string} */ (placeKey(place)), w: Math.max(1, words[i] || 1), t: name.title, s: short || name.collection };
    if (name.sub === 'Preface') it.p = 1;
    return it;
  });
}

/** A collection's preface and letters (or Answers' pages), in order; [] for one that is in no reading order. @param {string} volKey @returns {PlanItem[]} */
export function collectionItems(volKey) {
  const col = COL_BY_KEY.get(volKey);
  if (!col) return [];
  return sectionItems(volKey, volKey === 'answers' ? READING_WORDS.answers : READING_WORDS.letters[volKey] || [], col.short || col.label);
}

/** A study's chapters; the Matthew Study Bible's are items of the book 'matthew'. @param {string} id @returns {PlanItem[]} */
export function studyItems(id) {
  if (id === MATTHEW_STUDY) return bibleItems('matthew-plain').map((it) => ({ ...it, k: 'matthew:' + it.k.slice(it.k.indexOf(':') + 1) }));
  return sectionItems(id, READING_WORDS.studies[id] || []);
}

/** A picture of the Garden holds a few lines: half a minute. */
const GARDEN_WORDS = 100;
/** The Garden's pages, a picture each. @returns {PlanItem[]} */
export const gardenItems = () => Array.from({ length: GARDEN_TOTAL }, (_, i) => ({ k: 'garden:' + (i + 1), w: GARDEN_WORDS, t: 'Page ' + (i + 1), s: GARDEN_NAME }));

/** The fourteen collections of the Volumes, in the site's order. */
export const LETTER_CHAIN = READING_CHAIN;
/** The studies a plan can read, in the reading order's order: [id, name]. @returns {{ id: string, name: string }[]} */
export const planStudies = () => readingSections().filter((s) => s.part === 'studies').map((s) => ({ id: s.id, name: s.label }));

/** @param {string[]} keys @returns {PlanTrack} */
const letters = (keys) => ({ kind: 'letters', by: 'words', items: keys.flatMap(collectionItems) });
/** @param {PlanItem[]} items @returns {PlanTrack} */
const bible = (items) => ({ kind: 'bible', by: 'words', items });
/** The Bible's chapters as two lines, the Old Testament's and the New's, for some of each day. @param {PlanItem[]} items @returns {PlanTrack[]} */
export const testaments = (items) => [0, 1].map((nt) => bible(items.filter((it) => +(bookAt(it.k.slice(0, it.k.lastIndexOf(':'))) > 38) === nt)));

/**
 * The start page's plans. `pace` is where its slider begins; `line` the quiet line under the name. "Every letter" is each
 * letter once: The Holy Days gathers letters that stand in the others, and is a pick of its own (12-25).
 * @type {{ id: string, name: string, line: string, pace: PlanPace, tracks: () => PlanTrack[], letters?: boolean }[]}
 */
export const PLAN_KINDS = [
  { id: 'bible', name: 'The Bible', line: 'Genesis to Revelation', pace: { mode: 'days', n: 365 }, tracks: () => [bible(bibleItems('genesis', 1, 'revelation'))] },
  { id: 'testaments', name: 'Old and New Testament', line: 'Side by side', pace: { mode: 'days', n: 365 }, tracks: () => testaments(bibleItems('genesis', 1, 'revelation')) },
  { id: 'new-testament', name: 'New Testament', line: 'Matthew to Revelation', pace: { mode: 'days', n: 90 }, tracks: () => [bible(bibleItems('matthew-plain', 1, 'revelation'))] },
  { id: 'psalms', name: 'Psalms', line: '150 psalms', pace: { mode: 'days', n: 30 }, tracks: () => [bible(bibleItems('psalms'))] },
  { id: 'john', name: 'John', line: '21 chapters', pace: { mode: 'days', n: 21 }, tracks: () => [bible(bibleItems('john'))] },
  { id: 'volumes', name: 'The Volumes of Truth', line: 'Every letter, in order', pace: { mode: 'minutes', n: 10 }, letters: true, tracks: () => [letters(OWN_LETTER_COLS)] },
  { id: 'everything', name: 'Everything', line: 'Genesis to the last letter', pace: { mode: 'days', n: 365 },
    tracks: () => [{ kind: 'mixed', by: 'words', items: [...bibleItems('genesis', 1, 'revelation'), ...letters(OWN_LETTER_COLS).items] }] },
];

/** @param {string} id */
export const planKind = (id) => PLAN_KINDS.find((p) => p.id === id) || null;

const SEVEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
/**
 * Plans people started before 12-22, by id: their name (a run of them has none of its own) and the collections they
 * read whole ('own' = the one its items come from). @type {Record<string, { name: string, whole?: string[] | 'own' }>}
 */
const OLD_PLANS = {
  'bible-year': { name: 'Bible in a Year' }, 'new-testament': { name: 'New Testament' }, 'psalms': { name: 'Psalms' },
  'proverbs': { name: 'Proverbs in 31 days' }, 'gospels': { name: 'The Gospels' }, 'matthew-study': { name: 'Matthew Study Bible' },
  'seven-volumes': { name: 'The Seven Volumes', whole: SEVEN }, 'letters-year': { name: 'Letters in a Year', whole: LETTER_CHAIN },
  'volumes': { name: 'Every letter, in order', whole: OWN_LETTER_COLS }, 'letters-chrono': { name: 'Letters by date', whole: LETTER_CHAIN },
  'collection': { name: 'One collection', whole: 'own' }, 'blessed': { name: 'The Blessed', whole: ['blessed'] },
  'timothy': { name: 'Timothy', whole: ['timothy'] }, 'holy-days': { name: 'Holy Days', whole: ['holydays'] },
  'together-year': { name: 'Volumes and Scriptures in a year', whole: LETTER_CHAIN }, 'everything': { name: 'Everything', whole: OWN_LETTER_COLS },
};

/** The collections of short pieces the app calls entries, by read key (SrchGroup.jsx says the same). */
const ENTRIES = new Set(['wtlb-one', 'wtlb-two', 'the-blessed']);

/** What to call some titled pages together: letters, entries (Words To Live By), topics (Answers), pages (the Garden) or readings. @param {PlanItem[]} items */
export function nounOf(items) {
  const bids = new Set(items.map((it) => it.k.slice(0, it.k.lastIndexOf(':'))));
  if (bids.size === 1 && (bids.has('answers') || bids.has('garden'))) return bids.has('garden') ? 'page' : 'topic';
  if (bids.size && [...bids].every((b) => ENTRIES.has(b))) return 'entry';
  const parts = new Set([...bids].map((b) => (b === 'matthew' ? 'chapter' : b.startsWith('bible-study-') ? studyUnit(b.slice(12)) : '')));
  if (parts.size === 1 && !parts.has('')) return [...parts][0];
  return [...bids].some((b) => b === 'answers' || b === 'garden' || b === 'matthew' || b.startsWith('bible-study-')) ? 'reading' : 'letter';
}

/** A run's name: its own, else its plan's. One given before 12-27 said "Psalms 23", and letters of entries. @param {any} run */
export function runName(run) {
  if (run.name) {
    const name = psalmName(run.name);
    return / letters$/.test(name) && nounOf(run.tracks.flatMap((/** @type {PlanTrack} */ t) => t.items.filter((it) => it.t))) === 'entry' ? name.replace(/letters$/, 'entries') : name;
  }
  const old = OLD_PLANS[run.plan];
  return old ? old.name : 'Reading plan';
}

/**
 * The collections a run reads whole, so a letter added to one of them belongs in it: a ready-made plan's, or the whole
 * picks of a plan the reader chose himself (`run.whole`, kept since 12-22; an older custom plan stays as it was made).
 * @param {any} run @returns {string[]}
 */
export function wholeCollections(run) {
  if (Array.isArray(run.whole)) return run.whole.filter((/** @type {any} */ v) => COL_BY_KEY.has(v));
  const old = OLD_PLANS[run.plan];
  if (!old || !old.whole) return [];
  if (old.whole !== 'own') return old.whole;
  const item = run.tracks.flatMap((/** @type {PlanTrack} */ t) => t.items)[0];
  const bid = item ? item.k.slice(0, item.k.lastIndexOf(':')) : '';
  return LETTER_CHAIN.filter((v) => COL_BY_KEY.get(v).readKey === bid);
}

/**
 * Start a ready-made plan. `from` starts it at that letter, the ones before it left out. It counts only what is read in
 * it (Corbin 11-26 and 12-22) unless `anywhere` says otherwise.
 * @param {string} id @param {Date} now @param {{ pace?: PlanPace, from?: string, anywhere?: boolean }} [opt] @returns {PlanRun | null}
 */
export function startPlan(id, now, opt = {}) {
  const kind = planKind(id);
  if (!kind) return null;
  const tracks = opt.from ? startFrom(kind.tracks(), opt.from) : kind.tracks();
  return { ...newRun({ plan: id, name: kind.name, tracks, pace: opt.pace || kind.pace }, now), ...countChoice(!!opt.anywhere, now) };
}

/** A new plan's choice of what counts, as the run stores it. @param {boolean} anywhere @param {Date} now */
export const countChoice = (anywhere, now) => (anywhere ? { countAnywhere: true, countFrom: todayKey(now) } : { countAnywhere: false });

/** Whether a stored run is rp1's plan `p` moved: by its fixed id (its start may have moved on since), or the same plan started that day. @param {any} r @param {{ id: string, start: string }} p */
export const isMovedRp1 = (r, p) => r.id === 'rp1_' + p.id + '_' + p.start || (r.plan === p.id && r.start === p.start);

/**
 * rp1's plans (settings.readingPlans: [{ id: 'bible-year' | 'volumes', start, pace? }]) as runs. A day keeps its
 * portion (Bible by chapter count over 365 days; the Volumes at rp1's letters a day), what was already read
 * becomes ticks with no date (rp1 counted anything ever read, so the plan looks as it did), and the planned finish
 * is the old one. Plans the store already holds (same plan, same start) are skipped, so this can run twice.
 * @param {any[]} old @param {(bid: string, cid: any) => boolean} isRead
 * @param {PlanRun[]} existing @param {Date} now
 * @returns {PlanRun[]} the new runs
 */
export function migrateRp1(old, isRead, existing, now) {
  const out = [];
  for (const p of Array.isArray(old) ? old : []) {
    if (!p || typeof p.start !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.start)) continue;
    if (p.id !== 'bible-year' && p.id !== 'volumes') continue;
    if (existing.some((r) => isMovedRp1(r, p)) || out.some((r) => r.plan === p.id)) continue;
    /** @type {PlanTrack[]} */
    const tracks = [{ ...(p.id === 'bible-year' ? bible(bibleItems('genesis', 1, 'revelation')) : letters(LETTER_CHAIN)), by: 'count' }];
    const [y, m, d] = p.start.split('-').map(Number);
    const startDate = new Date(y, m - 1, d, 12);
    const pace = p.id === 'bible-year' ? { mode: 'days', n: 365 } : { mode: 'items', n: Math.max(1, Math.floor(Number(p.pace) || 1)) };
    // A fixed id: two tabs moving the same plan make the same run, which the cross-tab merge keeps once.
    const run = newRun({ id: 'rp1_' + p.id + '_' + p.start, plan: p.id, tracks, pace: /** @type {PlanPace} */ (pace) }, startDate);
    run.created = now.getTime();
    run.updated = now.getTime();
    run.from = 'rp1';
    // rp1 kept no dates for what was read, so the days before the move are unknown, never "missed".
    run.known = todayKey(now);
    for (const it of tracks[0].items) {
      const i = it.k.lastIndexOf(':');
      if (isRead(it.k.slice(0, i), it.k.slice(i + 1))) run.ticks[it.k] = '';
    }
    if (runStatus(run, now).finished) { run.status = 'finished'; run.finished = p.start; }
    out.push(run);
  }
  return out;
}
