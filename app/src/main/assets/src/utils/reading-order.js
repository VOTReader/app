/* ═══════════════════════════════════════════════════════════════════════
   reading-order — every page there is to read, in the one order it is read
   ═══════════════════════════════════════════════════════════════════════
   Start at Genesis 1, press Next until there is no Next, and you have read
   everything in the app. This file is that order, and the only place that
   says what comes before or after a page.

   Nothing in it is a list of pages. The Bible is its table of books; the rest
   is data/reading-index.js, which the build writes from the data files
   (tools/gen-reading-index.mjs). A letter added to its data file, or a
   collection added to the registry, is in the order with no other edit.

   THE ORDER (Corbin 2026-12-21: "someone could start at Genesis and then go all the way to the end"):
     the Bible, then the site's own order. Every index page of
     thevolumesoftruth.com ends in "Proceed to ...", and those links are one
     unbroken line: Volumes One to Seven, The Lord's Rebuke, Words To Live By
     One and Two, The Blessed, the Little Flock, Timothy, The Holy Days, A
     Return to The Garden, the Bible/Letter Studies (in their page's order,
     the Matthew Study Bible last), then AnswersOnlyGodCanGive.com.
     The Garden is one page of the line, its door (lead, 2026-12-22): 209
     pictures from the internet are not something to press Next through, and
     offline they are a wall. They stand behind the door, full screen, each
     with its own neighbours: Back or out past the first is the door, out past
     the last is the page after the door.

   A PLACE is one page a reader can be on (D:/Swarm/lanes/vot-overhaul/CONTRACT.md):
     { kind: 'bible',  bookId, chapter }       Matthew in the Bible is 'matthew-plain'
     { kind: 'letter', col, id }               col = volKey; prefaces and Answers topics included
     { kind: 'study',  studyId, chapterId }    'matthew-study' with a chapter NUMBER is the Matthew Study Bible
     { kind: 'garden-door' }                   the Garden's one page in the order
     { kind: 'garden', page }                  a picture behind the door; in no order
     { kind: 'plan-end', runId, day }          a page plans put after a day's last reading; in no order
     { kind: 'plan-garden', page }             a picture of the Garden as a page a plan turns to; in no order

   It answers the same before and after the text files load, so a next page
   has its name on the first frame. It never touches the text.

   Pure: no React, no storage, no globals. The order is built once, on first
   use, from constant data.
   ═══════════════════════════════════════════════════════════════════════ */

import { BIBLE_BOOKS } from '../data/canon-books.js';
import { READING_INDEX } from '../data/reading-index.js';
import { COL_BY_KEY, COL_BY_LETTER_SC, COL_BY_READ_KEY, READING_CHAIN, _boundaryShort } from '../data/scripture-resolution.js';
import { GARDEN_TOTAL } from './garden.js';
import { itemNoun, itemNumber } from './item-noun.js';
import { chapterTitleParts, studyTitleParts, prefaceWord } from './study-titles.js';
import { titleSlug } from './title-slug.js';
import { chapterName } from './chapter-name.js';

/**
 * @typedef {{ kind: 'bible', bookId: string, chapter: number }} BiblePlace
 * @typedef {{ kind: 'letter', col: string, id: string }} LetterPlace
 * @typedef {{ kind: 'study', studyId: string, chapterId: string | number }} StudyPlace
 * @typedef {{ kind: 'garden-door' }} GardenDoorPlace
 * @typedef {{ kind: 'garden', page: number }} GardenPlace
 * @typedef {{ kind: 'plan-end', runId: string, day: number }} PlanEndPlace
 * @typedef {{ kind: 'plan-garden', page: number }} PlanGardenPlace
 * @typedef {BiblePlace | LetterPlace | StudyPlace | GardenDoorPlace | GardenPlace | PlanEndPlace | PlanGardenPlace} Place
 *
 * The app's nav fields for a page (use-tabs.js Tab).
 * @typedef {{ screen: string, bookId: string | null, chapterNum: number | null, letterId: string | null,
 *   studyId: string | null, studyChapterId: string | null, gardenPage: number | null }} PlaceNav
 *
 * A run of the order that belongs together: a book of the Bible, a collection, a study, the Garden.
 *   part: which shelf it stands on; at: its first page's index in readingOrder(); count: its pages
 * @typedef {{ id: string, part: 'bible' | 'volumes' | 'garden' | 'studies' | 'answers', label: string, at: number, count: number }} ReadingSection
 */

