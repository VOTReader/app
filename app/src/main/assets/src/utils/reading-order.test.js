// @ts-nocheck
/* reading-order — THE GATE: every chapter, letter, entry, study chapter, Garden page and Answers topic in the app is
   reached by pressing Next from Genesis 1, and by pressing Previous from the last page.

   It reads the data files as they are, never a number typed here, so a letter added to a file (or a collection added to
   the registry) is asked for by this test the moment it exists. When it fails, a page is in the app that no reader
   going straight through would ever see: run `npm run build` first (it rewrites data/reading-index.js); if it still
   fails, the page's data is unsound (no id, a repeated id, a wrong num) and the message names it.
   Hidden Manna is the one exception, by name: NOT_IN_READING_ORDER. */
import { describe, it, expect } from 'vitest';
import {
  readingOrder, readingSections, orderFrom, nextPlace, prevPlace, indexOfPlace, sectionOf, placeKey, placeOfKey, samePlace,
  placeOfNav, navOfPlace, placeName, readRefOf, scrollKeyOfPlace, textOfPlace, endName, MATTHEW_STUDY, GARDEN_DOOR,
} from './reading-order.js';
import { COLLECTIONS, COL_BY_LETTER_SC, READING_CHAIN, NOT_IN_READING_ORDER } from '../data/scripture-resolution.js';
import { READING_INDEX } from '../data/reading-index.js';
import { GARDEN_TOTAL } from './garden.js';
import { getScrollKey } from './scroll-key.js';
import { buildIndex, loadGlobals, NAMES } from '../../../../../../tools/gen-reading-index.mjs';

const g = loadGlobals([...new Set([...NAMES, 'BOOKS', 'MATTHEW_PLAIN', 'MATTHEW', ...COLLECTIONS.flatMap((c) => [c.globalName, c.prefaceGlobal]).filter(Boolean)])]);
const order = readingOrder();
const keys = order.map(placeKey);
const has = new Set(keys);

/** Every page the data files hold, as its key and the words that name it, except the collections named in NOT_IN_READING_ORDER.
    The Garden is its door: the pictures behind it are asked for below. */
function everyPage() {
  const out = [];
  for (const [id, book] of Object.entries({ ...g.BOOKS, 'matthew-plain': g.MATTHEW_PLAIN })) {
    for (const c of book.chapters) out.push([id + ':' + c.num, book.title + ' ' + c.num]);
  }
  for (const col of COLLECTIONS) {
    if (col.volKey in NOT_IN_READING_ORDER) continue;
    const preface = col.prefaceGlobal ? g[col.prefaceGlobal] : null;
    for (const l of (preface ? [preface] : []).concat(g[col.globalName])) out.push([col.readKey + ':' + l.id, l.title]);
  }
  out.push(['garden-door', 'A Return to The Garden']);
  for (const s of g.BIBLE_STUDIES) for (const c of s.chapters) out.push(['bible-study-' + s.slug + ':' + c.id, null]);
  for (const c of g.MATTHEW.chapters) out.push(['matthew:' + c.num, 'Matthew ' + c.num]);
  return out;
}
const PAGES = everyPage();

