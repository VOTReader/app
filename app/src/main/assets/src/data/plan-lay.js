/* ═══════════════════════════════════════════════════════════════════════
   plan-lay — the days of a plan laid out by what its reader has set
   ═══════════════════════════════════════════════════════════════════════
   Corbin's layout of 12-28: so many readings of each part a day, more or
   less on a weekday, breaks, and a single date with an amount of its own.
   The settings are fields of the run (plan-engine.js PlanRun: week, dates,
   more, laid, and each part's n); what they come to is written into `segs`,
   as every plan's days have been since the first one. So the engine, the
   merge and an app without this file read the same days off the run, and
   nothing of a plan begun before is laid anew until its reader changes it.

   A plan goes by count (so many readings a day: exactly so many) or by
   words (so many minutes a day, or a finish date: whole readings, each day
   as near to the same words as they allow; plan-engine.js levelCuts).

   Days are laid onto dates: a Sunday with twice as much must still be a
   Sunday after a day was missed. relay() sees to it, once a day.

   Pure.
   ═══════════════════════════════════════════════════════════════════════ */

import {
  WORDS_PER_MIN, dayNum, dateOf, isReadingDay, weekdayOf, nthReadingDay, recutStart, remainingFrom, runStatus, planDays, dayItems,
  totalDays, levelCuts, itemsWords, todayKey,
} from './plan-engine.js';

/** @typedef {import('./plan-engine.js').PlanRun} PlanRun */
/** @typedef {import('./plan-engine.js').PlanTrack} PlanTrack */
/** @typedef {import('./plan-engine.js').PlanSeg} PlanSeg */

const sum = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);

/** How much a weekday holds, times what a day is. @param {PlanRun} run @param {number} n a day number */
const weightOn = (run, n) => (run.week && Number(run.week[weekdayOf(n)])) || 1;
/** What catching up adds to a day, of part `t`. @param {PlanRun} run @param {number} n @param {number} [t] */
const adds = (run, n, t = 0) => { const m = (run.more || [])[t]; return m && n <= (dayNum(m.until) ?? -1) ? m.n : 0; };

/** Whether the plan goes by so many readings a day, each part by its own number or, one by one, all of them by one. @param {PlanRun} run */
export const byCount = (run) => !!run.pace && run.pace.mode === 'items' && run.tracks.every((t) => t.gone || Number(t.n) > 0);

/** `total` shared out as `each` stand to one another, in whole ones: 6 of [3, 1] is [5, 1]. @param {number} total @param {number[]} each */
export function shareOut(total, each) {
  const all = sum(each);
  if (!all) return each.map(() => 0);
  const out = each.map((n) => Math.floor(total * n / all + 1e-9)), rest = (/** @type {number} */ i) => total * each[i] / all - out[i];
  let left = total - sum(out);
  for (const i of each.map((_, j) => j).sort((a, b) => rest(b) - rest(a) || each[b] - each[a] || a - b)) if (left-- > 0) out[i]++;
  return out;
}

/** How many readings a day of a plan by count holds, for a day of weight `w`. @param {PlanRun} run @param {number} [w] */
export const dayCount = (run, w = 1) => Math.max(1, Math.round((run.share === 'serial' ? Number(run.pace && run.pace.n) || 1 : sum(run.tracks.map((t) => (t.gone ? 0 : Number(t.n) || 1)))) * w));

/** `n` readings from what is left of each part: one part after the other, or of each as `each` stand to one another. @param {number} n @param {number[]} left @param {number[]} each @param {boolean} serial */
export function take(n, left, each, serial) {
  const got = left.map(() => 0);
  if (serial) { left.forEach((x, t) => { got[t] = Math.min(x, n); n -= got[t]; }); return got; }
  while (n > 0 && left.some((x, t) => x > got[t])) {
    const more = shareOut(n, each.map((e, t) => (left[t] > got[t] ? e || 1e-6 : 0)));
    more.forEach((m, t) => { const x = Math.min(m, left[t] - got[t]); got[t] += x; n -= x; });
  }
  return got;
}

