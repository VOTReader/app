/* useReadProgress — the listen-completion bridge (owner directive 2026-08-09).

   A finished audio letter increments the same count-valued readItems entry a
   detector-verified read increments, so "times through" reflects reads AND
   listens. The bridge maps the player's manifest volKey to the registry's
   readKey via COL_BY_KEY, respects the markAsRead gate, and records a streak
   day (a full listen proves presence as well as a full read does). */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMarkAsRead, useReadProgress } from './useMarkAsRead.js';
import { useReadTracker } from './use-read-tracker.js';
import { HistoryStore } from '../stores/history-store.js';
import { StateStore } from '../stores/state-store.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../stores/reading-streak-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get ReadingStreakStore() { return /** @type {any} */ (globalThis).ReadingStreakStore; } }; });
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return /** @type {any} */ (globalThis).COL_BY_KEY; } }; });

beforeEach(() => {
  window.COL_BY_KEY = new Map([['one', { volKey: 'one', readKey: 'vol-one' }]]);
  window.ReadingStreakStore = { recordReadingDay: vi.fn() };
});

afterEach(() => {
  delete window.COL_BY_KEY;
  delete window.ReadingStreakStore;
  delete window.__votAudioListened;
});

describe('useMarkAsRead — what the read tracker is told', () => {
  it('names the page on screen, and says whether he has read it before', () => {
    const state = vi.spyOn(StateStore, 'get').mockReturnValue(/** @type {any} */ ({ readItems: { 'v1:jonah:1': 2 } }));
    const { rerender, unmount } = renderHook(({ key }) => useMarkAsRead(true, () => {}, key), { initialProps: { key: 'v1:jonah:1' } });
    expect(window.__readTrackerMeta).toEqual({ key: 'v1:jonah:1', read: true });
    rerender({ key: 'v1:jonah:2' });
    expect(window.__readTrackerMeta).toEqual({ key: 'v1:jonah:2', read: false });
    state.mockReturnValue(/** @type {any} */ ({}));   // a new reader: no record yet
    rerender({ key: 'v1:jonah:1' });
    expect(window.__readTrackerMeta).toEqual({ key: 'v1:jonah:1', read: false });
    unmount();
    expect(window.__readTrackerMeta).toBeNull();
    state.mockRestore();
  });
});

