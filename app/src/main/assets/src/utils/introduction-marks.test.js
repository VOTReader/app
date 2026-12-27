// @ts-nocheck - corpus and store globals, set for the file
/* words-3 (2026-12-25): the Introductions of Words To Live By: Part One, Part Two and The Blessed were all marked under wtlb:introduction:<n>. A mark on one was
   painted in the other two, and Yours, copies and links named Part One. Here a reader's four stores from before, filled on every paragraph of the three. */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { COL_BY_KEY, findEntryContext } from '../data/scripture-resolution.js';
import { introductionPlaces, moveIntroductionMarks } from './introduction-marks.js';
import { studyMarksMoved } from './study-mark-moves.js';
import { formatBDomText, formatBRefScan } from './format-b-dom-text.js';
import { keyIdOf, sharedIdOf } from './hl-keys.js';

const g = globalThis, had = {}, BOOKS = { wtlb1: 'WTLB_ONE', wtlb2: 'WTLB_TWO', blessed: 'THE_BLESSED' };
/** What a page of each draws. */ const drawn = {};
const keyIn = (book, n) => 'wtlb:' + (book === 'wtlb1' ? '' : book + '-') + 'introduction:' + n;
/** Words of paragraph n that only this book has there, as a selection takes them. */
const pick = (book, n) => { const t = drawn[book][n], start = Math.min(3, t.length - 8); return { start, end: Math.min(t.length, start + 60), text: t.slice(start, start + 60) }; };
const SPOTS = [...[0, 1, 2].map((n) => ['wtlb1', n]), ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => ['wtlb2', n]), ['blessed', 0]];

beforeAll(() => {
  const box = {};
  for (const f of ['wtlb-one', 'wtlb-two', 'the-blessed']) runInNewContext(readFileSync(resolve('app/src/main/assets/src/data', f + '.js'), 'utf8'), box);
  for (const [volKey, name] of Object.entries(BOOKS)) {
    had[name] = g[name]; g[name] = box[name];
    const ps = box[name].find((e) => e.id === 'introduction').paragraphs, refs = formatBRefScan(ps, false).perParagraph;
    drawn[volKey] = ps.map((p, i) => formatBDomText(p.text, { refs: refs[i] }));
  }
});
afterAll(() => { for (const k in had) if (had[k] === undefined) delete g[k]; else g[k] = had[k]; });

/** The stores as they were: everything under the one key. A highlight, a note, a bookmark on words and both kinds of link end on each paragraph of the three. */
function library() {
  const annotations = {}, notes = {}, bookmarks = [], links = [], john = { type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16 };
  for (const [book, n] of SPOTS) {
    const at = pick(book, n), key = 'wtlb:introduction:' + n, id = book + n, col = COL_BY_KEY.get(book);
    (annotations[key] ||= []).push({ id: 'h' + id, groupId: 'g' + id, kind: 'highlight', color: 'green', ...at, created: 5, updated: 5 });
    notes['g' + id] = { groupId: 'g' + id, keys: [key], body: 'note ' + id, fullText: at.text, created: 5, updated: 5 };
    bookmarks.push({ id: 'b' + id, hlKey: key + ':' + at.start + '-' + at.end, label: at.text, text: at.text, created: 5 });
    // the end words were selected for: always Part One's screen; the end that was gone to: its own
    links.push({ id: 'l' + id, source: { type: 'wtlb', key, letterId: 'introduction', entryId: 'introduction', screen: 'wtlb-one-entry', collection: 'Words To Live By: Part One', volKey: 'wtlb1', ...at }, target: john, created: 5 });
    links.push({ id: 't' + id, source: john, target: { type: col.kind, key, entryId: 'introduction', screen: col.letterScreen, collection: col.label, volKey: book, label: 'Introduction', preview: '' }, created: 5 });
  }
  bookmarks.push({ id: 'page', hlKey: 'wtlb:introduction', label: 'Introduction', created: 5 });
  annotations['wtlb:devotion:0'] = [{ id: 'other', groupId: 'other', kind: 'highlight', start: 0, end: 4, text: 'What', created: 5 }];
  return { annotations, notes, bookmarks, links };
}

