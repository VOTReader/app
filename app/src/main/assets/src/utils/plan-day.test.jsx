// @ts-nocheck
/* A plan's day, read: from reading to reading, its reminder, its run. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { planDayList, planOfList, uncheck, toggleCheck, openReading, canListenInPlan, listenInPlan, setPlanHost, _resetPlanModeForTests } from './plan-mode.js';
import { setReadingHost, registerReadingList } from './reading-list.js';
import { openInPlace } from './page-turn.js';
import { placeOfKey } from './reading-order.js';
import { planNavStack, planNavMounted, pushPlanView, _resetPlanNavForTests, openPlanNav, planNavKept, resetPlanViews, popPlanView, keptHere, keepTop, keptDraft, keepDraft, planNavNow, putPlanNav, planNavOpens } from './plan-nav.js';
import { newRun, tickItem, missedDates, pauseRun, runStatus } from '../data/plan-engine.js';
import { bibleItems, startPlan } from '../data/plan-catalog.js';
import { supported, doneToday, reminderPayload, restUntil, syncPlanReminders, reminderStatus, onReminderOpen, _resetForTests } from './plan-reminder.js';
import FIX from '../stores/plan-runs-31a76523e.fixture.json';
import { usePlanKeeper, usePlanLine, usePlans, stopped, deleteRun } from './plan-runs.js';
import { goOn } from './plan-acts.js';
import { planNow } from './plan-now.js';
import { withNewLetters } from './plan-edit.js';
import { mergePlanStore } from '../stores/store-merge.js';

describe("the day's readings", () => {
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
});

describe('the next one', () => {
  /** The app: tabs that live on (they are saved whole), and the one on screen. */
  let tabs = /** @type {any[]} */ ([]), on = 0;
  const patch = (/** @type {any} */ p) => { tabs = tabs.map((t, i) => (i === on ? { ...t, ...(typeof p === 'function' ? p(t) : p) } : t)); };
  const plansTab = (/** @type {any} */ over) => ({ id: 'a', screen: 'reading-plans', plansAt: null, fromLetterStack: [], navOrigin: { screen: 'library' }, searchOrigin: null, ...over });
  /** The page goes and the app starts again: only what the tabs hold is left. */
  const reload = () => { const kept = JSON.parse(JSON.stringify(tabs)); setReadingHost(null); _resetPlanNavForTests(); tabs = kept; setReadingHost({ tab: () => tabs[on], patch }); planNavMounted(); };

  beforeEach(() => { vi.useFakeTimers(); tabs = [plansTab({})]; on = 0; _resetPlanNavForTests(); setReadingHost({ tab: () => tabs[on], patch }); planNavMounted(); });
  afterEach(() => { setReadingHost(null); vi.useRealTimers(); });
  const HOME = { v: /** @type {'home'} */ ('home') }, PLAN = { v: /** @type {'plan'} */ ('plan'), id: 'r1' };

  describe('plan-nav', () => {
    it('push and pop; at the bottom, Back says so and the screen leaves', () => {
      pushPlanView({ v: 'add', id: 'new' }); pushPlanView({ v: 'change', id: 'new' });
      expect(popPlanView()).toBe(true);
      expect(planNavStack()).toEqual([HOME, { v: 'add', id: 'new' }]);
      resetPlanViews([{ v: 'home' }, PLAN]);
      expect([popPlanView(), popPlanView(), planNavStack()]).toEqual([true, false, [HOME]]);
    });
    it('a reload on a plan\'s own page comes back to that page, where it stood, with what was open', () => {
      pushPlanView({ v: 'list' }); pushPlanView(PLAN);
      keepTop(keptHere('plan:r1'), 300, { anchorKey: '2027-01-04', anchorOff: 12 }); keptHere('plan:r1').open.all = true;
      vi.advanceTimersByTime(400);
      reload();
      expect(planNavStack()).toEqual([HOME, { v: 'list' }, PLAN]);
      expect(keptHere('plan:r1')).toMatchObject({ top: 300, by: { anchorKey: '2027-01-04', anchorOff: 12 }, open: { all: true } });
      expect(popPlanView()).toBe(true); expect(planNavStack()).toEqual([HOME, { v: 'list' }]);
    });
    it('a plan a link brought is over his own, which come back as they were: the page, its place and the draft', () => {
      pushPlanView({ v: 'add', id: 'new' }); keepTop(keptHere('add:new'), 220); keepDraft({ draft: { kind: 'own' }, picks: null });
      const own = JSON.parse(JSON.stringify(planNavNow()));   // at once: what was still to be noted is in it
      openPlanNav([HOME, { v: 'add', id: 'new' }], { kind: 'psalms' }); keepDraft({ draft: { kind: 'john' }, picks: null });
      const opens = planNavOpens();
      putPlanNav(own); vi.advanceTimersByTime(400);           // nothing of the link's is written over them
      expect(planNavOpens()).not.toBe(opens);                 // the screen, if it is the one up, is made anew
      planNavMounted();
      expect(planNavStack()).toEqual([HOME, { v: 'add', id: 'new' }]);
      expect(keptHere('add:new').top).toBe(220);
      expect(keptDraft()).toEqual({ draft: { kind: 'own' }, picks: null });
    });
    it('each tab has its own pages, and a scroll still being noted never lands in another tab', () => {
      tabs = [tabs[0], plansTab({ id: 'b' })];
      pushPlanView(PLAN); keepTop(keptHere('plan:r1'), 50);
      on = 1; vi.advanceTimersByTime(400); planNavMounted();
      expect(planNavStack()).toEqual([HOME]); expect(tabs[1].plansAt).toBe(null);
      pushPlanView({ v: 'add', id: 'new' });
      on = 0; planNavMounted();
      expect(planNavStack()).toEqual([HOME, PLAN]);
    });
    it('what another build kept, or a broken record, is no reason to fail: the bottom page', () => {
      for (const plansAt of [{ stack: [{ v: 'atlas' }] }, { stack: [] }, { stack: 'x' }, 5, { stack: [null] }]) { tabs = [plansTab({ plansAt })]; planNavMounted(); expect(planNavStack()).toEqual([HOME]); expect(planNavKept()).toBe(false); }
      tabs = [plansTab({ plansAt: { stack: [PLAN], kept: [null, { top: 'x' }] } })]; planNavMounted();
      expect(keptHere('plan:r1')).toEqual({ key: 'plan:r1', top: 0, open: {} });
    });
    it('each page keeps its own place; one opened anew starts at its top (audit A10)', () => {
      keptHere('add:new').top = 640;
      pushPlanView({ v: 'change', id: 'new' });
      expect(keptHere('change:new').top).toBe(0);
      keptHere('change:new').top = 90; popPlanView();
      expect(keptHere('add:new').top).toBe(640);
      pushPlanView({ v: 'change', id: 'new' });
      expect(keptHere('change:new').top).toBe(0);
      resetPlanViews([{ v: 'home' }, PLAN]);   // the plan just started: its page has a place of its own
      expect(keptHere('plan:r1').top).toBe(0);
    });
    it('the pages of the app before 12-28, kept in a tab, are the ones that took their place', () => {
      const at = (/** @type {any[]} */ ...stack) => { tabs = [plansTab({ plansAt: { stack } })]; planNavMounted(); return planNavStack(); };
      expect(at(HOME, { v: 'start' }, { v: 'choose' })).toEqual([HOME, { v: 'add', id: 'new' }]);
      expect(at(HOME, PLAN, { v: 'contents', id: 'r1' })).toEqual([HOME, PLAN, { v: 'what', id: 'r1' }]);
      expect(at(HOME, PLAN, { v: 'days', id: 'r1' })).toEqual([HOME, PLAN, { v: 'days', id: 'r1' }]);
    });
  });
});

