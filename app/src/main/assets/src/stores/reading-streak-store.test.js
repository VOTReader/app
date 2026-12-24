/* ReadingStreakStore — days-reading streak regression tests.
   ────────────────────────────────────────────────────────────────────
   Mirrors journal-stats-store.test.js conventions: `_resetForTests(
   { forceLoaded: true })` bypasses the IDB state machine, and streak
   seeds use timestamps RELATIVE to today (`_tsRelative`): get()
   answers the streak as it stands today.

   Silent-failure modes guarded:
     - Same-day repeat commits advancing the streak (dwell fires once
       per screen visit — many per day).
     - A skipped day not resetting the streak.
     - longestStreak shrinking on reset.
     - get() ending a still-alive streak (lastReadDate is yesterday →
       delta 1 → intact), or storing the 0 it answers.
     - replaceAll (import path) not defaulting missing fields.
*/

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';
import { ReadingStreakStore } from './reading-streak-store.js';
import { ReadingStatsStore } from './reading-stats-store.js';

// tests-4 item 5: pin the clock for the whole file. Every test seeds days
// relative to "today" (_tsRelative) and get() compares against "today"
// too, so the suite must run against one fixed day, not the
// real clock — otherwise the file is weekday-sensitive (the sweep's Sunday
// shape). Sunday 2026-11-22, noon local, the same pin item 2 uses. Only
// Date is faked; IDB and timers keep the real clock.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-22T12:00:00') });
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  localStorage.clear();
  ReadingStreakStore._resetForTests({ forceLoaded: true });
});

/** Timestamp `dayOffset` days from today, local noon. */
function _tsRelative(dayOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(12, 0, 0, 0);
  return d.getTime();
}

describe('ReadingStreakStore — recordReadingDay', () => {
  it('first reading day sets streak=1, totalDays=1', () => {
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    const s = ReadingStreakStore.get();
    expect(s.currentStreak).toBe(1);
    expect(s.longestStreak).toBe(1);
    expect(s.totalDays).toBe(1);
    expect(typeof s.lastReadDate).toBe('string');
  });

  it('same-day repeat commits are no-ops (streak and totalDays unchanged)', () => {
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    const v = ReadingStreakStore.getVersion();
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    const s = ReadingStreakStore.get();
    expect(s.currentStreak).toBe(1);
    expect(s.totalDays).toBe(1);
    // no write, no version bump — subscribers aren't spammed per commit
    expect(ReadingStreakStore.getVersion()).toBe(v);
  });

  it('consecutive day advances the streak', () => {
    ReadingStreakStore.recordReadingDay(_tsRelative(-1));
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    const s = ReadingStreakStore.get();
    expect(s.currentStreak).toBe(2);
    expect(s.longestStreak).toBe(2);
    expect(s.totalDays).toBe(2);
  });

  it('a skipped day resets the streak to 1', () => {
    // -3 then 0 = 3-day gap.
    ReadingStreakStore.recordReadingDay(_tsRelative(-3));
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    const s = ReadingStreakStore.get();
    expect(s.currentStreak).toBe(1);
    expect(s.totalDays).toBe(2);
  });

  it('longestStreak only grows — preserved across a reset', () => {
    // Build a 2-day streak ending today, then poke lastReadDate back
    // 5 days (journal-stats test idiom) and record again: gap of 5 → current resets to 1, longest keeps 2.
    ReadingStreakStore.recordReadingDay(_tsRelative(-1));
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    expect(ReadingStreakStore.get().longestStreak).toBe(2);

    const data = ReadingStreakStore._load();
    const fiveDaysAgo = new Date();
    fiveDaysAgo.setDate(fiveDaysAgo.getDate() - 5);
    data.lastReadDate = fiveDaysAgo.getFullYear() + '-' +
      String(fiveDaysAgo.getMonth() + 1).padStart(2, '0') + '-' +
      String(fiveDaysAgo.getDate()).padStart(2, '0');
    ReadingStreakStore._save();

    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    const s = ReadingStreakStore.get();
    expect(s.currentStreak).toBe(1);
    expect(s.longestStreak).toBe(2);
  });
});

describe('ReadingStreakStore — the streak as it stands today', () => {
  it('keeps a streak alive when lastReadDate is yesterday', () => {
    ReadingStreakStore.recordReadingDay(_tsRelative(-2));
    ReadingStreakStore.recordReadingDay(_tsRelative(-1));
    expect(ReadingStreakStore.get().currentStreak).toBe(2);
  });

  it('breaks the streak after a missed full day (delta >= 2)', () => {
    ReadingStreakStore.recordReadingDay(_tsRelative(-3));
    const s = ReadingStreakStore.get();
    expect(s.currentStreak).toBe(0);
    expect(s.longestStreak).toBe(1); // history kept
    expect(ReadingStreakStore._load().currentStreak).toBe(1); // answered, never stored
  });

  it('is a pure read when nothing was ever recorded', () => {
    const before = ReadingStreakStore.getVersion();
    const s = ReadingStreakStore.get();
    expect(s.currentStreak).toBe(0);
    expect(ReadingStreakStore.getVersion()).toBe(before);
  });
});

