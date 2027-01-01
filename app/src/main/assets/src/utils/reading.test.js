// @ts-nocheck
/* What he has read and how far: counted right, in the order of the books, and nothing of it undone by mistake. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, beforeAll, vi, afterAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { readingOrder, readingSections, orderFrom, nextPlace, prevPlace, indexOfPlace, sectionOf, placeKey, placeOfKey, placeOfNav, navOfPlace, placeName, readRefOf, textOfPlace, MATTHEW_STUDY, GARDEN_DOOR } from './reading-order.js';
import { COLLECTIONS, COL_BY_LETTER_SC, READING_CHAIN } from '../data/scripture-resolution.js';
import { READING_INDEX } from '../data/reading-index.js';
import { GARDEN_TOTAL } from './garden.js';
import { getScrollKey } from './scroll-key.js';
import { buildIndex, loadGlobals, NAMES } from '../../../../../../tools/gen-reading-index.mjs';
import { readingRange } from './reading-range.js';
import { READING_FONTS } from './reading-fonts.js';
import { readItemKey, timesRead, partRead } from './read-item-facts.js';
import { readKind, countedReads } from './read-kind.js';
import { READ_VERSION_ID, buildProgressGroups, countReadFor, groupBooks, mostAnnotatedSources, groupWordStats } from './progress-stats.js';
import { studyTitleParts, studyNextStep } from './study-titles.js';
import { studyLinkEndpoint } from './study-links.js';
import { nextVisit } from './next-visit.js';
import { findInList, foundSpans } from './list-find.js';
import { foldLower } from './fold-accents.js';
import { latestMade } from './latest-made.js';
import { HistoryStore } from '../stores/history-store.js';
import { removeHistoryRow } from './history-undo.js';
import { _resetToasts } from './toast.js';
import { newHistory, recordEdit, stepEdit, placeOfStep, noteCutParts, takeCutParts } from './edit-history.js';
import { relativeDate, timeAgo, calendarDaysAgo } from './dates.js';
import { dayKey } from './day-words.js';
import { todayKey } from '../data/plan-engine.js';
import { _jrnDateStr } from '../stores/journal-stats-store.js';
import { srchSortCanonical } from './search.js';

describe('the order', () => {
  const g = loadGlobals([...new Set([...NAMES, 'BOOKS', 'MATTHEW_PLAIN', 'MATTHEW', ...COLLECTIONS.flatMap((c) => [c.globalName, c.prefaceGlobal]).filter(Boolean)])]);
  const order = readingOrder();
  const keys = order.map(placeKey);
  const has = new Set(keys);

  /** Every page the data files hold, as its key and the words that name it. The Garden is its door: the pictures behind it are asked for below. */
  function everyPage() {
    const out = [];
    for (const [id, book] of Object.entries({ ...g.BOOKS, 'matthew-plain': g.MATTHEW_PLAIN })) {
      for (const c of book.chapters) out.push([id + ':' + c.num, (id === 'psalms' ? 'Psalm' : book.title) + ' ' + c.num]);
    }
    for (const col of COLLECTIONS) {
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

    it('every picture of the Garden is reached from its door, and none is a dead end', () => {
      const seen = [];
      let p = { kind: 'garden', page: 1 };   // what the door opens
      expect(prevPlace(p)).toBe(GARDEN_DOOR);
      for (; p.kind === 'garden'; p = nextPlace(p)) { seen.push(p.page); expect(placeKey(prevPlace(nextPlace(p))) === placeKey(p) || p.page === GARDEN_TOTAL).toBe(true); }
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
  });

  describe('the order is the site\'s own, worked out from the registry', () => {
    it('the Bible, the Volumes, the Garden, the studies in their page\'s own order, then Answers', () => {
      const parts = readingSections().map((s) => s.part);
      expect(parts.filter((p, i) => p !== parts[i - 1])).toEqual(['bible', 'volumes', 'garden', 'studies', 'answers']);
      const ids = (part) => readingSections().filter((s) => s.part === part).map((s) => s.id);
      expect(ids('volumes')).toEqual(READING_CHAIN);
      // Corbin 12-22: as before both overhauls. Every study is there, and one the list does not name yet comes last.
      expect(ids('studies')).toEqual(['more-than-a-man', MATTHEW_STUDY, 'purity', 'state-of-the-dead', 'grace-and-the-law', 'lamb-of-god', 'trinity-exposed', 'odds-chart']);
      expect(ids('studies').filter((id) => id !== MATTHEW_STUDY).sort()).toEqual(g.BIBLE_STUDIES.map((s) => s.slug).sort());
      expect(ids('bible')[0]).toBe('genesis');
      expect(ids('bible').slice(-1)).toEqual(['revelation']);
    });

    it('every collection in the registry is in the order', () => {
      const inOrder = new Set(readingSections().map((s) => s.id));
      expect(COLLECTIONS.map((c) => c.volKey).filter((k) => !inOrder.has(k))).toEqual([]);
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

    it('the key is the read record\'s own, so read marks and plan items need no translating', () => {
      expect(readRefOf(placeOfKey('genesis:17'))).toEqual({ bid: 'genesis', cid: 17 });
      expect(readRefOf(placeOfKey('volume-one:chosen-by-god'))).toEqual({ bid: 'volume-one', cid: 'chosen-by-god' });
      expect(readRefOf(placeOfKey('matthew:5'))).toEqual({ bid: 'matthew', cid: 5 });
      expect(readRefOf({ kind: 'garden', page: 3 })).toBe(null);
    });

    /* Words To Live By opens both its parts with a page called Introduction, and both were saved as wtlb-introduction: Part
       Two's opened where Part One's had been left. Part One keeps the name, so a place saved before this still opens there. */
    it('every page has a scroll place of its own, and a place saved under the old name is still Part One\'s', () => {
      const seen = new Map();
      for (const p of order) { const n = navOfPlace(p); const k = getScrollKey(n.screen, n.bookId, n.chapterNum, n.letterId, n.studyId, n.studyChapterId, null, '', COL_BY_LETTER_SC); seen.set(k, (seen.get(k) || []).concat(placeKey(p))); }
      expect([...seen].filter(([, pages]) => pages.length > 1)).toEqual([]);
      expect(seen.get('wtlb-introduction')).toEqual(['wtlb-one:introduction']);
    });
  });

  describe('names, in the words the app uses', () => {
    it('each page says which text file it needs', () => {
      expect(['genesis:1', 'volume-one:chosen-by-god', 'garden:1', 'bible-study-purity:purity-ch1', 'matthew:1', 'answers:answers-main-page'].map((k) => textOfPlace(placeOfKey(k))))
        .toEqual(['bible', 'letters', null, 'studies', 'matthew', 'answers']);
    });
  });
});

describe('a range', () => {
  let wrap;
  const KEY = (n) => 'bible:john:3:' + n;
  const block = (n) => wrap.querySelector(`[data-hl-key="${KEY(n)}"]`);
  const num = (n) => wrap.querySelector(`#v-${n} .verse-num`).firstChild;
  const words = (n) => block(n).firstChild;
  const range = (a, ao, b, bo) => { const r = document.createRange(); r.setStart(a, ao); r.setEnd(b, bo); return r; };
  const keys = (res) => res.blocks.map((b) => b.getAttribute('data-hl-key'));

  beforeEach(() => {
    wrap = document.createElement('div');
    wrap.className = 'verses-block';
    wrap.innerHTML = '<h3 class="section-heading">The New Birth</h3>'
      + [15, 16, 17].map((n) => `<span id="v-${n}" class="verse"><span class="verse-num">${n}</span><span data-hl-key="${KEY(n)}">Words of verse ${n}.</span> </span>`).join('');
    document.body.appendChild(wrap);
  });
  afterEach(() => { wrap.remove(); });

  describe('readingRange', () => {
    it('a range inside one block is that block, unchanged', () => {
      const r = range(words(16), 6, words(16), 14);
      const res = readingRange(r);
      expect(keys(res)).toEqual([KEY(16)]);
      expect(res.range.toString()).toBe('of verse');
    });

    it('an end inside a word goes to the word\'s edge, in one verse and over several', () => {
      expect(readingRange(range(words(16), 2, words(16), 11)).range.toString()).toBe('Words of verse');
      expect(readingRange(range(words(15), 10, words(17), 3)).range.toString()).toBe('verse 15. 16Words of verse 16. 17Words');
      expect(readingRange(range(words(16), 5, words(16), 9)).range.toString()).toBe(' of ');   // at a word's edge already
    });

    it('a start on a number starts at its verse\'s first word; an end on a number ends after the verse before it', () => {
      const res = readingRange(range(num(16), 0, num(17), 1));
      expect(keys(res)).toEqual([KEY(16)]);
      expect(res.range.toString()).toBe('Words of verse 16.');
    });

    it('a block the range only touches is not covered (a triple-click ends at the next block\'s child 0)', () => {
      const res = readingRange(range(words(15), 0, block(16), 0));
      expect(keys(res)).toEqual([KEY(15)]);
      expect(keys(readingRange(range(words(15), words(15).length, words(16), 4)))).toEqual([KEY(16)]);
    });

    it('of two Bibles side by side a choice is in one: where it begins, where it ends if it was dragged up past both, and of the whole page the one pressed last', () => {
      const verses = wrap.innerHTML;
      wrap.innerHTML = '<h2>John 3</h2><div data-in="second"><div class="two-col">' + verses + '</div><div class="two-col is-beside">' + verses + '</div></div>';
      const [left, right] = wrap.querySelectorAll('.two-col'), at = (col, n) => col.querySelector(`[data-hl-key="${KEY(n)}"]`).firstChild;
      const of = (r) => readingRange(r).blocks.map((b) => (right.contains(b) ? 'right ' : 'left ') + b.getAttribute('data-hl-key').slice(-2));
      expect(of(range(at(left, 16), 0, at(right, 15), 5))).toEqual(['left 16', 'left 17']);
      expect(of(range(wrap.querySelector('h2').firstChild, 0, at(right, 16), 5))).toEqual(['right 15', 'right 16']);
      expect(new Set(of(range(wrap, 0, wrap, wrap.childNodes.length)).map((b) => b.split(' ')[0]))).toEqual(new Set(['right']));
    });

    it('a number alone is its verse; a number of a page beside, or no reading text, is nothing', () => {
      const res = readingRange(range(num(16), 0, num(16), 2));
      expect(keys(res)).toEqual([KEY(16)]);
      expect(res.range.toString()).toBe('Words of verse 16.');
      expect(readingRange(range(wrap.querySelector('h3').firstChild, 0, wrap.querySelector('h3').firstChild, 3))).toBe(null);
      const beside = document.createElement('div');
      beside.setAttribute('inert', '');
      beside.innerHTML = '<span class="verse"><span class="verse-num">4</span><span data-hl-key="bible:john:4:4">Next chapter.</span></span>';
      document.body.appendChild(beside);
      const n = beside.querySelector('.verse-num').firstChild;
      expect(readingRange(range(n, 0, n, 1))).toBe(null);
      beside.remove();
    });

    it('from verse to verse of the Matthew Study Bible, the notes open between them are left out; a note chosen by itself is not', () => {
      wrap.innerHTML = '<span data-hl-key="study:matthew-5:22">But I say to you.</span><div data-hl-key="study:matthew-5:22-s1">A note.</div>'
        + '<div data-hl-key="study:matthew-5:22-v0">Of a letter.</div><span data-hl-key="study:matthew-5:23">Therefore.</span>';
      const at = (k) => wrap.querySelector(`[data-hl-key="study:matthew-5:${k}"]`).firstChild;
      const got = (a, b) => keys(readingRange(range(at(a), 0, at(b), at(b).length))).map((k) => k.slice('study:matthew-5:'.length));
      expect(got('22', '23')).toEqual(['22', '23']);
      expect(got('22-s1', '22-v0')).toEqual(['22-s1', '22-v0']);
      expect(got('22', '22-v0')).toEqual(['22', '22-s1', '22-v0']);   // an end in a note: it was chosen
      expect(got('22-s1', '23')).toEqual(['22-s1', '22-v0', '23']);
    });
  });
});

describe('the letters it is set in', () => {
  const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const READING_DIR = join(ASSETS, 'fonts', 'reading');
  const SW = readFileSync(join(ASSETS, 'service-worker.js'), 'utf8');

  describe('registry ↔ disk ↔ app.css ↔ service-worker sync', () => {
    const allFaces = READING_FONTS.flatMap((f) => f.faces);

    it('every registry face exists on disk, and no stray files exist', () => {
      const onDisk = readdirSync(READING_DIR).filter((f) => f.endsWith('.woff2'));
      expect(new Set(onDisk)).toEqual(new Set(allFaces));
    });

    it('the service worker precaches every face into the stable cache', () => {
      for (const file of allFaces) {
        expect(SW, `SW precache missing ${file}`).toContain(`'./fonts/reading/${file}'`);
      }
      // …and routes the directory corpusFirst so fonts survive version bumps.
      expect(SW).toContain("url.pathname.includes('/fonts/reading/')");
    });
  });
});

describe('a read page', () => {
  afterEach(() => { delete globalThis.COL_BY_READ_KEY; });

  describe('timesRead', () => {
    it('reads counts, legacy true as one, and nothing as zero', () => {
      const r = { 'v1:mark:1': 13, 'v1:mark:2': true, 'v1:mark:3': 1 };
      expect(timesRead(r, 'v1:mark:1')).toBe(13);
      expect(timesRead(r, 'v1:mark:2')).toBe(1);
      expect(timesRead(r, 'v1:mark:3')).toBe(1);
      expect(timesRead(r, 'v1:mark:4')).toBe(0);
      expect(timesRead(null, 'v1:mark:1')).toBe(0);
    });
    it('builds the same key useMarkAsRead writes', () => {
      expect(readItemKey('volume-two', 'v2-5')).toBe('v1:volume-two:v2-5');
    });
  });

  describe('partRead', () => {
    it('weighs by words when the tracker kept them', () => {
      expect(partRead({ b: 10, c: [0, 1, 2], t: 5, w: 620, tw: 1000 })).toEqual({ pct: 62, words: 620, totalWords: 1000, at: 5 });
    });
  });
});

describe('its kind', () => {
  const G = /** @type {any} */ (globalThis);

  describe('read kind (POL5: the mock words "1 letter read" only where true)', () => {
    afterEach(() => { delete G.COL_BY_READ_KEY; });

    it('counts the marks Settings counts: no Answers topics, no Hidden Manna (C3), no letter that left its Volume', () => {
      const marks = { 'v1:john:3': 1, 'v1:volume-one:chosen-by-god': { count: 2 }, 'v1:matthew:5': 1, 'v1:bible-study-purity:purity-ch1': 1, 'v1:answers:the-sabbath': 1, 'v1:hidden-manna:12': 1, 'v1:volume-seven:my-anger-runs-deep': 1 };
      expect(Object.keys(countedReads(marks))).toEqual(['v1:john:3', 'v1:volume-one:chosen-by-god', 'v1:matthew:5', 'v1:bible-study-purity:purity-ch1']);
      expect(countedReads(marks)['v1:volume-one:chosen-by-god']).toEqual({ count: 2 });
      expect(countedReads(null)).toEqual({});
      G.COL_BY_READ_KEY = new Map([['volume-one', {}], ['hidden-manna', {}]]);
      expect(readKind(countedReads({ 'v1:john:3': 1, 'v1:hidden-manna:12': 1 }))).toBe('chapter');
    });
  });
});

describe('Progress', () => {
  /* Every Bible book id the group table dereferences on BOOKS. */
  const BIBLE_IDS = [
    'matthew-plain', 'mark', 'luke', 'john', 'acts',
    'romans', '1corinthians', '2corinthians', 'galatians', 'ephesians',
    'philippians', 'colossians', '1thessalonians', '2thessalonians',
    '1timothy', '2timothy', 'titus', 'philemon', 'hebrews',
    'james', '1peter', '2peter', '1john', '2john', '3john', 'jude', 'revelation',
    'genesis', 'exodus', 'leviticus', 'numbers', 'deuteronomy',
    'joshua', 'judges', 'ruth', '1samuel', '2samuel', '1kings', '2kings',
    '1chronicles', '2chronicles', 'ezra', 'nehemiah', 'esther',
    'job', 'psalms', 'proverbs', 'ecclesiastes', 'songofsolomon',
    'isaiah', 'jeremiah', 'lamentations', 'ezekiel', 'daniel',
    'hosea', 'joel', 'amos', 'obadiah', 'jonah', 'micah', 'nahum',
    'habakkuk', 'zephaniah', 'haggai', 'zechariah', 'malachi',
  ];

  const CORPUS_GLOBALS = [
    'BOOKS', 'LETTERS_V1', 'LETTERS', 'LETTERS_V3', 'LETTERS_V4', 'LETTERS_V5',
    'LETTERS_V6', 'LETTERS_V7', 'LETTERS_TIMOTHY', 'LETTERS_FLOCK',
    'LETTERS_FLOCK_PREFACE', 'LETTERS_REBUKE', 'LETTERS_REBUKE_PREFACE',
    'WTLB_ONE', 'WTLB_TWO', 'THE_BLESSED', 'HOLY_DAYS', '_matthew', '_studies',
    'findEntryContext', 'studyShortTitle', 'BIBLE_BOOK_LIST',
  ];

  function seedCorpora() {
    const books = {};
    BIBLE_IDS.forEach((id) => { books[id] = { chapters: [{ num: 1 }, { num: 2 }] }; }); // 2 chapters each
    globalThis.BOOKS = books;
    globalThis.LETTERS_V1 = [{ id: 'l1' }, { id: 'l2' }];
    globalThis.LETTERS = [{ id: 'l3' }];
    globalThis.LETTERS_V3 = [];
    globalThis.LETTERS_V4 = [];
    globalThis.LETTERS_V5 = [];
    globalThis.LETTERS_V6 = [];
    globalThis.LETTERS_V7 = [];
    globalThis.LETTERS_TIMOTHY = [];
    globalThis.LETTERS_FLOCK = [];
    globalThis.LETTERS_FLOCK_PREFACE = null;
    globalThis.LETTERS_REBUKE = [{ id: 'r1' }];
    globalThis.LETTERS_REBUKE_PREFACE = { id: 'r0' };
    globalThis.WTLB_ONE = [{ id: 'w1' }, { id: 'w2' }, { id: 'w3' }];
    globalThis._matthew = () => ({ chapters: new Array(28).fill({}) });
    globalThis._studies = () => [
      { slug: 'st1', title: 'Study One', locked: false, chapters: [{}, {}] },
      { slug: 'st2', title: 'Locked Study', locked: true, chapters: [{}] },
    ];
    window.__votCorpus = { loaded: true };
  }

  afterEach(() => {
    CORPUS_GLOBALS.forEach((k) => { delete globalThis[k]; });
    delete window.__votCorpus;
  });

  describe('buildProgressGroups', () => {
    it('builds the 4 groups with live corpus totals when ready', () => {
      seedCorpora();
      const groups = buildProgressGroups();
      expect(groups.map((g) => g.id)).toEqual(['volumes', 'ot', 'nt', 'studies']);

      const volumes = groupBooks(groups[0]);
      // Empty collections are dropped; present ones carry their lengths.
      expect(volumes.find((b) => b.id === 'volume-one').total).toBe(2);
      expect(volumes.find((b) => b.id === 'volume-two').total).toBe(1);
      expect(volumes.find((b) => b.id === 'volume-three')).toBeUndefined();
      // Rebuke total includes its preface.
      expect(volumes.find((b) => b.id === 'lords-rebuke').total).toBe(2);
      expect(volumes.find((b) => b.id === 'wtlb-one').total).toBe(3);

      // OT/NT read chapter counts straight off BOOKS (2 each in the fixture).
      expect(groupBooks(groups[1]).find((b) => b.id === 'psalms').total).toBe(2);
      expect(groupBooks(groups[2]).find((b) => b.id === 'revelation').total).toBe(2);

      // Studies: Matthew Study Bible + unlocked letter studies only.
      const studies = groupBooks(groups[3]);
      expect(studies.find((b) => b.id === 'matthew').total).toBe(28);
      expect(studies.find((b) => b.id === 'bible-study-st1').total).toBe(2);
      expect(studies.find((b) => b.id === 'bible-study-st2')).toBeUndefined();
    });
  });

  describe('countReadFor / tallyGroup', () => {
    const readItems = {
      [`${READ_VERSION_ID}:genesis:1`]: 1,
      [`${READ_VERSION_ID}:genesis:2`]: 1,
      [`${READ_VERSION_ID}:exodus:1`]: 1,
      [`${READ_VERSION_ID}:volume-one:christmas`]: 1,
      'v0:genesis:3': 1, // foreign version prefix — never counted
    };

    it('counts only keys under v1:<bookId>:', () => {
      expect(countReadFor(readItems, 'genesis')).toBe(2);
      expect(countReadFor(readItems, 'exodus')).toBe(1);
      expect(countReadFor(readItems, 'volume-one')).toBe(1);
      expect(countReadFor(readItems, 'leviticus')).toBe(0);
      expect(countReadFor(null, 'genesis')).toBe(0);
    });

    it('a letter that left the app is not counted for its Volume, though his mark on it stays ("68 of 67")', () => {
      expect(countReadFor({ [`${READ_VERSION_ID}:volume-seven:punishment`]: 1, [`${READ_VERSION_ID}:volume-seven:my-anger-runs-deep`]: 1 }, 'volume-seven')).toBe(1);
    });
  });

  describe('mostAnnotatedSources', () => {
    beforeEach(() => {
      globalThis.findEntryContext = (id, kind) => {
        const m = {
          'grafted-in': { title: 'Grafted In', collection: 'Volume Three' },
          'set-apart': { title: 'Set Apart', collection: 'Words To Live By: Part One' },
        };
        return (kind === 'letter' || kind === 'wtlb') ? m[id] || null : null;
      };
    });

    it('counts DISTINCT annotation groups per source, not segments or keys', () => {
      const ann = {
        // Two verses of one multi-verse highlight (shared groupId) + one solo.
        'bible:psalms:23:1': [{ id: 'a1', groupId: 'g1' }, { id: 'a2', groupId: 'g2' }],
        'bible:psalms:23:2': [{ id: 'a3', groupId: 'g1' }],
        'letter:grafted-in:0': [{ id: 'b1' }], // no groupId → falls back to id
      };
      const out = mostAnnotatedSources(ann);
      expect(out).toEqual([
        { key: 'bible:psalms', label: 'Psalms', collection: 'Scripture', hlKey: 'bible:psalms:23:1', count: 2, words: 0, per1k: 0 },
        { key: 'letter:grafted-in', label: 'Grafted In', collection: 'Volume Three', hlKey: 'letter:grafted-in:0', count: 1, words: 0, per1k: 0 },
      ]);
    });
  });

  /* reader-behaviour-n2 (audit 11-23): Flock and Rebuke counted their preface in the total and the others did not,
     while a preface read counts for all of them, so My Progress said "Volume One 30 of 29" (and "735 of 732"). */
  describe('every collection counts its preface the same way', () => {
    const PRE = ['LETTERS_V1_PREFACE', 'LETTERS_V7_PREFACE', 'LETTERS_TIMOTHY_PREFACE', 'countItemWords'];
    afterEach(() => { PRE.forEach((k) => { delete globalThis[k]; }); });

    it('a read preface never makes a collection read more than its total', () => {
      seedCorpora();
      globalThis.LETTERS_V1 = [{ id: 'chosen-by-god' }, { id: 'christmas' }];
      globalThis.LETTERS_V1_PREFACE = { id: 'a-word-of-warning' };
      globalThis.LETTERS_V7 = [{ id: 'punishment' }];
      globalThis.LETTERS_V7_PREFACE = { id: 'the-indignation-of-the-lord' };
      globalThis.LETTERS_TIMOTHY = [{ id: 'the-shadow-of-the-almighty' }];
      globalThis.LETTERS_TIMOTHY_PREFACE = { id: 'put-all-your-trust-in-the-holy-one' };
      const volumes = groupBooks(buildProgressGroups()[0]);
      const all = {
        'v1:volume-one:a-word-of-warning': 1, 'v1:volume-one:chosen-by-god': 1, 'v1:volume-one:christmas': 1,
        'v1:volume-seven:the-indignation-of-the-lord': 1, 'v1:volume-seven:punishment': 1,
        'v1:letters-timothy:put-all-your-trust-in-the-holy-one': 1, 'v1:letters-timothy:the-shadow-of-the-almighty': 1,
      };
      for (const id of ['volume-one', 'volume-seven', 'letters-timothy']) {
        const b = volumes.find((x) => x.id === id);
        expect(countReadFor(all, id), id).toBe(b.total);
      }
      expect(volumes.find((b) => b.id === 'volume-one').total).toBe(3);
      // A collection with no preface keeps its letters' count.
      expect(volumes.find((b) => b.id === 'volume-two').total).toBe(1);
    });
  });

  describe('groupWordStats — words-based progress (2026-08-03)', () => {
    afterEach(() => {
      delete /** @type {any} */ (globalThis).countItemWords;
      delete /** @type {any} */ (globalThis).LETTERS_V1;
      delete /** @type {any} */ (globalThis).BOOKS;
      delete /** @type {any} */ (globalThis)._matthew;
      delete /** @type {any} */ (globalThis)._studies;
    });

    it('weighs read items by words against the group word total', () => {
      /** @type {any} */ (globalThis).countItemWords = (it) => it.w;
      /** @type {any} */ (globalThis).LETTERS_V1 = [
        { id: 'a', w: 100 }, { id: 'b', w: 900 },
      ];
      const grp = { id: 'vot', label: 'VOT', genres: [{ label: 'g', books: [{ id: 'volume-one', label: 'Volume One', total: 2 }] }] };
      // Only the SHORT letter is read: item-count says 50%, words say 10%.
      const out = groupWordStats({ 'v1:volume-one:a': 1 }, grp);
      expect(out).toEqual({ wordsRead: 100, wordsTotal: 1000 });
    });
  });
});

describe('studyTitleParts', () => {
  /** @type {Array<[string, string, { head: string, tail: string, extensive: boolean }]>} */
  const cases = [
    ['YAHUSHUA More Than a Man: YahuShua Is The Fulfillment of All Messianic Prophecy (Extensive Bible/Letter Study)', '',
      { head: 'YAHUSHUA More Than a Man', tail: 'YahuShua Is The Fulfillment of All Messianic Prophecy', extensive: true }],
    ['Purity - Bible/Letter Study', '', { head: 'Purity', tail: '', extensive: false }],
    ['Grace AND The Law (Bible/Letter Study)', '', { head: 'Grace AND The Law', tail: '', extensive: false }],
    ['Odds Chart - YahuShua Fulfills Over 200 Messianic Prophecies', '',
      { head: 'Odds Chart', tail: 'YahuShua Fulfills Over 200 Messianic Prophecies', extensive: false }],
    ['The State of the Dead and The Fate of the Wicked: The False Doctrine of Hell and Eternal Torment Exposed', '',
      { head: 'The State of the Dead and The Fate of the Wicked', tail: 'The False Doctrine of Hell and Eternal Torment Exposed', extensive: false }],
    ['The False Doctrine of "The Trinity" Exposed - The Holy Spirit is Not a Person', '',
      { head: 'The False Doctrine of “The Trinity” Exposed', tail: 'The Holy Spirit is Not a Person', extensive: false }],
    ['YahuShua The Messiah, The Lamb of God', 'The True Chronology of The Messiah’s Crucifixion and Resurrection',
      { head: 'YahuShua The Messiah, The Lamb of God', tail: 'The True Chronology of The Messiah’s Crucifixion and Resurrection', extensive: false }],
    ['The Volumes of Truth New Testament Study Bible - The Book of Matthew', '',
      { head: 'The Volumes of Truth New Testament Study Bible', tail: 'The Book of Matthew', extensive: false }],
  ];
  it('drops no word: the name, the rest and the tag make the title again', () => {
    for (const [title] of cases) {
      const plain = (/** @type {string} */ s) => s.replace(/[“”]/g, '"').replace(/’/g, "'");   // the quotes are set, the words are the title's own
      const { head, tail } = studyTitleParts(plain(title), '');
      for (const word of plain(head + ' ' + tail).split(/\s+/).filter(Boolean)) expect(plain(title)).toContain(word);
      expect(plain(title).startsWith(plain(head))).toBe(true);
    }
  });
});

describe('studyNextStep', () => {
  const order = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const readSet = (...ids) => (ch) => ids.includes(ch.id);
  it('nothing read, nothing open: start at the first', () => {
    expect(studyNextStep(order, null, readSet())).toEqual({ k: 'Start here', ch: order[0] });
  });
  it('an open chapter that is read: the next unread one after it, else the first unread', () => {
    expect(studyNextStep(order, 'b', readSet('b'))).toEqual({ k: 'Up next', ch: order[2] });
    expect(studyNextStep(order, 'c', readSet('b', 'c'))).toEqual({ k: 'Up next', ch: order[0] });
  });
});

describe("a study's links", () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../data');
  const read = (f) => readFileSync(resolve(DATA, f), 'utf8');
  let links;
  beforeAll(() => {
    const ctx = vm.createContext({ window: {} });
    vm.runInContext(read('matthew.js') + '\n;globalThis.__M = MATTHEW;', ctx);
    links = ctx.__M.chapters.flatMap((c) => c.links || []);
  });

  describe('studyLinkEndpoint', () => {
    it('opens every further-study link of all 28 chapters in the app', () => {
      expect(links.length).toBeGreaterThan(100);
      expect(links.filter((l) => !l.study && !studyLinkEndpoint(l.url)).map((l) => l.url)).toEqual([]);
    });

    it('the letters, the study and the lists it names exist under those names', () => {
      const vol1 = read('volume-one.js');
      const byUrl = (u) => studyLinkEndpoint('https://thevolumesoftruth.com/' + u);
      for (const u of ['Judge_Not_Others', 'Wisdom_Regarding_Those_Who_Killed_The_Messiah']) {
        const e = byUrl(u);
        expect(e.type).toBe('letter');
        expect(e.screen).toBeUndefined();   // navigateToLink finds it, and fetches the letters first
        expect(vol1).toContain('"' + e.letterId + '"');
      }
      expect(read('bible-studies.js')).toContain('"slug": "' + byUrl('The_State_of_the_Dead_and_The_Fate_of_the_Wicked').studyId + '"');
      expect(studyLinkEndpoint('https://rb.gy/wz75yb')).toEqual(byUrl('The_State_of_the_Dead_and_The_Fate_of_the_Wicked'));
      expect(byUrl('Bible/Letter_Studies')).toEqual({ screen: 'studies-home' });
      expect(byUrl('The_Blessed:_More_Declarations_of_Blessedness')).toEqual({ screen: 'blessed-index' });
    });
  });
});

describe('kept for the next visit', () => {
  const bible = (bookId, chapterNum) => ({ type: 'chapter', bookId, bookTitle: 'x', chapterNum });

  describe('nextVisit', () => {
    it('the next chapter, and past a book\'s last the next book', () => {
      expect(nextVisit(bible('john', 15))).toEqual({ type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: 16, next: true });
      expect(nextVisit(bible('john', 21))).toMatchObject({ bookId: 'acts', bookTitle: 'Acts', chapterNum: 1 });
      expect(nextVisit(bible('malachi', 4))).toMatchObject({ bookId: 'matthew-plain', bookTitle: 'Matthew', chapterNum: 1 });
    });

    it('the next letter, with the screen its row is opened by', () => {
      expect(nextVisit({ type: 'letter', letterId: 'chosen-by-god', volumeScreen: 'vot-one-index' }))
        .toMatchObject({ type: 'letter', volumeScreen: 'vot-one-index', letterId: expect.any(String), letterTitle: expect.stringMatching(/./) });
    });
  });
});

describe('found in a list', () => {
  const ROWS = ['Psalms 23:1 The Lord is my shepherd', 'Psalms 123:1 Unto You I lift up my eyes', 'John 14:1 Let not your heart be troubled',
    'Dad’s favorite', 'He said, “Come to Me”', 'Porque de tal manera amó Dios al mundo'];
  /** @param {string} typed */
  const find = (typed) => findInList(ROWS, typed, foldLower).map((r) => ROWS.indexOf(r));

  describe('findInList', () => {
    it('finds the words as typed, case and accents off', () => {
      expect(find('MY SHEPHERD')).toEqual([0]);
      expect(find('amo dios')).toEqual([5]);
      expect(find('')).toHaveLength(ROWS.length);
    });
    it('"Psalm 23" finds Psalms 23, and not Psalms 123', () => {
      expect(find('psalm 23')).toEqual([0]);
      expect(find('Psalm 123')).toEqual([1]);
    });
    it('every word on its own, only when no row holds them as one piece', () => {
      expect(find('shepherd lord')).toEqual([0]);
      expect(find('troubled heart')).toEqual([2]);
      expect(find('the lord')).toEqual([0]);
      expect(find('shepherd giants')).toEqual([]);
      expect(find('zebra')).toEqual([]);
    });
  });

  describe('findInList with places', () => {
    const PLACED = [['Awake', 'volume two letter 5'], ['my own words on volume 2', 'your journal'], ['A letter to the churches', 'volume one letter 12']];
    /** @param {string} typed @param {((r: string[]) => boolean) | null} [is] */
    const at = (typed, is) => findInList(PLACED, typed, (r) => foldLower(r[0]), { words: (r) => r[1], is }).map((r) => PLACED.indexOf(r));
    it('a reference finds what stands there, and where he wrote it out', () => {
      expect(at('isa 40', (r) => r[0] === 'Awake')).toEqual([0]);
      const wrote = ['Read Isaiah 40:31 again', 'Isaiah 401', 'isaiah 4'];
      expect(findInList(wrote, 'isa 40', foldLower, { words: () => '', said: 'isaiah 40' })).toEqual([wrote[0]]);
    });
    it('a place typed is a place looked for, never one of its words', () => {
      const rows = ['2 Chronicles 1:7', '1 Chronicles 7:14', 'we read 1 John 3:16', 'John 3:16'];
      expect(findInList(rows, '1 chronicles 7', foldLower, { words: () => '', said: '1 chronicles 7' })).toEqual([rows[1]]);
      expect(findInList(rows, '1 chronicles 9', foldLower, { words: () => '', said: '1 chronicles 9' })).toEqual([]);
      expect(findInList(rows, 'john 3', foldLower, { words: () => '', said: 'john 3' })).toEqual([rows[3]]);
    });
  });

  describe('foundSpans and nearFound', () => {
    /** @param {string} text @param {string} typed */
    const marked = (text, typed) => foundSpans(text, typed).map(([a, b]) => text.slice(a, b));
    it('marks the phrase as the text writes it', () => {
      expect(marked('He said, “Come to Me”, and Dad’s voice', "dad's")).toEqual(['Dad’s']);
      expect(marked('Amó Dios, amó', 'amo')).toEqual(['Amó', 'amó']);
    });
  });
});

describe('the latest he made', () => {
  const G = ['NoteStore', 'AnnotationStore', 'BookmarkStore', 'JournalStore', 'LinkStore', 'JournalHelpers', 'findEntryContext', 'BOOKS'];
  afterEach(() => { for (const k of G) delete globalThis[k]; });
  const store = (v) => ({ all: () => v });

  describe('latestMade -- the newest thing in each of the reader\'s own lists', () => {
    it('names the newest of each by its place, updated before created', () => {
      globalThis.NoteStore = store({ a: { keys: ['letter:old:1'], created: 1, updated: 9 }, b: { keys: ['letter:new:1'], created: 5, updated: 5 } });
      globalThis.AnnotationStore = store({
        'letter:new:2': [{ kind: 'highlight', color: 'yellow', created: 3 }],
        'letter:old:4': [{ kind: 'note', color: '', created: 50 }],                 // a note marks no text: not a highlight
      });
      globalThis.BookmarkStore = store([{ hlKey: 'letter:old:1', label: 'Where it starts', created: 2 }, { hlKey: 'letter:new:1', label: '', created: 1 }]);
      globalThis.JournalStore = store([{ title: 'A quiet morning', created: 7 }]);
      globalThis.LinkStore = store([{ source: { label: 'John 3:16' }, target: { label: 'Romans 5:8' }, created: 4 }]);
      globalThis.findEntryContext = (id) => ({ title: id === 'old' ? 'The Wide Path' : 'Chosen by God' });
      expect(latestMade()).toEqual({
        notes: { name: 'The Wide Path', ts: 9 },
        highlights: { name: 'Chosen by God', ts: 3 },
        bookmarks: { name: 'Where it starts', ts: 2 },
        journal: { name: 'A quiet morning', ts: 7 },
        links: { name: 'John 3:16 and Romans 5:8', ts: 4 },
      });
    });
  });
});

describe('History and Undo', () => {
  // The app reads HistoryStore as bundle-b's window global (bundle-d must not build its own copy).
  beforeEach(() => { localStorage.clear(); HistoryStore._resetForTests({ forceLoaded: true }); /** @type {any} */ (globalThis).HistoryStore = HistoryStore; });
  afterEach(() => { _resetToasts(); delete /** @type {any} */ (globalThis).HistoryStore; });

  describe('removeHistoryRow', () => {
    it("removes that place's visits on the row's day only; Undo puts the list back as it was", () => {
      const D = new Date(2026, 10, 17, 12).getTime();
      HistoryStore.setAll([
        { type: 'chapter', bookId: 'psalms', chapterNum: 23, key: 'ch:psalms:23', ts: D + 3000 },
        { type: 'letter', letterId: 'x', key: 'lt:x', ts: D + 2000 },
        { type: 'chapter', bookId: 'psalms', chapterNum: 23, key: 'ch:psalms:23', ts: D - 3 * 3600000 },
        { type: 'chapter', bookId: 'psalms', chapterNum: 23, key: 'ch:psalms:23', ts: D - 86400000 },
      ]);
      const before = JSON.parse(JSON.stringify(HistoryStore.list()));
      removeHistoryRow({ key: 'ch:psalms:23', ts: D + 3000 });
      expect(HistoryStore.list().map((e) => e.key + '@' + e.ts)).toEqual(['lt:x@' + (D + 2000), 'ch:psalms:23@' + (D - 86400000)]);
      const toast = document.getElementById('vot-toast-history-removed');
      expect(toast.textContent).toMatch(/removed.*Undo/i);
      /** @type {HTMLButtonElement} */ (toast.querySelector('.vot-undo-btn')).click();
      expect(JSON.parse(JSON.stringify(HistoryStore.list()))).toEqual(before);
    });
  });
});

describe('Undo while writing', () => {
  const p = (id, text) => ({ id, type: 'p', text });
  const at = (title, ...blocks) => ({ title, blocks });
  /** Types `text` letter by letter into part `id`, `gap` ms between two. */
  function type(h, id, text, clock, gap = 150) {
    for (const ch of text) {
      clock.t += gap;
      recordEdit(h, { title: h.now.title, blocks: h.now.blocks.map((b) => (b.id === id ? { ...b, text: b.text + ch } : b)) }, clock.t);
    }
  }

  describe('edit-history', () => {
    it('words typed in one go are one step; a pause starts another', () => {
      const h = newHistory(at('', p('a', ''))), clock = { t: 0 };
      type(h, 'a', 'Lord, teach me', clock);
      clock.t += 3000;
      type(h, 'a', ' to be quiet.', clock);
      expect(stepEdit(h, -1).blocks[0].text).toBe('Lord, teach me');
      expect(stepEdit(h, -1).blocks[0].text).toBe('');
      expect(stepEdit(h, -1)).toBeNull();
      expect(stepEdit(h, 1).blocks[0].text).toBe('Lord, teach me');
      expect(stepEdit(h, 1).blocks[0].text).toBe('Lord, teach me to be quiet.');
      expect(stepEdit(h, 1)).toBeNull();
    });

    it('who writes without a pause gets steps of about a line, never cut inside a word', () => {
      const words = 'He was there before I was awake and He will be there when I sleep again '.repeat(4);
      const h = newHistory(at('', p('a', ''))), clock = { t: 0 };
      type(h, 'a', words, clock);
      expect(h.past.length).toBeGreaterThan(2);
      expect(h.past.length).toBeLessThan(6);
      for (let s = stepEdit(h, -1); s; s = stepEdit(h, -1)) {
        const kept = s.blocks[0].text;
        expect(words.startsWith(kept)).toBe(true);
        expect(kept === '' || /\s/.test(words[kept.length]), kept.slice(-12)).toBe(true);
      }
    });

    it('writing over the whole text is a step of its own: one Undo past the new letters brings all of it back', () => {
      const long = 'a long prayer '.repeat(20);
      const h = newHistory(at('', p('a', long)));
      recordEdit(h, at('', p('a', 'x')), 100);
      recordEdit(h, at('', p('a', 'xy')), 200);
      expect(stepEdit(h, -1).blocks[0].text).toBe('x');
      expect(stepEdit(h, -1).blocks[0].text).toBe(long);
    });

    it('something new after an Undo ends the Redo; the same state again is no step', () => {
      const h = newHistory(at('', p('a', '')));
      recordEdit(h, at('', p('a', 'one')), 0);
      stepEdit(h, -1);
      recordEdit(h, h.now, 10);
      expect(h.future).toHaveLength(1);
      recordEdit(h, at('', p('a', 'two')), 20);
      expect(h.future).toHaveLength(0);
      expect(stepEdit(h, -1).blocks[0].text).toBe('');
    });

    it('the caret goes behind what changed; to a card only the eye goes; a part gone leaves it at the end of the text above', () => {
      const a = p('a', 'Give us today our bread'), b = p('b', 'Amen'), img = { id: 'i', type: 'image', mediaId: 'm' };
      expect(placeOfStep(at('', p('a', 'Give us our bread'), b), at('', a, b))).toEqual({ id: 'a', caret: 14 });
      expect(placeOfStep(at('Dream', a), at('Dreams', a))).toEqual({ id: 'title', caret: 6 });
      expect(placeOfStep(at('', a, b), at('', a, img, b))).toEqual({ id: 'i', caret: -1 });
      expect(placeOfStep(at('', a, img, b), at('', a, b))).toEqual({ id: 'a', caret: 23 });
      expect(placeOfStep(at('', a), at('', a, b))).toEqual({ id: 'b', caret: 4 });
    });

    it('parts deleted when the app went to the background are told once, entry by entry', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const told = [];
      const purge = (eid, id) => told.push(eid + ':' + id);
      noteCutParts('e1', [{ id: 'a' }, { id: 'b' }]);
      noteCutParts('e2', [{ id: 'c' }]);
      noteCutParts('e1', [{ id: 'b' }]);
      takeCutParts(purge);
      expect(told, 'a second window opened now: the page with the Undo may still be open in the first').toEqual([]);
      vi.setSystemTime(Date.now() + 86400000);
      noteCutParts('e3', [{ id: 'd' }]);
      takeCutParts(purge);
      takeCutParts(purge);
      expect(told.sort(), 'a day later, once; what was deleted just now waits').toEqual(['e1:b', 'e2:c']);
      noteCutParts('e3', []);
      vi.useRealTimers();
      noteCutParts('e1', [{ id: 'a' }]);
      noteCutParts('e1', []);
      expect(localStorage.getItem('vot-journal-cut')).toBeNull();
    });
  });
});