describe('the reminder', () => {
  const at = (s, h = 9) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, h, 0); };
  const items = (n) => Array.from({ length: n }, (_, i) => ({ k: 'gen:' + (i + 1), w: 500 }));
  // Three chapters over three days, started Friday 2026-10-23, reminder at 07:30.
  const run3 = (extra = {}) => ({
    ...newRun({ id: 'r1', plan: 'custom', name: 'Genesis', tracks: [{ kind: 'bible', by: 'count', items: items(3) }], pace: { mode: 'days', n: 3 } }, at('2026-10-23')),
    remind: '07:30', ...extra,
  });

  function fakeBridge(answer = '{"ok":true,"allowed":true,"next":5,"quiet":[]}') {
    const calls = { set: /** @type {string[]} */ ([]), status: 0, opened: /** @type {string[]} */ ([]) };
    let pending = '';
    return {
      calls,
      tap(id) { pending = id; },
      planReminderSet(json) { calls.set.push(json); return answer; },
      planReminderStatus() { calls.status++; return '{"ok":true,"allowed":false,"next":0,"quiet":["old"]}'; },
      planReminderOpened() { const p = pending; pending = ''; calls.opened.push(p); return p; },
    };
  }

  beforeEach(() => { _resetForTests(); });
  afterEach(() => { delete window.AndroidBridge; delete window.__votPlanReminderOpen; });

  describe('doneToday', () => {
    it('is true once a day was finished today, reading ahead included', () => {
      const r = run3();
      expect(doneToday(r, at('2026-10-23'))).toBe(false);
      const one = tickItem(r, 'gen:1', '2026-10-23', 0);
      expect(doneToday(one, at('2026-10-23'))).toBe(true);
      // Read ahead into tomorrow's chapter the same day: still done today.
      const ahead = tickItem(one, 'gen:2', '2026-10-23', 0);
      expect(doneToday(ahead, at('2026-10-23'))).toBe(true);
      // Yesterday's reading does not count for today.
      expect(doneToday(one, at('2026-10-24'))).toBe(false);
      // Two chapters a day: today's two read and one of tomorrow's begun (the engine's doneToday turns false here).
      const two = { ...newRun({ id: 'r2', plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: items(4) }], pace: { mode: 'days', n: 2 } }, at('2026-10-23')), remind: '07:30' };
      let begun = two;
      for (const k of ['gen:1', 'gen:2', 'gen:3']) begun = tickItem(begun, k, '2026-10-23', 0);
      expect(doneToday(begun, at('2026-10-23'))).toBe(true);
      expect(doneToday(tickItem(two, 'gen:1', '2026-10-23', 0), at('2026-10-23'))).toBe(false);
    });
  });

  describe('the bridge', () => {
    it('sends the list, once while it is unchanged, and reads the status', () => {
      const b = fakeBridge();
      window.AndroidBridge = b;
      expect(supported()).toBe(true);
      const st = syncPlanReminders([run3()], { now: at('2026-10-23') });
      expect(st).toEqual({ ok: true, allowed: true, next: 5, quiet: [] });
      expect(JSON.parse(b.calls.set[0]).plans[0].id).toBe('r1');
      syncPlanReminders([run3()], { now: at('2026-10-23') });
      expect(b.calls.set.length).toBe(1);
      expect(b.calls.status).toBe(1);
      syncPlanReminders([run3()], { now: at('2026-10-23'), force: true });
      expect(b.calls.set.length).toBe(2);
      // A new day re-sends nothing new unless the list changed; a tick today does change it.
      syncPlanReminders([tickItem(run3(), 'gen:1', '2026-10-23', 0)], { now: at('2026-10-23') });
      expect(b.calls.set.length).toBe(3);
      expect(reminderStatus()).toEqual({ ok: true, allowed: false, next: 0, quiet: ['old'] });
    });

    it('opens the tapped plan on a cold start, and on a tap while the page runs, once each', () => {
      const b = fakeBridge();
      b.tap('r1');
      const opened = [];
      const off = onReminderOpen((id) => opened.push(id), b);
      expect(opened).toEqual(['r1']);
      b.tap('r2');
      window.__votPlanReminderOpen('r2');
      expect(opened).toEqual(['r1', 'r2']);
      // Taken, so a later boot does not reopen it.
      expect(b.planReminderOpened()).toBe('');
      off();
      expect(window.__votPlanReminderOpen).toBeUndefined();
    });
  });

  describe('a spread-out plan\'s empty days (the reminder said "ready" while the card said "Nothing to read today")', () => {
    // Ruth's 4 chapters over 7 days, made Thursday Nov 26 2026: readings on days 1, 3, 5 and 7.
    const at = (s, h = 9) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, h); };
    const ruth = () => ({ ...newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: [1, 2, 3, 4].map((c) => ({ k: 'ruth:' + c, w: 600 })) }], pace: { mode: 'days', n: 7 } }, at('2026-11-26')), id: 'ruth', remind: '07:30' });
    it('Ruth 1 read Thursday: the list sent that evening names Friday a rest day, so Friday morning stays quiet', () => {
      const run = tickItem(ruth(), 'ruth:1', '2026-11-26', 1);
      const p = reminderPayload([run], at('2026-11-26', 20)).plans[0];
      expect(p.done).toBe('2026-11-26');
      expect(p.restUntil).toBe('2026-11-28');
      expect('rest' in p).toBe(false);
      expect(restUntil(run, at('2026-11-27'))).toBe('2026-11-28');
    });
  });
});

describe('the runs', () => {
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
    it('reads on in one tap: the next reading of today, and nothing when today is done', () => {
      ReadingPlanStore.replaceAll([clone(R.partway)]);
      const { result } = renderHook(() => usePlanLine());
      expect([typeof result.current.read, result.current.next.k]).toEqual(['function', 'matthew-plain:10']);
      act(() => ReadingPlanStore.replaceAll([clone(R.donetoday)]));
      expect(result.current.read).toBe(null);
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
  });
});
