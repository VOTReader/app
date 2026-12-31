/* ═══════════════════════════════════════════════════════════════
   READING STATS STORE — words read, pace, and in-progress frontiers
   ═══════════════════════════════════════════════════════════════
   Bundled into bundle-b via _entry-b.js.
   Depends on: CachedStore/extendStore + _jrnDateStr (journal-stats).

   The measurement half of the read detector (use-read-tracker.js):
   the detector decides WHEN a genuine read happened; this store is
   the durable ledger of WHAT that adds up to.

   Tracks:
     - totalWordsRead / totalActiveMs / totalCompletions — lifetime
       sums of CREDITED reads (detector-fired or the words at manual
       mark time). activeMs is visibility-honest reading time only.
     - rereads — completions of an item that was already read once.
     - wordsByDay — 'YYYY-MM-DD' → words credited that local day.
       Bounded: pruned to the most recent ~400 day keys.
     - wpmSamples — rolling window (50) of {w, ms} from completed
       reads with sane pace, for the MEASURED words-per-minute the
       display surfaces use instead of a 230-wpm guess.
     - progress — readKey → { b: how many pieces the text has (about
       40 words each; whole blocks until 2026-12-27), c: the indices of
       those read, t: last-touch ts }. The per-item reading FRONTIER for
       in-progress items; the next visit goes on from it (use-read-tracker).
       Since 2026-08-04 it does NOT
       move the viewport — the frontier jump was retired by owner call
       and use-scroll-memory's saved position owns reopening. The data
       feeds the reading record and the held per-letter skim indicator
       (BACKLOG [21]). LRU-bounded to 50 in-progress items; an item's
       entry is DELETED the moment it completes (the frontier of a
       finished read is meaningless).

   Day semantics reuse _jrnDateStr (local-timezone calendar dates),
   matching JournalStats + ReadingStreak so all three "day" concepts
   agree across midnight.

   EVERY mutation calls _save() AND _bump() (CachedStore's contract).
   Until 2026-08-04 only replaceAll bumped, so getVersion() sat frozen
   through completions, pace samples and frontier writes — and both
   subscribers (MyProgressScreen.jsx:118, SettingsScreen.jsx:405) read
   this store through useSyncExternalStore(subscribe, getVersion). An open
   stats screen therefore showed stale numbers no matter how much the
   reader read; you only saw the truth by navigating away and back.
   ═══════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { _jrnDateStr, _count } from './journal-stats-store.js';
import { mergeReadingStatsStore } from './store-merge.js';

/**
 * @typedef {{
 *   totalWordsRead: number,
 *   totalActiveMs: number,
 *   totalCompletions: number,
 *   rereads: number,
 *   wordsByDay: Record<string, number>,
 *   wpmSamples: Array<{ w: number, ms: number }>,
 *   progress: Record<string, { b: number, c: number[], t: number,
 *                              w?: number, tw?: number, ms?: number }>,
 *   milestonesUnlocked: string[]
 * }} ReadingStatsData
 */

/* Milestones were removed 2026-10-05 (the screen, the Progress strip, the
   unlock toasts and utils/achievements.js). `milestonesUnlocked` is the old
   unlock ledger: never read or written now, but kept in the defaults and in
   replaceAll so old backups import and export unchanged. */

var MAX_DAY_KEYS = 400;
var MAX_WPM_SAMPLES = 50;
var MAX_PROGRESS_ITEMS = 50;
// Pace sanity band for wpm samples: outside it the "read" was autoscroll
// parked overnight or a skim the detector shouldn't have credited — either
// way not evidence about the user's true pace.
var WPM_MIN = 30;
var WPM_MAX = 1500;
// A measured pace is only shown once it rests on this many samples.
var WPM_MIN_SAMPLES = 5;
/** The page whose reading was just counted, until it is left: with Mark as read off none is. */
var _justCounted = '';

/**
 * W10: a sample recordPaceSample would have kept: a positive word count and time
 * whose pace is inside the WPM_MIN..WPM_MAX band (unchanged since the ledger
 * began, so every real sample passes). Imported samples arrived unchecked, and
 * one null, zero-time or absurd sample made the pace NaN, Infinity or a throw on
 * My Progress and the reading-minutes chip.
 * @param {any} s
 * @returns {boolean}
 */
function _isPaceSample(s) {
  if (!s || typeof s !== 'object' || typeof s.w !== 'number' || typeof s.ms !== 'number') return false;
  if (!(s.w > 0) || !(s.ms > 0) || !isFinite(s.w) || !isFinite(s.ms)) return false;
  var wpm = s.w / s.ms * 60000;
  return wpm >= WPM_MIN && wpm <= WPM_MAX;
}

