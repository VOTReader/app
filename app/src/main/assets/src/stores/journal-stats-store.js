/* ═══════════════════════════════════════════════════════════════
   JOURNAL STATS STORE — entry count + streaks
   ═══════════════════════════════════════════════════════════════
   Global-scope module. Bundled into bundle-b via _entry-b.js.
   Depends on: CachedStore (defined earlier in main script block).

   Tracks:
     - totalEntries: cumulative count of entries ever created
     - currentStreak: consecutive days with at least 1 entry created
     - longestStreak: best streak ever achieved
     - lastEntryDate: ISO date string (timezone-local) of most recent entry
     - milestonesUnlocked: the retired milestone ledger (Milestones were
       removed 2026-10-05). Never read or written now, but kept in the
       defaults and replaceAll so old backups import and export unchanged.

   Streak semantics:
     - "Day" = local-timezone calendar date (YYYY-MM-DD)
     - Streak +1 if the new entry's date is exactly one calendar day after
       lastEntryDate. Same-day entries don't advance the streak.
     - Streak resets to 1 if a day was skipped.
     - get() answers the streak as it stands today: 0 once a whole day was
       missed. That is worked out on every read and never stored (keep,
       2026-12-23): the app used to store the 0 at load, so one open with
       the phone's clock days ahead ended a streak for good.
     - A last day that lies ahead of now was written by such a clock, and a
       stored 0 beside a last day of today or yesterday was put there by it:
       then the days themselves are counted again (_runBefore).
═══════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeJournalStatsStore } from './store-merge.js';

/**
 * On-disk shape.
 *
 * @typedef {{
 *   totalEntries: number,
 *   currentStreak: number,
 *   longestStreak: number,
 *   lastEntryDate: string | null,
 *   milestonesUnlocked: string[]
 * }} JournalStatsData
 */

/**
 * Format a timestamp (or now) as a local-timezone date string
 * (YYYY-MM-DD). Used by the streak logic to compare calendar days
 * regardless of clock time within a day.
 *
 * @param {number | undefined} [ts]  defaults to Date.now()
 * @returns {string}
 */
