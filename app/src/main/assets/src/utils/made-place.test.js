/* made-place: where the things a reader made stand in the reading order. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { keyOrder, madePlace, onShelf, placeNamed, readOrder, shelfChoices } from './made-place.js';
import { readingOrder } from './reading-order.js';

/** The first letter of a volume, by the index the build writes. @param {string} col */
const firstOf = (col) => /** @type {any} */ (readingOrder().find((p) => p.kind === 'letter' && p.col === col)).id;
/** @param {string} key */
const shelf = (key) => madePlace(key).shelf.label;

describe('madePlace', () => {
  it('names the shelf of every kind of key, before any text file is loaded', () => {
    expect(shelf('bible:isaiah:40:31')).toBe('Isaiah');
    expect(shelf('bible:matthew-plain:5:3')).toBe('Matthew');
    expect(shelf('study:matthew-5:12-s0')).toBe('Matthew Study Bible');
    expect(shelf('bible:matthew:5')).toBe('Matthew Study Bible');   // a bookmark on its chapter
    expect(shelf('letter:' + firstOf('two') + ':4')).toBe('Volume Two');
    expect(shelf('letter:' + firstOf('two') + ':4:ot:1')).toBe('Volume Two');
    expect(shelf('wtlb:' + firstOf('wtlb1') + ':0')).toBe('Words To Live By: Part One');
    expect(shelf('blessed:' + firstOf('blessed') + ':0')).toBe('The Blessed');
    expect(shelf('wtlb:' + firstOf('answers') + ':0')).toBe('Answers Only God Can Give');
    expect(shelf('journal:e1:b1')).toBe('Your journal');
    expect(['introduction', 'wtlb2-introduction', 'blessed-introduction'].map((id) => shelf('wtlb:' + id + ':0'))).toEqual(['Words To Live By: Part One', 'Words To Live By: Part Two', 'The Blessed']);
  });
  it('a chapter of a study is on its study', () => {
    const p = /** @type {any} */ (readingOrder().find((x) => x.kind === 'study' && x.studyId === 'purity'));
    expect(madePlace('letter:' + p.chapterId + ':0').shelf.id).toBe('purity');
  });
  it('a page in no order is Elsewhere, after his journal, and nothing throws', () => {
    for (const k of ['letter:no-such-letter:0', 'bible:nobook:1:1', 'odd', '']) expect(shelf(k)).toBe('Elsewhere');
    expect(['letter:gone:0', 'journal:e:b', 'bible:genesis:1:1'].sort(readOrder)).toEqual(['bible:genesis:1:1', 'journal:e:b', 'letter:gone:0']);
  });
  it('orders as it is read: the Bible, the Volumes, the studies, Answers', () => {
    const keys = ['wtlb:' + firstOf('answers') + ':0', 'study:matthew-5:3', 'letter:' + firstOf('two') + ':0', 'letter:' + firstOf('one') + ':0', 'bible:acts:2:1', 'bible:isaiah:40:31', 'bible:isaiah:40:4', 'bible:isaiah:9:6'];
    expect([...keys].sort(readOrder)).toEqual([...keys].reverse());
  });
});

describe('keyOrder', () => {
  // lane marks 12-27: a highlight over a page he had added a paragraph to read in the order the paragraphs were written
  it('his journal page in the order it stands, a paragraph written later between two others', () => {
    /** @type {any} */ (globalThis).JournalStore = { get: (/** @type {string} */ id) => (id === 'j_1' ? { blocks: [{ id: 'b_100_a' }, { id: 'b_300_c' }, { id: 'b_200_b' }] } : null) };
    try {
      expect(['journal:j_1:b_100_a', 'journal:j_1:b_200_b', 'journal:j_1:b_300_c'].sort(keyOrder)).toEqual(['journal:j_1:b_100_a', 'journal:j_1:b_300_c', 'journal:j_1:b_200_b']);
      expect(['journal:gone:b_2', 'journal:gone:b_1'].sort(keyOrder)).toEqual(['journal:gone:b_1', 'journal:gone:b_2']);
    } finally { delete /** @type {any} */ (globalThis).JournalStore; }
  });
  it('numbers as numbers, a verse before its notes, a prophecy card in its own order', () => {
    expect(['bible:john:3:10', 'bible:john:3:9'].sort(keyOrder)).toEqual(['bible:john:3:9', 'bible:john:3:10']);
    expect(['study:matthew-5:13', 'study:matthew-5:12-s0', 'study:matthew-5:12'].sort(keyOrder)).toEqual(['study:matthew-5:12', 'study:matthew-5:12-s0', 'study:matthew-5:13']);
    expect(['letter:x:4:vot:0', 'letter:x:4:nt:0', 'letter:x:4:intro:0'].sort(keyOrder)).toEqual(['letter:x:4:intro:0', 'letter:x:4:nt:0', 'letter:x:4:vot:0']);
  });
});

