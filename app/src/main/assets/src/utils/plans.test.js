// @ts-nocheck
/* A plan and what he does with it: checked off, put off, changed, picked up again. No check and no day is lost. */
import { describe, it, expect } from 'vitest';
import FIX from '../stores/plan-runs-31a76523e.fixture.json';
import { planDays, dayItems, runStatus, schedule, markDay, tickItem, todayKey, dayNum, pauseRun, weekdayOf, totalDays, missedDates, newRun, changeWeekdays } from '../data/plan-engine.js';
import { endOf } from '../data/plan-lay.js';
import { settle, lateOf, told, planNow, aimRun, planNow as viewOf, planDaysView, missedNote } from './plan-now.js';
import { settingsOf, withSet, planOfSet, placeIn, paceBy } from './plan-set.js';
import { readAhead, skipDate, setDate, readToday, goOn, catchUp, dayToday } from './plan-acts.js';
import { withNewLetters, withTail } from './plan-edit.js';
import { bibleItems, collectionItems, startPlan, PLAN_KINDS } from '../data/plan-catalog.js';
import { planLink, planOfLink } from './plan-link.js';

describe('each tap, and its Undo', () => {
  const NOW = new Date(FIX.now);
  const at = (d, h = 12) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + d, h);
  const key = (d) => todayKey(at(d));
  const OLD = Object.fromEntries(FIX.runs.map((r) => [r.id.slice(3), withNewLetters(r, NOW)]));
  const book = (id, n = 1, some = null) => ({ name: id, picks: [{ t: 'b', id, some }], n, at: null });
  const letters = (id, n = 1) => ({ name: id, picks: [{ t: 'l', id, some: null }], n, at: null });
  const SET = { name: 'Mine', parts: [], order: 'side', pace: { mode: 'items', n: 4, date: '' }, week: [1, 1, 1, 1, 1, 1, 1], breaks: [], start: '', anywhere: false, audio: true, remind: '' };
  const mixed = (o = {}) => planOfSet({ ...SET, parts: [book('genesis', 3), letters('seven', 1)], ...o }, at(0, 9));

  /** Read today's day through, as the plan's page does. */
  const readDay = (run, now) => { const st = runStatus(told(run, now), now); return st.doneToday || st.finished || st.notStarted ? run : markDay(run, st.day, true, now); };
  const keysOn = (run, d) => dayItems(run, d).map((it) => it.k);
  /** What a date holds, by the plan's schedule. */
  const on = (run, now, date) => { const r = schedule(told(run, now), now).find((x) => !x.done && x.date === date); return r ? r.items.length : 0; };

  /** What must hold of any plan, whatever was pressed. */
  function sound(run) {
    const seen = new Map();
    planDays(run).forEach((d, i) => { for (const [t, a, b] of d.parts) for (let j = a; j < b; j++) { const k = t + '|' + j; expect(seen.has(k), run.id + ' twice ' + k).toBe(false); seen.set(k, i); } });
    run.tracks.forEach((t, i) => t.items.forEach((it, j) => { if (!(it.k in run.ticks)) expect(seen.has(i + '|' + j), 'on no day: ' + it.k).toBe(true); }));
    for (const t of run.tracks) { let last = -1; t.items.forEach((_it, j) => { const d = seen.get(run.tracks.indexOf(t) + '|' + j); if (d != null) { expect(d).toBeGreaterThanOrEqual(last); last = d; } }); }
  }

  describe('a book put in and taken out again', () => {
    const paced = (o) => planOfSet({ ...SET, ...o }, at(0, 9));
    const put = (run, now) => { const s = settingsOf(run, now); return withSet(run, { ...s, parts: [...s.parts, book('romans')] }, now); };
    const out = (run, now) => { const s = settingsOf(run, now); return withSet(run, { ...s, parts: s.parts.filter((p) => p.name !== 'romans') }, now); };

    it('leaves the finish where it was, at so many minutes a day, that morning or after two more days of the book before it', () => {
      const moved = [];
      for (const id of ['john', 'isaiah']) for (const n of [5, 12]) for (const read of [0, 2]) for (const more of [0, 2]) {
        let run = paced({ parts: [book(id)], order: 'serial', pace: { mode: 'minutes', n, date: '' } });
        for (let d = 0; d < read; d++) run = readDay(run, at(d));
        let was = run, now = put(run, at(read));
        for (let d = 0; d < more; d++) { was = readDay(was, at(read + d)); now = readDay(now, at(read + d)); }
        const back = out(now, at(read + more));
        sound(back);
        if (endOf(back, at(read + more)) !== endOf(was, at(read + more))) moved.push([id, n, read, more].join(' '));
      }
      expect(moved).toEqual([]);
    });

    it('is done on its finish date, when today had only that book left to read', () => {
      let run = put(paced({ parts: [book('luke')], pace: { mode: 'by', n: 0, date: key(17) } }), at(0, 9));
      run = settle(tickItem(run, 'luke:1', key(0), at(0).getTime()), at(2));
      const back = out(run, at(2));
      sound(back);
      expect(endOf(back, at(2))).toBe(key(17));
    });
  });

  describe('a new plan', () => {
    it('of so many readings a day holds exactly so many, each part its own', () => {
      const run = mixed();
      sound(run);
      expect(keysOn(run, 0)).toHaveLength(4);
      expect(planDays(run)[3].parts).toEqual([[0, 9, 12], [1, 3, 4]]);
      expect(run.target).toBe(endOf(run, at(0)));
      expect(run.plan).toBe('custom');
    });
    it('one by one reads the first part to its end, then the next', () => {
      const run = mixed({ order: 'serial', pace: { mode: 'items', n: 7, date: '' } });
      sound(run);
      const all = planDays(run).flatMap((_d, i) => keysOn(run, i));
      expect(all.slice(0, 50).every((k) => k.startsWith('genesis:'))).toBe(true);
      expect(keysOn(run, 7).map((k) => k.split(':')[0])).toEqual(['genesis', ...Array(6).fill('volume-seven')]);
    });
    it('by an end date is done on it, and by minutes takes no more than those', () => {
      const by = mixed({ pace: { mode: 'by', n: 0, date: key(29) } });
      expect(endOf(by, at(0))).toBe(key(29));
      const m = mixed({ pace: { mode: 'minutes', n: 20, date: '' } }), w = planDays(m).map((_d, i) => dayItems(m, i).reduce((a, it) => a + it.w, 0));
      expect(w.reduce((a, b) => a + b) / w.length).toBeLessThanOrEqual(4000);
    });
    it('each weekday holds its own amount, and a missed day does not move it to another weekday', () => {
      let run = mixed({ parts: [book('psalms', 3), letters('seven', 1)], week: [2, 1, 1, 1, 1, 1, 0] });
      for (let d = 0; d < 21; d++) {
        const now = at(d), wd = weekdayOf(dayNum(key(d)));
        run = settle(run, now);
        expect(on(run, now, key(d)), key(d)).toBe(wd === 0 ? 8 : wd === 6 ? 0 : 4);
        if (d % 5 !== 3) run = readDay(run, now);
        sound(run);
      }
    });
    it('is one of the ready-made ones when it reads the same, so it can be shared', () => {
      expect(planOfSet({ ...SET, parts: [book('psalms', 5)] }, at(0)).plan).toBe('psalms');
      expect(planOfSet({ ...SET, parts: [book('psalms', 5, [1, 2])] }, at(0)).plan).toBe('custom');
    });
    it('begun further in, counts what is before as read; kept for later, begins the day it is started', () => {
      const run = planOfSet({ ...SET, parts: [{ ...book('genesis', 2), at: 11 }] }, at(0));
      expect(keysOn(run, 0)).toEqual(['genesis:12', 'genesis:13']);
      expect(runStatus(run, at(0)).percent).toBe(22);
      sound(run);
      const kept = planOfSet({ ...SET, parts: [book('ruth')] }, at(0), true);
      expect(planNow(kept, at(5)).state).toBe('paused');
      const begun = goOn(kept, at(9));
      expect([begun.start, begun.status, lateOf(begun, at(9)), endOf(begun, at(9))]).toEqual([key(9), 'running', 0, key(12)]);
      expect(missedDates(begun, at(9))).toEqual([]);
    });
  });

  describe('plans people have, changed', () => {
    const live = Object.keys(OLD).filter((id) => ['running', 'paused'].includes(OLD[id].status));
    it('the settings saved as they are leave a plan as it is', () => {
      for (const id of live) expect(withSet(OLD[id], settingsOf(OLD[id], NOW), NOW), id).toBe(OLD[id]);
    });
    it('another amount, week and part keep every check, and every day read', () => { for (const [nth, id] of live.entries()) {
      const was = settle(OLD[id], NOW), st = runStatus(told(was, NOW), NOW), set = settingsOf(was, NOW), days = (r) => planDays(r).map((_d, i) => keysOn(r, i)).filter((d) => d.length), n = days({ ...was, segs: was.segs }).length - planDays(was).slice(st.day).filter((d) => d.parts.length).length;
      for (const to of [{ week: [2, 1, 1, 1, 1, 1, 0] }, { pace: { mode: 'items', n: 3, date: '' } }, { pace: { mode: 'minutes', n: 25, date: '' } }, { pace: { mode: 'by', n: 0, date: key(60) } }, { parts: [...set.parts, book('jude')] }, { breaks: [[key(2), key(4)]] }].filter((_to, i) => i % 3 === nth % 3)) {   // each plan two of them
        const run = withSet(was, { ...set, ...to }, NOW);
        sound(run);
        expect(run.ticks, id).toEqual(was.ticks);
        expect(days(run).slice(0, n), id).toEqual(days(was).slice(0, n));
        expect(settle(run, NOW), id).toBe(run);
        expect(withSet(run, settingsOf(run, NOW), NOW), id).toBe(run);
      }
    } });
  });

  describe('a plan changed in flight', () => {
    const five = () => { let r = mixed(); for (let d = 0; d < 5; d++) r = readDay(settle(r, at(d)), at(d)); return r; };
    it('a part taken out leaves what was read of it, one put in is read from its start, the order is his', () => {
      const run = five(), set = settingsOf(run, at(5)), next = withSet(run, { ...set, parts: [book('ruth', 2), set.parts[0]] }, at(5));
      sound(next);
      expect(next.tracks.map((t) => [t.name, t.items.length, t.gone])).toEqual([['ruth', 4, undefined], ['genesis', 50, undefined], ['seven', 5, 1]]);
      expect(keysOn(next, 5)).toEqual(['ruth:1', 'ruth:2', 'genesis:16', 'genesis:17', 'genesis:18']);
      expect(next.ticks).toEqual(run.ticks);
      expect(settingsOf(next, at(5)).parts.map((p) => p.name)).toEqual(['ruth', 'genesis']);
      // Put in again, it goes on: nothing of it is asked for twice.
      const again = withSet(next, { ...settingsOf(next, at(5)), parts: [...settingsOf(next, at(5)).parts, letters('seven')] }, at(5));
      sound(again);
      const seven = again.tracks.find((t) => t.name === 'seven'), st = runStatus(again, at(5)), left = planDays(again).slice(st.day).flatMap((_d, i) => keysOn(again, st.day + i));
      expect([again.tracks.length, seven.items.map((it) => it.k)]).toEqual([3, run.tracks[1].items.map((it) => it.k)]);
      expect([left.filter((k) => k in run.ticks), placeIn(settingsOf(again, at(5)).parts[2], again), again.ticks]).toEqual([[], 5, run.ticks]);
    });
    it('his place moved on counts what it passes as read; moved back it asks for it again', () => {
      const run = five(), set = settingsOf(run, at(5)), to = (n) => withSet(run, { ...set, parts: [{ ...set.parts[0], at: n }, set.parts[1]] }, at(5));
      expect(placeIn(set.parts[0], run)).toBe(15);
      const on2 = to(20), back = to(4);
      sound(on2); sound(back);
      expect(keysOn(on2, 5).slice(0, 3)).toEqual(['genesis:21', 'genesis:22', 'genesis:23']);
      expect(on2.ticks['genesis:18']).toBe('');
      expect(keysOn(back, 5).slice(0, 3)).toEqual(['genesis:5', 'genesis:6', 'genesis:7']);
      expect('genesis:5' in back.ticks).toBe(false);
      expect(back.ticks['genesis:4']).toBe(run.ticks['genesis:4']);
      expect(planDays(back).slice(0, 5).map((_d, i) => keysOn(back, i))).toEqual([['genesis:1', 'genesis:2', 'genesis:3'], ['genesis:4'], [], [], []].map((g, i) => [...g, keysOn(run, i)[3]]));
    });
    it('a change made with today done begins tomorrow, and with today begun keeps its checks', () => {
      const run = five(), set = settingsOf(run, at(4)), more = withSet(run, { ...set, parts: [{ ...set.parts[0], n: 5 }, set.parts[1]], pace: { mode: 'items', n: 6, date: '' } }, at(4));
      expect(planNow(more, at(4)).state).toBe('done');
      expect(on(more, at(4), key(5))).toBe(6);
      const part = tickItem(run, 'genesis:16', key(5), at(5).getTime()), then = withSet(part, { ...settingsOf(part, at(5)), week: [1, 1, 1, 1, 1, 1, 2] }, at(5));
      expect(dayItems(then, 5).filter((it) => it.k in then.ticks)).toHaveLength(1);
    });
    it('a break moves the days behind it, and one taken away while it runs keeps the days that are over', () => {
      const run = five(), end = endOf(run, at(5)), set = settingsOf(run, at(5)), next = withSet(run, { ...set, breaks: [[key(7), key(9)]] }, at(5));
      expect(dayNum(endOf(next, at(5))) - dayNum(end)).toBe(3);
      expect([key(7), key(8), key(9)].map((k) => on(next, at(5), k))).toEqual([0, 0, 0]);
      expect(lateOf(next, at(5))).toBe(0);
      let r = next;
      for (let d = 5; d < 7; d++) r = readDay(settle(r, at(d)), at(d));
      expect([planNow(settle(r, at(8)), at(8)).state, lateOf(r, at(8))]).toEqual(['rest', 0]);
      const ended = withSet(r, { ...settingsOf(r, at(8)), breaks: [] }, at(8));
      expect(ended.pauses).toEqual([[key(7), key(7)]]);
      expect([planNow(ended, at(8)).state, missedDates(ended, at(8))]).toEqual(['today', []]);
    });
    it('a finish date holds through missed days, by longer ones', () => {
      let run = mixed({ pace: { mode: 'by', n: 0, date: key(20) } });
      for (let d = 0; d < 6; d++) run = readDay(settle(run, at(d)), at(d));
      const n = on(run, at(6), key(6)), later = settle(run, at(9));
      expect(endOf(later, at(9))).toBe(key(20));
      expect(lateOf(later, at(9))).toBe(0);
      expect(on(later, at(9), key(9))).toBeGreaterThanOrEqual(n);
      sound(later);
      expect(settle(later, at(9))).toBe(later);
      // Too few days left for it: what it is behind is said, and the day stays what it was.
      const far = settle(run, at(18));
      expect(lateOf(far, at(18))).toBeGreaterThan(3);
    });
  });

  describe('single days', () => {
    it('Read ahead brings the next day\'s to today, more than once; Skip leaves today empty and moves the finish', () => {
      const run = mixed(), end = dayNum(endOf(run, at(0))), one = readAhead(run, at(0)), two = readAhead(one, at(0));
      expect([on(one, at(0), key(0)), on(two, at(0), key(0)), on(two, at(0), key(1))]).toEqual([8, 12, 4]);
      expect(dayNum(endOf(two, at(0)))).toBe(end - 2);
      sound(two);
      const not = skipDate(run, key(0), at(0));
      expect([planNow(not, at(0)).state, dayNum(endOf(not, at(0))), lateOf(not, at(0)), lateOf(settle(not, at(1)), at(1))]).toEqual(['rest', end + 1, 0, 0]);
      expect(on(readAhead(not, at(0)), at(0), key(0))).toBe(4);
    });
    it('with today done, Read ahead adds to it: its checks stay', () => {
      const run = readDay(mixed(), at(0)), next = readAhead(run, at(0));
      expect(dayToday(told(next, at(0)), at(0))).toBe(0);
      expect(keysOn(next, 0)).toHaveLength(8);
      expect(planNow(next, at(0)).readings.filter((r) => r.done)).toHaveLength(4);
    });
    it('read ahead and then left, the day is its usual size again tomorrow', () => {
      const run = readAhead(mixed(), at(0)), next = settle(run, at(1));
      expect(on(next, at(1), key(1))).toBe(4);
      sound(next);
      const part = tickItem(run, 'genesis:1', key(0), at(0).getTime()), then = settle(part, at(1));
      sound(then);
      expect(on(then, at(1), key(1))).toBe(4);
      expect(settle(then, at(1))).toBe(then);
    });
    it('a date takes a number of its own, back to what is planned, or another date\'s readings', () => {
      const run = mixed(), six = setDate(run, key(3), 6, at(0));
      expect([0, 1, 2, 3, 4].map((d) => on(six, at(0), key(d)))).toEqual([4, 4, 4, 6, 4]);
      sound(six);
      expect([2, 3, 4].map((d) => on(setDate(six, key(3), null, at(0)), at(0), key(d)))).toEqual([4, 4, 4]);
      expect([0, 1, 2].map((d) => on(setDate(run, key(0), 2, at(0)), at(0), key(d)))).toEqual([2, 4, 4]);
      const now = readToday(run, key(2), 4, at(0));
      expect([0, 1, 2, 3].map((d) => on(now, at(0), key(d)))).toEqual([8, 4, 0, 4]);
      // The date keeps it when a day before it is missed.
      expect(on(settle(readDay(six, at(0)), at(2)), at(2), key(3))).toBe(6);
    });
  });

  describe('behind', () => {
    const missed = (o, n = 4) => { let r = mixed({ parts: [book('psalms', 3), letters('seven', 1)], ...o }); for (let d = 0; d < 3; d++) r = readDay(settle(r, at(d)), at(d)); return settle(r, at(2 + n)); };
    it.each([['by count', {}], ['one by one', { order: 'serial' }], ['by minutes', { pace: { mode: 'minutes', n: 20, date: '' } }], ['uneven', { week: [2, 1, 1, 1, 1, 1, 1] }]])('%s: three days, said until he answers, and four ways back', (_n, o) => {
      const run = missed(o), now = at(6);
      expect(lateOf(run, now)).toBe(3);
      expect(lateOf(readDay(run, now), now)).toBe(3);
      for (const r of [run, readDay(run, now)]) {
        const c = catchUp(r, now), way = Object.fromEntries(c.ways.map((w) => [w.id, w]));
        expect(c.ways.map((w) => w.id)).toEqual(['more', 'later', 'today', 'skip']);
        for (const w of c.ways) { sound(w.run); expect(lateOf(w.run, now), w.id).toBe(0); expect(settle(w.run, now)).toBe(w.run); for (const k of Object.keys(r.ticks)) expect(w.run.ticks[k]).toBe(r.ticks[k]); }
        expect(way.later.ends > r.target).toBe(true);
        for (const id of ['more', 'today', 'skip']) expect(Math.abs(dayNum(way[id].ends) - dayNum(r.target)), id).toBeLessThanOrEqual(1);
        expect(way.today.today).toBeGreaterThanOrEqual(c.missed);
        expect(Object.values(way.skip.run.ticks).filter((v) => v === '')).toHaveLength(c.missed);
      }
    });
    it('a little more each day is over in two weeks, and holds when a day is missed', () => {
      const run = missed({}), more = catchUp(run, at(6)).ways[0].run;
      expect([6, 8, 9, 14, 15].map((d) => on(more, at(6), key(d)))).toEqual([6, 6, 5, 5, 4]);
      const next = settle(more, at(8));
      expect([8, 9, 14, 15].map((d) => on(next, at(8), key(d)))).toEqual([6, 5, 5, 4]);
      sound(next);
    });
    it('a plan from before says what was missed since the last reading, and is held to it once he answers', () => {
      for (const id of Object.keys(OLD)) { const r = settle(OLD[id], NOW), v = planNow(r, NOW); if (v.state === 'today' && !v.missed) expect(lateOf(r, NOW), id).toBe(0); }
      const r = settle(OLD.missedOne || Object.values(OLD).find((x) => planNow(settle(x, NOW), NOW).missed), NOW);
      expect(aimRun(r, NOW).aimed).toBe(1);
    });
    it('more on a day read through already: today takes the next readings, and tomorrow has its own amount', () => {
      for (const o of [{}, { order: 'serial' }, { pace: { mode: 'minutes', n: 20, date: '' } }]) {
        const run = readDay(mixed(o), at(0)), n = keysOn(run, 0).length, next = settle(setDate(run, key(0), n + 2, at(0)), at(0));
        sound(next);
        expect([dayToday(told(next, at(0)), at(0)), keysOn(next, 0).length, keysOn(next, 0).filter((k) => next.ticks[k] === key(0)).length]).toEqual([0, n + 2, n]);
        expect(on(readDay(next, at(0)), at(0), key(1))).toBe(on(run, at(0), key(1)));
      }
    });
    it('a date with more of its own, on a plan by an end date: it ends where its last reading stands', () => {
      const run = setDate(mixed({ parts: [book('james', 2), book('galatians', 1)], pace: { mode: 'by', n: 1, date: key(10) } }), key(5), 4, at(0));
      sound(run);
      expect(on(run, at(0), key(5))).toBe(4);
      expect(schedule(run, at(0)).filter((d) => d.items.length).pop().date).toBe(runStatus(run, at(0)).projected);
    });
    it('paused for ten days it is no more behind than it was, and each weekday has its amount', () => {
      const run = missed({ week: [2, 1, 1, 1, 1, 1, 1] }), waits = pauseRun(run, at(6)), next = goOn(waits, at(16));
      expect([lateOf(waits, at(16)), lateOf(next, at(16))]).toEqual([0, 3]);
      sound(next);
      for (let d = 16; d < 24; d++) expect(on(next, at(16), key(d))).toBe(weekdayOf(dayNum(key(d))) === 0 ? 8 : 4);
      const { paused: _p, ...as } = waits, stopped = { ...as, status: 'stopped', stopped: key(6) };
      expect(lateOf(goOn(stopped, at(16)), at(16))).toBe(3);
    });
  });

  it('Skip what I missed, when that is all there is left, ends the plan today and not on a day gone by', () => {
    const run = settle(readDay(planOfSet({ ...SET, parts: [book('john')], pace: { mode: 'by', n: 0, date: key(13) } }, at(0, 9)), at(0)), at(40)), way = catchUp(run, at(40)).ways.find((w) => w.id === 'skip');
    expect([way.ends, way.run.status, way.run.finished]).toEqual([key(40), 'finished', key(40)]);
  });

  describe('a finish date out of reach', () => {
    // John by the 14th day, two days of it read, then none.
    const late = (away, o = {}) => { let run = planOfSet({ ...SET, parts: [book('john')], pace: { mode: 'by', n: 0, date: key(13) }, ...o }, at(0, 9)); for (const d of [0, 1]) run = readDay(run, at(d)); return settle(run, at(2 + away)); };
    const most = (run, now) => Math.max(...planDays(run).slice(runStatus(run, now).day).map((d) => d.parts.reduce((a, p) => a + p[2] - p[1], 0)));

    it('paused, it goes on at its amount a day and says what it is behind', () => {
      for (const away of [9, 14, 60]) for (const week of [[1, 1, 1, 1, 1, 1, 1], [2, 1, 1, 1, 1, 1, 0.5]]) {
        const now = at(2 + away), run = settle(goOn(pauseRun(late(0, { week }), at(2)), now), now);
        sound(run);
        expect([away, most(run, now) <= 4, lateOf(run, now) > 0, run.pace.date]).toEqual([away, true, true, key(13)]);
      }
      const soon = settle(goOn(pauseRun(late(0), at(2)), at(5)), at(5));   // a few days away: the date is kept
      expect([endOf(soon, at(5)), lateOf(soon, at(5))]).toEqual([key(13), 0]);
    });

    it('no press stands all that is left on the days before it, or on today', () => {
      for (const away of [8, 14]) for (const week of [[1, 1, 1, 1, 1, 1, 1], [2, 1, 1, 1, 1, 1, 0.5]]) {
        const run = late(away, { week }), now = at(2 + away), k = key(2 + away), next = key(3 + away), set = settingsOf(run, now);
        const presses = { none: run, skip: skipDate(run, k, now), next: skipDate(run, next, now), two: setDate(run, next, 2, now), ahead: readAhead(run, now), again: goOn(pauseRun(run, now), now),
          week: withSet(run, { ...set, week: [0, 1, 1, 1, 1, 1, 1] }, now), breaks: withSet(run, { ...set, breaks: [[key(5 + away), key(7 + away)]] }, now), book: withSet(run, { ...set, parts: [...set.parts, book('jude')] }, now) };
        for (const [name, made] of Object.entries(presses)) {
          const after = settle(made, now);
          sound(after);
          expect([name, away, most(after, now) <= 4, lateOf(after, now) > 0, after.pace.date]).toEqual([name, away, true, true, key(13)]);
        }
        const set2 = withSet(run, { ...set, pace: { ...set.pace, date: key(12 + away) } }, now);   // another date is kept
        expect([endOf(set2, now), lateOf(set2, now)]).toEqual([key(12 + away), 0]);
      }
    });
  });

  describe('a new letter, and one gone from the app', () => {
    it('goes to the part that reads its collection, after today, and every day read stays', () => {
      let full = mixed({ parts: [book('ruth'), letters('one'), letters('seven')], order: 'side', week: [2, 1, 1, 1, 1, 1, 1] });
      const gone = ['volume-seven:' + full.tracks[2].items[9].k.split(':')[1]];
      const cut = (t) => ({ ...t, picks: undefined, items: t.items.filter((it) => !gone.includes(it.k)) });
      let run = withSet({ ...full, tracks: full.tracks.map(cut), segs: [{ day0: 0, from: [0, 0, 0], to: full.tracks.map((t) => cut(t).items.length), days: 60, even: true, level: true }] }, settingsOf(full, at(0)), at(0));
      for (let d = 0; d < 3; d++) run = readDay(settle(run, at(d)), at(d));
      const next = withNewLetters(run, at(3));
      sound(next);
      expect(next.tracks[2].items.map((it) => it.k)).toEqual(full.tracks[2].items.map((it) => it.k));
      expect([0, 1, 2, 3].map((d) => keysOn(next, d))).toEqual([0, 1, 2, 3].map((d) => keysOn(run, d)));
      expect(next.ticks).toBe(run.ticks);
      expect(withNewLetters(next, at(3))).toBe(next);
      const odd = { ...next, tracks: next.tracks.map((t, i) => (i === 1 ? { ...t, items: t.items.map((it, j) => (j === 12 ? { ...it, k: 'volume-one:not-there-any-more' } : it)) } : t)) }, less = withNewLetters(odd, at(3));
      sound(less);
      expect(less.tracks[1].items.some((it) => it.k === 'volume-one:not-there-any-more')).toBe(false);
    });
  });

  const SEEDS = Number((globalThis.process || {}).env?.SEEDS) || 1;
  describe('whatever is pressed, in any order', () => {
    const rnd = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const start = { count: () => mixed(), serial: () => mixed({ order: 'serial' }), minutes: () => mixed({ pace: { mode: 'minutes', n: 15, date: '' } }), by: () => mixed({ pace: { mode: 'by', n: 0, date: key(40) } }), week: () => mixed({ week: [2, 1, 0.5, 1, 1.5, 1, 0] }) };
    it.each(Object.keys(start).flatMap((k) => Array.from({ length: SEEDS }, (_, s) => [k, s])))('%s, %i', (name, seed) => {
      const r = rnd(seed * 7919), pick = (n) => Math.floor(r() * n);
      let run = start[name]();
      for (let i = 0, d = 0; i < 30 && run.status !== 'finished'; i++) {
        const now = at(d), read = { ...run.ticks };
        run = settle(run, now);
        expect(settle(run, now), 'settles once').toBe(run);
        const set = settingsOf(run, now), st = runStatus(told(run, now), now);
        const act = pick(13);
        let next = run;
        if (act < 4) next = readDay(run, now);
        else if (act === 4) { d += 1 + pick(3); continue; }
        else if (act === 5) next = readAhead(run, now) || run;
        else if (act === 6) next = skipDate(run, key(d + pick(4)), now);
        else if (act === 7) next = setDate(run, key(d + pick(5)), 1 + pick(7), now);
        else if (act === 8) next = withSet(run, { ...set, week: set.week.map(() => [1, 1, 2, 0, 0.5][pick(5)]).map((w, j) => (j === 2 ? 1 : w)) }, now);
        else if (act === 9) { const c = catchUp(run, now); if (c) next = c.ways[pick(c.ways.length)].run; }
        else if (act === 10) next = withSet(run, paceBy(set, ['items', 'minutes', 'by'][pick(3)], run, now), now);
        else if (act === 11) next = withSet(run, { ...set, breaks: r() < 0.5 ? [] : [[key(d + 1), key(d + 1 + pick(3))]] }, now);
        else if (st.todayItems.length) next = tickItem(run, st.todayItems[pick(st.todayItems.length)].k, key(d), now.getTime());
        sound(next);
        for (const k of Object.keys(read)) expect(next.ticks[k], act + ' lost ' + k).toBe(read[k]);
        expect(Number.isNaN(runStatus(next, now).percent)).toBe(false);
        expect(planNow(next, now).total).toBe(totalDays(next));
        run = next;
      }
    });
  });
});

