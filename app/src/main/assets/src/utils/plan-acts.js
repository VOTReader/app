/* ═══════════════════════════════════════════════════════════════════════
   plan-acts — one press on a plan: read ahead, skip, a single day, catch up
   ═══════════════════════════════════════════════════════════════════════
   Each gives the plan as it is after the press, or the same plan when the
   press has nothing to do; the pages save it (utils/plan-runs.js act) and
   the toast's Undo puts the old one back, checks and all.

   Today's readings never change under the reader's eyes unless the press is
   about today: another date's change is laid out from tomorrow on.

   Pure. Bundle-d.
   ═══════════════════════════════════════════════════════════════════════ */

import { dayNum, dateOf, todayKey, isReadingDay, nthReadingDay, runStatus, dayItems, remainingFrom, totalDays, startToday, resumeRun, finishIfDone, readingDaysBetween, tickedOn } from '../data/plan-engine.js';
import { layOut, relay, freed, uneven, wordsADay, dayCount, byCount, shareOut, take } from '../data/plan-lay.js';
import { told, aimRun, lateOf, comesTo } from './plan-now.js';
import { aimed, heldOn } from './plan-set.js';

/** @typedef {import('../data/plan-engine.js').PlanRun} PlanRun */

const sum = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);
const add = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.map((x, i) => x + b[i]);
const num = (/** @type {Date} */ now) => /** @type {number} */ (dayNum(todayKey(now)));
/** The words a usual day has. @param {PlanRun} run @param {number} day */
const usual = (run, day) => (run.laid && run.laid.per) || wordsADay(run, day);

/** A press, made to the plan as its page tells it (read on into tomorrow's, today is done all the same), and what it is behind by.
 *  @param {PlanRun} run @param {Date} now @param {(as: PlanRun, st: ReturnType<typeof runStatus>) => PlanRun | null} to @returns {PlanRun} */
function press(run, now, to) {
  const as = told(aimRun(run, now), now), on = freed(as, now), made = to(on, runStatus(on, now));
  if (!made) return run;
  const next = on !== as && made.pace === on.pace ? aimed({ ...made, pace: as.pace }, 0, now) : made;
  const aside = Object.fromEntries(Object.entries(run.ticks || {}).filter(([k]) => !(k in as.ticks)));
  return finishIfDone({ ...next, ticks: { ...aside, ...next.ticks }, updated: now.getTime() }, todayKey(now));
}

/** The dates with an amount of their own, one of them changed; null takes it off. @param {PlanRun} run @param {string} key @param {number | null} n @returns {PlanRun} */
function withDate(run, key, n) {
  const { [key]: _was, ...dates } = run.dates || {};
  return { ...run, dates: n == null ? dates : { ...dates, [key]: n } };
}

/** What comes after today laid out anew; today's stays what it is. @param {PlanRun} run @param {ReturnType<typeof runStatus>} st @param {Date} now */
function layAfter(run, st, now) {
  const on = !st.doneToday && !st.notStarted && isReadingDay({ ...run, paused: undefined }, num(now)), day = st.day + (on ? 1 : 0);
  return day >= totalDays(run) ? run : layOut(run, now, { day, date: on ? num(now) + 1 : undefined, per: usual(run, st.day) });
}
/** Whether a date's change moves what other dates hold: else the days after it follow by themselves. @param {PlanRun} run @param {Date} now */
const moves = (run, now) => uneven(run, now) || (!!run.pace && run.pace.mode === 'by');

/** Day `day` made to hold exactly `got` of each part, today, and the rest laid out from tomorrow on. @param {PlanRun} run @param {number} day @param {number[]} got @param {Date} now @returns {PlanRun} */
function withToday(run, day, got, now) {
  const from = remainingFrom(run, day), to = from.map((a, t) => Math.min(run.tracks[t].items.length, a + got[t])), per = usual(run, day);
  const next = { ...withDate(run, todayKey(now), sum(to.map((b, t) => b - from[t]))), segs: [...run.segs.filter((s) => s.day0 < day), { day0: day, from, to, days: 1 }] };
  return layOut(next, now, { day: day + 1, date: num(now) + 1, pos: to, per });
}

/** The day today's readings are on, or null when there is none today. @param {PlanRun} run told @param {Date} now @returns {number | null} */
export function dayToday(run, now) {
  const st = runStatus(run, now), read = tickedOn(run.ticks || {}, num(now));
  if (st.doneToday || (st.finished && run.finished === todayKey(now))) { let d = st.day - 1; while (d >= 0 && !dayItems(run, d).some(read)) d--; return d < 0 ? null : d; }
  return st.finished || st.notStarted || (run.dates || {})[todayKey(now)] === 0 || (!st.todayItems.some(read) && !isReadingDay(run, num(now))) ? null : st.day;
}
/** Whether a day done is the last one before what is left, which goes on where it ends: today can take more. @param {PlanRun} run @param {number | null} d @param {number} day the first not read */
const goesOn = (run, d, day) => { if (d == null || d !== day - 1) return false; const at = remainingFrom(run, d), then = remainingFrom(run, day), n = heldOn(run, d); return at.every((a, t) => !n[t] || a + n[t] === then[t]); };

