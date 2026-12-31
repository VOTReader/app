// @vitest-environment jsdom
/* plan-mode — the wall round a plan: the day as a list of pages, what checks a reading off, and what does not. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { planDayList, planOfList, planListId, checkOff, uncheck, toggleCheck, openReading, canListenInPlan, listenInPlan, planGoesOnWith, notePlanPage, planOnScreen, setPlanHost, _resetPlanModeForTests } from './plan-mode.js';
import { setReadingHost, registerReadingList, openPatch, stepFrom } from './reading-list.js';
import { openInPlace } from './page-turn.js';
import { placeOfKey, placeKey } from './reading-order.js';
import { planNavStack, planNavMounted, pushPlanView, _resetPlanNavForTests } from './plan-nav.js';
import { newRun, dayItems, todayKey } from '../data/plan-engine.js';
import { bibleItems, collectionItems } from '../data/plan-catalog.js';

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

  it('says where a page stands, and what an end card calls it', () => {
    plan({ ticks: { 'genesis:3': '2026-12-22' } });
    const list = /** @type {any} */ (planDayList('r1:1'));
    expect(list.position(at('genesis:3'))).toEqual({ at: 1, of: 2, label: 'Day 2 · 1 of 2', done: true, day: 1 });
    expect(list.position(at('genesis:4'))).toMatchObject({ at: 2, label: 'Day 2 · 2 of 2', done: false });
    expect(list.position(end(1))).toMatchObject({ at: 2, of: 2, label: 'Day 2', done: false });
    expect([list.nameOf(end(1)), list.nameOf(end(2)), list.nameOf(at('genesis:4'))]).toEqual([{ title: 'End of day 2', sub: '' }, { title: 'End of the plan', sub: '' }, { title: 'Genesis 4', sub: '' }]);
    expect(list.position(at('exodus:1'))).toBe(null);
  });

  it('holds the voice in the day: past a reading with no recording it goes on in the plan, and what is not of the day opens nothing', () => {
    ReadingPlanStore.put({ ...newRun({ id: 'r1', plan: 'custom', name: 'Genesis', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('genesis', 1, 'genesis', 6) }], pace: { mode: 'days', n: 2 } }, NOW), countAnywhere: false });
    openReading('r1', 0, 'genesis:1');
    const voice = (/** @type {number} */ n) => openInPlace({ screen: 'bible-ch', bookId: 'genesis', chapterNum: n });
    expect([voice(3), tab.chapterNum, tab.listId, tab.listAt]).toEqual([true, 3, 'plan:r1:0', 'genesis:3']);
    expect([voice(1), tab.chapterNum, tab.listId]).toEqual([true, 1, 'plan:r1:0']);
    expect([voice(4), tab.chapterNum, tab.listId], 'tomorrow is not opened by a voice').toEqual([false, 1, 'plan:r1:0']);
  });

  it('goes on with its next reading, in the plan, when that is what the Listen tab would play next', () => {
    plan({ ticks: { 'genesis:1': '2026-12-22', 'genesis:2': '2026-12-22' } });
    const genesis = (/** @type {number} */ n) => planGoesOnWith((ref) => ref.bid === 'genesis' && ref.cid === n);
    expect([genesis(2), genesis(4)], 'read already, and not next').toEqual([null, null]);
    const on = /** @type {any} */ (genesis(3));
    expect(on.facts).toBe('Genesis · Day 2');
    on.play();
    expect(host.listen).toHaveBeenCalledWith([{ bid: 'genesis', cid: 3 }, { bid: 'genesis', cid: 4 }], 'Day 2', 'r1');
    ReadingPlanStore.put({ ...store(), status: 'paused' });
    expect(genesis(3), 'a paused plan asks for nothing').toBe(null);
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

  it('a chapter that stands on two days is read on the day its list says', () => {
    ReadingPlanStore.put({ ...newRun({ id: 'r1', plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: [...bibleItems('jude'), ...bibleItems('ruth', 1, 'ruth', 1), ...bibleItems('jude'), ...bibleItems('ruth', 2, 'ruth', 2)] }], pace: { mode: 'days', n: 2 } }, NOW) });
    expect(stepFrom({ place: at('jude:1'), list: 'plan:r1:1' }, 'next')).toEqual({ place: at('ruth:2'), list: 'plan:r1:1' });
    expect(stepFrom({ place: at('jude:1'), list: 'plan:r1:0' }, 'next')).toEqual({ place: at('ruth:1'), list: 'plan:r1:0' });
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

  it('the last circle of a plan, tapped by mistake, can be taken back: its page has no circles then', () => {
    plan();
    const toast = () => /** @type {any} */ (document.querySelector('.vot-toast.show'));
    for (const n of [1, 2, 3, 4, 5]) toggleCheck('r1', 'genesis:' + n);
    expect(toast()).toBeNull();
    toggleCheck('r1', 'genesis:6');
    expect([store().status, toast().textContent]).toEqual(['finished', 'Genesis finishedUndo']);
    toast().querySelector('button').click();
    expect([store().status, store().finished, 'genesis:6' in store().ticks]).toEqual(['running', undefined, false]);
    expect(host.unmarkRead).toHaveBeenCalledWith('genesis', 6);
  });
  it('a paused plan ended so is paused again: what is read elsewhere still leaves it alone', () => {
    plan({ countAnywhere: true, ticks: Object.fromEntries([1, 2, 3, 4, 5].map((n) => ['genesis:' + n, '2026-12-21'])), status: 'paused', paused: '2026-12-22' });
    toggleCheck('r1', 'genesis:6');
    expect(store().status).toBe('finished');
    /** @type {any} */ (document.querySelector('.vot-toast.show button')).click();
    expect(store().status).toBe('paused');
    ReadingPlanStore.noteRead('genesis', 6);
    expect('genesis:6' in store().ticks).toBe(false);
  });
  it('takes back no read mark that was there before', () => {
    plan(); host.isRead.mockReturnValue(true);
    toggleCheck('r1', 'genesis:2'); toggleCheck('r1', 'genesis:2');
    expect(store().ticks).toEqual({});
    expect(host.unmarkRead).not.toHaveBeenCalled();
  });

  it('Count it dates a reading by the day it was read', () => {
    plan({ own: { 'genesis:1': '2026-12-20', 'genesis:2': '2026-12-22' } });
    checkOff('r1', 'genesis:1'); checkOff('r1', 'genesis:2');
    expect(store().ticks).toEqual({ 'genesis:1': '2026-12-20', 'genesis:2': '2026-12-22' });
    expect(store().own).toEqual({});
  });

  it('a plan ended by counting an earlier reading is finished on the day of its last one', () => {
    plan({ ticks: Object.fromEntries([1, 2, 3, 4, 5].map((n) => ['genesis:' + n, n < 5 ? '2026-12-17' : '2026-12-21'])), own: { 'genesis:6': '2026-12-18' } });
    checkOff('r1', 'genesis:6');
    expect([store().status, store().finished, store().ticks['genesis:6']]).toEqual(['finished', '2026-12-21', '2026-12-18']);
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

  it('another reading from inside the plan changes the page and keeps the one way out', () => {
    plan();
    openReading('r1', 0, 'genesis:1');
    const ways = tab.fromLetterStack.length;
    openReading('r1', 1, 'genesis:3');
    expect([tab.chapterNum, tab.listId, tab.fromLetterStack.length]).toEqual([3, 'plan:r1:1', ways]);
    expect(planOnScreen()).toMatchObject({ runId: 'r1', day: 1, sideTrip: false });
  });

  it('from the end of one plan\'s day into the other plan: the way out is then the other plan\'s page', () => {
    plan(); plan({ id: 'r2', name: 'Other' });
    pushPlanView({ v: 'plan', id: 'r1' });
    openReading('r1', 0, 'genesis:1');
    const ways = tab.fromLetterStack.length;
    openReading('r2', 0, 'genesis:2');
    expect([planOnScreen()?.runId, tab.fromLetterStack.length]).toEqual(['r2', ways]);
    planNavMounted();
    expect(planNavStack()).toEqual([{ v: 'home' }, { v: 'plan', id: 'r2' }]);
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

  it('the store counts the app\'s own read detector only while a page of the plan is on screen', () => {
    plan();
    notePlanPage(planListId('r1', 0));
    ReadingPlanStore.noteRead('genesis', 1);
    notePlanPage(null);
    ReadingPlanStore.noteRead('genesis', 2);
    expect(store().ticks).toEqual({ 'genesis:1': '2026-12-22' });
    expect(store().own).toEqual({ 'genesis:2': '2026-12-22' });
  });

  it('letters, studies and Answers have pages too', () => {
    const items = [collectionItems('one')[1], collectionItems('answers')[3]];
    ReadingPlanStore.put(newRun({ id: 'r1', plan: 'custom', tracks: [{ kind: 'letters', by: 'count', items }], pace: { mode: 'days', n: 1 } }, NOW));
    const list = /** @type {any} */ (planDayList('r1:0'));
    expect(placeKey(list.next(at(items[0].k)))).toBe(items[1].k);
    expect(tab && openPatch(tab, 'plan:r1:0', list.next(at(items[0].k))).listAt).toBe(items[1].k);
    expect(dayItems(store(), 0).length).toBe(2);
    expect(todayKey(NOW)).toBe('2026-12-22');
  });
});