describe('the gate: nothing in the app is outside the order', () => {
  it('Next from Genesis 1 visits every page there is, once, and stops at the last', () => {
    const seen = [];
    for (let p = placeOfKey('genesis:1'); p; p = nextPlace(p)) {
      seen.push(placeKey(p));
      if (seen.length > PAGES.length + 5) break;   // a loop
    }
    const visited = new Set(seen);
    const missed = PAGES.filter(([k]) => !visited.has(k)).map(([k, t]) => k + (t ? ' (' + t + ')' : ''));
    expect(missed, 'in the app, and no Next button leads there').toEqual([]);
    const extra = seen.filter((k) => !PAGES.some(([p]) => p === k));
    expect(extra, 'in the order, and not in the app').toEqual([]);
    expect(seen.length).toBe(visited.size);
  });

  it('Previous from the last page visits them all back to Genesis 1', () => {
    const back = [];
    for (let p = order[order.length - 1]; p; p = prevPlace(p)) back.push(placeKey(p));
    expect(back.reverse()).toEqual(keys);
    expect(keys[0]).toBe('genesis:1');
  });

  it('every picture of the Garden is reached from its door, and none is a dead end', () => {
    const seen = [];
    let p = { kind: 'garden', page: 1 };   // what the door opens
    expect(prevPlace(p)).toBe(GARDEN_DOOR);
    for (; p.kind === 'garden'; p = nextPlace(p)) { seen.push(p.page); expect(samePlace(prevPlace(nextPlace(p)), p) || p.page === GARDEN_TOTAL).toBe(true); }
    expect(seen).toEqual(Array.from({ length: GARDEN_TOTAL }, (_, i) => i + 1));
    expect(p).toBe(nextPlace(GARDEN_DOOR));   // the last picture leads where the door does
    expect(sectionOf({ kind: 'garden', page: 7 }).id).toBe('garden');
    expect(indexOfPlace({ kind: 'garden', page: 7 })).toBe(-1);   // in no list: a plan never holds one
  });

  it('each page is named as its own data names it', () => {
    const wrong = PAGES.filter(([k, t]) => t !== null && placeName(placeOfKey(k)).title !== t).map(([k, t]) => [k, t, placeName(placeOfKey(k)).title]);
    expect(wrong).toEqual([]);
    expect(order.filter((p) => !placeName(p).title || !placeName(p).collection).map(placeKey)).toEqual([]);
  });

  it('Hidden Manna stays out, by name and with a reason, and so does everything in it', () => {
    expect(Object.keys(NOT_IN_READING_ORDER)).toEqual(['hm']);
    expect(NOT_IN_READING_ORDER.hm.length).toBeGreaterThan(20);
    expect(keys.filter((k) => k.startsWith('hidden-manna:'))).toEqual([]);
    const page = { kind: 'letter', col: 'hm', id: 'any' };
    expect([nextPlace(page), prevPlace(page), indexOfPlace(page), placeName(page).title]).toEqual([null, null, -1, '']);
  });
});

describe('the order is the site\'s own, worked out from the registry', () => {
  it('the Bible, the Volumes, the Garden, the studies with Matthew\'s last, then Answers', () => {
    const parts = readingSections().map((s) => s.part);
    expect(parts.filter((p, i) => p !== parts[i - 1])).toEqual(['bible', 'volumes', 'garden', 'studies', 'answers']);
    const ids = (part) => readingSections().filter((s) => s.part === part).map((s) => s.id);
    expect(ids('volumes')).toEqual(READING_CHAIN);
    expect(ids('studies')).toEqual([...g.BIBLE_STUDIES.slice().sort((a, b) => a.order - b.order).map((s) => s.slug), MATTHEW_STUDY]);
    expect(ids('bible')[0]).toBe('genesis');
    expect(ids('bible').slice(-1)).toEqual(['revelation']);
  });

  it('every collection in the registry is in the order or named as left out', () => {
    const inOrder = new Set(readingSections().map((s) => s.id));
    expect(COLLECTIONS.map((c) => c.volKey).filter((k) => !inOrder.has(k) && !(k in NOT_IN_READING_ORDER))).toEqual([]);
  });

  it('Answers opens at its Main Page, though the data keeps it last', () => {
    const first = readingSections().find((s) => s.id === 'answers').at;
    expect(keys[first]).toBe('answers:answers-main-page');
    expect(g.ANSWERS[g.ANSWERS.length - 1].id).toBe('answers-main-page');
  });

  it('a page outside the site\'s menu stands where its own page says it does', () => {
    const p = placeOfKey('answers:come-out-and-fight-against-me');
    expect([placeKey(prevPlace(p)), placeKey(nextPlace(p))]).toEqual(['answers:new-heights-in-wickedness', 'answers:nature-shall-rise-up-and-fight-against-this-generation']);
  });

  it('sections tile the order: each starts where the last one ended', () => {
    let at = 0;
    for (const s of readingSections()) { expect([s.id, s.at]).toEqual([s.id, at]); expect(s.count).toBeGreaterThan(0); at += s.count; }
    expect(at).toBe(order.length);
    expect(sectionOf(placeOfKey('volume-two:the-wide-path')).id).toBe('two');
  });
});