/** Read ahead: today takes the next day's readings too; on a day with none, they are today's. Null: nothing more is left. @param {PlanRun} run @param {Date} now @returns {PlanRun | null} */
export function readAhead(run, now) {
  const next = press(run, now, (as, st) => {
    if (st.finished) return null;
    if (st.notStarted) { const on = startToday(as, now); return aimed(moves(on, now) ? layOut(on, now) : on, 0, now); }
    if ((as.dates || {})[todayKey(now)] === 0) { const on = withDate(as, todayKey(now), null); if (isReadingDay(on, num(now))) return aimed(moves(on, now) ? layOut(on, now, { per: usual(as, st.day) }) : on, Math.max(0, st.behind), now); }
    const day = dayToday(as, now);
    if (day == null) return withToday(as, st.day, heldOn(as, st.day), now);
    if (day + 1 >= st.total || (st.doneToday && !goesOn(as, day, st.day))) return null;
    return withToday(as, day, add(heldOn(as, day), heldOn(as, day + 1)), now);
  });
  return next === run ? null : next;
}

/** No reading on a date. @param {PlanRun} run @param {string} key @param {Date} now */
export const skipDate = (run, key, now) => setDate(run, key, 0, now);

/** A date's own number of readings: 0 none, null as planned. @param {PlanRun} run @param {string} key @param {number | null} n @param {Date} now @returns {PlanRun} */
export function setDate(run, key, n, now) {
  return press(run, now, (as, st) => {
    if (st.finished) return null;
    const next = withDate(as, key, n);
    if (key === todayKey(now) && n) {
      const day = st.doneToday ? dayToday(as, now) : null, done = day == null ? 0 : sum(heldOn(as, day));
      if (day != null && n > done) return goesOn(as, day, st.day) ? more(as, day, n - done, st, now) : null;   // read already: it takes the next ones too
      const has = heldOn(as, st.day), left = remainingFrom(as, st.day).map((a, t) => as.tracks[t].items.length - a);
      return aimed(withToday(as, st.day, take(n, left, sum(has) ? shareOut(1000, has) : left, as.share === 'serial'), now), st.behind, now);
    }
    const laid = !moves(next, now) && !moves(as, now) ? next : key === todayKey(now) ? layOut(next, now, { per: usual(as, st.day) }) : layAfter(next, st, now);
    return aimed(laid, st.behind, now);
  });
}

/** Today, which is on day `day`, with the next `n` readings beside its own. @param {PlanRun} as @param {number} day @param {number} n @param {ReturnType<typeof runStatus>} st @param {Date} now
 *  @param {number[] | null} [has] its own @param {number[]} [each] a day's share of each part */
function more(as, day, n, st, now, has = heldOn(as, day), each = heldOn(as, st.day)) {
  const left = remainingFrom(as, day).map((a, t) => as.tracks[t].items.length - a - (has ? has[t] : 0)), next = take(n, left, sum(each) ? shareOut(1000, each) : left, as.share === 'serial');
  return aimed(withToday(as, day, has ? add(has, next) : next, now), st.behind, now);
}

/** A date's readings read today, and none on it. @param {PlanRun} run @param {string} key @param {number} n how many they are @param {Date} now @returns {PlanRun} */
export function readToday(run, key, n, now) {
  return press(run, now, (as, st) => {
    const day = dayToday(as, now), has = day == null ? null : heldOn(as, day), at = day ?? st.day;
    if (st.finished || (st.doneToday && !goesOn(as, day, st.day))) return null;
    return more(withDate(as, key, 0), at, n, st, now, has, heldOn(as, st.day));
  });
}

/** Go on with a plan that waits. Kept for later and never read, it begins today; a paused or stopped one goes on where it was, its days
 *  away a pause, so none of them was missed. @param {PlanRun} given @param {Date} now @returns {PlanRun} */
