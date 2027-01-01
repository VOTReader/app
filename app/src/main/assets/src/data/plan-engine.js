/* The reckoning of reading plans. Pure: no state, no DOM, no storage.

   - A RUN is one start of one plan: its own readings (frozen at the start, so a corpus edit never moves a day), their
   cut into days (`segs`), its weekdays, a planned finish (`target`) and its own dated ticks. Progress is its ticks
   only, so a plan begun again starts clean.
   - TODAY is the first day not fully read. A day not read costs nothing: the projected finish moves (runStatus .late).
   catchUp moves the target there; spreadOut cuts anew what is left.
   - A run can start later (`start`), and what was read before can count: ticks without a date, which are progress but
   never "done today" or days in a row.
   - schedule() lists every day, sections() the books or collections. streak, monthCells, markDay, markOn, creditRead,
   catchUp and spreadOut have no screen or button any more: the tests make with them the runs a reader may still have.

   What the screens ask:
   - is day d done? isDayDone(run, d)
   - what is today's portion? runStatus(run, now).day / .todayItems (none while .notStarted or .finished)
   - is the plan late? runStatus(run, now).late, in calendar days; 0 while paused, before the start, or finished
   - Bible days are cut by chapters, letter days by words.

   Dates are 'YYYY-MM-DD', local, and reckoned in whole days (UTC on the parts), so that no clock change moves one. */

import { dayKey as todayKey } from '../utils/day-words.js';

/** Reading speed for the minute estimates (words a minute). */
export const WORDS_PER_MIN = 200;

/**
 * @typedef {{ k: string, w: number, t?: string, s?: string, p?: 1 }} PlanItem
 *   k '<bid>:<cid>' (the read-key tail), w its words, t/s a letter's title and collection short name, p 1 on a
 *   collection's preface (plans2: counted apart, "29 letters and a preface"; older runs have no p)
 * @typedef {{ kind: string, by: 'count' | 'words', items: PlanItem[], name?: string, n?: number, gone?: 1 }} PlanTrack
 *   A part of the plan (12-28). name: what its reader sees; n: how many of it a day, in a plan of so many readings; gone: taken
 *   out of the plan, and here for what was read of it
 * @typedef {{ day0: number, from: number[], to: number[], days: number, even?: boolean, level?: boolean }} PlanSeg
 *   level: cut by levelCuts (every stretch made since 2026-12-24); even: how an app before that cuts it
 * @typedef {{ mode: 'days' | 'minutes' | 'items' | 'by', n?: number, date?: string, words?: number, was?: string, on?: string }} PlanPace
 *   on: a day up to which none counts as missed, set when the days are cut anew; was: the finish the plan had then, when the app
 *   did that after missed days and not the reader (utils/plan-now.js saidBefore, answered)
 *   words: for a finish date, the words a day the plan had before keeping the date asked for more (utils/plan-now.js settle)
 * @typedef {{ id: string, plan: string, name?: string, created?: number, updated?: number, start: string,
 *   status: 'running' | 'paused' | 'finished' | 'stopped', tracks: PlanTrack[], share?: 'side' | 'serial',
 *   weekdays: boolean[], segs: PlanSeg[], target: string, ticks: Record<string, string>,
 *   paused?: string, pauses?: string[][], pace?: PlanPace, finished?: string, from?: string, stopped?: string,
 *   rested?: { until: string, ranges?: string[][], dates?: string[], off?: string[][] },
 *   known?: string, notes?: Record<string, string>, remind?: string, autoAudio?: boolean, credited?: number,
 *   seen?: boolean, countAnywhere?: boolean, countFrom?: string, own?: Record<string, string>, held?: Record<string, 1>, whole?: string[],
 *   week?: number[], dates?: Record<string, number>, laid?: { day: number, on: string, per?: number },
 *   more?: { until: string, n: number }[], aimed?: 1 }} PlanRun
 *   week, dates, laid, more, aimed (12-28): data/plan-lay.js. The days they make stand in `segs`, so an app without them reads the same days
 *   week: how much on each weekday, times what a day is (0 none); weekdays stays what is on. dates: a date's own number of readings
 *   (0: none that day); laid: the day the days were last laid from, on which date, and at how many words a day; more: what catching
 *   up adds to each day until a date, readings of each part (or of them all, read one by one), or words; aimed: `target` is the finish its reader was last told, so
 *   `behind` is what he is behind (a plan nothing was changed in since 12-28 has none: utils/plan-now.js aimRun)
 *   pauses: also the breaks the reader has set, which may lie ahead
 *   autoAudio: false turns off the plan week's automatic download (dl-d5); absent is on
 *   countAnywhere: false counts only reading opened from the plan or ticked in it (plan-own, Corbin 11-26); absent
 *   (every run before it) or true counts a finished read wherever it was opened. A new plan starts with false.
 *   countFrom: the date the reader chose to count everything (12-22), which the plan's page says
 *   own: readings of a plan that counts only its own, finished outside it, by date: the page says so and offers to count
 *   held: readings whose check he took off: their page's end does not check them again by itself (utils/plan-mode.js)
 *   whole: the collections a plan of the reader's own choosing reads whole, so a new letter in one joins it (12-22)
 *   credited: how many reads from before the start were counted (plans2; their ticks carry no date)
 *   seen: a finished run's finish page was opened or its Home row dismissed (plans2); false is written at the finish
 *   (FIXB), and a run with no seen (finished before plans2) counts as seen
 */

// ── dates ────────────────────────────────────────────────────────────────

/** @param {string} s @returns {number | null} whole days since the epoch, or null for a bad date */
export function dayNum(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const back = new Date(t);
  if (back.getUTCMonth() !== +m[2] - 1 || back.getUTCDate() !== +m[3]) return null;   // 2026-02-30
  return Math.round(t / 86400000);
}