describe('where a plan stands today', () => {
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
});

describe('changed', () => {
  const NOW = new Date(FIX.now);
  /** The plans as they were kept on 12-22, when Volume Seven still held a letter that has since left the app (12-25). */
  const KEPT = Object.fromEntries(FIX.runs.map((r) => [r.id.slice(3), r]));
  const R = Object.fromEntries(FIX.runs.map((r) => [r.id.slice(3), withNewLetters(r, NOW)]));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const keys = (run, a, b) => Array.from({ length: b - a }, (_, i) => dayItems(run, a + i).map((it) => it.k));
  const all = (run) => run.tracks.flatMap((t) => t.items.map((it) => it.k));

  /** A plan as if it had been started before some letters existed. @param {string[]} gone */
  const without = (run, gone) => {
    const r = clone(run), day = runStatus(r, NOW).day;
    const tail = r.tracks.map((t) => ({ ...t, items: t.items.slice(t.items.findIndex((y) => y.k === dayItems(r, day)[0].k)).filter((it) => !gone.includes(it.k)) }));
    return withTail(r, day, tail, totalDays(r) - day, NOW);
  };

  describe('a new letter joins the plans that read its collection whole', () => {
    const last = (v) => collectionItems(v).at(-1).k;

    it('in its place, with every day read and today as they were', () => {
      const old = without(R.volumes, [last('seven'), last('two')]);
      expect(all(old)).not.toContain(last('seven'));
      const now = withNewLetters(old, NOW), day = runStatus(old, NOW).day;
      expect(all(now).slice().sort()).toEqual(all(R.volumes).slice().sort());
      expect(keys(now, 0, day + 1)).toEqual(keys(old, 0, day + 1));
      expect(all(now).indexOf(last('two')) - all(now).indexOf(collectionItems('two').at(-2).k)).toBe(1);
      expect(now.ticks).toEqual(old.ticks);
      expect(planNow(now, NOW).day).toBe(planNow(old, NOW).day);
      expect(withNewLetters(now, NOW)).toBe(now);
    });

    it('never the letters a plan left out on purpose, never a plan that chose its letters one by one, never a finished one', () => {
      expect(withNewLetters(R.fromWhereIAm, NOW)).toBe(R.fromWhereIAm);
      for (const id of ['someLetters', 'mixedSide', 'finished', 'stopped', 'ontrack', 'credited', 'matthewStudy']) expect(withNewLetters(R[id], NOW)).toBe(R[id]);
      for (const id of ['volumes', 'collection', 'blessed', 'timothy', 'holyDays']) expect(withNewLetters(R[id], NOW)).toBe(R[id]);
    });

    it('a letter gone from the app leaves the days ahead, unless it was read', () => {
      const run = clone(R.timothy);
      run.tracks[0].items[9] = { ...run.tracks[0].items[9], k: 'letters-timothy:no-such-letter' };
      const now = withNewLetters(run, NOW);
      expect(all(now)).not.toContain('letters-timothy:no-such-letter');
      expect(all(now).slice().sort()).toEqual(all(R.timothy).slice().sort());
    });

    it('so did the letter that left Volume Seven, from a plan kept while it was there: every other letter stays, and only letters new since join', () => {
      const left = 'volume-seven:my-anger-runs-deep', was = all(KEPT.volumes), day = runStatus(KEPT.volumes, NOW).day;
      expect(was).toContain(left);
      const is = all(R.volumes), added = is.filter((k) => !was.includes(k)), letters = startPlan('volumes', NOW).tracks[0].items.map((it) => it.k);
      expect(is.filter((k) => was.includes(k)).sort()).toEqual(was.filter((k) => k !== left).sort());
      expect(added).toEqual(letters.filter((k) => added.includes(k)));   // each once, and a letter the app has
      expect(keys(R.volumes, 0, day + 1)).toEqual(keys(KEPT.volumes, 0, day + 1));
      expect(R.volumes.ticks).toEqual(KEPT.volumes.ticks);
    });

    it('one gone from today\'s readings leaves them, the rest of today as it was; and nothing is asked for twice: the app saves until nothing changes', () => {
      const run = clone(R.timothy), day = runStatus(run, NOW).day, k = dayItems(run, day)[0].k;
      for (const t of run.tracks) t.items = t.items.map((it) => (it.k === k ? { ...it, k: 'letters-timothy:no-such-letter' } : it));
      const now = withNewLetters(run, NOW);
      expect(all(now)).not.toContain('letters-timothy:no-such-letter');
      expect(all(now)).toContain(k);   // the letter in its place is new to the plan
      expect(withNewLetters(now, NOW)).toBe(now);
    });
  });
});

