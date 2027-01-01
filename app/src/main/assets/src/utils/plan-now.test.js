// @ts-nocheck
/* plan-now over 36 plans the app wrote before the redesign (stores/plan-runs-31a76523e.fixture.json, written by the code
   of 31a76523e on 2026-12-22, a Tuesday, with what that build said of each): every one opens on the same day with the
   same checks. Then the one rule of a missed day, both ways. */
import { describe, it, expect } from 'vitest';
import FIX from '../stores/plan-runs-31a76523e.fixture.json';
import { settle, planNow as viewOf, told, planDaysView, missedNote } from './plan-now.js';
import { newRun, runStatus, tickItem, todayKey, totalDays, changeWeekdays, missedDates } from '../data/plan-engine.js';
import { bibleItems } from '../data/plan-catalog.js';

const NOW = new Date(FIX.now);
const R = Object.fromEntries(FIX.runs.map((r) => [r.id.slice(3), r]));
const clone = (x) => JSON.parse(JSON.stringify(x));
/** The plan as its page has it, and the day it finishes. */
const planNow = (run, now) => { const st = runStatus(told(run, now), now); return { ...viewOf(run, now), finish: st.finished ? run.finished || '' : st.projected }; };
const at = (n) => { const d = new Date(NOW.getTime()); d.setDate(d.getDate() + n); return d; };
const key = (n) => todayKey(at(n));
/** Read the whole of what the plan offers on date offset n. */
const read = (run, n) => { for (const it of runStatus(run, at(n)).todayItems) run = tickItem(run, it.k, key(n), at(n).getTime()); return run; };
const view = (id, now = NOW) => planNow(settle(clone(R[id]), now), now);
const BY = ['byDateMissed', 'byDatePassed'];   // the two whose days give way

