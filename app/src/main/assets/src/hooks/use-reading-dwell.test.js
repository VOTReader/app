/* useReadingDwell — immediate position commit + the streak-only dwell.
   ─────────────────────────────────────────────────────────────────────
   SEMANTICS (2026-07-19, owner-reported): the resume cursor
   (activeReadKey + the caller's commitFn) commits IMMEDIATELY at
   setActiveReadKey — the reading dot must point at wherever the user
   actually last was, not at wherever the last COMPLETED 20s dwell
   happened (the "dot takes me somewhere unexpected" bug). The dwell
   timer now gates ONLY the ReadingStreakStore day record.
   ReadingStreakStore is a free-var global inside the hook (typeof-
   guarded, cluster-B idiom) so the tests stub window.ReadingStreakStore. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useReadingDwell } from './use-reading-dwell.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../stores/reading-streak-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get ReadingStreakStore() { return /** @type {any} */ (globalThis).ReadingStreakStore; } }; });

let _orig;
beforeEach(() => {
  _orig = window.ReadingStreakStore;
  vi.useFakeTimers();
});
afterEach(() => {
  window.ReadingStreakStore = _orig;
  vi.useRealTimers();
});

const mount = () => renderHook(() => useReadingDwell({ dwellMs: 1000, initialActiveReadKey: null }));

describe('useReadingDwell — position commits immediately', () => {
  it('sets activeReadKey + runs the commitFn AT ARM TIME — no dwell gate', () => {
    window.ReadingStreakStore = { recordReadingDay: vi.fn() };
    const commitFn = vi.fn();
    const { result } = mount();
    act(() => { result.current.setActiveReadKey('proverbs', commitFn); });
    // No timers advanced: the position is already committed.
    expect(result.current.activeReadKey).toBe('proverbs');
    expect(commitFn).toHaveBeenCalledTimes(1);
  });

  it('a quick chapter hop re-commits each position (the "read a couple chapters" repro)', () => {
    window.ReadingStreakStore = { recordReadingDay: vi.fn() };
    const writes = [];
    const { result } = mount();
    act(() => { result.current.setActiveReadKey('proverbs', () => writes.push('proverbs:1')); });
    act(() => { vi.advanceTimersByTime(300); }); // well under the dwell
    act(() => { result.current.setActiveReadKey('proverbs', () => writes.push('proverbs:2')); });
    act(() => { result.current.setActiveReadKey('2corinthians', () => writes.push('2cor:2')); });
    // Every hop became the resume point the moment it happened.
    expect(writes).toEqual(['proverbs:1', 'proverbs:2', '2cor:2']);
    expect(result.current.activeReadKey).toBe('2corinthians');
  });

  it('a null key cancels the pending streak dwell but NEVER clears the position', () => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result } = mount();
    act(() => { result.current.setActiveReadKey('proverbs'); });
    act(() => { result.current.setActiveReadKey(null); });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(result.current.activeReadKey).toBe('proverbs'); // position survives
    expect(recordReadingDay).not.toHaveBeenCalled();       // streak dwell cancelled
  });

  it('a throwing commitFn cannot break the arm — position still lands', () => {
    window.ReadingStreakStore = { recordReadingDay: vi.fn() };
    const { result } = mount();
    expect(() => act(() => {
      result.current.setActiveReadKey('psalms', () => { throw new Error('cursor write failed'); });
    })).not.toThrow();
    expect(result.current.activeReadKey).toBe('psalms');
  });
});

