// @vitest-environment node
// @ts-nocheck
/* His reading plan, day by day: what is today's, what was missed, when it ends, and that a plan he has begun keeps its days and
   its past whatever he changes later. What each tap makes of a plan is ui/screens' and utils/plans.test.js's. */

import { describe, it, expect } from 'vitest';
import { againPace, catchUp, changePace, changeWeekdays, creditRead, dateOf, dayDoneOn, dayItems, dayNum, firstRecutDate, hasEmptyDays, isDayDone,
  isReadingDay, itemKinds, itemsWords, levelCuts, markDay, monthCells, newRun, pauseRun, planDays, resumeAt, resumeRun, runStatus, schedule,
  sections, spreadOut, startFrom, startToday, streak, tickItem, todayKey, totalDays, untickItem } from './plan-engine.js';
import { PLAN_KINDS, LETTER_CHAIN, startPlan } from './plan-catalog.js';
import { picksTracks, OLD_TESTAMENT, NEW_TESTAMENT } from './plan-builder.js';
import { BIBLE_BOOKS } from './canon-books.js';
import { planNow } from '../utils/plan-now.js';
import { withNewLetters } from '../utils/plan-edit.js';
import { settingsOf, withSet } from '../utils/plan-set.js';
import { doneToday as remindDoneToday } from '../utils/plan-reminder.js';
import NOV from '../stores/plan-runs-dc31d3e27.fixture.json';
import SPREAD from './__fixtures__/plan-runs-03d0ea090-spread.json';
import DEC from '../stores/plan-runs-31a76523e.fixture.json';

const at = (s, h = 9) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, h); };
const plus = (s, n) => dateOf(/** @type {number} */ (dayNum(s)) + n);
const title = (bid) => String((BIBLE_BOOKS.find((b) => b[0] === bid) || [])[1] || '');
const bibleItems = () => BIBLE_BOOKS.flatMap(([bid, , n]) => Array.from({ length: Number(n) }, (_, i) => ({ k: bid + ':' + (i + 1), w: 600 })));
const bibleYear = (now, extra = {}) => newRun({ plan: 'bible-year', tracks: [{ kind: 'bible', by: 'count', items: bibleItems() }], pace: { mode: 'days', n: 365 }, ...extra }, now);
/** Day d (from 0) of the classic one-year split: chapters [round(d * 1189 / 365), round((d + 1) * 1189 / 365)). */
const classicDay = (d) => bibleItems().slice(Math.round(d * 1189 / 365), Math.round((d + 1) * 1189 / 365)).map((it) => it.k);
const readDay = (run, d, date) => dayItems(run, d).reduce((r, it) => tickItem(r, it.k, date, 1), run);
const readDays = (run, from, n) => { for (let d = 0; d < n; d++) run = readDay(run, d, plus(from, d)); return run; };
/** What is left of the run, from the first day not read, and how many days it is cut into. */
const leftOf = (run, now) => { const st = runStatus(run, now); return { days: st.total - st.day, today: st.todayItems.length }; };

/* ── the plan as it goes ── */
describe('dates', () => {
  it('counts whole calendar days across a DST change, whatever the hour', () => {
    // US DST ended 2026-11-01: the two dates are still one day apart.
    expect(/** @type {number} */ (dayNum(todayKey(at('2026-11-02', 0)))) - /** @type {number} */ (dayNum(todayKey(at('2026-11-01', 23))))).toBe(1);
  });
});

describe('cutting into days', () => {
  it('Bible in a Year by chapter count is the classic one-year split, day for day', () => {
    const run = bibleYear(at('2026-01-01'));
    expect(planDays(run).length).toBe(365);
    for (const d of [0, 1, 46, 180, 364]) {
      expect(dayItems(run, d).map((it) => it.k)).toEqual(classicDay(d));
    }
  });
  it('only a run made now gets the new cut; a stored run keeps the days its reader has', () => {
    const items = [500, 3000, 800].map((w, i) => ({ k: 'v:' + i, w, t: 'L' + i }));
    const run = newRun({ id: 'short', plan: 'custom', tracks: [{ kind: 'vot', by: 'words', items }], pace: { mode: 'days', n: 6 } }, at('2026-11-02'));
    expect(run.segs[0].even).toBe(true);
    const spread = [0, 1, 2, 3, 4, 5].map((d) => dayItems(run, d).length);
    expect(spread.filter((n) => n === 1).length).toBe(3);
    expect(spread.slice(3).some((n) => n === 1)).toBe(true);   // not all on the first three days
    const stored = { ...run, segs: run.segs.map(({ even, level, ...seg }) => seg) };
    expect([0, 1, 2, 3, 4, 5].map((d) => dayItems(stored, d).length)).toEqual([1, 1, 1, 0, 0, 0]);
  });
});

describe('the flexible schedule', () => {
  it('today is the next unfinished day: three missed days cost nothing but move the finish', () => {
    let run = bibleYear(at('2026-10-01'));
    run = readDay(run, 0, '2026-10-01');
    const st = runStatus(run, at('2026-10-05'));
    expect(st.day).toBe(1);                       // not day 4: the reader resumes where they stopped
    expect(st.behind).toBe(3);                    // Oct 2, 3, 4 read nothing
    expect(st.projected).toBe(dateOf(/** @type {number} */ (dayNum(run.target)) + 3));
  });

  it('Spread it out keeps the planned finish and shares what is left, a little more each day', () => {
    let run = readDay(bibleYear(at('2026-10-01')), 0, '2026-10-01');
    const before = runStatus(run, at('2026-10-11'));
    run = spreadOut(run, at('2026-10-11'));
    const st = runStatus(run, at('2026-10-11'));
    expect(st.behind).toBe(0);
    expect(st.projected).toBe(run.target);
    expect(st.perDay.items).toBeGreaterThan(before.perDay.items);
    // the day already read keeps its portion
    expect(dayItems(run, 0).map((it) => it.k)).toEqual(['genesis:1', 'genesis:2', 'genesis:3']);
  });

  it('a pace change mid-plan keeps every tick and re-cuts only what is left', () => {
    let run = bibleYear(at('2026-10-01'));
    for (let d = 0; d < 10; d++) run = readDay(run, d, dateOf(/** @type {number} */ (dayNum('2026-10-01')) + d));
    const ticks = Object.keys(run.ticks).length;
    run = changePace(run, { mode: 'days', n: 80 }, at('2026-10-11'));
    const st = runStatus(run, at('2026-10-11'));
    expect(Object.keys(run.ticks).length).toBe(ticks);
    expect(st.day).toBe(10);
    expect(st.total).toBe(80);   // plans2: "80 days" means 80, the days already read included
    expect(st.behind).toBe(0);
    expect(dayItems(run, 9).map((it) => it.k)).toEqual(classicDay(9));
  });

  it('Pause stops the clock; Resume moves the planned finish back by the paused reading days', () => {
    let run = readDay(bibleYear(at('2026-10-01')), 0, '2026-10-01');
    const target = run.target;
    run = pauseRun(run, at('2026-10-02'));
    expect(runStatus(run, at('2026-10-06')).paused).toBe(true);
    run = resumeRun(run, at('2026-10-06'));            // Oct 2-5 paused
    expect(run.target).toBe(dateOf(/** @type {number} */ (dayNum(target)) + 4));
    expect(runStatus(run, at('2026-10-06')).behind).toBe(0);
    expect(isReadingDay(run, /** @type {number} */ (dayNum('2026-10-03')))).toBe(false);
  });

  it('5-day weeks: weekends are not reading days and do not make the reader behind', () => {
    const wk = [false, true, true, true, true, true, false];
    let run = newRun({ plan: 'nt', tracks: [{ kind: 'bible', by: 'count', items: bibleItems().slice(929) }], weekdays: wk, pace: { mode: 'days', n: 52 } }, at('2026-10-23'));   // a Friday
    run = readDay(run, 0, '2026-10-23');
    const st = runStatus(run, at('2026-10-26'));        // Monday
    expect(st.day).toBe(1);
    expect(st.behind).toBe(0);
  });
});