describe('a new letter needs nothing but its data', () => {
  const letter = (id, title, num) => ({ id, title, num, blocks: [], footnotes: {}, nkjv: {} });
  /** The order a corpus gives, from the generator the build runs. */
  const orderOf = (change) => { const copy = { ...g }; change(copy); return orderFrom(buildIndex(copy)); };
  const at = (o, key) => o.at.get(key);

  it('the 67th letter to the Little Flock follows the 66th and leads into Timothy, with its name', () => {
    const last = g.LETTERS_FLOCK[g.LETTERS_FLOCK.length - 1];
    const o = orderOf((c) => { c.LETTERS_FLOCK = [...g.LETTERS_FLOCK, letter('a-letter-not-yet-written', 'A Letter Not Yet Written', g.LETTERS_FLOCK.length + 1)]; });
    const i = at(o, 'little-flock:a-letter-not-yet-written');
    expect(o.pages[i].title).toBe('A Letter Not Yet Written');
    expect(placeKey(o.order[i - 1])).toBe('little-flock:' + last.id);
    expect(placeKey(o.order[i + 1])).toBe('letters-timothy:' + g.LETTERS_TIMOTHY_PREFACE.id);
    expect(o.order.length).toBe(order.length + 1);
  });

  it('a letter put in the middle of a volume, and a new Answers topic, take their places', () => {
    const o = orderOf((c) => {
      c.LETTERS_V4 = [g.LETTERS_V4[0], letter('between', 'Between', 2), ...g.LETTERS_V4.slice(1).map((l) => ({ ...l, num: l.num + 1 }))];
      const n = g.ANSWERS.find((e) => e.id === 'regarding-dinosaurs').num;
      c.ANSWERS = [...g.ANSWERS.map((e) => (e.num > n && e.id !== 'answers-main-page' ? { ...e, num: e.num + 1 } : e)), { id: 'regarding-a-new-topic', title: 'Regarding a New Topic', num: n + 1 }];
    });
    expect(placeKey(o.order[at(o, 'volume-four:between') + 1])).toBe('volume-four:' + g.LETTERS_V4[1].id);
    expect(placeKey(o.order[at(o, 'answers:regarding-a-new-topic') - 1])).toBe('answers:regarding-dinosaurs');
  });

  it('a page that could never be reached stops the build and is named', () => {
    const twice = (c) => { c.LETTERS_V4 = [...g.LETTERS_V4, letter(g.LETTERS_V4[3].id, 'Again', g.LETTERS_V4.length + 1)]; };
    expect(() => orderOf(twice)).toThrow(new RegExp(g.LETTERS_V4[3].id));
    expect(() => orderOf((c) => { c.LETTERS_V4 = [...g.LETTERS_V4, letter('misnumbered', 'Misnumbered', 99)]; })).toThrow(/Misnumbered/);
    expect(() => orderOf((c) => { c.LETTERS_V4 = [...g.LETTERS_V4, letter('', 'No Id', g.LETTERS_V4.length + 1)]; })).toThrow(/no id/);
  });

  it('the shipped index is what the data gives now', () => {
    expect(READING_INDEX, 'stale: run npm run build and commit data/reading-index.js').toEqual(buildIndex(g));
  });
});