describe('useReadingDwell → ReadingStreakStore (the dwell-gated half)', () => {
  it('records a reading day only when the dwell timer elapses', () => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result } = mount();
    act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
    expect(recordReadingDay).not.toHaveBeenCalled(); // position ≠ streak
    act(() => { vi.advanceTimersByTime(1100); });
    expect(recordReadingDay).toHaveBeenCalledTimes(1);
  });

  /* Settings hunt (2026-11-04): Settings reads a dwellMs that is not a positive number as the default
     ("A day counts ... after 20 seconds", SettingsScreen _dwellWords), but this timer turned it into
     NaN and fired at once, so the day counted the moment a page opened. Settings are restorable from a
     backup file, so any value can arrive here. Both readers now agree: 20 s. */
  it.each([['abc'], [-5], ['0'], [Infinity]])('a dwellMs of %j counts the day after the default 20 s, as Settings says', (bad) => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result } = renderHook(() => useReadingDwell({ dwellMs: /** @type {any} */ (bad), initialActiveReadKey: null }));
    act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
    act(() => { vi.advanceTimersByTime(19000); });
    expect(recordReadingDay).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1100); });
    expect(recordReadingDay).toHaveBeenCalledTimes(1);
  });

  it('a stored string choice from Settings ("3000") still times 3 s', () => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result } = renderHook(() => useReadingDwell({ dwellMs: /** @type {any} */ ('3000'), initialActiveReadKey: null }));
    act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
    act(() => { vi.advanceTimersByTime(3100); });
    expect(recordReadingDay).toHaveBeenCalledTimes(1);
  });

  // Leak hunt 2026-11-01: an unmount left the armed dwell (up to dwellMs) running, so it recorded a
  // reading day for a mount that was gone.
  it('an unmount stops the armed dwell: nothing pending, nothing recorded after', () => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result, unmount } = mount();
    act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(recordReadingDay).not.toHaveBeenCalled();
  });

  it('TOMBSTONE: the __onDwellCommit bridge is gone (deleted 2026-08-03 — no callers)', () => {
    // The bridge let ScreenLayout force a dwell commit; nothing had called
    // it since position-is-immediate (2026-07-19), and the read tracker
    // (use-read-tracker.js) now owns all screen-side reading signals. If
    // this hook ever binds it again, that is a design regression — the
    // streak day-record's ONLY trigger is the completed dwell timer.
    const { result } = mount();
    act(() => { result.current.setActiveReadKey('letter:wide-path'); });
    expect(/** @type {any} */ (window).__onDwellCommit).toBeUndefined();   // a dead name: tsc refuses it uncast
  });

  it('records NOTHING when the dwell is cancelled before committing', () => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result } = mount();
    act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
    act(() => { result.current.cancelDwell(); });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(recordReadingDay).not.toHaveBeenCalled();
    expect(result.current.activeReadKey).toBe('bible:psalms:23'); // cancel is streak-only
  });

  it('survives a missing ReadingStreakStore (bare test hosts / load order)', () => {
    delete window.ReadingStreakStore;
    const { result } = mount();
    act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
    expect(() => act(() => { vi.advanceTimersByTime(1100); })).not.toThrow();
    expect(result.current.activeReadKey).toBe('bible:psalms:23');
  });

  it('a store throw does not break the dwell commit', () => {
    window.ReadingStreakStore = { recordReadingDay: () => { throw new Error('degraded'); } };
    const { result } = mount();
    act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
    expect(() => act(() => { vi.advanceTimersByTime(1100); })).not.toThrow();
    expect(result.current.activeReadKey).toBe('bible:psalms:23');
  });
});

describe('useReadingDwell — a mid-session dwell change reaches the resume path (sweep mw13)', () => {
  let vis = 'visible';
  let desc;
  beforeEach(() => {
    desc = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
  });
  afterEach(() => {
    delete /** @type {any} */ (document).visibilityState;
    if (desc) Object.defineProperty(Document.prototype, 'visibilityState', desc);
    vis = 'visible';
  });
  const setVis = (v) => { vis = v; document.dispatchEvent(new Event('visibilitychange')); };

  it('resuming after the app was hidden times the rest of the dwell from the CURRENT setting', () => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result, rerender } = renderHook(({ dwellMs }) => useReadingDwell({ dwellMs, initialActiveReadKey: null }),
      { initialProps: { dwellMs: 1000 } });
    act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
    act(() => { vi.advanceTimersByTime(400); });
    act(() => { setVis('hidden'); });
    rerender({ dwellMs: 5000 }); // Settings > Reading Streak Dwell Time changed while away
    act(() => { setVis('visible'); });
    act(() => { vi.advanceTimersByTime(1000); }); // the mount-time 1 s would have fired by now
    expect(recordReadingDay).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(3700); }); // 400 + 4600 = 5000
    expect(recordReadingDay).toHaveBeenCalledTimes(1);
  });

  it('nothing arms while the app is hidden, and a hidden-then-visible round trip with no key arms nothing', () => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result } = mount();
    act(() => { setVis('hidden'); });    // pauseDwell with no timer: nothing to pause
    act(() => { setVis('visible'); });   // scheduleDwell with no key: nothing to time
    expect(vi.getTimerCount()).toBe(0);
    act(() => { setVis('hidden'); });
    act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
    expect(result.current.activeReadKey).toBe('bible:psalms:23'); // position commits even hidden
    expect(vi.getTimerCount()).toBe(0); // but no dwell starts until the app is visible again
    act(() => { vi.advanceTimersByTime(2000); });
    expect(recordReadingDay).not.toHaveBeenCalled();
    act(() => { setVis('visible'); });
    act(() => { vi.advanceTimersByTime(1100); });
    expect(recordReadingDay).toHaveBeenCalledTimes(1);
  });
});

/* ds5 s04.2 (idea sweep 2026-10-22): every setActiveReadKey reset the dwell, and the Bible arm
   passes the same book for each chapter, so two 15 s chapters of one book recorded no day. */
describe('useReadingDwell — the same place keeps its time (ds5 s04.2)', () => {
  it('chapter to chapter in one book carries the time read toward the day', () => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result } = mount();                                   // dwellMs 1000
    act(() => { result.current.setActiveReadKey('john'); });
    act(() => { vi.advanceTimersByTime(600); });
    act(() => { result.current.setActiveReadKey('john'); });     // next chapter, same book
    act(() => { vi.advanceTimersByTime(500); });
    expect(recordReadingDay).toHaveBeenCalledTimes(1);
  });

  it('a different place still starts over', () => {
    const recordReadingDay = vi.fn();
    window.ReadingStreakStore = { recordReadingDay };
    const { result } = mount();
    act(() => { result.current.setActiveReadKey('john'); });
    act(() => { vi.advanceTimersByTime(600); });
    act(() => { result.current.setActiveReadKey('mark'); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(recordReadingDay).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(500); });
    expect(recordReadingDay).toHaveBeenCalledTimes(1);
  });
});