describe('a day read ahead', () => {
  const john = () => newRun({ plan: 'john', tracks: [{ kind: 'bible', by: 'count', items: bibleItems().filter((it) => it.k.startsWith('john:')) }], pace: { mode: 'items', n: 1 } }, at('2026-12-22'));
  const now = (run, d) => { const st = runStatus(run, at(d)); return [st.day, st.doneToday, st.projected]; };
  it('does not hide that today\'s is done, and the finish stays where it is the next morning', () => {
    let run = tickItem(tickItem(john(), 'john:1', '2026-12-22', 1), 'john:3', '2026-12-22', 1);   // Tuesday: today's, and Thursday's
    expect(now(run, '2026-12-23')).toEqual([1, false, '2027-01-10']);
    run = tickItem(run, 'john:2', '2026-12-23', 1);
    expect([now(run, '2026-12-23'), now(run, '2026-12-24')]).toEqual([[3, true, '2027-01-10'], [3, false, '2027-01-10']]);
  });
  it('before the one it follows: he is not behind the next morning, and no day waits for what is read', () => {
    const run = tickItem(john(), 'john:2', '2026-12-22', 1), st = runStatus(run, at('2026-12-23'));   // Wednesday's on Tuesday, and Tuesday's not
    expect([st.day, st.projected, st.behind]).toEqual([0, run.target, 0]);
    expect(schedule(run, at('2026-12-23')).slice(0, 4).map((d) => d.date)).toEqual(['2026-12-23', '2026-12-22', '2026-12-24', '2026-12-25']);
  });
  it('one read while the phone\'s clock stood weeks ahead makes no later day done, and the plan is not finished in the future', () => {
    let run = tickItem(tickItem(john(), 'john:1', '2026-12-22', at('2026-12-22').getTime()), 'john:2', '2027-03-23', at('2027-03-23').getTime());
    expect([now(run, '2026-12-23'), now(run, '2026-12-24')]).toEqual([[2, false, '2027-01-10'], [2, false, '2027-01-11']]);
    for (let c = 3; c <= 21; c++) { const d = dateOf(/** @type {number} */ (dayNum('2026-12-21')) + c); run = tickItem(run, 'john:' + c, d, at(d).getTime()); }
    expect([run.status, run.finished]).toEqual(['finished', '2027-01-11']);
  });
});

describe('ticks and marks', () => {
  it('a tick outside the run is ignored; the last tick finishes the run', () => {
    let run = newRun({ plan: 'x', tracks: [{ kind: 'bible', by: 'count', items: [{ k: 'jude:1', w: 600 }] }], pace: { mode: 'days', n: 1 } }, at('2026-10-22'));
    expect(tickItem(run, 'john:1', '2026-10-22', 1)).toBe(run);
    run = tickItem(run, 'jude:1', '2026-10-22', 1);
    expect(run.status).toBe('finished');
    expect(run.finished).toBe('2026-10-22');
  });
  it('a long-press marks a day done (dated today) or not done', () => {
    let run = bibleYear(at('2026-10-01'));
    run = markDay(run, 0, true, at('2026-10-02'));
    expect(runStatus(run, at('2026-10-02')).day).toBe(1);
    expect(runStatus(run, at('2026-10-02')).doneToday).toBe(true);
    run = markDay(run, 0, false, at('2026-10-02'));
    expect(runStatus(run, at('2026-10-02')).day).toBe(0);
  });
});

describe('mixed plans', () => {
  const letters = Array.from({ length: 6 }, (_, i) => ({ k: 'v7:' + i, w: 1200, t: 'Letter ' + (i + 1), s: 'Volume Seven' }));
  const gen = bibleItems().slice(0, 12);
  it('one after the other: the Bible comes first, then the letters', () => {
    const run = newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: gen }, { kind: 'letters', by: 'words', items: letters }], share: 'serial', pace: { mode: 'minutes', n: 9 } }, at('2026-10-22'));
    expect(dayItems(run, 0).every((it) => !it.t)).toBe(true);
    const total = planDays(run).length;
    expect(dayItems(run, total - 1).every((it) => it.t)).toBe(true);
  });
});

describe('the calendar', () => {
  it('marks read days, missed reading days, today and the days still ahead', () => {
    let run = bibleYear(at('2026-10-01'));
    run = readDay(run, 0, '2026-10-01');
    run = readDay(run, 1, '2026-10-03');
    const cells = monthCells(run, 2026, 9, at('2026-10-05'));
    const st = (d) => cells[d - 1].state;
    expect(st(1)).toBe('read');
    expect(st(2)).toBe('missed');
    expect(st(3)).toBe('read');
    expect(st(5)).toBe('today');
    expect(st(6)).toBe('ahead');
    expect(cells[5].day).toBe(3);   // Oct 6 reads day 4 (0-based 3) on the flexible schedule
  });
});

describe('start where I am', () => {
  const L = (id, t) => ({ k: 'one:' + id, w: 100, t: t || 'Letter ' + id, s: 'V1' });
  const letters = { kind: 'letters', by: 'words', items: [L('a'), L('b'), L('c'), L('d')] };
  const readOf = (ids) => (bid, cid) => bid === 'one' && ids.includes(cid);

  it('names the first unread letter in plan order once something is read', () => {
    expect(resumeAt([letters], readOf(['a', 'b']))).toEqual({ k: 'one:c', t: 'Letter c', skipped: 2 });
    expect(resumeAt([letters], readOf(['a', 'c']))).toEqual({ k: 'one:b', t: 'Letter b', skipped: 1 });
  });

  it('offers nothing when nothing is read, when the first letter is still unread, or when every letter is read', () => {
    expect(resumeAt([letters], readOf([]))).toBeNull();
    expect(resumeAt([letters], readOf(['c']))).toBeNull();
    expect(resumeAt([letters], readOf(['a', 'b', 'c', 'd']))).toBeNull();
  });

  it('a run started from there opens on that letter', () => {
    const run = newRun({ plan: 'volumes', tracks: startFrom([letters], 'one:c'), pace: { mode: 'items', n: 1 } }, at('2026-10-23'));
    expect(dayItems(run, 0).map((it) => it.k)).toEqual(['one:c']);
    expect(planDays(run)).toHaveLength(2);
  });
});

describe('a start on a later day', () => {
  it('starts on the chosen day: no portion until then, never late, the schedule begins there', () => {
    const run = bibleYear(at('2026-11-10'), { startOn: '2026-11-12' });
    expect(run.start).toBe('2026-11-12');
    const st = runStatus(run, at('2026-11-10'));
    expect(st.notStarted).toBe(true);
    expect(st.late).toBe(0);
    expect(st.projected).toBe(run.target);
    expect(schedule(run, at('2026-11-10'), title)[0].date).toBe('2026-11-12');
    expect(runStatus(run, at('2026-11-12')).notStarted).toBe(false);
  });
  it('Start today instead moves the start and the finish up', () => {
    const run = bibleYear(at('2026-11-10'), { startOn: '2026-11-15' });
    const moved = startToday(run, at('2026-11-10'));
    expect(moved.start).toBe('2026-11-10');
    expect(moved.target).toBe(plus(run.target, -5));
    expect(runStatus(moved, at('2026-11-10')).notStarted).toBe(false);
  });
});

