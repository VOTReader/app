/* ═══════════════════════════════════════════════════════════════════════
   plan-now — a reading plan as its reader sees it today
   ═══════════════════════════════════════════════════════════════════════
   Every plan screen draws from planNow(run, now) and says its words, so the
   plan's page, Home's row, the list of plans and the end of a day can never
   disagree. The date rules are the engine's (data/plan-engine.js); this
   file decides what they mean to a person, and hides the rest.

   A plan is a place and a pace. What a missed day does (12-22, replacing "3
   days behind", its Catch up sheet and its two buttons):
     WHAT YOU SET STAYS, THE OTHER GIVES WAY.
     - an amount a day is set: a missed day moves the finish;
     - a finish date is set: the days left get a little longer, as long as
       that is under twice the amount it was; past that the amount stays and
       the finish moves (settle, saved by the app once a day).
   The page says it once, on the day the reader comes back, with the other
   way as one link (missedNote). It is gone with the next reading. Nothing
   has to be answered, and nothing piles up.

   A plan nobody has read from yet begins on the day it is first read: a plan
   started at 11 pm is not "behind" in the morning.

   Pure: no React, no storage. Bundle-d.
   ═══════════════════════════════════════════════════════════════════════ */

import {
  runStatus, dayItems, planDays, itemsWords, minutesFor, dayNum, dateOf, todayKey, isReadingDay, missedDates, nthReadingDay, readingDaysBetween,
  schedule, isDayDone, hasEmptyDays, heldDay, changePace, startToday, firstRecutDate, countsAnywhere, itemKinds, finishIfDone, tickedOn,
} from '../data/plan-engine.js';
import { layOut, relay } from '../data/plan-lay.js';
import { bookTitle, bookAt, chapterCount, runName, nounOf } from '../data/plan-catalog.js';
export { nounOf };
import { listOf } from '../data/plan-builder.js';
import { placeOfKey, placeName } from './reading-order.js';
import { chapterName } from './chapter-name.js';
import { MONTHS } from './day-words.js';

/** @typedef {import('../data/plan-engine.js').PlanRun} PlanRun */
/** @typedef {import('../data/plan-engine.js').PlanItem} PlanItem */
/** @typedef {import('../data/plan-engine.js').PlanPace} PlanPace */
/**
 * One reading of a plan. `from` is where a letter stands ("Volume One · Letter 12"), '' for a chapter; `own` the date it
 * was read outside a plan that counts only its own reading.
 * @typedef {{ k: string, name: string, from: string, minutes: number, done: boolean, own: string }} Reading
 */

// ── dates in words ───────────────────────────────────────────────────────

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const parts = (/** @type {string} */ key) => { const n = dayNum(key); if (n == null) return null; const [y, m, d] = key.split('-').map(Number); return { n, y, m: MONTHS[m - 1], d, wd: WEEK[((n + 4) % 7 + 7) % 7] }; };

/** "December 16, 2027"; without the year when it is this year's. @param {string} key @param {Date} now */
export function longDate(key, now) { const p = parts(key); return !p ? '' : p.m + ' ' + p.d + (p.y === now.getFullYear() ? '' : ', ' + p.y); }

/** The same date without its year while it is less than ten months away, for a sentence that is read once. @param {string} key @param {Date} now */
export function nearDate(key, now) { const p = parts(key); return p && p.n - /** @type {number} */ (dayNum(todayKey(now))) < 300 ? p.m + ' ' + p.d : longDate(key, now); }

/** A day in as few letters as say it: "Today", "Tomorrow", "Thursday", then "Dec 29", "Jan 3, 2029". @param {string} key @param {Date} now */
export function dayWord(key, now) {
  const p = parts(key), today = /** @type {number} */ (dayNum(todayKey(now)));
  if (!p) return '';
  const ahead = p.n - today;
  if (ahead === 0) return 'Today';
  if (ahead === 1) return 'Tomorrow';
  if (ahead > 1 && ahead < 7) return p.wd;
  return p.m.slice(0, 3) + ' ' + p.d + (Math.abs(ahead) < 300 ? '' : ', ' + p.y);
}

