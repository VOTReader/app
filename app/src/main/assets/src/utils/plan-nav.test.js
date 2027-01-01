/* plan-nav — the pages of Reading plans belong to the tab: an entry from outside starts at the bottom; a reading, Settings,
   another tab, a reload or a page Chrome dropped comes back to the page it left; a caller can open a plan's page. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { planNavStack, openPlanNav, planNavMounted, planNavKept, pushPlanView, resetPlanViews, popPlanView, keptHere, keepTop, keptDraft, keepDraft, planNavNow, putPlanNav, planNavOpens, _resetPlanNavForTests } from './plan-nav.js';
import { setReadingHost } from './reading-list.js';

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
