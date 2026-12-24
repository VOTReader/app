// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* LibraryScreen — the YOURS tab's root (the UI pass, mock v2 library.html l-root): Reading plans and
   Progress rows; "Notes and marks" rows with a real count from each store at the right, "None yet" while one is empty;
   "History" with the three newest places (one row each) and See all. Scripture Web left for Read. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, cleanup, fireEvent, screen } from '@testing-library/react';
import { startPlan } from '../../data/plan-catalog.js';
import { LibraryScreen, readWhen, plansLine, progressLine, streakOn, RECENT_ROWS } from './LibraryScreen.jsx';

const GLOBALS = ['ScreenLayout', 'NoteStore', 'LinkStore', 'BookmarkStore', 'JournalStore', 'AnnotationStore', 'ReadingPlanStore', 'ReadingStreakStore', 'COL_BY_INDEX_SC'];

const fakeStore = (extra = {}) => ({
  subscribe: () => () => {}, getVersion: () => 0, all: () => ({}), count: () => 0,
  ...extra,
});

function setupGlobals(over = {}) {
  globalThis.ScreenLayout = ({ children, navChildren, navEnd, root }) => (
    <div data-testid="screen-layout" data-root={root ? '1' : '0'}><nav>{navChildren}{navEnd}</nav>{children}</div>
  );
  globalThis.NoteStore = over.NoteStore || fakeStore();
  globalThis.LinkStore = over.LinkStore || fakeStore({ all: () => [] });
  globalThis.BookmarkStore = over.BookmarkStore || fakeStore();
  globalThis.JournalStore = over.JournalStore || fakeStore();
  globalThis.AnnotationStore = over.AnnotationStore || fakeStore();
  if (over.ReadingPlanStore) globalThis.ReadingPlanStore = over.ReadingPlanStore;
}