/** "1 day", "1,189 days", "149 entries". @param {number} n @param {string} one @param {string} [many] */
export const count = (n, one, many = one === 'entry' ? 'entries' : one + 's') => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);

/** How long a plan is, as one would say it: "30 days", "about 7 months", "a year". @param {number} days */
export function lengthText(days) {
  if (days === 365 || days === 366) return 'a year';
  if (days <= 100) return count(days, 'day');
  const months = Math.round(days / 30.4);
  return months === 12 ? 'about a year' : months < 24 ? 'about ' + months + ' months' : 'about ' + Math.round(days / 365) + ' years';
}

/** "Apr 13, 2027", the year always. @param {string} key */
export function fullDate(key) { const p = parts(key); return !p ? '' : p.m.slice(0, 3) + ' ' + p.d + ', ' + p.y; }
/** "Tue, Dec 29"; with its year while that is not at hand. @param {string} key @param {Date} now */
export function weekDate(key, now) { const p = parts(key); return !p ? '' : p.wd.slice(0, 3) + ', ' + p.m.slice(0, 3) + ' ' + p.d + (p.n - /** @type {number} */ (dayNum(todayKey(now))) < 300 ? '' : ', ' + p.y); }
/** "Tuesday, December 29". @param {string} key */
export function dayDate(key) { const p = parts(key); return !p ? '' : p.wd + ', ' + p.m + ' ' + p.d; }

// ── readings in words ────────────────────────────────────────────────────

export const bidOf = (/** @type {PlanItem} */ it) => it.k.slice(0, it.k.lastIndexOf(':'));
export const chOf = (/** @type {PlanItem} */ it) => Number(it.k.slice(it.k.lastIndexOf(':') + 1));

/** What a reading is called on its own page. A page that is gone keeps the name the plan was made with. @param {PlanItem} it */
export function readingName(it) {
  const place = placeOfKey(it.k);
  const n = placeName(place);
  if (place && place.kind === 'garden') return { name: 'Page ' + place.page, from: n.title };
  if (n.title) return { name: n.title, from: place && place.kind === 'letter' ? [n.collection, n.sub].filter(Boolean).join(' · ') : it.t || bidOf(it) === 'matthew' ? n.collection : '' };
  return it.t ? { name: it.t, from: it.s || '' } : { name: chapterName(bookTitle(bidOf(it)) || bidOf(it), chOf(it)), from: '' };
}

/** What some readings are called, one of them: "chapter", "letter"; "reading" for a mix. @param {PlanItem[]} items */
export function unitOf(items) { const titled = items.filter((it) => it.t).length; return !titled ? chapterNoun(items) : titled === items.length ? nounOf(items) : 'reading'; }

/** @param {PlanRun} run @param {PlanItem} it @returns {Reading} */
export const readingOf = (run, it) => ({ k: it.k, ...readingName(it), minutes: minutesFor(Number(it.w) || 1), done: it.k in (run.ticks || {}), own: (run.own || {})[it.k] || '' });

/** Chapters, or psalms when they are nothing else. @param {PlanItem[]} items */
const chapterNoun = (items) => (items.every((it) => bidOf(it) === 'psalms') ? 'psalm' : 'chapter');