// A wordsByDay key exactly as _jrnDateStr writes it: a local YYYY-MM-DD date.
var DAY_KEY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Keep the most recent MAX_DAY_KEYS day buckets (in place).
 * @param {Record<string, number>} byDay
 * @returns {void}
 */
function _pruneDays(byDay) {
  var dayKeys = Object.keys(byDay);
  if (dayKeys.length <= MAX_DAY_KEYS) return;
  dayKeys.sort();  // YYYY-MM-DD sorts chronologically
  for (var i = 0; i < dayKeys.length - MAX_DAY_KEYS; i++) delete byDay[dayKeys[i]];
}

/**
 * v062: an imported `wordsByDay` as recordCompletion writes it: day keys
 * only, each a positive word count, bounded to MAX_DAY_KEYS.
 * @param {any} raw
 * @returns {Record<string, number>}
 */
function _normalizeWordsByDay(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  /** @type {Record<string, number>} */
  var out = {};
  var keys = Object.keys(raw);
  for (var i = 0; i < keys.length; i++) {
    var words = _count(raw[keys[i]]);
    if (words && DAY_KEY.test(keys[i])) out[keys[i]] = words;
  }
  _pruneDays(out);
  return out;
}

/**
 * Coerce an imported `progress` map into exactly the shape recordProgress
 * writes, dropping anything that can't be made sense of, and keep only the
 * most-recently-touched MAX_PROGRESS_ITEMS. Import validation checks the
 * envelope's top level only, so this is where nested reading stats get their
 * type + bounds check.
 *
 * @param {any} raw
 * @returns {Record<string, { b: number, c: number[], t: number, w?: number, tw?: number, ms?: number }>}
 */
function _normalizeProgress(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  /** @type {Record<string, any>} */
  var out = {};
  var keys = Object.keys(raw);
  for (var i = 0; i < keys.length; i++) {
    var v = raw[keys[i]];
    if (!v || typeof v !== 'object') continue;
    var b = Math.max(0, Math.floor(Number(v.b) || 0));
    if (!b) continue;                                   // no block count = unusable
    var c = [];
    if (Array.isArray(v.c)) {
      var seen = {};
      for (var j = 0; j < v.c.length; j++) {
        var idx = Math.floor(Number(v.c[j]));
        // In-range, integral, de-duplicated — the invariants the readers
        // (and the frontier math) assume of a locally-written entry.
        if (!isFinite(idx) || idx < 0 || idx >= b || seen[idx]) continue;
        seen[idx] = true;
        c.push(idx);
      }
      c.sort(function(a, z) { return a - z; });
    }
    /** @type {any} */
    var entry = { b: b, c: c, t: Math.max(0, Math.floor(Number(v.t) || 0)) };
    var tw = Number(v.tw), w = Number(v.w);
    if (isFinite(tw) && tw > 0) entry.tw = tw;
    if (isFinite(w) && w >= 0) entry.w = entry.tw ? Math.min(w, entry.tw) : w;
    if (_count(v.ms)) entry.ms = _count(v.ms);
    out[keys[i]] = entry;
  }
  _dropOldest(out);
  return out;
}

/** Keep the MAX_PROGRESS_ITEMS touched last. @param {Record<string, any>} map */
function _dropOldest(map) {
  var keys = Object.keys(map);
  if (keys.length <= MAX_PROGRESS_ITEMS) return;
  keys.sort(function(a, z) { return (map[a].t || 0) - (map[z].t || 0); });
  for (var k = 0; k < keys.length - MAX_PROGRESS_ITEMS; k++) delete map[keys[k]];
}

