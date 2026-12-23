// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* ChapterIndex tests — Wave 0 MISC-SCREENS items (1) + (2).
   ──────────────────────────────────────
   (1) Back affordance mislabeled "← Books": when the index was reached
       from a scripture genre (or Studies / Home for Matthew), the tooltip
       + TalkBack label must name the REAL destination. The destination
       NAME arrives as the backLabel prop; the component only owns honest
       rendering of it.
   (2) Current-chapter marker was silently coupled to the unrelated
       reading-dot setting (settings.showReadingDot gates the resume dot
       in the top nav — nothing else). The route-level selection logic is
       extracted to the pure helper chapterIndexCurrentChapter so the
       decoupling is pinned here.
*/

import { describe, it, expect, afterEach, vi } from 'vitest';
import { utilityNav } from '../components/RootNav.jsx';
import * as ReactDOM from 'react-dom';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ChapterIndex } from './ChapterIndex.jsx';
import { LibraryNav } from '../components/LibraryNav.jsx';
import * as routes from '../screen-routes.jsx';
import { countItemWords, readingMinutes } from '../../utils/word-count.js';

const GLOBALS = ['ScreenLayout', 'HomeBtn', 'NavButtons', 'LibraryNav',
  'countItemWords', 'readingMinutes', 'ReadingStatsStore'];

