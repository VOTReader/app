// @vitest-environment node
// @ts-nocheck
/* What a plan can hold, the plans there are and were, and the shelves he picks his own from. */
import { describe, it, expect } from 'vitest';
import { bibleItems, collectionItems, planKind, startPlan, runName, wholeCollections, migrateRp1, bookTitle, LETTER_CHAIN, planStudies } from './plan-catalog.js';
import { BIBLE_CHAPTER_WORDS } from './plan-bible-words.js';
import { itemsWords, totalDays, runStatus, dayItems, resumeAt } from './plan-engine.js';
import { placeOfKey, twinKeys } from '../utils/reading-order.js';
import { pickItems, picksTracks, picksWhole, inOrder, wholeItems } from './plan-builder.js';
import { shelves, allWorks, workKey, setAll, toggleOne, stateOf, findWorks, pickedIn } from './plan-shelves.js';
import { READING_CHAIN } from './scripture-resolution.js';
import { readingName } from '../utils/plan-now.js';

describe('the plans and what they hold', () => {
  const NOW = new Date(2026, 11, 22, 9);

  describe('items', () => {
    it('chapters in order with their words; from a chapter, to a chapter', () => {
      expect(bibleItems('genesis', 1, 'revelation').length).toBe(1189);
      expect(bibleItems('genesis', 49, 'exodus', 2).map((it) => it.k)).toEqual(['genesis:49', 'genesis:50', 'exodus:1', 'exodus:2']);
      expect(bibleItems('ruth').map((it) => it.w)).toEqual(BIBLE_CHAPTER_WORDS.ruth);
      expect([bibleItems('nope'), bibleItems('exodus', 1, 'genesis')]).toEqual([[], []]);
      expect(bookTitle('matthew')).toBe('Matthew');
    });
    it('a collection has its preface first, marked, and every letter named, with words and a page', () => {
      const seven = collectionItems('seven');
      expect(seven[0]).toMatchObject({ p: 1, s: 'Volume Seven' });
      expect(seven.slice(1).some((it) => it.p)).toBe(false);
      const all = LETTER_CHAIN.flatMap(collectionItems), letters = all.filter((it) => !it.p).length;
      expect(letters).toBeGreaterThanOrEqual(729);                  // 2026-12-25; the site sync adds a new one as it is published
      expect(all.length - letters).toBe(5);   // the prefaces
      for (const it of [...LETTER_CHAIN, 'answers'].flatMap(collectionItems)) expect([it.k, it.w > 1, !!it.t, !!placeOfKey(it.k)]).toEqual([it.k, true, true, true]);
      expect([collectionItems('hm'), collectionItems('nope')]).toEqual([[], []]);   // Hidden Manna is in no order
    });
  });

  describe('the plans', () => {
    it('"Every letter" holds each once: the sixteen of The Holy Days stand in the others', () => {
      const each = LETTER_CHAIN.flatMap(collectionItems).length - collectionItems('holydays').length;
      expect(each).toBeGreaterThanOrEqual(718);                     // 2026-12-25, as Reading counts them; the site sync adds a new one as it is published
      const keys = startPlan('volumes', NOW).tracks[0].items.map((it) => it.k);
      expect([keys.length, new Set(keys).size, keys.filter((k) => k.startsWith('holy-days:')).length]).toEqual([each, each, 0]);
      expect(startPlan('everything', NOW).tracks[0].items.length).toBe(1189 + each);
      for (const b of collectionItems('holydays')) expect(keys).toContain(twinKeys().get(b.k));
    });
    it('the letters from where the reader is', () => {
      const one = collectionItems('one').map((it) => it.k.split(':')[1]);
      const at = resumeAt(planKind('volumes').tracks(), (bid, cid) => bid === 'volume-one' && cid !== one[5]);
      expect(at.k).toBe('volume-one:' + one[5]);
      expect(startPlan('volumes', NOW, { from: at.k }).tracks[0].items[0].k).toBe(at.k);
    });
    it('a preface he passed over is not where he is; the one before the next letter is', () => {
      const tracks = planKind('volumes').tracks(), items = tracks[0].items, k = (list) => list.map((it) => it.k);
      const of = (id) => items.filter((it) => it.k.startsWith(id + ':')), one = of('volume-one'), six = of('volume-six'), seven = of('volume-seven');
      expect([one, six, seven].map((v) => v.map((it) => it.p || 0).join('').replace(/0+$/, ''))).toEqual(['1', '', '1']);
      const from = (keys) => { const at = resumeAt(tracks, (bid, cid) => keys.includes(bid + ':' + cid)); return at && at.k; };
      expect(from(k(one.slice(1, 5)))).toBe(one[5].k);
      const before = k(items.slice(0, items.indexOf(seven[0])));
      expect([from(before), from(before.slice(1)), from([...before, ...k(seven.slice(1, 4))])]).toEqual([seven[0].k, seven[0].k, seven[4].k]);
      expect([from([]), from([one[0].k])]).toEqual([null, one[1].k]);
    });
    it('the plans people started before keep their names and the letters they read whole', () => {
      const names = ['gone', 'bible-year', 'gospels', 'letters-chrono', 'together-year'].map((plan) => runName({ plan }));
      expect([names.every(Boolean), new Set(names).size]).toEqual([true, 5]);   // 'gone' is the name of a plan nobody knows
      expect(runName({ plan: 'volumes', name: 'Mine' })).toBe('Mine');
      expect(wholeCollections({ plan: 'timothy', tracks: [] })).toEqual(['timothy']);
      expect(wholeCollections({ plan: 'collection', tracks: [{ items: collectionItems('rebuke') }] })).toEqual(['rebuke']);
      expect([wholeCollections({ plan: 'custom', tracks: [] }), wholeCollections({ plan: 'custom', whole: ['two', 'gone'], tracks: [] }), wholeCollections({ plan: 'psalms', tracks: [] })]).toEqual([[], ['two'], []]);
    });
  });

  describe('rp1\'s plans', () => {
    const old = [{ id: 'bible-year', start: '2026-10-01' }, { id: 'volumes', start: '2026-10-05', pace: 2 }, { id: 'nope', start: '2026-10-01' }, { id: 'bible-year', start: 'x' }];
    it('become runs: the same portions, what was read with no date, nothing missed before the move; once', () => {
      const [bible, letters] = migrateRp1(old, (b, c) => b === 'genesis' && Number(c) <= 4, [], NOW);
      expect([bible.id, bible.from, bible.known, totalDays(bible)]).toEqual(['rp1_bible-year_2026-10-01', 'rp1', '2026-12-22', 365]);
      expect(bible.ticks).toEqual({ 'genesis:1': '', 'genesis:2': '', 'genesis:3': '', 'genesis:4': '' });
      expect(dayItems(bible, 0).map((it) => it.k)).toEqual(['genesis:1', 'genesis:2', 'genesis:3']);
      expect(dayItems(letters, 0).length).toBe(2);
      expect(migrateRp1(old, () => false, [bible, letters], NOW)).toEqual([]);
      expect(runStatus(bible, NOW).finished).toBe(false);
      expect(itemsWords(letters.tracks[0].items)).toBeGreaterThan(200000);
    });
  });
});