/** The Matthew Study Bible's id among the studies (use-bible-studies.js), and its read key and book id in the app. */
export const MATTHEW_STUDY = 'matthew-study';
const MATTHEW = 'matthew';
const ANSWERS = 'answers';
export const GARDEN_NAME = 'A Return to The Garden';
/** The Garden's page in the order; its pictures are behind it. @type {GardenDoorPlace} */
export const GARDEN_DOOR = Object.freeze({ kind: 'garden-door' });
/** A study's read key is this and its id (use-bible-studies.js studyReadKey). */
const STUDY_READ = 'bible-study-';

const BOOKS = new Map(BIBLE_BOOKS.map((b) => [String(b[0]), { title: String(b[1]), chapters: Number(b[2]) }]));

/** The studies in the order their page had before both overhauls (Corbin 12-22: "I want the studies listed in order how they
 *  were"), the Matthew Study Bible second. A new one, not named here yet, comes after them. */
const STUDY_ORDER = ['more-than-a-man', MATTHEW_STUDY, 'purity', 'state-of-the-dead', 'grace-and-the-law', 'lamb-of-god', 'trinity-exposed', 'odds-chart'];

/** A study's row in the index: [id, title, first number, in parts, chapters]. @param {string} id */
const studyRow = (id) => READING_INDEX.studies.find((s) => s[0] === id);

/** The studies in that order: every list of them, and what plays after one. @param {any[]} studies @returns {any[]} */
export function inReadingOrder(studies) {
  const order = readingSections().map((s) => s.id);
  const at = (/** @type {any} */ s) => { const i = order.indexOf(s.id); return i < 0 ? order.length : i; };
  return studies.slice().sort((a, b) => at(a) - at(b));
}

/** An index row as { id, title }. @param {any} row */
const pageOf = (row) => (Array.isArray(row) ? { id: String(row[1]), title: String(row[0]) } : { id: titleSlug(row), title: String(row) });

/** @typedef {{ place: Place, title: string, num: number | null }} Page  num: its number in its own collection (0 = the preface) */

/** Every section with its pages, in reading order. @param {typeof READING_INDEX} index */
function build(index) {
  /** @type {{ section: ReadingSection, pages: Page[] }[]} */
  const out = [];
  let at = 0;
  /** @param {string} id @param {ReadingSection['part']} part @param {string} label @param {Page[]} pages */
  const add = (id, part, label, pages) => {
    pages.forEach((p) => Object.freeze(p.place));
    out.push({ section: Object.freeze({ id, part, label, at, count: pages.length }), pages });
    at += pages.length;
  };
  /** @param {string} volKey @param {any[]} rows @param {boolean} prefaced @returns {Page[]} */
  const letters = (volKey, rows, prefaced) => rows.map((r, i) => {
    const p = pageOf(r);
    return { place: { kind: 'letter', col: volKey, id: p.id }, title: p.title, num: prefaced ? i : i + 1 };
  });
  for (const [bookId, b] of BOOKS) {
    add(bookId, 'bible', b.title, Array.from({ length: b.chapters }, (_, i) => ({
      place: { kind: 'bible', bookId, chapter: i + 1 }, title: chapterName(b.title, i + 1), num: i + 1 })));
  }
  for (const volKey of READING_CHAIN) {
    add(volKey, 'volumes', COL_BY_KEY.get(volKey).label, letters(volKey, index.letters[volKey] || [], index.prefaced.includes(volKey)));
  }
  add('garden', 'garden', GARDEN_NAME, [{ place: GARDEN_DOOR, title: GARDEN_NAME, num: null }]);
  const matthew = BOOKS.get('matthew-plain');
  for (const id of new Set([...STUDY_ORDER, ...index.studies.map((s) => s[0])])) {
    if (id === MATTHEW_STUDY) {
      add(id, 'studies', 'Matthew Study Bible', Array.from({ length: matthew ? matthew.chapters : 0 }, (_, i) => ({
        place: { kind: 'study', studyId: id, chapterId: i + 1 }, title: 'Matthew ' + (i + 1), num: i + 1 })));
      continue;
    }
    const study = index.studies.find((s) => s[0] === id);
    if (!study) continue;
    const [, title, first, , chapters] = study;
    add(id, 'studies', studyTitleParts(title).head, chapters.map((/** @type {any} */ row, /** @type {number} */ i) => {
      const num = first + i;
      const [name, own] = Array.isArray(row) ? row : [row, id + '-ch' + num];
      return { place: { kind: 'study', studyId: id, chapterId: own }, title: name, num };
    }));
  }
  add(ANSWERS, 'answers', COL_BY_KEY.get(ANSWERS).label, letters(ANSWERS, index.answers, true));
  return out;
}

