/* ═══════════════════════════════════════════════════════════════════════
   plan-mode — reading inside a plan: the day as a list, and what counts
   ═══════════════════════════════════════════════════════════════════════
   Corbin 12-22: "a self-contained container while they are reading ... it
   doesn't get mixed up with other stuff ... I want my plan to be
   independent". The wall between a plan and the rest of the app, both ways:

   - THE DAY IS A READING LIST (planDayList; the contract is
     utils/reading-list.js): Next, a swipe, the end cards and Listen go
     through the day's readings, then its own last page ("Day 6 is done"),
     and a turn past that page is tomorrow. The page-turn engine knows
     nothing of plans; it asks this list.
   - A READING IS CHECKED OFF when its end has been on screen for a moment
     or its page is turned from there (onEnd). Never by opening it.
   - READING ELSEWHERE does not count, unless the plan says "Everything I
     read in the app". The run remembers it instead (run.own, written by the
     store) and the plan's page offers it: "You read this on your own
     today. Count it".
   - What is read here is read: it is marked in the app's own read record
     too, while Mark as read is on. Taking the check off takes back only a
     mark this file made.
   - "Undo" beside "Read" takes back what that read gave the plans
     (takeBack), and never a check made in a plan.

   An uncheck is an answer ("I did not read that"), so the end of that page
   does not check it again by itself, on another day neither (run.held), until
   the reader opens it from the plan or checks it by hand. The app's read
   detector heeds it too, as it does "Undo" beside "Read" (saidNotRead).

   The run store is bundle-b's ReadingPlanStore, read at call time.
   Bundle-d only (one copy of the state).
   ═══════════════════════════════════════════════════════════════════════ */

import { dayItems, totalDays, isDayDone, tickItem, untickItem, dayNum, todayKey, runStatus } from '../data/plan-engine.js';
import { placeKey, placeOfKey } from './reading-order.js';
import { readingHost, readingOf, tabNow, openReadingList, turnPatch } from './reading-list.js';
import { keepPlanNav, openPlanNav, planNavKept } from './plan-nav.js';
import { readingName } from './plan-now.js';
import { runName } from '../data/plan-catalog.js';
import { showUndoToast } from './toast.js';

/** @typedef {import('./reading-order.js').Place} Place */
/** @typedef {import('../data/plan-engine.js').PlanRun} PlanRun */
/**
 * What the app does for a plan (ui/screen-routes.jsx hands it over at each render).
 * @typedef {{ markRead: (bid: string, cid: any) => void, unmarkRead: (bid: string, cid: any) => void, isRead: (bid: string, cid: any) => boolean,
 *   openPlans: (views: any[]) => void, leave: () => boolean, search?: () => void,
 *   listen: (refs: { bid: string, cid: any }[], label: string, runId: string) => boolean, recorded?: (ref: { bid: string, cid: any }) => boolean, gardenTier?: string }} PlanHost
 *   leave: back to where the reading was opened from, false when there is no way back; listen: false when none of the readings has a recording; recorded: whether this one has
 */

/** @type {PlanHost | null} */
let _host = null;
/** @param {PlanHost | null} host */
export function setPlanHost(host) { _host = host; }
export const planHost = () => _host;

/** The run store, or null where bundle-b has not published it. */
export const planStore = () => { const s = /** @type {any} */ (globalThis).ReadingPlanStore; return s && typeof s.get === 'function' ? s : null; };
/** @param {string} id @returns {PlanRun | null} */
const runOf = (id) => { const s = planStore(); return s ? s.get(id) : null; };

/** A plan without what it notes of one reading. @param {PlanRun} run @param {'own' | 'held'} field @param {string} k @returns {PlanRun} */
function less(run, field, k) { const { [k]: _gone, ...rest } = /** @type {any} */ (run[field] || {}); return { ...run, [field]: rest }; }

/** '<bid>:<cid>' as the read record's { bid, cid } (a chapter as a number). @param {string} k */
export function itemRef(k) {
  const i = k.lastIndexOf(':'), cid = k.slice(i + 1);
  return { bid: k.slice(0, i), cid: /^\d+$/.test(cid) ? Number(cid) : cid };
}

