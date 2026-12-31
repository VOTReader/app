/* ═══════════════════════════════════════════════════════════════
   READING PLAN STORE — the reader's plan runs (mw18, 2026-10-22)
   ═══════════════════════════════════════════════════════════════
   Each record is one run of one plan (data/plan-engine.js PlanRun: its
   frozen items, day cuts, weekdays, planned finish and its own dated
   ticks). rp1 kept plans in settings.readingPlans, which merges
   last-writer-wins with the rest of the settings (store-merge.js
   mergeStateStore), so a tick in one tab could undo an edit in another
   (plans brief §6 bug 11). Here every run merges on its own and two
   copies of a run keep the ticks of both.

   noteRead(bid, cid) is called by the read record (useReadProgress) for
   every completed read, full listen and manual mark, BEFORE its global
   Mark-as-read gate: a running plan tracks its own days even with that
   switch off (Corbin's call 3b, 10-22). The Matthew Study Bible marks
   'matthew' while the Bible plans hold 'matthew-plain' (bug 2), so a
   'matthew' read ticks both.

   plan-own (Corbin 11-26, 12-22: "I want my plan to be independent"): a run
   with countAnywhere false counts a read only when it was opened from that
   plan: the plan page on screen (setSitting, told by utils/plan-mode.js,
   since bundle-b cannot import it) or the plan's own Listen (opts.run). A read from anywhere else ticks nothing in such a run; the run keeps
   its date (own), and the plan's page says "You read this on your own
   today" and offers to count it.

   Registered like every user-data store: idb-adapter STORE_NAMES (+ DB
   version), _entry-b window map, import-validators, backup-flow export,
   user-data-size, data-safety summarize/mergeForRestore.
   ═══════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergePlanStore } from './store-merge.js';
import { tickItem, todayKey, countsAnywhere } from '../data/plan-engine.js';

/** @typedef {import('../data/plan-engine.js').PlanRun} PlanRun */

/** A record worth keeping: an id, a plan, a start, and tracks of items (a broken import never reaches the engine). @param {any} r */
function _valid(r) {
  return !!(r && typeof r === 'object' && typeof r.id === 'string' && r.id && typeof r.plan === 'string'
    && typeof r.start === 'string' && Array.isArray(r.segs) && Array.isArray(r.tracks)
    && r.tracks.every((/** @type {any} */ t) => t && Array.isArray(t.items)
      && t.items.every((/** @type {any} */ it) => it && typeof it.k === 'string')));
}

/** The read keys a read of (bid, cid) ticks: 'matthew' reads count for 'matthew-plain' too. */
const _keysFor = (/** @type {string} */ bid, /** @type {any} */ cid) =>
  (bid === 'matthew' ? ['matthew:' + cid, 'matthew-plain:' + cid] : [bid + ':' + cid]);

/** Whether a run's start date has come (a 'YYYY-MM-DD' key compares as text). Reads made before a later start are
    counted only when the reader asks (Count my N, a session, a tick on the plan page), never on their own (C6). */
const _begun = (/** @type {any} */ r, /** @type {string} */ key) => !(typeof r.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.start) && r.start > key);

/** @typedef {{ runId: string, keys: string[] }} PlanSitting the plan sitting open now: its run and the readings of its day(s) */
/** @type {PlanSitting | null} */
let _sitting = null;
/** The keys of (bid, cid) this run counts now: all of them when it counts reading from anywhere or its own Listen played
    them to the end (heardIn), else the ones its open sitting holds.
    @param {any} r @param {string[]} keys @param {string} [heardIn] */
const _countable = (r, keys, heardIn) => (countsAnywhere(r) || heardIn === r.id ? keys : keys.filter((k) =>
  _sitting && _sitting.runId === r.id && _sitting.keys.includes(k)));