/** The days by count, from date `n` on: how many of each part on each. @param {PlanRun} run @param {number[]} left @param {number} n */
function countDays(run, left, n) {
  const serial = run.share === 'serial', each = run.tracks.map((t) => (t.gone ? 0 : Number(t.n) || 1));
  /** @type {number[][]} */ const out = [];
  for (let guard = 0; left.some(Boolean) && guard < 40000; guard++, n++) {
    if (!isReadingDay(run, n)) continue;
    const own = (run.dates || {})[dateOf(n)], date = n, size = dayCount(run, weightOn(run, n));
    /** @type {number[]} */ let got;
    if (own || serial) got = take(own || size + adds(run, date), left, each, serial);
    else {
      const was = left;
      got = shareOut(size, each).map((x, t) => Math.min(was[t], x + adds(run, date, t)));
      if (!sum(got)) got = take(1, left, each, false);   // the part this small day holds nothing of is all that is left
    }
    left = left.map((x, t) => x - got[t]);
    out.push(got);
  }
  return out;
}

/** The parts read one by one as the one line they are, from `pos` on. @param {PlanTrack[]} tracks @param {number[]} pos @returns {PlanTrack} */
const inLine = (tracks, pos) => ({ kind: 'mixed', by: 'words', items: tracks.flatMap((t, i) => t.items.slice(pos[i])) });

/** The days by words, over the reading dates from `n` on: how many of each part on each, and at how many words a day. A finish date is
 *  kept; else as many days as `per` words on each make of `aim` words, to the nearest (`up`: or fewer words).
 *  @param {PlanRun} run @param {number[]} pos @param {number} n @param {number} per @param {boolean} up @param {number} [aim] all that is left, else */
function wordDays(run, pos, n, per, up, aim) {
  const serial = run.share === 'serial' && run.tracks.length > 1, by = run.pace && run.pace.mode === 'by' ? dayNum(run.pace.date || '') : null;
  const size = run.tracks.map((t) => t.items.length), items = run.tracks.flatMap((t, i) => t.items.slice(pos[i])), words = itemsWords(items), goal = aim ?? words;
  // A date with an amount of its own weighs what that many readings do.
  const own = (/** @type {number} */ d) => (run.dates || {})[dateOf(d)] || 0, each = words / items.length;
  const weight = (/** @type {number} */ d) => (own(d) ? own(d) * each / per : weightOn(run, d) + adds(run, d) / per);
  /** @type {number[]} */ let dates = [];
  // As many as there are readings for: a date with its own amount takes more than one of them.
  for (let guard = 0, got = 0, held = 0; guard < 40000 && held < items.length; guard++, n++) {
    if (by != null ? n > by : got * per >= goal * (1 - 1e-9)) break;
    if (!isReadingDay(run, n)) continue;
    const w = weight(n);
    if (by == null && !up && dates.length && (goal - got * per) < w * per / 2) break;
    dates.push(n); got += w; held += own(n) || 1;
  }
  if (!dates.length) dates = [n];
  const weights = dates.map(weight), all = sum(weights), even = !serial && dates.every((d, i) => !own(d) && weights[i] === weights[0]);
  /** @type {number[][]} */ const got = [];
  let at = pos.slice(), i = 0;
  const add = (/** @type {number[]} */ day) => { got.push(day); at = at.map((a, t) => a + day[t]); i++; };
  while (i < dates.length && at.some((a, t) => a < size[t])) {
    const left = size.map((s, t) => s - at[t]);
    if (own(dates[i])) { add(take(own(dates[i]), left, left, serial)); continue; }
    // The days up to the next date with its own amount, cut together with all that come after it.
    const rest = dates.slice(i), w = rest.map(weight), of = sum(w), tracks = serial ? [inLine(run.tracks, at)] : run.tracks;
    const cuts = levelCuts(tracks, { day0: 0, from: serial ? [0] : at, to: tracks.map((t) => t.items.length), days: rest.length }, even ? undefined : w.map((x) => x / of));
    const upTo = rest.findIndex(own), from = i;
    for (let d = 0; d < (upTo < 0 ? rest.length : upTo); d++) {
      const day = cuts.map((c) => c[d + 1] - c[d]);
      add(serial ? take(day[0], size.map((s, t) => s - at[t]), [], true) : day);
    }
    if (i === from) break;
  }
  // The last date had fewer of its own than were left: they go on, a reading a day.
  while (at.some((a, t) => a < size[t])) add(take(Math.max(1, Math.round(per / each)), size.map((s, t) => s - at[t]), size.map((s, t) => s - at[t]), serial));
  while (!even && got.length && !sum(got[got.length - 1])) got.pop();   // it ends with its last reading
  return { got, per: words / all, even: even && got.length === dates.length };
}

