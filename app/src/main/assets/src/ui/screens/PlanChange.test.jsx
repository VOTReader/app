// @ts-nocheck
/* "How much a day" counts the days left; the plan's own pace is a number of days for the whole of it. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { PlanChange } from './PlanChange.jsx';
import { startPlan } from '../../data/plan-catalog.js';
import { changePace, changeWeekdays, dayItems, hasEmptyDays, newRun, pauseRun, resumeRun, runStatus, tickItem, todayKey, totalDays } from '../../data/plan-engine.js';
import { pausePlan, startAgain } from '../../utils/plan-runs.js';
import { planLink } from '../../utils/plan-link.js';
import { planNow, longDate } from '../../utils/plan-now.js';

const NOW = new Date(2026, 11, 22, 9, 30);
let run;
beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); window.ReadingPlanStore = { get: () => run, put: (r) => { run = r; } }; });
afterEach(() => { cleanup(); vi.useRealTimers(); delete window.ReadingPlanStore; });

describe('the slider of a plan partly read', () => {
  it('moved away and back, the plan is as long as it was, also from day 1 again and for a friend', () => {
    const day = (n) => new Date(2026, 11, 20 + n, 9, 30);
    run = startPlan('john', day(0));
    for (let d = 0; d < 2; d++) for (const it of runStatus(run, day(d)).todayItems) run = tickItem(run, it.k, todayKey(day(d)), day(d).getTime());
    const was = run, page = () => <PlanChange run={run} now={NOW} />;
    const { rerender } = render(page());
    const slide = (to) => { fireEvent.change(screen.getByRole('slider'), { target: { value: String(to) } }); rerender(page()); };
    const begin = Number(screen.getByRole('slider').value);
    slide(begin + 1);
    expect(totalDays(run)).toBeLessThan(21);
    slide(begin);
    expect([totalDays(run), run.target, runStatus(run, NOW).day]).toEqual([21, was.target, 2]);
    expect(totalDays(startAgain(run, NOW))).toBe(21);
    expect(planLink(run)).toMatch(/\?plan=john:21$/);
  });

  it('today read and tomorrow begun, it finishes on the day the plan\'s page says, and by the date picked', () => {
    run = startPlan('psalms', NOW);
    for (const it of [...dayItems(run, 0), dayItems(run, 1)[0]]) run = tickItem(run, it.k, todayKey(NOW), NOW.getTime());
    const page = () => <PlanChange run={run} now={NOW} />, ticks = run.ticks;
    const { rerender } = render(page()), field = () => screen.getByLabelText(/^Finish date/), said = () => planNow(run, NOW).line.split(' · finishes ')[1];
    expect(longDate(field().value, NOW)).toBe(said());
    fireEvent.change(screen.getByRole('slider'), { target: { value: String(Number(screen.getByRole('slider').value) + 1) } }); rerender(page());
    expect(longDate(field().value, NOW)).toBe(said());
    fireEvent.change(field(), { target: { value: '2027-01-10' } }); rerender(page());
    expect([field().value, said(), run.ticks]).toEqual(['2027-01-10', 'January 10, 2027', ticks]);
    fireEvent.click(screen.getByRole('switch', { name: 'Saturday' })); rerender(page());
    expect([field().value, said(), run.ticks]).toEqual(['2027-01-10', 'January 10, 2027', ticks]);
  });
});

describe('a plan read in another window meanwhile', () => {
  it('keeps those checks, whatever is changed here before the page has drawn them', () => {
    const drawn = run = startPlan('john', NOW);
    render(<PlanChange run={run} now={NOW} />);
    const there = [...dayItems(run, 0), ...dayItems(run, 1)].map((it) => it.k), checks = () => Object.keys(run.ticks);
    for (const k of there) run = tickItem(run, k, todayKey(NOW), NOW.getTime());
    fireEvent.change(screen.getByRole('slider'), { target: { value: String(Number(screen.getByRole('slider').value) + 1) } });
    expect(checks()).toEqual(there);
    // What is left begins after what was read there.
    expect(dayItems(run, 2)[0].k).toBe('john:' + (there.length + 1));
    fireEvent.click(screen.getByRole('switch', { name: 'Saturday' }));
    expect(checks()).toEqual(there);
    pausePlan(drawn);
    expect([run.status, checks()]).toEqual(['paused', there]);
  });
});

describe('a plan paused until after its finish date', () => {
  it('says the finish it has when it goes on, not the date gone by', () => {
    const at = (n) => new Date(2026, 11, 22 + n, 9, 30);
    run = changePace(startPlan('john', at(-10)), { mode: 'by', date: '2026-12-20' }, at(-10));
    for (const it of dayItems(run, 0)) run = tickItem(run, it.k, todayKey(at(-10)), at(-10).getTime());
    run = pauseRun(run, at(-8));
    render(<PlanChange run={run} now={NOW} />);
    const goesOn = runStatus(resumeRun(run, NOW), NOW).projected;
    expect(goesOn > '2026-12-22').toBe(true);
    expect(screen.getByLabelText(/^Finish date/).value).toBe(goesOn);
  });
});

describe('a plan kept with more days than readings, as they were made until now', () => {
  const made = () => newRun({ plan: 'john', name: 'John', tracks: startPlan('john', NOW).tracks, pace: { mode: 'days', n: 75 } }, NOW);
  it('is told here as on its own page: its finish, how often it reads, its own stop on the slider', () => {
    for (const plan of [made(), { ...made(), pace: { mode: 'by', date: '2027-03-06' } }]) {
      run = plan;
      const { container, unmount } = render(<PlanChange run={run} now={NOW} />);
      expect(hasEmptyDays(run)).toBe(true);
      expect('finishes ' + longDate(screen.getByLabelText(/^Finish date/).value, NOW)).toBe(planNow(run, NOW).line.split(' · ')[1]);
      expect(container.querySelector('.pl-pace-each').textContent).toBe('a chapter every ' + Math.round(totalDays(run) / 21) + ' days');
      expect(screen.getByRole('slider').value).toBe('0');
      unmount();
    }
  });
});

describe('the days of the week', () => {
  it('turned on under a finish date: a chapter on each of them and done before the date; turned off again, the plan is as it was', () => {
    const date = '2027-05-16';   // 21 Sundays, 21 chapters
    run = changePace(changeWeekdays(startPlan('john', NOW), [true, false, false, false, false, false, false], NOW), { mode: 'by', date }, NOW);
    const page = () => <PlanChange run={run} now={NOW} />, { rerender, container } = render(page());
    const tap = (day) => { fireEvent.click(screen.getByRole('switch', { name: day })); rerender(page()); }, text = (cls) => container.querySelector(cls).textContent;
    const says = () => [totalDays(run), hasEmptyDays(run), planNow(run, NOW).line.split(' · ')[1], screen.getByLabelText(/^Finish date/).value, text('.pl-finish-text'), text('.pl-pace-note')];
    const was = [21, false, 'finishes May 16, 2027', date, 'Finish by May 16, 2027', 'Miss a day and the days left get a little longer.'];
    expect(says()).toEqual(was);
    tap('Monday');
    expect(says()).toEqual([21, false, 'finishes March 7, 2027', '2027-03-07', 'Finishes March 7, 2027', 'Miss a day and it finishes a day later.']);
    tap('Monday');
    expect(says()).toEqual(was);
  });
});
