// @ts-nocheck
/* "Change plan" counts the days left; the plan's own pace is a number of days for the whole of it. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { PlanChange } from './PlanChange.jsx';
import { startPlan } from '../../data/plan-catalog.js';
import { runStatus, tickItem, todayKey, totalDays } from '../../data/plan-engine.js';
import { startAgain } from '../../utils/plan-runs.js';
import { planLink } from '../../utils/plan-link.js';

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
});
