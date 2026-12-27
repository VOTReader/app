// @ts-nocheck
/* The list of plans (Corbin, 2026-12-27: "it's hard for me to tell which plans are active, how to pause one, how to start one [...]
   and the earlier doesn't mean anything [...] and it doesn't offer me a delete button"). */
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
/** What stands under a heading: each card's words and its button's name. */
const under = (label) => within(screen.getByRole('group', { name: label })).getAllByRole('button').filter((b) => b.matches('.ui-btn')).map((b) => b.getAttribute('aria-label'));
const words = (id) => [...document.querySelectorAll('[data-place="' + id + '"] .ui-row-text > span')].map((x) => x.textContent.replaceAll('\u00a0', ' ')).join(' | ');
const undo = () => press(document.querySelector('.vot-undo-btn'));
const status = (id) => (ReadingPlanStore.get(id) || {}).status;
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

describe('the list says how each plan stands', () => {
  it('under Reading now, Paused and Ended, each with the button that fits; a heading with nothing under it is not there', async () => {
    const done = readDay(plan('a', 'john'), 0, 0), waits = plan('b', 'bible'), rests = pauseRun(readDay(plan('c', 'psalms', -9), 0, -9), at(-8)), over = stopped(plan('d', 'new-testament', -20), at(-3));
    await open(done, waits, rests, over);
    expect(under('Reading now')).toEqual(['Pause The Bible', 'Pause John']);   // what still waits today comes first
    expect(under('Paused')).toEqual(['Continue Psalms']);
    expect(under('Ended')).toEqual(['Delete New Testament']);
    expect(words('b')).toBe('The Bible | Day 1 of 365 | Today: Genesis 1-3');
    expect(words('c')).toBe('Psalms | Paused December 19 · day 2 of 30');
    expect(words('d')).toBe('New Testament | Stopped December 24 · day 1 of 90');
    expect(document.body.textContent).not.toMatch(/Earlier/);
    cleanup(); _resetPlanNavForTests();
    await open(waits);
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Reading plans', 'Reading now']);
  });

  it('done for today, it says what comes tomorrow: it is not finished', async () => {
    await open(readDay(plan('a', 'john'), 0, 0));
    expect(words('a')).toBe('John | Day 1 of 21 · done for today | Tomorrow: John 2');
  });

  it('a day read in part: only what is left of it', async () => {
    await open(tickItem(plan('b', 'bible'), 'genesis:1', todayKey(NOW), NOW.getTime()));
    expect(words('b')).toBe('The Bible | Day 1 of 365 | Today: Genesis 2-3');
  });

  it('of two plans of the Volumes, the one begun further on says where', async () => {
    const far = startPlan('volumes', NOW).tracks[0].items[450];
    await open(plan('a', 'volumes'), plan('b', 'volumes', 0, { from: far.k }));
    expect([words('a').includes('From'), words('b').includes('From ' + far.t)]).toEqual([false, true]);
  });
});

describe('its one button', () => {
  it('Pause pauses at once, Continue goes on, and Undo takes either back with every check', async () => {
    const run = readDay(plan('a', 'john', -1), 0, -1);
    await open(run);
    await press(button('Pause John'));
    expect([status('a'), ReadingPlanStore.get('a').paused, under('Paused')]).toEqual(['paused', '2026-12-27', ['Continue John']]);
    expect(document.querySelector('.vot-toast').textContent).toBe('John pausedUndo');
    await undo();
    expect([status('a'), ReadingPlanStore.get('a').paused, ReadingPlanStore.get('a').ticks]).toEqual(['running', undefined, run.ticks]);
    await press(button('Pause John'));
    await press(button('Continue John'));
    expect(status('a')).toBe('running');
    await undo();
    expect(status('a')).toBe('paused');
  });

  it('Delete asks first, and can still be undone', async () => {
    await open(stopped(plan('old', 'john', -9), at(-3)), plan('b', 'bible'));
    await press(button('Delete John'));
    expect(status('old')).toBe('stopped');
    const ask = screen.getByRole('dialog', { name: 'Delete this plan?' });
    expect(ask.textContent).toContain('John is removed from your plans. What you read in it stays read.');
    await press(within(ask).getByRole('button', { name: 'Delete' }));
    expect(ReadingPlanStore.get('old')).toBe(null);
    await undo();
    expect(status('old')).toBe('stopped');
  });
});

describe('its one button, tapped twice by a finger', () => {
  let off = () => {};
  const tap = async (el, x, y) => { fingerTap(el, x, y); await settle(); };
  beforeEach(() => { off = guardDoubleTaps(); });
  afterEach(() => { off(); delete document.elementFromPoint; });

  it.each([['another', 'bible', 'Pause The Bible'], ['one of the same name', 'john', 'Pause John']])('Pause is not the Pause of the plan that comes to stand there: %s', async (_which, kind, there) => {
    const first = kind + '-1', next = kind + '-2';
    await open(plan(first, 'john'), plan(next, kind));
    await tap(document.querySelector('[data-place="' + first + '"] .ui-btn'), 340, 150);
    await tap(within(screen.getByRole('group', { name: 'Reading now' })).getByRole('button', { name: there }), 342, 151);
    expect([status(first), status(next)]).toEqual(['paused', 'running']);
  });

  it('Delete does not answer the question it opened', async () => {
    await open(stopped(plan('gone', 'john', -9), at(-3)));
    await tap(button('Delete John'), 340, 700);
    await tap(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }), 342, 702);
    expect(status('gone')).toBe('stopped');
  });
});

describe('the door', () => {
  const title = () => screen.getByRole('heading', { level: 1 }).textContent;
  it.each([['running', (r) => r], ['paused', (r) => pauseRun(r, NOW)], ['ended', (r) => stopped(r, NOW)]])('one plan, %s: "Reading plans" is the list', async (_how, as) => {
    await open(as(plan('a', 'john')));
    expect(title()).toBe('Reading plans');
    await press(button(/^John/));
    expect(title()).toBe('John');
    await press(button('Back'));
    expect(title()).toBe('Reading plans');
  });
  it('no plan yet: the start page', async () => { await open(); expect(title()).toBe('A reading plan'); });
  it('from Home\'s own row the plan\'s page is the bottom one: Back is Home', async () => {
    const onBack = vi.fn(), tab = { id: 't', screen: 'reading-plans', plansAt: null };
    setReadingHost({ tab: () => tab, patch: (p) => { Object.assign(tab, typeof p === 'function' ? p(tab) : p); } });
    ReadingPlanStore.replaceAll([plan('a', 'john'), plan('b', 'bible')]);
    openPlanNav([{ v: 'plan', id: 'a' }]);
    render(<PlansScreen isRead={() => false} onBack={onBack} backLabel="Home" />); await settle();
    expect(title()).toBe('John');
    await press(button(/^Back/));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
