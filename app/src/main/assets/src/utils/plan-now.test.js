// @ts-nocheck
/* plan-now over 36 plans the app wrote before the redesign (stores/plan-runs-31a76523e.fixture.json, written by the code
   of 31a76523e on 2026-12-22, a Tuesday, with what that build said of each): every one opens on the same day with the
   same checks. Then the one rule of a missed day, both ways. */
import { describe, it, expect } from 'vitest';
import FIX from '../stores/plan-runs-31a76523e.fixture.json';
import { settle, planNow, planDaysView, missedNote, answered, readingsLabel, amountOf, perDay, dayWord, longDate, nearDate, countsText, dayOf, finishedFacts, lastRead, lengthText } from './plan-now.js';
import { newRun, runStatus, tickItem, dayItems, dayNum, todayKey, totalDays, markDay, planDays, changeWeekdays, changePace, pauseRun, resumeRun, missedDates } from '../data/plan-engine.js';
import { bibleItems, startPlan, collectionItems } from '../data/plan-catalog.js';

const NOW = new Date(FIX.now);
const R = Object.fromEntries(FIX.runs.map((r) => [r.id.slice(3), r]));
const clone = (x) => JSON.parse(JSON.stringify(x));
const at = (n) => { const d = new Date(NOW.getTime()); d.setDate(d.getDate() + n); return d; };
const key = (n) => todayKey(at(n));
/** Read the whole of what the plan offers on date offset n. */
const read = (run, n) => { for (const it of runStatus(run, at(n)).todayItems) run = tickItem(run, it.k, key(n), at(n).getTime()); return run; };
const view = (id, now = NOW) => planNow(settle(clone(R[id]), now), now);
const BY = ['byDateMissed', 'byDatePassed'];   // the two whose days give way

describe('plans people have open as they left them', () => {
  it.each(FIX.runs.map((r) => [r.id.slice(3), r]))('%s: same day, same checks, today\'s readings the same', (id, run) => {
    const was = FIX.was[run.id], now = settle(clone(run), NOW), v = planNow(now, NOW), st = runStatus(now, NOW);
    expect(Object.keys(now.ticks)).toEqual(Object.keys(run.ticks));
    expect(now.ticks).toEqual(run.ticks);
    expect(st.day).toBe(was.day);
    if (!BY.includes(id)) { expect(st.total).toBe(was.total); expect(v.readings.map((r) => r.k)).toEqual(was.today); }
    expect([v.state === 'paused' || (run.status === 'stopped' && !!run.paused), v.state === 'finished', v.state === 'soon']).toEqual([was.paused, was.finished, was.notStarted]);
    expect(v.readings.every((r) => r.name && !/undefined|null|NaN/.test(r.name + r.from))).toBe(true);
    expect(v.line).not.toMatch(/undefined|null|NaN|behind/);
  });

  it('one saved with no list of checks is one with nothing read, also on a day off', () => {
    for (const [id, now] of [['neverRead', NOW], ['weekdaysOnly', at(4)]]) {
      const { ticks: _none, ...run } = clone(R[id]);
      expect(planNow(settle(run, now), now)).toEqual(planNow(settle({ ...run, ticks: {} }, now), now));
    }
  });

  it('settling is done once: a second time, the same morning or an hour later, changes nothing', () => {
    for (const run of FIX.runs) { const a = settle(clone(run), NOW); expect(settle(a, NOW)).toBe(a); expect(settle(a, new Date(NOW.getTime() + 3600e3))).toBe(a); }
  });

  it('say one thing each', () => {
    const say = (id) => { const v = view(id); return [v.state, v.label, v.line, v.right, v.title, v.when].join(' | '); };
    expect(Object.fromEntries(['ontrack', 'donetoday', 'partway', 'missed3', 'weekdaysOnly', 'paused', 'resumed', 'notstarted', 'neverRead', 'finished', 'stopped', 'mixedSide', 'someLetters', 'spread', 'credited', 'rp1'].map((k) => [k, say(k)]))).toMatchInlineSnapshot(`
      {
        "credited": "today | Today | Day 11 of 45 · finishes January 25, 2027 | 10 min | Matthew 21-22 | Today",
        "donetoday": "done | Day 7 is done | Day 7 of 30 · finishes January 14, 2027 | 10 min | Psalms 36-40 | Tomorrow",
        "finished": "finished | You finished it | Finished December 22 |  |  | Today",
        "missed3": "today | Today | Day 7 of 45 · finishes January 29, 2027 | 10 min | Matthew 13-14 | Today",
        "mixedSide": "today | Today | Day 5 of 12 · finishes December 29 | 8 min | Genesis 5 and 2 letters | Today",
        "neverRead": "today | Today | Day 1 of 30 · finishes January 20, 2027 | 5 min | Psalms 1-5 | Today",
        "notstarted": "soon | Day 1 | Starts December 26 · finishes January 25, 2027 | 3 min | Proverbs 1 | Saturday",
        "ontrack": "today | Today | Day 6 of 365 · finishes December 16, 2027 | 15 min | Genesis 17-20 | Today",
        "partway": "today | Today | Day 5 of 45 · finishes January 31, 2027 | 4 min left | Matthew 9-10 | Today",
        "paused": "paused | Waiting for you | Paused on December 19, at day 9 of 260 | 4 min | Matthew 9 | Today",
        "resumed": "today | Today | Day 9 of 31 · finishes January 13, 2027 | 1 min | Proverbs 9 | Today",
        "rp1": "today | Today | Day 7 of 365 · finishes December 15, 2027 | 9 min | Genesis 21-23 | Today",
        "someLetters": "today | Today | Day 3 of 6 · finishes December 25 | 1 min | A Day in The Lord | Today",
        "spread": "rest | No reading today | Day 6 of 14 · finishes December 30 | 3 min | Ruth 3 | Saturday",
        "stopped": "stopped | Waiting for you | Stopped on December 16, at day 11 of 30 | 6 min | Psalms 51-55 | Today",
        "weekdaysOnly": "today | Today | Day 5 of 260 · finishes December 14, 2027 | 5 min | Matthew 5 | Today",
      }
    `);
  });
});