describe('sent to someone', () => {
  const NOW = new Date(2026, 11, 23, 9);
  const ask = (link) => new URL(link).searchParams.get('plan');

  describe('a plan’s link', () => {
    it('names the plan and its pace, and is read back the same', () => {
      expect(planLink({ plan: 'psalms', pace: { mode: 'days', n: 60 } })).toBe('https://votreader.github.io/app/plan-psalms?plan=psalms:60');
      for (const k of PLAN_KINDS) for (const pace of [{ mode: 'days', n: 40 }, { mode: 'minutes', n: 15 }]) {
        expect(planOfLink(ask(planLink({ plan: k.id, pace })))).toEqual({ kind: k.id, pace });
      }
    });
    it('one to finish by a date is sent as that many days: the date is his, not theirs', () => {
      const run = startPlan('john', NOW, { pace: { mode: 'by', date: '2027-01-11' } });
      expect(planOfLink(ask(planLink(run)))).toEqual({ kind: 'john', pace: { mode: 'days', n: 20 } });
    });
    it('refuses what is no plan, and takes a plan with no pace at its own', () => {
      expect(planOfLink('psalms')).toEqual({ kind: 'psalms', pace: null });
      for (const bad of ['', 'custom', 'gospels', 'psalms:', 'psalms:0', 'psalms:99999', 'psalms:30x', 'psalms:30:1', '<b>']) expect(planOfLink(bad), bad).toBeNull();
    });
  });
});