describe('dates', () => {
  const NOW = 1_700_000_000_000;  // fixed reference epoch (ms)

  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => { vi.useRealTimers(); });

  /* The date-boundary hunt (2026-11-01). Instants are local wall-clock times (new Date(y, m, d, h, min)), so each case
     means the same in every zone; run under TZ=America/Denver they sit on the DST, month and year boundaries themselves.
     Elapsed hours / 24 called a visit at 23:00 the day before yesterday "1 day ago" at 08:00, under History's header
     naming that day; a day or more is now counted in calendar days. Under a day stays in hours. */
  describe('a day or more ago counts calendar days, not 24-hour blocks', () => {
    const at = (/** @type {number} */ y, /** @type {number} */ mo, /** @type {number} */ d, h = 0, mi = 0) => new Date(y, mo, d, h, mi).getTime();
    const both = (/** @type {number} */ ts, /** @type {string} */ want) => {
      expect(timeAgo(ts)).toBe(want);
      expect(relativeDate(ts)).toBe(want);
    };

    it('the day DST ended, 2026-11-01: 00:30, 01:30 and 23:30', () => {
      vi.setSystemTime(at(2026, 10, 1, 0, 30));
      both(at(2026, 9, 30, 23, 30), '2 days ago');        // Friday 23:30: 25 hours, two midnights
      vi.setSystemTime(at(2026, 10, 1, 1, 30));
      both(at(2026, 9, 31, 1, 0), 'yesterday');
      // 23:30: Saturday 00:15 is 48 h 15 min back (the repeated hour), which 24-hour blocks called "2 days ago".
      vi.setSystemTime(at(2026, 10, 1, 23, 30));
      both(at(2026, 9, 31, 0, 15), 'yesterday');
      expect(calendarDaysAgo(at(2026, 9, 31, 0, 15), Date.now())).toBe(1);
    });
  });
});

