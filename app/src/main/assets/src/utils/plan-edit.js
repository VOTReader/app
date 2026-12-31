/* ═══════════════════════════════════════════════════════════════════════
   plan-edit — a plan that reads something else from here on
   ═══════════════════════════════════════════════════════════════════════
   A new letter in a collection the plan reads whole joins it. Every day
   already read stays exactly as it was, with its readings, its number and
   its dates, and only what is left is laid out again: as it was cut
   (withTail), or, in a plan its reader has set (utils/plan-set.js, which is
   where he changes what it reads), by its settings (joined).

   (Until 12-22 a new letter joined no plan at all.)

   Pure. Bundle-d.
   ═══════════════════════════════════════════════════════════════════════ */

import { WORDS_PER_MIN, runStatus, planDays, dayItems, remainingFrom, itemsWords, finishIfDone, recutStart } from '../data/plan-engine.js';
import { layOut, packDays, wordsADay } from '../data/plan-lay.js';
import { told } from './plan-now.js';
import { aimed } from './plan-set.js';
import { collectionItems, wholeCollections } from '../data/plan-catalog.js';
import { indexOfPlace, placeOfKey } from './reading-order.js';

/** @typedef {import('../data/plan-engine.js').PlanRun} PlanRun */
/** @typedef {import('../data/plan-engine.js').PlanItem} PlanItem */
/** @typedef {import('../data/plan-engine.js').PlanTrack} PlanTrack */

/**
 * The run with its days before `day` as they were and `tail` (one list of items per track) to read from there on, over
 * `days` days, cut as they were: a new letter lays no plan begun before 12-24 out another way. A day kept is stored as a
 * stretch of its own, so what comes after can never move it.
 * @param {PlanRun} run @param {number} day @param {PlanTrack[]} tail @param {number} days @param {Date} now
 * @param {(it: PlanItem) => boolean} [keep] what stays of the days before @returns {PlanRun}
 */
export function withTail(run, day, tail, days, now, keep = () => true) {
  const tracks = tail.map((t) => ({ ...t, items: /** @type {PlanItem[]} */ ([]) }));
  // A kept day's readings go to the track of their kind: the second of the Bible's (the New Testament beside the Old) to the
  // second, while there are two. With only one track left, everything goes there.
  const home = run.tracks.map((t, i) => {
    const same = tail.flatMap((x, k) => (x.kind === t.kind ? [k] : [])), nth = run.tracks.slice(0, i).filter((x) => x.kind === t.kind).length;
    return same[Math.min(nth, same.length - 1)] || 0;
  });
  /** @type {import('../data/plan-engine.js').PlanSeg[]} */ const segs = [];
  const cut = planDays(run), last = run.segs[run.segs.length - 1];
  for (let d = 0; d < day; d++) {
    const from = tracks.map((t) => t.items.length);
    for (const [t, a, b] of cut[d].parts) tracks[home[t]].items.push(...run.tracks[t].items.slice(a, b).filter(keep));
    segs.push({ day0: d, from, to: tracks.map((t) => t.items.length), days: 1 });
  }
  const from = tracks.map((t) => t.items.length);
  tail.forEach((t, i) => tracks[i].items.push(...t.items));
  if (tail.some((t) => t.items.length)) segs.push({ day0: day, from, to: tracks.map((t) => t.items.length), days: Math.max(1, days), even: true, ...(last && last.level ? { level: true } : null) });
  return { ...run, tracks, segs, updated: now.getTime() };
}

/** A pace with no more days than there are readings: one a day is the least a plan asks for. @param {PlanItem[]} items @param {import('../data/plan-engine.js').PlanPace} pace */
export function oneADay(items, pace) {
  const n = Math.max(1, items.length), days = pace.mode === 'by' ? 1 : pace.mode === 'minutes' ? Math.ceil(itemsWords(items) / (Math.max(1, Number(pace.n) || 1) * WORDS_PER_MIN)) : pace.mode === 'items' ? 1 : Math.floor(Number(pace.n) || 1);
  return days > n ? { mode: /** @type {'days'} */ ('days'), n } : pace;
}

/**
 * The plan with the letters added since it was made to a collection it reads whole, each in its place in what is left
 * (one whose place is past comes next), and any plan without a letter that is gone from the app and not read: its day could
 * not be ended. The same run when there is none: which is every day but the day after a new letter.
 * @param {PlanRun} run @param {Date} now @returns {PlanRun}
 */
