/* ═══════════════════════════════════════════════════════════════
   READING STREAK STORE — consecutive days of reading
   ═══════════════════════════════════════════════════════════════
   Global-scope module. Bundled into bundle-b via _entry-b.js.
   Depends on: CachedStore.

   Tracks the "days reading" streak shown on the My Progress
   dashboard. A "reading day" is any calendar day on which at least
   one dwell commit fired (use-reading-dwell.js — the user actually
   sat on a reading screen past the dwell threshold). Manual
   mark-as-read toggles do NOT count; only real reading time does.

   Tracks:
     - currentStreak: consecutive days with at least 1 reading dwell
     - longestStreak: best streak ever achieved
     - lastReadDate: ISO local-timezone date (YYYY-MM-DD) of the most
                     recent reading day
     - totalDays: cumulative count of distinct reading days ever

   Streak semantics (mirrors JournalStatsStore):
     - "Day" = local-timezone calendar date (YYYY-MM-DD)
     - Streak +1 when the new reading day is exactly one calendar day
       after lastReadDate. Same-day commits are no-ops.
     - Streak resets to 1 when a day was skipped.
     - get() answers the streak as it stands today (0 once a whole day was
       missed) and stores nothing; after a clock that was wrong the days are
       counted again from the words read each day (journal-stats-store.js).
═══════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { _jrnDateStr, _jrnDaysBetween, _count, _dayAhead, _streakNow, _streakWith } from './journal-stats-store.js';
import { ReadingStatsStore } from './reading-stats-store.js';
import { mergeReadingStreakStore } from './store-merge.js';

/**
 * On-disk shape.
 *
 * @typedef {{
 *   currentStreak: number,
 *   longestStreak: number,
 *   lastReadDate: string | null,
 *   totalDays: number
 * }} ReadingStreakData
 */

/** The days something was read to its end on. @returns {Record<string, any>} */
function _readDays() { return ReadingStatsStore._load().wordsByDay || {}; }

export var ReadingStreakStore = extendStore(
  CachedStore('vot-reading-streak', /** @type {ReadingStreakData} */ ({
    currentStreak: 0,
    longestStreak: 0,
    lastReadDate: null,
    totalDays: 0
  // dl2: merged across tabs (store-merge.js mergeReadingStreakStore). Saved blind, a tab
  // left open overnight restarted the streak the other tab had kept up.
  }), { idb: true, crossTabMerge: mergeReadingStreakStore }),
  {
    /**
     * The full streak object, the streak as it stands today.
     * @returns {ReadingStreakData}
     */
    get() {
      var data = this._load();
      return Object.assign({}, data, { currentStreak: _streakNow(data.currentStreak, data.lastReadDate, _readDays) });
    },

    /**
     * Record that reading happened now. Same-day calls after the first
     * are no-ops (no write). Advances the streak on a consecutive day,
     * resets it to 1 after a gap.
     *
     * @param {number} [ts]  epoch ms (defaults to Date.now())
     * @returns {void}
     */
    recordReadingDay(ts) {
      if (this._shouldDefer('recordReadingDay', ts)) return;
      var data = this._load();
      var today = _jrnDateStr(ts);
      var last = data.lastReadDate;
      if (last === today) return; // same-day — nothing to do
      // The local date went back (a time-zone change, a clock that is behind): that
      // day is behind the latest one counted, so the streak and total stand. A last
      // day that lies ahead of now is no such day: it held every later one off.
      if (last && _jrnDaysBetween(last, today) < 0 && !_dayAhead(last)) return;
      data.currentStreak = _streakWith(data.currentStreak, last, today, _readDays);
      data.lastReadDate = today;
      data.totalDays = (data.totalDays || 0) + 1;
      if (data.currentStreak > (data.longestStreak || 0)) {
        data.longestStreak = data.currentStreak;
      }
      this._save();
      this._bump();
    },

    /**
     * Replace the entire streak object (import path). Defaults fill in
     * any missing fields so a partial payload doesn't break readers.
     * @param {Partial<ReadingStreakData> | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      var d = (data && typeof data === 'object' && !Array.isArray(data)) ? data : /** @type {any} */ ({});
      this._cache = /** @type {any} */ ({
        currentStreak: _count(d.currentStreak),
        longestStreak: _count(d.longestStreak),
        lastReadDate: d.lastReadDate || null,
        totalDays: _count(d.totalDays)
      });
      this._save();
      this._bump();
    }
  }
);