/** Chapters as a reader says them: "Genesis 1-4", "Genesis 50 to Exodus 3", "Genesis 50, John 1-2". @param {PlanItem[]} items */
function chaptersLabel(items) {
  /** @type {PlanItem[][]} */ const runs = [];
  for (const it of items) {
    const last = runs.length ? runs[runs.length - 1] : null, prev = last && last[last.length - 1];
    const follows = prev && ((bidOf(prev) === bidOf(it) && chOf(it) === chOf(prev) + 1)
      || (bookAt(bidOf(it)) === bookAt(bidOf(prev)) + 1 && chOf(it) === 1 && chOf(prev) === chapterCount(bidOf(prev))));
    if (follows) /** @type {PlanItem[]} */ (last).push(it); else runs.push([it]);
  }
  const said = runs.map((r) => {
    const a = r[0], z = r[r.length - 1], at = bookTitle(bidOf(a)) || bidOf(a);
    return bidOf(a) !== bidOf(z) ? chapterName(at, chOf(a)) + ' to ' + chapterName(bookTitle(bidOf(z)) || bidOf(z), chOf(z)) : chapterName(at, chOf(a) + (r.length > 1 ? '-' + chOf(z) : ''));
  });
  if (said.length <= 2) return said.join(', ');
  const more = items.length - runs[0].length;
  return said[0] + ' and ' + more.toLocaleString('en-US') + ' more ' + chapterNoun(items) + (more === 1 ? '' : 's');
}

/** A day's readings in one line: "Genesis 1-4", "The Wide Path and 2 more", "Genesis 5 and 2 letters". @param {PlanItem[]} items */
export function readingsLabel(items) {
  const bible = items.filter((it) => !it.t), rest = items.filter((it) => it.t);
  const b = bible.length ? chaptersLabel(bible) : '';
  if (!rest.length) return b;
  // The Garden's pages have numbers for names.
  if (!b && nounOf(rest) === 'page') return 'The Garden, page' + (rest.length > 1 ? 's ' : ' ') + chOf(rest[0]) + (rest.length > 1 ? (chOf(rest[rest.length - 1]) - chOf(rest[0]) === rest.length - 1 ? '-' + chOf(rest[rest.length - 1]) : ' and ' + (rest.length - 1) + ' more') : '');
  if (!b) return readingName(rest[0]).name + (rest.length > 1 ? ' and ' + (rest.length - 1) + ' more' : '');
  return b + ' and ' + (rest.length === 1 && nounOf(rest) !== 'page' ? readingName(rest[0]).name : count(rest.length, nounOf(rest)));
}

/** What some readings come to: "1,189 chapters", "3 chapters and 2 letters", "29 letters and a preface". @param {PlanItem[]} items */
export function amountOf(items) {
  const { chapters, prefaces: p } = itemKinds(items), rest = items.filter((it) => it.t && !it.p);
  return listOf([chapters ? count(chapters, chapterNoun(items.filter((it) => !it.t))) : '', rest.length ? count(rest.length, nounOf(rest)) : '', p ? (p === 1 ? 'a preface' : p + ' prefaces') : ''].filter(Boolean));
}

/** An average day in readings: "about 3 chapters", "a chapter every 2 days", "about 4 readings". @param {PlanItem[]} items @param {number} days */
export function perDay(items, days) {
  const bible = items.filter((it) => !it.t).length, n = items.length / Math.max(1, days);
  const noun = bible === items.length ? chapterNoun(items) : bible ? 'reading' : nounOf(items);
  if (items.length === 1) return '';
  if (n < 0.75) return (noun === 'entry' ? 'an ' : 'a ') + noun + ' every ' + Math.max(2, Math.round(1 / n)) + ' days';
  const r = Math.round(n);
  return (Math.abs(n - r) < 0.01 ? '' : 'about ') + count(r, noun);
}

// ── a missed day ─────────────────────────────────────────────────────────

/** The words a day a finish-date plan was cut at, before keeping its date asked for more. @param {PlanRun} run */
function setWords(run) {
  if (run.pace && Number(run.pace.words) > 0) return Number(run.pace.words);
  const seg = run.segs[run.segs.length - 1];
  const items = run.tracks.flatMap((t, i) => t.items.slice(seg.from[i], seg.to[i]));
  return Math.max(1, itemsWords(items) / Math.max(1, seg.days));
}

