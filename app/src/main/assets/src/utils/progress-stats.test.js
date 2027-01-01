// @ts-nocheck — free-var corpus globals stubbed per test
/* progress-stats — the aggregation layer under the My Progress dashboard
   (and the Settings Mark-as-Read table, which shares buildProgressGroups).
   Everything here is a pure function over stubbed corpus globals, so each
   case sets exactly the free-variable surface it exercises. */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { READ_VERSION_ID, buildProgressGroups, countReadFor, groupBooks, mostAnnotatedSources, groupWordStats } from './progress-stats.js';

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
    expect(groups.map((g) => g.id)).toEqual(['volumes', 'nt', 'ot', 'studies']);

    const volumes = groupBooks(groups[0]);
    // Empty collections are dropped; present ones carry their lengths.
    expect(volumes.find((b) => b.id === 'volume-one').total).toBe(2);
    expect(volumes.find((b) => b.id === 'volume-two').total).toBe(1);
    expect(volumes.find((b) => b.id === 'volume-three')).toBeUndefined();
    // Rebuke total includes its preface.
    expect(volumes.find((b) => b.id === 'lords-rebuke').total).toBe(2);
    expect(volumes.find((b) => b.id === 'wtlb-one').total).toBe(3);

    // NT/OT read chapter counts straight off BOOKS (2 each in the fixture).
    const nt = groupBooks(groups[1]);
    expect(nt.find((b) => b.id === 'revelation').total).toBe(2);
    expect(groupBooks(groups[2]).find((b) => b.id === 'psalms').total).toBe(2);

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

