// @vitest-environment jsdom
/* plan-mode — the wall round a plan: the day as a list of pages, what checks a reading off, and what does not. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { planDayList, planOfList, uncheck, toggleCheck, openReading, canListenInPlan, listenInPlan, setPlanHost, _resetPlanModeForTests } from './plan-mode.js';
import { setReadingHost, registerReadingList } from './reading-list.js';
import { openInPlace } from './page-turn.js';
import { placeOfKey } from './reading-order.js';
import { planNavStack, planNavMounted, pushPlanView, _resetPlanNavForTests } from './plan-nav.js';
import { newRun } from '../data/plan-engine.js';
import { bibleItems } from '../data/plan-catalog.js';

const at = (/** @type {string} */ k) => /** @type {any} */ (placeOfKey(k));
const end = (/** @type {number} */ day) => /** @type {any} */ ({ kind: 'plan-end', runId: 'r1', day });
const NOW = new Date(2026, 11, 22, 9);
const store = () => /** @type {any} */ (ReadingPlanStore.get('r1'));
/** Genesis 1-6 over three days, two a day. */
const plan = (extra = {}) => ReadingPlanStore.put({ ...newRun({ id: 'r1', plan: 'custom', name: 'Genesis', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('genesis', 1, 'genesis', 6) }], pace: { mode: 'days', n: 3 } }, NOW), countAnywhere: false, ...extra });
/** @type {any} */ let host, tab;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  localStorage.clear();
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  /** @type {any} */ (globalThis).ReadingPlanStore = ReadingPlanStore;
  host = { markRead: vi.fn((b, c) => ReadingPlanStore.noteRead(b, c)), unmarkRead: vi.fn(), isRead: vi.fn(() => false), openPlans: vi.fn(), leave: vi.fn(), listen: vi.fn(() => true) };
  _resetPlanModeForTests(); _resetPlanNavForTests(); setPlanHost(host);
  registerReadingList('plan', planDayList);
  tab = { screen: 'reading-plans', fromLetterStack: [] };
  setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
});
afterEach(() => { vi.useRealTimers(); setReadingHost(null); delete /** @type {any} */ (globalThis).ReadingPlanStore; });

describe('the day as a list', () => {
  it('goes through the day, to its own last page, and on into the next day; back the same way', () => {
    plan();
    const list = /** @type {any} */ (planDayList('plan:r1:0'));
    expect(list.next(at('genesis:1'))).toEqual(at('genesis:2'));
    expect(list.next(at('genesis:2'))).toEqual(end(0));
    expect(list.next(end(0))).toEqual({ place: at('genesis:3'), list: 'plan:r1:1' });
    expect(list.prev(at('genesis:1'))).toBe(null);
    expect(/** @type {any} */ (planDayList('r1:1')).prev(at('genesis:3'))).toEqual({ place: end(0), list: 'plan:r1:0' });
    expect(list.prev(end(0))).toEqual(at('genesis:2'));
    expect(/** @type {any} */ (planDayList('r1:2')).next(end(2))).toBe(null);
  });

  it('holds the voice in the day: past a reading with no recording it goes on in the plan, and what is not of the day opens nothing', () => {
    ReadingPlanStore.put({ ...newRun({ id: 'r1', plan: 'custom', name: 'Genesis', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('genesis', 1, 'genesis', 6) }], pace: { mode: 'days', n: 2 } }, NOW), countAnywhere: false });
    openReading('r1', 0, 'genesis:1');
    const voice = (/** @type {number} */ n) => openInPlace({ screen: 'bible-ch', bookId: 'genesis', chapterNum: n });
    expect([voice(3), tab.chapterNum, tab.listId, tab.listAt]).toEqual([true, 3, 'plan:r1:0', 'genesis:3']);
    expect([voice(1), tab.chapterNum, tab.listId]).toEqual([true, 1, 'plan:r1:0']);
    expect([voice(4), tab.chapterNum, tab.listId], 'tomorrow is not opened by a voice').toEqual([false, 1, 'plan:r1:0']);
  });

  it('keeps its place when the days are laid out anew, and ends when the plan is gone', () => {
    plan();
    const list = /** @type {any} */ (planDayList('r1:2'));   // Genesis 5 and 6
    const run = store();
    ReadingPlanStore.put({ ...run, segs: [{ day0: 0, from: [0], to: [6], days: 2, even: true }] });
    expect(list.position(at('genesis:5'))).toMatchObject({ label: 'Day 2 · 2 of 3' });
    ReadingPlanStore.remove('r1');
    expect([planDayList('r1:0'), list.next(at('genesis:5')), list.position(at('genesis:5'))]).toEqual([null, null, null]);
    expect([planOfList('plan:rp1_bible-year_2026-10-01:12'), planOfList('plan:x'), planOfList('')]).toEqual([{ runId: 'rp1_bible-year_2026-10-01', day: 12 }, null, null]);
  });
});