/** @param {number} n @returns {string} */
export function dateOf(n) {
  const d = new Date(n * 86400000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

/** The local calendar date of `now`, as every plan names a day. */
export { todayKey };

/** 0 (Sunday) .. 6. @param {number} n */
export const weekdayOf = (n) => ((n + 4) % 7 + 7) % 7;   // 1970-01-01 was a Thursday

/**
 * Its weekday is on and no pause covers it, or it was given readings of its own.
 * @param {PlanRun} run @param {number} n
 */
export function isReadingDay(run, n) {
  const own = run.dates && run.dates[dateOf(n)];
  if (own !== undefined) { const a = run.paused ? dayNum(run.paused) : null; return own > 0 && !(a != null && n >= a); }
  const wd = Array.isArray(run.weekdays) && run.weekdays.length === 7 ? run.weekdays : null;
  if (wd && !wd.some(Boolean)) return true;   // no day on is a broken record: read every day
  if (wd && !wd[weekdayOf(n)]) return false;
  for (const p of run.pauses || []) {
    const a = dayNum(p[0]), b = dayNum(p[1]);
    if (a != null && b != null && n >= a && n <= b) return false;
  }
  if (run.paused) { const a = dayNum(run.paused); if (a != null && n >= a) return false; }
  return true;
}

/** The date of the `k`th reading day (0 = the first) on or after `from`, ignoring pauses still open. @param {PlanRun} run @param {number} from @param {number} k */
export function nthReadingDay(run, from, k) {
  const r = { ...run, paused: undefined };
  let n = from, seen = -1;
  for (let guard = 0; guard < 40000; guard++, n++) {
    if (isReadingDay(r, n) && ++seen === k) return n;
  }
  return n;
}

/**
 * Did a spread-out plan (hasEmptyDays) give nothing to read on past date `n`? As its card said that day, from the reads
 * made before: whoever read late or early rests where the app said so, and only a day that was due and not read is
 * missed. streak and monthCells both ask here.
 * Between two read dates the card's answer is the same, so one runStatus serves the whole stretch: `rests()` makes the
 * memo.
 * @param {PlanRun} run @param {number} n @param {RestMemo} [memo]
 */
function restedOn(run, n, memo = rests(run)) {
  const key = dateOf(n);
  // What the card said before a change of the target or the layout stands (pinRests). A day off or a pause from then
  // stays off, whatever the reading days are now.
  if (memo.pinned && memo.pinned.off.has(key)) return true;
  if (memo.pinned && key < memo.pinned.until) return memo.pinned.dates.has(key);
  // The latest read date before n: the stretch n belongs to (none: from the start).
  const { dates, next } = memo;
  let lo = 0, hi = dates.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (dates[mid] < key) lo = mid + 1; else hi = mid; }
  const cut = lo ? dates[lo - 1] : '';
  let due = next.get(cut);
  if (due === undefined) {
    /** @type {Record<string, string>} */ const ticks = {};
    for (const [k, v] of Object.entries(run.ticks || {})) if (!v || v <= cut) ticks[k] = v;   // credited reads ('') count
    // The stretch's first date (never before the start, where the plan has not begun).
    const startN = dayNum(run.start);
    const first = Math.max(cut ? /** @type {number} */ (dayNum(cut)) + 1 : -Infinity, startN ?? n);
    const d = new Date(first * 86400000);
    const then = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12);
    due = runStatus({ ...run, ticks, status: 'running', paused: undefined }, then).spreadOn;
    next.set(cut, due);
  }
  return due > key;
}

/** @typedef {{ dates: string[], next: Map<string, string>, of: unknown[], pinned: { until: string, dates: Set<string>, off: Set<string> } | null }} RestMemo */
const _restMemo = new WeakMap();
/**
 * The read dates in order and each stretch's next reading date. Kept for as long as the ticks and the layout are the
 * same objects, so that all screens share it. @param {PlanRun} run @returns {RestMemo}
 */
function rests(run) {
  const ticks = run.ticks || {};
  const of = [run.segs, run.tracks, run.weekdays, run.pauses, run.start, run.target, run.rested, Object.keys(ticks).length];
  const hit = run.ticks ? _restMemo.get(run.ticks) : null;
  if (hit && hit.of.every((v, i) => v === of[i])) return hit;
  const r = run.rested;
  const pinned = r && typeof r.until === 'string' && (Array.isArray(r.ranges) || Array.isArray(r.dates)) ? { until: r.until, dates: pinnedDates(r), off: pinnedDates({ ranges: r.off }) } : null;
  const memo = { dates: [...new Set(Object.values(ticks).filter(Boolean))].sort(), next: new Map(), of, pinned };
  if (run.ticks) _restMemo.set(run.ticks, memo);
  return memo;
}

/**
 * The pinned rest days as a set, from ranges ([first, last]) or from a list of dates, as an earlier build stored them.
 * @param {{ ranges?: string[][], dates?: string[] }} r
 */
function pinnedDates(r) {
  /** @type {Set<string>} */ const set = new Set();
  for (const g of Array.isArray(r.ranges) ? r.ranges : []) {
    const a = dayNum((g && g[0]) || ''), b = dayNum((g && g[1]) || '');   // a broken range never throws (the merge runs this)
    if (a != null && b != null) for (let n = a; n <= b && n - a < 100000; n++) set.add(dateOf(n));
  }
  for (const d of Array.isArray(r.dates) ? r.dates : []) set.add(d);
  return set;
}

/** Sorted dates as ranges of days in a row: ['2026-12-01', '2026-12-02', '2026-12-04'] gives [[12-01, 12-02], [12-04, 12-04]]. @param {string[]} dates */
function toRanges(dates) {
  /** @type {string[][]} */ const out = [];
  for (const d of dates) {
    const last = out[out.length - 1];
    if (last && dayNum(last[1]) === /** @type {number} */ (dayNum(d)) - 1) last[1] = d; else out.push([d, d]);
  }
  return out;
}

/**
 * Keep what a spread-out plan's card said on the days before today when its target or layout changes: whether a past
 * day was a rest depends on the target, and the new one would turn rests into missed days and back. `after` gets the
 * rest days up to yesterday as `before` had them. A plan read day after day is returned as it is, but for a weekday it
 * now reads on: those behind were days off.
 * @param {PlanRun} before @param {PlanRun} after @param {Date} now @returns {PlanRun}
 */
export function pinRests(before, after, now) {
  const more = (after.weekdays || []).some((v, i) => v && !(before.weekdays || [])[i]);
  if (after === before || (!hasEmptyDays(before) && !before.rested && !hasEmptyDays(after) && !more)) return after;
  const today = /** @type {number} */ (dayNum(todayKey(now)));
  const startN = dayNum(before.start);
  if (startN == null || today <= startN) return after;
  const memo = rests(before), spread = hasEmptyDays(before), was = memo.pinned;
  const nopause = { ...before, paused: undefined };
  // What an earlier change pinned stays; only the days since are judged, against `before`. A day off or a pause is kept
  // apart in `off`, which nothing judges again.
  const off = was ? [...was.off] : [];
  const dates = was ? [...was.dates].filter((k) => k < was.until && !was.off.has(k)).sort() : [];
  const from = was ? Math.max(startN, /** @type {number} */ (dayNum(was.until))) : startN;
  for (let n = from; n < today; n++) {
    const key = dateOf(n);
    if (!(spread || was || more) || (was && was.off.has(key))) continue;
    if (!isReadingDay(nopause, n)) off.push(key); else if ((spread || was) && restedOn(before, n, memo)) dates.push(key);
  }
  const offRanges = toRanges([...new Set(off)].sort());
  return { ...after, rested: { until: dateOf(Math.max(today, was ? /** @type {number} */ (dayNum(was.until)) : today)), ranges: toRanges(dates), ...(offRanges.length ? { off: offRanges } : {}) } };
}

/**
 * Is there an empty day before one with readings: a plan over more days than it has readings?
 * @param {PlanRun} run
 */
export function hasEmptyDays(run) {
  let empty = false;
  for (const day of planDays(run)) { if (!day.parts.length) empty = true; else if (empty) return true; }
  return false;
}

/** Reading days in [a, b] (dates as day numbers). @param {PlanRun} run @param {number} a @param {number} b */
export function readingDaysBetween(run, a, b) {
  const r = { ...run, paused: undefined };
  let c = 0;
  for (let n = a; n <= b; n++) if (isReadingDay(r, n)) c++;
  return c;
}

// ── cutting items into days ──────────────────────────────────────────────

/** @param {PlanItem} it */
const wordsOf = (it) => Math.max(1, Number(it && it.w) || 1);

/**
 * Cut items [from, to) into `days`: by count, or by words, each item on the day its words' middle falls in. Returns
 * each day's first index and the end. `opts.fit`: no day is empty while there are items enough. `opts.spread`: with
 * fewer items than days the first is on the first day, the last on the last.
 * @param {PlanItem[]} items @param {number} from @param {number} to @param {number} days @param {'count' | 'words'} by
 * @param {{ fit?: boolean, spread?: boolean }} [opts]
 * @returns {number[]}
 */