/** Days as `segs`: one for each, but as many days with the same count as stand in a row in one, where the parts are cut by count.
 *  @param {PlanTrack[]} tracks @param {number[][][]} days each day's [part, from, to] @param {number} day0 @param {number[]} pos @returns {PlanSeg[]} */
export function packDays(tracks, days, day0, pos) {
  const count = tracks.every((t) => t.by === 'count');
  /** @type {PlanSeg[]} */ const out = [];
  let at = pos.slice(), was = '';
  days.forEach((parts, i) => {
    const from = at.slice(), to = at.slice();
    for (const [t, a, b] of parts) { from[t] = a; to[t] = b; }
    const got = from.map((a, t) => to[t] - a).join(), last = out[out.length - 1];
    if (count && last && was === got && String(last.to) === String(from)) { last.days++; last.to = to; } else out.push({ day0: day0 + i, from, to, days: 1 });
    at = to; was = got;
  });
  return out;
}

/** The run with its days before `day` each a stretch of its own: how its parts are cut may change, those stay. @param {PlanRun} run @param {number} day @returns {PlanRun} */
export const frozen = (run, day) => ({ ...run, segs: packDays(run.tracks.map((t) => ({ ...t, by: 'words' })), planDays(run).slice(0, day).map((d) => d.parts), 0, run.segs.length ? run.segs[0].from : run.tracks.map(() => 0)) });

/** The words a day the plan has from `day` on; over all of it once nothing is left. @param {PlanRun} run @param {number} day */
export function wordsADay(run, day) {
  const n = totalDays(run), of = (/** @type {number} */ a) => { let w = 0; for (let d = a; d < n; d++) w += itemsWords(dayItems(run, d)); return w / Math.max(1, n - a); };
  return Math.max(1, day < n ? of(day) : of(0));
}

/**
 * The run with its days laid out anew from `day` on, by what is set in it; the days before stand as they were.
 * @param {PlanRun} was @param {Date} now
 * @param {{ day?: number, date?: number, per?: number, up?: boolean, pos?: number[], aim?: number }} [o] day: the first not read, else; date: the day
 *   number it falls on or after, the first it can be read on, else; per: the words a day, those it has, else; up: never more words than
 *   those (what the reader set), else the nearest; pos: where each part goes on; aim: the
 *   words the number of days is counted by, all that is left, else
 * @returns {PlanRun}
 */