/**
 * The order an index gives: its sections, its places, and where each stands. The app reads the one below; a test hands in
 * an index with one more letter in it.
 * @param {typeof READING_INDEX} index
 * @returns {{ sections: ReadingSection[], order: Place[], pages: Page[], at: Map<string, number> }}
 */
export function orderFrom(index) {
  const parts = build(index);
  const pages = parts.flatMap((p) => p.pages);
  return {
    sections: parts.map((p) => p.section),
    order: pages.map((p) => p.place),
    pages,
    at: new Map(pages.map((p, i) => [/** @type {string} */ (placeKey(p.place)), i])),
  };
}

/** @type {ReturnType<typeof orderFrom> | null} */
let _built = null;
const built = () => _built || (_built = orderFrom(READING_INDEX));

/** Every Answers topic's title by its id, before the topics themselves have loaded. @returns {Record<string, string>} */
export function answersTitles() {
  return Object.fromEntries(READING_INDEX.answers.map((r) => { const p = pageOf(r); return [p.id, p.title]; }));
}

/**
 * Every page in reading order, Genesis 1 to the last page of Answers. The same frozen places every time, so they can be
 * compared with === and used as they are. Do not change the array: slice it.
 * @returns {Place[]}
 */
export function readingOrder() { return built().order; }

/** The order's sections, each with where it starts and how long it is. @returns {ReadingSection[]} */
export function readingSections() { return built().sections; }

/** The section a page stands in, or null for a page in no order. @param {Place | null} place @returns {ReadingSection | null} */
export function sectionOf(place) {
  const i = indexOfPlace(place && place.kind === 'garden' ? GARDEN_DOOR : place);
  if (i < 0) return null;
  return built().sections.find((s) => i >= s.at && i < s.at + s.count) || null;
}

/** Where a page stands in the order, or -1 (a picture of the Garden, a plan's own page, a page that is gone). @param {Place | null} place */
export function indexOfPlace(place) {
  const k = placeKey(place);
  const i = k ? built().at.get(k) : undefined;
  return i === undefined ? -1 : i;
}

/** @param {Place | null} place @param {1 | -1} by @returns {Place | null} */
function step(place, by) {
  if (place && place.kind === 'garden') {
    const page = place.page + by;
    if (page >= 1 && page <= GARDEN_TOTAL) return { kind: 'garden', page };
    return by > 0 ? step(GARDEN_DOOR, 1) : GARDEN_DOOR;
  }
  const i = indexOfPlace(place);
  return i < 0 ? null : built().order[i + by] || null;
}

/** The page after this one; null at the last page of all, and for a page in no order. @param {Place | null} place */
export function nextPlace(place) { return step(place, 1); }

/** The page before this one; null at Genesis 1, and for a page in no order. @param {Place | null} place */
export function prevPlace(place) { return step(place, -1); }

/** What a page's own collection counts it as: "letter", "entry", "chapter", "part", "topic". @param {Place} p */
export function unitOf(p) {
  if (p.kind === 'letter') return p.col === ANSWERS ? 'topic' : itemNoun(COL_BY_KEY.get(p.col), 1);
  return p.kind === 'study' ? studyUnit(p.studyId) : p.kind === 'bible' ? 'chapter' : 'page';
}

/** What a study calls its pages: "part", or "chapter" where it has parts of its own (and in the Matthew Study Bible). @param {string} id */
export function studyUnit(id) { const s = studyRow(id); return s && !s[3] ? 'part' : 'chapter'; }