describe('what he had read before he began (Count my N)', () => {
  const isRead = (bid, cid) => bid === 'genesis' && Number(cid) <= 5;
  it('counts the read record\'s items toward progress, with no date', () => {
    const run = creditRead(bibleYear(at('2026-11-10')), isRead);
    expect(run.credited).toBe(5);
    expect(run.ticks['genesis:1']).toBe('');
    const st = runStatus(run, at('2026-11-10'));
    expect(st.itemsDone).toBe(5);
    expect(st.day).toBe(1);   // day 1 (Genesis 1-3) is done by credit: today's portion is day 2
  });
  it('credited ticks never make a day "done today" and never count as days in a row', () => {
    const run = creditRead(bibleYear(at('2026-11-10')), isRead);
    const st = runStatus(run, at('2026-11-10'));
    expect(st.doneToday).toBe(false);
    expect(isDayDone(run, 0)).toBe(true);
    expect(dayDoneOn(run, 0)).toBe('');
    expect(streak(run, at('2026-11-10')).inRow).toBe(0);
    expect(streak(run, at('2026-11-10')).weekDone).toBe(0);
  });
});

describe('the whole schedule', () => {
  it('lists every day with its items, minutes, planned date and where a book ends', () => {
    const run = bibleYear(at('2026-11-10'));
    const days = schedule(run, at('2026-11-10'), title);
    expect(days.length).toBe(365);
    expect(days[0]).toMatchObject({ day: 0, date: '2026-11-10', done: false, today: true });
    expect(days[0].items.map((it) => it.k)).toEqual(['genesis:1', 'genesis:2', 'genesis:3']);
    expect(days[0].minutes).toBe(9);   // 3 x 600 words at 200 a minute
    expect(days[1].date).toBe('2026-11-11');
    const end = days.find((d) => d.ends.includes('Genesis'));
    expect(end && end.items.some((it) => it.k === 'genesis:50')).toBe(true);
  });
  it('a read day carries the date it was read; the days ahead move from the open date', () => {
    let run = bibleYear(at('2026-11-10'));
    run = readDay(run, 0, '2026-11-10');
    const days = schedule(run, at('2026-11-12'), title);
    expect(days[0]).toMatchObject({ done: true, doneOn: '2026-11-10', date: '2026-11-10' });
    expect(days[1]).toMatchObject({ done: false, date: '2026-11-12', today: true });
  });
});

describe('the road, book by book', () => {
  it('one section per Bible book, in order, with its count, what is read and the days it spans', () => {
    let run = bibleYear(at('2026-11-10'));
    run = readDay(run, 0, '2026-11-10');
    const road = sections(run, title);
    expect(road.length).toBe(66);
    expect(road[0]).toMatchObject({ name: 'Genesis', count: 50, done: 3, firstDay: 0 });
    expect(road[1].name).toBe('Exodus');
    expect(road[1].firstDay).toBeGreaterThan(road[0].firstDay);
  });
  it('letters are sectioned by collection; a mixed plan lists both tracks by the day each begins', () => {
    const letters = { kind: 'letters', by: 'words', items: [
      { k: 'v1:p', w: 300, t: 'Preface', s: 'Volume One', p: /** @type {1} */ (1) }, { k: 'v1:a', w: 600, t: 'A', s: 'Volume One' },
      { k: 'v2:a', w: 600, t: 'B', s: 'Volume Two' }] };
    const bible = { kind: 'bible', by: 'count', items: bibleItems().slice(0, 4) };
    const run = newRun({ plan: 'together', tracks: [letters, bible], share: 'side', pace: { mode: 'days', n: 3 } }, at('2026-11-10'));
    const names = sections(run, title).map((s) => s.name);
    expect(names).toEqual(['Volume One', 'Genesis', 'Volume Two']);
  });
});

describe('days in a row and this week', () => {
  it('counts the dates a day was finished on; today still open does not end the run', () => {
    let run = bibleYear(at('2026-11-01'));   // a Sunday
    for (let d = 0; d < 6; d++) run = readDay(run, d, plus('2026-11-01', d));
    const s = streak(run, at('2026-11-07'));   // Saturday, not read yet
    expect(s.inRow).toBe(6);
    expect(s.weekDone).toBe(6);
    expect(s.weekDays).toBe(7);
    expect(s.week.map((w) => w.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(s.week[6].today).toBe(true);
  });
  it('a reading day with nothing finished ends the run; a day the plan does not read on does not', () => {
    let run = bibleYear(at('2026-11-02'));
    run = readDay(run, 0, '2026-11-02');
    run = readDay(run, 1, '2026-11-04');   // nothing on the 3rd
    expect(streak(run, at('2026-11-04')).inRow).toBe(1);
    const wk = newRun({ plan: 'x', tracks: [{ kind: 'bible', by: 'count', items: bibleItems().slice(0, 10) }], pace: { mode: 'days', n: 10 },
      weekdays: [false, true, true, true, true, true, false] }, at('2026-11-13'));
    let r2 = readDay(wk, 0, '2026-11-13');   // Friday
    r2 = readDay(r2, 1, '2026-11-16');       // Monday: the weekend passes over
    expect(streak(r2, at('2026-11-16')).inRow).toBe(2);
  });
  it('a spread-out plan: "of N this week" counts the days that hold a reading, and an empty day is never missed', () => {
    // Four readings over seven days, made on a Thursday: they fall on days 1, 3, 5 and 7 (Thu, Sat, Mon, Wed).
    const items = [900, 800, 1000, 700].map((w, i) => ({ k: 'ruth:' + (i + 1), w }));
    const run = newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'words', items }], pace: { mode: 'days', n: 7 } }, at('2026-11-26'));
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => dayItems(run, d).length)).toEqual([1, 0, 1, 0, 1, 0, 1]);
    const s = streak(run, at('2026-11-26'));
    expect(s.weekDone).toBe(0);
    expect(s.weekDays).toBe(2);   // Thu 26 and Sat 28; Friday holds nothing
    // Thursday read, Friday passes: Friday held no reading, so it is not missed.
    const read = readDay(run, 0, '2026-11-26');
    const sat = streak(read, at('2026-11-28'));
    expect(sat.week.find((w) => w.n === 27)).toMatchObject({ missed: false });
    expect(sat.weekDays).toBe(2);
    // Saturday read too: the empty Friday between does not end the days in a row.
    expect(streak(readDay(read, 2, '2026-11-28'), at('2026-11-28')).inRow).toBe(2);
  });
  it('a spread-out plan: reading day 1 is done for today, and the next reading keeps its spread day and the finish', () => {
    const items = [900, 800, 1000, 700].map((w, i) => ({ k: 'ruth:' + (i + 1), w }));
    const run = newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'words', items }], pace: { mode: 'days', n: 7 } }, at('2026-11-26'));
    expect(runStatus(run, at('2026-11-26')).projected).toBe('2026-12-02');
    const read = readDay(run, 0, '2026-11-26');   // Ruth 1 on Thursday
    const st = runStatus(read, at('2026-11-26'));
    expect(st.doneToday).toBe(true);   // not "Ruth 2 offered today"
    expect(st.projected).toBe('2026-12-02');
    expect(st.ahead).toBe(0);
    const days = schedule(read, at('2026-11-26'), title).filter((d) => d.items.length);
    expect(days.map((d) => d.date)).toEqual(['2026-11-26', '2026-11-28', '2026-11-30', '2026-12-02']);
    expect(days.some((d) => d.today)).toBe(false);
    // The Today card: Ruth 1 done today, Ruth 2 next on Saturday (not "Tomorrow").
    expect(planNow(read, at('2026-11-26'))).toMatchObject({ state: 'done', title: 'Ruth 2' });
    // Friday, the empty day: nothing is offered for today; Ruth 2 still waits for Saturday and the finish holds.
    const fri = runStatus(read, at('2026-11-27'));
    expect(fri.spreadOn).toBe('2026-11-28');
    expect(fri.projected).toBe('2026-12-02');
    expect(fri.late).toBe(0);
    expect(planNow({ ...read }, at('2026-11-27'))).toMatchObject({ state: 'rest', title: 'Ruth 2' });
    expect(planNow({ ...read }, at('2026-11-28')).state).toBe('today');
    expect(remindDoneToday(read, at('2026-11-27'))).toBe(true);   // no reminder on the empty Friday
    expect(remindDoneToday(read, at('2026-11-28'))).toBe(false);  // Saturday: Ruth 2 is due
  });
});