describe('a page and its other names', () => {
  it('placeKey and placeOfKey are inverses for every page, and no two pages share a key', () => {
    expect(order.filter((p) => JSON.stringify(placeOfKey(placeKey(p))) !== JSON.stringify(p)).map(placeKey)).toEqual([]);
    expect(has.size).toBe(order.length);
  });

  it('the nav fields and the page are inverses for every page', () => {
    expect(order.filter((p) => JSON.stringify(placeOfNav(navOfPlace(p))) !== JSON.stringify(p)).map(placeKey)).toEqual([]);
  });

  it('the nav fields clear what the last page left behind', () => {
    expect(navOfPlace(placeOfKey('genesis:17'))).toEqual({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 17, letterId: null, studyId: null, studyChapterId: null, gardenPage: null });
    expect(navOfPlace(placeOfKey('volume-two:the-wide-path'))).toEqual({ screen: 'vot-letter', bookId: null, chapterNum: null, letterId: 'the-wide-path', studyId: null, studyChapterId: null, gardenPage: null });
    expect(navOfPlace(placeOfKey('matthew:5'))).toEqual({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5, letterId: null, studyId: null, studyChapterId: null, gardenPage: null });
    expect(navOfPlace(placeOfKey('bible-study-purity:purity-ch2'))).toEqual({ screen: 'bible-study-chapter', bookId: null, chapterNum: null, letterId: null, studyId: 'purity', studyChapterId: 'purity-ch2', gardenPage: null });
    expect(navOfPlace({ kind: 'garden', page: 12 }).gardenPage).toBe(12);
  });

  it('a screen that is not a reading page is no place, nor is a half-set one', () => {
    for (const nav of [null, {}, { screen: 'home', letterId: 'the-wide-path' }, { screen: 'vot-letter', letterId: null }, { screen: 'bible-ch', bookId: 'genesis', chapterNum: null }, { screen: 'bible-study-chapter', studyId: 'purity' }]) expect(placeOfNav(nav)).toBe(null);
  });

  it('a letter left over in the fields is not the page of another screen', () => {
    expect(placeKey(placeOfNav({ screen: 'bible-ch', bookId: 'mark', chapterNum: 3, letterId: 'the-wide-path', studyId: 'purity', studyChapterId: 'purity-ch1' }))).toBe('mark:3');
    expect(placeKey(placeOfNav({ screen: 'bible-study-chapter', letterId: 'the-wide-path', studyId: 'purity', studyChapterId: 'purity-ch1' }))).toBe('bible-study-purity:purity-ch1');
  });

  it('the key is the read record\'s own, so read marks and plan items need no translating', () => {
    expect(readRefOf(placeOfKey('genesis:17'))).toEqual({ bid: 'genesis', cid: 17 });
    expect(readRefOf(placeOfKey('volume-one:chosen-by-god'))).toEqual({ bid: 'volume-one', cid: 'chosen-by-god' });
    expect(readRefOf(placeOfKey('matthew:5'))).toEqual({ bid: 'matthew', cid: 5 });
    expect(readRefOf({ kind: 'garden', page: 3 })).toBe(null);
  });

  it('the scroll key is the one the reader restores from', () => {
    const wrong = order.filter((p) => { const n = navOfPlace(p); return scrollKeyOfPlace(p) !== getScrollKey(n.screen, n.bookId, n.chapterNum, n.letterId, n.studyId, n.studyChapterId, null, '', COL_BY_LETTER_SC); });
    expect(wrong.map(placeKey)).toEqual([]);
  });

  /* Words To Live By opens both its parts with a page called Introduction, and both were saved as wtlb-introduction: Part
     Two's opened where Part One's had been left. Part One keeps the name, so a place saved before this still opens there. */
  it('every page has a scroll place of its own, and a place saved under the old name is still Part One\'s', () => {
    const seen = new Map();
    for (const p of order) { const k = scrollKeyOfPlace(p); seen.set(k, (seen.get(k) || []).concat(placeKey(p))); }
    expect([...seen].filter(([, pages]) => pages.length > 1)).toEqual([]);
    expect(seen.get('wtlb-introduction')).toEqual(['wtlb-one:introduction']);
  });

  it('a plan\'s own page is a place with a key, and stands in no order', () => {
    const end = { kind: 'plan-end', runId: 'rp1_bible-year_2026-11-01', day: 6 };
    expect(placeOfKey(placeKey(end))).toEqual(end);
    expect([nextPlace(end), prevPlace(end), navOfPlace(end), readRefOf(end), textOfPlace(end)]).toEqual([null, null, null, null, null]);
  });

  it('samePlace compares pages, not objects', () => {
    expect(samePlace({ kind: 'bible', bookId: 'genesis', chapter: 17 }, placeOfKey('genesis:17'))).toBe(true);
    expect(samePlace({ kind: 'letter', col: 'wtlb1', id: 'introduction' }, { kind: 'letter', col: 'wtlb2', id: 'introduction' })).toBe(false);
    expect(samePlace(null, null)).toBe(false);
  });

  it('a key that names nothing is null', () => {
    for (const k of ['', null, 'genesis', ':3', 'genesis:', 'no-such-book:3']) expect(placeOfKey(k)).toBe(null);
  });
});