export var ReadingStatsStore = extendStore(
  CachedStore('vot-reading-stats', /** @type {ReadingStatsData} */ ({
    totalWordsRead: 0,
    totalActiveMs: 0,
    totalCompletions: 0,
    rereads: 0,
    wordsByDay: {},
    wpmSamples: [],
    progress: {},
    milestonesUnlocked: []
  // dl2: merged across tabs (store-merge.js mergeReadingStatsStore). Saved blind, a
  // second tab's save took back every word the first had credited since it loaded.
  }), { idb: true, crossTabMerge: mergeReadingStatsStore }),
  {
    /** @returns {ReadingStatsData} */
    get() { return this._load(); },

    /**
     * Record one CREDITED read completion.
     *
     * @param {{ key: string, words: number, activeMs: number,
     *           wasReadBefore?: boolean, ts?: number }} args
     * @returns {void}
     */
    recordCompletion(args) {
      if (this._shouldDefer('recordCompletion', args)) return;
      var words = Math.max(0, Math.round((args && args.words) || 0));
      var ms = Math.max(0, Math.round((args && args.activeMs) || 0));
      if (!words) return;
      var data = this._load();
      // _count, not `|| 0`: a string an earlier import stored would concatenate.
      data.totalWordsRead = _count(data.totalWordsRead) + words;
      data.totalActiveMs = _count(data.totalActiveMs) + ms;
      data.totalCompletions = _count(data.totalCompletions) + 1;
      _justCounted = args.key;
      if (args && args.wasReadBefore) data.rereads = _count(data.rereads) + 1;

      var day = _jrnDateStr(args && args.ts);
      var byDay = data.wordsByDay || (data.wordsByDay = {});
      byDay[day] = _count(byDay[day]) + words;
      _pruneDays(byDay);

      // NOTE: no pace sampling here. Completion fires the instant activeMs
      // crosses the required floor, so a completion-time sample is biased
      // toward exactly the 600-wpm ceiling on every fits-viewport page.
      // Pace evidence arrives via recordPaceSample at VISIT END instead.

      // A completed item's frontier is meaningless — a future visit starts
      // a fresh read-through.
      if (args && args.key && data.progress && data.progress[args.key]) {
        delete data.progress[args.key];
      }
      this._save();
      this._bump();
    },

    /**
     * Merge in-progress segment credits for one item (the frontier data).
     * Called throttled by the read tracker while a partial read is under
     * way. `creditedIdx` are indices into the item's rendered segment
     * list; they UNION with what's already stored so revisits extend
     * rather than reset.
     *
     * @param {string} key
     * @param {number} blockCount
     * @param {number[]} creditedIdx
     * @param {number[]} [segmentWords] each segment's words, for word-weighted progress
     * @param {number} [ms] the time on the page all of it took
     * @returns {void}
     */
    recordProgress(key, blockCount, creditedIdx, segmentWords, ms) {
      if (this._shouldDefer('recordProgress', key, blockCount, creditedIdx, segmentWords, ms)) return;
      if (!key || !blockCount) return;
      var data = this._load();
      var map = data.progress || (data.progress = {});
      var prev = map[key];
      // A block-count change means the content re-rendered differently
      // (font change reflow doesn't alter segment COUNT — data edits or a
      // different translation do). Stale indices are useless: start over.
      var same = prev && prev.b === blockCount;
      var credited = same ? prev.c : [];
      var set = {};
      for (var i = 0; i < credited.length; i++) set[credited[i]] = true;
      for (var j = 0; j < (creditedIdx || []).length; j++) set[creditedIdx[j]] = true;
      var merged = Object.keys(set).map(Number).sort(function(a, b) { return a - b; });
      /** @type {ReadingStatsData['progress'][string]} */
      var next = { b: blockCount, c: merged, t: Date.now() };
      var took = Math.max(ms || 0, (same && prev.ms) || 0);
      if (took) next.ms = took;
      if (segmentWords && segmentWords.length === blockCount) {
        next.tw = segmentWords.reduce(function(sum, w) { return sum + Math.max(0, Number(w) || 0); }, 0);
        next.w = merged.reduce(function(sum, idx) { return sum + Math.max(0, Number(segmentWords[idx]) || 0); }, 0);
      }
      map[key] = next;

      _dropOldest(map);
      this._save();
      this._bump();
    },

    /**
     * In-progress data for one item, or null.
     * @param {string} key
     * @returns {{ b: number, c: number[], t: number, w?: number, tw?: number, ms?: number } | null}
     */
    getProgress(key) {
      var map = this._load().progress;
      return (map && map[key]) || null;
    },

    /**
     * @param {string} key
     * @returns {void}
     */
    clearProgress(key) {
      if (this._shouldDefer('clearProgress', key)) return;
      var data = this._load();
      if (data.progress && data.progress[key]) {
        delete data.progress[key];
        this._save();
        this._bump();
      }
    },

    /**
     * Clear every in-progress frontier under one read-key prefix. Lifetime
     * words/time/streak data is deliberately retained: clearing checkmarks
     * resets navigation state, not the historical reading ledger.
     * @param {string} prefix
     * @returns {void}
     */
    clearProgressByPrefix(prefix) {
      if (this._shouldDefer('clearProgressByPrefix', prefix)) return;
      if (!prefix) return;
      var data = this._load();
      var map = data.progress;
      if (!map) return;
      var changed = false;
      Object.keys(map).forEach(function(key) {
        if (key.indexOf(prefix) === 0) { delete map[key]; changed = true; }
      });
      if (changed) { this._save(); this._bump(); }
    },

    /**
     * Median measured reading pace in words/minute, or null until enough
     * completed reads exist to be honest about it.
     * @returns {number | null}
     */
    measuredWpm() {
      var samples = (this._load().wpmSamples || []).filter(_isPaceSample);
      if (samples.length < WPM_MIN_SAMPLES) return null;
      var rates = samples.map(function(s) { return s.w / s.ms * 60000; })
        .sort(function(a, b) { return a - b; });
      var mid = Math.floor(rates.length / 2);
      var med = rates.length % 2 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2;
      return Math.round(med);
    },

    /**
     * A reading-PACE sample, recorded by the tracker at VISIT END (not at
     * the completion instant — completion fires the moment activeMs crosses
     * the required floor, so completion-time samples would bias toward
     * exactly 600 wpm on every fits-viewport page). Only plausible-pace
     * samples where the reader demonstrably kept reading past the minimum
     * become evidence.
     *
     * No words: no evidence (a page read in two sittings).
     * `moreMs`: how long the page stayed open after it was counted, which is
     * time spent reading too (use-read-tracker.js).
     *
     * @param {{ words: number, activeMs: number, requiredMs: number, key?: string | null, moreMs?: number }} args
     * @returns {void}
     */
    recordPaceSample(args) {
      if (this._shouldDefer('recordPaceSample', args)) return;
      var more = Math.round((args && args.moreMs) || 0);
      if (more > 0 && args.key === _justCounted) {
        var stats = this._load();
        stats.totalActiveMs = _count(stats.totalActiveMs) + more;
        this._save();
        this._bump();
      }
      _justCounted = '';
      var words = Math.max(0, Math.round((args && args.words) || 0));
      var ms = Math.max(0, Math.round((args && args.activeMs) || 0));
      var required = Math.max(0, Math.round((args && args.requiredMs) || 0));
      if (!words || !ms) return;
      // Boundary guard: a session that ended AT the minimum (walk-away,
      // skim that barely qualified) says nothing about true pace.
      if (ms <= required + 1500) return;
      var wpm = words / ms * 60000;
      if (wpm < WPM_MIN || wpm > WPM_MAX) return;
      var data = this._load();
      var samples = data.wpmSamples || (data.wpmSamples = []);
      samples.push({ w: words, ms: ms });
      if (samples.length > MAX_WPM_SAMPLES) samples.splice(0, samples.length - MAX_WPM_SAMPLES);
      this._save();
      this._bump();
    },

    /**
     * Replace the entire stats object (import path). Defaults fill in any
     * missing fields so a partial payload doesn't break readers.
     * @param {Partial<ReadingStatsData> | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      var d = (data && typeof data === 'object' && !Array.isArray(data)) ? data : /** @type {any} */ ({});
      this._cache = /** @type {any} */ ({
        // v062: the totals and day buckets cross the same trust boundary as
        // progress below: finite, non-negative numbers, real day keys, and
        // the MAX_DAY_KEYS bound recordCompletion keeps.
        totalWordsRead: _count(d.totalWordsRead),
        totalActiveMs: _count(d.totalActiveMs),
        totalCompletions: _count(d.totalCompletions),
        rereads: _count(d.rereads),
        wordsByDay: _normalizeWordsByDay(d.wordsByDay),
        wpmSamples: Array.isArray(d.wpmSamples) ? d.wpmSamples.filter(_isPaceSample).slice(-MAX_WPM_SAMPLES) : [],
        // Import is a TRUST BOUNDARY: the envelope validator checks the
        // top-level shape only, so nested per-item progress arrived
        // unchecked and unbounded — a hand-edited or corrupt .votbak could
        // seed thousands of entries with garbage members, breaking the
        // LRU-50 invariant every writer assumes and feeding NaN into the
        // word-weighted progress math. Normalize to the same shape
        // recordProgress writes, then apply the same bound.
        progress: _normalizeProgress(d.progress),
        // Must be listed HERE: replaceAll rebuilds _cache from an explicit
        // field list, so a field omitted is a field a .votbak restore wipes.
        milestonesUnlocked: Array.isArray(d.milestonesUnlocked)
          ? d.milestonesUnlocked.filter(function(k) { return typeof k === 'string'; })
          : []
      });
      this._save();
      this._bump();
    },

    /**
     * The last `n` local calendar days (today last), each with the words
     * credited that day — the My Progress mini-bars.
     * @param {number} n
     * @returns {Array<{ date: string, words: number }>}
     */
    wordsForDays(n) {
      var byDay = this._load().wordsByDay || {};
      var out = [];
      // Walk LOCAL CALENDAR dates, not fixed 24-hour steps. Subtracting
      // i * 86400000 skips a day across a DST spring-forward: just after
      // midnight on the day after the transition, "24 hours ago" lands two
      // local dates back, so one bar silently vanished and another repeated.
      // new Date(y, m, d - i) normalizes into the correct calendar day.
      var today = new Date();
      for (var i = n - 1; i >= 0; i--) {
        var day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
        var d = _jrnDateStr(day.getTime());
        out.push({ date: d, words: byDay[d] || 0 });
      }
      return out;
    }
  }
);
