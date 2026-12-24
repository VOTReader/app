/* W2 Tier 2 — JournalStatsStore streak regression tests.
   ────────────────────────────────────────────────────────────────────
   JournalStatsStore tracks totalEntries + currentStreak + longestStreak
   + lastEntryDate (+ milestonesUnlocked, the ledger of the Milestones
   feature removed 2026-10-05, now carried untouched). The streak math
   is calendar-day-based (local timezone, YYYY-MM-DD).

   Silent-failure modes this suite guards:
     - Same-day double entry advancing the streak (would inflate longest).
     - Two-day gap not breaking the streak (would lie to the user).
     - longestStreak shrinking when currentStreak resets (would lose history).
     - The retired milestone ledger being rewritten or dropped.
     - get() ending a streak that's still alive (today vs yesterday —
       delta is 0 or 1, not >=2), or storing the 0 it answers.
     - recordDeletion underflowing totalEntries below 0.

   All cases use `_resetForTests({ forceLoaded: true })` so the IDB
   state machine is bypassed — the store behaves exactly as the LS-only
   path with `_load()` reading via localStorage. This matches the
   conventions established in note-store.test.js / link-store.test.js.
*/

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';
import {
  JournalStatsStore,
  _jrnDateStr,
  _jrnDaysBetween,
} from './journal-stats-store.js';

// tests-4 item 6: pin the clock for the whole file. The streak tests anchor
// to "today" via _tsRelative (new Date() + day offsets) and get() compares
// lastEntryDate against today's date, so the suite runs against one fixed day, not the real
// clock. Sunday 2026-11-22, noon local, the same pin item 2 uses. Only
// Date is faked; IDB and timers keep the real clock.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-22T12:00:00') });
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  localStorage.clear();
  JournalStatsStore._resetForTests({ forceLoaded: true });
});

/** Build a Date at local noon for (year, month, day) — month is
 *  the 1-based calendar month (Jan=1) so the test reads naturally.
 *  Returns the epoch ms. */
function _ts(year, calMonth, day, hour = 12) {
  return new Date(year, calMonth - 1, day, hour, 0, 0, 0).getTime();
}

/** Build a timestamp `dayOffset` days from today, at local noon. Used
 *  to anchor streak tests to "today": get() answers 0 for a streak whose
 *  last day is ancient history. dayOffset=0 → today,
 *  dayOffset=-1 → yesterday, dayOffset=-3 → three days ago, etc. */
function _tsRelative(dayOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(12, 0, 0, 0);
  return d.getTime();
}

describe('JournalStatsStore — date helpers', () => {
  it('_jrnDateStr formats an epoch as YYYY-MM-DD (local)', () => {
    const ts = _ts(2026, 3, 7, 10);
    expect(_jrnDateStr(ts)).toBe('2026-03-07');
  });

  it('_jrnDateStr pads single-digit month/day', () => {
    expect(_jrnDateStr(_ts(2026, 1, 5))).toBe('2026-01-05');
    expect(_jrnDateStr(_ts(2026, 12, 31))).toBe('2026-12-31');
  });

  it('_jrnDaysBetween returns positive for forward delta', () => {
    expect(_jrnDaysBetween('2026-03-07', '2026-03-08')).toBe(1);
    expect(_jrnDaysBetween('2026-03-07', '2026-03-10')).toBe(3);
  });

  it('_jrnDaysBetween returns 0 for same day', () => {
    expect(_jrnDaysBetween('2026-03-07', '2026-03-07')).toBe(0);
  });

  it('_jrnDaysBetween returns negative for backward delta', () => {
    expect(_jrnDaysBetween('2026-03-10', '2026-03-07')).toBe(-3);
  });
});