/** What is left to read from a day on. @param {PlanRun} run @param {number} day */
const leftOf = (run, day) => { /** @type {PlanItem[]} */ const out = []; for (let d = day; d < planDays(run).length; d++) out.push(...dayItems(run, d)); return out; };
const leftWords = (/** @type {PlanRun} */ run, /** @type {number} */ day) => itemsWords(leftOf(run, day));
/** The days it takes at so many words a day, and no more than there are readings. @param {PlanRun} run @param {number} day @param {number} words */
const daysAt = (run, day, words) => { const left = leftOf(run, day); return Math.max(1, Math.min(left.length, Math.round(itemsWords(left) / words))); };

/** The days left to read until `date`; 0 when what is left would ask for more than twice `words` on each. @param {PlanRun} run @param {string} date @param {number} words @param {Date} now */
function fits(run, date, words, now) {
  const a = dayNum(firstRecutDate(run, now)), b = dayNum(date);
  const days = a == null || b == null || b < a ? 0 : readingDaysBetween(run, a, b);
  return days && leftWords(run, runStatus(run, now).day) / days <= 2 * words ? days : 0;
}

/** Whether what is left still comes to the plan's finish date by days not twice as long as they were. @param {PlanRun} run told @param {Date} now */
export const comesTo = (run, now) => !!run.pace && !!run.pace.date && fits(run, run.pace.date, setWords(run), now) > 0;

/**
 * The plan as it stands this morning: the rule at the top of this file, applied. The same run when nothing gives way.
 * The app saves the result (utils/plan-runs.js), so every reader of the run sees one plan. Running it twice a day
 * changes nothing the second time.
 * @param {PlanRun} run @param {Date} now @returns {PlanRun}
 */
export function settle(run, now) {
  const today = todayKey(now);
  // Its last readings were checked while it was stopped, or in two windows, neither of which saw them all: it is finished.
  const last = lastRead(run);
  let out = /** @type {PlanRun} */ (finishIfDone(run, last && last < today ? last : today));
  if (out !== run || run.status !== 'running' || run.paused) return out;
  if (!Object.keys(run.ticks || {}).length && run.start < today) out = startToday({ ...run, start: dateOf(/** @type {number} */ (dayNum(today)) + 1) }, now);
  if (out.aimed) return steady(out, now);
  const pace = out.pace;
  if (!pace || pace.mode !== 'by' || !pace.date) return out;
  const st = runStatus(out, now);
  if (st.finished || st.notStarted || st.projected <= pace.date) return out;
  const words = setWords(out), said = saidBefore(out, now);
  if (fits(out, pace.date, words, now)) return changePace(out, { ...pace, words, ...said }, now);
  return changePace(out, { mode: 'minutes', n: minutesFor(words), ...said }, now, daysAt(out, st.day, words));
}

/** settle, for a plan laid by its settings (data/plan-lay.js): its finish date kept by longer days while they fit, and each day put
 *  back on its date. What gives way is said as days behind until the reader answers it. @param {PlanRun} run @param {Date} now @returns {PlanRun} */
function steady(run, now) {
  let out = run;
  for (let was = null, i = 0; out !== was && i < 9; i++) { was = out; out = steadied(out, now); }
  return out;
}

/** @param {PlanRun} run @param {Date} now @returns {PlanRun} */
function steadied(run, now) {
  const as = told(run, now), st = runStatus(as, now), by = (run.pace && run.pace.mode === 'by' && run.pace.date) || '';
  if (st.finished || st.notStarted) return run;
  const next = by && st.projected > by && comesTo(as, now) ? layOut({ ...as, target: by }, now) : relay(as, now);
  return next === as || (by && next.target === by && runStatus(next, now).projected > by && st.projected <= runStatus(next, now).projected) ? run : { ...next, ticks: run.ticks };
}