describe('late, in days, and never while paused', () => {
  it('a paused plan is never late, however long the pause', () => {
    let run = readDay(bibleYear(at('2026-11-10')), 0, '2026-11-10');
    run = pauseRun(run, at('2026-11-11'));
    const st = runStatus(run, at('2026-12-20'));
    expect(st.paused).toBe(true);
    expect(st.late).toBe(0);
    expect(st.behind).toBe(0);
    expect(planNow(run, at('2026-12-20'))).toMatchObject({ state: 'paused', missed: null });
    // Resume moves the planned finish by the pause: on time again.
    expect(runStatus(resumeRun(run, at('2026-12-20')), at('2026-12-20')).late).toBe(0);
  });
  it('Keep my daily amount moves the planned finish; Finish on time re-cuts to keep it', () => {
    const run = bibleYear(at('2026-11-10'));
    const now = at('2026-11-14');
    expect(runStatus(catchUp(run, now), now).late).toBe(0);
    const kept = spreadOut(run, now);
    expect(kept.target).toBe(run.target);
    expect(runStatus(kept, now).late).toBe(0);
  });
});

describe('lengths and counts', () => {
  it('a weekday change keeps the days left', () => {
    const run = bibleYear(at('2026-11-10'));
    expect(totalDays(changeWeekdays(run, [false, true, true, true, true, true, false], at('2026-11-10')))).toBe(365);
  });
  it('the session\'s "Not read yet" unticks one item and reopens a finished run', () => {
    let run = newRun({ plan: 'x', tracks: [{ kind: 'bible', by: 'count', items: [{ k: 'philemon:1', w: 400 }] }], pace: { mode: 'days', n: 1 } }, at('2026-11-10'));
    run = tickItem(run, 'philemon:1', '2026-11-10', 1);
    expect(run.status).toBe('finished');
    run = untickItem(run, 'philemon:1', at('2026-11-10'));
    expect(run.status).toBe('running');
    expect(run.ticks).toEqual({});
  });
});

describe('a run as the first builds stored it', () => {
  // A run as mw18 stored it (2026-10-22): no credited, seen, or preface marks; an rp1 move with undated ticks.
  const OLD = {
    id: 'rp1_bible-year_2026-09-01', plan: 'bible-year', created: 1, updated: 2, start: '2026-09-01', status: 'running',
    tracks: [{ kind: 'bible', by: 'count', items: bibleItems() }], share: 'side', weekdays: [true, true, true, true, true, true, true],
    segs: [{ day0: 0, from: [0], to: [1189], days: 365 }], target: '2026-08-31', ticks: { 'genesis:1': '', 'genesis:2': '', 'genesis:3': '', 'genesis:4': '2026-10-01' },
    pauses: [], pace: { mode: 'days', n: 365 }, from: 'rp1', known: '2026-10-01',
  };
  const OLD_LETTERS = {
    id: 'p_old', plan: 'seven-volumes', created: 1, updated: 2, start: '2026-10-20', status: 'paused', paused: '2026-10-25',
    tracks: [{ kind: 'letters', by: 'words', items: [{ k: 'v1:p', w: 300, t: 'Preface', s: 'Volume One' }, { k: 'v1:a', w: 900, t: 'A', s: 'Volume One' }] }],
    share: 'side', weekdays: [true, true, true, true, true, true, true], segs: [{ day0: 0, from: [0], to: [2], days: 2 }], target: '2026-10-21',
    ticks: { 'v1:p': '2026-10-20' }, pauses: [], pace: { mode: 'minutes', n: 5 }, notes: { 0: 'j1' }, remind: '07:30',
  };

  it('every new reading works on them', () => {
    const now = at('2026-11-10');
    for (const r of [OLD, OLD_LETTERS]) {
      const run = /** @type {any} */ (JSON.parse(JSON.stringify(r)));
      expect(() => { runStatus(run, now); schedule(run, now, title); sections(run, title); streak(run, now); planNow(run, now); }).not.toThrow();
    }
    expect(runStatus(/** @type {any} */ (OLD), now).itemsDone).toBe(4);
    expect(runStatus(/** @type {any} */ (OLD_LETTERS), now).late).toBe(0);   // paused
    expect(itemKinds(OLD_LETTERS.tracks[0].items).letters).toBe(2);      // no preface mark on an old run: counted as before
  });
});

describe('a shorter length or a finish date never crams the rest into one day', () => {
  it('Length 90 days on day 100 of the Bible year: what is left is shared, at most twice a 90-day plan a day', () => {
    const run = readDays(bibleYear(at('2026-07-01')), '2026-07-01', 100);
    const now = at(plus('2026-07-01', 100));
    const next = changePace(run, { mode: 'days', n: 90 }, now);
    const { days, today } = leftOf(next, now);
    expect(days).toBeGreaterThan(30);
    expect(today).toBeLessThanOrEqual(Math.ceil(2 * 1189 / 90));
    expect(Object.keys(next.ticks).length).toBe(Object.keys(run.ticks).length);
  });
  it('Run it again on a Finish-by plan runs over as many days as it had, not one', () => {
    let run = newRun({ plan: 'psalms', tracks: [{ kind: 'bible', by: 'count', items: [{ k: 'psalms:1', w: 1 }, { k: 'psalms:2', w: 1 }, { k: 'psalms:3', w: 1 }] }],
      pace: { mode: 'by', date: '2026-10-03' } }, at('2026-10-01'));
    expect(totalDays(run)).toBe(3);
    const again = newRun({ plan: run.plan, tracks: run.tracks, pace: againPace(run) }, at('2026-11-12'));
    expect(totalDays(again)).toBe(3);
    expect(againPace({ ...run, pace: { mode: 'days', n: 30 } })).toEqual({ mode: 'days', n: 3 });   // it was 30 days once and was changed since
    expect(againPace({ ...run, pace: { mode: 'minutes', n: 30 } })).toEqual({ mode: 'minutes', n: 30 });
  });
  it('a weekday change on a Finish-by plan whose date has passed keeps the days left', () => {
    let run = bibleYear(at('2026-10-01'), { pace: { mode: 'by', date: '2026-12-31' } });
    const now = at('2027-01-05');   // ran late: the date is behind
    const before = leftOf(run, now).days;
    const next = changeWeekdays(run, [false, true, true, true, true, true, false], now);
    expect(leftOf(next, now).days).toBe(before);
  });

  it('Keep my daily amount moves a Finish-by date with the finish, so a weekday change after it does not cram', () => {
    let run = bibleYear(at('2026-10-01'), { pace: { mode: 'by', date: '2027-09-30' } });
    run = readDays(run, '2026-10-01', 5);
    const now = at('2026-10-20');   // 14 days not read
    const kept = catchUp(run, now);
    expect(kept.pace).toEqual({ mode: 'by', date: kept.target });
    expect(leftOf(changeWeekdays(kept, [false, true, true, true, true, true, false], now), now).days).toBeGreaterThan(200);   // weekdays only to the moved date
  });
  it('Finish by today after today is read changes nothing; the date field starts at the first day it can cut from', () => {
    let run = readDays(bibleYear(at('2026-11-01')), '2026-11-01', 12);   // day 12 read on 11-12
    const now = at('2026-11-12', 20);
    expect(runStatus(run, now).doneToday).toBe(true);
    expect(changePace(run, { mode: 'by', date: '2026-11-12' }, now)).toBe(run);
    expect(firstRecutDate(run, now)).toBe('2026-11-13');
    expect(leftOf(changePace(run, { mode: 'by', date: '2026-11-13' }, now), now).days).toBe(1);
  });
});