describe('JournalStatsStore — recordNewEntry (streak math)', () => {
  it('first entry sets total=1, currentStreak=1, longestStreak=1', () => {
    JournalStatsStore.recordNewEntry(_tsRelative(0));

    const stats = JournalStatsStore.get();
    expect(stats.totalEntries).toBe(1);
    expect(stats.currentStreak).toBe(1);
    expect(stats.longestStreak).toBe(1);
    expect(typeof stats.lastEntryDate).toBe('string');
  });

  it('same-day double entry keeps streak at 1, total at 2', () => {
    // Same calendar day — both calls map to _jrnDateStr() of today.
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    JournalStatsStore.recordNewEntry(_tsRelative(0));

    const stats = JournalStatsStore.get();
    expect(stats.totalEntries).toBe(2);
    expect(stats.currentStreak).toBe(1);     // streak NOT advanced
    expect(stats.longestStreak).toBe(1);
  });

  it('consecutive day increments streak (delta=1 path)', () => {
    // Yesterday → today: delta=1, streak advances.
    JournalStatsStore.recordNewEntry(_tsRelative(-1));
    JournalStatsStore.recordNewEntry(_tsRelative(0));

    const stats = JournalStatsStore.get();
    expect(stats.totalEntries).toBe(2);
    expect(stats.currentStreak).toBe(2);
    expect(stats.longestStreak).toBe(2);
  });

  it('three consecutive days → streak=3 (-2, -1, 0)', () => {
    JournalStatsStore.recordNewEntry(_tsRelative(-2));
    JournalStatsStore.recordNewEntry(_tsRelative(-1));
    JournalStatsStore.recordNewEntry(_tsRelative(0));

    const stats = JournalStatsStore.get();
    expect(stats.currentStreak).toBe(3);
    expect(stats.longestStreak).toBe(3);
  });

  it('gap of 2+ days resets streak to 1, total still increments', () => {
    // -3 then 0 = 3-day gap (skipped -2 and -1) → reset to 1.
    JournalStatsStore.recordNewEntry(_tsRelative(-3));
    // The second sees lastEntryDate=-3, delta=3 → currentStreak=1. Total=2.
    JournalStatsStore.recordNewEntry(_tsRelative(0));

    const stats = JournalStatsStore.get();
    expect(stats.totalEntries).toBe(2);
    expect(stats.currentStreak).toBe(1);   // reset
    expect(stats.longestStreak).toBe(1);   // never went higher
  });

  it('longestStreak only grows — never shrinks when currentStreak resets', () => {
    // Build a 3-day streak ending today.
    JournalStatsStore.recordNewEntry(_tsRelative(-2));
    JournalStatsStore.recordNewEntry(_tsRelative(-1));
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    expect(JournalStatsStore.get().longestStreak).toBe(3);

    // Direct cache poke to simulate a future re-entry that skipped
    // multiple days. (Going via _tsRelative with a positive offset
    // would land "tomorrow" — recompute would treat that as the
    // future, fine, but we want to also assert the streak-RESET
    // path which only fires when lastEntryDate has a delta >=2 from
    // the entry ts. Easiest: manipulate the stored lastEntryDate
    // to be "today" then record a new entry 3 days from now.)
    //
    // Simpler equivalent: poke lastEntryDate to be 5 days ago, then
    // call recordNewEntry today → gap=5 → reset to 1.
    const data = JournalStatsStore._load();
    const fiveDaysAgo = new Date();
    fiveDaysAgo.setDate(fiveDaysAgo.getDate() - 5);
    data.lastEntryDate = _jrnDateStr(fiveDaysAgo.getTime());
    JournalStatsStore._save();

    JournalStatsStore.recordNewEntry(_tsRelative(0));
    const stats = JournalStatsStore.get();
    expect(stats.currentStreak).toBe(1);    // reset (5-day gap)
    expect(stats.longestStreak).toBe(3);    // preserved
  });

  it('longestStreak advances when a new streak exceeds it', () => {
    // Build a 2-day streak via direct manipulation, then add a new
    // entry that takes the streak to 3.
    const data = JournalStatsStore._load();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    data.totalEntries = 2;
    data.currentStreak = 2;
    data.longestStreak = 2;
    data.lastEntryDate = _jrnDateStr(yesterday.getTime());
    JournalStatsStore._save();

    // Today: delta=1 → currentStreak advances to 3, longestStreak
    // advances to 3.
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    const stats = JournalStatsStore.get();
    expect(stats.currentStreak).toBe(3);
    expect(stats.longestStreak).toBe(3);    // advanced
  });
});

/* Milestones were removed 2026-10-05. recordNewEntry still counts the entry
   and advances the streak; it no longer unlocks anything, and a stored
   ledger from before the removal rides along unchanged. */