function setupGlobals() {
  globalThis.ScreenLayout = ({ children, navChildren, utility }) => (<div>{utility ? utilityNav(utility) : navChildren}{children}</div>);
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  // The REAL shared nav — the back-button assertions below are the contract
  // ChapterIndex delegates to it, so stubbing it would test nothing.
  globalThis.LibraryNav = LibraryNav;
  // jsdom lacks scrollIntoView; the mount effect scrolls the current card
  // into view on a timer.
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const BOOK = {
  id: 'psalms',
  title: 'Psalms',
  subtitle: '150 Chapters',
  chapters: [
    { num: 1, title: 'Blessed Is the Man' },
    { num: 2, title: 'The Reign of the Anointed' },
    { num: 3, title: 'A Psalm of David' },
  ],
};

const renderIndex = (props = {}) => render(
  <ChapterIndex
    book={BOOK}
    onSelect={() => {}}
    onBack={() => {}}
    currentChapter={null}
    isRead={() => false}
    markAsReadEnabled={false}
    theme="dark"
    onThemeChange={() => {}}
    {...props}
  />
);

const backBtn = () => document.querySelector('.nav-back-icon');

describe('ChapterIndex — back affordance names the real destination', () => {
  it('falls back to "Back to Books" when no backLabel is given (legacy call sites)', () => {
    setupGlobals();
    renderIndex();
    expect(backBtn().getAttribute('aria-label')).toBe('Back to Books');
    expect(backBtn().getAttribute('title')).toBe('Back to Books');
  });

  it('names the genre destination in tooltip + TalkBack label when backLabel is passed', () => {
    setupGlobals();
    renderIndex({ backLabel: 'Poetry & Wisdom' });
    expect(backBtn().getAttribute('aria-label')).toBe('Back to Poetry & Wisdom');
    expect(backBtn().getAttribute('title')).toBe('Back to Poetry & Wisdom');
  });
});

describe('ChapterIndex — current-chapter marker', () => {
  it('marks only the current chapter row as current', () => {
    setupGlobals();
    renderIndex({ currentChapter: 2 });
    const rows = document.querySelectorAll('.ui-group .sty-row');
    expect(rows).toHaveLength(3);
    expect([...rows].map((r) => r.getAttribute('aria-current'))).toEqual([null, 'true', null]);
  });

  it('names a row by its number and heading, and an untitled one "Chapter 4"', () => {
    setupGlobals();
    renderIndex({ book: { ...BOOK, chapters: [...BOOK.chapters, { num: 4, title: '' }] } });
    const rows = [...document.querySelectorAll('.ui-group .sty-row')];
    expect(rows[0].querySelector('.ui-row-title').textContent).toBe('Blessed Is the Man');
    expect(rows[0].querySelector('.ui-row-num').textContent).toBe('Chapter 1');
    expect(rows[0].querySelector('.ui-row-num .sr-only').textContent).toBe('Chapter ');
    expect(rows[0].querySelector('.ui-row-meta')).toBeNull();
    expect(rows[3].querySelector('.ui-row-num')).toBeNull();
    expect(rows[3].querySelector('.ui-row-title').textContent).toBe('Chapter 4');
    expect(rows[3].querySelector('.ui-row-meta')).toBeNull();
  });

  it('a longer book has one way to a chapter too, its row: no second picker of numbers above them (Corbin 12-22)', () => {
    setupGlobals();
    const onSelect = vi.fn();
    const long = { id: 'x', title: 'Long', chapters: Array.from({ length: 9 }, (_, i) => ({ num: i + 1, title: 'T' + (i + 1), verses: [] })) };
    renderIndex({ book: long, onSelect, markAsReadEnabled: true, isRead: (n) => n < 3, currentChapter: 4 });
    expect(document.querySelector('nav.ch-grid, .ch-num')).toBeNull();
    const rows = [...document.querySelectorAll('.ui-group .sty-row')];
    expect(rows).toHaveLength(9);
    expect(rows.filter((r) => r.getAttribute('aria-current')).map((r) => r.querySelector('.ui-row-title').textContent)).toEqual(['T4']);
    fireEvent.click(rows[6]);
    expect(onSelect).toHaveBeenCalledWith(7);
  });

  it('says where to go next only once there is progress: none at zero, Continue, Up next', () => {
    setupGlobals();
    renderIndex({ markAsReadEnabled: true, isRead: () => false });
    expect(document.querySelector('.sty-next')).toBeNull();
    cleanup();
    renderIndex({ currentChapter: 2 });
    expect(document.querySelector('.sty-next .ui-eyebrow').textContent).toBe('Continue');
    expect(document.querySelector('.sty-next .ui-row-title').textContent).toBe('The Reign of the Anointed');
    cleanup();
    renderIndex({ markAsReadEnabled: true, isRead: (n) => n === 1 });
    expect(document.querySelector('.sty-next .ui-eyebrow').textContent).toBe('Up next');
    expect(document.querySelector('.ui-label-aside'), 'nothing on the page counts what has been read (Corbin 12-22)').toBeNull();
    expect(document.querySelector('.ui-row-mark')).toBeNull();
  });

  it('cancels the delayed current-card scroll when navigation unmounts the index', () => {
    vi.useFakeTimers();
    setupGlobals();
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView');
    const view = renderIndex({ currentChapter: 2 });
    view.unmount();
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(scrollSpy).not.toHaveBeenCalled();
    scrollSpy.mockRestore();
  });
});

describe('ChapterIndex — "N min" reading-time chip', () => {
  // 460 words at the 230-wpm default → 2 min; at a measured 100 wpm → 5 min.
  const words = (n) => Array.from({ length: n }, () => 'w').join(' ');
  const WORDY_BOOK = {
    ...BOOK,
    chapters: [{ num: 1, title: 'One', sections: [{ verses: [{ n: 1, text: words(460) }] }] }],
  };

  it('renders the chip from the chapter word count at the default pace', () => {
    setupGlobals();
    globalThis.countItemWords = countItemWords;
    globalThis.readingMinutes = readingMinutes;
    renderIndex({ book: WORDY_BOOK });
    expect(document.querySelector('.idx-min-chip').textContent).toBe('2 min');
  });

  it('uses the measured pace when ReadingStatsStore has one', () => {
    setupGlobals();
    globalThis.countItemWords = countItemWords;
    globalThis.readingMinutes = readingMinutes;
    globalThis.ReadingStatsStore = { measuredWpm: () => 100 };
    renderIndex({ book: WORDY_BOOK });
    expect(document.querySelector('.idx-min-chip').textContent).toBe('5 min');
  });

  it('renders no chip when the word counters are absent (guard path)', () => {
    setupGlobals();
    renderIndex({ book: WORDY_BOOK });
    expect(document.querySelector('.idx-min-chip')).toBeNull();
  });

  it('uses word-weighted frontier progress for percent and time left', () => {
    setupGlobals();
    globalThis.countItemWords = countItemWords;
    globalThis.readingMinutes = readingMinutes;
    globalThis.ReadingStatsStore = {
      measuredWpm: () => null,
      getProgress: () => ({ b: 4, c: [0, 1], w: 100, tw: 1000, t: 1 }),
    };
    renderIndex({ book: WORDY_BOOK, progressKeyFor: () => 'v1:psalms:1' });
    expect(document.querySelector('.idx-min-chip').textContent).toBe('10% read · 4 min left');
  });
});

/* C2-C [C7] / BACKLOG [29a] — the commentary-weight badge. The minute chip is
   contractually blind to study panels (word-count.js counts verse text only,
   by design), so a chapter carrying several times its own length in letter
   excerpts reads as an ordinary chapter from the index. This is the SECOND
   chip that says so, and only the study index passes the measured table. */
describe('ChapterIndex — commentary-weight chip', () => {
  const noteChips = () => [...document.querySelectorAll('.idx-note-chip')].map((c) => c.textContent);

  it('renders nothing when no table is passed (every Bible book index)', () => {
    setupGlobals();
    renderIndex();
    expect(noteChips()).toEqual([]);
  });

  it('states a plain count of notes per chapter, and nothing for a chapter with none', () => {
    setupGlobals();
    const withNotes = { ...BOOK, chapters: [
      { num: 1, title: 'One', votNotes: [{}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}] },
      { num: 2, title: 'Two', votNotes: [] },
      { num: 3, title: 'Three', votNotes: [{}] },
    ] };
    renderIndex({ book: withNotes, noteWeights: { 1: 0.49, 2: 0, 3: 8.43 } });
    expect(noteChips()).toEqual(['12 notes', '1 note']);
  });

  it('draws no badge when the chapters carry no note list, and no caption about ratios', () => {
    setupGlobals();
    renderIndex({ noteWeights: { 1: 2.14 } });
    expect(noteChips()).toEqual([]);
    expect(document.querySelector('.idx-note-legend')).toBeNull();
    expect(document.body.textContent).not.toMatch(/×/);
  });

  it('sits alongside the minute chip without displacing it', () => {
    setupGlobals();
    globalThis.countItemWords = countItemWords;
    globalThis.readingMinutes = readingMinutes;
    const WORDY = { ...BOOK, chapters: [{ num: 1, title: 'One', votNotes: [{}, {}, {}], sections: [{ verses: [{ n: 1, text: Array.from({ length: 460 }, () => 'w').join(' ') }] }] }] };
    renderIndex({ book: WORDY, noteWeights: { 1: 3.58 } });
    const card = document.querySelector('.ui-group .sty-row');
    expect(card.querySelector('.idx-min-chip').textContent).toBe('2 min');
    expect(card.querySelector('.idx-note-chip').textContent).toBe('3 notes');
  });

  it('holds each middot to the fact before it, so a wrapped fact never starts its line with one (lw-ui-8)', () => {
    setupGlobals();
    globalThis.countItemWords = countItemWords;
    globalThis.readingMinutes = readingMinutes;
    const WORDY = { ...BOOK, chapters: [{ num: 1, title: 'One', votNotes: [{}, {}, {}], sections: [{ verses: [{ n: 1, text: Array.from({ length: 460 }, () => 'w').join(' ') }] }] }] };
    renderIndex({ book: WORDY, noteWeights: { 1: 3.58 } });
    const card = document.querySelector('.ui-group .sty-row');
    expect(card.textContent).toContain('2 min\u00a0· 3 notes');
    expect(card.textContent).not.toMatch(/ · /);
  });
});