describe("picks: what they hold, in the app's own order", () => {
  const b = (id, some = null) => ({ t: 'b', id, some }), l = (id, some = null) => ({ t: 'l', id, some }), s = (id, some = null) => ({ t: 's', id, some });
  const two = collectionItems('two').map((it) => it.k.split(':')[1]);

  describe('picks', () => {
    it('some chapters, some letters, a study; whole when nothing is left out', () => {
      expect(pickItems(b('genesis', [3, 1])).map((it) => it.k)).toEqual(['genesis:1', 'genesis:3']);
      expect(pickItems(l('two', [two[4], two[0]])).map((it) => it.t)).toEqual([collectionItems('two')[0].t, collectionItems('two')[4].t]);
      expect(pickItems(s('matthew-study', [5])).map((it) => it.k)).toEqual(['matthew:5']);
      expect(pickItems(b('jude')).length).toBe(1);
    });
    it('are read in the order the app lists them, whatever order they were tapped in', () => {
      const picks = [l('answers'), s('purity'), b('john'), l('two'), b('genesis'), l('one')];
      expect(inOrder(picks).map((p) => p.id)).toEqual(['genesis', 'john', 'one', 'two', 'purity', 'answers']);
      const [bible, rest] = picksTracks(picks);
      expect([bible.kind, bible.items[0].k, rest.kind, rest.items[0].k]).toEqual(['bible', 'genesis:1', 'letters', collectionItems('one')[0].k]);
      expect(picksTracks([l('two')]).map((t) => t.kind)).toEqual(['letters']);
      expect(picksWhole([l('two'), l('one', [two[0]]), b('john')])).toEqual(['two']);
    });
  });
});

describe('the shelves: everything there is to read, once', () => {
  const w = (key) => allWorks().find((x) => workKey(x) === key);

  describe('the shelves', () => {
    it('hold the whole corpus: every book, collection and study, Answers and the Garden', () => {
      const keys = allWorks().map(workKey);
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.filter((k) => k.startsWith('b:'))).toHaveLength(66);
      for (const v of READING_CHAIN) expect(keys).toContain('l:' + v);
      for (const s of planStudies()) expect(keys).toContain('s:' + s.id);
      expect(keys.slice(-2)).toEqual(['l:answers', 'g:garden']);
      for (const x of allWorks()) { expect(x.name, workKey(x)).toBeTruthy(); expect(wholeItems(x).length, x.name).toBeGreaterThan(0); for (const it of wholeItems(x)) expect(readingName(it).name, it.k).toBeTruthy(); }
    });
  });

  describe('picking', () => {
    it('a set, a work, one page; whole again when the last page is put back', () => {
      const gospels = shelves()[0].sets.find((s) => s.name === 'The Gospels').works;
      let p = setAll([], gospels, true);
      expect(stateOf(p, gospels)).toBe(true);
      p = toggleOne(p, w('b:john'), 3);
      expect([stateOf(p, gospels), pickedIn(p, w('b:john'))]).toEqual(['some', 20]);
      p = toggleOne(p, w('b:john'), 3);
      expect(p.find((x) => x.id === 'john').some).toBe(null);
      expect(setAll(p, gospels, false)).toEqual([]);
    });
  });

  describe('Find', () => {
    it('finds a work, a letter by its title and a chapter as one says it', () => {
      expect(findWorks('rebuke').works.map((x) => x.id)).toContain('rebuke');
      expect(findWorks('john 3').pages[0]).toMatchObject({ id: 3, name: 'John 3' });
      expect(findWorks('psalm 23').pages[0]).toMatchObject({ name: 'Psalm 23' });
      expect(findWorks('john 30').pages.some((x) => x.w.id === 'john')).toBe(false);
      expect(findWorks('the wide path').pages[0].name).toBe('The Wide Path');
      expect(findWorks('x').pages).toEqual([]);
    });
  });
});
