/* plan-nav — the pages of Reading plans belong to the tab: an entry from outside starts at the bottom; a reading, Settings,
   another tab, a reload or a page Chrome dropped comes back to the page it left; a caller can open a plan's page. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { planNavStack, openPlanNav, keepPlanNav, planNavMounted, planNavKept, pushPlanView, resetPlanViews, popPlanView, plansLeft, keptHere, keepTop, keptDraft, keepDraft, planNavNow, putPlanNav, planNavOpens, _resetPlanNavForTests } from './plan-nav.js';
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
    pushPlanView({ v: 'start' }); pushPlanView({ v: 'choose' });
    expect(popPlanView()).toBe(true);
    expect(planNavStack()).toEqual([HOME, { v: 'start' }]);
    resetPlanViews([{ v: 'home' }, PLAN]);
    expect([popPlanView(), popPlanView(), planNavStack()]).toEqual([true, false, [HOME]]);
  });
  it('a reload on a plan\'s own page comes back to that page, where it stood, with what was open', () => {
    pushPlanView({ v: 'list' }); pushPlanView(PLAN);
    keepTop(keptHere('plan:r1'), 300); keptHere('plan:r1').open.all = true;
    vi.advanceTimersByTime(400);
    reload();
    expect(planNavStack()).toEqual([HOME, { v: 'list' }, PLAN]);
    expect(keptHere('plan:r1')).toMatchObject({ top: 300, open: { all: true } });
    expect(popPlanView()).toBe(true); expect(planNavStack()).toEqual([HOME, { v: 'list' }]);
  });
  it('a plan being put together comes back with its page; opened by a caller, a page has none', () => {
    pushPlanView({ v: 'start' }); keepDraft({ draft: { kind: 'own' }, picks: [{ t: 'b', id: 'ruth', some: null }] }); vi.advanceTimersByTime(400);
    reload();
    expect(keptDraft()).toEqual({ draft: { kind: 'own' }, picks: [{ t: 'b', id: 'ruth', some: null }] });
    openPlanNav([HOME, PLAN]); expect(keptDraft()).toBe(null);
  });
  it('a plan a link brought is over his own, which come back as they were: the page, its place and the draft', () => {
    pushPlanView({ v: 'start' }); keepTop(keptHere('start'), 220); keepDraft({ draft: { kind: 'own' }, picks: null });
    const own = JSON.parse(JSON.stringify(planNavNow()));   // at once: what was still to be noted is in it
    openPlanNav([HOME, { v: 'start' }], { kind: 'psalms' }); keepDraft({ draft: { kind: 'john' }, picks: null });
    const opens = planNavOpens();
    putPlanNav(own); vi.advanceTimersByTime(400);           // nothing of the link's is written over them
    expect(planNavOpens()).not.toBe(opens);                 // the screen, if it is the one up, is made anew
    planNavMounted();
    expect(planNavStack()).toEqual([HOME, { v: 'start' }]);
    expect(keptHere('start').top).toBe(220);
    expect(keptDraft()).toEqual({ draft: { kind: 'own' }, picks: null });
  });
  it('a second link while he is still reading: Back from it has his pages, not the first link\'s', () => {
    resetPlanViews([HOME, PLAN]);
    const own = planNavNow();
    openPlanNav([{ v: 'start' }], { kind: 'john' }); putPlanNav(own);
    expect(planNavNow()).toEqual(own);
  });
  it('the screen is made anew when its tab has the new pages, not before: made too early it stood on the old ones (Safari)', () => {
    resetPlanViews([HOME, PLAN]);
    const late = /** @type {any[]} */ ([]);
    setReadingHost({ tab: () => tabs[on], patch: (p) => { late.push(p); } });
    const key = planNavOpens();
    openPlanNav([HOME, { v: 'start' }], { kind: 'john' });
    expect(planNavOpens()).toBe(key);
    late.forEach(patch);
    expect(planNavOpens()).not.toBe(key);
    planNavMounted();
    expect(planNavStack()).toEqual([HOME, { v: 'start' }]);
    expect(keptDraft()).toEqual({ draft: { kind: 'john' } });
  });
  it('each tab has its own pages, and a scroll still being noted never lands in another tab', () => {
    tabs = [tabs[0], plansTab({ id: 'b' })];
    pushPlanView(PLAN); keepTop(keptHere('plan:r1'), 50);
    on = 1; vi.advanceTimersByTime(400); planNavMounted();
    expect(planNavStack()).toEqual([HOME]); expect(tabs[1].plansAt).toBe(null);
    pushPlanView({ v: 'start' });
    on = 0; planNavMounted();
    expect(planNavStack()).toEqual([HOME, PLAN]);
  });
  it('what another build kept, or a broken record, is no reason to fail: the bottom page', () => {
    for (const plansAt of [{ stack: [{ v: 'atlas' }] }, { stack: [] }, { stack: 'x' }, 5, { stack: [null] }]) { tabs = [plansTab({ plansAt })]; planNavMounted(); expect(planNavStack()).toEqual([HOME]); expect(planNavKept()).toBe(false); }
    tabs = [plansTab({ plansAt: { stack: [PLAN], kept: [null, { top: 'x' }] } })]; planNavMounted();
    expect(keptHere('plan:r1')).toEqual({ key: 'plan:r1', top: 0, open: {} });
  });
  it('they are kept while a Back of the tab leads there, and dropped when none does', () => {
    const at = { stack: [HOME, PLAN], kept: [], draft: null };
    const left = (/** @type {any} */ o) => plansLeft(plansTab({ plansAt: at, ...o }));
    expect(left({})).toBe(false);
    expect(left({ screen: 'bible-ch', fromLetterStack: [{ sourceScreen: 'reading-plans' }] }), 'a reading of the plan').toBe(false);
    expect(left({ screen: 'settings', navOrigin: { screen: 'reading-plans' } }), 'Settings and Back').toBe(false);
    expect(left({ screen: 'search', searchOrigin: { screen: 'reading-plans' } })).toBe(false);
    expect(left({ screen: 'scripture-web', navOrigin: { screen: 'bible-ch', returnOrigin: { screen: 'reading-plans' } } })).toBe(false);
    expect(left({ screen: 'bible-ch', navOrigin: null }), 'reading elsewhere').toBe(true);
    expect(left({ screen: 'bible-ch', navOrigin: null, searchOrigin: { screen: 'reading-plans' } }), 'an old search').toBe(true);
    expect(left({ screen: 'library', navOrigin: { screen: 'reading-plans' } }), 'the Library starts a new visit').toBe(true);
    expect(plansLeft(plansTab({ screen: 'home' })), 'nothing kept, nothing to drop').toBe(false);
  });
  it('each page keeps its own place; one opened anew starts at its top (audit A10)', () => {
    keptHere('start').top = 640;
    pushPlanView({ v: 'choose' });
    expect(keptHere('choose').top).toBe(0);
    keptHere('choose').top = 90; popPlanView();
    expect(keptHere('start').top).toBe(640);
    pushPlanView({ v: 'choose' });
    expect(keptHere('choose').top).toBe(0);
    resetPlanViews([{ v: 'home' }, PLAN]);   // the plan just started: its page has a place of its own
    expect(keptHere('plan:r1').top).toBe(0);
  });
  it('a trip out to read finds the page where it was, with what stood open', () => {
    pushPlanView(PLAN); keptHere('plan:r1').top = 300; keptHere('plan:r1').open.all = true;
    keepPlanNav(); planNavMounted();
    expect(planNavStack()).toEqual([HOME, PLAN]);
    expect(keptHere('plan:r1')).toMatchObject({ top: 300, open: { all: true } });
  });
  it('read from the bottom page, the plan is named: it comes back to the plan it finished, where the page stood', () => {
    keptHere('plan:r1').top = 300;   // the one plan running is the bottom page
    keepPlanNav('r1'); planNavMounted();
    expect(planNavStack()).toEqual([HOME, PLAN]);
    expect(keptHere('plan:r1').top).toBe(300);
    keepPlanNav('r1');   // and again: no second page of the same plan
    expect(planNavStack()).toEqual([HOME, PLAN]);
  });
  it('the bottom page turned into another page (its plan was stopped): that one starts at its top', () => {
    keptHere('plan:r1').top = 300;
    expect(keptHere('start').top).toBe(0);
  });
  it('opens at a plan\'s page when a caller asks', () => {
    openPlanNav([{ v: 'home' }, PLAN]); planNavMounted();
    expect(planNavStack()).toEqual([HOME, PLAN]);
    openPlanNav([]);
    expect(planNavStack()).toEqual([HOME]);
  });
});
