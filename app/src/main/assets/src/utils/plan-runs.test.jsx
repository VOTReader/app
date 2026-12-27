// @vitest-environment jsdom
// @ts-nocheck
/* plan-runs — what the app keeps in order by itself: missed days, new letters, rp1's plans; and Home's plan row. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import FIX from '../stores/plan-runs-31a76523e.fixture.json';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { usePlanKeeper, usePlanLine, usePlans, planLine, goOn, startAgain, stopped, deleteRun, changeRun } from './plan-runs.js';
import { pushPlanView, popPlanView, _resetPlanNavForTests } from './plan-nav.js';
import { planNow, told } from './plan-now.js';
import { withNewLetters } from './plan-edit.js';
import { setPlanHost, _resetPlanModeForTests } from './plan-mode.js';
import { changePace, changeWeekdays, dayItems, missedDates, newRun, pauseRun, runStatus, tickItem, todayKey, totalDays, untickItem } from '../data/plan-engine.js';
import { startPlan } from '../data/plan-catalog.js';
import { mergePlanStore } from '../stores/store-merge.js';

const NOW = new Date(FIX.now);
const R = Object.fromEntries(FIX.runs.map((r) => [r.id.slice(3), r]));
const clone = (x) => JSON.parse(JSON.stringify(x));
const openPlans = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  localStorage.clear(); openPlans.mockClear();
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
  setPlanHost({ isRead: (b, c) => b === 'genesis' && c <= 3, openPlans });
});
afterEach(() => { vi.useRealTimers(); _resetPlanModeForTests(); delete globalThis.ReadingPlanStore; });

describe('usePlanKeeper', () => {
  it('leaves alone every plan nothing has to move in: no save, no new version', () => {
    // As they stand once a letter that left the app on 12-25 is out of them (plan-edit.test.js).
    const same = FIX.runs.filter((r) => !['st-byDateMissed', 'st-byDatePassed', 'st-neverRead'].includes(r.id)).map((r) => withNewLetters(r, NOW));
    ReadingPlanStore.replaceAll(clone(same));
    const v = ReadingPlanStore.getVersion();
    renderHook(() => usePlanKeeper({ legacy: [], onLegacyMoved: vi.fn() }));
    expect(ReadingPlanStore.getVersion()).toBe(v);
    expect(clone(ReadingPlanStore.all())).toEqual(same);
  });

  it('lets a missed finish date give way once, and keeps every check', () => {
    ReadingPlanStore.replaceAll([clone(R.byDateMissed)]);
    renderHook(() => usePlanKeeper({ legacy: [], onLegacyMoved: vi.fn() }));
    const run = ReadingPlanStore.get('st-byDateMissed');
    expect(runStatus(run, NOW).projected).toBe(R.byDateMissed.pace.date);
    expect(run.ticks).toEqual(R.byDateMissed.ticks);
    expect(planNow(run, NOW).missed.text).toMatch(/^You missed 4 days\. To finish by January 11 it is \d+ minutes a day now\.$/);
  });

  it('in a window left open since before, gives way to what the reader did to the plan in the other one', () => {
    const was = clone(R.byDateMissed), evening = new Date(NOW.getTime() - 12 * 3600e3);
    ReadingPlanStore.replaceAll([clone(was)]);
    renderHook(() => usePlanKeeper({ legacy: [], onLegacyMoved: vi.fn() }));
    const kept = clone(ReadingPlanStore.all());
    expect(kept[0].segs).not.toEqual(was.segs);
    expect(mergePlanStore([was], kept, [was])[0].segs).toEqual(kept[0].segs);
    expect(mergePlanStore([was], kept, [stopped(was, evening)])[0].status).toBe('stopped');
    expect(mergePlanStore([was], kept, [pauseRun(was, evening)])[0].status).toBe('paused');
  });

  it('moves rp1\'s settings plans in once, with what was read, and lets the settings go only when they are saved', async () => {
    const moved = vi.fn();
    ReadingPlanStore.whenSaved = () => Promise.resolve(true);
    renderHook(() => usePlanKeeper({ legacy: [{ id: 'bible-year', start: '2026-12-01' }, { id: 'volumes', start: '2026-12-10', pace: 2 }], onLegacyMoved: moved }));
    await act(async () => { await Promise.resolve(); });
    expect(ReadingPlanStore.all().map((r) => [r.id, Object.keys(r.ticks)])).toEqual([['rp1_bible-year_2026-12-01', ['genesis:1', 'genesis:2', 'genesis:3']], ['rp1_volumes_2026-12-10', []]]);
    expect(moved).toHaveBeenCalledWith([]);
    delete ReadingPlanStore.whenSaved;
  });
});

describe('a plan read to its end is finished, however it got there', () => {
  const psalms = () => startPlan('psalms', NOW), keep = () => renderHook(() => usePlanKeeper({ legacy: [], onLegacyMoved: vi.fn() }));
  const read = (run, from, to) => run.tracks[0].items.slice(from, to).reduce((r, it) => tickItem(r, it.k, '2026-12-21', NOW.getTime()), run);
  const over = () => { const [r] = ReadingPlanStore.all(), { running, earlier } = renderHook(() => usePlans()).result.current; return [r.status, r.finished, planNow(r, NOW).line, running.length, earlier.length]; };
  const END = ['finished', '2026-12-21', 'Finished December 21', 0, 1];
  it('stopped, the rest checked off on its page, then gone on with', () => {
    ReadingPlanStore.replaceAll([goOn(read(stopped(psalms(), NOW), 0, 150), NOW)]);
    keep();
    expect(over()).toEqual(END);
  });
  it('stopped, and the rest checked off on its page: it said "Waiting for you", with nothing left', () => {
    const off = stopped(read(psalms(), 0, 149), NOW), k = off.tracks[0].items[149].k, done = tickItem(off, k, '2026-12-21', NOW.getTime());
    ReadingPlanStore.replaceAll([done]);
    keep();
    expect(over()).toEqual(END);
    const back = untickItem(done, k, NOW);   // a circle tapped by mistake: stopped, as it was, not running again
    expect([back.status, back.finished, planNow(back, NOW).line]).toEqual(['stopped', undefined, 'Stopped December 22 · day 30 of 30']);
  });
  it('its last readings read in two windows', () => {
    const was = read(psalms(), 0, 148), here = read(was, 148, 149), there = read(was, 149, 150);
    ReadingPlanStore.replaceAll(mergePlanStore([was], [here], [there]));
    keep();
    expect(over()).toEqual(END);
  });
  it('its last reading read in one window, and the plan paused in another that had not seen it', () => {
    const was = read(psalms(), 0, 149), read1 = read(was, 149, 150), waits = pauseRun(was, new Date(NOW.getTime() + 5000)), [both] = mergePlanStore([was], [waits], [read1]);
    expect([both.status, Object.keys(both.ticks).length]).toEqual(['paused', 150]);
    ReadingPlanStore.replaceAll([both]);
    keep();
    expect(over()).toEqual(END);
  });
});

describe('planLine: Home\'s own row for the plan', () => {
  const line = (...ids) => planLine(ids.map((id) => clone(R[id])), NOW);
  it('says what waits, what is left, or that today is done', () => {
    expect(line('ontrack')).toEqual({ id: 'st-ontrack', label: 'Reading plan · Day 6', title: 'Genesis 17-20', sub: 'Bible in a Year · 15 min', done: false, next: { day: 5, k: 'genesis:17' } });
    expect(line('partway')).toMatchObject({ title: 'Matthew 10', sub: 'The Gospels · 4 min left' });
    expect(line('donetoday')).toEqual({ id: 'st-donetoday', label: 'Reading plan', title: 'Day 7 is done', sub: 'Psalms · tomorrow Psalms 36-40', done: true });
    expect(line('paused')).toMatchObject({ label: 'Reading plan · Paused', title: 'Matthew 9', sub: 'New Testament' });
    expect(line('spread')).toMatchObject({ title: 'Ruth 3', sub: 'Ruth in two weeks · Saturday', done: false });
    expect(planLine([], NOW)).toBe(null);
  });
  it('of several, the one whose reading waits', () => {
    expect(line('donetoday', 'paused', 'ontrack').id).toBe('st-ontrack');
    expect(line('paused', 'donetoday').id).toBe('st-donetoday');
  });
  it('a plan begun weeks ago and never read stands under the one read every day; one begun today stands first', () => {
    const day = (/** @type {string} */ d) => new Date(d + 'T12:00:00').getTime();
    const daily = { ...clone(R.ontrack), id: 'daily', created: day('2026-10-05') };
    const never = { ...clone(R.neverRead), id: 'never', created: day('2026-11-20') };
    const later = { ...clone(R.neverRead), id: 'later', created: day('2026-12-01'), start: '2027-01-01' };
    const fresh = { ...clone(R.neverRead), id: 'fresh', created: NOW.getTime(), start: todayKey(NOW) };
    const order = () => renderHook(() => usePlans()).result.current.running.map((r) => r.id);
    ReadingPlanStore.replaceAll([never, daily, later]);
    expect(order()).toEqual(['daily', 'later', 'never']);
    ReadingPlanStore.replaceAll([never, daily, fresh]);
    expect(order()).toEqual(['fresh', 'daily', 'never']);
  });
  it('reads on in one tap: the next reading of today, and nothing when today is done', () => {
    ReadingPlanStore.replaceAll([clone(R.partway)]);
    const { result } = renderHook(() => usePlanLine());
    expect([typeof result.current.read, result.current.next.k]).toEqual(['function', 'matthew-plain:10']);
    act(() => ReadingPlanStore.replaceAll([clone(R.donetoday)]));
    expect(result.current.read).toBe(null);
  });
  it('names the plan that still waits, past the one whose day has ended', () => {
    ReadingPlanStore.replaceAll([clone(R.partway), clone(R.ontrack)]);
    const next = (/** @type {string} */ except) => renderHook(() => usePlanLine(except)).result.current;
    expect([next('st-partway').id, next('st-ontrack').id]).toEqual(['st-ontrack', 'st-partway']);
    ReadingPlanStore.replaceAll([clone(R.partway)]);
    expect(next('st-partway')).toBe(null);
  });
  it('opens the plan\'s own page', () => {
    ReadingPlanStore.replaceAll([clone(R.ontrack)]);
    const { result } = renderHook(() => usePlanLine());
    act(() => result.current.open());
    expect(openPlans).toHaveBeenCalledWith([{ v: 'plan', id: 'st-ontrack' }]);   // Back from it is where he was
    act(() => ReadingPlanStore.remove('st-ontrack'));
    expect(result.current).toBe(null);
  });
});

