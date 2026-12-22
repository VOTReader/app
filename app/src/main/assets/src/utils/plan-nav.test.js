/* plan-nav — the pages of Reading plans: an entry from outside starts at the bottom; a trip out to read comes back to the
   page it left, once; a caller can open a plan's page. */
import { describe, it, expect, beforeEach } from 'vitest';
import { planNavStack, openPlanNav, keepPlanNav, planNavMounted, pushPlanView, resetPlanViews, popPlanView, planNavOnScreen, keptHere, _resetPlanNavForTests } from './plan-nav.js';

beforeEach(() => _resetPlanNavForTests());
const HOME = { v: 'home' }, PLAN = { v: /** @type {'plan'} */ ('plan'), id: 'r1' };

describe('plan-nav', () => {
  it('push and pop; at the bottom, Back says so and the screen leaves', () => {
    pushPlanView({ v: 'start' }); pushPlanView({ v: 'choose' });
    expect(popPlanView()).toBe(true);
    expect(planNavStack()).toEqual([HOME, { v: 'start' }]);
    resetPlanViews([{ v: 'home' }, PLAN]);
    expect([popPlanView(), popPlanView(), planNavStack()]).toEqual([true, false, [HOME]]);
  });
  it('an entry from outside starts at the bottom; a trip out to read comes back, once', () => {
    pushPlanView(PLAN); planNavMounted();
    expect(planNavStack()).toEqual([HOME]);
    pushPlanView(PLAN); keepPlanNav(); planNavMounted();
    expect(planNavStack()).toEqual([HOME, PLAN]);
    planNavMounted();
    expect(planNavStack()).toEqual([HOME]);
  });
  it('a trip that ended elsewhere is over', () => {
    pushPlanView(PLAN); keepPlanNav(); planNavOnScreen(true); planNavOnScreen(false); planNavMounted();
    expect(planNavStack()).toEqual([HOME]);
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
  it('a trip out to read finds the page where it was, with what stood open; an entry from outside does not', () => {
    pushPlanView(PLAN); keptHere('plan:r1').top = 300; keptHere('plan:r1').open.all = true;
    keepPlanNav(); planNavMounted();
    expect(keptHere('plan:r1')).toMatchObject({ top: 300, open: { all: true } });
    planNavMounted();
    expect(keptHere('plan:r1').top).toBe(0);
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
