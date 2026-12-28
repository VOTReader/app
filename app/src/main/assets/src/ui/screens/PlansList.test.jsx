// @ts-nocheck
/* The first page of Reading plans (Corbin 12-28: "Active, inactive, change, delete, start, pause, new"). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent, within } from '@testing-library/react';
import { fingerTap } from '../pager/test-utils.jsx';
import { ScreenLayout as RealScreenLayout } from '../components/ScreenLayout.jsx';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { _resetPlanNavForTests, openPlanNav } from '../../utils/plan-nav.js';
import { setReadingHost } from '../../utils/reading-list.js';
import { _resetToasts } from '../../utils/toast.js';
import { guardDoubleTaps } from '../../utils/tap-guard.js';
import { dayItems, pauseRun, tickItem, todayKey } from '../../data/plan-engine.js';
import { startPlan } from '../../data/plan-catalog.js';
import { stopped } from '../../utils/plan-runs.js';
import { PlansScreen } from './PlansScreen.jsx';

const NOW = new Date(2026, 11, 27, 9, 30), at = (n) => new Date(2026, 11, 27 + n, 9, 30);
const readDay = (run, d, n) => { for (const it of dayItems(run, d)) run = tickItem(run, it.k, todayKey(at(n)), at(n).getTime()); return run; };
const plan = (id, kind, n = 0, over = {}) => ({ ...startPlan(kind, at(n), over), id, created: at(n).getTime() });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const button = (name) => screen.getByRole('button', { name });
const press = async (el, o) => { fireEvent.click(el, o); await settle(); };
/** What stands under a heading: each card's button. */
const under = (label) => {
  const head = screen.queryByRole('heading', { name: label, level: 2 }), box = head && head.closest('.ui-label-row').nextElementSibling;
  return !box ? null : box.matches('.pl-none') ? box.textContent : [...box.querySelectorAll('.ui-btn')].map((b) => b.getAttribute('aria-label'));
};
const words = (id) => [...document.querySelectorAll('[data-place="' + id + '"] .pl-card-open > span:not(.pl-meter)')].map((x) => x.textContent.replaceAll('\u00a0', ' ')).join(' | ');
const undo = () => press(document.querySelector('.vot-undo-btn'));
const status = (id) => (ReadingPlanStore.get(id) || {}).status;
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const open = async (...runs) => { ReadingPlanStore.replaceAll(runs); render(<PlansScreen isRead={() => false} onBack={() => {}} />); await settle(); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  globalThis.__scrollEl = null;
  globalThis.ScreenLayout = (p) => <RealScreenLayout hideTabsBtn {...p} />;
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
  _resetPlanNavForTests();
});
afterEach(() => { cleanup(); setReadingHost(null); _resetToasts(); vi.useRealTimers(); for (const k of ['ScreenLayout', '__scrollEl', 'ReadingPlanStore']) delete globalThis[k]; });

