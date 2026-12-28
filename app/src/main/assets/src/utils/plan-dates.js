/* plan-dates — a plan by the calendar: what each date holds, for the days ahead and All days (Corbin's layout of 12-28).
   The dates are the plan's own schedule (data/plan-engine.js); a date with nothing to read says why. Pure. Bundle-d. */

import { schedule, dayNum, dateOf, todayKey, isReadingDay, runStatus, dayItems } from '../data/plan-engine.js';
import { told } from './plan-now.js';
import { dayToday } from './plan-acts.js';

/** @typedef {import('../data/plan-engine.js').PlanRun} PlanRun */
/** @typedef {import('../data/plan-engine.js').PlanItem} PlanItem */
/**
 * @typedef {{ key: string, day: number | null, items: PlanItem[], why: 'read' | 'break' | 'skip' | 'rest' | 'out', own: boolean, last: boolean }} PlanDate
 *   day: the plan's day on it; items: what it holds, or, a date gone by, what was read on it; why: what it is: read (there is reading), a
 *   break, a date skipped, a weekday with none, or out of the plan; own: its amount is its own
 */

/** @param {PlanRun} run @param {Date} now */
export function planDates(run, now) {
  const as = told(run, now), st = runStatus(as, now), today = todayKey(now), first = dayNum(run.start) ?? 0, at = dayToday(as, now);
  /** @type {Map<string, { day: number, items: PlanItem[] }>} */ const ahead = new Map();
  let end = '';
  if (!st.finished) for (const d of schedule(as, now)) if (d.day >= st.day && d.items.length && d.date) { ahead.set(d.date, { day: d.day, items: d.items }); if (d.date > end) end = d.date; }
  // Today's readings stand on today, done or begun.
  if (at != null) { const was = [...ahead].find(([, d]) => d.day === at); if (was && was[0] !== today) ahead.delete(was[0]); ahead.set(today, { day: at, items: dayItems(as, at) }); if (today > end) end = today; }
  /** @type {Map<string, PlanItem[]>} */ const read = new Map();
  for (const t of run.tracks) for (const it of t.items) { const d = (run.ticks || {})[it.k]; if (d) { const l = read.get(d); if (l) l.push(it); else read.set(d, [it]); } }
  const live = { ...run, paused: undefined };
  return {
    end, start: [run.start, ...read.keys()].reduce((a, b) => (b < a ? b : a)),
    /** @param {string} key @returns {PlanDate} */
    on(key) {
      const n = /** @type {number} */ (dayNum(key)), own = (run.dates || {})[key] !== undefined, d = key >= today ? ahead.get(key) : null;
      if (key < today) { const items = read.get(key) || []; return { key, day: null, items, why: items.length ? 'read' : n < first || isReadingDay(live, n) ? 'out' : 'rest', own, last: false }; }
      if (d) return { key, ...d, why: 'read', own, last: key === end };
      const why = !end || key > end || n < first ? 'out' : (run.dates || {})[key] === 0 ? 'skip' : (run.pauses || []).some((p) => p && p[0] <= key && key <= p[1]) ? 'break' : isReadingDay(live, n) ? 'out' : 'rest';
      return { key, day: null, items: [], why, own, last: false };
    },
    /** The next dates after today that hold a reading, a break or a skipped day. @param {number} many @returns {PlanDate[]} */
    next(many) {
      const out = [];
      for (let n = /** @type {number} */ (dayNum(today)) + 1; end && dateOf(n) <= end && out.length < many; n++) { const d = this.on(dateOf(n)); if (d.why !== 'rest' && d.why !== 'out') out.push(d); }
      return out;
    },
  };
}