describe('useReadProgress — audio listen bridge', () => {
  it('increments the item count on every completed listen', () => {
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    expect(typeof window.__votAudioListened).toBe('function');

    act(() => window.__votAudioListened('one', 'the-wide-path'));
    expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(1);
    expect(result.current.isRead('vol-one', 'the-wide-path')).toBe(true);

    act(() => window.__votAudioListened('one', 'the-wide-path'));
    expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(2);
    expect(window.ReadingStreakStore.recordReadingDay).toHaveBeenCalledTimes(2);
  });

  it('adds on top of an existing read count (read + listen share one ledger)', () => {
    const { result } = renderHook(() => useReadProgress({
      savedReadItems: { 'v1:vol-one:the-wide-path': 3 },
      markAsReadEnabled: true,
    }));
    act(() => window.__votAudioListened('one', 'the-wide-path'));
    expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(4);
  });

  /* 12-31: The Wide Path, heard once with its page open, said "Read twice": its page counted it, and so did the recording's end. */
  describe('heard with its page open', () => {
    const plays = (/** @type {string | null} */ key, status = 'playing') => { window.AudioPlayer = /** @type {any} */ ({ getState: () => ({ status, queue: [{ key }], qi: 0 }) }); };
    const read = { words: 900, activeMs: 300000 };
    afterEach(() => { delete window.AudioPlayer; });

    it('is one read, counted by the page or by the end of the recording; heard again, it is two', () => {
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      plays('one:the-wide-path');
      act(() => result.current.markRead('vol-one', 'the-wide-path', read));
      act(() => window.__votAudioListened('one', 'the-wide-path'));
      expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(1);
      act(() => window.__votAudioListened('one', 'the-wide-path'));
      expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(2);
    });

    it('so is each chapter of a book that plays on, and each letter of a recording that holds several', () => {
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      plays('bible-brm-kjv:jonah');
      for (const chapter of [1, 2]) { act(() => result.current.markRead('jonah', chapter, read)); act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', chapter)); }
      plays(null);
      act(() => result.current.markRead('vol-one', 'the-wide-path', read));
      act(() => window.__votAudioListened('one', 'the-wide-path', 0));
      expect(result.current.readItems).toEqual({ 'v1:jonah:1': 1, 'v1:jonah:2': 1, 'v1:vol-one:the-wide-path': 1 });
    });

    it('marked at the end of a plan\'s reading, or by hand, and then heard to its end: one too', () => {
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      plays('one:the-wide-path');
      act(() => result.current.markRead('vol-one', 'the-wide-path'));
      act(() => window.__votAudioListened('one', 'the-wide-path'));
      expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(1);
    });

    it('read by himself first, in silence, before a paused recording or with a song on, and heard after that: two', () => {
      for (const [key, status] of [[null, 'idle'], ['one:the-wide-path', 'paused'], ['song:x', 'playing']]) {
        const { result, unmount } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
        plays(key, /** @type {string} */ (status));
        act(() => result.current.markRead('vol-one', 'the-wide-path', read));
        plays('one:the-wide-path');
        act(() => window.__votAudioListened('one', 'the-wide-path'));
        expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(2);
        unmount();
      }
    });

    it('its mark taken off, or all marks cleared, while the voice goes on: its end marks it read', () => {
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      plays('one:the-wide-path');
      const off = [() => result.current.unmarkRead('vol-one', 'the-wide-path'), () => result.current.clearAllProgress(), () => result.current.clearReadForBook('vol-one')];
      for (const by of [undefined, read]) for (const take of off) {
        act(() => result.current.markRead('vol-one', 'the-wide-path', by));
        act(take);
        act(() => window.__votAudioListened('one', 'the-wide-path'));
        expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(1);
        act(take);
      }
    });
  });

  it('respects the markAsRead gate and unknown collections', () => {
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: false }));
    act(() => window.__votAudioListened('one', 'the-wide-path'));
    expect(result.current.readItems).toEqual({});

    const on = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    act(() => window.__votAudioListened('nope', 'the-wide-path'));
    expect(on.result.current.readItems).toEqual({});
  });

  it('a full listen clears the stale partial-read frontier (n359: Christmas stuck at 93%)', () => {
    const clearProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = { clearProgress };
    try {
      renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      act(() => window.__votAudioListened('one', 'the-wide-path'));
      expect(clearProgress).toHaveBeenCalledWith('v1:vol-one:the-wide-path');
      act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', 3));
      expect(clearProgress).toHaveBeenCalledWith('v1:jonah:3');
    } finally { delete /** @type {any} */ (globalThis).ReadingStatsStore; }
  });

  it('a study chapter heard to its end counts as its page does, for the marks and the plans', () => {
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    act(() => window.__votAudioListened('study', 'the-lamb-of-god-ch4'));
    expect(result.current.readItems['v1:bible-study-the-lamb-of-god:the-lamb-of-god-ch4']).toBe(1);
    act(() => window.__votAudioListened('study', 'no-chapter-in-it'));
    expect(Object.keys(result.current.readItems)).toHaveLength(1);
  });

  it('clears the bridge on unmount', () => {
    const { unmount } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    unmount();
    expect(window.__votAudioListened).toBe(null);
  });
});

/* A Bible edition has no COL_BY_KEY entry and never will — its volKeys name a
   RECORDING, not a collection — so a listened chapter used to resolve nothing
   at all. It lands in the same chapter key space BibleChapterView's own
   mark-as-read writes, which is what makes it show a check on the chapter
   index and count in My Progress. */