/**
 * The plan with a finish to be behind of: the one its page last named (`aimed`, plan-engine.js). A plan nothing was changed in since
 * 12-28 measured itself anew at each reading, so what it is behind is what was missed since the last one. @param {PlanRun} run @param {Date} now @returns {PlanRun}
 */
export function aimRun(run, now) {
  if (run.aimed || run.status === 'finished') return run;
  const waits = run.paused || (run.status === 'stopped' ? run.stopped : ''), at = waits ? new Date(waits + 'T12:00') : now;
  const as = /** @type {PlanRun} */ ({ ...run, status: 'running', paused: undefined }), st = standing(as, at);
  if (st.finished) return run;
  const by = (run.pace && run.pace.mode === 'by' && run.pace.date) || '', note = missedNote(as, at), { was = '' } = note ? saidBefore(as, at) : {};
  return { ...run, target: st.projected <= by ? by : was && was < st.projected ? was : st.projected, aimed: 1 };
}

/** How many reading days the plan is behind the finish it named; 0 for one that waits. @param {PlanRun} run @param {Date} now */
export const lateOf = (run, now) => (run.status !== 'running' || run.paused ? 0 : standing(aimRun(run, now), now).behind);

/** The date of the last reading made in the plan; '' when none has a date. @param {PlanRun} run */
export const lastRead = (run) => Object.values(run.ticks || {}).reduce((a, b) => (b > a ? b : a), '');
/** The last day before one can be missed: that one, the last of a pause since, or the one before he changed the plan himself. @param {PlanRun} run @param {Date} now */
const since = (run, now) => [...(run.pauses || []).filter((p) => p && p[1] < todayKey(now)).map((p) => p[1]), run.pace && run.pace.on].reduce((/** @type {string} */ a, b) => (b && b > a ? b : a), lastRead(run));

/**
 * The finish the page named on that day (or on the next, when he went on or changed the plan). Cut anew after missed days the
 * plan does not show it any more, so its pace keeps both. @param {PlanRun} run @param {Date} now @returns {{ was?: string, on?: string }}
 */
function saidBefore(run, now) {
  const on = since(run, now), { pace } = run;
  if (pace && pace.was && pace.on === on) return { was: pace.was, on };
  if (!on || !missedDates(run, now, on).length) return {};
  const day = dateOf(/** @type {number} */ (dayNum(on)) + (on > lastRead(run) ? 1 : 0));
  return { was: standing(run, new Date(day + 'T12:00')).projected, on };
}

/** The plan as he changed it himself: that answers the days missed before it. @param {PlanRun} run @param {Date} now @returns {PlanRun} */
export function answered(run, now) {
  const { was: _was, ...pace } = run.pace || {};
  return run.pace ? { ...run, pace: /** @type {PlanPace} */ ({ ...pace, on: dateOf(/** @type {number} */ (dayNum(todayKey(now))) - 1) }) } : run;
}

/**
 * What the page says on the day a reader comes back after missing days, and the other way it could go; null on every
 * other day, and as soon as one more reading is read.
 * @param {PlanRun} run a settled run @param {Date} now
 * @returns {{ days: number, text: string, other: { text: string, change: (run: PlanRun, now: Date) => PlanRun } | null } | null}
 */