describe('MATTHEW_NOTE_RATIO — the measured table', () => {
  it('covers all 28 chapters and reproduces the two extremes [29a] recorded', async () => {
    const { MATTHEW_NOTE_RATIO } = await import('../../utils/matthew-note-weight.js');
    expect(Object.keys(MATTHEW_NOTE_RATIO)).toHaveLength(28);
    expect(MATTHEW_NOTE_RATIO[2]).toBe(0);        // no votNotes at all
    expect(MATTHEW_NOTE_RATIO[24]).toBe(8.43);    // the heaviest chapter
    for (let n = 1; n <= 28; n++) expect(typeof MATTHEW_NOTE_RATIO[n]).toBe('number');
  });
});

describe('chapterIndexCurrentChapter — where the reader is in a book (route helper)', () => {
  it('is the chapter read last in it, whatever has been read since', () => {
    expect(routes.chapterIndexCurrentChapter('psalms', { psalms: 23, genesis: 4 })).toBe(23);
  });
  it('is nothing in a book not begun', () => {
    expect(routes.chapterIndexCurrentChapter('psalms', { genesis: 4 })).toBe(null);
  });
});

describe('ChapterIndex — a psalm by its number (12-23)', () => {
  const long = { ...BOOK, chapters: Array.from({ length: 150 }, (_, i) => ({ num: i + 1, title: 'Psalm title ' + (i + 1) })) };
  afterEach(() => { delete globalThis.ReactDOM; delete globalThis.SCRIPTURE_GENRES; });

  it('the Psalms offer "Go to a psalm"; the one he is in opens too, and there is no other book to choose', () => {
    setupGlobals();
    globalThis.ReactDOM = ReactDOM;
    globalThis.SCRIPTURE_GENRES = { ot: [], nt: [] };
    const onSelect = vi.fn();
    const r = renderIndex({ book: long, onSelect, currentChapter: 23 });
    fireEvent.click(r.getByRole('button', { name: 'Go to a psalm' }));
    expect(r.getByRole('dialog', { name: 'Psalms' })).toBeTruthy();
    expect(r.queryByRole('button', { name: 'Another book' })).toBeNull();
    fireEvent.click(r.getByRole('button', { name: 'Psalm 119' }));
    expect(onSelect).toHaveBeenLastCalledWith(119);
    expect(r.queryByRole('dialog')).toBeNull();
    fireEvent.click(r.getByRole('button', { name: 'Go to a psalm' }));
    fireEvent.click(r.getByRole('button', { name: 'Psalm 23' }));
    expect(onSelect).toHaveBeenLastCalledWith(23);
  });

  it('a shorter book has its rows alone', () => {
    setupGlobals();
    expect(renderIndex().queryByRole('button', { name: 'Go to a psalm' })).toBeNull();
  });
});