export function goOn(given, now) {
  const run = aimRun(given, now), { stopped: on, ...rest } = run, key = todayKey(now);
  const began = Object.values(run.ticks || {}).some(Boolean), from = rest.paused && (!on || rest.paused <= on) ? rest.paused : (on || key);
  if (!began && run.start <= from && !(run.pauses || []).some((p) => p[1] < key)) {
    const { paused: _p, ...as } = rest, next = startToday(/** @type {PlanRun} */ ({ ...as, status: 'running', start: run.start > key ? run.start : dateOf(num(now) + 1) }), now);
    const { stopped: _s, ...is } = /** @type {PlanRun} */ (next);
    return { ...aimed(moves(is, now) ? layOut(is, now) : is, 0, now), updated: now.getTime() };
  }
  const was = runStatus(/** @type {PlanRun} */ ({ ...rest, status: 'running', paused: undefined }), new Date(from + 'T12:00')).behind;
  const next = resumeRun(/** @type {PlanRun} */ ({ ...rest, status: 'paused', paused: from }), now);
  const st = runStatus(next, now), by = next.pace && next.pace.mode === 'by';
  return { ...aimed(st.finished ? next : by && !comesTo(told(next, now), now) ? relay(next, now) : moves(next, now) ? layOut(next, now, { per: usual(next, st.day) }) : next, was, now), updated: now.getTime() };
}

/**
 * The ways to catch up, each as the plan it makes. The days until it is back are never more than twice as long as they were.
 * @param {PlanRun} run @param {Date} now
 * @returns {{ days: number, missed: number, ways: { id: 'more' | 'later' | 'today' | 'skip', run: PlanRun, ends: string, today: number }[] } | null}
 *   missed: how many readings that is; ends: the finish it leads to; today: how many readings today then has left
 */
export function catchUp(run, now) {
  const behind = lateOf(run, now);
  if (!behind) return null;
  const as = told(aimRun(run, now), now), st = runStatus(as, now), day = st.day, end = Math.min(st.total, day + behind);
  /** @type {number[]} */ let lost = as.tracks.map(() => 0), missed = 0;
  for (let d = day; d < end; d++) { lost = add(lost, heldOn(as, d)); missed += dayItems(as, d).filter((it) => !(it.k in as.ticks)).length; }
  /** @type {{ id: 'more' | 'later' | 'today' | 'skip', run: PlanRun, ends: string, today: number }[]} */ const ways = [];
  const way = (/** @type {'more' | 'later' | 'today' | 'skip'} */ id, /** @type {PlanRun} */ made) => {
    const next = { ...relay(told(made, now), now), ticks: made.ticks };
    const by = next.pace && next.pace.mode === 'by', to = runStatus(told(next, now), now).projected;
    const done = press(run, now, () => ({ ...next, target: to, aimed: 1, ...(by && to > String(/** @type {any} */ (next.pace).date) ? { pace: { ...next.pace, mode: /** @type {'by'} */ ('by'), date: to } } : {}) }));
    const s = runStatus(told(done, now), now);
    ways.push({ id, run: done, ends: (s.finished && done.finished) || to, today: s.doneToday || s.finished ? 0 : s.todayItems.filter((it) => !(it.k in done.ticks)).length });
  };
  const from = nthReadingDay({ ...as, paused: undefined }, num(now) + (st.doneToday ? 1 : 0), 0), serial = as.share === 'serial', by = as.pace && as.pace.mode === 'by' ? dayNum(as.pace.date || '') : null;
  const left = readingDaysBetween(as, from, Math.max(from, dayNum(as.target) ?? from)), over = Math.max(1, Math.min(Math.max(14, behind), Math.max(left, behind)));
  const per = usual(as, day), until = (/** @type {number} */ days) => dateOf(nthReadingDay(as, from, days - 1));
  const spread = (/** @type {number} */ all) => { const n = Math.max(1, Math.ceil(all / over)); return { n, until: until(Math.max(1, Math.ceil(all / n))) }; };
  if (by == null) way('more', layOut({ ...as, more: !byCount(as) ? [{ n: per * behind / over, until: until(over) }] : serial ? [spread(dayCount(as) * behind)] : as.tracks.map((t) => (t.gone ? { n: 0, until: '' } : spread(Number(t.n) * behind))) }, now, { per }));
  else if (by >= from) way('more', layOut(as, now));
  way('later', as);
  const at = dayToday(as, now), has = at == null ? null : heldOn(as, at);
  if (!st.doneToday || goesOn(as, at, day)) way('today', withToday(as, at ?? day, has ? add(has, at === day ? add(lost, heldOn(as, end)).map((x, t) => x - has[t]) : lost) : lost, now));
  const ticks = { ...as.ticks };
  for (let d = day; d < end; d++) for (const it of dayItems(as, d)) if (!(it.k in ticks)) ticks[it.k] = (run.ticks || {})[it.k] || '';
  way('skip', { ...as, ticks });
  return { days: behind, missed, ways: ways.filter((w) => w.run.status !== 'finished' || w.id === 'skip') };
}
