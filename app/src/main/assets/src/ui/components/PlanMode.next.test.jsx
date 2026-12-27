// @ts-nocheck
/* The last page of a plan's day names what is read next, and "Keep reading" opens that. A day read once more named the day
   after today's, today's reading still open, and its button turned on into the next day of long ago. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { startPlan } from '../../data/plan-catalog.js';
import { markDay, pauseRun, dayItems } from '../../data/plan-engine.js';
import { turnPage } from '../../utils/page-turn.js';
import { openReading, _resetPlanModeForTests } from '../../utils/plan-mode.js';
import { PlanDayPage, bookmarkOf } from './PlanMode.jsx';
import { HOLY_DAYS_LETTER_IDS } from '../../utils/hl-keys.js';

vi.mock('../../utils/page-turn.js', async (real) => ({ ...(await real()), turnPage: vi.fn() }));
vi.mock('../../utils/plan-mode.js', async (real) => ({ ...(await real()), openReading: vi.fn() }));

const on = (day, h = 9) => new Date(2026, 11, day, h);
/** John, a chapter a day since the 20th; `read` is each day read and its date. */
const john = (read) => read.reduce((r, [d, date]) => markDay(r, d, true, on(date)), startPlan('john', on(20)));
const page = (run, day) => {
  ReadingPlanStore.replaceAll([run]);
  const { container, getByText } = render(<PlanDayPage place={{ kind: 'plan-end', runId: run.id, day }} active />);
  return { next: container.querySelector('.pm-next').textContent, keep: () => fireEvent.click(getByText('Keep reading')) };
};

beforeEach(() => {
  vi.useFakeTimers({ now: on(22), toFake: ['Date'] });
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
  globalThis.ScreenLayout = (p) => <div>{p.children}</div>;
  turnPage.mockReset(); openReading.mockReset();
});
afterEach(() => { cleanup(); vi.useRealTimers(); _resetPlanModeForTests(); delete globalThis.ReadingPlanStore; delete globalThis.ScreenLayout; });

describe('what comes after a day of a plan', () => {
  it('today done: tomorrow, a page on', () => {
    const p = page(john([[0, 20], [1, 21], [2, 22]]), 2);
    expect(p.next).toBe('TomorrowJohn 4');
    p.keep(); expect(turnPage).toHaveBeenCalledWith('next'); expect(openReading).not.toHaveBeenCalled();
  });
  it('an old day read again, today done: tomorrow, not the next old day', () => {
    const run = john([[0, 20], [1, 21], [2, 22]]), p = page(run, 0);
    expect(p.next).toBe('TomorrowJohn 4');
    p.keep(); expect(openReading).toHaveBeenCalledWith(run.id, 3, 'john:4'); expect(turnPage).not.toHaveBeenCalled();
  });
  it('an old day read again, today still to read: today', () => {
    const run = john([[0, 20], [1, 21]]), p = page(run, 0);
    expect(p.next).toBe('TodayJohn 3');
    p.keep(); expect(openReading).toHaveBeenCalledWith(run.id, 2, 'john:3');
  });
  it('a day read ahead: the one after it', () => {
    const p = page(john([[0, 20], [1, 21], [3, 22]]), 3);
    expect(p.next).toMatch(/John 5$/);
    p.keep(); expect(turnPage).toHaveBeenCalledWith('next');
  });
  it('a plan that waits: the day it waits at', () => {
    const run = pauseRun(john([[0, 20], [1, 21]]), on(22)), p = page(run, 0);
    expect(p.next).toBe('Day 3John 3');
    p.keep(); expect(openReading).toHaveBeenCalledWith(run.id, 2, 'john:3');
  });
  it('the last day read ahead, the one before it read last: the plan is finished, and the page says so', () => {
    const run = john([[20, 21], ...Array.from({ length: 20 }, (_, d) => [d, 22])]);
    expect(run.status).toBe('finished');
    ReadingPlanStore.replaceAll([run]);
    const draw = (day) => render(<PlanDayPage place={{ kind: 'plan-end', runId: run.id, day }} active />).container;
    const now = draw(19);
    expect(now.querySelector('h1').textContent).toBe('You finished it');
    expect(now.textContent).toContain('21 chapters in 2 days');
    expect(now.textContent).toContain('Start another plan');
    expect(ReadingPlanStore.get(run.id).seen).toBe(true);
    expect(draw(4).querySelector('h1').textContent).toBe('Day 5 is done');   // once told, an old day is only that
  });
  it('"I have read them", tapped by mistake on the last day, can be taken back', () => {
    const run = startPlan('john', on(20), { pace: { mode: 'days', n: 2 } }), last = dayItems(run, 1).map((it) => it.k);
    ReadingPlanStore.replaceAll([markDay(run, 0, true, on(21))]);
    const { container, getByText } = render(<PlanDayPage place={{ kind: 'plan-end', runId: run.id, day: 1 }} active />);
    fireEvent.click(getByText('I have read them'));
    expect(container.querySelector('h1').textContent).toBe('You finished it');
    act(() => document.querySelector('.vot-toast.show button').click());
    expect(container.querySelector('h1').textContent).toBe('The end of day 2');
    expect(last.filter((k) => k in ReadingPlanStore.get(run.id).ticks)).toEqual([]);
  });

  it('the day whose reading ended the plan says so, the last day read before it; an older day does not', () => {
    const run = john([...Array.from({ length: 19 }, (_, d) => [d, 20]), [20, 21], [19, 22]]);
    expect([run.status, run.finished]).toEqual(['finished', '2026-12-22']);
    ReadingPlanStore.replaceAll([run]);
    const said = (day) => { const { container, unmount } = render(<PlanDayPage place={{ kind: 'plan-end', runId: run.id, day }} active />), t = container.querySelector('h1').textContent; unmount(); return t; };
    expect([said(19), said(20), said(4)]).toEqual(['You finished it', 'You finished it', 'Day 5 is done']);
  });
});

describe('the ribbon of a plan\'s page', () => {
  // "The Holy Days" was kept under letter: and its own page asks for wtlb: the ribbon stayed dark, and a second tap made a second bookmark.
  it('keeps the page under the key its own view asks for', () => {
    const key = (/** @type {string} */ col, /** @type {string} */ id) => bookmarkOf(/** @type {any} */ ({ kind: 'letter', col, id }))?.hlKey;
    expect(key('holydays', 'the-holy-days')).toBe('wtlb:the-holy-days');
    for (const id of HOLY_DAYS_LETTER_IDS) expect(key('holydays', id)).toBe('letter:' + id);
    expect([key('wtlb1', 'devotion'), key('blessed', 'introduction'), key('two', 'the-wide-path')]).toEqual(['wtlb:devotion', 'wtlb:blessed-introduction', 'letter:the-wide-path']);
  });
});