afterEach(() => {
  cleanup();
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const renderLibrary = (props = {}) => render(
  <LibraryScreen
    onOpenNotes={() => {}} onOpenLinks={() => {}} onOpenBookmarks={() => {}} onOpenJournal={() => {}}
    onOpenHighlights={() => {}} onOpenProgress={() => {}} onOpenPlans={() => {}}
    onSearch={() => {}} onSettings={() => {}}
    historyEnabled={true} history={[]} onOpenHistory={() => {}} onOpenHistoryEntry={() => {}}
    {...props}
  />
);

const tile = (title) => [...document.querySelectorAll('.lib-row')].find((t) => t.querySelector('.ui-row-title').textContent === title);
// the count at the right, or (intuit-fix #59) an empty row's hint under its title
const tileLine = (title) => (tile(title).querySelector('.ui-row-value') || tile(title).querySelector('.ui-row-meta')).textContent;

describe('LibraryScreen — the Library root', () => {
  it('is a root titled Yours, with Search and the gear', () => {
    setupGlobals();
    const onSettings = vi.fn();
    renderLibrary({ onSettings });
    expect(screen.getByTestId('screen-layout').getAttribute('data-root')).toBe('1');
    expect(screen.getByRole('heading', { level: 1, name: 'Yours' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onSettings).toHaveBeenCalledTimes(1);
  });

  it('Reading plans and Progress rows open their screens', () => {
    setupGlobals();
    const onOpenPlans = vi.fn(), onOpenProgress = vi.fn();
    renderLibrary({ onOpenPlans, onOpenProgress });
    fireEvent.click(screen.getByRole('button', { name: /Reading plans/ }));
    fireEvent.click(screen.getByRole('button', { name: /Progress/ }));
    expect(onOpenPlans).toHaveBeenCalledTimes(1);
    expect(onOpenProgress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Reading plans/ }).textContent).toContain('A little each day, in order');
  });

  it('Notes and marks: five rows in the mock order, each opening its list; no Scripture Web', () => {
    setupGlobals();
    const handlers = { onOpenNotes: vi.fn(), onOpenHighlights: vi.fn(), onOpenBookmarks: vi.fn(), onOpenJournal: vi.fn(), onOpenLinks: vi.fn() };
    renderLibrary(handlers);
    expect([...document.querySelectorAll('.lib-row .ui-row-title')].map((t) => t.textContent)).toEqual(['Notes', 'Highlights', 'Bookmarks', 'Journal', 'Links']);
    for (const t of ['Notes', 'Highlights', 'Bookmarks', 'Journal', 'Links']) fireEvent.click(tile(t));
    for (const fn of Object.values(handlers)) expect(fn).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Scripture Web/)).toBeNull();
  });

  it('a row gives its live count, and "None yet" (greyed) while it is empty', () => {
    setupGlobals({
      NoteStore: fakeStore({ count: () => 23 }),
      BookmarkStore: fakeStore({ count: () => 1 }),
      JournalStore: fakeStore({ count: () => 4 }),
      AnnotationStore: fakeStore({ all: () => ({ 'v1:john:3': [{ id: 'a1', kind: 'highlight', color: 'yellow' }] }) }),
    });
    renderLibrary();
    expect(tileLine('Notes')).toBe('23');
    expect(tileLine('Highlights')).toBe('1');
    expect(tileLine('Bookmarks')).toBe('1');
    expect(tileLine('Journal')).toBe('4');
    // intuit-fix #59: an empty row says what the list is for, in place of "None yet"
    expect(tile('Links').querySelector('.ui-row-value')).toBeNull();
    expect(tile('Links').querySelector('.ui-row-meta').textContent).toBe('Two passages you join together');
    expect(tile('Links').textContent).not.toMatch(/None yet/);
    expect(tile('Notes').querySelector('.ui-row-value').classList.contains('is-none')).toBe(false);
    expect(tile('Notes').querySelector('.ui-row-meta')).toBeNull();
  });

  it('empty rows say what each list holds; Highlights wears a marker, not the pencil Edit uses (intuit-fix #59)', () => {
    setupGlobals();
    renderLibrary();
    const hint = (t) => { const m = tile(t).querySelector('.ui-row-meta'); return m ? m.textContent : null; };
    expect(hint('Notes')).toBe('Your thoughts on a passage');
    expect(hint('Highlights')).toBe('Words you mark as you read');
    expect(hint('Bookmarks')).toBe('Places to come back to');
    expect(hint('Journal')).toBe('Your own pages, photos and voice notes');
    expect(hint('Links')).toBe('Two passages you join together');
    const ic = tile('Highlights').querySelector('svg[data-icon]');
    expect(ic.getAttribute('data-icon')).toBe('marker');
    expect(ic.querySelector('circle')).toBeNull();   // a drawn marker, not UiIcon's fallback (info)
  });

  it('a blank-colour note is not counted as a highlight (n363)', () => {
    setupGlobals({ AnnotationStore: fakeStore({ all: () => ({
      'v1:john:3': [{ id: 'b1', kind: 'highlight', color: 'blank' }, { id: 'a1', groupId: 'g1', kind: 'highlight', color: 'yellow' }],
      'v1:john:4': [{ id: 'a2', groupId: 'g1', kind: 'highlight', color: 'yellow' }],
    }) }) });
    renderLibrary();
    expect(tileLine('Highlights')).toBe('1');
  });

  /* The counts read their stores directly at render; what re-renders the screen when one changes is the screen's
     subscription to each store. Drop a store from that list and its count goes stale while the Library is open. */
  it.each([
    ['Notes', 'NoteStore', (n) => fakeStore({ count: () => n })],
    ['Links', 'LinkStore', (n) => fakeStore({ all: () => Array.from({ length: n }, (_, i) => ({ id: 'l' + i })) })],
    ['Bookmarks', 'BookmarkStore', (n) => fakeStore({ count: () => n })],
    ['Journal', 'JournalStore', (n) => fakeStore({ count: () => n })],
    ['Highlights', 'AnnotationStore', (n) => fakeStore({ all: () => (n ? { 'v1:john:3': [{ id: 'a1', kind: 'highlight' }] } : {}) })],
  ])('updates the %s count while the Library stays open', (title, storeName, make) => {
    let version = 0;
    let n = 0;
    const listeners = new Set();
    const live = {
      subscribe: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
      getVersion: () => version,
      count: () => make(n).count(),
      all: () => make(n).all(),
    };
    setupGlobals({ [storeName]: live });
    renderLibrary();
    expect(tileLine(title)).not.toMatch(/^\d/);
    act(() => { n = 1; version++; listeners.forEach((cb) => cb()); });
    expect(tileLine(title)).toBe('1');
  });
});