describe('JournalStatsStore — recordNewEntry after the milestone removal', () => {
  it('counts the entry and returns nothing to toast', () => {
    expect(JournalStatsStore.recordNewEntry(_tsRelative(0))).toBeUndefined();
    const stats = JournalStatsStore.get();
    expect(stats.totalEntries).toBe(1);
    expect(stats.currentStreak).toBe(1);
    expect(stats.milestonesUnlocked).toEqual([]);
  });

  it('leaves an old ledger exactly as stored, past every old threshold', () => {
    const data = JournalStatsStore._load();
    data.totalEntries = 9;
    data.currentStreak = 6;
    data.longestStreak = 6;
    data.lastEntryDate = _jrnDateStr(_tsRelative(-1));
    data.milestonesUnlocked = ['first'];
    JournalStatsStore._save();

    JournalStatsStore.recordNewEntry(_tsRelative(0));   // total 10, streak 7
    const stats = JournalStatsStore.get();
    expect(stats.totalEntries).toBe(10);
    expect(stats.currentStreak).toBe(7);
    expect(stats.milestonesUnlocked).toEqual(['first']);
  });

  it('no longer exposes the milestone API', () => {
    expect(/** @type {any} */ (JournalStatsStore).milestones).toBeUndefined();
    expect(/** @type {any} */ (JournalStatsStore).unlockedMilestones).toBeUndefined();
    expect(/** @type {any} */ (JournalStatsStore)._checkMilestones).toBeUndefined();
  });
});

describe('JournalStatsStore — the streak as it stands today', () => {
  it('is a no-op when lastEntryDate is null (fresh state)', () => {
    const before = JournalStatsStore.get();
    const after = JournalStatsStore.get();
    expect(after.currentStreak).toBe(before.currentStreak);
    expect(after.lastEntryDate).toBe(null);
  });

  it('does NOT touch streak when last entry was today (delta=0)', () => {
    // Seed: pretend the user journaled today.
    const data = JournalStatsStore._load();
    data.totalEntries = 5;
    data.currentStreak = 5;
    data.longestStreak = 5;
    data.lastEntryDate = _jrnDateStr();  // today
    JournalStatsStore._save();

    const after = JournalStatsStore.get();
    expect(after.currentStreak).toBe(5);  // untouched
  });

  it('does NOT touch streak when last entry was yesterday (delta=1)', () => {
    // Build "yesterday" by subtracting 1 day from today.
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yStr = _jrnDateStr(yesterday.getTime());

    const data = JournalStatsStore._load();
    data.totalEntries = 5;
    data.currentStreak = 5;
    data.longestStreak = 5;
    data.lastEntryDate = yStr;
    JournalStatsStore._save();

    const after = JournalStatsStore.get();
    expect(after.currentStreak).toBe(5);
    expect(after.lastEntryDate).toBe(yStr);
  });

  it('breaks streak (sets to 0) when delta >= 2 days', () => {
    // Seed last entry as 3 days ago.
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    const stale = _jrnDateStr(threeDaysAgo.getTime());

    const data = JournalStatsStore._load();
    data.totalEntries = 5;
    data.currentStreak = 5;
    data.longestStreak = 5;
    data.lastEntryDate = stale;
    JournalStatsStore._save();

    const after = JournalStatsStore.get();
    expect(after.currentStreak).toBe(0);    // broken
    expect(JournalStatsStore._load().currentStreak).toBe(5);  // answered, never stored
    expect(after.longestStreak).toBe(5);    // preserved
    expect(after.totalEntries).toBe(5);     // preserved
    expect(after.lastEntryDate).toBe(stale); // unchanged
  });
});

describe('JournalStatsStore — recordDeletion', () => {
  it('decrements totalEntries', () => {
    JournalStatsStore.recordNewEntry(_tsRelative(-1));
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    expect(JournalStatsStore.get().totalEntries).toBe(2);

    JournalStatsStore.recordDeletion();
    expect(JournalStatsStore.get().totalEntries).toBe(1);
  });

  it('never goes below 0 (Math.max guard)', () => {
    // Fresh state — totalEntries already 0.
    JournalStatsStore.recordDeletion();
    expect(JournalStatsStore.get().totalEntries).toBe(0);

    JournalStatsStore.recordDeletion();
    expect(JournalStatsStore.get().totalEntries).toBe(0);
  });

  it('does NOT touch streak fields while entries remain (total-only above zero)', () => {
    JournalStatsStore.recordNewEntry(_tsRelative(-1));
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    const beforeStreak = JournalStatsStore.get().currentStreak;
    const beforeLast = JournalStatsStore.get().lastEntryDate;

    JournalStatsStore.recordDeletion(); // totalEntries 2 → 1 (still > 0)

    const after = JournalStatsStore.get();
    expect(after.currentStreak).toBe(beforeStreak);
    expect(after.lastEntryDate).toBe(beforeLast);
  });

  it('clears currentStreak when the LAST entry is deleted — J5', () => {
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    expect(JournalStatsStore.get().currentStreak).toBe(1);
    expect(JournalStatsStore.get().totalEntries).toBe(1);

    JournalStatsStore.recordDeletion(); // totalEntries → 0

    const after = JournalStatsStore.get();
    expect(after.totalEntries).toBe(0);
    expect(after.currentStreak).toBe(0);  // J5: no phantom live streak with 0 entries
    expect(after.longestStreak).toBe(1);  // history is kept
  });
});

