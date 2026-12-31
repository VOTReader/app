/* ═══════════════════════════════════════════════════════════════════════
   plan-set — a plan as its reader sets it, and the plan that makes
   ═══════════════════════════════════════════════════════════════════════
   The pages under Change and New hold a PlanSet: the parts in their order,
   how much a day or a finish date, each weekday, the breaks, the name. It is
   small, so the tab can keep it while he is away (utils/plan-nav.js), and
   nothing of the plan moves before Save.

   settingsOf(run) reads it off a plan, whatever version made it; withSet
   gives the plan with it, and only what differs is touched: a plan saved
   with nothing changed is the same plan. What has been read stays on its
   days with its dates; what is left is laid out anew (data/plan-lay.js).

   Pure. Bundle-d.
   ═══════════════════════════════════════════════════════════════════════ */

import {
  WORDS_PER_MIN, dayNum, dateOf, todayKey, isReadingDay, runStatus, planDays, remainingFrom, minutesFor, newRun, finishIfDone, pinRests, tickedOn,
  itemsWords, nthReadingDay, weekdayOf,
} from '../data/plan-engine.js';
import { layOut, packDays, freed, frozen, wordsADay, byCount, dayCount, endOf } from '../data/plan-lay.js';
import { PLAN_KINDS, countChoice, runName, wholeCollections, collectionItems } from '../data/plan-catalog.js';
import { pickItems, listOf, picksName, picksOfRun, picksWhole } from '../data/plan-builder.js';
import { partsOf } from '../data/plan-shelves.js';
import { told, aimRun, unitOf, count, fullDate, readingsLabel } from './plan-now.js';

/** @typedef {import('../data/plan-engine.js').PlanRun} PlanRun */
/** @typedef {import('../data/plan-engine.js').PlanTrack} PlanTrack */
/** @typedef {import('../data/plan-engine.js').PlanItem} PlanItem */
/** @typedef {import('../data/plan-builder.js').Pick} Pick */
/**
 * @typedef {{ name: string, of?: number, picks?: Pick[], n: number, at: number | null }} SetPart
 *   of: which part of the plan it is; picks: what a part put in just now reads; n: how many a day, in a plan of so many readings;
 *   at: where he put his place, the number of the next reading (null: where it is)
 * @typedef {{ name: string, parts: SetPart[], order: 'side' | 'serial', pace: { mode: 'items' | 'minutes' | 'by', n: number, date: string },
 *   week: number[], breaks: string[][], start: string, anywhere: boolean, audio: boolean, remind: string }} PlanSet
 *   pace.n: readings a day of all parts one by one, or minutes; start: a new plan's first date, '' for today
 */

const sum = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);
const today = (/** @type {Date} */ now) => /** @type {number} */ (dayNum(todayKey(now)));
const EVERY = [1, 1, 1, 1, 1, 1, 1];

/** What some readings are, taken together, by what they call themselves. @param {PlanItem[]} items */
export const partName = (items) => picksName(picksOfRun(/** @type {any} */ ({ tracks: [{ items }] })));

/** @type {Map<string, PlanItem[]>} */
const _picked = new Map();
/** What a part reads, in its order. @param {SetPart} part @param {PlanRun | null} run the plan being changed @returns {PlanItem[]} */
export function partItems(part, run) {
  if (part.of != null && run) return run.tracks[part.of].items;
  const key = JSON.stringify(part.picks), hit = _picked.get(key);
  if (hit) return hit;
  const items = (part.picks || []).flatMap(pickItems);
  if (_picked.size > 40) _picked.clear();
  _picked.set(key, items);
  return items;
}

/** The number of the next reading of a part: the first not read. @param {SetPart} part @param {PlanRun | null} run */
export function placeIn(part, run) {
  if (part.at != null) return part.at;
  const items = partItems(part, run), ticks = (run && part.of != null && run.ticks) || {}, i = items.findIndex((it) => !(it.k in ticks));
  return i < 0 ? items.length : i;
}