/* ── level days: as near to the same words as whole readings allow (levelCuts, 12-24) ── */
const NOW = new Date(2026, 11, 24, 9);
const SEVEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
const books = (/** @type {string[]} */ ids) => ids.map((id) => ({ t: /** @type {'b'} */ ('b'), id, some: null }));
const vols = (/** @type {string[]} */ ids) => ids.map((id) => ({ t: /** @type {'l'} */ ('l'), id, some: null }));
const own = (/** @type {any[]} */ picks, /** @type {any} */ pace) => newRun({ plan: 'custom', name: 'Own', tracks: picksTracks(picks), share: 'side', pace }, NOW);
const begun = (/** @type {any} */ run) => ({ ...run, segs: run.segs.map((/** @type {any} */ { level, ...sg }) => sg) });
const days = (/** @type {any} */ run) => planDays(run).map((_, d) => dayItems(run, d));
const keys = (/** @type {any} */ run) => days(run).map((d) => d.map((it) => it.k));

/** The plan reading these lines from here on, as its reader changes what it reads: a line it has stays the one it was. @param {any} run @param {any[][]} lines */
function reads(run, lines) {
  const s = settingsOf(run, NOW), of = lines.map((picks) => run.tracks.findIndex((/** @type {any} */ t) => JSON.stringify(t.items.map((/** @type {any} */ it) => it.k)) === JSON.stringify(picksTracks(picks).flatMap((x) => x.items.map((it) => it.k)))));
  return withSet(run, { ...s, parts: lines.map((picks, i) => ({ name: 'Line ' + i, ...(of[i] < 0 ? { picks } : { of: of[i] }), n: 1, at: null })) }, NOW);
}
/** What a reader meets: empty days, days with both kinds, and the longest day over the shortest. @param {any} run */
function look(run) {
  const all = days(run), words = all.map(itemsWords).filter(Boolean);
  return { days: all.length, empty: all.length - words.length, both: all.filter((d) => d.some((it) => it.t) && d.some((it) => !it.t)).length, times: Math.round(10 * Math.max(...words) / Math.min(...words)) / 10 };
}
/** Every reading once, each kind in its order. @param {any} run */
function whole(run) {
  run.tracks.forEach((/** @type {any} */ tr, /** @type {number} */ t) => {
    const got = planDays(run).flatMap((d) => d.parts.filter((p) => p[0] === t).flatMap(([, a, b]) => tr.items.slice(a, b)));
    expect(got).toEqual(tr.items);
  });
}

describe('level days', () => {
  it('the ready-made plans: no empty day, every reading once, and no day many times another', () => {
    /** @type {Record<string, number>} */ const most = { bible: 2, 'new-testament': 2, psalms: 2.2, john: 3, volumes: 4, everything: 3 };
    for (const k of PLAN_KINDS) {
      const run = startPlan(k.id, NOW), l = look(run);
      whole(run);
      expect([k.id, l.empty]).toEqual([k.id, 0]);
      expect(l.times, k.id).toBeLessThanOrEqual(most[k.id] || 2.2);
      expect(l.times, k.id + ' against the cut before').toBeLessThanOrEqual(look(begun(run)).times);
    }
  });

  it('the Bible and letters side by side: both on every day when both have enough, no empty day when they have not', () => {
    const year = { mode: 'days', n: 365 }, ten = { mode: 'minutes', n: 10 };
    const all = own([...books([...OLD_TESTAMENT, ...NEW_TESTAMENT]), ...vols(LETTER_CHAIN)], year), nt = own([...books(NEW_TESTAMENT), ...vols(SEVEN)], ten);
    for (const run of [all, nt]) { whole(run); const l = look(run); expect([l.empty, l.both]).toEqual([0, l.days]); }
    expect(look(all).times).toBeLessThan(3);
    const few = own([...books(NEW_TESTAMENT), ...vols(SEVEN)], year);
    whole(few);
    expect(look(begun(few)).empty).toBeGreaterThan(90);   // the cut before: the last months were empty
    expect(look(few).empty).toBe(0);
  });

  it('the Old and the New Testament side by side: each in its order, and so it stays when the reader leaves a book out', () => {
    const run = startPlan('testaments', NOW), first = keys(run)[0], nt = (/** @type {string} */ k) => NEW_TESTAMENT.includes(k.split(':')[0]);
    expect([first[0], first[first.length - 1].split(':')[0]]).toEqual(['genesis:1', 'matthew-plain']);
    expect(keys(run).filter((d) => d.some(nt) && !d.every(nt)).length).toBeGreaterThan(250);
    let read = run;
    for (let d = 0; d < 4; d++) read = markDay(read, d, true, NOW);
    const next = reads(read, [books(OLD_TESTAMENT.slice(1)), books(NEW_TESTAMENT)]), left = keys(next);
    expect(left.slice(0, 4)).toEqual(keys(run).slice(0, 4));
    expect(left.slice(4).flat().filter((k) => k.startsWith('genesis:'))).toEqual([]);
    expect(left.slice(4).filter((d) => d.some(nt) && !d.every(nt)).length).toBeGreaterThan(240);
    expect(look(next).empty).toBe(0);
  });

  it('any lines, any number of days: always whole, never an empty day it could fill', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let q = 0; q < 150; q++) {
      const tracks = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, t) => ({ kind: 'k' + t, by: /** @type {'words'} */ ('words'), items: Array.from({ length: Math.floor(rnd() * (rnd() < 0.3 ? 4 : 60)) }, (_x, i) => ({ k: t + ':' + i, w: Math.round(rnd() < 0.1 ? rnd() * 30000 : rnd() * 1500) })) }));
      const total = tracks.reduce((a, t) => a + t.items.length, 0);
      if (!total) continue;
      const D = rnd() < 0.2 ? total : 1 + Math.floor(rnd() * total * (rnd() < 0.1 ? 2 : 1));
      const cuts = levelCuts(tracks, { day0: 0, from: tracks.map(() => 0), to: tracks.map((t) => t.items.length), days: D });
      cuts.forEach((c, t) => { expect([c.length, c[0], c[D]]).toEqual([D + 1, 0, tracks[t].items.length]); expect(c.every((x, i) => !i || x >= c[i - 1])).toBe(true); });
      let empty = 0;
      for (let d = 0; d < D; d++) if (cuts.every((c) => c[d] === c[d + 1])) empty++;
      expect(empty).toBe(Math.max(0, D - total));
    }
  });

  it('the cut itself never changes: a plan begun is cut again at every start', () => {
    const line = (/** @type {string} */ k, /** @type {number} */ n, /** @type {number} */ a) => ({ kind: k, by: /** @type {'words'} */ ('words'), items: Array.from({ length: n }, (_, i) => ({ k: k + ':' + i, w: 60 + ((i * a) % 1900) })) });
    const cut = (/** @type {any[]} */ tracks, /** @type {number} */ n) => levelCuts(tracks, { day0: 0, from: tracks.map(() => 0), to: tracks.map((t) => t.items.length), days: n });
    expect(cut([line('b', 40, 377)], 12)).toEqual([[0, 5, 8, 10, 14, 16, 20, 24, 26, 30, 34, 36, 40]]);
    expect(cut([line('b', 30, 377), line('l', 9, 811)], 14)).toEqual([[0, 4, 6, 9, 10, 12, 14, 16, 18, 20, 22, 24, 25, 28, 30], [0, 1, 1, 2, 3, 3, 4, 4, 5, 6, 6, 7, 8, 8, 9]]);
  });
});