describe('JournalStatsStore — streak edge days (sweep mw13)', () => {
  it('a new entry on the same day as a delete-to-zero counts today (streak 1, not 0)', () => {
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    JournalStatsStore.recordDeletion(); // J5: total 0, streak 0, lastEntryDate stays today
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    const s = JournalStatsStore.get();
    expect(s.totalEntries).toBe(1);
    expect(s.currentStreak).toBe(1);
  });

  it('a local date that went BACK a day (clock or time-zone change) keeps the streak and the later date', () => {
    JournalStatsStore.recordNewEntry(_tsRelative(-1));
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    const today = JournalStatsStore.get().lastEntryDate;
    expect(JournalStatsStore.get().currentStreak).toBe(2);
    JournalStatsStore.recordNewEntry(_tsRelative(-1)); // the device now says yesterday
    const s = JournalStatsStore.get();
    expect(s.totalEntries).toBe(3);
    expect(s.currentStreak).toBe(2);
    expect(s.lastEntryDate).toBe(today);
  });
});

describe('JournalStatsStore — replaceAll (import path)', () => {
  it('replaces the whole stats object', () => {
    // Today's date for lastEntryDate: a stale one would answer 0.
    const today = _jrnDateStr(_tsRelative(0));
    JournalStatsStore.replaceAll({
      totalEntries: 42,
      currentStreak: 7,
      longestStreak: 100,
      lastEntryDate: today,
      milestonesUnlocked: ['first', 'entries-10'],
    });

    const after = JournalStatsStore.get();
    expect(after.totalEntries).toBe(42);
    expect(after.currentStreak).toBe(7);
    expect(after.longestStreak).toBe(100);
    expect(after.lastEntryDate).toBe(today);
    expect(after.milestonesUnlocked).toEqual(['first', 'entries-10']);
  });

  it('fills missing fields with defaults from a partial payload', () => {
    JournalStatsStore.replaceAll({ totalEntries: 5 });

    const after = JournalStatsStore.get();
    expect(after.totalEntries).toBe(5);
    expect(after.currentStreak).toBe(0);
    expect(after.longestStreak).toBe(0);
    expect(after.lastEntryDate).toBe(null);
    expect(after.milestonesUnlocked).toEqual([]);
  });

  it('handles null gracefully (resets to defaults)', () => {
    // First populate.
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    expect(JournalStatsStore.get().totalEntries).toBe(1);

    // Now replace with null — defaults take over.
    JournalStatsStore.replaceAll(null);

    const after = JournalStatsStore.get();
    expect(after.totalEntries).toBe(0);
    expect(after.currentStreak).toBe(0);
    expect(after.lastEntryDate).toBe(null);
  });

  it('rejects an array (treats as malformed → defaults)', () => {
    JournalStatsStore.replaceAll(/** @type {any} */ ([1, 2, 3]));

    const after = JournalStatsStore.get();
    expect(after.totalEntries).toBe(0);
    expect(after.milestonesUnlocked).toEqual([]);
  });
});

describe('JournalStatsStore — imported counts are numbers (ds5 s11.2)', () => {
  it('a backup with string counts keeps their values, and the next entry adds instead of concatenating', () => {
    const today = _jrnDateStr(_tsRelative(0));
    JournalStatsStore.replaceAll(/** @type {any} */ ({
      totalEntries: '41', currentStreak: '3', longestStreak: 'junk', lastEntryDate: today,
    }));
    const s = JournalStatsStore.get();
    expect(s.totalEntries).toBe(41);
    expect(s.currentStreak).toBe(3);
    expect(s.longestStreak).toBe(0);
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    expect(JournalStatsStore.get().totalEntries).toBe(42);
  });
});

describe('JournalStatsStore — the streak math the single-suite run never took', () => {
  it('a next-day entry after a delete-to-zero restarts the streak at 1, not 0 + 1', () => {
    // Seed: yesterday's entry, streak already cleared to 0 by a delete.
    const data = JournalStatsStore._load();
    data.totalEntries = 1;
    data.currentStreak = 0;
    data.longestStreak = 0;
    data.lastEntryDate = _jrnDateStr(_tsRelative(-1));
    JournalStatsStore._save();

    JournalStatsStore.recordNewEntry(_tsRelative(0));

    const stats = JournalStatsStore.get();
    expect(stats.totalEntries).toBe(2);
    expect(stats.currentStreak).toBe(1);
    expect(stats.longestStreak).toBe(1);
  });
});