// ── a plan's settings ────────────────────────────────────────────────────

/** @param {PlanRun} run @param {Date} now @returns {PlanSet} */
export function settingsOf(run, now) {
  const st = runStatus(told(run, now), now), day = Math.min(st.day, st.total - 1), days = Math.max(1, st.total - day), at = remainingFrom(run, day);
  const live = run.tracks.flatMap((t, i) => (t.gone ? [] : [i])), pace = run.pace || { mode: 'days' };
  const each = (/** @type {number} */ i) => Number(run.tracks[i].n) || Math.max(1, Math.round((run.tracks[i].items.length - at[i]) / days));
  const items = pace.mode === 'items' && (byCount(run) || live.length === 1), n = Math.max(1, Math.floor(Number(pace.n) || 1)), by = pace.mode === 'by' && pace.date;
  const week = Array.isArray(run.weekdays) && run.weekdays.length === 7 && run.weekdays.some(Boolean) ? run.weekdays.map((on, i) => (on ? (run.week && Number(run.week[i])) || 1 : 0)) : EVERY;
  return {
    name: runName(run), order: run.share === 'serial' ? 'serial' : 'side',
    parts: live.map((i) => ({ name: run.tracks[i].name || partName(run.tracks[i].items), of: i, n: items && live.length === 1 ? n : each(i), at: null })),
    pace: { mode: items ? 'items' : by ? 'by' : 'minutes', n: items ? (run.share === 'serial' || live.length === 1 ? n : dayCount(run)) : pace.mode === 'minutes' ? n : minutesFor(wordsADay(run, day)), date: by || '' },
    week, breaks: (run.pauses || []).filter((p) => p && p[1] >= todayKey(now)).map((p) => [p[0], p[1]]), start: '',
    anywhere: run.countAnywhere !== false, audio: run.autoAudio !== false, remind: run.remind || '',
  };
}

/** A new plan, nothing in it yet. @returns {PlanSet} */
export const newSet = () => ({ name: '', parts: [], order: 'side', pace: { mode: 'items', n: 3, date: '' }, week: EVERY.slice(), breaks: [], start: '', anywhere: false, audio: true, remind: '' });

/** A new plan of a ready-made kind (a link's, utils/plan-link.js), at that pace or the kind's own; so many days are an end date. @param {string} id @param {{ mode: string, n?: number } | null} pace @param {Date} now @returns {PlanSet | null} */
export function setOfKind(id, pace, now) {
  const kind = PLAN_KINDS.find((k) => k.id === id);
  if (!kind) return null;
  const tracks = kind.tracks(), parts = tracks.flatMap((t) => partsOf(picksOfRun(/** @type {any} */ ({ tracks: [t] })))), at = pace || kind.pace, n = Math.max(1, Number(at.n) || 1);
  return { ...newSet(), name: kind.name, parts, order: parts.length > 1 && tracks.length === 1 ? 'serial' : 'side',
    pace: at.mode === 'minutes' ? { mode: 'minutes', n, date: '' } : { mode: 'by', n: 1, date: dateOf(today(now) + Math.min(n, sum(tracks.map((t) => t.items.length))) - 1) } };
}

/** The set for another way to say how much a day, beginning where the plan stands. @param {PlanSet} set @param {'items' | 'minutes' | 'by'} mode @param {PlanRun} as the plan `set` makes @param {Date} now @returns {PlanSet} */
export function paceBy(set, mode, as, now) {
  if (mode === set.pace.mode) return set;
  const st = runStatus(told(as, now), now), day = Math.min(st.day, st.total - 1), days = Math.max(1, st.total - day), at = remainingFrom(as, day);
  const live = as.tracks.flatMap((t, i) => (t.gone ? [] : [i])), n = live.map((i) => Math.max(1, Math.round((as.tracks[i].items.length - at[i]) / days)));
  if (mode === 'items') return { ...set, parts: set.parts.map((p, i) => ({ ...p, n: n[i] || p.n })), pace: { mode, n: Math.max(1, Math.round(sum(live.map((i) => as.tracks[i].items.length - at[i])) / days)), date: '' } };
  return { ...set, pace: { mode, n: minutesFor(wordsADay(as, day)), date: mode === 'by' ? endOf(as, now) : '' } };
}

