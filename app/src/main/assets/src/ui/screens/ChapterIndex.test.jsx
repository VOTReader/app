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

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { utilityNav } from '../components/RootNav.jsx';
import * as ReactDOM from 'react-dom';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ChapterIndex } from './ChapterIndex.jsx';
import { LibraryNav } from '../components/LibraryNav.jsx';
import * as routes from '../screen-routes.jsx';
import { countItemWords, readingMinutes } from '../../utils/word-count.js';
import { _forgetViewsForTests } from '../../utils/tab-view.js';
import { setReadingHost } from '../../utils/reading-list.js';
import { captureAnchor, placeTarget } from '../../utils/scroll-place.js';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { BgDrawContext } from '../components/bg-draw.js';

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

/* bibles-21: Revelation's own line said "Jesus Christ" where every heading under it has the restored Name. */
describe('ChapterIndex — the book\'s own line', () => {
  const REV = { id: 'revelation', title: 'Revelation', subtitle: 'The Revelation of Jesus Christ', chapters: [{ num: 1, title: 'Greeting' }] };
  const line = (/** @type {any} */ props) => { const { container } = renderIndex({ book: REV, ...props }); const t = container.textContent; cleanup(); return t; };
  it('has the restored Name with Restored Names on, as the headings do, and the plain one else', () => {
    setupGlobals();
    globalThis.BOOKS_RESTORED = { revelation: { subtitle: 'The Revelation of YahuShua HaMashiach', chapters: [] } };
    try {
      expect(line({ restoredNames: true })).toContain('The Revelation of YahuShua HaMashiach');
      expect(line({ restoredNames: false })).toContain('The Revelation of Jesus Christ');
      globalThis.BOOKS_RESTORED = {};
      expect(line({ restoredNames: true })).toContain('The Revelation of Jesus Christ');
    } finally { delete globalThis.BOOKS_RESTORED; }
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

  it('names a row by its number and heading, and an untitled one "Psalm 4"; the Psalms are psalms here as everywhere', () => {
    setupGlobals();
    renderIndex({ book: { ...BOOK, chapters: [...BOOK.chapters, { num: 4, title: '' }] } });
    const rows = [...document.querySelectorAll('.ui-group .sty-row')];
    expect(rows[0].querySelector('.ui-row-title').textContent).toBe('Blessed Is the Man');
    expect(rows[0].querySelector('.ui-row-num').textContent).toBe('Psalm 1');
    expect(rows[0].querySelector('.ui-row-num .sr-only').textContent).toBe('Psalm ');
    expect(document.querySelector('.ui-group').getAttribute('aria-labelledby') && document.body.textContent).toContain('4 psalms');
    expect(rows[0].querySelector('.ui-row-meta')).toBeNull();
    expect(rows[3].querySelector('.ui-row-num')).toBeNull();
    expect(rows[3].querySelector('.ui-row-title').textContent).toBe('Psalm 4');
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

/* His row was brought to the middle on every way into the list: Search and Back from among the last chapters of Genesis,
   a reload, another tab and back, all landed on the chapter he had last read (2026-12-27). */
describe("ChapterIndex — the reader's row comes on the screen while it is news", () => {
  /** @type {any} */ let tab, moves;
  const visit = (props, page = (el) => el) => {
    moves.mockClear();
    const view = render(page(<ChapterIndex book={BOOK} onSelect={() => {}} onBack={() => {}} currentChapter={2} {...props} />));
    vi.advanceTimersByTime(1000);
    view.unmount();
    return moves.mock.calls.length;
  };
  const reload = () => { vi.advanceTimersByTime(1000); _forgetViewsForTests(); };
  beforeEach(() => {
    vi.useFakeTimers();
    setupGlobals();
    moves = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
    tab = { id: 't1' };
    setReadingHost({ tab: () => tab, patch: (fn) => { tab = { ...tab, ...fn(tab) }; } });
  });
  afterEach(() => { moves.mockRestore(); setReadingHost(null); _forgetViewsForTests(); });

  it('a list he comes back to stands where he left it, after a reload too', () => {
    expect(visit()).toBe(1);
    expect(visit()).toBe(0);
    reload();
    expect(visit()).toBe(0);
  });

  it('one he has read on in goes to the chapter he is in now', () => {
    visit();
    expect(visit({ currentChapter: 3 })).toBe(1);
    expect(visit({ currentChapter: 3 })).toBe(0);
  });

  // Its row half under the bar as he tapped it, the list stood half a screen further on Back.
  it('and stands still when any of its row is on the screen; opened anew, the row comes there whole', () => {
    let top = 30;
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () { return this.matches('.sty-row') ? new DOMRect(0, top, 380, 65) : new DOMRect(0, 56, 412, 744); });
    const inPage = (el) => <div className="screen-scroll">{el}</div>;
    try {
      expect(visit({}, inPage)).toBe(1);
      expect(visit({ currentChapter: 3 }, inPage)).toBe(0);
      top = -20;
      expect(visit({}, inPage)).toBe(1);
    } finally { box.mockRestore(); }
  });

  it('another book, and another tab, are lists of their own', () => {
    visit();
    expect(visit({ book: { ...BOOK, id: 'proverbs' } })).toBe(1);
    tab = { id: 't2' };
    expect(visit({ book: { ...BOOK, id: 'proverbs' } })).toBe(1);
  });

  it('left before the row was shown, it is still news', () => {
    render(<ChapterIndex book={BOOK} onSelect={() => {}} onBack={() => {}} currentChapter={2} />).unmount();
    expect(visit()).toBe(1);
  });

  it('a list drawn for a tab’s card neither moves nor counts as shown', () => {
    const drawn = (el) => <BgDrawContext.Provider value={{ restore: null }}>{el}</BgDrawContext.Provider>;
    expect(visit({}, drawn)).toBe(0);
    expect(visit()).toBe(1);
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
    expect(document.querySelector('.idx-min-chip').textContent).toBe('2 min read');
  });

  it('uses the measured pace when ReadingStatsStore has one', () => {
    setupGlobals();
    globalThis.countItemWords = countItemWords;
    globalThis.readingMinutes = readingMinutes;
    globalThis.ReadingStatsStore = { measuredWpm: () => 100 };
    renderIndex({ book: WORDY_BOOK });
    expect(document.querySelector('.idx-min-chip').textContent).toBe('5 min read');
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

  it('counts every note the chapter shows, other books\' verses and letters; nothing for a chapter with none (matthew-18)', () => {
    setupGlobals();
    const withNotes = { ...BOOK, chapters: [
      { num: 1, title: 'One', votNotes: [{}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}], scriptures: [{}, {}] },
      { num: 2, title: 'Two', votNotes: [] },
      { num: 3, title: 'Three', votNotes: [{}] },
    ] };
    renderIndex({ book: withNotes, study: true });
    expect(noteChips()).toEqual(['14 notes', '1 note']);
  });

  it('draws no badge when the chapters carry no note list, and no caption about ratios', () => {
    setupGlobals();
    renderIndex({ study: true });
    expect(noteChips()).toEqual([]);
    expect(document.querySelector('.idx-note-legend')).toBeNull();
    expect(document.body.textContent).not.toMatch(/×/);
  });

  it('sits alongside the minute chip without displacing it', () => {
    setupGlobals();
    globalThis.countItemWords = countItemWords;
    globalThis.readingMinutes = readingMinutes;
    const WORDY = { ...BOOK, chapters: [{ num: 1, title: 'One', votNotes: [{}, {}, {}], sections: [{ verses: [{ n: 1, text: Array.from({ length: 460 }, () => 'w').join(' ') }] }] }] };
    renderIndex({ book: WORDY, study: true });
    const card = document.querySelector('.ui-group .sty-row');
    expect(card.querySelector('.idx-min-chip').textContent).toBe('2 min read');
    expect(card.querySelector('.idx-note-chip').textContent).toBe('3 notes');
  });

  it('holds each middot to the fact before it, so a wrapped fact never starts its line with one (lw-ui-8)', () => {
    setupGlobals();
    globalThis.countItemWords = countItemWords;
    globalThis.readingMinutes = readingMinutes;
    const WORDY = { ...BOOK, chapters: [{ num: 1, title: 'One', votNotes: [{}, {}, {}], sections: [{ verses: [{ n: 1, text: Array.from({ length: 460 }, () => 'w').join(' ') }] }] }] };
    renderIndex({ book: WORDY, study: true });
    const card = document.querySelector('.ui-group .sty-row');
    expect(card.textContent).toContain('2 min read\u00a0· 3 notes');
    expect(card.textContent).not.toMatch(/ · /);
  });
});

describe('ChapterIndex — the study Bible\'s opening pages and its recordings (matthew-5, -22)', () => {
  const STUDY = { ...BOOK, preface: { title: 'The Volumes of Truth New Testament Study Bible', blocks: [
    { type: 'para', segments: [{ t: 'text', v: 'This is a revised version of the Book of Matthew.' }] }, { type: 'heading', level: 2, text: 'YahuShua' }] },
  recordings: [{ label: 'Chapters 1-28 Audio (Soundcloud)', url: 'https://soundcloud.com/x' }] };
  beforeEach(() => {
    setupGlobals();
    let tab = { id: 't1' };
    setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
  });
  afterEach(() => { setReadingHost(null); _forgetViewsForTests(); });
  it('stand first: whose text this is, then all of it where it stands, and Back finds it open', () => {
    const { unmount } = renderIndex({ book: STUDY, study: true });
    const row = document.querySelector('.std-intro .ui-row');
    expect(row.textContent).toContain('Study BibleThis is a revised version');
    expect(document.querySelector('.std-intro-words')).toBeNull();
    fireEvent.click(row);
    expect(document.querySelector('.std-intro-words').textContent).toContain('YahuShua');
    unmount(); renderIndex({ book: STUDY, study: true });
    expect(document.querySelector('.std-intro-words')).not.toBeNull();
    expect(document.querySelector('a[href="https://soundcloud.com/x"]')).not.toBeNull();
  });
  it('Back from a letter it names finds the paragraph he left, not so many pixels above the chapters: Safari guesses the height of what he has not come to', () => {
    const { container } = renderIndex({ book: { ...STUDY, preface: { ...STUDY.preface, blocks: [...STUDY.preface.blocks, ...['two', 'three', 'four'].map((v) => ({ type: 'para', segments: [{ t: 'text', v }] }))] } }, study: true });
    fireEvent.click(document.querySelector('.std-intro .ui-row'));
    const words = [...document.querySelector('.std-intro-words').children];
    const cells = [document.querySelector('.std-intro .ui-row'), ...words, ...document.querySelectorAll('.sty-row:not(.std-intro *)')];
    /** Lay the page out by hand: the last `guessed` paragraphs at 140, the others at 600. */
    const lay = (guessed) => cells.reduce((top, c) => {
      const i = words.indexOf(c), height = i < 0 ? 60 : i >= words.length - guessed ? 140 : 600;
      c.getBoundingClientRect = () => ({ top: top - container.scrollTop, bottom: top + height - container.scrollTop, width: 300, height });
      return top + height;
    }, 0);
    container.getBoundingClientRect = () => ({ top: 0, bottom: 800, width: 300, height: 800 });
    lay(2);
    container.scrollTop = 900;
    const left = { y: 900, ...captureAnchor(container) };
    lay(0);
    expect(placeTarget(container, left)).toEqual({ y: 900, anchored: true });
  });
  it('a book of the Bible has neither', () => {
    renderIndex({ book: STUDY });
    expect(document.querySelector('.std-intro, a[href="https://soundcloud.com/x"]')).toBeNull();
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

/* Corbin 12-26: a bookmark is a whole chapter. The study's contents asked for the Bible's key and never lit its own chapters. */
describe('ChapterIndex: the ribbon on a bookmarked chapter', () => {
  afterEach(() => { delete globalThis.BookmarkStore; });
  it.each([
    ['the chapter', 'bible:psalms:2', (n) => 'bible:psalms:' + n],
    ['a verse of it, by an earlier version', 'bible:psalms:2:7', (n) => 'bible:psalms:' + n],
    ['a chapter of the Matthew study', 'study:matthew-2', (n) => 'study:matthew-' + n],
  ])('%s', (_what, hlKey, bookmarkKeyFor) => {
    setupGlobals();
    localStorage.clear();
    BookmarkStore._resetForTests({ forceLoaded: true });
    globalThis.BookmarkStore = BookmarkStore;
    BookmarkStore.replaceAll([{ id: 'b', hlKey, label: 'x', created: 1, updated: 1 }]);
    const { container } = renderIndex({ bookmarkKeyFor });
    expect(container.querySelectorAll('.sty-bm')).toHaveLength(1);
    expect(container.querySelector('.sty-bm').closest('.ui-row, button').textContent).toContain('The Reign of the Anointed');
  });
});