describe('a plan that is begun', () => {
  it('keeps the days he read after a change of pace, and none of the rest is empty', () => {
    let run = startPlan('volumes', NOW);
    for (let d = 0; d < 5; d++) run = markDay(run, d, true, NOW);
    const before = keys(run).slice(0, 5);
    run = changePace(run, { mode: 'minutes', n: 20 }, NOW);
    whole(run);
    expect(keys(run).slice(0, 5)).toEqual(before);
    expect(look(run).empty).toBe(0);
  });

  it('a new letter lays a plan from before 12-24 out as it was; its reader\'s own change makes the days level', () => {
    const full = startPlan('volumes', NOW), last = full.tracks[0].items.slice(-1)[0].k;
    const short = { ...full, tracks: full.tracks.map((/** @type {any} */ t) => ({ ...t, items: t.items.filter((/** @type {any} */ it) => it.k !== last) })), segs: full.segs.map((/** @type {any} */ s) => ({ ...s, to: s.to.map((/** @type {number} */ n) => n - 1) })) };
    const joined = (/** @type {any} */ run) => { const next = withNewLetters(run, NOW); expect(next.tracks[0].items.some((/** @type {any} */ it) => it.k === last)).toBe(true); return !!next.segs[next.segs.length - 1].level; };
    expect([joined(begun(short)), joined(short)]).toEqual([false, true]);
    const changed = reads(begun(full), [vols(['one'])]);
    expect(changed.segs[changed.segs.length - 1].level).toBe(true);
  });

  it('every reading of a stored plan stands on a day, so it is finished when the last of them is read', () => {
    let tried = 0;
    for (const { runs } of [DEC, NOV]) {
      for (const run of /** @type {any[]} */ (runs)) {
        const all = run.tracks.flatMap((/** @type {any} */ t) => t.items.map((/** @type {any} */ it) => it.k));
        expect([run.id, keys(run).flat().sort()]).toEqual([run.id, [...all].sort()]);
        const last = all[all.length - 1], ticks = Object.fromEntries(all.slice(0, -1).map((/** @type {string} */ k) => [k, run.start]));
        const open = { ...run, status: 'running', ticks };
        delete open.finished;
        expect(runStatus(open, NOW).finished).toBe(false);
        expect(tickItem(open, last, '2026-12-24', 1).status).toBe('finished');
        tried++;
      }
    }
    expect(tried).toBeGreaterThanOrEqual(45);
  });
});

/* ── a plan spread out over more days than it has readings: some days hold nothing ──
   The week strip, the days in a row and the month calendar follow what the Today card told him on each date. Ruth's 4 chapters over
   7 days, made Thursday Nov 26 2026, stand on days 1, 3, 5 and 7; the next reading follows the date the last one was finished. */
const ruth = () => newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: [1, 2, 3, 4].map((c) => ({ k: 'ruth:' + c, w: 600 })) }], pace: { mode: 'days', n: 7 } }, at('2026-11-26'));
const read = (run, ch, date) => tickItem(run, 'ruth:' + ch, date, 1);
const novState = (run, now) => Object.fromEntries(monthCells(run, 2026, 10, now).filter((c) => c.date >= 26).map((c) => [c.date, c.state]));
/** What the Today card said on each date from the 26th to the day before `now`: the date its next reading fell on. */
const cardSaid = (run, now) => {
  const out = {};
  for (let n = /** @type {number} */ (dayNum('2026-11-26')); n < /** @type {number} */ (dayNum(todayKey(now))); n++) {
    const key = dateOf(n);
    const ticks = Object.fromEntries(Object.entries(run.ticks).filter(([, v]) => v < key));
    out[key] = runStatus({ ...run, ticks }, at(key)).spreadOn;
  }
  return out;
};

describe('a spread-out plan\'s past follows what the reader was told', () => {
  // A reader behind the plan gets no rest day (second review): Ruth 1 read a day late is followed by Ruth 2 the next day.
  it('A: Ruth 1 read a day late Friday, Ruth 2 Saturday as offered, rest Sunday, Ruth 3 Monday: 3 days in a row', () => {
    let run = read(ruth(), 1, '2026-11-27');
    expect(runStatus(run, at('2026-11-28')).spreadOn).toBe('');   // Saturday: Ruth 2 today, not "Nothing to read today"
    run = read(run, 2, '2026-11-28');
    expect(runStatus(run, at('2026-11-29')).spreadOn).toBe('2026-11-30');   // back on schedule: Sunday rests
    run = read(run, 3, '2026-11-30');
    const now = at('2026-12-01');
    expect(cardSaid(run, now)).toMatchObject({ '2026-11-28': '', '2026-11-29': '2026-11-30' });
    expect(novState(run, now)).toEqual({ 26: 'missed', 27: 'read', 28: 'read', 29: 'none', 30: 'read' });
    expect(streak(run, now).inRow).toBe(3);
  });

  it('B: Ruth 1 Thursday, Ruth 2 Friday (its empty day), Ruth 3 Sunday: Saturday is a rest day, 3 days in a row', () => {
    let run = read(ruth(), 1, '2026-11-26');
    run = read(run, 2, '2026-11-27');
    expect(runStatus(run, at('2026-11-28')).spreadOn).toBe('2026-11-29');
    run = read(run, 3, '2026-11-29');
    const now = at('2026-11-30');
    expect(novState(run, now)).toEqual({ 26: 'read', 27: 'read', 28: 'none', 29: 'read', 30: 'today' });
    expect(streak(run, now).inRow).toBe(3);
  });

  it('a date is missed exactly when the card had a reading due that day and none was read', () => {
    let run = read(ruth(), 1, '2026-11-26');
    run = read(run, 2, '2026-11-30');   // two days late
    const now = at('2026-12-04');
    const said = cardSaid(run, now);
    const cells = [...monthCells(run, 2026, 10, now), ...monthCells(run, 2026, 11, now).map((c) => ({ ...c, date: c.date + 30 }))];
    for (const [key, spreadOn] of Object.entries(said)) {
      const n = /** @type {number} */ (dayNum(key)) - /** @type {number} */ (dayNum('2026-11-01')) + 1;
      const cell = cells.find((c) => c.date === n);
      const readThen = Object.values(run.ticks).includes(key);
      expect([key, cell.state]).toEqual([key, readThen ? 'read' : spreadOn > key ? 'none' : 'missed']);
    }
  });
});

const book = (b, n, days) => newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: Array.from({ length: n }, (_, i) => ({ k: b + ':' + (i + 1), w: 600 })) }], pace: { mode: 'days', n: days } }, at('2026-11-26'));
const layout = (run) => Array.from({ length: run.tracks ? 99 : 0 }, (_, d) => d).filter((d) => d < runStatus(run, at('2026-11-26')).total).map((d) => dayItems(run, d).map((it) => it.k).join());
const firstReading = (run, now) => schedule(run, now).find((d) => d.items.length).date;