// ── checking a reading off ───────────────────────────────────────────────

/** The read marks this file made, as '<run>|<key>'. */
const _wrote = new Set();
/** The checks a read outside a plan gave it since the app was opened, by the same names: their day, and the page read. @type {Map<string, { on: string, by: string }>} */
const _given = new Map();
/** The checks he took off since the app was opened, by the same names: the day each had. Put back by hand, it is the check it was. @type {Map<string, string>} */
const _off = new Map();
/** The page on screen, once he has said on this visit that it is not read, as '<bid>:<cid>', and what ends that. */
let _notRead = '', _endNotRead = () => {};

/**
 * He says a page is not read: "Undo" beside "Read", or its check in a plan taken off. When it is the page on screen the
 * read detector's seconds run on, and where the page stands whole on the screen the mark was back by itself before he had
 * left. It is not heard now (notReadHeld) until he moves on through the page, reads it on another visit, or marks it
 * himself (saidRead).
 * @param {string} key '<bid>:<cid>'
 */
export function saidNotRead(key) {
  const meta = window.__readTrackerMeta, el = typeof __scrollEl === 'undefined' ? null : /** @type {any} */ (__scrollEl);
  if (!el || !meta || meta.key !== 'v1:' + key) return;
  _endNotRead();
  const from = el.scrollTop, far = Math.max(60, Math.min(el.clientHeight, Math.max(from, el.scrollHeight - el.clientHeight - from)) / 2);
  const moved = () => { if (Math.abs(el.scrollTop - from) > far) _endNotRead(); };
  _endNotRead = () => {
    _notRead = ''; _endNotRead = () => {};
    el.removeEventListener('scroll', moved);
    if (window.__readClaimed === meta.key) window.__readClaimed = null;
  };
  _notRead = key; window.__readClaimed = meta.key;   // the visit's: use-read-tracker.js empties it, and keeps no part-read place meanwhile
  el.addEventListener('scroll', moved, { passive: true });
}

/** He marks it read himself, or opens it from its plan again. @param {string} key '<bid>:<cid>' */
export const saidRead = (key) => { if (_notRead === key) _endNotRead(); };

/** Whether the read detector is not to be heard on this page. @param {string} key '<bid>:<cid>' */
export const notReadHeld = (key) => _notRead === key && window.__readClaimed === 'v1:' + key;

/**
 * Check a reading off. One read on its own on an earlier day is dated by that day.
 * @param {string} runId @param {string} k @param {boolean} [byEnd] the page's end was reached (not a tap)
 */
export function checkOff(runId, k, byEnd = false) {
  const store = planStore(), run = runOf(runId), id = runId + '|' + k;
  if (!store || !run || k in (run.ticks || {}) || (byEnd && k in (run.held || {}))) return;
  const now = new Date(), was = (run.own || {})[k];
  const on = (byEnd ? null : _off.get(id)) ?? (was && dayNum(was) != null && was < todayKey(now) && !byEnd ? was : todayKey(now));
  let next = tickItem(run, k, on, now.getTime());
  if (next === run) return;
  if (was) next = less(next, 'own', k);
  if (run.held) next = less(next, 'held', k);
  _off.delete(id);
  store.put(next);
  const ref = itemRef(k);
  if (!_host || ref.bid === 'garden') return;   // no record of what is read has the Garden
  if (!_host.isRead(ref.bid, ref.cid)) _wrote.add(id);
  _host.markRead(ref.bid, ref.cid);
}

/** Take a check off again. @param {string} runId @param {string} k */
export function uncheck(runId, k) {
  const store = planStore(), run = runOf(runId), id = runId + '|' + k;
  if (!store || !run || !(k in (run.ticks || {}))) return;
  store.put({ ...untickItem(run, k, new Date()), held: { ...run.held, [k]: 1 } });
  _off.set(id, run.ticks[k]);
  _given.delete(id);
  if (_host && _wrote.delete(id)) { const ref = itemRef(k); _host.unmarkRead(ref.bid, ref.cid); }
  saidNotRead(k);
}

