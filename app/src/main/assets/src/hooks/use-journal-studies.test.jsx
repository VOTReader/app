/* 12-27: where the app opened on Highlights, Notes or Bookmarks (the page it was closed on), a mark in a Bible study was
   named from its address, "More Than A Man Ch2", for as long as the list stood there: nothing asked for the studies. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';

const { studies } = vi.hoisted(() => ({ studies: vi.fn() }));
vi.mock('../data/translations.js', () => ({ loadBibleStudies: studies }));
import { useMarkedCorpora } from './use-journal-studies.js';

const g = /** @type {any} */ (globalThis);
const NAMES = ['AnnotationStore', 'BookmarkStore', 'findEntryContext', '__votCorpus', 'BIBLE_STUDIES'];
/** @type {Record<string, any>} */ let had = {};
/** @type {any} */ let marks, bookmarks, votChanged;
const vot = { loaded: false, v: 0, getVersion: () => vot.v, subscribe: (/** @type {any} */ f) => { votChanged = f; return () => {}; } };
const said = () => document.body.textContent;
const Names = () => { const corpora = useMarkedCorpora(); return React.useMemo(() => <p>{g.findEntryContext('more-than-a-man-ch2') ? 'Section Two' : 'More Than A Man Ch2'}</p>, [corpora]); };   // eslint-disable-line react-hooks/exhaustive-deps -- as the lists keep their names
const lettersLand = () => act(async () => { vot.loaded = true; vot.v++; votChanged(); });

beforeEach(() => {
  for (const n of NAMES) had[n] = g[n];
  marks = {}; bookmarks = []; vot.loaded = false; vot.v = 0;
  g.AnnotationStore = { all: () => marks }; g.BookmarkStore = { all: () => bookmarks }; g.__votCorpus = vot; delete g.BIBLE_STUDIES;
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