export function missedNote(run, now) {
  if (run.status !== 'running' || run.paused) return null;
  const last = lastRead(run);
  if (!last || last >= todayKey(now)) return null;
  const st = runStatus(run, now);
  if (st.finished || st.notStarted) return null;
  const n = missedDates(run, now, since(run, now)).length;
  if (!n) return null;
  const you = 'You missed ' + (n === 1 ? 'a day' : count(n, 'day'));
  const date = (/** @type {string} */ k) => nearDate(k, now);
  const { mode = '', date: by = '', was: cut } = run.pace || {}, { was = '', on } = saidBefore(run, now), words = st.perDay.words;
  // Its date held by longer days. With a day for each reading left no day asks for more than it did.
  if (mode === 'by' && cut && on === /** @type {any} */ (run.pace).on && leftOf(run, st.day).length > st.total - st.day) {
    const min = minutesFor(words), set = minutesFor(setWords(run)), keep = daysAt(run, st.day, setWords(run));
    const stay = (/** @type {PlanRun} */ r, /** @type {Date} */ at) => changePace(r, { mode: 'minutes', n: set, was, on }, at, keep);
    const then = runStatus(stay(run, now), now).projected;
    if (min > set) return { days: n, text: you + '. To finish by ' + date(by) + ' it is ' + count(min, 'minute') + ' a day now.',
      other: then > st.projected ? { text: 'Stay at ' + count(set, 'minute') + ', finish ' + date(then), change: stay } : null };
  }
  const later = /** @type {number} */ (dayNum(st.projected)) - /** @type {number} */ (dayNum(was));
  if (later <= 0) return { days: n, text: you + (later ? '. It finishes ' : '. It still finishes ') + date(st.projected) + '.', other: null };
  const days = mode === 'by' ? 0 : fits(run, was, words, now);
  const hold = (/** @type {PlanRun} */ r, /** @type {Date} */ at) => changePace(r, { mode: 'by', date: was, words, was, on }, at, days);
  return { days: n, text: you + ', so it finishes ' + (later === n ? (n === 1 ? 'a day' : count(n, 'day')) + ' later.' : date(st.projected) + ' now.'),
    other: days ? { text: 'Finish ' + date(runStatus(hold(run, now), now).projected) + ' instead', change: hold } : null };
}

// ── the plan today ───────────────────────────────────────────────────────

/** What counts, as the plan's page says it. @param {PlanRun} run @param {Date} now */
export function countsText(run, now) {
  return !countsAnywhere(run) ? 'Only what you read in this plan' : 'Everything you read' + (run.countFrom ? ', since ' + longDate(run.countFrom, now) : ' in the app');
}

/** How much a day, and how often: "13 minutes, every day", "10 minutes, 5 days a week". @param {PlanRun} run @param {{ perDay: { words: number } }} st */
function paceText(run, st) {
  const n = (run.weekdays || []).filter(Boolean).length;
  return count(minutesFor(st.perDay.words), 'minute') + ', ' + (n && n < 7 ? count(n, 'day') + ' a week' : 'every day');
}

/**
 * The run as its days are told, with one thing the engine leaves open: a reader who finished today's and went on into
 * tomorrow's has still finished today, and tomorrow's is still tomorrow's. @param {PlanRun} run @param {Date} now @returns {PlanRun}
 */
export function told(run, now) {
  const st = runStatus(run, now);
  if (!st.todayTicked) return run;
  const ticks = { ...run.ticks };
  for (const it of st.todayItems) delete ticks[it.k];
  const as = { ...run, ticks };
  return runStatus(as, now).doneToday ? as : run;
}
/** Where the run stands, told so. @param {PlanRun} run @param {Date} now */
const standing = (run, now) => runStatus(told(run, now), now);

/**
 * state: today (a reading waits), done (today's is read), rest (none is due today), soon (it starts later), paused,
 *   stopped, finished
 * day: the day on the card, from 0; `of` its number for a reader
 * line: the one sentence under the plan's name
 * label, right: the card's small line and its right end ("Today", "7 min left")
 * readings: the card's day; next: the first of them not read
 * place: "Day 33 of 365"; rest: what of the card's day is not read yet, in one line
 * ahead: for done, rest: the next day's readings in one line and when they are due
 * @typedef {{ id: string, name: string, state: 'today' | 'done' | 'rest' | 'soon' | 'paused' | 'stopped' | 'finished', day: number, of: number,
 *   total: number, place: string, rest: string, line: string, label: string, right: string, readings: Reading[], next: Reading | null, title: string, when: string,
 *   missed: ReturnType<typeof missedNote>, counts: string, pace: string }} PlanNow
 */