/** Readings checked off by hand. The last of them ends the plan, and no page of it has circles then: a wrong tap needs a way back. @param {string} runId @param {string[]} keys */
export function checkByHand(runId, keys) {
  for (const k of keys) checkOff(runId, k);
  const run = runOf(runId);
  if (run && run.status === 'finished') showUndoToast('vot-toast-plan-finished', runName(run) + ' finished', () => { for (const k of keys) uncheck(runId, k); }, { durationMs: 8000 });
}

/** A circle tapped. @param {string} runId @param {string} k */
export function toggleCheck(runId, k) { const run = runOf(runId); if (run) { if (k in (run.ticks || {})) uncheck(runId, k); else checkByHand(runId, [k]); } }

/**
 * Mark a reading read, and remember the checks the plans get by it. The plan it is read in, or whose own Listen played it,
 * has that check of its own.
 * @param {() => void} mark @param {string} [heardIn]
 * @param {string} [by] the page read, '<bid>:<cid>'; '' for a recording that marks every page it is heard for
 */
export function rememberGiven(mark, heardIn, by = '') {
  const store = planStore(), at = planOnScreen(), own = heardIn || (at && !at.sideTrip ? at.runId : '');
  /** @type {PlanRun[]} */ const had = store ? store.active() : [];
  mark();
  for (const was of had) {
    const run = was.id === own ? null : runOf(was.id);
    if (run && run !== was) for (const k of Object.keys(run.ticks || {})) if (!(k in (was.ticks || {}))) _given.set(run.id + '|' + k, { on: run.ticks[k], by });
  }
}

/**
 * A reading is marked not read: each plan loses the check that read gave it, and none says "You read this on your own" of
 * it. A chapter of the Study Bible's Matthew counts as the Bible's too (the store's noteRead); heard, it marked both, and
 * the Bible's check stays as its mark does.
 * @param {string} key '<bid>:<cid>'
 */
export function takeBack(key) {
  const store = planStore(), now = new Date();
  for (const run of /** @type {PlanRun[]} */ (store ? store.all() : [])) {
    let next = run;
    for (const k of key.startsWith('matthew:') ? [key, 'matthew-plain:' + itemRef(key).cid] : [key]) {
      const id = run.id + '|' + k, given = _given.get(id);
      if (given && k !== key && given.by !== key) continue;
      if (given && given.on === (run.ticks || {})[k]) next = untickItem(next, k, now);
      _given.delete(id);
      if (k in (next.own || {})) next = { ...less(next, 'own', k), updated: now.getTime() };
    }
    if (next !== run) store.put(next);
  }
}

// ── the day as a reading list ────────────────────────────────────────────

/** A day's list id: 'plan:<run>:<day>', the day from 0. @param {string} runId @param {number} day */
export const planListId = (runId, day) => 'plan:' + runId + ':' + day;

/** @param {string} id a list id without its 'plan:' @returns {{ runId: string, day: number } | null} */
export function planOfList(id) {
  const s = String(id || '').replace(/^plan:/, ''), i = s.lastIndexOf(':'), day = Number(s.slice(i + 1));
  return i > 0 && Number.isInteger(day) && day >= 0 ? { runId: s.slice(0, i), day } : null;
}

/** A reading's page. A picture of the Garden is a page of its own in a plan (ui/components/PlanGarden.jsx): the Garden itself is a viewer, full screen, with its own way out. @param {string} k @returns {Place | null} */
const pageOf = (k) => { const p = placeOfKey(k); return p && p.kind === 'garden' ? { kind: 'plan-garden', page: p.page } : p; };
/** The reading a page is, by its key. @param {Place | null} place */
export const readingAt = (place) => (place && place.kind === 'plan-garden' ? 'garden:' + place.page : placeKey(place));

/** The day's pages: its readings that still have one. @param {PlanRun} run @param {number} day @returns {string[]} */
const keysOf = (run, day) => dayItems(run, day).map((it) => it.k).filter((k) => pageOf(k));

/**
 * Which day a page is read in: the list's own when it holds it; after the days were laid out anew, the nearest that does.
 * @param {PlanRun} run @param {number} day @param {Place | null} place @returns {{ day: number, i: number, keys: string[] } | null} i = keys.length on the day's last page
 */
