/* plan-engine (mw18): the reading-plan engine that follows the reader.
   Pins the brief's §5.4 list: rp1's table reproduced, a rerun starts clean, flexible today, Catch me up,
   Spread it out, Pause / Resume, a pace change keeps the ticks, manual marks, DST and a bad date. */

import { describe, it, expect } from 'vitest';
import { schedule,
  dayNum, dateOf, todayKey, cutPoints, planDays, dayItems, newRun, runStatus, tickItem,
  markDay, catchUp, spreadOut, changePace, pauseRun, resumeRun, monthCells, isReadingDay,
  resumeAt, startFrom,
} from './plan-engine.js';
import { BIBLE_BOOKS } from './canon-books.js';

const at = (s, h = 9) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, h); };
const bibleItems = () => BIBLE_BOOKS.flatMap(([bid, , n]) => Array.from({ length: Number(n) }, (_, i) => ({ k: bid + ':' + (i + 1), w: 600 })));
/** Day d (from 0) of the classic one-year split: chapters [round(d * 1189 / 365), round((d + 1) * 1189 / 365)). */
const classicDay = (d) => bibleItems().slice(Math.round(d * 1189 / 365), Math.round((d + 1) * 1189 / 365)).map((it) => it.k);
const title = (bid) => (BIBLE_BOOKS.find((b) => b[0] === bid) || [])[1];
const bibleYear = (now) => newRun({ plan: 'bible-year', tracks: [{ kind: 'bible', by: 'count', items: bibleItems() }], pace: { mode: 'days', n: 365 } }, now);
const readDay = (run, d, date) => dayItems(run, d).reduce((r, it) => tickItem(r, it.k, date, 1), run);