export function cutPoints(items, from, to, days, by, opts = {}) {
  const n = Math.max(0, to - from), D = Math.max(1, Math.floor(days) || 1);
  const out = [from];
  if (opts.spread && by === 'words' && n > 0 && n < D) {
    // Fewer readings than days: the first on the first day, the last on the last, the rest evenly between.
    const dayOf = (i) => (n === 1 ? 0 : Math.round(i * (D - 1) / (n - 1)));
    for (let d = 1; d < D; d++) { let c = 0; while (c < n && dayOf(c) < d) c++; out.push(from + c); }
    out.push(to);
    return out;
  }
  if (by !== 'words') {
    for (let d = 1; d < D; d++) out.push(from + Math.round(d * n / D));
    out.push(to);
    return out;
  }
  let total = 0;
  for (let i = from; i < to; i++) total += wordsOf(items[i]);
  let acc = 0, d = 1;
  for (let i = from; i < to && d < D; i++) {
    const w = wordsOf(items[i]);
    // Item i starts day d when its midpoint passes d/D of the words (and every day keeps at least one item while
    // there are enough to go round).
    while (d < D && i > out[out.length - 1] && (acc + w / 2 >= d * total / D || (opts.fit && to - i <= D - d))) { out.push(i); d++; }
    acc += w;
  }
  while (out.length < D) out.push(to);
  out.push(to);
  return out;
}

/**
 * The days of a stretch marked `level`, as near to the same words as whole readings allow. Of two tracks side by side
 * the one with fewer readings is cut first, then the other to what that leaves, so that no day is empty and both stand
 * on every day, when there are enough. One too short is spread over the days.
 * A reader's days are cut here again at every start: a better cut needs a mark of its own, or their days move.
 * @param {PlanTrack[]} tracks @param {PlanSeg} seg @param {number[]} [share] each day's share of the words, where they are not to be even (they add up to 1)
 * @returns {number[][]} each track's cutPoints
 */
export function levelCuts(tracks, seg, share) {
  const days = Array.from({ length: Math.max(1, Math.floor(seg.days) || 1) }, (_, d) => d), got = days.map(() => 0);
  const size = (/** @type {number} */ t) => seg.to[t] - seg.from[t];
  /** @type {number[][]} */ const out = [];
  let all = 0;
  for (const t of tracks.map((_, i) => i).sort((a, b) => size(a) - size(b))) {
    const { items, by } = tracks[t], from = seg.from[t], n = size(t), free = days.filter((d) => !got[d]), sums = [0];
    for (let i = 0; i < n; i++) sums.push(sums[i] + wordsOf(items[from + i]));
    all += sums[n];
    /** @type {number[]} */ let cut;
    if (by !== 'words') cut = cutPoints(items, 0, n, days.length, by);
    else if (n < free.length) {
      const on = sums.slice(1).map((_, i) => free[Math.round(i * (free.length - 1) / (n - 1)) || 0]);
      cut = [...days, days.length].map((d) => on.filter((x) => x < d).length);
    } else cut = levelCut(sums, got.map((w, d) => (share ? all * share[d] : all / days.length) - w), got.map((w) => (n >= days.length || !w ? 1 : 0)));
    for (const d of days) got[d] += sums[cut[d + 1]] - sums[cut[d]];
    out[t] = cut.map((i) => from + i);
  }
  return out;
}

/**
 * One track cut by the least squares: day d aims at `aim[d]` words and has at least `least[d]` readings; sums[i]: the
 * words before reading i. From a cut that keeps the least, to the best within 8 readings of it, for as long as that
 * helps.
 * @param {number[]} sums @param {number[]} aim @param {number[]} least @returns {number[]}
 */
function levelCut(sums, aim, least) {
  const cut = [0];
  let need = least.reduce((a, b) => a + b), sum = 0, was = Infinity;
  aim.forEach((w, d) => {
    let j = cut[d] + least[d];
    need -= least[d]; sum += w;
    while (j < sums.length - 1 - need && sums[j] + sums[j + 1] <= 2 * sum) j++;
    cut.push(j);
  });
  for (;;) {
    // miss[a]: the least there is when the days so far end 8 - a readings before the cut's own place; from[d][b]: whence.
    /** @type {number[][]} */ const from = [];
    let miss = Array(17).fill(Infinity);
    miss[8] = 0;
    aim.forEach((w, d) => {
      /** @type {number[]} */ const next = [], at = [];
      for (let b = 0; b < 17; b++) {
        const begin = cut[d] - 8, end = cut[d + 1] - 8 + b, aimed = sums[end] - w;   // NaN past either end: never less
        next[b] = Infinity; at[b] = 8;
        for (let a = Math.min(16, end - begin - least[d]); a >= 0; a--) {
          const m = miss[a] + (aimed - sums[begin + a]) ** 2;
          if (m < next[b]) { next[b] = m; at[b] = a; }
        }
      }
      from.push(at); miss = next;
    });
    if (!(miss[8] < was)) return cut;
    was = miss[8];
    for (let d = aim.length, a = 8; d--;) { a = from[d][a]; cut[d] += a - 8; }
  }
}

const _cutMemo = new WeakMap();

/** Every day of the run: [{ parts: [[track, a, b], ...] }], built once per segs array. @param {PlanRun} run */
export function planDays(run) {
  const hit = _cutMemo.get(run.segs);
  if (hit && hit.tracks === run.tracks) return hit.days;
  /** @type {{ parts: number[][] }[]} */ const days = [];
  const segs = run.segs || [];
  for (let s = 0; s < segs.length; s++) {
    const seg = segs[s];
    const end = s + 1 < segs.length ? segs[s + 1].day0 : seg.day0 + seg.days;
    // `even`: a reading on every day while there are enough, and a short plan spread out. Older segments keep the cut
    // their readers have.
    const opts = seg.even ? { fit: true, spread: run.tracks.length === 1 } : {};
    const cuts = seg.level ? levelCuts(run.tracks, seg) : run.tracks.map((tr, t) => cutPoints(tr.items, seg.from[t], seg.to[t], seg.days, tr.by, opts));
    for (let d = seg.day0; d < end && d - seg.day0 < seg.days; d++) {
      const j = d - seg.day0;
      const parts = [];
      for (let t = 0; t < run.tracks.length; t++) if (cuts[t][j + 1] > cuts[t][j]) parts.push([t, cuts[t][j], cuts[t][j + 1]]);
      days[d] = { parts };
    }
  }
  for (let d = 0; d < days.length; d++) if (!days[d]) days[d] = { parts: [] };
  _cutMemo.set(run.segs, { tracks: run.tracks, days });
  return days;
}

/** The items of day `d`. @param {PlanRun} run @param {number} d @returns {PlanItem[]} */
export function dayItems(run, d) {
  const day = planDays(run)[d];
  if (!day) return [];
  const out = [];
  for (const [t, a, b] of day.parts) for (let i = a; i < b; i++) out.push(run.tracks[t].items[i]);
  return out;
}

// ── labels ───────────────────────────────────────────────────────────────

/** How many chapters, letters and prefaces a set of items holds (a preface is never a letter). @param {PlanItem[]} items */
export function itemKinds(items) {
  let chapters = 0, letters = 0, prefaces = 0;
  for (const it of items) { if (!it.t) chapters++; else if (it.p) prefaces++; else letters++; }
  return { chapters, letters, prefaces };
}