function whereIs(run, day, place) {
  if (!place) return null;
  if (place.kind === 'plan-end') { const keys = keysOf(run, place.day); return place.runId === run.id && keys.length ? { day: place.day, i: keys.length, keys } : null; }
  const k = readingAt(place), total = totalDays(run);
  for (let off = 0; k && off < total; off++) {
    for (const d of off ? [day - off, day + off] : [day]) {
      const keys = d >= 0 && d < total ? keysOf(run, d) : [], i = keys.indexOf(k);
      if (i >= 0) return { day: d, i, keys };
    }
  }
  return null;
}

/** The nearest day before or after `day` that has readings, or -1. @param {PlanRun} run @param {number} day @param {1 | -1} by */
function dayBeside(run, day, by) { for (let d = day + by; d >= 0 && d < totalDays(run); d += by) if (keysOf(run, d).length) return d; return -1; }

/**
 * One day of a plan as the list its pages turn in, or null when the plan is gone (undefined while the plans are still
 * loading). It reads the plan as stored at each call, so a check, a new pace or a night passing is in the next answer.
 * @param {string} id 'plan:<run>:<day>', or without its 'plan:'
 */
export function planDayList(id) {
  const at = planOfList(id);
  if (!at) return null;
  if (!runOf(at.runId)) { const s = planStore(); return s && s.getState() !== 'loaded' ? undefined : null; }
  const { runId } = at;
  const here = (/** @type {Place | null} */ place) => { const run = runOf(runId), w = run && whereIs(run, at.day, place); return run && w ? { run, ...w } : null; };
  const end = (/** @type {number} */ day) => /** @type {Place} */ ({ kind: 'plan-end', runId, day });
  return {
    id: planListId(runId, at.day),
    kind: 'plan',
    /** @param {Place} place @returns {Place | { place: Place, list: string } | null} */
    next(place) {
      const h = here(place);
      if (!h) return null;
      if (h.i < h.keys.length - 1) return pageOf(h.keys[h.i + 1]);
      if (h.i === h.keys.length - 1) return end(h.day);
      const d = dayBeside(h.run, h.day, 1);
      return d < 0 ? null : { place: /** @type {Place} */ (pageOf(keysOf(h.run, d)[0])), list: planListId(runId, d) };
    },
    /** @param {Place} place @returns {Place | { place: Place, list: string } | null} */
    prev(place) {
      const h = here(place);
      if (!h) return null;
      if (h.i > 0) return pageOf(h.keys[h.i - 1]);
      const d = dayBeside(h.run, h.day, -1);
      return d < 0 ? null : { place: end(d), list: planListId(runId, d) };
    },
    /** @param {Place} place */
    position(place) {
      const h = here(place);
      if (!h) return null;
      const n = h.keys.length, day = 'Day ' + (h.day + 1).toLocaleString('en-US'), last = h.i >= n;
      return { at: Math.min(h.i + 1, n), of: n, label: last ? day : day + ' · ' + (h.i + 1) + ' of ' + n, done: last ? isDayDone(h.run, h.day) : h.keys[h.i] in (h.run.ticks || {}), day: h.day };
    },
    /** What an end card calls a page of the plan. @param {Place} place */
    nameOf(place) {
      const h = here(place);
      if (!h) return null;
      if (h.i >= h.keys.length) return { title: h.day < totalDays(h.run) - 1 ? 'End of day ' + (h.day + 1).toLocaleString('en-US') : 'End of the plan', sub: '' };
      const item = dayItems(h.run, h.day).find((it) => it.k === h.keys[h.i]);
      return item ? { title: readingName(item).name, sub: '' } : null;
    },
    /** The page's end was reached. @param {Place} place */
    onEnd(place) { const h = here(place); if (h && h.i < h.keys.length) checkOff(runId, h.keys[h.i], true); },
    /** Next, pressed at its foot: read, however short the look was. @param {Place} place */
    onNext(place) { const h = here(place); if (h && h.i < h.keys.length) checkOff(runId, h.keys[h.i], true); },
    /** Listen from this page to the end of the day, and no further. False: nothing of it has a recording. @param {Place} place @returns {boolean} */
    listen(place) { const h = here(place); return !!h && !!_host && h.i < h.keys.length && _host.listen(h.keys.slice(h.i).map(itemRef), 'Day ' + (h.day + 1), runId) !== false; },
    /** @param {() => void} cb */
    subscribe(cb) { const s = planStore(); return s ? s.subscribe(cb) : () => {}; },
  };
}