describe('useReadProgress — audio listen bridge: Bible chapters', () => {
  it('credits the CHAPTER key space and feeds the streak', () => {
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));

    act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', 3));
    expect(result.current.readItems['v1:jonah:3']).toBe(1);
    expect(result.current.isRead('jonah', 3)).toBe(true);
    expect(window.ReadingStreakStore.recordReadingDay).toHaveBeenCalledTimes(1);

    // A second listen increments, exactly as a re-read does.
    act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', 3));
    expect(result.current.readItems['v1:jonah:3']).toBe(2);
  });

  it('adds on top of a chapter already read in the reader — one ledger', () => {
    const { result } = renderHook(() => useReadProgress({
      savedReadItems: { 'v1:jonah:4': 2 }, markAsReadEnabled: true,
    }));
    act(() => window.__votAudioListened('bible-wop-nkjv', 'jonah', 4));
    expect(result.current.readItems['v1:jonah:4']).toBe(3);
  });

  /* 12-27: the KJV's Matthew 5, heard, was Matthew 5 of the Study Bible read as well: its page said "Read", My Progress counted it,
     and Continue on the Studies page went on to Matthew 6. That text has a recording of its own and is heard in no other. */
  it('Matthew: a recording of the Bible is read on the Bible\'s page alone, The Scriptures of Truth on the Study Bible\'s', () => {
    HistoryStore._resetForTests({ forceLoaded: true });
    const visit = (/** @type {string} */ bookId, /** @type {number} */ chapterNum) => HistoryStore.add({ type: 'chapter', bookId, chapterNum });
    visit('matthew', 5); visit('matthew-plain', 5); visit('matthew', 6); visit('matthew-plain', 6);
    const finished = () => HistoryStore.list().filter((e) => e.done).map((e) => e.bookId + ' ' + e.chapterNum);
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    act(() => window.__votAudioListened('bible-brm-kjv', 'matthew', 5));
    expect(result.current.readItems).toEqual({ 'v1:matthew-plain:5': 1 });
    expect(finished()).toEqual(['matthew-plain 5']);
    act(() => window.__votAudioListened('bible-tsot-matthew', 'matthew', 6));
    expect(result.current.readItems).toEqual({ 'v1:matthew-plain:5': 1, 'v1:matthew:6': 1 });
    expect(finished()).toEqual(['matthew 6', 'matthew-plain 5']);
  });

  it('claims nothing when no chapter is named (a whole-book recording)', () => {
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', 0));
    expect(result.current.readItems).toEqual({});
    expect(window.ReadingStreakStore.recordReadingDay).not.toHaveBeenCalled();
  });

  it('respects the markAsRead gate like any other new mark', () => {
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: false }));
    act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', 1));
    expect(result.current.readItems).toEqual({});
  });
});

describe('useReadProgress — a finished page is a finished visit in the History', () => {
  it('read or heard to its end, whatever the Mark as read switch says', () => {
    HistoryStore._resetForTests({ forceLoaded: true });
    for (const [bookId, chapterNum] of [['jonah', 1], ['jonah', 2], ['matthew-plain', 5]]) HistoryStore.add({ type: 'chapter', bookId, chapterNum });
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: false }));
    act(() => result.current.markRead('jonah', 1, { words: 400, activeMs: 90000 }));
    act(() => window.__votAudioListened('bible-brm-kjv', 'matthew', 5));
    expect(HistoryStore.list().map((e) => !!e.done)).toEqual([true, false, true]);
  });

  it('Undo makes the visit unfinished again', () => {
    HistoryStore._resetForTests({ forceLoaded: true });
    HistoryStore.add({ type: 'chapter', bookId: 'jonah', chapterNum: 1 });
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    act(() => result.current.markRead('jonah', 1));
    expect(HistoryStore.list()[0].done).toBe(true);
    act(() => result.current.unmarkRead('jonah', 1));
    expect(HistoryStore.list()[0].done).toBe(false);
  });
});