describe('a plan ended by a reading made outside it', () => {
  /** John, every chapter but the last read. */
  const john = (over) => { let r = startPlan('john', new Date(NOW.getTime() - 20 * 864e5)); for (const it of r.tracks[0].items.slice(0, 20)) r = tickItem(r, it.k, '2026-12-21', 1); return { ...r, countAnywhere: true, ...over }; };
  const row = () => renderHook(() => usePlanLine()).result;
  it('says on Home that he finished it, until he opens it', () => {
    ReadingPlanStore.put(john());
    const line = row();
    expect(line.current.title).toBe('John 21');
    act(() => ReadingPlanStore.noteRead('john', 21));
    const { id } = ReadingPlanStore.all()[0];
    expect([line.current.title, line.current.sub, line.current.done, line.current.read]).toEqual(['You finished it', 'John', true, null]);
    act(() => line.current.open());
    expect(openPlans).toHaveBeenCalledWith([{ v: 'plan', id }]);
    expect([line.current, ReadingPlanStore.get(id).seen]).toEqual([null, true]);
  });
  it('not when its end was said, nor days later, nor over a plan that goes on', () => {
    const end = (seen, on) => ({ ...john(), status: 'finished', finished: on, seen });
    const says = (...runs) => { ReadingPlanStore.replaceAll(runs); const l = row().current; return l && l.title; };
    const [today, yesterday, before] = [0, 1, 2].map((n) => todayKey(new Date(NOW.getTime() - n * 864e5)));
    expect([says(end(false, today)), says(end(false, yesterday)), says(end(false, before)), says(end(true, today)), says(end(undefined, today))]).toEqual(['You finished it', 'You finished it', null, null, null]);
    expect(says(end(false, today), clone(R.donetoday))).toBe('Day 7 is done');
  });
});