/** What the page a recording reads is called, for "Open the letter" and its like. @param {string} key  "one:<id>", "study:<chapterId>", "bible-kjv:genesis" */
export function pageWord(key) {
  const at = key.indexOf(':'), vol = key.slice(0, at), id = key.slice(at + 1);
  if (vol !== 'study') return vol.startsWith('bible-') ? 'chapter' : itemNoun(COL_BY_KEY.get(vol), 1);
  const p = built().order.find((x) => x.kind === 'study' && x.chapterId === id);
  return p ? unitOf(p) : 'chapter';
}

/** The book, collection or study a page belongs to. @param {Place} p */
const shelfOf = (p) => (p.kind === 'bible' ? p.bookId : p.kind === 'letter' ? p.col : p.kind === 'study' ? p.studyId : p.kind);

/**
 * What the card that leads from one page to another says.
 *   label  "Next chapter", "Previous letter", "Next \xB7 Section Two" while the page stays in its book or collection;
 *          "Next book", "Next study" between two of a kind; else where it goes: "Next \xB7 Volume Two"
 *   title  the page's name; a study entered from outside it goes by the study's own name
 * The way is told, not worked out, so a list with its own order (a plan's day) says it right too.
 * @param {'prev' | 'next'} way @param {Place} from @param {Place} to @returns {{ label: string, title: string }}
 */
export function endName(way, from, to) {
  const word = way === 'next' ? 'Next' : 'Previous';
  const name = placeName(to);
  if (from.kind === to.kind && shelfOf(from) === shelfOf(to)) {
    const over = to.kind === 'study' && !/^(Preface|(Part|Chapter) \d+)$/.test(name.sub) ? name.sub : '';
    return { label: over ? word + ' \xB7 ' + over : word + ' ' + unitOf(to), title: name.title };
  }
  if (from.kind === 'bible' && to.kind === 'bible') return { label: word + ' book', title: name.title };
  if (to.kind === 'study') return { label: word + ' study', title: name.collection };
  const where = to.kind === 'letter' ? (to.col === ANSWERS ? 'Answers' : _boundaryShort(from.kind === 'letter' ? COL_BY_KEY.get(from.col) : null, COL_BY_KEY.get(to.col)))
    : to.kind === 'bible' ? name.collection : '';
  return { label: where && !name.title.startsWith(where) ? word + ' \xB7 ' + where : word, title: name.title };
}

/**
 * The read record's name for a page, as isRead, markRead and a plan item have it: { bid, cid }. Null for a page nothing
 * records (the Garden, a plan's own page).
 * @param {Place | null} place @returns {{ bid: string, cid: string | number } | null}
 */
export function readRefOf(place) {
  if (!place) return null;
  if (place.kind === 'bible') return { bid: place.bookId, cid: place.chapter };
  if (place.kind === 'letter') { const c = COL_BY_KEY.get(place.col); return c ? { bid: c.readKey, cid: place.id } : null; }
  if (place.kind === 'study') return { bid: place.studyId === MATTHEW_STUDY ? MATTHEW : STUDY_READ + place.studyId, cid: place.chapterId };
  return null;
}

/**
 * A page's one name as a string: "genesis:17", "volume-one:chosen-by-god", "bible-study-purity:purity-ch1", "matthew:5"
 * (the study), "garden-door", "garden:12". For a page that can be read it is the read record's own key (without its "v1:") and a plan
 * item's `k`, so the three never need translating. It is NOT the key a scroll place is saved under: that one goes by
 * names of its own (utils/scroll-key.js).
 * @param {Place | null} place @returns {string | null}
 */
export function placeKey(place) {
  if (!place) return null;
  if (place.kind === 'garden-door') return place.kind;
  if (place.kind === 'garden' || place.kind === 'plan-garden') return place.kind + ':' + place.page;
  if (place.kind === 'plan-end') return 'plan-end:' + place.runId + ':' + place.day;
  const r = readRefOf(place);
  return r ? r.bid + ':' + r.cid : null;
}

/** @type {Map<string, string> | null} */
let _twins = null;
/**
 * The letters The Holy Days gathers from the other collections, by placeKey, each to its other place and back:
 * 'holy-days:unleavened' and 'volume-three:unleavened'. The two have one title (reading-order.test.js holds this to the
 * graph's own pairs; of two letters named "Devotion" it is the later).
 * @returns {Map<string, string>}
 */