describe('useReadProgress — a first read claimed, then measured, is one read (C4)', () => {
  const stats = () => { window.ReadingStatsStore = { recordCompletion: vi.fn(), clearProgress: vi.fn() }; return window.ReadingStatsStore; };
  afterEach(() => { delete window.ReadingStatsStore; });

  it('a plan session marks the item at its end panel, then the detector completes: read once, not a re-read', () => {
    const st = stats();
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    act(() => result.current.markRead('genesis', 4));
    expect(result.current.readItems['v1:genesis:4']).toBe(1);
    act(() => result.current.markRead('genesis', 4, { words: 800, activeMs: 90000 }));
    expect(result.current.readItems['v1:genesis:4']).toBe(1);
    expect(st.recordCompletion).toHaveBeenCalledWith(expect.objectContaining({ key: 'v1:genesis:4', wasReadBefore: false }));
    // The next completion is a real second time through.
    act(() => result.current.markRead('genesis', 4, { words: 800, activeMs: 90000 }));
    expect(result.current.readItems['v1:genesis:4']).toBe(2);
    expect(st.recordCompletion).toHaveBeenLastCalledWith(expect.objectContaining({ wasReadBefore: true }));
  });

  it('a mark stored before this run (as main wrote it: true or a count) still counts a completion as a re-read', () => {
    const st = stats();
    const { result } = renderHook(() => useReadProgress({ savedReadItems: { 'v1:genesis:4': true, 'v1:genesis:5': 2 }, markAsReadEnabled: true }));
    act(() => result.current.markRead('genesis', 4));   // a bounce on an already-read item claims nothing
    act(() => result.current.markRead('genesis', 4, { words: 800, activeMs: 90000 }));
    expect(result.current.readItems['v1:genesis:4']).toBe(2);
    expect(st.recordCompletion).toHaveBeenLastCalledWith(expect.objectContaining({ wasReadBefore: true }));
    act(() => result.current.markRead('genesis', 5, { words: 800, activeMs: 90000 }));
    expect(result.current.readItems['v1:genesis:5']).toBe(3);
  });

  it('Not read yet takes the claim back: the read that follows is a first read', () => {
    const st = stats();
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    act(() => result.current.markRead('genesis', 4));
    act(() => result.current.unmarkRead('genesis', 4));
    act(() => result.current.markRead('genesis', 4, { words: 800, activeMs: 90000 }));
    expect(result.current.readItems['v1:genesis:4']).toBe(1);
    expect(st.recordCompletion).toHaveBeenLastCalledWith(expect.objectContaining({ wasReadBefore: false }));
  });
});

describe('useReadProgress — a mark made by hand, or a full listen, tells the read tracker (2026-12-27)', () => {
  afterEach(() => { delete window.__readClaimed; delete window.__readTrackerMeta; delete window.ReadingStatsStore; });

  it('Mark as read and a full listen claim the key for this visit; Undo gives it back', () => {
    window.ReadingStatsStore = { recordCompletion: vi.fn(), clearProgress: vi.fn() };
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    window.__readTrackerMeta = { key: 'v1:volume-two:the-seventh-day' };
    act(() => result.current.markRead('volume-two', 'the-seventh-day'));
    expect(window.__readClaimed).toBe('v1:volume-two:the-seventh-day');
    act(() => result.current.unmarkRead('volume-two', 'the-seventh-day'));
    expect(window.__readClaimed).toBeNull();
    window.__readTrackerMeta = { key: 'v1:vol-one:the-wide-path' };
    act(() => window.__votAudioListened('one', 'the-wide-path'));
    expect(window.__readClaimed).toBe('v1:vol-one:the-wide-path');
  });

  it('Undo has the page on the screen count anew', () => {
    vi.useFakeTimers();
    window.ReadingStatsStore = { recordCompletion: vi.fn(), clearProgress: vi.fn(), getProgress: () => null };
    window.__readTrackerMeta = { key: 'v1:volume-two:the-seventh-day' };
    const complete = window.__onReadingComplete = vi.fn();
    const root = document.body.appendChild(document.createElement('div'));
    const box = /** @type {any} */ ({ top: 0, bottom: 100, height: 100, width: 100 });
    root.innerHTML = '<p data-hl-key="a">' + 'word '.repeat(90) + '</p><div class="reading-end"></div>';
    for (const el of [root, ...root.children]) el.getBoundingClientRect = () => box;
    const visit = renderHook(() => useReadTracker({ current: root }, false, 'visit-1'));
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    act(() => { vi.advanceTimersByTime(8000); });
    act(() => result.current.markRead('volume-two', 'the-seventh-day'));
    act(() => result.current.unmarkRead('volume-two', 'the-seventh-day'));
    act(() => { vi.advanceTimersByTime(60000); });
    expect(complete).not.toHaveBeenCalled();
    visit.unmount(); root.remove(); window.__onReadingComplete = null; window.__readTrackerMeta = null; vi.useRealTimers();
  });

  it('a recording of something else that ends leaves the claim of the page on the screen', () => {
    window.ReadingStatsStore = { recordCompletion: vi.fn(), clearProgress: vi.fn() };
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    window.__readTrackerMeta = { key: 'v1:volume-two:the-seventh-day' };
    act(() => result.current.markRead('volume-two', 'the-seventh-day'));
    act(() => window.__votAudioListened('one', 'the-wide-path'));
    expect(window.__readClaimed).toBe('v1:volume-two:the-seventh-day');
    expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(1);
  });

  it('so does another reading checked, or its check taken off, in the day\u2019s sheet over that page (\u201c9% read\u201d stood beside it)', () => {
    window.ReadingStatsStore = { recordCompletion: vi.fn(), clearProgress: vi.fn() };
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    window.__readTrackerMeta = { key: 'v1:volume-one:christmas' };
    act(() => result.current.markRead('volume-one', 'christmas'));
    act(() => result.current.markRead('volume-one', 'the-wide-path'));
    expect(window.__readClaimed).toBe('v1:volume-one:christmas');
    act(() => result.current.unmarkRead('volume-one', 'the-wide-path'));
    expect(window.__readClaimed).toBe('v1:volume-one:christmas');
  });

  it('a read the detector measured claims nothing: its own completion already ends the visit\u2019s frontier', () => {
    window.ReadingStatsStore = { recordCompletion: vi.fn(), clearProgress: vi.fn() };
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    act(() => result.current.markRead('genesis', 4, { words: 800, activeMs: 90000 }));
    expect(window.__readClaimed).toBeUndefined();
  });
});