describe('a plan can be deleted', () => {
  it('is gone from the plans, and Undo brings it back as it was', () => {
    ReadingPlanStore.replaceAll([clone(R.stopped), clone(R.ontrack)]);
    deleteRun(/** @type {any} */ (ReadingPlanStore.get('st-stopped')));
    expect(ReadingPlanStore.all().map((r) => r.id)).toEqual(['st-ontrack']);
    /** @type {any} */ (document.querySelector('#vot-toast-plan .vot-undo-btn')).click();
    expect(clone(ReadingPlanStore.get('st-stopped'))).toEqual(clone(R.stopped));
  });
});

describe('a change of a plan, while he is at it', () => {
  /** The New Testament in 90 days, two days read and two of the third day's three chapters. */
  const begun = () => {
    let run = startPlan('new-testament', NOW);
    const day = (n) => new Date(NOW.getTime() + n * 864e5);
    for (const n of [0, 1]) for (const it of dayItems(run, n)) run = tickItem(run, it.k, todayKey(day(n)), 1);
    for (const it of dayItems(run, 2).slice(0, 2)) run = tickItem(run, it.k, todayKey(day(2)), 1);
    vi.setSystemTime(day(2)); _resetPlanNavForTests(); pushPlanView({ v: 'change', id: run.id });
    ReadingPlanStore.put(run);
    return run;
  };
  /** The plan as the store has it: read again from the phone, it is another object. */
  const now = () => { ReadingPlanStore.replaceAll(clone(ReadingPlanStore.all())); return ReadingPlanStore.all()[0]; };
  /** As the page's slider saves a stop: so many days left. */
  const slide = (n) => changeRun(now(), (as, at) => changePace(as, { mode: 'days', n: runStatus(as, at).day + n }, at, n));
  const said = (r) => { const v = planNow(r, new Date()); return [v.line, v.label, v.title, v.right]; };
  const ends = (r) => runStatus(told(r, new Date()), new Date()).projected;

  it('a slider drawn down and back leaves the plan he had, and one drawn past ten stops is one change', () => {
    const run = begun(), was = said(run), left = totalDays(run) - runStatus(run, new Date()).day;
    expect([dayItems(run, 2).length, left]).toEqual([3, 88]);
    for (const n of [100, 120, 180, 260]) slide(n);
    expect(planNow(now(), new Date()).state).toBe('done');   // one chapter a day: today's is read
    slide(left);
    expect([said(now()), now().segs]).toEqual([was, run.segs]);
    expect(now().updated).toBe(Date.now());
    slide(180); const past = now(); slide(left); slide(120); slide(150); slide(180);
    expect([said(now()), now().segs]).toEqual([said(past), past.segs]);
  });
  it('a weekday taken off and put back leaves the plan he had', () => {
    const run = begun(), week = (days) => changeRun(now(), (as, at) => changeWeekdays(as, days, at));
    week([false, true, true, true, true, true, true]); week([false, true, true, true, true, true, false]);
    expect(ends(now()) > ends(run)).toBe(true);
    week([false, true, true, true, true, true, true]); week([true, true, true, true, true, true, true]);
    expect([said(now()), now().segs]).toEqual([said(run), run.segs]);
  });
  it('what he read since, another page of the plan, or the other kind of change begins from the plan as it is then', () => {
    const run = begun(), left = totalDays(run) - runStatus(run, new Date()).day;
    slide(180); const day = runStatus(now(), new Date()).day; popPlanView(); pushPlanView({ v: 'change', id: run.id }); slide(180);
    expect([day > 2, totalDays(now())]).toEqual([true, day + 180]);
    ReadingPlanStore.remove(run.id); const two = begun();
    slide(180); ReadingPlanStore.put(tickItem(now(), dayItems(two, 2)[2].k, todayKey(new Date()), 1)); slide(left);
    expect(Object.keys(now().ticks)).toHaveLength(Object.keys(two.ticks).length + 1);
    slide(100); changeRun(now(), (as, at) => changeWeekdays(as, [false, true, true, true, true, true, true], at));
    expect([totalDays(now()) - runStatus(now(), new Date()).day, now().weekdays[0]]).toEqual([100, false]);
  });
});