describe('JournalStatsStore — writes while hydration is pending', () => {
  it('writes queue and show in the overlay, but nothing is durable', () => {
    JournalStatsStore._resetForTests();
    JournalStatsStore.recordNewEntry(_tsRelative(0));
    expect(JournalStatsStore._queue.map((q) => q.op)).toEqual(['recordNewEntry']);
    expect(JournalStatsStore.get().totalEntries).toBe(1);
    expect(JournalStatsStore.get().currentStreak).toBe(1);
    expect(localStorage.getItem('vot-journal-stats')).toBe(null);
    JournalStatsStore.recordDeletion();
    expect(JournalStatsStore._queue.map((q) => q.op)).toEqual(['recordNewEntry', 'recordDeletion']);
    expect(JournalStatsStore.get().totalEntries).toBe(0);
    expect(JournalStatsStore.get().currentStreak).toBe(0);
    JournalStatsStore.replaceAll({ totalEntries: 7, currentStreak: 2, longestStreak: 2, lastEntryDate: _jrnDateStr(_tsRelative(0)) });
    expect(JournalStatsStore._queue.map((q) => q.op)).toEqual(['recordNewEntry', 'recordDeletion', 'replaceAll']);
    expect(JournalStatsStore.get().totalEntries).toBe(7);
    expect(JournalStatsStore.get().currentStreak).toBe(2);
    expect(localStorage.getItem('vot-journal-stats')).toBe(null);
  });
});

// keep (2026-12-23): one open of the app while the phone's clock was days ahead ended a streak for good,
// and an entry written then held every later day off until that date.
describe('JournalStatsStore — a clock that was wrong', () => {
  const at = (/** @type {number} */ d, y = 2026, m = 11) => new Date(y, m - 1, d, 12).getTime();
  /** @type {{ created: number }[]} */ let entries;
  const write = (/** @type {number} */ ms) => { vi.setSystemTime(ms); JournalStatsStore.recordNewEntry(ms); entries.push({ created: ms }); };
  beforeEach(() => { entries = []; /** @type {any} */ (globalThis).JournalStore = { all: () => entries }; });
  afterEach(() => { delete /** @type {any} */ (globalThis).JournalStore; vi.setSystemTime(at(22)); });

  it('REPRO: opened at 2030 and right again, the streak stands', () => {
    for (const d of [18, 19, 20]) write(at(d));
    vi.setSystemTime(at(1, 2030, 3));
    expect(JournalStatsStore.get().currentStreak).toBe(0);
    vi.setSystemTime(at(21));
    expect(JournalStatsStore.get().currentStreak).toBe(3);
    write(at(21));
    expect(JournalStatsStore.get().currentStreak).toBe(4);
  });

  it('REPRO: an entry written at 2030 does not hold the days after it off: they are counted from the entries', () => {
    for (const d of [18, 19, 20]) write(at(d));
    write(at(1, 2030, 3));
    vi.setSystemTime(at(20) + 3600000);
    expect(JournalStatsStore.get().currentStreak).toBe(3);
    write(at(21));
    expect(JournalStatsStore.get()).toMatchObject({ currentStreak: 4, longestStreak: 4, lastEntryDate: '2026-11-21', totalEntries: 5 });
  });

  it('a streak the app of before stored as 0 is counted again', () => {
    for (const d of [18, 19, 20]) write(at(d));
    JournalStatsStore._load().currentStreak = 0;
    expect(JournalStatsStore.get().currentStreak).toBe(3);
    write(at(21));
    expect(JournalStatsStore.get().currentStreak).toBe(4);
  });

  it('a clock that is behind (2015) moves nothing back', () => {
    for (const d of [18, 19, 20]) write(at(d));
    write(at(1, 2015, 1));
    write(at(21));
    expect(JournalStatsStore.get()).toMatchObject({ currentStreak: 4, lastEntryDate: '2026-11-21' });
  });

  it('an entry given an earlier date by its writer changes nothing', () => {
    for (const d of [18, 19, 20]) write(at(d));
    JournalStatsStore.recordNewEntry(at(2));
    expect(JournalStatsStore.get()).toMatchObject({ currentStreak: 3, lastEntryDate: '2026-11-20' });
  });
});