export function twinKeys() {
  if (_twins) return _twins;
  const own = new Map(), twins = new Map();
  for (const { place, title } of built().pages) {
    if (place.kind !== 'letter' || place.col === ANSWERS) continue;
    const key = placeKey(place), twin = place.col === 'holydays' && own.get(title);
    if (twin) twins.set(key, twin).set(twin, key); else own.set(title, key);
  }
  return (_twins = twins);
}

/** The page a key names (placeKey's inverse, for a plan item or a read mark), or null when it names none. @param {string | null} key @returns {Place | null} */
export function placeOfKey(key) {
  const s = String(key || '');
  if (s === GARDEN_DOOR.kind) return GARDEN_DOOR;
  const i = s.indexOf(':');
  if (i < 1 || i === s.length - 1) return null;
  const bid = s.slice(0, i), cid = s.slice(i + 1);
  if (bid === 'plan-end') { const j = cid.lastIndexOf(':'); return j > 0 ? { kind: 'plan-end', runId: cid.slice(0, j), day: Number(cid.slice(j + 1)) } : null; }
  if (bid === 'garden' || bid === 'plan-garden') return { kind: bid, page: Number(cid) };
  if (bid === MATTHEW) return { kind: 'study', studyId: MATTHEW_STUDY, chapterId: Number(cid) };
  if (BOOKS.has(bid)) return { kind: 'bible', bookId: bid, chapter: Number(cid) };
  if (bid.startsWith(STUDY_READ)) return { kind: 'study', studyId: bid.slice(STUDY_READ.length), chapterId: cid };
  const c = COL_BY_READ_KEY.get(bid);
  return c ? { kind: 'letter', col: c.volKey, id: cid } : null;
}

/**
 * The page the app's nav fields show, or null when the screen is not a reading page.
 * @param {{ screen?: string | null, bookId?: string | null, chapterNum?: number | null, letterId?: string | null,
 *   studyId?: string | null, studyChapterId?: string | null, gardenPage?: number | null } | null} nav
 * @returns {Place | null}
 */
export function placeOfNav(nav) {
  if (!nav || !nav.screen) return null;
  if (nav.screen === 'bible-ch') return nav.bookId && nav.chapterNum ? { kind: 'bible', bookId: nav.bookId, chapter: Number(nav.chapterNum) } : null;
  if (nav.screen === 'matthew-ch') return nav.chapterNum ? { kind: 'study', studyId: MATTHEW_STUDY, chapterId: Number(nav.chapterNum) } : null;
  if (nav.screen === 'bible-study-chapter') return nav.studyId && nav.studyChapterId ? { kind: 'study', studyId: nav.studyId, chapterId: nav.studyChapterId } : null;
  if (nav.screen === 'garden-door') return GARDEN_DOOR;
  if (nav.screen === 'garden-view') return { kind: 'garden', page: Number(nav.gardenPage) || 1 };
  const c = COL_BY_LETTER_SC.get(nav.screen);
  return c && nav.letterId ? { kind: 'letter', col: c.volKey, id: nav.letterId } : null;
}

/** The nav fields that open a page (every field, so none is left over from the page before), or null. @param {Place | null} place @returns {PlaceNav | null} */
export function navOfPlace(place) {
  /** @type {PlaceNav} */
  const none = { screen: '', bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, gardenPage: null };
  if (!place) return null;
  if (place.kind === 'bible') return { ...none, screen: 'bible-ch', bookId: place.bookId, chapterNum: place.chapter };
  if (place.kind === 'garden-door') return { ...none, screen: 'garden-door' };
  if (place.kind === 'garden') return { ...none, screen: 'garden-view', gardenPage: place.page };
  if (place.kind === 'letter') { const c = COL_BY_KEY.get(place.col); return c ? { ...none, screen: c.letterScreen, letterId: place.id } : null; }
  if (place.kind === 'study') {
    return place.studyId === MATTHEW_STUDY
      ? { ...none, screen: 'matthew-ch', bookId: MATTHEW, chapterNum: Number(place.chapterId) }
      : { ...none, screen: 'bible-study-chapter', studyId: place.studyId, studyChapterId: String(place.chapterId) };
  }
  return null;   // a plan's own page has no screen here: its owner opens it
}