describe('LibraryScreen — History', () => {
  const NOW = Date.now();
  const rows = [
    { type: 'letter', letterTitle: 'Wisdom Has Spoken', letterNum: 14, volumeScreen: 'vot-index', ts: NOW },
    { type: 'bible', bookId: 'genesis', bookTitle: 'Genesis', chapterNum: 1, ts: NOW - 1000 },
    { type: 'bible', bookId: 'john', bookTitle: 'John', chapterNum: 3, ts: NOW - 86400000 },
    { type: 'bible', bookId: 'acts', bookTitle: 'Acts', chapterNum: 2, ts: NOW - 3 * 86400000 },
  ];

  it('shows the three newest with their place and day, opens one, and See all opens History', () => {
    setupGlobals();
    globalThis.COL_BY_INDEX_SC = new Map([['vot-index', { label: 'Volume Two' }]]);
    const onOpenHistory = vi.fn(), onOpenHistoryEntry = vi.fn();
    renderLibrary({ history: rows, onOpenHistory, onOpenHistoryEntry });
    const list = [...document.querySelectorAll('.lib-recent .ui-row')];
    expect(list).toHaveLength(RECENT_ROWS);
    expect(list[0].querySelector('.ui-row-title').textContent).toBe('Wisdom Has Spoken');
    expect(list[0].querySelector('.ui-row-meta').textContent).toBe('Volume Two\u00a0· Letter\u00a014\u00a0· today');
    expect(list[1].textContent).toContain('The Bible\u00a0· today');
    expect(list[2].textContent).toContain('John 3');
    fireEvent.click(list[1]);
    expect(onOpenHistoryEntry).toHaveBeenCalledWith(rows[1]);
    expect(screen.getByRole('button', { name: 'See all history' }).textContent).toBe('See all');
    fireEvent.click(screen.getByRole('button', { name: 'See all history' }));
    expect(onOpenHistory).toHaveBeenCalledTimes(1);
  });

  it('is gone with History switched off, and with nothing read', () => {
    setupGlobals();
    renderLibrary({ history: rows, historyEnabled: false });
    expect(screen.queryByText('History')).toBeNull();
    cleanup();
    renderLibrary({ history: [] });
    expect(screen.queryByText('History')).toBeNull();
  });

  it('lists each place once, at its newest visit (bug: one row per visit)', () => {
    setupGlobals();
    const visits = [
      { type: 'bible', key: 'b:john:3', bookId: 'john', bookTitle: 'John', chapterNum: 3, ts: NOW },
      { type: 'bible', key: 'b:john:3', bookId: 'john', bookTitle: 'John', chapterNum: 3, ts: NOW - 5000 },
      { type: 'bible', bookId: 'acts', bookTitle: 'Acts', chapterNum: 2, ts: NOW - 6000 },
      { type: 'bible', bookId: 'acts', bookTitle: 'Acts', chapterNum: 2, ts: NOW - 7000 },
    ];
    renderLibrary({ history: visits });
    const titles = [...document.querySelectorAll('.lib-recent .ui-row-title')].map((t) => t.textContent);
    expect(titles).toEqual(['John 3', 'Acts 2']);
  });

  it('says when in a word', () => {
    const now = new Date(2026, 10, 10, 9);
    expect(readWhen(new Date(2026, 10, 10, 1).getTime(), now)).toBe('today');
    expect(readWhen(new Date(2026, 10, 9, 23).getTime(), now)).toBe('yesterday');
    expect(readWhen(new Date(2026, 10, 3).getTime(), now)).toBe('1 week ago');
    expect(readWhen(undefined, now)).toBe('');
  });
});

describe('LibraryScreen — the Progress line', () => {
  it('says what is read and the streak in plain units, or what the screen is', () => {
    expect(progressLine(0, 0)).toBe('Your reading at a glance');
    expect(progressLine(1, 1)).toBe('1 read · 1 day in a row');
    expect(progressLine(1200, 0)).toBe('1,200 read');
    expect(progressLine(0, 3)).toBe('3 days in a row');
  });

  it('reads the streak from ReadingStreakStore', () => {
    setupGlobals();
    globalThis.ReadingStreakStore = { subscribe: () => () => {}, getVersion: () => 0, get: () => ({ currentStreak: 2 }) };
    renderLibrary({ totalReadCount: 5 });
    expect(screen.getByRole('button', { name: /Progress/ }).textContent).toContain('5 read\u00a0· 2 days in a row');
  });
});

describe('LibraryScreen — the streak on the day it is read (C2)', () => {
  const day = (d) => new Date(2026, 10, d, 9, 0, 0);
  it('keeps the count while the last reading day is today or yesterday, and drops it after a missed day', () => {
    const data = { currentStreak: 5, longestStreak: 9, lastReadDate: '2026-11-09', totalDays: 40 };
    expect(streakOn(data, day(9))).toBe(5);
    expect(streakOn(data, day(10))).toBe(5);
    expect(streakOn(data, day(11))).toBe(0);
    expect(streakOn(data, day(12))).toBe(0);
    expect(streakOn({ currentStreak: 0, lastReadDate: null }, day(12))).toBe(0);
    expect(streakOn(null, day(12))).toBe(0);
  });

  it('the Library row drops a streak the store has not broken yet (app left running over a missed day)', () => {
    setupGlobals();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(day(12));
    try {
      globalThis.ReadingStreakStore = { subscribe: () => () => {}, getVersion: () => 0, get: () => ({ currentStreak: 5, lastReadDate: '2026-11-09' }) };
      renderLibrary({ totalReadCount: 5 });
      const text = screen.getByRole('button', { name: /Progress/ }).textContent;
      expect(text).toContain('5 read');
      expect(text).not.toContain('in a row');
    } finally { vi.useRealTimers(); }
  });
});

describe('LibraryScreen — the plans line', () => {
  it('names what plans there are with none running, else the plan that runs', () => {
    expect(plansLine([])).toBe('A little each day, in order');
    const run = { ...startPlan('psalms', new Date()), name: 'My plan' };
    expect(plansLine([run])).toBe('My plan · day 1 of 30');
    expect(plansLine([run, run])).toBe('My plan · day 1 of 30 · and 1 more');
  });
});