/** @type {WeakMap<PlanRun, { key: string, view: PlanNow }>} */
const _views = new WeakMap();

/** @param {PlanRun} run @param {Date} now @returns {PlanNow} */
export function planNow(run, now) {
  const key = todayKey(now), hit = _views.get(run);
  if (hit && hit.key === key) return hit.view;
  const view = build(run, now);
  _views.set(run, { key, view });
  return view;
}

/** @param {PlanRun} run @param {Date} now @returns {PlanNow} */
function build(run, now) {
  const st = standing(run, now), today = todayKey(now);
  // On a day off only what he read of it today makes it today's.
  const begun = st.todayItems.some(tickedOn(run.ticks || {}, /** @type {number} */ (dayNum(today))));
  const state = run.status === 'stopped' ? 'stopped' : st.finished ? 'finished' : st.paused ? 'paused' : st.notStarted ? 'soon' : st.doneToday ? 'done'
    : (st.spreadOn && st.spreadOn > today) || (run.dates || {})[today] === 0 || (!begun && !isReadingDay(run, /** @type {number} */ (dayNum(today)))) ? 'rest' : 'today';
  const items = st.todayItems, readings = items.map((it) => readingOf(run, it));
  const left = readings.filter((r) => !r.done), min = (/** @type {Reading[]} */ rs) => (rs.length ? minutesFor(itemsWords(items.filter((it) => rs.some((r) => r.k === it.k)))) : 0);
  const minutes = min(readings), minutesLeft = min(left);
  const cardDay = state === 'done' ? st.lastDay : st.day;
  const said = state === 'done' ? st.lastDay : state === 'paused' || state === 'stopped' ? Math.min(heldDay(run, st), st.total - 1) : hasEmptyDays(run) ? st.todayDay : st.day;
  const of = (said + 1).toLocaleString('en-US') + ' of ' + st.total.toLocaleString('en-US'), place = 'Day ' + of;
  const date = (/** @type {string | undefined} */ k) => longDate(k || '', now);
  const line = state === 'finished' ? 'Finished ' + date(run.finished) : state === 'stopped' ? 'Stopped' + (run.stopped ? ' ' + date(run.stopped) : '') + ' · day ' + of
    : state === 'paused' ? 'Paused' + (run.paused ? ' ' + date(run.paused) : '') + ' · day ' + of : state === 'soon' ? 'Starts ' + date(run.start) + ' · finishes ' + date(st.projected)
      : place + ' · finishes ' + date(st.projected);
  const time = minutes ? (minutesLeft < minutes ? minutesLeft + ' min left' : minutes + ' min') : '';
  const label = state === 'today' ? 'Today' : state === 'done' ? 'Day ' + (st.lastDay + 1).toLocaleString('en-US') + ' is done' : state === 'rest' ? 'No reading today'
    : state === 'soon' ? 'Day 1' : state === 'finished' ? 'You finished it' : 'Day ' + (cardDay + 1).toLocaleString('en-US');
  const due = state === 'done' || state === 'rest' || state === 'soon' ? dueOf(run, now, st) : today;
  const rest = readingsLabel(items.filter((_it, i) => !readings[i].done));
  return { id: run.id, name: runName(run), state, day: cardDay, of: cardDay + 1, total: st.total, place, rest, line, label, right: time, readings,
    next: left[0] || null, title: state === 'rest' ? rest : readingsLabel(items), when: due ? dayWord(due, now) : '',
    missed: state === 'today' ? missedNote(run, now) : null, counts: countsText(run, now), pace: paceText(run, st) };
}

/** The date the next day's readings are planned for. @param {PlanRun} run @param {Date} now @param {ReturnType<typeof runStatus>} st */
function dueOf(run, now, st) {
  if (st.spreadOn) return st.spreadOn;
  const today = /** @type {number} */ (dayNum(todayKey(now))), start = dayNum(run.start) ?? today;
  return dateOf(nthReadingDay(run, st.notStarted ? start : today + (st.doneToday ? 1 : 0), 0));
}