/**
 * Which text file a page is written in, so it can be fetched before the page is needed: 'bible', 'letters', 'studies',
 * 'matthew' or 'answers'; null for a page that needs none (the Garden, a plan's own page).
 * @param {Place | null} place
 */
export function textOfPlace(place) {
  if (!place) return null;
  if (place.kind === 'bible') return 'bible';
  if (place.kind === 'letter') return place.col === ANSWERS ? 'answers' : 'letters';
  if (place.kind === 'study') return place.studyId === MATTHEW_STUDY ? 'matthew' : 'studies';
  return null;
}

/**
 * A page's name in the words the app uses.
 *   title       "Genesis 17", "The Wide Path", "YahuShua The Messiah, God With Us", "A Return to The Garden"
 *   sub         where it stands in its collection: "Chapter 17", "Letter 1", "Preface", "Entry 31", "Section One", "Page 12 of 209";
 *               '' for an Answers topic, whose number means nothing to a reader
 *   collection  "The Bible", "Volume Two", "Matthew Study Bible", "The Garden", "Answers Only God Can Give"
 * `collection + ' · ' + sub` is the quiet line under a title ("Volume Seven · Letter 62"); a chapter's title has said its
 * number already, so there the line is the collection alone. A page that is not in the order (gone from the site, or Hidden
 * Manna) gets its collection's name and an empty title, never a made-up one.
 * @param {Place | null} place @returns {{ title: string, sub: string, collection: string }}
 */
export function placeName(place) {
  const none = { title: '', sub: '', collection: '' };
  if (!place || place.kind === 'plan-end') return none;
  const i = indexOfPlace(place);
  const page = i < 0 ? null : built().pages[i];
  if (place.kind === 'bible') return { title: page ? page.title : '', sub: 'Chapter ' + place.chapter, collection: 'The Bible' };
  if (place.kind === 'garden-door') return { title: GARDEN_NAME, sub: '', collection: 'The Garden' };
  if (place.kind === 'plan-garden') return { title: 'Page ' + place.page, sub: '', collection: GARDEN_NAME };
  if (place.kind === 'garden') return { title: GARDEN_NAME, sub: 'Page ' + place.page + ' of ' + GARDEN_TOTAL, collection: 'The Garden' };
  if (place.kind === 'letter') {
    const c = COL_BY_KEY.get(place.col);
    const collection = c ? c.label : '';
    if (!page) return { ...none, collection };
    return { title: page.title, sub: page.num === 0 && place.col !== ANSWERS ? 'Preface' : itemNumber(c, page.num) || '', collection };
  }
  if (place.studyId === MATTHEW_STUDY) return { title: page ? page.title : '', sub: 'Chapter ' + place.chapterId, collection: 'Matthew Study Bible' };
  const study = studyRow(place.studyId);
  if (!study || !page) return { ...none, collection: study ? studyTitleParts(study[1]).head : '' };
  const whole = studyTitleParts(study[1]);
  // A one-page study is its own only chapter, titled as the study is: the name is the rest of the title.
  if (page.title === study[1]) return { title: whole.tail || whole.head, sub: '', collection: whole.head };
  const { over, name } = chapterTitleParts(page.title, whole.head);
  const sub = over || (page.num === 0 ? prefaceWord(name) : (study[3] ? 'Chapter ' : 'Part ') + page.num);
  return { title: name, sub: sub === name ? '' : sub, collection: whole.head };
}

/** The titles a study's page has in its own file, whole, as its recording is called: { title, study }. @param {Extract<Place, { kind: 'study' }>} place */
export function studyTitles(place) {
  const i = indexOfPlace(place), row = studyRow(place.studyId);
  return { title: i < 0 ? '' : built().pages[i].title, study: row ? row[1] : '' };
}

/** The names of a letter The Holy Days gathers where it belongs, in its Volume; all '' for one that is only in The Holy Days.
    @param {string | false} id  its id in The Holy Days: "devotion" is another text's in Words To Live By, so false for any other page */
export const gatheredFrom = (id) => placeName(placeOfKey(twinKeys().get('holy-days:' + id) || ''));