/** Words in a set of items. @param {PlanItem[]} items */
export const itemsWords = (items) => items.reduce((s, it) => s + (Number(it.w) || 0), 0);

/** Reading minutes for some words, at least 1. @param {number} words */
export const minutesFor = (words) => Math.max(1, Math.round(words / WORDS_PER_MIN));

// ── where a run stands ───────────────────────────────────────────────────

/**
 * THE "is this day done" decision: every item of day d is ticked (a credited tick, read before the start, counts).
 * @param {PlanRun} run @param {number} d
 */
export function isDayDone(run, d) {
  const items = dayItems(run, d);
  if (!items.length) return true;
  for (const it of items) if (!(it.k in (run.ticks || {}))) return false;
  return true;
}
const dayDone = isDayDone;
/** Whether some of the days ahead are to hold more than others, so that it matters on which date each falls. @param {PlanRun} run @param {Date} now */
export function uneven(run, now) {
  const on = (run.week || []).filter((w, i) => w > 0 && (run.weekdays || [])[i]), today = todayKey(now);
  return on.some((w) => w !== on[0]) || Object.entries(run.dates || {}).some(([k, n]) => n > 0 && k >= today) || (run.more || []).some((m) => m.until >= today);
}

/**
 * The days after the next one that are read already and have no date of their own. @param {PlanRun} run @param {Date}
 * now @returns {(d: number) => boolean}
 */
const readBefore = (run, now) => (uneven(run, now) ? () => false : (d) => dayDone(run, d) && dayItems(run, d).length > 0);

/**
 * Ticked on day `n`, or dated a day later, after a flight west over the date line. Later still, the clock was wrong.
 * @param {Record<string, string>} ticks @param {number} n @returns {(it: PlanItem) => boolean}
 */
export function tickedOn(ticks, n) { const on = [dateOf(n), dateOf(n + 1)]; return (it) => on.includes(ticks[it.k]); }

/**
 * The date day d was finished on: its latest tick. '' when only undated ones did it, null when it is not done. @param
 * {PlanRun} run @param {number} d @returns {string | null}
 */
export function dayDoneOn(run, d) {
  if (!isDayDone(run, d)) return null;
  let best = '';
  for (const it of dayItems(run, d)) { const v = (run.ticks || {})[it.k]; if (v && v > best) best = v; }
  return best;
}

/** Total days of the run. @param {PlanRun} run */
export function totalDays(run) {
  const segs = run.segs || [];
  if (!segs.length) return 0;
  const last = segs[segs.length - 1];
  return last.day0 + last.days;
}

/**
 * Where a run stands on `now`'s date.
 * @param {PlanRun} run @param {Date} now
 * @returns {{ total: number, day: number, finished: boolean, todayItems: PlanItem[], todayTicked: number,
 * doneToday: boolean, doneDays: number, itemsDone: number, itemsTotal: number, projected: string, target: string,
 * behind: number, ahead: number, late: number, paused: boolean, notStarted: boolean, percent: number,
 * perDay: { items: number, words: number }, spreadOn: string, lastDay: number, todayDay: number }}
 * todayDay: the plan's own day today (0-based, from its start), for "Day N of M": a spread-out plan's empty day
 * counts as its own day, never as the next reading's.
 * spreadOn: the date the portion falls on when a spread-out plan's empty days put it after today ('' otherwise).
 * lastDay: the last day with readings before the portion (-1 when none); day - 1 unless empty days lie between.
 * day: the portion's day (the first day not fully read); todayItems its items. notStarted: the start date is
 * still ahead (no portion yet). late: calendar days the projected finish lies past the planned one (0 when
 * paused, not started or finished). behind / ahead: the same in reading days (older callers).
 */
export function runStatus(run, now) {
  const total = totalDays(run);
  const ticks = run.ticks || {};
  const today = /** @type {number} */ (dayNum(todayKey(now)));
  let day = total;
  for (let d = 0; d < total; d++) if (!dayDone(run, d)) { day = d; break; }
  let doneDays = 0;
  for (let d = 0; d < total; d++) if (dayDone(run, d)) doneDays++;
  let itemsDone = 0, itemsTotal = 0;
  for (const tr of run.tracks) for (const it of tr.items) { itemsTotal++; if (it.k in ticks) itemsDone++; }
  const finished = day >= total;
  const todayItems = finished ? [] : dayItems(run, day);
  const todayTicked = todayItems.filter((it) => it.k in ticks).length;
  // A spread-out plan (d682e8ed7) has empty days between its readings; an empty day is never "read".
  let last = day - 1;
  while (last >= 0 && !dayItems(run, last).length) last--;
  const gap = day - 1 - last;   // empty days between the last day with readings and the portion
  // Does one before `day` hold a tick of today's? Not always the last: one read ahead may stand behind it. Empty days
  // at the end of a finished plan are not "done today".
  let doneToday = false;
  const readToday = tickedOn(ticks, today);
  if (!todayTicked && !(finished && gap)) for (let d = last; d >= 0 && !doneToday; d--) doneToday = dayItems(run, d).some(readToday);
  const paused = run.status === 'paused' || !!run.paused;
  const startN = dayNum(run.start);
  const notStarted = !finished && startN != null && today < startN;
  // A day after the next one that he has read already asks for no date of its own.
  const before = readBefore(run, now);
  let remaining = 0;
  for (let d = day; d < total; d++) if (!before(d)) remaining++;
  let from = notStarted ? /** @type {number} */ (startN) : today + (doneToday || paused ? 1 : 0);
  // The empty days take their reading days: the next portion comes on its spread day, counted from the last one read,
  // never sooner.
  let spreadOn = '';
  // "Day N of M": the day just read, else the portion's, or on an empty day that one's own number.
  let todayDay = doneToday ? last : day;
  if (!finished && !notStarted && gap > 0) {
    // A day done only by credit counts as read on the start date, so the empty days after it still come. A plan that
    // opens with empty days counts them from the start.
    const doneOn = last >= 0 ? dayDoneOn(run, last) : null;
    const lastOn = last < 0 ? (startN == null ? null : startN - 1) : doneOn === '' ? startN : dayNum(doneOn || '');
    const due = lastOn == null ? null : nthReadingDay(run, lastOn + 1, gap);
    // A paused or stopped plan stays on the day of that date, and never before its start.
    let held = dayNum((paused ? run.paused : run.status === 'stopped' ? run.stopped : '') || '');
    if (held != null && startN != null && held < startN) held = startN;
    const t = held != null && held < today ? held : today;
    if (lastOn != null && due != null && due > t + (doneToday ? 1 : 0)) {
      // A paused plan keeps no date ahead (its finish waits) but still counts its day as the card did.
      if (!paused && t === today) { from = due; spreadOn = dateOf(due); }
      // Up to the day just read: that one. After it the empty day that the next reading day is, never past the portion.
      if (!doneToday) todayDay = t <= lastOn ? last : Math.min(day, last + 1 + readingDaysBetween(run, lastOn + 1, t - 1));
    }
  }
  // Not started, and opening with empty days: Day 1.
  if (notStarted && last < 0 && gap > 0) todayDay = 0;
  let projectedN = finished ? from - 1 : nthReadingDay(run, from, remaining - 1);
  const targetN = dayNum(run.target);
  let behind = 0, ahead = 0, late = 0;
  // Behind the target there are no rest days: the next portion is offered today, until the plan is on time again.
  if (spreadOn && !finished && !paused && !notStarted && targetN != null && projectedN > targetN) {
    spreadOn = ''; from = today + (doneToday ? 1 : 0); todayDay = doneToday ? last : day;
    projectedN = nthReadingDay(run, from, remaining - 1);
  }
  if (!finished && !paused && !notStarted && targetN != null) {
    if (projectedN > targetN) { behind = readingDaysBetween(run, targetN + 1, projectedN); late = projectedN - targetN; }
    else if (projectedN < targetN) ahead = readingDaysBetween(run, projectedN + 1, targetN);
  }
  const nextDays = Math.max(1, remaining);
  let leftItems = 0, leftWords = 0;
  for (let d = day; d < total; d++) if (!before(d)) for (const it of dayItems(run, d)) { leftItems++; leftWords += Number(it.w) || 0; }
  return {
    total, day, finished, todayItems, todayTicked, doneToday, doneDays, itemsDone, itemsTotal,
    projected: paused && !finished ? run.target : dateOf(projectedN), target: run.target, behind, ahead, late, paused, notStarted,
    percent: finished ? 100 : itemsTotal ? Math.min(99, Math.round(itemsDone * 100 / itemsTotal)) : 0,
    perDay: { items: leftItems / nextDays, words: leftWords / nextDays }, spreadOn, lastDay: last, todayDay,
  };
}