describe('dates', () => {
  it('round-trips calendar dates and refuses impossible ones', () => {
    expect(dateOf(/** @type {number} */ (dayNum('2026-10-22')))).toBe('2026-10-22');
    expect(dayNum('2026-02-30')).toBeNull();
    expect(dayNum('garbage')).toBeNull();
  });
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
  it('by words, each day carries about the same words even when items differ 60-fold', () => {
    const items = [80, 5000, 80, 80, 80, 2400, 2500, 80, 80, 5000, 90, 100].map((w, i) => ({ k: 'v:' + i, w, t: 'L' + i }));
    const pts = cutPoints(items, 0, items.length, 4, 'words');
    expect(pts[0]).toBe(0);
    expect(pts[pts.length - 1]).toBe(items.length);
    for (let d = 0; d < 4; d++) expect(pts[d + 1]).toBeGreaterThan(pts[d]);   // no empty day
  });
  it('a new words cut leaves no day empty, and spreads a short one-track plan over its days', () => {
    const five = [100, 200, 300, 400, 500].map((w, i) => ({ k: 'v:' + i, w, t: 'L' + i }));
    expect(cutPoints(five, 0, 5, 5, 'words')).toEqual([0, 2, 3, 4, 5, 5]);   // the old cut: the last day went empty
    expect(cutPoints(five, 0, 5, 5, 'words', { fit: true })).toEqual([0, 1, 2, 3, 4, 5]);
    const three = [500, 3000, 800].map((w, i) => ({ k: 'v:' + i, w, t: 'L' + i }));
    expect(cutPoints(three, 0, 3, 7, 'words')).toEqual([0, 1, 2, 3, 3, 3, 3, 3]);   // old: bunched at the front
    expect(cutPoints(three, 0, 3, 7, 'words', { fit: true, spread: true })).toEqual([0, 1, 1, 1, 2, 2, 2, 3]);   // days 1, 4 and 7
    expect(cutPoints(three, 0, 3, 7, 'words', { fit: true })).toEqual([0, 1, 2, 3, 3, 3, 3, 3]);   // side by side: ends sooner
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
  it('a new run starts clean: nothing read before it counts (a rerun is not done on day one)', () => {
    const run = bibleYear(at('2026-10-01'));
    const st = runStatus(run, at('2026-10-01'));
    expect(st.day).toBe(0);
    expect(st.doneDays).toBe(0);
    expect(st.finished).toBe(false);
  });

  it('today is the next unfinished day: three missed days cost nothing but move the finish', () => {
    let run = bibleYear(at('2026-10-01'));
    run = readDay(run, 0, '2026-10-01');
    const st = runStatus(run, at('2026-10-05'));
    expect(st.day).toBe(1);                       // not day 4: the reader resumes where they stopped
    expect(st.behind).toBe(3);                    // Oct 2, 3, 4 read nothing
    expect(st.projected).toBe(dateOf(/** @type {number} */ (dayNum(run.target)) + 3));
  });

  it('Catch me up moves the planned finish to the projected one; nothing is behind after', () => {
    let run = readDay(bibleYear(at('2026-10-01')), 0, '2026-10-01');
    run = catchUp(run, at('2026-10-05'));
    const st = runStatus(run, at('2026-10-05'));
    expect(st.behind).toBe(0);
    expect(st.day).toBe(1);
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

  it('a pause made before a later start moves the finish only by the reading days after the start', () => {
    let run = bibleYear(at('2026-11-26'));
    run = { ...run, start: '2026-12-15' };
    const target = run.target;
    run = pauseRun(run, at('2026-11-26'));
    const early = resumeRun(run, at('2026-12-01'));     // paused and resumed, all before the start
    expect(early.target).toBe(target);
    expect(early.pauses || []).toEqual([]);
    const late = resumeRun(run, at('2026-12-18'));      // Dec 15-17 were reading days lost
    expect(late.target).toBe(dateOf(/** @type {number} */ (dayNum(target)) + 3));
    expect(late.pauses.at(-1)).toEqual(['2026-12-15', '2026-12-17']);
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
  it('where a date holds another number than the rest, every day keeps its date', () => {
    const run = tickItem({ ...john(), dates: { '2026-12-26': 1 } }, 'john:3', '2026-12-22', 1);   // Thursday's on Tuesday
    expect(schedule(run, at('2026-12-22')).slice(0, 5).map((d) => d.date)).toEqual(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
  });
  it('a day read on Friday is done on the Thursday evening of a reader who flew west over the date line', () => {
    let run = john();
    for (const [c, d] of [[1, 22], [2, 23], [3, 24], [4, 25]]) run = tickItem(run, 'john:' + c, '2026-12-' + d, 1);
    expect([now(run, '2026-12-24')[1], now(run, '2026-12-25')[1], now(run, '2026-12-26')[1]]).toEqual([true, true, false]);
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
  it('side by side: every day has some Bible and some letters, and both end on the last day', () => {
    const run = newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: gen }, { kind: 'letters', by: 'words', items: letters }], share: 'side', pace: { mode: 'days', n: 6 } }, at('2026-10-22'));
    for (let d = 0; d < 6; d++) {
      const its = dayItems(run, d);
      expect(its.some((it) => !it.t)).toBe(true);
      expect(its.some((it) => it.t)).toBe(true);
    }
  });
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

/* n354b (hub call 2026-10-23 19:30): a plan with letters can start where the reader is. The next unread is the
   first letter, in the plan's own order, the reader has not marked read; no offer when nothing is read yet, or
   when that letter is already the plan's first. */
describe('start where I am (n354b)', () => {
  const L = (id, t) => ({ k: 'one:' + id, w: 100, t: t || 'Letter ' + id, s: 'V1' });
  const letters = { kind: 'letters', by: 'words', items: [L('a'), L('b'), L('c'), L('d')] };
  const bible = { kind: 'bible', by: 'count', items: [{ k: 'genesis:1', w: 600 }, { k: 'genesis:2', w: 600 }] };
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

  it('looks at the letters only: Bible chapters read or not change nothing', () => {
    const isRead = (bid, cid) => bid === 'genesis' || (bid === 'one' && cid === 'a');
    expect(resumeAt([bible, letters], isRead)).toEqual({ k: 'one:b', t: 'Letter b', skipped: 1 });
    expect(resumeAt([bible], () => true)).toBeNull();
  });

  it('startFrom drops the letters before it from their track and leaves the rest alone', () => {
    const out = startFrom([bible, letters], 'one:c');
    expect(out[0]).toBe(bible);
    expect(out[1].items.map((it) => it.k)).toEqual(['one:c', 'one:d']);
    expect(letters.items).toHaveLength(4);                      // not mutated
    expect(startFrom([letters], 'one:zz')[0]).toBe(letters);    // a key it does not hold changes nothing
  });

  it('a run started from there opens on that letter', () => {
    const run = newRun({ plan: 'volumes', tracks: startFrom([letters], 'one:c'), pace: { mode: 'items', n: 1 } }, at('2026-10-23'));
    expect(dayItems(run, 0).map((it) => it.k)).toEqual(['one:c']);
    expect(planDays(run)).toHaveLength(2);
  });
});
