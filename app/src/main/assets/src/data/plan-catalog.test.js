// @ts-nocheck
/* plan-catalog — what a plan can hold, from the tables the build writes, and the plans there are and were. */
import { describe, it, expect } from 'vitest';
import { bibleItems, collectionItems, studyItems, planStudies, PLAN_KINDS, planKind, startPlan, runName, wholeCollections, migrateRp1, bookTitle, LETTER_CHAIN } from './plan-catalog.js';
import { BIBLE_CHAPTER_WORDS } from './plan-bible-words.js';
import { itemsWords, totalDays, runStatus, dayItems, resumeAt } from './plan-engine.js';
import { readingOrder, placeKey, placeOfKey, twinKeys } from '../utils/reading-order.js';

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
  it('the studies too; the Matthew Study Bible is Matthew by chapter', () => {
    expect(planStudies().map((s) => s.id)).toContain('matthew-study');
    expect(studyItems('matthew-study').map((it) => it.k)[4]).toBe('matthew:5');
    for (const s of planStudies()) for (const it of studyItems(s.id)) expect(placeOfKey(it.k)).toBeTruthy();
    // Everything but the Garden and Matthew's second telling can be in a plan.
    const all = [...bibleItems('genesis', 1, 'revelation'), ...LETTER_CHAIN.flatMap(collectionItems), ...planStudies().flatMap((s) => studyItems(s.id)), ...collectionItems('answers')].map((it) => it.k);
    expect(readingOrder().filter((p) => !p.kind.startsWith('garden')).map(placeKey)).toEqual(all);
  });
});

describe('the plans', () => {
  it('the start page\'s seven: whole, in order, counting only their own reading', () => {
    expect(PLAN_KINDS.map((k) => [k.name, totalDays(startPlan(k.id, NOW))])).toEqual([['The Bible', 365], ['Old and New Testament', 365], ['New Testament', 90], ['Psalms', 30], ['John', 21], ['The Volumes of Truth', 111], ['Everything', 365]]);
    for (const k of PLAN_KINDS) {
      const run = startPlan(k.id, NOW);
      expect([run.name, run.countAnywhere, run.start, runName(run)]).toEqual([k.name, false, '2026-12-22', k.name]);
      for (let d = 0; d < totalDays(run); d++) expect(dayItems(run, d).length).toBeGreaterThan(0);
    }
    expect(startPlan('volumes', NOW, { anywhere: true })).toMatchObject({ countAnywhere: true, countFrom: '2026-12-22' });
    expect(startPlan('nope', NOW)).toBe(null);
  });
  it('"Every letter" holds each once: the sixteen of The Holy Days stand in the others', () => {
    const each = LETTER_CHAIN.flatMap(collectionItems).length - collectionItems('holydays').length;
    expect(each).toBeGreaterThanOrEqual(718);                     // 2026-12-25, as Reading counts them; the site sync adds a new one as it is published
    const keys = startPlan('volumes', NOW).tracks[0].items.map((it) => it.k);
    expect([keys.length, new Set(keys).size, keys.filter((k) => k.startsWith('holy-days:')).length]).toEqual([each, each, 0]);
    expect(startPlan('everything', NOW).tracks[0].items.length).toBe(1189 + each);
    for (const b of collectionItems('holydays')) expect(keys).toContain(twinKeys().get(b.k));
  });
  it('John is a chapter a day', () => {
    const run = startPlan('john', NOW);
    expect(Array.from({ length: 21 }, (_, d) => dayItems(run, d).map((it) => it.k).join())).toEqual(Array.from({ length: 21 }, (_, d) => 'john:' + (d + 1)));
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
    expect(['bible-year', 'gospels', 'letters-chrono', 'together-year', 'gone'].map((plan) => runName({ plan }))).toEqual(['Bible in a Year', 'The Gospels', 'Letters by date', 'Volumes and Scriptures in a year', 'Reading plan']);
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