/**
 * Tell the store which plan day the page on screen is read in (null: none), so a plan that counts only its own reading
 * counts it when the app's read detector gets there first. ui/screen-routes.jsx calls it at each render.
 * @param {string | null} listId
 */
export function notePlanPage(listId) {
  const store = planStore(), at = listId ? planOfList(listId) : null, run = at ? runOf(at.runId) : null;
  if (store) store.setSitting(at && run ? { runId: at.runId, keys: dayItems(run, at.day).map((it) => it.k) } : null);
}

/** The plan day the page on screen is read in (a side trip from one too), or null. */
export function planOnScreen() {
  const tab = tabNow(), at = readingOf(tab), of = at.inList || at.sideTrip ? planOfList(tab.listId) : null;
  return of && String(tab.listId).startsWith('plan:') ? { ...of, place: at.place, sideTrip: at.sideTrip } : null;
}

/**
 * Open a reading of a plan day, in the plan: from a plan's page or Home it opens there and Back returns; from inside the
 * plan the page just changes and the way out stays what it was. Opening one whose check was taken off means to read it.
 * @param {string} runId @param {number} day @param {string} k
 */
export function openReading(runId, day, k) {
  const place = pageOf(k), host = readingHost(), run = runOf(runId);
  if (run && k in (run.held || {})) planStore().put(less(run, 'held', k));
  saidRead(k);
  if (!place || !host || !run) return;
  const id = planListId(runId, day);
  const at = planOnScreen();
  // Out of one plan's day into another's: the way out of it is the page of the plan being read now.
  if (at && at.runId !== runId && planNavKept()) openPlanNav([{ v: 'home' }, { v: 'plan', id: runId }]);
  if (at) { host.patch((/** @type {any} */ t) => turnPatch(t, { place, list: id })); return; }
  if (host.tab().screen === 'reading-plans') keepPlanNav();
  openReadingList(id, place, runName(run));
}

/**
 * The plan whose next reading this is: what Continue listening plays then is the plan's own day, so it counts there.
 * @param {(ref: { bid: string, cid: string | number }) => boolean} is @returns {{ facts: string, play: () => void } | null}
 */
export function planGoesOnWith(is) {
  const store = planStore();
  for (const run of store ? store.active() : []) {
    const { day, todayItems } = runStatus(run, new Date()), next = todayItems.find((/** @type {any} */ it) => !(it.k in (run.ticks || {})));
    if (run.status === 'running' && next && is(itemRef(next.k))) return { facts: runName(run) + ' · Day ' + (day + 1), play: () => { const l = planDayList(planListId(run.id, day)); if (l) l.listen(placeOfKey(next.k)); } };
  }
  return null;
}

/** Whether anything from this page to the end of its plan day can be heard. */
export function canListenInPlan() {
  const at = planOnScreen(), run = at && !at.sideTrip ? runOf(at.runId) : null, rec = _host && _host.recorded;
  if (!at || !run || !at.place || !rec) return false;
  const w = whereIs(run, at.day, at.place);
  return !!w && w.keys.slice(w.i).some((k) => rec(itemRef(k)));
}

/** The reader's Listen, inside a plan: the day from this page to its end. False: not in a plan, or no recording of it. */
export function listenInPlan() {
  const at = planOnScreen(), list = at && !at.sideTrip ? planDayList(planListId(at.runId, at.day)) : null;
  return !!(list && at && at.place && list.listen(at.place));
}

/** Tests. */
export function _resetPlanModeForTests() { _host = null; _wrote.clear(); _given.clear(); _off.clear(); _endNotRead(); }