describe('a missed day: what you set stays, the other gives way', () => {
  const luke = (pace, days) => { let r = newRun({ plan: 'custom', name: 'Luke and Acts', tracks: [{ kind: 'bible', by: 'words', items: bibleItems('luke').concat(bibleItems('acts')) }], pace }, at(-days)); for (let d = -days; d < 0; d++) r = read(r, d); return r; };

  it('an amount a day: the finish moves, said once, gone with the next reading', () => {
    const run = settle(luke({ mode: 'minutes', n: 10 }, 5), at(3));
    const note = missedNote(run, at(3));
    expect(note.days).toBe(3);
    expect(note.text).toBe('You missed 3 days, so it finishes 3 days later.');
    expect(note.other.text).toBe('Finish ' + nearDate(runStatus(luke({ mode: 'minutes', n: 10 }, 5), at(0)).projected, NOW) + ' instead');
    const st = runStatus(run, at(3));
    const one = tickItem(run, st.todayItems[0].k, key(3), 1);
    expect(missedNote(one, at(3))).toBe(null);
    expect(planNow(one, at(3)).missed).toBe(null);
    expect(missedNote(settle(one, at(4)), at(4))).toBe(null);
  });

  it('fewer minutes are offered only where they finish later: a plan with a day to spare for every reading has nothing to give', () => {
    const john = (days) => { let r = newRun({ plan: 'john', name: 'John', tracks: [{ kind: 'bible', by: 'words', items: bibleItems('john') }], pace: { mode: 'by', date: key(days) } }, at(-5)); for (let d = -5; d < 0; d++) r = read(r, d); return settle(r, at(3)); };
    for (const days of [10, 14, 18, 22, 26, 30]) {
      const run = john(days), note = missedNote(run, at(3));
      if (note && note.other) expect(runStatus(note.other.change(run, at(3)), at(3)).projected > runStatus(run, at(3)).projected, days + ' days: ' + note.text + ' ' + note.other.text).toBe(true);
    }
    expect(missedNote(john(10), at(3)).other.text).toMatch(/^Stay at /);
  });

  it('what it says is measured from the finish he was last told: a day read in part, a plan changed or gone on with, a finish date given up', () => {
    const says = (run, n) => { const v = planNow(settle(run, at(n)), at(n)); return [v.missed && v.missed.text, v.finish, v.missed && v.missed.other && v.missed.other.text]; };
    const plus = (day, n) => { const [y, m, d] = day.split('-').map(Number); return todayKey(new Date(y, m - 1, d + n)); };
    const run = luke({ mode: 'minutes', n: 10 }, 5), told = (r, n) => planNow(settle(r, at(n)), at(n)).finish, on = (day) => nearDate(day, NOW);
    // One of today's readings, and then a day away: that day is still to be read, and the one after it was missed.
    const long = luke({ mode: 'minutes', n: 20 }, 5), part = tickItem(long, runStatus(long, at(0)).todayItems[0].k, key(0), 1), was = told(part, 0);
    expect(runStatus(long, at(0)).todayItems.length).toBeGreaterThan(1);
    expect(says(part, 2)).toEqual(['You missed a day, so it finishes ' + on(plus(was, 2)) + ' now.', plus(was, 2), 'Finish ' + on(was) + ' instead']);
    // The whole of it: a day.
    expect(says(read(run, 0), 2)).toEqual(['You missed a day, so it finishes a day later.', plus(told(read(run, 0), 0), 1), 'Finish ' + on(told(read(run, 0), 0)) + ' instead']);
    // Three days missed, then the pace changed: the finish he is told now is the one he set, and nothing was missed since.
    const shorter = answered(changePace(settle(run, at(3)), { mode: 'days', n: 12 }, at(3)), at(3)), then = told(shorter, 3);
    expect(says(shorter, 3)[0]).toBe(null);
    expect(says(shorter, 5)).toEqual(['You missed 2 days, so it finishes 2 days later.', plus(then, 2), 'Finish ' + on(then) + ' instead']);
    // Gone on with after a pause, and not read that day.
    const back = resumeRun(pauseRun(run, at(0)), at(4));
    expect(says(back, 5)).toEqual(['You missed a day, so it finishes a day later.', plus(told(back, 4), 1), 'Finish ' + on(told(back, 4)) + ' instead']);
    // A finish date past keeping: later than that date, not than the days the plan had left.
    for (const n of [14, 16, 18, 22, 30]) {
      const date = key(20), far = settle(luke({ mode: 'by', date }, 5), at(n)), v = planNow(far, at(n)), later = dayNum(v.finish) - dayNum(date);
      expect(far.pace.mode).toBe('minutes');
      expect(v.missed.text).toBe('You missed ' + n + ' days, so it finishes ' + (later === n ? n + ' days later.' : nearDate(v.finish, at(n)) + ' now.'));
    }
  });

  it('the other way keeps the date, and that way leads back', () => {
    const run = settle(luke({ mode: 'minutes', n: 10 }, 5), at(3)), days = totalDays(run);
    const kept = missedNote(run, at(3)).other.change(run, at(3));
    expect(kept.pace.mode).toBe('by');
    expect(runStatus(kept, at(3)).projected).toBe(kept.pace.date);
    expect(runStatus(kept, at(3)).day).toBe(5);
    expect(totalDays(kept)).toBe(days - 3);
    const back = missedNote(kept, at(3));
    expect(back.text).toMatch(/^You missed 3 days\. To finish by .+ it is \d+ minutes a day now\.$/);
    expect(back.other.text).toMatch(/^Stay at \d+ minutes, finish .+$/);
    const again = back.other.change(kept, at(3));
    expect(totalDays(again)).toBe(days);
    expect(missedNote(again, at(3)).text).toBe('You missed 3 days, so it finishes 3 days later.');
  });

  it('a finish date: the days get longer and the date holds; past twice the amount, the amount holds', () => {
    const date = key(20), run = luke({ mode: 'by', date }, 5);
    const back = settle(run, at(3));
    expect(runStatus(back, at(3)).projected).toBe(date);
    expect(Object.keys(back.ticks).length).toBe(Object.keys(run.ticks).length);
    const far = settle(run, at(18));
    expect(far.pace.mode).toBe('minutes');
    expect(runStatus(far, at(18)).projected > date).toBe(true);
    const words = (r, now) => runStatus(r, now).perDay.words;
    expect(words(far, at(18))).toBeLessThan(words(run, at(-1)) * 1.2);
    // The amount it is measured against is the one it was set with, not yesterday's longer one.
    let slow = run;
    for (let d = 0; d < 20; d++) slow = settle(slow, at(d));
    expect(words(slow, at(20))).toBeLessThan(words(run, at(-1)) * 2.1);
  });

  it('a chapter a day by a date that is past keeping: a chapter a day still, and the date it finishes now', () => {
    let run = newRun({ plan: 'john', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('john') }], pace: { mode: 'by', date: key(15) } }, at(-5));
    for (let d = -5; d < -2; d++) run = read(run, d);
    const back = settle(run, at(12)), v = planNow(back, at(12));
    expect([totalDays(run), totalDays(back)]).toEqual([21, 21]);
    expect(v.missed.text).toBe('You missed 14 days, so it finishes 14 days later.');
    const near = settle(run, at(6)), stay = missedNote(near, at(6)).other.change(near, at(6));
    expect(totalDays(stay)).toBe(21);
  });
  it('fewer chapters than days until its date: days missed ask for no more a day, and it offers no less for an earlier end', () => {
    // As a plan was cut until 12-27, over more days than it has chapters. What is left of it is read one a day then, and done before its date.
    const made = newRun({ plan: 'john', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('john') }], pace: { mode: 'days', n: 46 } }, at(-5));
    const run = read({ ...made, pace: { mode: 'by', date: key(40) } }, -5), back = settle(run, at(9));
    expect([totalDays(run), totalDays(back)]).toEqual([46, 23]);
    expect(missedNote(back, at(9))).toMatchObject({ text: 'You missed 12 days. It finishes ' + nearDate(key(28), at(9)) + '.', other: null });
  });

  it('a day off is not a missed day once its weekday is read on again; a day missed after that is', () => {
    const off = [false, true, true, true, true, true, false];   // Saturday and Sunday
    let run = newRun({ plan: 'john', tracks: [{ kind: 'bible', by: 'words', items: bibleItems('john') }], pace: { mode: 'items', n: 1 }, weekdays: off }, at(0));
    for (const n of [0, 1, 2, 3]) run = read(run, n);   // Tuesday to Friday
    let back = run;
    for (const day of [6, 0]) back = changeWeekdays(back, back.weekdays.map((v, i) => v || i === day), at(6));   // on Monday, one after the other
    expect([missedNote(run, at(6)), missedNote(back, at(6)), missedDates(back, at(6)), planDaysView(back, at(6)).past.rows.filter((r) => 'gap' in r)]).toEqual([null, null, [], []]);
    back = read(back, 6);
    expect([missedNote(back, at(8)).text, missedDates(back, at(8))]).toEqual(['You missed a day, so it finishes a day later.', [key(7)]]);
  });

  it('a day off stays one though some of the next reading was read before; what is read on it is that day\'s', () => {
    let run = newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('psalms') }], pace: { mode: 'days', n: 30 }, weekdays: [false, true, true, true, true, true, false] }, at(0));
    for (const n of [0, 1, 2]) run = read(run, n);   // Tuesday to Thursday; on Friday two of five
    for (const k of ['psalms:16', 'psalms:17']) run = tickItem(run, k, key(3), 1);
    const say = (r, n) => { const v = planNow(settle(r, at(n)), at(n)); return [v.state, v.when, v.title].join(' | '); };
    expect([3, 4, 5].map((n) => say(run, n))).toEqual(['today | Today | Psalms 16-20', 'rest | Monday | Psalms 18-20', 'rest | Tomorrow | Psalms 18-20']);
    const more = tickItem(run, 'psalms:18', key(4), 1);
    expect([4, 5, 6].map((n) => say(more, n))).toEqual(['today | Today | Psalms 16-20', 'rest | Tomorrow | Psalms 19-20', 'today | Today | Psalms 16-20']);
  });

  it('a finish date that gives way at the second absence: later than that date, not than one the plan never had', () => {
    let run = newRun({ plan: 'john', tracks: [{ kind: 'bible', by: 'words', items: bibleItems('john') }], pace: { mode: 'by', date: key(17) } }, at(0));
    for (const n of [0, 1, 9, 10]) run = read(settle(run, at(n)), n);
    expect(planNow(run, at(10)).finish).toBe(key(17));
    const back = settle(run, at(14)), v = planNow(back, at(14));
    expect([v.finish, v.missed.text]).toEqual([key(25), 'You missed 3 days, so it finishes ' + nearDate(key(25), at(14)) + ' now.']);
    expect(v.missed.other).toBe(null);
    // Two days sooner the date can still be kept, and both ways lead back to it.
    const early = settle(run, at(12)), there = missedNote(early, at(12)).other, kept = there.change(early, at(12)), stay = missedNote(kept, at(12)).other.change(kept, at(12));
    expect([there.text, planNow(kept, at(12)).finish, missedNote(stay, at(12)).other.text]).toEqual(['Finish ' + nearDate(key(17), at(12)) + ' instead', key(17), there.text]);
    // Read again, it is a plan of so many minutes like any other.
    const on = settle(read(back, 14), at(16));
    expect(missedNote(on, at(16)).text).toBe('You missed a day, so it finishes a day later.');
  });

  it('a finish date, read ahead of: what it said before the missed days is not what it "still" says after them', () => {
    let run = newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('psalms').slice(0, 10) }], pace: { mode: 'by', date: key(9) } }, at(0));
    for (let d = 0; d < 6; d++) run = markDay(run, d, true, at(0));
    expect(planNow(settle(run, at(1)), at(1))).toMatchObject({ finish: key(4), missed: null });
    expect(planNow(settle(run, at(3)), at(3))).toMatchObject({ finish: key(6), missed: { days: 2, text: 'You missed 2 days, so it finishes 2 days later.', other: null } });
  });

  describe('it counts from the finish the page named on the last evening he read', () => {
    const books = (ids, pace, more) => newRun({ plan: 'custom', name: 'x', tracks: [{ kind: 'bible', by: 'count', items: ids.flatMap((id) => bibleItems(id)) }], pace, ...more }, at(0));
    const evening = (run, n) => planNow(settle(run, at(n)), at(n)).finish;
    const back = (run, n) => { const { finish, missed } = planNow(settle(run, at(n)), at(n)); return [finish, missed?.text, missed?.other && missed.other.text]; };
    const said = (n, now) => nearDate(key(n), at(now));

    it('a chapter a day, done before its date: missed days that use up what was to spare', () => {
      const run = read(books(['ruth', 'james'], { mode: 'by', date: key(11) }), 0);
      expect(evening(run, 0)).toBe(key(8));
      expect(back(run, 4)).toEqual([key(11), 'You missed 3 days, so it finishes 3 days later.', null]);
    });

    it('its date gone by', () => {
      const run = read(books(['jonah'], { mode: 'by', date: key(3) }), 0);
      expect(evening(run, 0)).toBe(key(3));
      expect(back(run, 5)).toEqual([key(6), 'You missed 4 days, so it finishes ' + said(6, 5) + ' now.', null]);
    });

    it('the last day only half read', () => {
      let run = read(books(['john'], { mode: 'items', n: 2 }), 0);
      run = tickItem(run, 'john:3', key(1), 1);
      expect(evening(run, 1)).toBe(key(10));
      expect(back(run, 3)).toEqual([key(12), 'You missed a day, so it finishes ' + said(12, 3) + ' now.', 'Finish ' + said(10, 3) + ' instead']);
    });

    it('a plan an earlier version cut with days to spare, which one reading a day finishes sooner', () => {
      const run = read({ ...books(['ruth'], { mode: 'days', n: 12 }), pace: { mode: 'by', date: key(11) } }, 0);
      expect(evening(run, 0)).toBe(key(10));
      expect(back(run, 7)).toEqual([key(9), 'You missed 4 days. It finishes ' + said(9, 7) + '.', null]);
      const long = settle(read(books(['ruth'], { mode: 'days', n: 12 }), 0), at(4)), { other } = missedNote(long, at(4));
      expect([other.text, planNow(other.change(long, at(4)), at(4)).finish]).toEqual(['Finish ' + said(9, 4) + ' instead', key(9)]);
    });

    it('whatever the pace, the weekdays and the days away', () => {
      const kinds = [[['john'], { mode: 'by', date: key(17) }], [['john'], { mode: 'by', date: key(30) }], [['john'], { mode: 'minutes', n: 12 }], [['ruth', 'jude', 'james'], { mode: 'days', n: 8 }], [['ephesians', 'jonah'], { mode: 'items', n: 3 }]];
      for (const [ids, pace] of kinds) for (const weekdays of [undefined, [true, true, false, true, true, true, false]]) {
        let run = read(books(ids, pace, { weekdays }), 0), before = evening(run, 0);
        for (const n of [2, 5, 9, 10, 16]) {
          run = settle(run, at(n));
          const v = planNow(run, at(n)), later = Math.round((new Date(v.finish) - new Date(before)) / 864e5), who = JSON.stringify([ids, pace, weekdays, n]);
          if (v.missed && !/\. To finish by/.test(v.missed.text)) {
            const missed = v.missed.days === 1 ? 'a day' : v.missed.days + ' days', finish = nearDate(v.finish, at(n));
            expect([who, v.missed.text]).toEqual([who, 'You missed ' + missed + (!later ? '. It still finishes ' + finish + '.' : ', so it finishes ' + (later === v.missed.days ? missed + ' later.' : finish + ' now.'))]);
          }
          if (v.state !== 'today') continue;
          run = read(run, n);
          if (runStatus(run, at(n)).finished) break;
          before = evening(run, n);
        }
      }
    });

    it('a plan he went on with, or changed himself, since: from what it said then', () => {
      const run = read(books(['john'], { mode: 'days', n: 21 }), 0);
      const went = resumeRun(pauseRun(run, at(2)), at(6));
      expect([evening(went, 6), ...back(went, 8)]).toEqual([key(25), key(27), 'You missed 2 days, so it finishes 2 days later.', 'Finish ' + said(25, 8) + ' instead']);
      const away = settle(run, at(4));
      expect(back(away, 4)[1]).toBe('You missed 3 days, so it finishes 3 days later.');
      for (const [change, finish] of [[(r) => changePace(r, { mode: 'days', n: 11 }, at(4), 10), 13], [(r) => changePace(r, { mode: 'by', date: key(28) }, at(4)), 23]]) {
        const his = answered(change(away), at(4));
        expect(back(his, 4)).toEqual([key(finish), undefined, undefined]);
        expect(back(his, 6).slice(0, 2)).toEqual([key(finish + 2), 'You missed 2 days, so it finishes 2 days later.']);
        const { other } = missedNote(his, at(6));
        if (other) expect(back(other.change(his, at(6)), 6).slice(0, 2)).toEqual([key(finish), expect.stringMatching(/^You missed 2 days\. To finish by /)]);
      }
    });
  });

  it('a chapter read ahead: the day it was read over is done like any other, and what comes next is tomorrow\'s', () => {
    let run = newRun({ plan: 'john', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('john') }], pace: { mode: 'items', n: 2 } }, at(0));
    for (const c of [1, 2, 5, 6]) run = tickItem(run, 'john:' + c, key(0), 1);
    for (const c of [3, 4]) run = tickItem(run, 'john:' + c, key(1), 1);
    const said = (r, n) => { const v = planNow(r, at(n)); return [v.state, v.title, v.when, v.finish]; };
    expect([said(run, 1), said(run, 2)]).toEqual([['done', 'John 7-8', 'Tomorrow', key(9)], ['today', 'John 7-8', 'Today', key(9)]]);
    run = tickItem(run, 'john:7', key(1), 1);   // and on into it, the same evening
    expect(said(run, 1)).toEqual(['done', 'John 7-8', 'Tomorrow', key(9)]);
  });

  it('a weekday plan says the date, since its days are not the calendar\'s', () => {
    const v = view('weekdaysOnly');
    expect(v.missed.days).toBeGreaterThan(0);
    expect(v.missed.text).toMatch(/^You missed (a day|\d+ days), so it finishes .+ now\.$/);
  });

  it('a plan nobody read from yet begins today; one that is read, paused, stopped or done says nothing', () => {
    const v = view('neverRead');
    expect([v.state, v.line.startsWith('Day 1 of 30'), v.missed]).toEqual(['today', true, null]);
    for (const id of ['ontrack', 'donetoday', 'partway', 'lateButReading', 'paused', 'resumed', 'stopped', 'finished', 'notstarted', 'caughtUp', 'spread', 'rp1']) expect([id, view(id).missed]).toEqual([id, null]);
  });
});