/**
 * The day a paused or stopped plan names: the portion's, or on a spread-out plan the card's own. @param {PlanRun} run
 * @param {{ day: number, todayDay: number }} st
 */
export function heldDay(run, st) { return hasEmptyDays(run) ? st.todayDay : st.day; }

/** The first date day `from` (a portion not read yet) can be read on: the start, else today. */
function firstOpenDate(run, st, today) {
  const startN = dayNum(run.start);
  const base = st.notStarted && startN != null ? startN : today + (st.doneToday ? 1 : 0);
  return Math.max(nthReadingDay(run, base, 0), dayNum(st.spreadOn || '') ?? 0);
}

/**
 * Every day: its items, minutes, whether and when it was done, the date it is planned for, and the sections that end in
 * it, by their names.
 * @param {PlanRun} run @param {Date} now @param {(bid: string) => string} [bookTitle]
 * @returns {{ day: number, items: PlanItem[], minutes: number, done: boolean, doneOn: string | null, credited: boolean,
 * date: string, today: boolean, ends: string[] }[]}
 */
export function schedule(run, now, bookTitle) {
  const st = runStatus(run, now);
  const today = /** @type {number} */ (dayNum(todayKey(now)));
  const open = st.finished ? today : firstOpenDate(run, st, today);
  const ends = new Map();
  for (const s of sections(run, bookTitle || (() => ''))) {
    if (s.lastDay < 0) continue;
    if (!ends.has(s.lastDay)) ends.set(s.lastDay, []);
    ends.get(s.lastDay).push(s.name);
  }
  const out = [];
  const total = st.total, before = readBefore(run, now);
  let cursor = open;
  for (let d = 0; d < total; d++) {
    const items = dayItems(run, d);
    const doneOn = dayDoneOn(run, d);
    const done = doneOn != null;
    let date = doneOn || '';
    if (d >= st.day && !before(d)) {
      // A day still to read, from the portion on: planned one reading day each from the open date.
      const n = nthReadingDay(run, cursor, 0);
      date = dateOf(n);
      cursor = n + 1;
    }
    out.push({
      day: d, items, minutes: items.length ? minutesFor(itemsWords(items)) : 0, done, doneOn, credited: doneOn === '',
      date, today: !st.finished && !st.notStarted && !st.paused && d === st.day && !st.doneToday && !st.spreadOn, ends: ends.get(d) || [],
    });
  }
  return out;
}

/**
 * A Bible book or a collection each, in the order read; of two tracks side by side, by the day each begins. Its items,
 * those done, and its first and last day.
 * @param {PlanRun} run @param {(bid: string) => string} bookTitle
 * @returns {{ key: string, name: string, track: number, count: number, done: number, firstDay: number, lastDay: number }[]}
 */
export function sections(run, bookTitle) {
  const days = planDays(run);
  /** @type {number[][]} */ const dayOf = run.tracks.map((tr) => new Array(tr.items.length).fill(-1));
  days.forEach((day, d) => { for (const [t, a, b] of day.parts) for (let i = a; i < b; i++) dayOf[t][i] = d; });
  const ticks = run.ticks || {};
  /** @typedef {{ key: string, name: string, track: number, count: number, done: number, firstDay: number, lastDay: number }} Section */
  /** @type {Section[]} */ const out = [];
  run.tracks.forEach((tr, t) => {
    /** @type {Section | null} */ let last = null;
    tr.items.forEach((it, i) => {
      const bid = it.k.slice(0, it.k.lastIndexOf(':'));
      const key = it.t ? 'l:' + (it.s || bid) : 'b:' + bid;
      /** @type {Section} */ let cur;
      if (!last || last.key !== key) {
        cur = { key, name: it.t ? (it.s || bid) : (bookTitle(bid) || bid), track: t, count: 0, done: 0, firstDay: -1, lastDay: -1 };
        out.push(cur);
        last = cur;
      } else cur = last;
      cur.count++;
      if (it.k in ticks) cur.done++;
      const d = dayOf[t][i];
      if (d >= 0) { if (cur.firstDay < 0) cur.firstDay = d; cur.lastDay = Math.max(cur.lastDay, d); }
    });
  });
  return out.map((s, i) => ({ s, i })).sort((a, b) => (a.s.firstDay - b.s.firstDay) || (a.s.track - b.s.track) || (a.i - b.i)).map((x) => x.s);
}

/**
 * Days in a row and this week, by the dates days were finished on. A reading day with nothing finished ends the row,
 * but not today; days off and pauses are passed over.
 * @param {PlanRun} run @param {Date} now
 * @returns {{ inRow: number, weekDone: number, weekDays: number, week: { date: string, n: number, done: boolean, today: boolean, missed: boolean, off: boolean }[] }}
 */
export function streak(run, now) {
  const done = new Set();
  const total = totalDays(run);
  for (let d = 0; d < total; d++) { const on = dayDoneOn(run, d); if (on) done.add(on); }
  const today = /** @type {number} */ (dayNum(todayKey(now)));
  const startN = dayNum(run.start) ?? today;
  // In a spread-out plan a date has a reading only when its day has items: from today on by the schedule, before by
  // what the card said (restedOn).
  const spread = hasEmptyDays(run);
  const memo = rests(run);
  const planned = new Set();
  if (spread) for (const d of schedule(run, now)) if (!d.done && d.items.length && d.date) planned.add(d.date);
  const pins = !!memo.pinned;   // a plan that was spread out before a change keeps its past rest days (pinRests)
  const holds = (/** @type {number} */ n) => (!spread ? n >= startN && isReadingDay({ ...run, paused: undefined }, n) && !(pins && n < today && restedOn(run, n, memo))
    : n >= today ? planned.has(dateOf(n)) : n >= startN && isReadingDay({ ...run, paused: undefined }, n) && !restedOn(run, n, memo));
  let inRow = 0;
  for (let n = today, guard = 0; n >= startN && guard < 4000; n--, guard++) {
    if (done.has(dateOf(n))) { inRow++; continue; }
    if (n === today || !isReadingDay(run, n) || ((spread || pins) && !holds(n))) continue;
    break;
  }
  const sunday = today - weekdayOf(today);
  const week = [];
  let weekDone = 0, weekDays = 0;
  // missed: a reading day with nothing read; off: a weekday off or a pause. As monthCells.
  const readOn = new Set(Object.values(run.ticks || {}).filter(Boolean));
  const known = run.known ? dayNum(run.known) : null;
  const fin = run.status === 'finished' && run.finished ? dayNum(run.finished) : null;
  const stop = run.status === 'stopped' && run.stopped ? dayNum(run.stopped) : null;
  for (let n = sunday; n < sunday + 7; n++) {
    const key = dateOf(n);
    const isDone = done.has(key);
    if (isDone) weekDone++;
    const holdsReading = ((spread || pins) && isDone) || holds(n);
    if (holdsReading) weekDays++;
    const inPlan = n >= startN && (fin == null || n <= fin) && (stop == null || n < stop) && !(known != null && n < known);
    const off = inPlan && !isReadingDay(run, n);
    const missed = inPlan && !off && n < today && !isDone && !readOn.has(key) && holdsReading;
    week.push({ date: key, n: Number(key.slice(8)), done: isDone, today: n === today, missed, off });
  }
  return { inRow, weekDone, weekDays: Math.max(weekDays, weekDone), week };
}

