// @ts-nocheck
/* "Change plan" counts the days left; the plan's own pace is a number of days for the whole of it. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { PlanChange } from './PlanChange.jsx';
import { startPlan } from '../../data/plan-catalog.js';
import { changePace, changeWeekdays, dayItems, hasEmptyDays, markDay, missedDates, newRun, pauseRun, resumeRun, runStatus, tickItem, todayKey, totalDays } from '../../data/plan-engine.js';
import { startAgain } from '../../utils/plan-runs.js';
import { planLink } from '../../utils/plan-link.js';
import { planDaysView, planNow } from '../../utils/plan-now.js';
import { unmeteredNow } from '../../utils/auto-download.js';

const NOW = new Date(2026, 11, 22, 9, 30);
let run;
beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); window.ReadingPlanStore = { get: () => run, put: (r) => { run = r; } }; });
afterEach(() => { cleanup(); vi.useRealTimers(); delete window.ReadingPlanStore; });

describe('the slider of a plan partly read', () => {
  it('moved away and back, the plan is as long as it was, also from day 1 again and for a friend', () => {
    const day = (n) => new Date(2026, 11, 20 + n, 9, 30);
    run = startPlan('john', day(0));
    for (let d = 0; d < 2; d++) for (const it of runStatus(run, day(d)).todayItems) run = tickItem(run, it.k, todayKey(day(d)), day(d).getTime());
    const was = run, page = () => <PlanChange run={run} now={NOW} onContents={() => {}} onDone={() => {}} onStopped={() => {}} />;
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
    const page = () => <PlanChange run={run} now={NOW} onContents={() => {}} onDone={() => {}} onStopped={() => {}} />, ticks = run.ticks;
    const { rerender } = render(page()), field = () => screen.getByLabelText(/^Finish date/);
    expect(field().value).toBe(planNow(run, NOW).finish);
    fireEvent.change(screen.getByRole('slider'), { target: { value: String(Number(screen.getByRole('slider').value) + 1) } }); rerender(page());
    expect(field().value).toBe(planNow(run, NOW).finish);
    fireEvent.change(field(), { target: { value: '2027-01-10' } }); rerender(page());
    expect([field().value, planNow(run, NOW).finish, run.ticks]).toEqual(['2027-01-10', '2027-01-10', ticks]);
    fireEvent.click(screen.getByRole('switch', { name: 'Saturday' })); rerender(page());
    expect([field().value, planNow(run, NOW).finish, run.ticks]).toEqual(['2027-01-10', '2027-01-10', ticks]);
  });
});

describe('a plan read in another window meanwhile', () => {
  it('keeps those checks, whatever is changed here before the page has drawn them', () => {
    run = startPlan('john', NOW);
    render(<PlanChange run={run} now={NOW} onContents={() => {}} onDone={() => {}} onStopped={() => {}} />);
    const there = [...dayItems(run, 0), ...dayItems(run, 1)].map((it) => it.k), checks = () => Object.keys(run.ticks);
    const read = () => { for (const k of there) run = tickItem(run, k, todayKey(NOW), NOW.getTime()); };
    read();
    fireEvent.change(screen.getByRole('slider'), { target: { value: String(Number(screen.getByRole('slider').value) + 1) } });
    expect(checks()).toEqual(there);
    // What is left begins after what was read there.
    expect(dayItems(run, 2)[0].k).toBe('john:' + (there.length + 1));
    fireEvent.click(screen.getByRole('switch', { name: 'Saturday' }));
    expect(checks()).toEqual(there);
    fireEvent.click(screen.getByRole('button', { name: /^Pause/ }));
    expect([run.status, checks()]).toEqual(['paused', there]);
  });
});

describe('the next week’s audio', () => {
  const connection = (value) => Object.defineProperty(window.navigator, 'connection', { configurable: true, value });
  afterEach(() => connection(undefined));

  it('has its switch where the phone can tell it is on Wi-Fi, and nowhere else: nothing would come', () => {
    run = startPlan('john', NOW);
    const page = () => <PlanChange run={run} now={NOW} onContents={() => {}} onDone={() => {}} onStopped={() => {}} />, { rerender } = render(page());
    const row = () => screen.queryByRole('switch', { name: /^Download the next week/ });
    expect([unmeteredNow(), row()]).toEqual([false, null]);   // an iPhone's browser, a computer
    connection({ type: 'cellular' }); rerender(page());
    expect(row().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(row()); rerender(page());
    expect([run.autoAudio, row().getAttribute('aria-checked')]).toEqual([false, 'false']);
  });
});

describe('a plan paused until after its finish date', () => {
  it('says the finish it has when it goes on, not the date gone by', () => {
    const at = (n) => new Date(2026, 11, 22 + n, 9, 30);
    run = changePace(startPlan('john', at(-10)), { mode: 'by', date: '2026-12-20' }, at(-10));
    for (const it of dayItems(run, 0)) run = tickItem(run, it.k, todayKey(at(-10)), at(-10).getTime());
    run = pauseRun(run, at(-8));
    render(<PlanChange run={run} now={NOW} onContents={() => {}} onDone={() => {}} onStopped={() => {}} />);
    const goesOn = planNow(resumeRun(run, NOW), NOW).finish;
    expect(goesOn > '2026-12-22').toBe(true);
    expect(screen.getByLabelText(/^Finish date/).value).toBe(goesOn);
  });
});

describe('a plan kept with more days than readings, as they were made until now', () => {
  const laid = (pace, n) => ({ ...newRun({ plan: 'john', name: 'John', tracks: startPlan('john', NOW).tracks, pace: { mode: 'days', n } }, NOW), pace });
  const made = () => laid({ mode: 'minutes', n: 1 }, 78), dated = () => laid({ mode: 'by', date: '2027-05-26' }, 156);
  it('is told here as on its own page: its finish, how often it reads, its own stop on the slider', () => {
    for (const plan of [made(), dated()]) {
      run = plan;
      const { container, unmount } = render(<PlanChange run={run} now={NOW} onContents={() => {}} onDone={() => {}} onStopped={() => {}} />);
      expect(hasEmptyDays(run)).toBe(true);
      expect(screen.getByLabelText(/^Finish date/).value).toBe(planNow(run, NOW).finish);
      expect(container.querySelector('.pl-pace-each').textContent).toBe('a chapter every ' + Math.round(totalDays(run) / 21) + ' days');
      expect(screen.getByRole('slider').value).toBe('0');
      unmount();
    }
  });
});

describe('the days of the week', () => {
  it('days turned on under a finish date: a chapter on each of them and done before the date; turned off again, the plan is as it was', () => {
    const date = '2027-05-16';   // 21 Sundays, 21 chapters
    run = changePace(changeWeekdays(startPlan('john', NOW), [true, false, false, false, false, false, false], NOW), { mode: 'by', date }, NOW);
    const page = () => <PlanChange run={run} now={NOW} onContents={() => {}} onDone={() => {}} onStopped={() => {}} />, { rerender, container } = render(page());
    const tap = (day) => { fireEvent.click(screen.getByRole('switch', { name: day })); rerender(page()); }, text = (cls) => container.querySelector(cls).textContent;
    const says = () => [totalDays(run), hasEmptyDays(run), planNow(run, NOW).finish, screen.getByLabelText(/^Finish date/).value, text('.pl-finish-text'), text('.pl-pace-note')];
    const was = [21, false, date, date, 'Finish by May 16, 2027', 'Miss a day and the days left get a little longer.'];
    expect(says()).toEqual(was);
    tap('Monday');
    expect(says()).toEqual([21, false, '2027-03-07', '2027-03-07', 'Finishes March 7, 2027', 'Miss a day and it finishes a day later.']);
    tap('Monday');
    expect(says()).toEqual(was);
  });

  it('the weekend turned on: the ones gone by were off, not missed; a day missed from then on is', () => {
    const at = (n) => new Date(2026, 11, n, 9, 30);
    run = changeWeekdays(startPlan('john', at(7)), [false, true, true, true, true, true, false], at(7));
    for (const n of [7, 8, 9, 10, 11, 14, 15, 16, 17, 18]) run = markDay(run, runStatus(run, at(n)).day, true, at(n));
    vi.setSystemTime(at(21));   // a Monday, nothing missed
    const page = () => <PlanChange run={run} now={at(21)} onContents={() => {}} onDone={() => {}} onStopped={() => {}} />, { rerender } = render(page());
    for (const day of ['Saturday', 'Sunday']) { fireEvent.click(screen.getByRole('switch', { name: day })); rerender(page()); }
    expect(run.weekdays.every(Boolean)).toBe(true);
    expect([planNow(run, at(21)).missed, missedDates(run, at(21))]).toEqual([null, []]);
    expect(planDaysView(run, at(21)).past.rows.filter((r) => r.gap)).toEqual([]);
    expect(missedDates(run, at(28))).toEqual([21, 22, 23, 24, 25, 26, 27].map((n) => '2026-12-' + n));
  });
});