describe('the plan today', () => {
  it('reading on into tomorrow leaves today done', () => {
    let run = clone(R.donetoday);
    const st = runStatus(run, NOW);
    run = tickItem(run, st.todayItems[0].k, key(0), NOW.getTime());
    const v = planNow(run, NOW);
    expect([v.state, v.label, v.when, v.next.k]).toEqual(['done', 'Day 7 is done', 'Tomorrow', st.todayItems[1].k]);
    expect(v.right).toMatch(/min left$/);
    expect(v.finish).toBe(planNow(R.donetoday, NOW).finish);
    // The card says tomorrow; the list under it goes on from the day after, to the same end.
    const ahead = planDaysView(run, NOW).ahead;
    expect(ahead).toEqual(planDaysView(R.donetoday, NOW).ahead);
    expect(ahead[0].when).toBe('Thursday');
  });

  it('lists the days read with their dates and the dates with no reading, and the days ahead with theirs', () => {
    const d = planDaysView(settle(clone(R.missed3), NOW), NOW);
    expect(d.past.days).toBe(6);
    expect(d.past.rows.map((r) => r.gap || r.when)).toEqual(['Dec 13', 'Dec 14', 'Dec 15', 'Dec 16', 'Dec 17', 'Dec 18', 'Dec 19-21']);
    expect(d.ahead.slice(0, 7).map((r) => r.when)).toEqual(['Tomorrow', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday', 'Dec 29']);
    expect(planDaysView(R.paused, NOW).ahead[0].when).toMatch(/^Day \d+$/);
    expect([d.past.label, planDaysView(R.volumes, NOW).past.label, planDaysView(R.mixedSide, NOW).past.label]).toEqual(['Matthew 1-12', '10 letters and a preface', 'Genesis 1-4 and 13 letters']);
  });

  it('missed dates long ago say their year once', () => {
    const run = read(read(startPlan('psalms', NOW), 0), 6);
    const gaps = (r, n) => planDaysView(r, at(n)).past.rows.filter((x) => x.gap).map((x) => x.gap);
    expect(gaps(run, 20)).toEqual(['Dec 23-27', 'Dec 29 to Jan 10']);
    expect(gaps(run, 340)).toEqual(['Dec 23-27, 2026', 'Dec 29, 2026 to Nov 26']);
    expect(gaps(read(run, 20), 340)).toEqual(['Dec 23-27, 2026', 'Dec 29, 2026 to Jan 10, 2027', 'Jan 12, 2027 to Nov 26']);
  });

  it('knows what the reader read on his own', () => {
    const run = { ...clone(R.ontrack), countAnywhere: false, own: { 'genesis:18': '2026-12-22' } };
    expect(planNow(run, NOW).readings.map((r) => [r.name, r.own])).toEqual([['Genesis 17', ''], ['Genesis 18', '2026-12-22'], ['Genesis 19', ''], ['Genesis 20', '']]);
    expect(countsText(run, NOW)).toBe('Only what you read in this plan counts');
    expect(countsText({ ...run, countAnywhere: true, countFrom: '2026-12-22' }, NOW)).toBe('Everything you read in the app counts, since December 22');
    expect(countsText(R.ontrack, NOW)).toBe('Everything you read in the app counts');
  });
});

describe('words', () => {
  const b = (a, x, z, y) => bibleItems(a, x, z, y);
  it.each([
    [b('genesis', 17, 'genesis', 20), 'Genesis 17-20'], [b('genesis', 17, 'genesis', 17), 'Genesis 17'], [b('genesis', 49, 'exodus', 3), 'Genesis 49 to Exodus 3'],
    [[...b('genesis', 50, 'genesis', 50), ...b('john', 1, 'john', 2)], 'Genesis 50, John 1-2'],
    [[...b('ruth'), ...b('jonah'), ...b('esther', 1, 'esther', 2)], 'Ruth 1-4 and 6 more chapters'], [[...b('ruth'), ...b('jonah', 1, 'jonah', 1), ...b('jude')], 'Ruth 1-4 and 2 more chapters'],
    [collectionItems('two').slice(0, 1), 'The Wide Path'], [collectionItems('two').slice(0, 3), 'The Wide Path and 2 more'],
    [[...b('genesis', 5, 'genesis', 5), ...collectionItems('two').slice(0, 2)], 'Genesis 5 and 2 letters'],
    [[...b('genesis', 5, 'genesis', 5), ...collectionItems('answers').slice(0, 2)], 'Genesis 5 and 2 topics'],
  ])('%#', (items, text) => { expect(readingsLabel(items)).toBe(text); });

  it('amounts, averages and dates', () => {
    expect(amountOf(startPlan('everything', NOW).tracks[0].items)).toBe('1,189 chapters, 713 letters and 5 prefaces');
    expect([perDay(b('genesis', 1, 'revelation', 0), 365), perDay(b('ruth'), 4), perDay(collectionItems('blessed'), 16)]).toEqual(['about 3 chapters', '1 chapter', 'an entry every 2 days']);
    expect([perDay(b('psalms'), 30), amountOf(b('psalms')), amountOf(collectionItems('wtlb1')), amountOf([...collectionItems('wtlb1'), ...collectionItems('two')])]).toEqual(['5 psalms', '150 psalms', '149 entries', '178 letters']);
    expect([dayWord(key(0), NOW), dayWord(key(1), NOW), dayWord(key(2), NOW), dayWord(key(7), NOW), dayWord('2029-01-03', NOW)]).toEqual(['Today', 'Tomorrow', 'Thursday', 'Dec 29', 'Jan 3, 2029']);
    expect([longDate('2026-12-29', NOW), longDate('2027-12-16', NOW)]).toEqual(['December 29', 'December 16, 2027']);
  });

  it('how long a plan is, said as a person would', () => {
    expect([1, 21, 90, 114, 216, 360, 365, 500, 1189].map(lengthText)).toEqual(['1 day', '21 days', '90 days', 'about 4 months', 'about 7 months', 'about a year', 'a year', 'about 16 months', 'about 3 years']);
  });

  it('a finished plan says how it went', () => {
    expect(finishedFacts(R.finished, NOW)).toEqual({ amount: '4 chapters in 4 days', dates: 'December 19 to December 22' });
    expect(lastRead(R.finished)).toBe('2026-12-22');
    expect(dayOf(R.finished, 0)).toMatchObject({ done: true, title: 'Ruth 1' });
    expect(planDays(markDay(R.finished, 0, false, NOW)).length).toBe(4);
    expect(dayItems(R.finished, 9)).toEqual([]);
  });
});