/**
 * read, missed, today, ahead (with its planned day), or none: outside the plan.
 * @param {PlanRun} run @param {number} year @param {number} month 0-11 @param {Date} now
 */
export function monthCells(run, year, month, now) {
  const st = runStatus(run, now);
  const today = /** @type {number} */ (dayNum(todayKey(now)));
  const start = dayNum(run.start);
  const end = dayNum(st.projected);
  const known = run.known ? dayNum(run.known) : null;   // a moved rp1 plan: no dates before this
  const readOn = new Set(Object.values(run.ticks || {}).filter(Boolean));
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const out = [];
  // A date is ahead only when its planned day has a reading. In every other plan each reading day up to the finish
  // holds the next day.
  const spread = hasEmptyDays(run);
  const memo = rests(run);
  const nopause = { ...run, paused: undefined };
  /** @type {Map<string, number>} */ const plannedOn = new Map();
  if (spread) for (const d of schedule(run, now)) if (!d.done && d.items.length && d.date && d.day >= st.day) plannedOn.set(d.date, d.day);
  const first = /** @type {number} */ (dayNum(year + '-' + String(month + 1).padStart(2, '0') + '-01'));
  let planned = st.day;
  // Planned days before this month's first future date: count the reading days from today up to it.
  if (!spread && first > today) planned += readingDaysBetween(run, today + (st.doneToday ? 1 : 0), first - 1);
  for (let date = 1; date <= last; date++) {
    const n = first + date - 1;
    const key = dateOf(n);
    /** @type {'read' | 'missed' | 'today' | 'ahead' | 'none'} */ let state = 'none';
    /** @type {number | null} */ let day = null;
    if (start == null || n < start) state = 'none';
    else if (n === today) state = 'today';
    else if (n < today) {
      state = readOn.has(key) ? 'read'
        : (isReadingDay(run, n) && !st.finished && !(known != null && n < known) && (!(spread || memo.pinned) || !restedOn(run, n, memo)) ? 'missed' : 'none');
    }
    else if (!st.finished && end != null && n <= end && (spread ? plannedOn.has(key) : isReadingDay(nopause, n))) {
      state = 'ahead';
      day = spread ? /** @type {number} */ (plannedOn.get(key)) : planned++;
    }
    // Today's portion takes today only when today is a reading day: 03d0ea090 counted it on a day off too, so every
    // day after one read one too high.
    if (!spread && n === today && !st.doneToday && !st.finished && isReadingDay(nopause, n)) planned++;
    out.push({ date, weekday: weekdayOf(n), state, read: readOn.has(key), day });
  }
  return out;
}

/**
 * The dates monthCells calls missed, the oldest first, only those after `after` when it is given. Never a day off, a
 * pause, a rest day, or one after a stop or the finish.
 * @param {PlanRun} run @param {Date} now @param {string} [after] @returns {string[]}
 */
export function missedDates(run, now, after) {
  const today = /** @type {number} */ (dayNum(todayKey(now))), startN = dayNum(run.start);
  if (startN == null) return [];
  const ended = dayNum((run.status === 'stopped' ? run.stopped : run.status === 'finished' ? run.finished : '') || '');
  const end = ended == null ? today : Math.min(today, ended);
  const from = Math.max(startN, dayNum(run.known || '') ?? startN, after ? (dayNum(after) ?? startN) + 1 : startN);
  const readOn = new Set(Object.values(run.ticks || {}).filter(Boolean));
  const memo = rests(run), judged = hasEmptyDays(run) || !!memo.pinned;
  const out = [];
  for (let n = from; n < end; n++) {
    const key = dateOf(n);
    if (!readOn.has(key) && isReadingDay(run, n) && !(judged && restedOn(run, n, memo))) out.push(key);
  }
  return out;
}

// ── making and changing runs (pure: each returns a new run) ──────────────

/** How many days a pace asks for over `tracks`, from `from` (a date number), for the run's weekdays. */
function daysForPace(run, pace, startN, items) {
  const words = itemsWords(items);
  if (pace.mode === 'days') return Math.max(1, Math.floor(Number(pace.n) || 1));
  if (pace.mode === 'minutes') return Math.max(1, Math.ceil(words / (Math.max(1, Number(pace.n) || 1) * WORDS_PER_MIN)));
  if (pace.mode === 'items') return Math.max(1, Math.ceil(items.length / Math.max(1, Math.floor(Number(pace.n) || 1))));
  const end = dayNum(pace.date || '');
  if (end == null || end < startN) return 1;
  // One reading a day is the least a plan asks for: with fewer left than days, it is done before its date.
  return Math.max(1, Math.min(items.length, readingDaysBetween(run, startN, end)));
}

/** Where each track's items from day `d` on begin. @param {PlanRun} run @param {number} d @returns {number[]} */
export function remainingFrom(run, d) {
  const days = planDays(run);
  return run.tracks.map((tr, t) => {
    let a = tr.items.length;
    for (let x = d; x < days.length; x++) {
      const p = days[x].parts.find((q) => q[0] === t);
      if (p) { a = p[1]; break; }
    }
    return a;
  });
}

/**
 * `tracks` are frozen as given. Side by side they share every day; one after another they are joined into one.
 * @param {{ plan: string, name?: string, tracks: PlanTrack[], share?: 'side' | 'serial', weekdays?: boolean[], pace: PlanPace,
 * id?: string, startOn?: string }} spec
 * startOn: a later start date ('YYYY-MM-DD'); today when absent, unreadable or past
 * @param {Date} now
 * @returns {PlanRun}
 */