describe('plans people have open as they left them', () => {
  it('on the same day, with the same checks and today\'s readings the same', () => {
    for (const run of FIX.runs) {
      const id = run.id.slice(3), was = FIX.was[run.id], now = settle(clone(run), NOW), v = planNow(now, NOW), st = runStatus(now, NOW);
      expect(now.ticks, id).toEqual(run.ticks);
      expect(st.day, id).toBe(was.day);
      if (!BY.includes(id)) { expect(st.total, id).toBe(was.total); expect(v.readings.map((r) => r.k), id).toEqual(was.today); }
      expect([id, v.state === 'paused' || (run.status === 'stopped' && !!run.paused), v.state === 'finished', v.state === 'soon']).toEqual([id, was.paused, was.finished, was.notStarted]);
      expect(v.readings.every((r) => r.name && !/undefined|null|NaN/.test(r.name + r.from)), id).toBe(true);
      expect(v.line, id).not.toMatch(/undefined|null|NaN/);
    }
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
});

describe('a missed day: what you set stays, the other gives way', () => {
  const luke = (pace, days) => { let r = newRun({ plan: 'custom', name: 'Luke and Acts', tracks: [{ kind: 'bible', by: 'words', items: bibleItems('luke').concat(bibleItems('acts')) }], pace }, at(-days)); for (let d = -days; d < 0; d++) r = read(r, d); return r; };

  it('an amount a day: the finish moves, said once, gone with the next reading', () => {
    const was = luke({ mode: 'minutes', n: 10 }, 5), run = settle(was, at(3)), st = runStatus(run, at(3));
    expect(missedNote(run, at(3)).days).toBe(3);
    expect(st.projected > runStatus(was, at(0)).projected).toBe(true);
    const one = tickItem(run, st.todayItems[0].k, key(3), 1);
    expect([missedNote(one, at(3)), planNow(one, at(3)).missed, missedNote(settle(one, at(4)), at(4))]).toEqual([null, null, null]);
  });

  it('the other way keeps the date, and that way leads back', () => {
    const run = settle(luke({ mode: 'minutes', n: 10 }, 5), at(3)), days = totalDays(run);
    const kept = missedNote(run, at(3)).other.change(run, at(3)), st = runStatus(kept, at(3));
    expect([kept.pace.mode, st.projected, st.day, totalDays(kept)]).toEqual(['by', kept.pace.date, 5, days - 3]);
    const again = missedNote(kept, at(3)).other.change(kept, at(3));
    expect([totalDays(again), missedNote(again, at(3)).days]).toEqual([days, 3]);
  });

  it('a finish date: the days get longer and the date holds; past twice the amount, the amount holds', () => {
    const date = key(20), run = luke({ mode: 'by', date }, 5), back = settle(run, at(3));
    expect(runStatus(back, at(3)).projected).toBe(date);
    expect(back.ticks).toEqual(run.ticks);
    const far = settle(run, at(18)), words = (r, now) => runStatus(r, now).perDay.words;
    expect(runStatus(far, at(18)).projected > date).toBe(true);
    expect(words(far, at(18))).toBeLessThan(words(run, at(-1)) * 1.2);
    // The amount it is measured against is the one it was set with, not yesterday's longer one.
    let slow = run;
    for (let d = 0; d < 20; d++) slow = settle(slow, at(d));
    expect(words(slow, at(20))).toBeLessThan(words(run, at(-1)) * 2.1);
  });

  it('a day off is not a missed day once its weekday is read on again; a day missed after that is', () => {
    const off = [false, true, true, true, true, true, false];   // Saturday and Sunday
    let run = newRun({ plan: 'john', tracks: [{ kind: 'bible', by: 'words', items: bibleItems('john') }], pace: { mode: 'items', n: 1 }, weekdays: off }, at(0));
    for (const n of [0, 1, 2, 3]) run = read(run, n);   // Tuesday to Friday
    let back = run;
    for (const day of [6, 0]) back = changeWeekdays(back, back.weekdays.map((v, i) => v || i === day), at(6));   // on Monday, one after the other
    expect([missedNote(run, at(6)), missedNote(back, at(6)), missedDates(back, at(6)), planDaysView(back, at(6)).past.rows.filter((r) => 'gap' in r)]).toEqual([null, null, [], []]);
    back = read(back, 6);
    expect([missedNote(back, at(8)).days, missedDates(back, at(8))]).toEqual([1, [key(7)]]);
  });

  it('a chapter read ahead: the day it was read over is done like any other, and what comes next is tomorrow\'s', () => {
    let run = newRun({ plan: 'john', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('john') }], pace: { mode: 'items', n: 2 } }, at(0));
    for (const c of [1, 2, 5, 6]) run = tickItem(run, 'john:' + c, key(0), 1);
    for (const c of [3, 4]) run = tickItem(run, 'john:' + c, key(1), 1);
    const said = (r, n) => { const v = planNow(r, at(n)); return [v.state, v.title, v.finish]; };
    expect([said(run, 1), said(run, 2)]).toEqual([['done', 'John 7-8', key(9)], ['today', 'John 7-8', key(9)]]);
    run = tickItem(run, 'john:7', key(1), 1);   // and on into it, the same evening
    expect(said(run, 1)).toEqual(['done', 'John 7-8', key(9)]);
  });

  it('a plan nobody read from yet begins today; one that is read, paused, stopped or done says nothing', () => {
    expect([view('neverRead').state, view('neverRead').day, view('neverRead').missed]).toEqual(['today', 0, null]);
    for (const id of ['ontrack', 'donetoday', 'partway', 'lateButReading', 'paused', 'resumed', 'stopped', 'finished', 'notstarted', 'caughtUp', 'spread', 'rp1']) expect([id, view(id).missed]).toEqual([id, null]);
  });
});

describe('the plan today', () => {
  it('reading on into tomorrow leaves today done, and the days ahead as they were', () => {
    const st = runStatus(R.donetoday, NOW), run = tickItem(clone(R.donetoday), st.todayItems[0].k, key(0), NOW.getTime()), v = planNow(run, NOW);
    expect([v.state, v.day, v.next.k]).toEqual(['done', planNow(R.donetoday, NOW).day, st.todayItems[1].k]);
    expect(planDaysView(run, NOW).ahead).toEqual(planDaysView(R.donetoday, NOW).ahead);
  });

  it('knows what the reader read on his own', () => {
    const run = { ...clone(R.ontrack), countAnywhere: false, own: { 'genesis:18': '2026-12-22' } };
    expect(planNow(run, NOW).readings.map((r) => [r.name, r.own])).toEqual([['Genesis 17', ''], ['Genesis 18', '2026-12-22'], ['Genesis 19', ''], ['Genesis 20', '']]);
  });
});
