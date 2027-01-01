/* What was read: words, pace and the places in progress. use-read-tracker.js decides when a read happened, this keeps
   what it adds up to. In bundle-b, through _entry-b.js.

   - totalWordsRead, totalActiveMs, totalCompletions: credited reads only, and only time the page was visible; rereads
   - wordsByDay: 'YYYY-MM-DD' → words, by local days (_jrnDateStr, as the journal and the streak count them)
   - wpmSamples: the last 50 { w, ms } with a sane pace
   - progress: readKey → { b: how many pieces the text has, c: those read, t: last touched }, the latest 50; gone when
   the item is finished. It does not move the page: use-scroll-memory does.

   Every method that changes something calls _save() and _bump(): the screens read this store by its version. */

import { CachedStore, extendStore } from './cached-store.js';
import { _jrnDateStr, _count } from './journal-stats-store.js';
import { mergeReadingStatsStore } from './store-merge.js';

/**
 * @typedef {{
 * totalWordsRead: number,
 * totalActiveMs: number,
 * totalCompletions: number,
 * rereads: number,
 * wordsByDay: Record<string, number>,
 * wpmSamples: Array<{ w: number, ms: number }>,
 * progress: Record<string, { b: number, c: number[], t: number,
 * w?: number, tw?: number, ms?: number }>,
 * milestonesUnlocked: string[]
 * }} ReadingStatsData
 */

/* `milestonesUnlocked` is no longer used, and kept so that old backups come and go unchanged. */

var MAX_DAY_KEYS = 400;
var MAX_WPM_SAMPLES = 50;
var MAX_PROGRESS_ITEMS = 50;
// Outside it, autoscroll ran by itself or the page was skimmed.
var WPM_MIN = 30;
var WPM_MAX = 1500;
// A measured pace is only shown once it rests on this many samples.
var WPM_MIN_SAMPLES = 5;
/** The page whose reading was just counted, until it is left: with Mark as read off none is. */
var _justCounted = '';

/**
 * One that recordPaceSample would have kept. An imported one is unchecked, and a null or a zero time would make the
 * pace NaN.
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
 * From an import: real day keys with a positive count, MAX_DAY_KEYS at most.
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
 * From an import, in the shape recordProgress writes: what makes no sense goes, the latest MAX_PROGRESS_ITEMS stay.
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
  // Two tabs' copies are merged.
  }), { idb: true, crossTabMerge: mergeReadingStatsStore }),
  {
    /** @returns {ReadingStatsData} */
    get() { return this._load(); },

    /**
     * One credited read.
     * @param {{ key: string, words: number, activeMs: number,
     * wasReadBefore?: boolean, ts?: number }} args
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

      // No pace sample here: a read counts the moment the least time is reached, which would always look like the
      // fastest pace allowed. See recordPaceSample.

      // A completed item's frontier is meaningless — a future visit starts
      // a fresh read-through.
      if (args && args.key && data.progress && data.progress[args.key]) {
        delete data.progress[args.key];
      }
      this._save();
      this._bump();
    },

    /**
     * More pieces read of an item in progress: they join those already there. `creditedIdx`: their places in the text.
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
      // Another number of pieces is another text: start over.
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
     * Every place in progress under a prefix. Words, time and streak stay: taking marks off does not undo the reading.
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
     * The median pace in words a minute; null until there are enough samples.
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
     * A sample of the pace, at the end of a visit. None without words (a page read in two sittings). `moreMs`: how long
     * the page stayed open after it was counted.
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
     * For an import: missing fields get their defaults.
     * @param {Partial<ReadingStatsData> | null | undefined} data
     * @returns {void}
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      var d = (data && typeof data === 'object' && !Array.isArray(data)) ? data : /** @type {any} */ ({});
      this._cache = /** @type {any} */ ({
        // An import is not trusted: see the normalizers.
        totalWordsRead: _count(d.totalWordsRead),
        totalActiveMs: _count(d.totalActiveMs),
        totalCompletions: _count(d.totalCompletions),
        rereads: _count(d.rereads),
        wordsByDay: _normalizeWordsByDay(d.wordsByDay),
        wpmSamples: Array.isArray(d.wpmSamples) ? d.wpmSamples.filter(_isPaceSample).slice(-MAX_WPM_SAMPLES) : [],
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
     * The last `n` local days, today last, each with its words.
     * @param {number} n
     * @returns {Array<{ date: string, words: number }>}
     */
    wordsForDays(n) {
      var byDay = this._load().wordsByDay || {};
      var out = [];
      // By calendar dates: 24-hour steps skip a day when the clocks change.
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