export function newRun(spec, now) {
  const todayN = /** @type {number} */ (dayNum(todayKey(now)));
  const askedN = spec.startOn ? dayNum(spec.startOn) : null;
  const startN = askedN != null && askedN > todayN ? askedN : todayN;
  const startKey = dateOf(startN);
  let tracks = spec.tracks.filter((t) => t && Array.isArray(t.items) && t.items.length);
  if (spec.share === 'serial' && tracks.length > 1) {
    tracks = [{ kind: 'mixed', by: tracks.every((t) => t.by === 'count') ? 'count' : 'words', items: tracks.flatMap((t) => t.items) }];
  }
  const run = /** @type {PlanRun} */ ({
    id: spec.id || ('p_' + now.getTime().toString(36) + '_' + Math.random().toString(36).slice(2, 6)),
    plan: spec.plan, created: now.getTime(), updated: now.getTime(), start: startKey, status: 'running',
    tracks, share: spec.share === 'serial' ? 'serial' : 'side',
    weekdays: Array.isArray(spec.weekdays) && spec.weekdays.length === 7 ? spec.weekdays.map(Boolean) : [true, true, true, true, true, true, true],
    segs: [], target: startKey, ticks: {}, pauses: [], pace: spec.pace,
  });
  if (spec.name) run.name = spec.name;
  const all = tracks.flatMap((t) => t.items);
  const days = daysForPace(run, spec.pace, startN, all);
  run.segs = [{ day0: 0, from: tracks.map(() => 0), to: tracks.map((t) => t.items.length), days, even: true, level: true }];
  const firstDay = isReadingDay(run, startN) ? startN : nthReadingDay(run, startN, 0);
  run.target = dateOf(nthReadingDay(run, firstDay, days - 1));
  return run;
}

/** Re-cut what is left from today over `days` reading days. */
function recut(run, days, now) {
  const st = runStatus(run, now);
  if (st.finished) return run;
  const from = remainingFrom(run, st.day);
  const segs = run.segs.filter((s) => s.day0 < st.day);
  segs.push({ day0: st.day, from, to: run.tracks.map((t) => t.items.length), days: Math.max(1, days), even: true, level: true });
  return { ...run, segs, updated: now.getTime() };
}

/** The first reading day the re-cut schedule starts on. */
export function recutStart(run, now) {
  const st = runStatus(run, now);
  const t = st.notStarted ? /** @type {number} */ (dayNum(run.start)) : /** @type {number} */ (dayNum(todayKey(now))) + (st.doneToday ? 1 : 0);
  return isReadingDay({ ...run, paused: undefined }, t) ? t : nthReadingDay(run, t, 0);
}

/**
 * Keep the daily amount and move the finish to the projected one, a "Finish by" date too: a later cut to the old date
 * would put everything into one day.
 */
function catchUpRaw(run, now) {
  const st = runStatus(run, now);
  const pace = run.pace && run.pace.mode === 'by' ? { ...run.pace, date: st.projected } : run.pace;
  return { ...run, ...(pace ? { pace } : {}), target: st.projected, updated: now.getTime() };
}

/** The first date a change of pace can re-cut from ('YYYY-MM-DD'): the earliest "Finish by" the plan can take. */
export function firstRecutDate(run, now) {
  return dateOf(recutStart(run, now));
}

/**
 * The pace a finished run begins again with: over as many days as it has now. A "Finish by" date lies behind it.
 * @param {PlanRun} run @returns {PlanPace | undefined}
 */
export function againPace(run) {
  const n = totalDays(run);
  return run.pace && (run.pace.mode === 'by' || (run.pace.mode === 'days' && n)) ? { mode: 'days', n: Math.max(1, n) } : run.pace;
}

/**
 * The days a length of `n` leaves for what is still to read: less those already read, but never more each day than
 * twice its own daily amount.
 * @param {PlanRun} run @param {number} n @param {number} day the first day not read @param {PlanItem[]} left
 */
function lengthDays(run, n, day, left) {
  const all = run.tracks.flatMap((t) => t.items);
  const total = itemsWords(all), rest = itemsWords(left);
  const share = total > 0 ? rest / total : (all.length ? left.length / all.length : 0);
  return Math.max(1, n - day, Math.ceil(n * share / 2));
}

/** Spread it out: keep the planned finish, share what is left over the reading days until it. */
function spreadOutRaw(run, now) {
  const st = runStatus(run, now);
  const startN = recutStart(run, now), targetN = dayNum(run.target);
  if (st.finished || targetN == null || targetN < startN) return run;
  return recut(run, readingDaysBetween(run, startN, targetN), now);
}

/**
 * For what is left; the target follows. A length is the whole plan's, the days read included. A "Finish by" date that
 * comes too early changes nothing.
 * @param {PlanRun} run @param {PlanPace} pace @param {Date} now @param {number} [keepDays] re-cut over exactly this many days
 */
function changePaceRaw(run, pace, now, keepDays) {
  const st = runStatus(run, now);
  if (st.finished) return run;
  const startN = recutStart(run, now);
  const left = [];
  for (let d = st.day; d < st.total; d++) left.push(...dayItems(run, d));
  if (keepDays == null && pace.mode === 'by') {
    // FIXB: a finish-by date before the first day it can re-cut from has no days to share; nothing changes.
    const end = dayNum(pace.date || '');
    if (end == null || end < startN) return run;
  }
  const days = keepDays != null ? Math.max(1, keepDays)
    : pace.mode === 'days' ? lengthDays(run, Math.max(1, Math.floor(Number(pace.n) || 1)), st.day, left) : daysForPace(run, pace, startN, left);
  const next = recut({ ...run, pace }, days, now);
  return { ...next, target: dateOf(nthReadingDay(next, startN, days - 1)) };
}

/** New reading weekdays; the days left stay as many (a finish-by date is kept instead), so the finish follows. */
function changeWeekdaysRaw(run, weekdays, now) {
  const next = { ...run, weekdays: weekdays.map(Boolean), updated: now.getTime() };
  if (!run.pace) return next;
  // FIXB: a finish-by date already behind the re-cut start keeps the days left instead (it gave one day).
  const byEnd = run.pace.mode === 'by' ? dayNum(run.pace.date || '') : null;
  return byEnd != null && byEnd >= recutStart(next, now) ? changePaceRaw(next, run.pace, now)
    : changePaceRaw(next, run.pace, now, totalDays(run) - runStatus(run, now).day);
}

/**
 * What was read before the start, ticked without a date: progress, but not "done today". `credited`: how many.
 * @param {PlanRun} run @param {(bid: string, cid: string) => boolean} isRead @returns {PlanRun}
 */
export function creditRead(run, isRead) {
  const ticks = { ...(run.ticks || {}) };
  let n = 0;
  for (const tr of run.tracks) for (const it of tr.items) {
    if (it.k in ticks) continue;
    const i = it.k.lastIndexOf(':');
    if (isRead(it.k.slice(0, i), it.k.slice(i + 1))) { ticks[it.k] = ''; n++; }
  }
  if (!n) return run;
  return finishIfDone({ ...run, ticks, credited: (run.credited || 0) + n }, run.start);
}

/** Whether a finished read counts for the run wherever it was opened (plan-own: only false says no). @param {PlanRun} run */
export const countsAnywhere = (run) => !run || run.countAnywhere !== false;

/** Start today instead of a later start date: the plan's days move up with it. Only a plan not started yet moves, so
    it has no past days to pin (pinRests). */
export function startToday(run, now) {
  const st = runStatus(run, now);
  if (!st.notStarted) return run;
  const key = todayKey(now);
  const moved = { ...run, start: key, updated: now.getTime() };
  const days = totalDays(run);
  const todayN = /** @type {number} */ (dayNum(key));
  const first = isReadingDay(moved, todayN) ? todayN : nthReadingDay(moved, todayN, 0);
  return { ...moved, target: dateOf(nthReadingDay(moved, first, days - 1)) };
}

/**
 * "I didn't read that": the rest days pinned on and after its date are judged again, as if it had never been read.
 * @param {PlanRun} run @param {string} k @param {Date} now
 */