/**
 * The plan's days as the page lists them. past: the days read, each with the date it was finished on, and the dates in
 * between with no reading; ahead: today's and every day after it, with its date (no date while the plan waits).
 * @typedef {{ day: number, when: string, label: string, done: boolean }} DayRow
 * @param {PlanRun} run @param {Date} now
 * @returns {{ past: { days: number, label: string, rows: (DayRow | { gap: string })[] } | null, ahead: DayRow[], nextDay: number | null }}
 *   nextDay: the day a reader who goes on now reads from
 */
export function planDaysView(run, now) {
  const view = planNow(run, now), st = standing(run, now), all = schedule(told(run, now), now);
  const waits = view.state === 'paused' || view.state === 'stopped' || view.state === 'finished';
  const past = all.filter((d) => d.day < st.day && d.items.length);
  const ahead = all.filter((d) => d.day >= st.day && d.items.length)
    .map((d) => ({ day: d.day, when: waits || !d.date ? 'Day ' + (d.day + 1) : dayWord(d.date, now), label: readingsLabel(d.items), done: d.done }));
  const nextDay = st.finished ? null : st.day;
  if (!past.length) return { past: null, ahead, nextDay };
  const missed = missedDates(run, now);
  /** @type {(DayRow | { gap: string })[]} */ const rows = [];
  let seen = 0;
  const gaps = (/** @type {string} */ before) => {
    while (seen < missed.length && missed[seen] < before) {
      let z = seen;
      while (z + 1 < missed.length && missed[z + 1] < before && /** @type {number} */ (dayNum(missed[z + 1])) === /** @type {number} */ (dayNum(missed[z])) + 1) z++;
      const a = dayWord(missed[seen], now), b = dayWord(missed[z], now);
      rows.push({ gap: a === b ? a : missed[seen].slice(0, 7) === missed[z].slice(0, 7) ? a.split(',')[0] + '-' + b.slice(4) : a + ' to ' + b });
      seen = z + 1;
    }
  };
  for (const d of past) {
    if (d.doneOn) gaps(d.doneOn);
    rows.push({ day: d.day, when: d.doneOn ? dayWord(d.doneOn, now) : 'Day ' + (d.day + 1), label: readingsLabel(d.items), done: true });
  }
  if (view.state === 'today' || view.state === 'rest') gaps(todayKey(now));
  // Days of letters are told by how many: the first one's name says little about the rest.
  const read = past.flatMap((d) => d.items), label = read.length > 1 && read.every((it) => it.t) ? amountOf(read) : readingsLabel(read);
  return { past: { days: past[past.length - 1].day + 1, label, rows }, ahead, nextDay };
}

/** A day of the plan, opened: its readings, and whether all are read. @param {PlanRun} run @param {number} day @returns {{ readings: Reading[], done: boolean }} */
export function dayOf(run, day) {
  const items = dayItems(run, day);
  return { readings: items.map((it) => readingOf(run, it)), done: items.length > 0 && isDayDone(run, day) };
}

/** How a finished plan went: "1,189 chapters in 365 days" and "December 17, 2026 to December 16, 2027". @param {PlanRun} run @param {Date} now */
export function finishedFacts(run, now) {
  const first = Object.values(run.ticks || {}).filter(Boolean).sort()[0] || run.start, end = run.finished || first;
  const from = first < end ? first : end, days = Math.max(1, /** @type {number} */ (dayNum(end)) - /** @type {number} */ (dayNum(from)) + 1);
  return { amount: amountOf(run.tracks.flatMap((t) => t.items)) + ' in ' + count(days, 'day'), dates: from === end ? longDate(end, now) : longDate(from, now) + ' to ' + longDate(end, now) };
}