describe("a day's key", () => {
  it('is the reader\'s own calendar day from its first minute to its last, two digits each', () => {
    for (const [h, m] of [[0, 0], [12, 0], [23, 59]]) expect(dayKey(new Date(2026, 0, 5, h, m))).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(dayKey(new Date(2028, 1, 29))).toBe('2028-02-29');
  });

  it('is the same day for a plan, for the streaks and for a file name', () => {
    for (let i = 0; i < 800; i++) {
      const d = new Date(2026, 0, 1 + i, i % 24, i % 60), key = dayKey(d);
      expect([todayKey(d), _jrnDateStr(d.getTime())]).toEqual([key, key]);
      const [y, m, day] = key.split('-').map(Number);
      expect([y, m, day]).toEqual([d.getFullYear(), d.getMonth() + 1, d.getDate()]);
    }
  });
});

describe('the headings', () => {
  const data = (file, name) => new Function(readFileSync(new URL('../data/' + file, import.meta.url), 'utf8') + ';return ' + name + ';')();

  beforeAll(() => {
    globalThis.BOOKS = data('books.js', 'BOOKS');
    globalThis.BOOKS['matthew-plain'] = data('matthew-plain.js', 'MATTHEW_PLAIN');
    globalThis.BOOKS_RESTORED = data('books-restored.js', 'BOOKS_RESTORED');
    globalThis.MATTHEW = data('matthew.js', 'MATTHEW');
  });
  afterEach(() => { delete globalThis.StateStore; });
  afterAll(() => { for (const k of ['BOOKS', 'BOOKS_RESTORED', 'MATTHEW']) delete globalThis[k]; });

  /* bibles-1, -2 (12-25): 27 chapters had a heading that named something not under it, "The Fall" over Genesis 3:8, "The Gerasene
     Demoniac" over "the country of the Gadarenes". The restored headings are kept apart and matched by row, so both are read here. */
  describe('a heading stands over the verses it names', () => {
    it('every chapter has as many restored headings as plain ones', () => {
      const off = [];
      for (const [id, b] of Object.entries(globalThis.BOOKS)) for (const c of b.chapters) {
        const r = globalThis.BOOKS_RESTORED[id].chapters.find((x) => x.num === c.num);
        if (!r || r.sections.length !== c.sections.length) off.push(id + ' ' + c.num);
      }
      expect(off).toEqual([]);
    });
  });
});

/* FABLE5 [8] — canonical verse sort. A client-side view over the fetched
   result set; wrongness here silently scrambles results, so every contract
   is pinned. (The result-filter chips and their helpers left 2026-09-13.) */
describe('srchSortCanonical', () => {
  const idx = new Map([['genesis', 0], ['psalms', 18], ['john', 42]]);
  const v = (bookId, ch, vs) => ({ doc: { kind: 'verse', bookId, chapterNum: ch, verseNum: vs } });

  it('sorts by (book, chapter, verse); input array untouched', () => {
    const items = [v('john', 3, 16), v('genesis', 2, 1), v('genesis', 1, 3), v('psalms', 23, 1)];
    const sorted = srchSortCanonical(items, idx);
    expect(sorted.map((e) => e.doc.bookId + ' ' + e.doc.chapterNum + ':' + e.doc.verseNum))
      .toEqual(['genesis 1:3', 'genesis 2:1', 'psalms 23:1', 'john 3:16']);
    expect(items[0].doc.bookId).toBe('john'); // original order intact
  });
});
