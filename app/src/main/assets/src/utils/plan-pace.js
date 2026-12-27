/* ═══════════════════════════════════════════════════════════════════════
   plan-pace — "How much a day": the stops of the slider
   ═══════════════════════════════════════════════════════════════════════
   One control, two ends of the same thing: minutes a day, and the date it
   finishes. The slider's stops run from one reading a day (a plan always
   has something to read on its days) to all of it in one day, a stop for
   every number of days that is really different: 4 chapters of Ruth have
   four, the Bible about thirty.

   Pure. Bundle-d.
   ═══════════════════════════════════════════════════════════════════════ */

import { itemsWords, minutesFor, WORDS_PER_MIN, nthReadingDay, readingDaysBetween, dayNum, dateOf } from '../data/plan-engine.js';

/** @typedef {import('../data/plan-engine.js').PlanItem} PlanItem */
/** @typedef {import('../data/plan-engine.js').PlanPace} PlanPace */
/** @typedef {{ pace: PlanPace, days: number, minutes: number }} PaceStop */

const MINUTES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 120, 150, 180, 240];

/**
 * @param {PlanItem[]} items what there is to read @param {{ pace: PlanPace, days: number } | null} [own] a pace that must be among
 *   the stops as it is (the plan's own, a ready-made plan's year); it takes the place of the stop nearest to it
 * @returns {PaceStop[]} the least a day first
 */
export function paceStops(items, own) {
  const words = itemsWords(items), n = Math.max(1, items.length);
  const stop = (/** @type {number} */ days, /** @type {PlanPace} */ pace) => ({ pace, days, minutes: minutesFor(words / days) });
  /** @type {PaceStop[]} */ const out = [stop(n, { mode: 'days', n })];
  for (const m of MINUTES) {
    const days = Math.max(1, Math.ceil(words / (m * WORDS_PER_MIN)));
    if (days < out[out.length - 1].days) out.push(stop(days, { mode: 'minutes', n: m }));
    if (days === 1) break;
  }
  if (own && own.days > 0) {
    const mine = stop(own.days, own.pace), i = nearestStop(out, own.days);
    out[i] = mine;
    out.sort((a, b) => b.days - a.days);
  }
  return out;
}

/** The stop whose number of days is nearest. @param {PaceStop[]} stops @param {number} days */
export function nearestStop(stops, days) {
  let best = 0;
  stops.forEach((s, i) => { if (Math.abs(Math.log(s.days / days)) < Math.abs(Math.log(stops[best].days / days))) best = i; });
  return best;
}

/** The days a pace takes for some readings; for a finish date, the reading days until it. @param {PlanItem[]} items @param {PlanPace} pace @param {{ weekdays: boolean[] }} run @param {number} start */
export function paceDays(items, pace, run, start) {
  const r = /** @type {any} */ (run);
  if (pace.mode === 'by') { const end = dayNum(pace.date || ''); return end == null || end < start ? 1 : Math.min(Math.max(1, items.length), Math.max(1, readingDaysBetween(r, start, end))); }
  if (pace.mode === 'minutes') return Math.max(1, Math.ceil(itemsWords(items) / (Math.max(1, Number(pace.n) || 1) * WORDS_PER_MIN)));
  if (pace.mode === 'items') return Math.max(1, Math.ceil(items.length / Math.max(1, Number(pace.n) || 1)));
  return Math.max(1, Math.floor(Number(pace.n) || 1));
}

/** A pace with no more days than there are readings: one a day is the least a plan asks for. @param {PlanItem[]} items @param {PlanPace} pace @returns {PlanPace} */
export function oneADay(items, pace) {
  const n = Math.max(1, items.length);
  return pace.mode !== 'by' && paceDays(items, pace, { weekdays: [] }, 0) > n ? { mode: 'days', n } : pace;
}

/**
 * What a pace comes to for some readings: the days, the minutes on each of them, and the date it finishes. A number of days is taken as it is: a plan kept
 * from before 12-27 can have more of them than readings.
 * @param {PlanItem[]} items @param {PlanPace} pace @param {{ weekdays: boolean[] }} run @param {number} start the first day (a day number)
 */
export function paceFacts(items, pace, run, start) {
  const asked = paceDays(items, pace, run, start), days = pace.mode === 'days' ? asked : Math.min(Math.max(1, items.length), asked);
  return { days, minutes: minutesFor(itemsWords(items) / days), finish: pace.mode === 'by' && pace.date ? pace.date : finishOf(run, start, days) };
}

/** The date `days` reading days from `start` (a day number) end on. @param {{ weekdays: boolean[] }} run @param {number} start @param {number} days */
export const finishOf = (run, start, days) => dateOf(nthReadingDay(/** @type {any} */ (run), start, days - 1));
