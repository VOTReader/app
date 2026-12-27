/* ═══════════════════════════════════════════════════════════════════════
   plan-edit — a plan that reads something else from here on
   ═══════════════════════════════════════════════════════════════════════
   Two things change what a running plan reads: its reader ("What you
   read"), and a new letter in a collection the plan reads whole. Both keep
   every day already read exactly as it was, with its readings, its number
   and its dates, and lay out again only what is left (withTail). The plan
   stays the same plan: same id, same checks, same start.

   (Until 12-22 a changed plan was stopped and a second one started, so the
   list of plans filled with stopped copies; and a new letter joined no plan
   at all.)

   Pure. Bundle-d.
   ═══════════════════════════════════════════════════════════════════════ */

import { WORDS_PER_MIN, runStatus, planDays, dayItems, totalDays, remainingFrom, itemsWords, changePace, changeWeekdays, todayKey, finishIfDone } from '../data/plan-engine.js';
import { collectionItems, wholeCollections, testaments } from '../data/plan-catalog.js';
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

/**
 * The plan with other contents from the first unread day on, at the pace it has: a finish date stays (oneEachDay), any other pace
 * keeps its words a day. What it has read is never asked for again; a check outside the new contents is kept in the run
 * (the reader's record), it just belongs to no day.
 * @param {PlanRun} run @param {{ name?: string, tracks: PlanTrack[], share?: 'side' | 'serial', whole?: string[] }} spec @param {Date} now @returns {PlanRun}
 */
export function changeContents(run, spec, now) {
  const st = runStatus(run, now), day = Math.min(st.day, st.total);
  const read = new Set();
  for (let d = 0; d < day; d++) for (const it of dayItems(run, d)) read.add(it.k);
  // A plan that reads the Old and the New Testament side by side goes on so.
  const both = run.tracks.filter((t) => t.kind === 'bible').length > 1;
  let tail = spec.tracks.flatMap((t) => (both && t.kind === 'bible' ? testaments(t.items) : t)).map((t) => ({ ...t, items: t.items.filter((it) => !read.has(it.k)) }));
  if (spec.share === 'serial' && tail.length > 1) tail = [{ kind: 'mixed', by: 'words', items: tail.flatMap((t) => t.items) }];
  if (tail.length > 1 && tail.some((t) => !t.items.length)) tail = tail.filter((t) => t.items.length);
  if (!tail.length) tail = [{ kind: 'mixed', by: 'words', items: [] }];
  // So many minutes a day are what he set, whatever the days come to now (one long reading is a day of its own).
  const set = run.pace && run.pace.mode === 'minutes' ? Number(run.pace.n) * WORDS_PER_MIN : 0;
  const left = itemsWords(tail.flatMap((t) => t.items)), n = tail.reduce((a, t) => a + t.items.length, 0);
  // Rounded, the two are often a day apart: then what it has stays, or a book put in and taken out again would move its finish.
  const own = Math.round(left / wordsADay(run, st.day)), asked = set ? Math.ceil(left / set) : own;
  const days = Math.min(Math.max(1, Math.abs(asked - own) > 1 ? asked : own), Math.max(1, n));
  const next = { ...withTail(run, day, tail, days, now), share: spec.share || 'side', plan: 'custom', whole: spec.whole || [], ...(spec.name ? { name: spec.name } : {}) };
  if (!n) return finishIfDone(next, run.start);   // every reading left was already read
  // Today's readings that are read already may be a day by themselves: it is behind him, and no day of what is left.
  return repace(next, Math.max(1, totalDays(next) - runStatus(next, now).day), now);
}

/** The words a day the plan has now, over what is left (over all of it once nothing is). @param {PlanRun} run @param {number} day */
function wordsADay(run, day) {
  const cut = planDays(run), of = (/** @type {number} */ a) => { let w = 0; for (let d = a; d < cut.length; d++) w += itemsWords(dayItems(run, d)); return w / Math.max(1, cut.length - a); };
  return Math.max(1, day < cut.length ? of(day) : of(0));
}

/** The planned finish worked out again: a finish date is kept, any other pace keeps the days it was given. @param {PlanRun} run @param {number} days @param {Date} now */
function repace(run, days, now) {
  const pace = run.pace || { mode: /** @type {'days'} */ ('days'), n: days };
  const by = pace.mode === 'by' ? oneEachDay(changePace(run, pace, now), now) : run;
  return by !== run ? by : changePace(run, pace.mode === 'by' ? { mode: 'days', n: days } : pace, now, days);
}

/**
 * A plan with a finish date further off than one reading a day: one a day, and done before it. The date stays in the plan, which goes by it again
 * when there is more to read or fewer days to read on. @param {PlanRun} run @param {Date} now
 */
function oneEachDay(run, now) {
  const st = runStatus(run, now);
  let left = 0;
  for (let d = st.day; d < st.total; d++) left += dayItems(run, d).length;
  return run.pace && run.pace.mode === 'by' && left && st.total - st.day > left ? changePace(run, run.pace, now, left) : run;
}

/**
 * Other days of the week to read on. A day gone by stays what it was: with Saturdays on from now, the ones that were off were not missed. The engine
 * keeps that for a plan with a record of its days off (`rested`), and here every plan gets one. @param {PlanRun} run @param {boolean[]} weekdays @param {Date} now
 */
export function changeDays(run, weekdays, now) {
  return oneEachDay(changeWeekdays(run.rested || run.start >= todayKey(now) ? run : { ...run, rested: { until: run.start, ranges: [] } }, weekdays, now), now);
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
  const gone = (/** @type {PlanItem} */ it) => !!it.t && !(it.k in (run.ticks || {})) && indexOfPlace(placeOfKey(it.k)) < 0;
  if (!fresh.length && !run.tracks.some((t) => t.items.some(gone))) return run;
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

/** The planned finish of a plan whose days ahead changed. A finish date is not touched: settle keeps it. @param {PlanRun} run @param {Date} now */
function retarget(run, now) { return run.pace && run.pace.mode === 'by' ? run : { ...run, target: runStatus(run, now).projected }; }