describe('a plan that opens with empty days', () => {
  it('is at Day 1 with nothing late, and its first reading comes on its own day', () => {
    for (const [b, n, days, firstDay] of [['2pet', 3, 7, 1], ['jude', 1, 7, 3], ['obad', 1, 3, 1]]) {
      const run = book(b, n, days);
      expect(hasEmptyDays(run)).toBe(true);
      expect(layout(run).findIndex((l) => l)).toBe(firstDay);
      const thu = at('2026-11-26');
      const st = runStatus(run, thu);
      expect(st.todayDay).toBe(0);
      expect(st.late).toBe(0);
      expect(st.behind).toBe(0);
      expect(st.spreadOn).toBe(dateOf(/** @type {number} */ (dayNum('2026-11-26')) + firstDay));
      expect(firstReading(run, thu)).toBe(st.spreadOn);
      const card = planNow({ ...run }, thu);
      expect([card.state, card.line.includes('1 of ' + days)]).toEqual(['rest', true]);
      // On the layout's first reading day the reading is today's, on Day firstDay + 1.
      const due = at(st.spreadOn);
      const then = runStatus(run, due);
      expect(then.spreadOn).toBe('');
      expect(then.todayDay).toBe(firstDay);
      expect(then.todayItems.map((it) => it.k)).toEqual([b + ':1']);
      expect(then.late).toBe(0);
    }
  });
});

describe('a paused or stopped spread-out plan keeps its day', () => {
  it('Ruth 1 read Thursday, paused Friday: Day 2 on Friday, Saturday, Sunday and after resuming on Monday', () => {
    let run = tickItem(book('ruth', 4, 7), 'ruth:1', '2026-11-26', 1);
    run = pauseRun(run, at('2026-11-27'));
    const days = ['2026-11-27', '2026-11-28', '2026-11-29'].map((d) => runStatus(run, at(d)).todayDay + 1);
    const mon = at('2026-11-30');
    const resumed = resumeRun(run, mon);
    expect([...days, runStatus(resumed, mon).todayDay + 1]).toEqual([2, 2, 2, 2]);
    const card = planNow({ ...run }, at('2026-11-29'));
    expect([card.state, card.line.includes('2 of 7')]).toEqual(['paused', true]);
  });
});

describe('a late reader on a spread-out plan gets the next reading today', () => {
  it('a reader who starts late catches up: reading on each day offered, the plan finishes on its target', () => {
    let run = book('ruth', 4, 7);
    const target = run.target;
    // Ruth 1 two days late (Saturday), then whatever the card offers, read on the day it is offered.
    let n = /** @type {number} */ (dayNum('2026-11-28'));
    run = tickItem(run, 'ruth:1', dateOf(n), 1);
    const finishes = [];
    for (n++; n < (dayNum('2026-12-20') ?? 0); n++) {
      const st = runStatus(run, at(dateOf(n)));
      if (st.finished) break;
      finishes.push(st.projected);
      if (st.spreadOn) continue;
      for (const it of st.todayItems) run = tickItem(run, it.k, dateOf(n), 1);
    }
    expect(Object.entries(run.ticks).sort((a, b) => a[0].localeCompare(b[0]))).toEqual([['ruth:1', '2026-11-28'], ['ruth:2', '2026-11-29'], ['ruth:3', '2026-11-30'], ['ruth:4', '2026-12-02']]);
    expect(target).toBe('2026-12-02');
    // Each read day brings the finish closer (the old rule kept it two days late on every read): Thu Dec 3, then on time.
    expect(finishes).toEqual(['2026-12-03', '2026-12-02', '2026-12-02', '2026-12-02']);
  });
});

/** mulberry32. @param {number} seed */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One seeded history: [run at the end, what the card said each day, the dates read, the target changes made]. */
function history(seed) {
  const r = rng(seed);
  const n = 2 + Math.floor(r() * 10), days = 2 * n + 2 + Math.floor(r() * 25);
  const weekdays = r() < 0.7 ? undefined : Array.from({ length: 7 }, (_, i) => i === 3 || r() < 0.7);
  let run = newRun({ plan: 'custom', weekdays, tracks: [{ kind: 'bible', by: 'count', items: Array.from({ length: n }, (_, i) => ({ k: 'james:' + (i + 1), w: 500 })) }], pace: { mode: 'days', n: days } }, at('2026-12-01'));
  if (!hasEmptyDays(run)) return null;
  const startN = /** @type {number} */ (dayNum(run.start));
  /** @type {Map<string, { rest: boolean, done: boolean, paused: boolean, reading: boolean, finished: boolean }>} */ const shown = new Map();
  const read = new Set();
  let changes = 0;
  const span = Math.max(4, days - 3 - Math.floor(r() * 6));
  for (let t = startN; t < startN + span; t++) {
    const key = dateOf(t), now = at(key);
    const p = r();
    if (run.paused) { if (p < 0.4) { run = resumeRun(run, now); changes++; } }
    else if (p < 0.07) { run = catchUp(run, now); changes++; }
    else if (p < 0.14) { run = changePace(run, { mode: 'by', date: dateOf(t + 2 + Math.floor(r() * 25)) }, now); changes++; }
    else if (p < 0.18) run = pauseRun(run, now);
    if (!run.paused) {
      const st = runStatus(run, now), q = r();
      if (!st.finished && !st.doneToday && ((!st.spreadOn && q < 0.55) || (st.spreadOn && q < 0.08))) {
        for (const it of st.todayItems) run = tickItem(run, it.k, key, 1);
        read.add(key);
      }
    }
    const st = runStatus(run, now);
    shown.set(key, { rest: !!st.spreadOn, done: st.doneToday, paused: st.paused, reading: isReadingDay(run, t), finished: st.finished });
  }
  return { run, shown, read, changes, endN: startN + span };
}

describe('a spread-out plan\'s past says what the card said, whatever the target did later', () => {
  it('seeded histories with Catch me up, Finish by changes and pauses: 0 days flip between rest and missed', () => {
    let flips = 0, checked = 0, changes = 0, plans = 0;
    const seen = [];
    for (let seed = 1; seed <= 60; seed++) {
      const h = history(seed);
      if (!h) continue;
      const end = at(dateOf(h.endN));
      if (runStatus(h.run, end).finished) continue;   // a finished plan marks nothing missed
      plans++;
      changes += h.changes;
      /** @type {Map<string, string>} */ const cells = new Map();
      for (const [y, m] of [[2026, 11], [2027, 0], [2027, 1]]) for (const c of monthCells(h.run, y, m, end)) cells.set(dateOf(/** @type {number} */ (dayNum(y + '-' + String(m + 1).padStart(2, '0') + '-01')) + c.date - 1), c.state);
      const week = new Map(streak(h.run, end).week.map((w) => [w.date, w.missed]));
      for (const [key, s] of h.shown) {
        if (s.paused || s.done || s.finished || !s.reading || h.read.has(key)) continue;
        const want = s.rest ? 'none' : 'missed';
        checked++;
        if (cells.get(key) !== want) { flips++; if (seen.length < 5) seen.push(seed + ' ' + key + ' said ' + want + ', calendar ' + cells.get(key)); }
        if (week.has(key) && week.get(key) !== (want === 'missed')) { flips++; if (seen.length < 5) seen.push(seed + ' ' + key + ' week strip'); }
      }
    }
    expect(plans).toBeGreaterThan(12);
    expect(changes).toBeGreaterThan(16);
    expect(checked).toBeGreaterThan(120);
    expect(seen).toEqual([]);
    expect(flips).toBe(0);
  });
});