describe('the list', () => {
  it('Active, Inactive and Finished, each plan with the one button that fits', async () => {
    const done = readDay(plan('a', 'john'), 0, 0), waits = plan('b', 'bible'), rests = pauseRun(readDay(plan('c', 'psalms', -9), 0, -9), at(-8)), off = stopped(plan('d', 'new-testament', -20), at(-3));
    const over = { ...plan('e', 'john', -30), status: 'finished', finished: '2026-12-20', ticks: Object.fromEntries(plan('e', 'john').tracks[0].items.map((it) => [it.k, '2026-12-20'])) };
    await open(done, waits, rests, off, over);
    expect(under('Active')).toEqual(['Pause The Bible', 'Pause John']);   // what still waits today comes first
    expect(under('Inactive')).toEqual(['Start Psalms', 'Start New Testament']);   // paused, and stopped in the app before 12-28
    expect(under('Finished')).toEqual(['Start over John']);
    expect([words('b'), words('a'), words('c'), words('e')]).toEqual(['The Bible | Genesis 1-3', 'John | Done today', 'Psalms | 5% read', 'John | Finished Dec 20, 2026']);
  });
  it('says what a plan is behind, and what is left of a day read in part', async () => {
    await open(tickItem(plan('b', 'bible'), 'genesis:1', todayKey(NOW), NOW.getTime()), readDay(plan('late', 'john', -4), 0, -4));
    expect(words('b')).toBe('The Bible | Genesis 2-3');
    expect(words('late')).toBe('John | 3 days behind');
  });
  it('no plan yet: None twice, and New', async () => {
    await open();
    expect([title(), under('Active'), under('Inactive'), under('Finished')]).toEqual(['Reading plans', 'None', 'None', null]);
    await press(button('New'));
    expect(title()).toBe('New plan');
    await press(button('Back'));
    expect(title()).toBe('Reading plans');
  });
  it.each([['running', (r) => r], ['paused', (r) => pauseRun(r, NOW)], ['stopped', (r) => stopped(r, NOW)]])('a plan that is %s opens on its page, and Back is the list', async (_how, as) => {
    await open(as(plan('a', 'john')));
    await press(button(/^John/));
    expect(title()).toBe('John');
    await press(button('Back'));
    expect(title()).toBe('Reading plans');
  });
  it('from Home\'s own row the plan\'s page is the bottom one: Back is Home, and the list is under its dots', async () => {
    const onBack = vi.fn(), tab = { id: 't', screen: 'reading-plans', plansAt: null };
    setReadingHost({ tab: () => tab, patch: (p) => { Object.assign(tab, typeof p === 'function' ? p(tab) : p); } });
    ReadingPlanStore.replaceAll([plan('a', 'john'), plan('b', 'bible')]);
    openPlanNav([{ v: 'plan', id: 'a' }]);
    render(<PlansScreen isRead={() => false} onBack={onBack} backLabel="Home" />); await settle();
    expect(title()).toBe('John');
    await press(button('More')); await press(button('All plans'));
    expect(title()).toBe('Reading plans');
    await press(button('Back')); await press(button(/^Back/));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('its buttons', () => {
  it('Pause pauses at once, Start goes on, and Undo takes either back with every check', async () => {
    const run = readDay(plan('a', 'john', -1), 0, -1);
    await open(run);
    await press(button('Pause John'));
    expect([status('a'), ReadingPlanStore.get('a').paused, under('Inactive')]).toEqual(['paused', '2026-12-27', ['Start John']]);
    await undo();
    expect([status('a'), ReadingPlanStore.get('a').paused, ReadingPlanStore.get('a').ticks]).toEqual(['running', undefined, run.ticks]);
    await press(button('Pause John')); await press(button('Start John'));
    expect(status('a')).toBe('running');
    await undo();
    expect(status('a')).toBe('paused');
  });
  it('the dots have Change, Start over, Share and Delete; nothing that stands on the card', async () => {
    await open(plan('a', 'john'));
    await press(button('More for John'));
    const sheet = screen.getByRole('dialog', { name: 'John' });
    expect([...sheet.querySelectorAll('.ui-sheet-action')].map((b) => b.textContent)).toEqual(['Change', 'Start over', 'Share', 'Delete']);
    await press(within(sheet).getByRole('button', { name: 'Change' }));
    expect(title()).toBe('Change plan');
  });
  it('Delete takes it from the list, and Undo brings it back as it was', async () => {
    const old = stopped(plan('old', 'john', -9), at(-3));
    await open(old, plan('b', 'bible'));
    await press(button('More for John')); await press(button('Delete'));
    expect([ReadingPlanStore.get('old'), under('Inactive')]).toEqual([null, 'None']);
    await undo();
    expect(ReadingPlanStore.get('old')).toEqual(old);
  });
  it('Start over: the same readings from the first, today; Undo has the old plan back', async () => {
    const run = readDay(readDay(plan('a', 'john', -1), 0, -1), 1, 0);
    await open(run);
    await press(button('More for John')); await press(button('Start over'));
    const [next] = ReadingPlanStore.all();
    expect([ReadingPlanStore.all().length, next.start, Object.keys(next.ticks), next.tracks[0].items.length]).toEqual([1, '2026-12-27', [], 21]);
    await undo();
    expect(ReadingPlanStore.all().map((r) => [r.id, Object.keys(r.ticks).length])).toEqual([['a', 2]]);
  });
});

describe('its button, tapped twice by a finger', () => {
  let off = () => {};
  const tap = async (el, x, y) => { fingerTap(el, x, y); await settle(); };
  beforeEach(() => { off = guardDoubleTaps(); });
  afterEach(() => { off(); delete document.elementFromPoint; });
  it.each([['another', 'bible'], ['one of the same name', 'john']])('Pause is not the Pause of the plan that comes to stand there: %s', async (_which, kind) => {
    const first = kind + '-1', next = kind + '-2';
    await open(plan(first, 'john'), plan(next, kind));
    await tap(document.querySelector('[data-place="' + first + '"] .ui-btn'), 340, 150);
    await tap(document.querySelector('[data-place="' + next + '"] .ui-btn'), 342, 151);
    expect([status(first), status(next)]).toEqual(['paused', 'running']);
  });
});