describe('shelfChoices', () => {
  const at = (/** @type {string[]} */ ...keys) => keys.map((k) => k.split(' ').map(madePlace));
  it('is empty when everything is on one shelf', () => {
    expect(shelfChoices(at('bible:isaiah:1:1', 'bible:isaiah:2:1'))).toEqual([]);
  });
  it('lists what holds something, in reading order, and a part of more than one shelf whole', () => {
    const places = at('letter:' + firstOf('two') + ':0', 'bible:acts:2:1', 'bible:isaiah:40:31', 'bible:isaiah:9:6', 'journal:e:b');
    expect(shelfChoices(places).map((s) => [s.label, s.meta])).toEqual([['Everywhere', '5'], ['All of the Bible', '3'], ['Isaiah', '2'], ['Acts', '1'], ['Volume Two', '1'], ['Your journal', '1']]);
    expect(places.filter((p) => onShelf(p, 'part:bible'))).toHaveLength(3);
    expect(places.filter((p) => onShelf(p, 'isaiah'))).toHaveLength(2);
    expect(places.filter((p) => onShelf(p, ''))).toHaveLength(5);
  });
  it('a link stands at both its ends, and is counted once', () => {
    const places = at('bible:acts:2:1 bible:isaiah:40:31', 'bible:isaiah:9:6 bible:isaiah:11:1');
    expect(shelfChoices(places).map((s) => [s.label, s.meta])).toEqual([['Everywhere', '2'], ['Isaiah', '2'], ['Acts', '1']]);
    expect(places.map((p) => onShelf(p, 'acts'))).toEqual([true, false]);
  });
});

describe('placeNamed', () => {
  /** @type {any} */ let prev;
  // @ts-ignore -- a classic script: it sets window.VotSearchData
  beforeAll(async () => { prev = window.VotSearchData; await import('../../search-data.js'); });
  afterAll(() => { window.VotSearchData = prev; });
  /** @param {string} typed @param {string} key */
  const names = (typed, key) => { const p = placeNamed(typed); return !!p && p.is(key); };
  it('a chapter, however its book is written', () => {
    for (const typed of ['isa 40', 'Isaiah 40', 'is 40']) expect(names(typed, 'bible:isaiah:40:31'), typed).toBe(true);
    expect(names('isa 40', 'bible:isaiah:41:1')).toBe(false);
    expect(names('isa 40', 'bible:isaiah:4:1')).toBe(false);
    expect(names('1 cor 13', 'bible:1corinthians:13:4')).toBe(true);
  });
  it('a verse, a range, and both Matthews', () => {
    expect(names('jn 3:16', 'bible:john:3:16')).toBe(true);
    expect(names('jn 3:16', 'bible:john:3:17')).toBe(false);
    expect(names('jn 3:16', 'bible:john:3')).toBe(false);
    expect(names('1 cor 13:4-7', 'bible:1corinthians:13:6')).toBe(true);
    for (const k of ['bible:matthew-plain:5:3', 'study:matthew-5:3', 'study:matthew-5:3-s0']) expect(names('matt 5:3', k), k).toBe(true);
  });
  it('a link\'s passage of several verses, by each of them', () => {
    const at = (/** @type {string} */ typed) => ['bible:john:3:16-18', 'study:matthew-5:3-5'].map((k) => names(typed, k));
    for (const typed of ['jn 3:16', 'jn 3:17', 'jn 3:18', 'jn 3:18-20', 'jn 3']) expect(at(typed), typed).toEqual([true, false]);
    for (const typed of ['jn 3:15', 'jn 3:19', 'jn 4']) expect(at(typed), typed).toEqual([false, false]);
    expect(at('matt 5:4')).toEqual([false, true]);
    expect(names('jn 3:17', 'bible:john:3:16:12-40')).toBe(false);   // letters 12 to 40 of verse 16
  });
  it('words that name no place are no place', () => {
    for (const typed of ['', 'love', 'living water', 'volume two']) expect(placeNamed(typed), typed).toBeNull();
  });
  it('says the place as he would have written it', () => {
    expect(['isa 40', 'jn 3:16', '1 cor 13:4-7'].map((t) => /** @type {any} */ (placeNamed(t)).said)).toEqual(['isaiah 40', 'john 3:16', '1 corinthians 13:4-7']);
  });
});