describe('names, in the words the app uses', () => {
  const line = (key) => { const n = placeName(placeOfKey(key)); return [n.collection, n.sub, n.title]; };
  it.each([
    ['genesis:17', ['The Bible', 'Chapter 17', 'Genesis 17']],
    ['matthew-plain:5', ['The Bible', 'Chapter 5', 'Matthew 5']],
    ['matthew:5', ['Matthew Study Bible', 'Chapter 5', 'Matthew 5']],
    ['volume-one:a-word-of-warning', ['Volume One', 'Preface', 'A Word of Warning']],
    ['volume-two:the-wide-path', ['Volume Two', 'Letter 1', 'The Wide Path']],
    ['wtlb-two:introduction', ['Words To Live By: Part Two', 'Entry 1', 'Introduction']],
    ['holy-days:pentecost', ['Regarding The Holy Days', 'Letter 13', 'Pentecost']],
    ['garden-door', ['The Garden', '', 'A Return to The Garden']],
    ['garden:12', ['The Garden', 'Page 12 of ' + GARDEN_TOTAL, 'A Return to The Garden']],
    ['bible-study-more-than-a-man:more-than-a-man-ch0', ['YAHUSHUA More Than a Man', '', 'Preface']],
    ['bible-study-more-than-a-man:more-than-a-man-ch1', ['YAHUSHUA More Than a Man', 'Section One', 'YahuShua The Messiah, God With Us']],
    ['bible-study-purity:purity-ch2', ['Purity', 'Part Two', 'Avoiding Sin']],
    ['bible-study-odds-chart:odds-chart-ch1', ['Odds Chart', '', 'YahuShua Fulfills Over 200 Messianic Prophecies']],
    ['answers:regarding-dinosaurs', ['Answers Only God Can Give', '', 'Regarding Dinosaurs']],
  ])('%s', (key, want) => { expect(line(key)).toEqual(want); });

  it('the cards at a page\'s end say what they lead to', () => {
    const say = (key) => { const p = placeOfKey(key); return /** @type {const} */ ([['prev', prevPlace(p)], ['next', nextPlace(p)]]).map(([way, to]) => { const x = to && endName(way, p, to); return x && x.label + ' | ' + x.title; }); };
    expect(say('genesis:1')).toEqual([null, 'Next chapter | Genesis 2']);
    expect(say('genesis:50')).toEqual(['Previous chapter | Genesis 49', 'Next book | Exodus 1']);
    expect(say('revelation:22')).toEqual(['Previous chapter | Revelation 21', 'Next \xB7 Volume One | A Word of Warning']);
    expect(say('volume-one:a-word-of-warning')[0]).toBe('Previous \xB7 The Bible | Revelation 22');
    expect(say('volume-two:the-wide-path')).toEqual(['Previous \xB7 Volume One | Embrace The Cornerstone, Wherein Flows Springs of Living Water', 'Next letter | The Seventh Day']);
    expect(say('garden-door')).toEqual(['Previous \xB7 Holy Days | The Feasts of The Lord', 'Next study | YAHUSHUA More Than a Man']);
    expect(say('bible-study-purity:purity-ch1')[1]).toBe('Next \xB7 Part Two | Avoiding Sin');
    expect(say('matthew:28')[1]).toBe('Next | Answers Only God Can Give');
    expect(say('answers:answers-main-page')[0]).toBe('Previous study | Matthew Study Bible');
    expect(say(keys[keys.length - 1])[1]).toBe(null);
    // a list with its own order says which way it goes: Genesis 1 after Matthew 3 is still Next
    expect(endName('next', placeOfKey('matthew-plain:3'), placeOfKey('genesis:1'))).toEqual({ label: 'Next book', title: 'Genesis 1' });
  });

  it('a page that is gone keeps its collection and no made-up title', () => {
    expect(placeName({ kind: 'letter', col: 'two', id: 'no-longer-here' })).toEqual({ title: '', sub: '', collection: 'Volume Two' });
  });

  it('each page says which text file it needs', () => {
    expect(['genesis:1', 'volume-one:chosen-by-god', 'garden:1', 'bible-study-purity:purity-ch1', 'matthew:1', 'answers:answers-main-page'].map((k) => textOfPlace(placeOfKey(k))))
      .toEqual(['bible', 'letters', null, 'studies', 'matthew', 'answers']);
  });
});