describe('the marks of three Introductions go each to its own book', () => {
  it('every one stands on its words, in the book it was made in, and none is lost', () => {
    const before = library(), after = studyMarksMoved(introductionPlaces(), before);
    for (const [book, n] of SPOTS) {
      const id = book + n, key = keyIn(book, n), at = pick(book, n), col = COL_BY_KEY.get(book);
      expect(after.annotations[key].filter((a) => a.id === 'h' + id), id).toHaveLength(1);
      expect(drawn[book][n].slice(at.start, at.end)).toBe(after.annotations[key].find((a) => a.id === 'h' + id).text);
      expect((after.notes['g' + id]).keys, id).toEqual([key]);
      expect(after.bookmarks.find((b) => b.id === 'b' + id).hlKey).toBe(key + ':' + at.start + '-' + at.end);
      const says = { key, screen: col.letterScreen, volKey: book, collection: col.label, type: col.kind };
      expect(after.links.find((l) => l.id === 'l' + id).source, id).toMatchObject({ ...says, start: at.start, text: at.text });
      expect(after.links.find((l) => l.id === 't' + id).target, id).toMatchObject(says);
    }
    expect(Object.values(after.annotations).flat()).toHaveLength(SPOTS.length + 1);
    expect(after.bookmarks).toHaveLength(before.bookmarks.length);
    expect(after.links).toHaveLength(before.links.length);
  });

  it('a bookmark on the whole page has no words and stays with Part One; other keys are not touched', () => {
    const before = library(), after = studyMarksMoved(introductionPlaces(), before);
    expect(after.bookmarks.find((b) => b.id === 'page')).toBe(before.bookmarks.at(-1));
    expect(after.annotations['wtlb:devotion:0']).toBe(before.annotations['wtlb:devotion:0']);
  });

  it('a second pass, on this phone or another, moves nothing', () => {
    const before = library(), once = { ...before, ...studyMarksMoved(introductionPlaces(), before) };
    expect(studyMarksMoved(introductionPlaces(), once)).toEqual({ moved: 0 });
  });

  it('words that stand in two of them stay with Part One, unless the link says which book was opened', () => {
    const { rangesOf, endOf } = introductionPlaces(), t = 'The Lord', e = { key: 'wtlb:introduction:0', text: t };
    expect(rangesOf(e.key, t, 900, 908)).toBe(null);
    expect(endOf(e)).toBe(e);
    expect(endOf({ ...e, type: 'blessed', screen: 'blessed-entry' }).key).toBe('wtlb:blessed-introduction:0');
    expect(rangesOf('wtlb:introduction:12', 'x', 0, 1)).toBe(null);   // no book has it: as it is
    expect(rangesOf('wtlb:devotion:0', 'What', 0, 4)).toBe(null);
  });

  it('what is marked `gone` (its words left the book: study-mark-moves.js) stays where it is, on every pass', () => {
    const at = pick('wtlb2', 5), gone = (/** @type {any} */ x) => ({ ...x, gone: 1 }), key = 'wtlb:introduction:5', end = { type: 'wtlb', key, entryId: 'introduction', ...at };
    const data = { annotations: { [key]: [gone({ id: 'h', groupId: 'g', kind: 'highlight', ...at })] }, notes: {}, bookmarks: [], links: [{ id: 'l', source: gone(end), target: { type: 'bible', key: 'bible:john:3:16' } }] };
    expect(studyMarksMoved(introductionPlaces(), data)).toEqual({ moved: 0 });
    expect(introductionPlaces().endOf(end).key).toBe('wtlb:wtlb2-introduction:5');
  });

  it('a mark whose place is off goes by its words', () => {
    const at = pick('blessed', 0), { rangesOf } = introductionPlaces();
    expect(rangesOf('wtlb:introduction:0', at.text, at.start + 40, at.end + 40)[0].key).toBe('wtlb:blessed-introduction:0');
  });
});

describe('when it runs', () => {
  const NAMES = ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore'];
  /** The four stores over `data`, and the letters' store. */
  function phone(data, loaded) {
    const w = { data, __votCorpus: { loaded, subs: new Set(), subscribe(f) { this.subs.add(f); return () => this.subs.delete(f); }, land() { this.loaded = true; this.subs.forEach((f) => f()); } } };
    ['annotations', 'notes', 'bookmarks', 'links'].forEach((n, i) => { w[NAMES[i]] = { [n === 'bookmarks' ? 'records' : 'all']: () => w.data[n], replaceAll: vi.fn((x) => { w.data[n] = x; }) }; });
    return w;
  }
  afterEach(() => vi.restoreAllMocks());
  it('once the letters have landed, and again after a backup from before came in', () => {
    const w = phone(library(), false);
    moveIntroductionMarks(w);
    expect(w.AnnotationStore.replaceAll).not.toHaveBeenCalled();
    w.__votCorpus.land();
    expect(w.data.annotations[keyIn('blessed', 0)]).toHaveLength(1);
    w.data = library();
    w.__votCorpus.land();
    expect(w.data.annotations[keyIn('wtlb2', 7)]).toHaveLength(1);
    w.__votCorpus.land();
    expect(w.AnnotationStore.replaceAll).toHaveBeenCalledTimes(2);
  });
  it('and at once when they are there already', () => {
    const w = phone(library(), true);
    moveIntroductionMarks(w);
    expect(w.data.annotations[keyIn('wtlb2', 3)]).toHaveLength(1);
  });
});

describe('an Introduction’s key names its book', () => {
  it('there and back, for the one id different texts share', () => {
    expect(['wtlb1', 'wtlb2', 'blessed', undefined].map((v) => keyIdOf('introduction', v))).toEqual(['introduction', 'wtlb2-introduction', 'blessed-introduction', 'introduction']);
    expect(keyIdOf('devotion', 'wtlb2')).toBe('devotion');
    expect(sharedIdOf('wtlb2-introduction').slice(1)).toEqual(['wtlb2', 'introduction']);
    expect(sharedIdOf('introduction')).toBe(null);
  });
  it('a key opens the book it names, with the entry’s own id; the bare one opens Part One as every old link does', () => {
    const at = (id, kind) => { const c = findEntryContext(id, kind); return [c.screen, c.collection, c.id, c.entry === g[BOOKS[c.screen === 'wtlb-one-entry' ? 'wtlb1' : c.screen === 'wtlb-two-entry' ? 'wtlb2' : 'blessed']].find((e) => e.id === 'introduction')]; };
    expect(at('introduction', 'wtlb')).toEqual(['wtlb-one-entry', 'Words To Live By: Part One', 'introduction', true]);
    expect(at('wtlb2-introduction', 'wtlb')).toEqual(['wtlb-two-entry', 'Words To Live By: Part Two', 'introduction', true]);
    expect(at('blessed-introduction', 'wtlb')).toEqual(['blessed-entry', 'The Blessed', 'introduction', true]);
    expect(at('introduction', 'blessed')).toEqual(['blessed-entry', 'The Blessed', 'introduction', true]);
  });
});