export function withNewLetters(run, now) {
  if (run.status !== 'running' && run.status !== 'paused') return run;
  const order = wholeCollections(run).flatMap(collectionItems), have = new Set(run.tracks.flatMap((t) => t.items.map((it) => it.k)));
  const first = order.findIndex((it) => have.has(it.k));
  // Letters before the first one the plan holds were left out on purpose ("From where I am").
  const fresh = first < 0 ? [] : order.slice(first).filter((it) => !have.has(it.k));
  const missing = (/** @type {string} */ k) => { const p = placeOfKey(k); return !p || (p.kind !== 'garden' && indexOfPlace(p) < 0); };   // the Garden's pictures stand in no order (reading-order.js)
  const gone = (/** @type {PlanItem} */ it) => !!it.t && !(it.k in (run.ticks || {})) && missing(it.k);
  if (!fresh.length && !run.tracks.some((t) => t.items.some(gone))) return run;
  if (run.aimed) return joined(run, order, fresh, gone, now);
  const st = runStatus(run, now);
  if (st.finished) return run;
  // Today's readings never change under the reader's eyes, but for the one that is gone: the tail begins with the day after, or
  // with today when nothing else stands there.
  const here = dayItems(run, st.day), day = st.day + (here.length && here.every(gone) ? 0 : 1);
  const at = remainingFrom(run, day), words = wordsADay(run, st.day);
  const ahead = run.tracks.map((t, i) => t.items.slice(day < st.total ? at[i] : t.items.length));
  const lane = Math.max(0, run.tracks.findIndex((t) => t.items.some((it) => it.t)));
  const tail = run.tracks.map((t, i) => ({ ...t, items: ahead[i].filter((it) => !gone(it)) }));
  const place = new Map(order.map((it, i) => [it.k, i])), list = tail[lane].items;
  for (const it of fresh) {
    const mine = /** @type {number} */ (place.get(it.k));
    // After the last letter of the tail that comes before it; at the front when its place has been read past.
    let i = 0;
    list.forEach((x, j) => { const p = place.get(x.k); if (p != null && p < mine) i = j + 1; });
    if (!list.some((x) => { const p = place.get(x.k); return p != null && p < mine; }) && !list.some((x) => place.has(x.k))) i = list.length;
    list.splice(i, 0, it);
  }
  const n = tail.reduce((a, t) => a + t.items.length, 0);
  if (!n && !day) return run;
  const days = Math.min(n, Math.max(1, Math.round(itemsWords(tail.flatMap((t) => t.items)) / words)));
  const next = withTail(run, day, tail, days, now, (it) => !gone(it));
  return run.paused || run.status === 'paused' ? next : retarget(next, now);
}

/** withNewLetters for a plan laid by its settings (data/plan-lay.js): each letter goes to the part that reads its collection, in its place
 *  after today's. @param {PlanRun} run @param {PlanItem[]} order @param {PlanItem[]} fresh @param {(it: PlanItem) => boolean} gone @param {Date} now @returns {PlanRun} */
function joined(run, order, fresh, gone, now) {
  const as = told(run, now), st = runStatus(as, now), here = st.finished ? [] : dayItems(as, st.day), day = st.day + (here.length && here.every(gone) ? 0 : 1);
  if (st.finished) return run;
  const at = remainingFrom(as, day), of = (/** @type {PlanItem} */ it) => it.k.slice(0, it.k.lastIndexOf(':')), place = new Map(order.map((it, i) => [it.k, i]));
  const home = (/** @type {PlanItem} */ it) => Math.max(0, run.tracks.findIndex((t) => !t.gone && t.items.some((x) => of(x) === of(it))));
  const left = run.tracks.map((t, i) => t.items.slice(0, at[i]).filter((it) => !gone(it)).length);
  const tracks = run.tracks.map((t, i) => {
    const tail = t.items.slice(at[i]).filter((it) => !gone(it));
    for (const it of fresh) {
      if (home(it) !== i) continue;
      const mine = /** @type {number} */ (place.get(it.k));
      let j = tail.findIndex((x) => /** @type {number} */ (place.get(x.k)) > mine);
      if (j < 0) { j = tail.length; while (j > 0 && !place.has(tail[j - 1].k)) j--; }
      tail.splice(j, 0, it);
    }
    const items = [...t.items.slice(0, at[i]).filter((it) => !gone(it)), ...tail];
    return items.length ? { ...t, items } : /** @type {PlanTrack} */ ({ ...t, items, gone: 1 });
  });
  const to = (/** @type {number} */ t, /** @type {number} */ x) => run.tracks[t].items.slice(0, x).filter((it) => !gone(it)).length;
  const days = planDays(as).slice(0, day).map((d) => d.parts.map(([t, a, b]) => [t, to(t, a), to(t, b)]).filter(([, a, b]) => b > a));
  const next = { ...run, tracks, ticks: as.ticks, segs: packDays(tracks.map((t) => ({ ...t, by: 'words' })), days, 0, tracks.map(() => 0)) };
  const laid = layOut(next, now, { day, pos: left, date: recutStart(as, now) + (day > st.day ? 1 : 0), per: (run.laid && run.laid.per) || wordsADay(as, st.day) });
  return finishIfDone({ ...aimed(laid, st.behind, now), ticks: run.ticks }, run.start);
}

/** The planned finish of a plan whose days ahead changed. A finish date is not touched: settle keeps it. @param {PlanRun} run @param {Date} now */
function retarget(run, now) { return run.pace && run.pace.mode === 'by' ? run : { ...run, target: runStatus(run, now).projected }; }