export const ReadingPlanStore = extendStore(
  CachedStore('vot-reading-plans', /** @type {PlanRun[]} */ ([]), { idb: true, crossTabMerge: mergePlanStore }),
  {
    /** @returns {PlanRun[]} */
    _load() {
      if (Array.isArray(this._cache)) return this._cache;
      if (this._idb && this._state !== 'loaded') {
        return /** @type {PlanRun[]} */ (this._pendingCache !== null ? this._pendingCache : []);
      }
      // a damaged record (anything but a list) is an empty one: Home reads this store, and it did not open
      if (this._cache) return (this._cache = []);
      try { this._cache = JSON.parse(localStorage.getItem('vot-reading-plans') || '[]'); }
      catch (_e) { this._cache = []; }
      if (!Array.isArray(this._cache)) this._cache = [];
      return /** @type {PlanRun[]} */ (this._cache);
    },

    /** Every run, any status. @returns {PlanRun[]} */
    all() { return this._load().filter(_valid); },

    /** The runs being followed: running or paused. @returns {PlanRun[]} */
    active() { return this.all().filter((r) => r.status === 'running' || r.status === 'paused'); },

    /** @param {string} id @returns {PlanRun | null} */
    get(id) { return this.all().find((r) => r.id === id) || null; },

    /**
     * Add or replace a run (by id).
     * @param {PlanRun} run
     */
    put(run) {
      if (!_valid(run)) return;
      if (this._shouldDefer('put', run)) return;
      // plans2: a saved run keeps its place (running plans stay in start order; a save used to move it to the end).
      const list = this._load().slice();
      const at = list.findIndex((r) => r && r.id === run.id);
      if (at >= 0) list[at] = run; else list.push(run);
      this._cache = list;
      this._save();
      this._bump();
    },

    /** @param {string} id */
    remove(id) {
      if (this._shouldDefer('remove', id)) return;
      this._cache = this._load().filter((r) => !r || r.id !== id);
      this._save();
      this._bump();
    },

    /**
     * A chapter or letter was read (or listened to the end, or marked): tick it in every running run that holds it and
     * counts it (a paused one counts only its own Listen, as it does a page read in it), and note its date in one that
     * counts only its own reading. Dated by the reader's local date.
     * @param {string} bid @param {string | number} cid @param {Date} [now]
     * @param {{ run?: string, twin?: string }} [opts] run: heard to its end in that plan's own Listen (the player's queue names it,
     *   so it holds over a reload and past midnight); twin: the key it was read under, for the letter's other copy
     *   (hooks/use-one-read-mark.js): a plan that ticked that one has nothing of its own to say of this
     */
    noteRead(bid, cid, now, opts) {
      if (!bid || cid == null || cid === '') return;
      const keys = _keysFor(String(bid), cid);
      const when = now || new Date();
      const key = todayKey(when);
      if (this._shouldDefer('noteRead', bid, cid, when, opts)) return;
      const holds = (/** @type {any} */ r, /** @type {string} */ k) => r.tracks.some((/** @type {any} */ t) => t.items.some((/** @type {any} */ it) => it.k === k));
      let changed = false;
      const next = this._load().map((r) => {
        if (!_valid(r) || !(opts && opts.run === r.id || r.status === 'running' && _begun(r, key))) return r;
        const count = _countable(r, keys, opts && opts.run);
        let out = r;
        for (const k of count) out = tickItem(out, k, key, when.getTime());
        if (!count.length && !(opts && opts.twin && opts.twin in (r.ticks || {}))) for (const k of keys) {
          if (!(k in (r.ticks || {})) && (r.own || {})[k] !== key && holds(r, k)) out = { ...out, own: { ...(out.own || {}), [k]: key }, updated: when.getTime() };
        }
        if (out !== r) changed = true;
        return out;
      });
      if (!changed) return;
      this._cache = next;
      this._save();
      this._bump();
    },

    /**
     * The plan sitting open now (utils/plan-mode.js notePlanPage: the page on screen is read in a plan day; null when it is not): an OFF
     * run counts the readings it holds.
     * @param {PlanSitting | null} s
     */
    setSitting(s) { _sitting = s; },

    /**
     * Whether a running or paused run that has started holds this chapter or letter (plans2: the reader keeps its read detector on for
     * plan items when Mark as read is off).
     * @param {string} bid @param {string | number} cid
     */
    holds(bid, cid) {
      if (!bid || cid == null || cid === '') return false;
      const keys = _keysFor(String(bid), cid);
      const key = todayKey(new Date());
      return this.active().some((r) => _begun(r, key) && r.tracks.some((t) => t.items.some((it) => keys.includes(it.k))));
    },

    /**
     * Replace every run (backup import and restore).
     * @param {PlanRun[] | null | undefined} data
     */
    replaceAll(data) {
      if (this._shouldDefer('replaceAll', data)) return;
      this._cache = Array.isArray(data) ? data.filter(_valid) : [];
      this._save();
      this._bump();
    },
  }
);
