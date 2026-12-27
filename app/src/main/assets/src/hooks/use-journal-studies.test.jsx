/* 12-27: where the app opened on Highlights, Notes or Bookmarks (the page it was closed on), a mark in a Bible study was
   named from its address, "More Than A Man Ch2", for as long as the list stood there: nothing asked for the studies. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';

const { studies } = vi.hoisted(() => ({ studies: vi.fn() }));
vi.mock('../data/translations.js', () => ({ loadBibleStudies: studies }));
import { useJournalStudies, useMarkedCorpora } from './use-journal-studies.js';

const g = /** @type {any} */ (globalThis);
const NAMES = ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'findEntryContext', '__votCorpus', 'BIBLE_STUDIES'];
/** @type {Record<string, any>} */ let had = {};
/** @type {any} */ let marks, bookmarks, votChanged;
const vot = { loaded: false, v: 0, getVersion: () => vot.v, subscribe: (/** @type {any} */ f) => { votChanged = f; return () => {}; } };
const said = () => document.body.textContent;
const Names = () => { const corpora = useMarkedCorpora(); return React.useMemo(() => <p>{g.findEntryContext('more-than-a-man-ch2') ? 'Section Two' : 'More Than A Man Ch2'}</p>, [corpora]); };   // eslint-disable-line react-hooks/exhaustive-deps -- as the lists keep their names
const lettersLand = () => act(async () => { vot.loaded = true; vot.v++; votChanged(); });

beforeEach(() => {
  for (const n of NAMES) had[n] = g[n];
  marks = {}; bookmarks = []; vot.loaded = false; vot.v = 0;
  g.AnnotationStore = { all: () => marks }; g.BookmarkStore = { all: () => bookmarks, get: (id) => bookmarks.find((b) => b.id === id) || null };
  g.NoteStore = { get: (id) => (id === 'n1' ? { keys: ['letter:more-than-a-man-ch2:4'] } : id === 'n2' ? { keys: ['letter:the-wide-path:4'] } : null) }; g.__votCorpus = vot; delete g.BIBLE_STUDIES;
  g.findEntryContext = (/** @type {string} */ id) => (id === 'the-wide-path' || g.BIBLE_STUDIES ? { title: id } : null);
  studies.mockReset().mockImplementation(async () => { g.BIBLE_STUDIES = []; return true; });
});
afterEach(() => { cleanup(); for (const n of NAMES) { if (had[n] === undefined) delete g[n]; else g[n] = had[n]; } });

describe('useMarkedCorpora: the lists of what the reader has marked', () => {
  it.each([
    ['a highlight', () => { marks = { 'letter:more-than-a-man-ch2:0:nt:3': [{}] }; }],
    ['a bookmark', () => { bookmarks = [{ hlKey: 'letter:more-than-a-man-ch2:4' }]; }],
  ])('%s in a study: the studies are asked for once the letters are in, and the list names it again', async (_name, make) => {
    make();
    render(<Names />);
    expect(studies).not.toHaveBeenCalled();
    await lettersLand();
    expect(studies).toHaveBeenCalledTimes(1);
    expect(said()).toBe('Section Two');
  });

  it('marks in letters and in the Bible only: the studies are not loaded for them', async () => {
    marks = { 'letter:the-wide-path:2': [{}], 'bible:john:3:16': [{}], 'study:matthew-5:3': [{}] };
    render(<Names />);
    await lettersLand();
    expect(studies).not.toHaveBeenCalled();
  });

  it('a load that failed is not asked for over and over', async () => {
    marks = { 'letter:more-than-a-man-ch2:0': [{}] };
    studies.mockImplementation(async () => false);
    render(<Names />);
    await lettersLand();
    expect([studies.mock.calls.length, said()]).toEqual([1, 'More Than A Man Ch2']);
  });
});

/* 12-27: and a journal entry the app opened on: the card of a note or a bookmark made in a study had that name too. */
describe('useJournalStudies: the cards of a journal entry', () => {
  const Entry = ({ blocks }) => { useJournalStudies([{ blocks }]); return <p>{g.findEntryContext('more-than-a-man-ch2') ? 'Section Two' : 'More Than A Man Ch2'}</p>; };

  it.each([
    ['a note', { type: 'note-card', noteGroupId: 'n1' }],
    ['a bookmark', { type: 'bookmark-card', bookmarkId: 'b1' }],
  ])("%s's card on a study: the studies are asked for once the letters are in, and it is named again", async (_name, card) => {
    bookmarks = [{ id: 'b1', hlKey: 'letter:more-than-a-man-ch2' }];
    render(<Entry blocks={[{ type: 'p', text: 'Mine' }, card]} />);
    expect(studies).not.toHaveBeenCalled();
    await lettersLand();
    expect([studies.mock.calls.length, said()]).toEqual([1, 'Section Two']);
  });

  it("a study's own card asks at once; a letter's note, a deleted one and plain words never do", async () => {
    const { rerender } = render(<Entry blocks={[{ type: 'note-card', noteGroupId: 'n2' }, { type: 'note-card', noteGroupId: 'gone' }, { type: 'bookmark-card', bookmarkId: 'gone' }, { type: 'p', text: 'Mine' }]} />);
    await lettersLand();
    expect(studies).not.toHaveBeenCalled();
    vot.loaded = false;
    await act(async () => { rerender(<Entry blocks={[{ type: 'letter-card', volKey: 'study', letterId: 'purity-ch1' }]} />); });
    expect([studies.mock.calls.length, said()]).toEqual([1, 'Section Two']);
  });
});