export function untickItem(run, k, now) {
  if (!(k in (run.ticks || {}))) return run;
  const ticks = { ...(run.ticks || {}) };
  const was = ticks[k];
  delete ticks[k];
  const next = { ...run, ticks, updated: now.getTime() };
  if (next.status === 'finished') { next.status = next.stopped ? 'stopped' : next.paused ? 'paused' : 'running'; delete next.finished; }
  return unpinFrom(next, [was]);
}

/**
 * A read taken back, or dated in the past, changes what the card said from that date on: the pins from the earliest
 * such date go, and those days are judged anew. The field is never deleted ({ until, ranges: [] }), for mergePlanStore
 * takes a copy without it for one that never had it. @param {PlanRun} run
 * @param {(string | undefined)[]} dates @returns {PlanRun}
 */
export function unpinFrom(run, dates) {
  const r = run.rested, from = dates.filter(Boolean).sort()[0];
  if (!r || !from || from >= r.until) return run;
  // The days off and paused days a change of days pinned (`off`) do not depend on any read: kept whole.
  return { ...run, rested: { until: from, ranges: toRanges([...pinnedDates(r)].filter((d) => d < from).sort()), ...(r.off ? { off: r.off } : {}) } };
}

/** Pause from today. */
export function pauseRun(run, now) {
  if (run.paused) return run;
  return { ...run, status: 'paused', paused: todayKey(now), updated: now.getTime() };
}

/** The pause gets its end, and the target moves by the reading days it covered, none of them before the start. */
function resumeRunRaw(run, now) {
  if (!run.paused) return run;
  const startN = dayNum(run.start);
  const pausedN = /** @type {number} */ (dayNum(run.paused));
  const a = startN != null && startN > pausedN ? startN : pausedN, b = /** @type {number} */ (dayNum(todayKey(now))) - 1;
  const base = { ...run, paused: undefined, status: /** @type {'running'} */ ('running') };
  delete base.paused;
  if (b < a) return { ...base, updated: now.getTime() };
  const lost = readingDaysBetween(base, a, b);
  const targetN = dayNum(run.target);
  const pauses = (run.pauses || []).concat([[dateOf(a), dateOf(b)]]);
  const next = { ...base, pauses, updated: now.getTime() };
  if (targetN == null || lost === 0) return next;
  return { ...next, target: dateOf(nthReadingDay(next, targetN + 1, lost - 1)) };
}

/** Tick one item read on `dateKey` (a no-op if it is not in the run or already ticked). @param {PlanRun} run @param {string} k */
export function tickItem(run, k, dateKey, at) {
  if (k in (run.ticks || {})) return run;
  if (!run.tracks.some((t) => t.items.some((it) => it.k === k))) return run;
  const next = { ...run, ticks: { ...(run.ticks || {}), [k]: dateKey }, updated: at };
  return finishIfDone(next, dateKey);
}

/** Mark day d done (every item ticked today) or not done (its ticks removed). */
export function markDay(run, d, done, now) {
  const key = todayKey(now);
  const ticks = { ...(run.ticks || {}) };
  /** @type {string[]} */ const taken = [];
  for (const it of dayItems(run, d)) {
    if (done) { if (!(it.k in ticks)) ticks[it.k] = key; } else { if (ticks[it.k]) taken.push(ticks[it.k]); delete ticks[it.k]; }
  }
  const next = { ...run, ticks, updated: now.getTime() };
  if (!done && next.status === 'finished') { next.status = 'running'; delete next.finished; }
  return done ? finishIfDone(next, key) : unpinFrom(next, taken);
}

/**
 * Read on `dateKey` (in print, say): the next unfinished day is ticked with that date.
 * @param {PlanRun} run @param {string} dateKey @param {Date} now
 */
export function markOn(run, dateKey, now) {
  const st = runStatus(run, now);
  if (st.finished) return run;
  const ticks = { ...(run.ticks || {}) };
  for (const it of dayItems(run, st.day)) if (!(it.k in ticks)) ticks[it.k] = dateKey;
  return finishIfDone(unpinFrom({ ...run, ticks, updated: now.getTime() }, [dateKey]), todayKey(now));
}

/**
 * With every day read a run is finished, on the day of its latest reading, not before `dateKey` and not in the future.
 * A stopped one too. `seen: false` until its finish page was opened.
 */
export function finishIfDone(run, dateKey) {
  if (run.status === 'finished') return run;
  // Every reading stands on a day, so this needs no cut (and bundle-b, where the store ticks, holds none).
  const ticks = run.ticks || {};
  if (!run.tracks.every((t) => t.items.every((it) => it.k in ticks))) return run;
  const saved = todayKey(new Date(run.updated || 0));
  return { ...run, status: 'finished', finished: Object.values(ticks).reduce((a, b) => (b > a && b <= saved ? b : a), dateKey), seen: false };
}

// ── start where I am (n354b, hub call 2026-10-23) ────────────────────────

/**
 * The letter a plan could start at instead of its first: the first one in its own order not marked as read, with the
 * preface right before it. A preface passed over does not count. Null when none is read, when that is the first anyway,
 * or when all are. Bible chapters (items without a title) never count.
 * @param {PlanTrack[]} tracks @param {(bid: string, cid: string) => boolean} isRead
 * @returns {{ k: string, t: string, skipped: number } | null}  skipped: the earlier readings it leaves out (plans2 says so)
 */
export function resumeAt(tracks, isRead) {
  const letters = tracks.flatMap((tr) => (tr && Array.isArray(tr.items) ? tr.items : [])).filter((it) => it.t);
  const read = (/** @type {PlanItem} */ it) => { const i = it.k.lastIndexOf(':'); return !!isRead(it.k.slice(0, i), it.k.slice(i + 1)); };
  let at = letters.findIndex((it) => !it.p && !read(it));
  while (at > 0 && letters[at - 1].p && !read(letters[at - 1])) at--;
  if (at <= 0) return null;
  return { k: letters[at].k, t: String(letters[at].t), skipped: at };
}

/**
 * Without the letters before `k` in the track that holds it.
 * @param {PlanTrack[]} tracks @param {string} k @returns {PlanTrack[]}
 */
export function startFrom(tracks, k) {
  return tracks.map((tr) => {
    const i = tr.items.findIndex((it) => it.k === k);
    return i > 0 ? { ...tr, items: tr.items.slice(i) } : tr;
  });
}

/** catchUp, keeping the past rest days as they were (pinRests). @type {typeof catchUpRaw} */
export const catchUp = (run, now) => pinRests(run, catchUpRaw(run, now), now);

/** spreadOut, keeping the past rest days as they were (pinRests). @type {typeof spreadOutRaw} */
export const spreadOut = (run, now) => pinRests(run, spreadOutRaw(run, now), now);

/** changePace, keeping the past rest days as they were (pinRests). @type {typeof changePaceRaw} */
export const changePace = (run, pace, now, keepDays) => pinRests(run, changePaceRaw(run, pace, now, keepDays), now);

/** changeWeekdays, keeping the past rest days as they were (pinRests). @type {typeof changeWeekdaysRaw} */
export const changeWeekdays = (run, weekdays, now) => pinRests(run, changeWeekdaysRaw(run, weekdays, now), now);


/** resumeRun, keeping the past rest days as they were (pinRests). @type {typeof resumeRunRaw} */
export const resumeRun = (run, now) => pinRests(run, resumeRunRaw(run, now), now);