describe('useReadProgress — reading plans tick even with Mark as read off (mw18, call 3b), and the read record follows the switch alone (12-22)', () => {
  it('a completed read, a manual mark and a full listen each tick the running plan, and mark nothing read in the app', async () => {
    const { ReadingPlanStore } = await import('../stores/reading-plan-store.js');
    const { newRun } = await import('../data/plan-engine.js');
    localStorage.clear();
    ReadingPlanStore._resetForTests({ forceLoaded: true });
    const run = newRun({ plan: 'x', tracks: [
      { kind: 'bible', by: 'count', items: [{ k: 'genesis:1', w: 600 }, { k: 'genesis:2', w: 600 }] },
      { kind: 'letters', by: 'words', items: [{ k: 'vol-one:the-wide-path', w: 900, t: 'The Wide Path' }] },
    ], pace: { mode: 'days', n: 3 } }, new Date());
    ReadingPlanStore.put(run);
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: false }));
    act(() => result.current.markRead('genesis', 1, { words: 600, activeMs: 120000 }));
    act(() => result.current.markRead('genesis', 2));
    act(() => window.__votAudioListened('one', 'the-wide-path'));
    expect(Object.keys(ReadingPlanStore.get(run.id).ticks).sort()).toEqual(['genesis:1', 'genesis:2', 'vol-one:the-wide-path']);
    expect(result.current.readItems).toEqual({});
  });
});

describe('useReadProgress — two windows of the app', () => {
  it('a mark made, taken back or cleared in one shows in the other, and is said once', () => {
    const lines = /** @type {any[]} */ ([]), said = vi.fn();
    vi.stubGlobal('BroadcastChannel', class {
      constructor() { lines.push(this); }
      postMessage(/** @type {any} */ data) { said(data); for (const l of lines) if (l !== this) l.onmessage({ data: structuredClone(data) }); }
      close() { lines.splice(lines.indexOf(this), 1); }
    });
    const open = () => renderHook(() => useReadProgress({ savedReadItems: { 'v1:jonah:1': true }, markAsReadEnabled: true }));
    const a = open(), b = open();
    expect(said).not.toHaveBeenCalled();
    act(() => a.result.current.markRead('jonah', 2));
    expect(b.result.current.readItems).toEqual({ 'v1:jonah:1': true, 'v1:jonah:2': 1 });
    act(() => b.result.current.markRead('jonah', 3));
    act(() => b.result.current.unmarkRead('jonah', 2));
    expect(a.result.current.readItems).toEqual({ 'v1:jonah:1': true, 'v1:jonah:3': 1 });
    expect(said).toHaveBeenCalledTimes(3);
    act(() => a.result.current.clearAllProgress());
    expect(b.result.current.readItems).toEqual({});
    a.unmount(); b.unmount();
    expect(lines).toEqual([]);
    vi.unstubAllGlobals();
  });
});