describe('a reading unticked and ticked again', () => {
  it('Ruth over 20 days: the Dec 13 reading unticked Dec 21, ticked again Dec 26; Catch me up on Dec 15, 17 or 23 changes no past day', () => {
    const cells = (/** @type {any} */ r, /** @type {string} */ now) => monthCells(r, 2026, 11, at(now)).filter((c) => c.date < 27).map((c) => c.state);
    /** @param {string | null} caught */
    const live = (caught) => {
      let run = newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: [1, 2, 3, 4].map((c) => ({ k: 'ruth:' + c, w: 600 })) }], pace: { mode: 'days', n: 20 } }, at('2026-12-01'));
      /** @type {Record<string, string[]>} */ const seen = {};
      for (let n = /** @type {number} */ (dayNum('2026-12-01')); n <= /** @type {number} */ (dayNum('2026-12-26')); n++) {
        const key = dateOf(n), now = at(key);
        if (key === caught) run = catchUp(run, now);
        if (key === '2026-12-21') run = untickItem(run, /** @type {string} */ (Object.keys(run.ticks).find((k) => run.ticks[k] === '2026-12-13')), now);
        const st = runStatus(run, now);
        // What the card offers, read on the day it is offered, up to Dec 13; Ruth 3 again on Dec 26.
        if ((key <= '2026-12-13' && !st.doneToday && !st.spreadOn) || key === '2026-12-26') for (const it of st.todayItems) run = tickItem(run, it.k, key, 1);
        if (key === '2026-12-21' || key === '2026-12-26') seen[key] = cells(run, key);
      }
      expect(run.ticks).toEqual({ 'ruth:1': '2026-12-03', 'ruth:2': '2026-12-08', 'ruth:3': '2026-12-26' });
      return seen;
    };
    const plain = live(null);
    expect(plain['2026-12-21'].slice(12, 20)).toEqual(Array(8).fill('missed'));   // Dec 13 to 20: Ruth 3 not read
    for (const caught of ['2026-12-15', '2026-12-17', '2026-12-23']) expect(live(caught)).toEqual(plain);
  });
});

describe('a day off stays off when the reading days change', () => {
  it('Jude over Tue–Sat from Tue Dec 1: Sun and Mon Dec 6 and 7 (days off) are not missed after the days change to Sun/Mon/Wed/Thu and then every day', () => {
    let run = newRun({ plan: 'custom', weekdays: [false, false, true, true, true, true, true], tracks: [{ kind: 'bible', by: 'count', items: [1, 2, 3].map((c) => ({ k: 'jude:' + c, w: 500 })) }], pace: { mode: 'days', n: 9 } }, at('2026-12-01'));
    run = changePace(run, { mode: 'by', date: '2026-12-20' }, at('2026-12-04'));
    const cells = (/** @type {any} */ r) => Object.fromEntries(monthCells(r, 2026, 11, at('2026-12-10')).filter((c) => c.date <= 9).map((c) => [c.date, c.state]));
    const before = cells(run);
    expect(before).toMatchObject({ 6: 'none', 7: 'none' });
    expect(isReadingDay(run, /** @type {number} */ (dayNum('2026-12-06')))).toBe(false);
    run = changeWeekdays(run, [true, true, false, true, true, false, false], at('2026-12-10'));   // Sun, Mon, Wed, Thu
    expect(cells(run)).toMatchObject({ 6: 'none', 7: 'none' });
    run = changeWeekdays(run, [true, true, true, true, true, true, true], at('2026-12-10'));
    expect(isReadingDay(run, /** @type {number} */ (dayNum('2026-12-06')))).toBe(true);
    expect(cells(run)).toEqual(before);
    // The week strip of Dec 6 to 9 says the same: Sunday and Monday are not missed.
    const week = streak(run, at('2026-12-10')).week.filter((d) => d.date >= '2026-12-06' && d.date <= '2026-12-07');
    expect(week.map((d) => d.missed)).toEqual([false, false]);
  });
});

/* ── the plans the app itself stored ──
   One line a plan: how many readings each of its first days holds, its calendar up to now (at most six weeks; r read, m missed, - nothing due,
   t today), and the days in a row. A plan he has begun must read the same in every later build. */
describe('a plan an earlier build stored keeps its days and its past', () => {
  it.each([
    ['the build of 11-16', NOV, {
      'st-ontrack': '343334333433343334333433343334 rrrrrt 5',
      'st-donetoday': '343334333433343334333433343334 rrrrrt 6',
      'st-missed1': '343334333433343334333433343334 rrrrmt 0',
      'st-missed3': '343334333433343334333433343334 rrrrrmmmt 0',
      'st-paused': '343334333433343334333433343334 rrrrrrr---t 7',
      'st-notstarted': '343334333433343334333433343334  0',
      'st-finished': '1111 rrrt 4',
      'st-stopped': '343334333433343334333433343334 rrrrrrrrrrmmmmmmmmmmt 0',
      'st-custom': '1223112222 rrrrt 4',
    }],
    ['the build of 11-26, spread out', SPREAD, {
      'sp-schedule': '001000001000001000001000 --r-----r-----t 2',
      'sp-eager': '000100000001000000100000001000 r-r-r-r-------t 0',
      'sp-late': '001000001000001000001000001000 -r-------r-r--t 0',
      'sp-weekdays': '00010000010000001000 r-------mm--mmt 0',
      'sp-paused': '00001000000000100000 -------mmmmmmmt 0',
      'pre-scattered': '000010000000100000001000000001 ----r-------r-------r--------r-------r-t 5',
    }],
    ['the build of 12-22', DEC, {
      'st-lateButReading': '111111111111111111111111111111 rrrrrrmmmmrrt 2',
      'st-weekdaysOnly': '111111111111111111111111111111 rrrrmmmm--mt 0',
      'st-byDateMissed': '121211121222121222221222131222 rrrrrrmmmmt 0',
      'st-byDatePassed': '122111121112 rrrrmmmmmmmmmmt 0',
      'st-resumed': '111111111111111111111111111111 rrrrr----rrrt 8',
      'st-finishedLongAgo': '1111 rrrr------------------------------------t 0',
      'st-stoppedPaused': '111111111111111111111111111111 rrrrrrmm------------t 0',
      'st-mixedSide': '554333334323 rrrrt 4',
      'st-mixedSerial': '22222122222 rrrt 3',
      'st-credited': '222222222222222222222212222222 rrrrrrt 6',
      'st-spread': '10001000010001 r---rt 2',
      'st-spreadBehind': '100010010001 r---mmmmmt 0',
      'st-paceChanged': '1111134334333 rrrrrrrrrrt 10',
      'st-spreadThenDays': '100010001001 r--mrmmmt 0',
      'st-caughtUp': '222222222222222222222212222222 rrrrrrmmmrrrt 3',
      'st-spreadOut': '222222222322222232222223222222 rrrrrrmmmrrrt 3',
      'st-collection': '31122312211111111111111 rrrt 3',
      'st-volumes': '424112212221212333113121141212 rrrrt 4',
      'st-fromWhereIAm': '111110111111110111111111011111 rrt 2',
      'st-rp1': '343334333433343334333433343334 --mmmmmmmmmmmmmmmmmmmmmmmmmmmmt 0',
    }],
  ])('%s', (_build, fix, said) => {
    const now = new Date(fix.now), today = /** @type {number} */ (dayNum(todayKey(now))), letter = { read: 'r', missed: 'm', none: '-', today: 't', ahead: 'a' };
    const line = (run) => {
      let past = '';
      for (let n = Math.max(dayNum(run.start), today - 41); n <= today; n++) { const [y, m, d] = dateOf(n).split('-').map(Number); past += letter[monthCells(run, y, m - 1, now)[d - 1].state]; }
      return planDays(run).slice(0, 30).map((_, d) => dayItems(run, d).length).join('') + ' ' + past + ' ' + streak(run, now).inRow;
    };
    expect(Object.fromEntries(fix.runs.filter((r) => r.id in said).map((r) => [r.id, line(r)]))).toEqual(said);
  });
});