describe('a plan that waits goes on', () => {
  it('stopped, or paused, or both: from the same day, and none of the days away was missed', () => {
    for (const id of ['stopped', 'stoppedPaused', 'paused']) {
      const run = goOn(clone(R[id]), NOW), day = planNow(R[id], NOW).day;
      expect([run.status, planNow(run, NOW).day, planNow(run, NOW).missed]).toEqual(['running', day, null]);
      expect(run.ticks).toEqual(R[id].ticks);
      const from = R[id].paused || R[id].stopped;
      expect(missedDates(run, NOW).filter((d) => d >= from)).toEqual([]);
    }
  });
  it('stopped keeps what was read; starting again is a new plan of the same readings', () => {
    const off = stopped(clone(R.ontrack), NOW);
    expect([off.status, off.stopped, off.ticks]).toEqual(['stopped', '2026-12-22', R.ontrack.ticks]);
    const next = startAgain(off, NOW);
    expect(next.id).not.toBe(off.id);
    expect([next.name, next.start, next.ticks, next.countAnywhere]).toEqual(['Bible in a Year', '2026-12-22', {}, false]);
    expect(startAgain({ ...off, countAnywhere: true }, NOW)).toMatchObject({ countAnywhere: true, countFrom: '2026-12-22' });
    expect(tickItem(next, 'genesis:1', todayKey(NOW), 1).ticks).toEqual({ 'genesis:1': '2026-12-22' });
  });
  it('a plan stored with more days than readings, in days or in minutes, starts again with a day for each', () => {
    const tracks = [{ kind: 'bible', by: 'count', items: [1, 2, 3, 4].map((c) => ({ k: 'ruth:' + c, w: 600 })) }];
    for (const pace of [{ mode: 'days', n: 14 }, { mode: 'minutes', n: 1 }]) {
      const old = newRun({ plan: 'custom', tracks, pace }, NOW);
      expect([totalDays(old) > 4, totalDays(startAgain(old, NOW))]).toEqual([true, 4]);
    }
  });
});