describe('ReadingStreakStore — replaceAll (import path)', () => {
  it('replaces wholesale and defaults missing fields', () => {
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    ReadingStreakStore.replaceAll({ currentStreak: 7 });
    const s = ReadingStreakStore.get();
    expect(s.currentStreak).toBe(7);
    expect(s.longestStreak).toBe(0);
    expect(s.lastReadDate).toBe(null);
    expect(s.totalDays).toBe(0);
  });

  it('tolerates null / non-object payloads', () => {
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    ReadingStreakStore.replaceAll(null);
    expect(ReadingStreakStore.get().currentStreak).toBe(0);
  });
});

describe('ReadingStreakStore — a local date that went back (sweep mw13)', () => {
  it('a reading day on an earlier date (clock or time-zone change) keeps the streak, total and the later date', () => {
    ReadingStreakStore.recordReadingDay(_tsRelative(-1));
    ReadingStreakStore.recordReadingDay(_tsRelative(0));
    const before = { ...ReadingStreakStore.get() };
    expect(before.currentStreak).toBe(2);
    ReadingStreakStore.recordReadingDay(_tsRelative(-1)); // the device now says yesterday
    const s = ReadingStreakStore.get();
    expect(s.currentStreak).toBe(2);
    expect(s.totalDays).toBe(before.totalDays);
    expect(s.lastReadDate).toBe(before.lastReadDate);
  });
});

describe('ReadingStreakStore — imported counts are numbers (ds5 s11.2)', () => {
  it('a backup with string counts keeps their values; junk counts as 0', () => {
    ReadingStreakStore.replaceAll(/** @type {any} */ ({ currentStreak: '0', longestStreak: '12', totalDays: '30x', lastReadDate: null }));
    const s = ReadingStreakStore.get();
    expect(s.longestStreak).toBe(12);
    expect(s.totalDays).toBe(0);
    expect(typeof s.currentStreak).toBe('number');
  });
});

// keep (2026-12-23): one open of the app while the phone's clock was days ahead ended a streak for good, and
// reading then held every later day off until that date.
describe('ReadingStreakStore — a clock that was wrong', () => {
  const at = (/** @type {number} */ d, y = 2026, m = 11) => new Date(y, m - 1, d, 12).getTime();
  const read = (/** @type {number} */ ms) => {
    vi.setSystemTime(ms);
    ReadingStatsStore.recordCompletion({ key: 'k' + ms, words: 100, activeMs: 1000 });
    ReadingStreakStore.recordReadingDay(ms);
  };
  beforeEach(() => { ReadingStatsStore._resetForTests({ forceLoaded: true }); for (const d of [18, 19, 20]) read(at(d)); });
  afterEach(() => { vi.setSystemTime(at(22)); });

  it('REPRO: opened at 2030 and right again, the streak stands', () => {
    vi.setSystemTime(at(1, 2030, 3));
    expect(ReadingStreakStore.get().currentStreak).toBe(0);
    read(at(21));
    expect(ReadingStreakStore.get().currentStreak).toBe(4);
  });

  it('REPRO: read at 2030, the days after it count again, from the words read each day', () => {
    read(at(1, 2030, 3));
    vi.setSystemTime(at(20) + 3600000);
    expect(ReadingStreakStore.get().currentStreak).toBe(3);
    read(at(21));
    expect(ReadingStreakStore.get()).toMatchObject({ currentStreak: 4, longestStreak: 4, lastReadDate: '2026-11-21' });
    read(at(22));
    expect(ReadingStreakStore.get().currentStreak).toBe(5);
  });

  it('a streak the app of before stored as 0 is counted again', () => {
    ReadingStreakStore._load().currentStreak = 0;
    expect(ReadingStreakStore.get().currentStreak).toBe(3);
    read(at(21));
    expect(ReadingStreakStore.get().currentStreak).toBe(4);
  });

  it('a clock that is behind (2015) moves nothing back', () => {
    read(at(1, 2015, 1));
    expect(ReadingStreakStore.get().lastReadDate).toBe('2026-11-20');
    read(at(21));
    expect(ReadingStreakStore.get().currentStreak).toBe(4);
  });
});
