/* plan-nav — the pages of Reading plans: an entry from outside starts at the bottom; a trip out to read comes back to the
   page it left, once; a caller can open a plan's page. */
import { describe, it, expect, beforeEach } from 'vitest';
import { planNavStack, openPlanNav, keepPlanNav, planNavMounted, pushPlanView, resetPlanViews, popPlanView, planNavOnScreen, _resetPlanNavForTests } from './plan-nav.js';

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
  it('opens at a plan\'s page when a caller asks', () => {
    openPlanNav([{ v: 'home' }, PLAN]); planNavMounted();
    expect(planNavStack()).toEqual([HOME, PLAN]);
    openPlanNav([]);
    expect(planNavStack()).toEqual([HOME]);
  });
});