// ── settings in words ────────────────────────────────────────────────────

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** What all parts are called together, one of them. @param {PlanSet} set @param {PlanRun | null} run */
export const unitOfSet = (set, run) => unitOf(set.parts.flatMap((p) => partItems(p, run)));
/** "4 chapters a day", "3 chapters and 1 letter a day", "10 minutes a day", "By Apr 13, 2027". @param {PlanSet} set @param {PlanRun | null} run */
export function paceSaid(set, run) {
  if (set.pace.mode === 'by') return 'By ' + fullDate(set.pace.date);
  if (set.pace.mode === 'minutes') return count(set.pace.n, 'minute') + ' a day';
  if (set.order === 'serial') return count(set.pace.n, unitOfSet(set, run)) + ' a day';
  /** @type {Map<string, number>} */ const by = new Map();
  for (const p of set.parts) { const u = unitOf(partItems(p, run)); by.set(u, (by.get(u) || 0) + p.n); }
  return listOf([...by].map(([u, n]) => count(n, u))) + ' a day';
}
/** "Every day", "Sun to Fri", "Mon, Wed". @param {number[]} week */
export function weekSaid(week) {
  const on = week.flatMap((w, i) => (w > 0 ? [i] : [])), a = on[0], z = on[on.length - 1];
  return on.length === 7 ? 'Every day' : on.length > 2 && z - a === on.length - 1 ? DAYS[a] + ' to ' + DAYS[z] : on.map((i) => DAYS[i]).join(', ') || 'None';
}
/** Where the reader is, by the next reading of each part; one by one, of the part he is in. @param {PlanSet} set @param {PlanRun | null} run */
export function placeSaid(set, run) {
  const left = set.parts.flatMap((p) => { const it = partItems(p, run)[placeIn(p, run)]; return it ? [readingsLabel([it])] : []; }), said = set.order === 'serial' ? left.slice(0, 1) : left;
  return said.length > 2 ? said.length + ' places' : said.join(', ');
}
/** "Jan 3 to Jan 9". @param {string[]} b */
export const breakSaid = (b) => fullDate(b[0]).split(',')[0] + (b[0] === b[1] ? '' : ' to ' + fullDate(b[1]).split(',')[0]);

// ── the plan a set makes ─────────────────────────────────────────────────