export function layOut(was, now, o = {}) {
  const run = { ...was, paused: undefined }, day = o.day ?? runStatus(run, now).day;
  if (day >= totalDays(run) && !o.pos) return was;
  const pos = o.pos || remainingFrom(run, day), to = run.tracks.map((t) => t.items.length), left = pos.map((a, t) => to[t] - a);
  if (!left.some(Boolean)) return { ...frozen(was, day), updated: now.getTime() };
  const date = nthReadingDay(run, o.date ?? recutStart(run, now), 0);
  const w = byCount(run) ? null : wordDays(run, pos, date, o.per || (run.laid && run.laid.per) || wordsADay(run, day), !!o.up, o.aim);
  const at = pos.slice(), got = w ? w.got : countDays(run, left, date);
  const days = got.map((g) => g.flatMap((n, t) => { const a = at[t]; at[t] += n; return n ? [[t, a, a + n]] : []; }));
  // A plan by words with every day the same is one stretch, as it always was.
  const segs = w && w.even ? [{ day0: day, from: pos, to, days: Math.max(1, days.length), even: true, level: true }] : packDays(run.tracks, days, day, pos);
  return { ...was, segs: [...run.segs.filter((s) => s.day0 < day), ...segs], laid: { day, on: dateOf(date), ...(w ? { per: w.per } : {}) }, updated: now.getTime() };
}

/** Whether some of the days ahead are to hold more than others, so that it matters on which date each falls. @param {PlanRun} run @param {Date} now */
export function uneven(run, now) {
  const on = (run.week || []).filter((w, i) => w > 0 && (run.weekdays || [])[i]), today = todayKey(now);
  return on.some((w) => w !== on[0]) || Object.entries(run.dates || {}).some(([k, n]) => n > 0 && k >= today) || (run.more || []).some((m) => m.until >= today);
}

/** The plan without its finish date, once what is left no longer comes to it: laid out up to the date, all of it stood on the days before it, or on
 *  today when it has gone. It goes on at its amount a day, and says what it is behind. The same run otherwise. @param {PlanRun} run @param {Date} now @returns {PlanRun} */
export const freed = (run, now) => (run.pace && run.pace.mode === 'by' && run.pace.date && endOf(run, now) > run.pace.date ? { ...run, pace: { mode: 'days' } } : run);

/** The days put back on their dates, after some were missed or read ahead. The same run while they stand on them. A day read in part
 *  and left ends with what was read of it. @param {PlanRun} run @param {Date} now @returns {PlanRun} */
export function relay(run, now) {
  const on = freed(run, now);
  let out = on;
  // Readings read out of their order can make the first day laid one that is read already: then the next is the first.
  for (let was = null, i = 0; out !== was && i < 9; i++) { was = out; out = relaid(out, now); }
  return out === on ? run : { ...out, pace: run.pace };
}

/** @param {PlanRun} run @param {Date} now @returns {PlanRun} */
function relaid(run, now) {
  const st = runStatus(run, now), on = run.laid ? dayNum(run.laid.on) : null;
  if (!run.laid || on == null || st.finished || st.paused || st.notStarted) return run;
  const date = recutStart(run, now), early = st.day < run.laid.day;
  // Today's is the day before the ones laid: it stands until its date has gone.
  if (early ? date < on : !uneven(run, now) || nthReadingDay(run, on, st.day - run.laid.day) === date) return run;
  const parts = planDays(run)[st.day].parts, ticks = run.ticks || {}, today = todayKey(now);
  const read = parts.map(([t, a, b]) => { let i = a; while (i < b && run.tracks[t].items[i].k in ticks) i++; return [t, a, i]; });
  if (!read.some(([, a, b]) => b > a) || read.some(([t, a, b]) => run.tracks[t].items.slice(a, b).some((it) => ticks[it.k] >= today))) return layOut(run, now);
  const from = remainingFrom(run, st.day), to = from.slice();
  for (const [t, , b] of read) to[t] = b;
  const part = { ...run, segs: [...run.segs.filter((s) => s.day0 < st.day), { day0: st.day, from, to, days: 1 }] };
  return layOut(part, now, { day: st.day + 1, date, pos: to, per: (run.laid && run.laid.per) || wordsADay(run, st.day) });
}

/** The date the plan is finished on, read day after day from now; a plan that waits, as if it went on today. @param {PlanRun} run @param {Date} now */
export const endOf = (run, now) => runStatus(run.status === 'finished' ? run : { ...run, status: 'running', paused: undefined }, now).projected;