export function _jrnDateStr(ts) {
  var d = ts ? new Date(ts) : new Date();
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

/**
 * Whole-day delta between two YYYY-MM-DD dates (d2 - d1). Negative
 * when d2 precedes d1. Uses local-midnight anchors so timezone DST
 * shifts don't off-by-one the result.
 *
 * @param {string} d1
 * @param {string} d2
 * @returns {number}
 */
export function _jrnDaysBetween(d1, d2) {
  var a = new Date(d1 + 'T00:00:00');
  var b = new Date(d2 + 'T00:00:00');
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/**
 * v062: a lifetime total or one day's word count as the finite, non-negative
 * number the writers keep. A backup's numbers arrived unchecked, so a string
 * total ("100") made the next completion's `total + words` concatenate into
 * "100300", which My Progress then showed and saved. A numeric string keeps
 * its value; anything else (junk, negative, NaN, Infinity) counts as 0.
 * ds5 s11.2: the journal and reading-streak restores use it too; a string
 * streak made the next entry's `total + 1` concatenate the same way.
 * @param {any} x
 * @returns {number}
 */
export function _count(x) {
  var n = (typeof x === 'number' || typeof x === 'string') ? Number(x) : NaN;
  return isFinite(n) && n > 0 ? n : 0;
}

/**
 * The days in a row up to the day before `day`, by the days stored one by one.
 * @param {Record<string, any>} days @param {string} day @returns {number}
 */
export function _runBefore(days, day) {
  var at = new Date(day + 'T12:00:00');
  for (var n = 0; ; n++) {
    at.setDate(at.getDate() - 1);
    if (!days[_jrnDateStr(at.getTime())]) return n;
  }
}

/**
 * Was `last` written while the phone's clock was ahead? More than a day after now (a day: a
 * flight west). Not while the clock says a day before July 2026: then it is now that is wrong.
 * @param {string | null} last @returns {boolean}
 */
export function _dayAhead(last) {
  var now = _jrnDateStr();
  return !!last && now > '2026-07' && _jrnDaysBetween(now, last) > 1;
}

/**
 * A stored streak as it stands today (header).
 * @param {number} streak @param {string | null} last its last day @param {() => Record<string, any>} days
 * @returns {number}
 */
export function _streakNow(streak, last, days) {
  if (!last) return streak || 0;
  var now = _jrnDateStr();
  if (_jrnDaysBetween(last, now) > 1) return 0;
  if (streak && !_dayAhead(last)) return streak;
  var stored = days();
  return _runBefore(stored, now) + (stored[now] ? 1 : 0);
}

/**
 * The streak once `day`, a later day than `last` (or any, when `last` lies ahead), is counted too.
 * @param {number} streak @param {string | null} last @param {string} day @param {() => Record<string, any>} days
 * @returns {number}
 */
export function _streakWith(streak, last, day, days) {
  var next = !!last && _jrnDaysBetween(last, day) === 1;
  if (_dayAhead(last) || (next && !streak)) return _runBefore(days(), day) + 1;
  return next ? streak + 1 : 1;
}

/** The days an entry was written on. @returns {Record<string, any>} */
function _entryDays() {
  /** @type {Record<string, any>} */ var days = {};
  if (typeof JournalStore !== 'undefined') JournalStore.all().forEach(function(/** @type {any} */ e) { days[_jrnDateStr(e.created)] = 1; });
  return days;
}

export var JournalStatsStore = extendStore(
  CachedStore('vot-journal-stats', /** @type {JournalStatsData} */ ({
    totalEntries: 0,
    currentStreak: 0,
    longestStreak: 0,
    lastEntryDate: null,
    milestonesUnlocked: []
  // dl2: merged across tabs (store-merge.js mergeJournalStatsStore). Saved blind, a
  // second tab's save took back the entries the first had counted since it loaded.
  }), { idb: true, crossTabMerge: mergeJournalStatsStore }),
  {
    /**
     * The full stats object, the streak as it stands today.
     * @returns {JournalStatsData}
     */
    get() {
      var data = this._load();
      return Object.assign({}, data, { currentStreak: _streakNow(data.currentStreak, data.lastEntryDate, _entryDays) });
    },

    /**
     * Record a NEW entry (not edits). Increments total and advances the
     * streak if it's a new calendar day.
     *
     * @param {number} ts  epoch ms (typically Date.now())
     * @returns {void}
     */
    recordNewEntry(ts) {
      if (this._shouldDefer('recordNewEntry', ts)) return;
      var data = this._load();
      var today = _jrnDateStr(ts);
      data.totalEntries = (data.totalEntries || 0) + 1;
      var last = data.lastEntryDate;
      if (last && _jrnDaysBetween(last, today) <= 0 && !_dayAhead(last)) {
        // Same-day entry, or the local date went back (a time-zone change,
        // a clock that is behind): the streak stands, and it counts today
        // even after a delete-to-zero (J5) set it to 0 earlier the same day.
        // The last entry date never moves backwards: tomorrow's entry must
        // still extend the streak from the latest day written.
        data.currentStreak = Math.max(1, _streakNow(data.currentStreak, last, _entryDays));
      } else {
        data.currentStreak = _streakWith(data.currentStreak, last, today, _entryDays);
        data.lastEntryDate = today;
      }
      if (data.currentStreak > (data.longestStreak || 0)) {
        data.longestStreak = data.currentStreak;
      }
      this._save();
      this._bump();
    },

    /**
     * Decrement total on entry deletion. Does NOT recompute streak
     * history (that would require walking every entry); the streak
     * field stays as-is and self-heals on the next recordNewEntry().
     *
     * @returns {void}
     */
    recordDeletion() {
      if (this._shouldDefer('recordDeletion')) return;
      var data = this._load();
      data.totalEntries = Math.max(0, (data.totalEntries || 0) - 1);
      // J5: deleting your LAST entry must clear the live streak — otherwise the
      // hub shows a phantom "N-day streak" with zero entries. A full recompute
      // on every delete would walk all entries; resetting only at the zero
      // boundary is the cheap, correct fix. longestStreak is history — kept.
      if (data.totalEntries === 0) data.currentStreak = 0;
      this._save();
      this._bump();
    },

    /**
     * Replace the entire stats object (W2.6 import path). Defaults
     * fill in any missing fields so a partial payload doesn't break
     * downstream readers that expect every field present.
     * @param {Partial<JournalStatsData> | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      var d = (data && typeof data === 'object' && !Array.isArray(data)) ? data : /** @type {any} */ ({});
      this._cache = /** @type {any} */ ({
        totalEntries: _count(d.totalEntries),
        currentStreak: _count(d.currentStreak),
        longestStreak: _count(d.longestStreak),
        lastEntryDate: d.lastEntryDate || null,
        milestonesUnlocked: Array.isArray(d.milestonesUnlocked) ? d.milestonesUnlocked : []
      });
      this._save();
      this._bump();
    }
  }
);