/** The set's pace as the run keeps it, and what goes with it. @param {PlanSet} set @returns {import('../data/plan-engine.js').PlanPace} */
const paceOf = ({ pace, parts, order }) => (pace.mode === 'by' ? { mode: 'by', date: pace.date } : { mode: pace.mode, n: pace.mode === 'items' && order === 'side' ? sum(parts.map((p) => p.n)) : pace.n });
/** @param {PlanTrack} t @param {PlanSet} set @param {number} n @returns {PlanTrack} */
const cutBy = (t, set, n) => { const { n: _was, ...rest } = t; return set.pace.mode === 'items' ? { ...rest, by: 'count', n: n || 1 } : { ...rest, by: 'words' }; };
const weekOf = (/** @type {number[]} */ week) => ({ weekdays: week.map((w) => w > 0), week: week.slice() });
/** A break that has begun, taken away: the days of it that are over were days off all the same. @param {PlanRun} run @param {PlanSet} set @param {Date} now */
function pausesOf(run, set, now) {
  const key = todayKey(now), was = (run.pauses || []).filter(Boolean);
  const over = was.flatMap((p) => (p[1] < key ? [p] : p[0] < key && !set.breaks.some((b) => b[0] === p[0]) ? [[p[0], dateOf(today(now) - 1)]] : []));
  return [...over, ...set.breaks.map((b) => [b[0], b[1]])].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** The kind of a part's readings, as the older pages know them. @param {PlanItem[]} items */
const kindOf = (items) => (items.every((it) => !it.t) ? 'bible' : items.some((it) => !it.t) ? 'mixed' : 'letters');

/** The ready-made plan these parts are, or 'custom': one can be shared by its link. @param {PlanTrack[]} tracks @param {string} share */
function kindOfPlan(tracks, share) {
  const n = sum(tracks.map((t) => t.items.length)), keys = (/** @type {PlanTrack[]} */ ts) => ts.map((t) => t.items.map((it) => it.k).join()).join(share === 'side' && ts.length > 1 ? '|' : ',');
  const same = PLAN_KINDS.find((k) => { const ts = k.tracks(); return sum(ts.map((t) => t.items.length)) === n && keys(ts) === keys(tracks); });
  return same ? same.id : 'custom';
}

/** A plan that is not started yet. @param {PlanSet} set @param {Date} now @param {boolean} [later] kept for later: it begins when it is started
 *  @param {PlanRun | null} [of] the plan whose parts these are @returns {PlanRun | null} */
export function planOfSet(set, now, later = false, of = null) {
  const parts = set.parts.filter((p) => partItems(p, of).length);
  if (!parts.length) return null;
  const tracks = parts.map((p) => cutBy({ kind: kindOf(partItems(p, of)), by: 'words', items: partItems(p, of), name: p.name }, set, p.n));
  const base = newRun({ plan: kindOfPlan(tracks, set.order), name: set.name.trim() || parts.map((p) => p.name).join(', '), tracks, pace: paceOf(set), startOn: set.start }, now);
  const { segs: _segs, ...rest } = base, pos = parts.map((p) => Math.min(placeIn(p, of), partItems(p, of).length));
  /** @type {Record<string, string>} */ const ticks = {};
  tracks.forEach((t, i) => { for (const it of t.items.slice(0, pos[i])) ticks[it.k] = ''; });
  let run = /** @type {PlanRun} */ ({ ...rest, segs: [], share: set.order, ...weekOf(set.week), pauses: set.breaks.map((b) => b.slice()), ticks, whole: parts.flatMap((p) => picksWhole(p.picks || [])), ...countChoice(set.anywhere, now), aimed: 1 });
  if (!set.audio) run.autoAudio = false;
  run = layOut(run, now, { day: 0, date: /** @type {number} */ (dayNum(run.start)), pos, per: set.pace.mode === 'minutes' ? set.pace.n * WORDS_PER_MIN : 0, up: true });
  if (set.pace.mode === 'by') run.pace = { .../** @type {any} */ (run.pace), words: Math.round((run.laid && run.laid.per) || 0) };
  run.target = set.pace.mode === 'by' ? set.pace.date : endOf(run, now);
  return later ? { ...run, status: 'paused', paused: todayKey(now) } : run;
}

/** The plan with the finish it is measured by: `behind` reading days before the one it comes to. A finish date its reader set is that
 *  finish. @param {PlanRun} run @param {number} behind @param {Date} now @returns {PlanRun} */
export function aimed(run, behind, now) {
  if (run.pace && run.pace.mode === 'by' && run.pace.date) return { ...run, target: run.pace.date, aimed: 1 };
  const as = /** @type {PlanRun} */ ({ ...run, paused: undefined });
  let n = /** @type {number} */ (dayNum(endOf(told(run, now), now)));
  for (let k = behind; k > 0; k--) { n--; while (!isReadingDay(as, n) && n > today(now) - 4000) n--; }
  return { ...run, target: dateOf(n), aimed: 1 };
}

/** The first date what is left can be read on: today, or the day after one that is done. @param {PlanRun} as told @param {Date} now @param {Record<string, string>} ticks */
function firstDate(as, now, ticks) {
  const st = runStatus(as, now), read = tickedOn(ticks, today(now));
  if (st.notStarted) return /** @type {number} */ (dayNum(as.start));
  return today(now) + (st.doneToday && as.tracks.some((t) => t.items.some(read)) ? 1 : 0);
}

/**
 * The plan with these settings; the same plan when they are the ones it has.
 * @param {PlanRun} given @param {PlanSet} set @param {Date} now @returns {PlanRun}
 */
export function withSet(given, set, now) {
  const was = settingsOf(given, now), same = (/** @type {(keyof PlanSet)[]} */ ...ks) => ks.every((k) => JSON.stringify(was[k]) === JSON.stringify(set[k]));
  if (same('name', 'parts', 'order', 'pace', 'week', 'breaks', 'anywhere', 'audio', 'remind')) return given;
  let run = { ...given };
  if (!same('name') && set.name.trim()) run.name = set.name.trim();
  if (!same('anywhere')) { delete run.countFrom; Object.assign(run, countChoice(set.anywhere, now)); }
  if (!same('audio')) { if (set.audio) delete run.autoAudio; else run.autoAudio = false; }
  if (!same('remind')) { if (set.remind) run.remind = set.remind; else delete run.remind; }
  if (!same('parts', 'order', 'pace', 'week', 'breaks')) run = laidBy(aimRun(run, now), was, set, now);
  return { ...run, updated: now.getTime() };
}

/**
 * How long a plan by words is once it reads other things at the same pace: the days it has, and as many more or fewer as what came or went
 * takes. Counted anew from all that is left, a book put in and taken out again could move the finish by a day.
 * @param {PlanRun} as told @param {number} day @param {number} date the first there is to read on @param {PlanTrack[]} tracks what it reads now
 * @param {number[]} pos @param {number} usual the words a day it has @param {Date} now
 * @returns {{ per: number, aim?: number, up?: boolean } | null} null: it goes by count or a date, or its days were not all alike by the week
 */
function daysKept(as, day, date, tracks, pos, usual, now) {
  const mode = as.pace && as.pace.mode, key = todayKey(now), left = (/** @type {PlanTrack[]} */ ts, /** @type {number[]} */ at) => itemsWords(ts.flatMap((t, i) => t.items.slice(at[i])));
  if (mode === 'items' || mode === 'by' || (as.more || []).some((m) => m.until >= key) || Object.entries(as.dates || {}).some(([k, n]) => n > 0 && k >= key)) return null;
  const per = mode === 'minutes' ? Math.max(1, Number(/** @type {any} */ (as.pace).n) || 1) * WORDS_PER_MIN : usual, live = { ...as, paused: undefined };
  let days = 0;
  for (let i = planDays(as).length - day, n = date; i > 0; i--, n++) { n = nthReadingDay(live, n, 0); days += (as.week && Number(as.week[weekdayOf(n)])) || 1; }
  const words = left(tracks, pos), aim = days * per + words - left(as.tracks, remainingFrom(as, day));
  // Far from what the pace asks (one long reading is a day of its own), the pace decides.
  return Math.abs(aim - words) > 2 * per ? { per, up: mode === 'minutes' } : { per, aim };
}

/** @param {PlanRun} run @param {PlanSet} was @param {PlanSet} set @param {Date} now @returns {PlanRun} */
function laidBy(run, was, set, now) {
  const as = told(run, now), st = runStatus(as, now), day = Math.min(st.day, st.total), differs = (/** @type {keyof PlanSet} */ k) => JSON.stringify(was[k]) !== JSON.stringify(set[k]);
  const next = differs('parts') || differs('order') ? withParts(as, set, day) : { run: frozen(as, day), day, pos: remainingFrom(as, day), gone: null };
  let out = /** @type {PlanRun} */ ({ ...next.run, share: set.order });
  // A plan of so many days or minutes goes on so, until its reader says how much.
  if (differs('pace') || set.pace.mode === 'items') out.pace = paceOf(set);
  out.tracks = out.tracks.map((t, i) => (t.gone ? t : cutBy(t, set, next.gone ? Number(t.n) : (set.parts.find((p) => p.of === i) || { n: 1 }).n)));
  if (differs('week')) out = { ...out, ...weekOf(set.week) };
  if (differs('breaks')) out.pauses = pausesOf(run, set, now);
  delete out.more;
  // Read on into tomorrow's: told() put those checks aside, and they are his.
  const { gone } = next;
  const aside = (/** @type {PlanRun} */ r) => ({ ...r, ticks: { ...Object.fromEntries(Object.entries(run.ticks || {}).filter(([k]) => !(k in (as.ticks || {})) && !(gone && gone.has(k)))), ...r.ticks } });
  if (out.tracks.every((t, i) => next.pos[i] >= t.items.length)) return finishIfDone(aside({ ...out, updated: now.getTime() }), run.start);
  const on = run.week ? run.week.filter((w) => w > 0) : [], usual = (run.laid && run.laid.per) || wordsADay(run, day) / (on.length ? sum(on) / on.length : 1);
  const paced = differs('pace'), date = firstDate(as, now, out.ticks), kept = paced || differs('week') ? null : daysKept(as, day, date, out.tracks, next.pos, usual, now);
  // Its finish date is out of reach, and he has not set another: what it reads or when is another, not how much.
  const past = !paced && freed(as, now) !== as ? as.pace : null;
  if (past) out.pace = { mode: 'days' };
  /** @type {{ per: number, up?: boolean, aim?: number }} */ const o = kept || { per: set.pace.mode === 'minutes' && paced ? set.pace.n * WORDS_PER_MIN : usual, up: paced };
  out = layOut(out, now, { day: next.day, pos: next.pos, date, ...o });
  // The first day laid is one read before today: the next is the first, or the plan would be done a day sooner.
  const at = runStatus(out, now);
  if (at.day > next.day && !at.doneToday && !at.finished && !st.doneToday) out = layOut(out, now, { date, ...o, aim: o.aim && o.aim - o.per * (at.day - next.day) });
  if (past) out.pace = past;
  else if (out.pace && out.pace.mode === 'by') out.pace = { mode: 'by', date: out.pace.date, words: Math.round((out.laid && out.laid.per) || 0) };
  return pinRests(run, aside(aimed(out, st.behind, now)), now);
}

/**
 * The plan with the set's parts, each day read as it was. A part taken out leaves what was read of it (`gone`), or hands it to one put in
 * that holds it too, so no part asks for what the plan has read already; a place moved on counts what it passes as read, with no date, and one moved back asks for it again.
 * @param {PlanRun} run @param {PlanSet} set @param {number} day @returns {{ run: PlanRun, day: number, pos: number[], gone: Set<string> }} gone: the checks a place moved back takes off
 */
function withParts(run, set, day) {
  const ticks = { ...run.ticks }, at = remainingFrom(run, day), past = planDays(run).slice(0, day).map((d) => d.parts), gone = new Set();
  const left = run.tracks.flatMap((t, i) => (set.parts.some((p) => p.of === i) ? [] : [i]));
  /** @type {{ track: PlanTrack, of: number, pos: number, to: (i: number) => number }[]} */ const out = [];
  // What was read of the parts taken out, day by day: a part put in that holds it goes on from it, and the rest stays as it was read.
  const was = new Map([...past.flatMap((d) => d.filter(([t]) => left.includes(t)).flatMap(([t, a, b]) => run.tracks[t].items.slice(a, b))), ...left.flatMap((i) => run.tracks[i].items)].filter((it) => it.k in ticks).map((it) => [it.k, it]));
  /** @type {Map<string, [typeof out[0], number]>} */ const went = new Map();
  for (const p of set.parts) {
    if (p.of != null) {
      const t = run.tracks[p.of], i = placeIn({ ...p, at: null }, run), pos = p.at == null || p.at === i ? at[p.of] : p.at, moved = p.at != null && p.at !== i;
      if (moved) t.items.forEach((it, j) => { if (j < pos && !(it.k in ticks)) ticks[it.k] = ''; else if (j >= pos && pos < i && it.k in ticks) { delete ticks[it.k]; gone.add(it.k); } });
      out.push({ track: { ...t, name: p.name, n: p.n }, of: p.of, pos, to: moved && pos < i ? (x) => Math.min(x, pos) : (x) => x });
    } else {
      const have = new Set([...run.tracks.flatMap((t, i) => (left.includes(i) ? [] : t.items.map((it) => it.k))), ...was.keys(), ...went.keys()]);
      const all = partItems(p, null), its = new Set(all.map((it) => it.k)), read = [...was.values()].filter((it) => its.has(it.k)), items = all.filter((it) => !have.has(it.k)), pos = all.slice(0, p.at || 0).filter((it) => !have.has(it.k)).length;
      for (const it of items.slice(0, pos)) ticks[it.k] = '';
      if (!items.length) continue;
      const x = { track: { kind: kindOf([...read, ...items]), by: /** @type {'words'} */ ('words'), items: [...read, ...items], name: p.name, n: p.n }, of: -1, pos: read.length + pos, to: () => 0 };
      read.forEach((it, j) => { was.delete(it.k); went.set(it.k, [x, j]); });
      out.push(x);
    }
  }
  for (const i of left) {
    const t = run.tracks[i], items = t.items.filter((it) => was.has(it.k));
    if (!items.length) continue;
    const x = { track: { ...t, items, gone: /** @type {1} */ (1) }, of: i, pos: items.length, to: () => 0 }, next = out.findIndex((y) => y.of > i);
    items.forEach((it, j) => went.set(it.k, [x, j]));
    out.splice(next < 0 ? out.length : next, 0, x);   // where it stood, so a day that was read lists it where it did
  }
  const where = new Map(out.map((x, i) => [x.of, i]));
  const days = past.map((parts) => {
    /** @type {number[][]} */ const day = [], put = (/** @type {number} */ t, /** @type {number} */ a, /** @type {number} */ b) => { const has = day.find((d) => d[0] === t); if (has) { has[1] = Math.min(has[1], a); has[2] = Math.max(has[2], b); } else if (b > a) day.push([t, a, b]); };
    for (const [t, a, b] of parts) {
      const i = where.get(t);
      if (left.includes(t)) for (const it of run.tracks[t].items.slice(a, b)) { const to = went.get(it.k); if (to) put(out.indexOf(to[0]), to[1], to[1] + 1); }
      else if (i != null) put(i, out[i].to(a), out[i].to(b));
    }
    return day;
  }).filter((d) => d.length);
  const tracks = out.map((x) => x.track), whole = [...new Set([...wholeCollections(run).filter((v) => { const has = new Set(collectionItems(v).map((it) => it.k)); return out.some((x) => !x.track.gone && x.of >= 0 && x.track.items.some((it) => has.has(it.k))); }), ...set.parts.flatMap((p) => (p.of == null ? picksWhole(p.picks || []) : []))])];
  const same = tracks.length === run.tracks.length && out.every((x, i) => x.of === i && x.track.items === run.tracks[i].items && !x.track.gone);
  return { run: { ...run, tracks, ticks, name: runName(run), segs: packDays(tracks.map((t) => ({ ...t, by: 'words' })), days, 0, tracks.map(() => 0)), ...(same ? {} : { plan: 'custom', whole }) }, day: days.length, pos: out.map((x) => x.pos), gone };
}

/** What a day of the plan holds: how many of each part. @param {PlanRun} run @param {number} day */
export const heldOn = (run, day) => run.tracks.map((_t, t) => sum(((planDays(run)[day] || { parts: [] }).parts).filter((p) => p[0] === t).map((p) => p[2] - p[1])));