describe('checking a reading off', () => {
  it('the end of its page does it, once, and marks it read in the app too', () => {
    plan();
    /** @type {any} */ (planDayList('r1:0')).onEnd(at('genesis:1'));
    expect(store().ticks).toEqual({ 'genesis:1': '2026-12-22' });
    expect(host.markRead).toHaveBeenCalledTimes(1);
    /** @type {any} */ (planDayList('r1:0')).onEnd(at('genesis:1'));
    /** @type {any} */ (planDayList('r1:0')).onEnd(end(0));
    expect(host.markRead).toHaveBeenCalledTimes(1);
    expect(store().own).toBeUndefined();   // read in the plan is not "on your own"
  });

  it('an uncheck stands: the end of the page does not check it again until the reader opens it to read it', () => {
    plan();
    const list = /** @type {any} */ (planDayList('r1:0'));
    list.onEnd(at('genesis:1'));
    uncheck('r1', 'genesis:1');
    expect(store().ticks).toEqual({});
    expect(host.unmarkRead).toHaveBeenCalledWith('genesis', 1);   // the mark this plan made
    list.onEnd(at('genesis:1'));
    expect(store().ticks).toEqual({});
    // Nor the next morning, when the app opens again at that very end.
    _resetPlanModeForTests(); setPlanHost(host);
    list.onEnd(at('genesis:1'));
    expect(store().ticks).toEqual({});
    openReading('r1', 0, 'genesis:1');
    list.onEnd(at('genesis:1'));
    expect(Object.keys(store().ticks)).toEqual(['genesis:1']);
  });

  it('a circle of an earlier day tapped by mistake and tapped again keeps the day it was read on', () => {
    plan({ ticks: { 'genesis:1': '2026-12-19', 'genesis:2': '', 'genesis:3': '2026-12-21', 'genesis:4': '2026-12-21' }, start: '2026-12-19' });
    for (const k of ['genesis:1', 'genesis:2']) { const on = store().ticks[k]; toggleCheck('r1', k); expect(k in store().ticks).toBe(false); toggleCheck('r1', k); expect(store().ticks[k]).toBe(on); }
    // Read again to its end, it is today's.
    toggleCheck('r1', 'genesis:1');
    openReading('r1', 0, 'genesis:1');
    /** @type {any} */ (planDayList('r1:0')).onEnd(at('genesis:1'));
    expect(store().ticks['genesis:1']).toBe('2026-12-22');
  });

  it('takes back no read mark that was there before', () => {
    plan(); host.isRead.mockReturnValue(true);
    toggleCheck('r1', 'genesis:2'); toggleCheck('r1', 'genesis:2');
    expect(store().ticks).toEqual({});
    expect(host.unmarkRead).not.toHaveBeenCalled();
  });
});

describe('in and out', () => {
  it('opens a reading in the plan, and Back from it is the plan\'s own page', () => {
    plan();
    pushPlanView({ v: 'plan', id: 'r1' });
    openReading('r1', 0, 'genesis:2');
    expect([tab.screen, tab.chapterNum, tab.listId, tab.listAt]).toEqual(['bible-ch', 2, 'plan:r1:0', 'genesis:2']);
    expect(tab.fromLetterStack.at(-1)).toMatchObject({ sourceScreen: 'reading-plans', sourceLetterTitle: 'Genesis' });
    planNavMounted();
    expect(planNavStack()).toEqual([{ v: 'home' }, { v: 'plan', id: 'r1' }]);
  });

  it('Listen plays from the page on screen to the end of the day', () => {
    plan();
    expect(listenInPlan()).toBe(false);
    openReading('r1', 0, 'genesis:2');
    expect(listenInPlan()).toBe(true);
    expect(host.listen).toHaveBeenCalledWith([{ bid: 'genesis', cid: 2 }], 'Day 1', 'r1');
    // The menu offers it only where something from here on has a recording.
    expect(canListenInPlan()).toBe(false);
    host.recorded = (/** @type {any} */ r) => r.cid === 1;
    expect(canListenInPlan()).toBe(false);
    host.recorded = (/** @type {any} */ r) => r.cid === 2;
    expect(canListenInPlan()).toBe(true);
    tab = { ...tab, screen: 'home', fromLetterStack: [] };
    expect(listenInPlan()).toBe(false);
  });
});
