/* My Web's shelves (12-23): a tap on the Bible or on the Volumes opens what stands there. */
import { describe, it, expect } from 'vitest';
import { shelfNotes, shelfLinks, linkOnShelf, letterShelf, noteAt, describeShelf } from './shelves.js';
import { buildVotRail } from './personal-graph.js';
import { pickShelf, railFrame, FINGER_W } from '../../ui/scripture-web/rail-renderer.js';

// Genesis of 2 chapters (10 and 5 verses), Obadiah of one (5)
const BOOKS = [{ id: 'genesis', title: 'Genesis' }, { id: 'obadiah', title: 'Obadiah' }];
const CHAPTERS = [[0, 1, 0, 10], [0, 2, 10, 5], [1, 1, 15, 5]];
const cite = (v, letterId) => ({ v, volKey: 'one', letterId, key: 'one/' + letterId, title: letterId.toUpperCase(), at: [{ p: 1 }] });
const votEdges = [cite(3, 'a'), cite(12, 'a'), cite(12, 'b'), cite(16, 'c'), cite(3, 'd'), cite(3, 'b')].sort((x, y) => x.v - y.v);
const g = /** @type {any} */ ({
  total: 20, books: BOOKS, chapters: CHAPTERS, votEdges,
  chapterOfVerse: Uint16Array.from({ length: 20 }, (_, v) => (v < 10 ? 0 : v < 15 ? 1 : 2)),
});
const votRail = buildVotRail([
  { volKey: 'one', label: 'Volume One', items: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, title: 'Letter ' + id })) },
  { volKey: 'two', label: 'Volume Two', items: [{ id: 'z', title: 'Letter z' }] },
]);
const nodeOf = (id) => votRail.nodes.findIndex((n) => n.title === 'Letter ' + id);
const underlay = { count: votEdges.length, versePos: Float32Array.from(votEdges, (e) => e.v), votPos: Float32Array.from(votEdges, (e) => nodeOf(e.letterId)), records: votEdges };
const personal = /** @type {any} */ ({ votRail, underlay, graph: null });

describe('what stands on a stretch of a shelf', () => {
  it('its notes and its links, by either foot', () => {
    expect(shelfNotes(underlay, { rail: 0, lo: 10, hi: 14 }).map((i) => votEdges[i].letterId).sort()).toEqual(['a', 'b']);
    expect(shelfNotes(underlay, { rail: 1, lo: nodeOf('c'), hi: nodeOf('c') })).toHaveLength(1);
    expect(shelfNotes(null, { rail: 0, lo: 0, hi: 19 })).toEqual([]);
    const links = { count: 2, aRail: [0, 1], bRail: [1, 1], aPos: [3, 0], bPos: [2, 1] };
    expect(shelfLinks(links, { rail: 0, lo: 0, hi: 9 })).toEqual([0]);
    expect(shelfLinks(links, { rail: 1, lo: 0, hi: 2 })).toEqual([0, 1]);
    expect(shelfLinks(null, { rail: 0, lo: 0, hi: 9 })).toEqual([]);
    expect(linkOnShelf(links, 0, null)).toBe(false);
  });
  it("a letter's own place, and the note that joins it to a passage", () => {
    const s = letterShelf(personal, 'one/a');
    expect(s).toEqual({ rail: 1, lo: nodeOf('a'), hi: nodeOf('a') });
    expect(votEdges[noteAt(underlay, s, { verse: 10, verseEnd: 14 })]).toMatchObject({ v: 12, letterId: 'a' });
    expect(noteAt(underlay, s, { verse: 16, verseEnd: 16 })).toBe(-1);
    expect(letterShelf(personal, 'one/e'), 'it cites nothing').toBeNull();
    expect(letterShelf(null, 'one/a')).toBeNull();
  });
});

describe('what a tap on one opens', () => {
  it('a book: the chapters the letters cite, each naming them, two and a count', () => {
    const d = describeShelf({ book: 0 }, g, personal);
    expect(d).toMatchObject({ kind: 'shelf', title: 'Genesis', shelf: { rail: 0, lo: 0, hi: 14 } });
    expect(d.rows).toEqual([
      { title: 'Genesis 1', text: 'Letter a · Letter d · 1\u00a0more', to: { kind: 'shelf', chapterIndex: 0 } },
      { title: 'Genesis 2', text: 'Letter a · Letter b', to: { kind: 'shelf', chapterIndex: 1 } },
    ]);
  });
  it('a chapter: its stretch and the way into the reader; a book of one chapter is that chapter', () => {
    expect(describeShelf({ chapterIndex: 1 }, g, personal)).toMatchObject({ title: 'Genesis 2', shelf: { rail: 0, lo: 10, hi: 14 }, chapterIndex: 1, rows: [] });
    const one = describeShelf({ book: 1 }, g, personal);
    expect(one).toMatchObject({ chapterIndex: 2, shelf: { rail: 0, lo: 15, hi: 19 } });
    expect(one.endpoint).toMatchObject({ type: 'bible', bookId: 'obadiah', chapter: 1 });
  });
  it('a collection: its letters that cite scripture, each naming its passages', () => {
    const d = describeShelf({ segment: 0 }, g, personal);
    expect(d).toMatchObject({ title: 'Volume One', shelf: { rail: 1, lo: 0, hi: 4 } });
    expect(d.rows.map((r) => r.title)).toEqual(['Letter a', 'Letter b', 'Letter c', 'Letter d']);
    expect(d.rows[0]).toMatchObject({ text: 'Genesis 1:4 · Genesis 2:3', to: { kind: 'letter', letterKey: 'one/a' } });
    expect(describeShelf({ segment: 9 }, g, personal)).toBeNull();
    expect(describeShelf({ book: 9 }, g, personal)).toBeNull();
  });
});

describe('pickShelf: the names and ticks of either shelf are the target', () => {
  const opts = (ppv) => /** @type {any} */ ({ width: 400, height: 400, H: 400, DPR: 1, base: 330, votRail, verseTotal: 20,
    verseX: (v) => v * ppv, votX: (u) => u * ppv });
  const rails = railFrame({ H: 400, DPR: 1 }, 330);
  const under = rails.bottomY + 20, over = rails.topY - 10;
  it('under the Bible: the book while its chapters are narrow, a chapter once a finger can tell it', () => {
    expect(pickShelf(g, personal, opts(1), 12, under, 60)).toEqual({ kind: 'shelf', book: 0 });
    expect(pickShelf(g, personal, opts(FINGER_W), 12 * FINGER_W, under, 60)).toEqual({ kind: 'shelf', chapterIndex: 1 });
    expect(pickShelf(g, personal, opts(1), 300, under, 60), 'past the canon').toBeNull();
    expect(pickShelf(g, personal, opts(1), 12, rails.bottomY + 90, 60), 'below its names').toBeNull();
  });
  it('over the Volumes: the collection, a letter once a finger can tell it; one that cites nothing opens its collection', () => {
    expect(pickShelf(g, personal, opts(2), 3, over, 60)).toEqual({ kind: 'shelf', segment: 0 });
    const wide = opts(20), x = (id) => (votRail.segments[0].start + nodeOf(id) + 0.5) * 20;
    expect(pickShelf(g, personal, wide, x('b'), over, 60)).toEqual({ kind: 'letter', letterKey: 'one/b' });
    expect(pickShelf(g, personal, wide, x('e'), over, 60)).toEqual({ kind: 'shelf', segment: 0 });
  });
  it('between the shelves are the threads: nothing here', () => {
    expect(pickShelf(g, personal, opts(1), 12, (rails.topY + rails.bottomY) / 2, 60)).toBeNull();
  });
});
