// @ts-nocheck
/* A reading plan sent to somebody (share, 12-23): the link says which plan and how fast; the app opens Start on it. */
import { describe, it, expect } from 'vitest';
import { planLink, planOfLink } from './plan-link.js';
import { PLAN_KINDS, startPlan } from '../data/plan-catalog.js';

const NOW = new Date(2026, 11, 23, 9);
const ask = (link) => new URL(link).searchParams.get('plan');

describe('a plan’s link', () => {
  it('names the plan and its pace, and is read back the same', () => {
    expect(planLink({ plan: 'psalms', pace: { mode: 'days', n: 60 } })).toBe('https://votreader.github.io/app/plan-psalms?plan=psalms:60');
    for (const k of PLAN_KINDS) for (const pace of [{ mode: 'days', n: 40 }, { mode: 'minutes', n: 15 }]) {
      expect(planOfLink(ask(planLink({ plan: k.id, pace })))).toEqual({ kind: k.id, pace });
    }
  });
  it('one to finish by a date is sent as that many days: the date is his, not theirs', () => {
    const run = startPlan('john', NOW, { pace: { mode: 'by', date: '2027-01-11' } });
    expect(planOfLink(ask(planLink(run)))).toEqual({ kind: 'john', pace: { mode: 'days', n: 20 } });
  });
  it('a plan somebody chose for himself has none, nor one the app does not offer any more', () => {
    expect(planLink({ plan: 'custom', name: 'Ruth, Esther', pace: { mode: 'days', n: 5 } })).toBe('');
    expect(planLink({ plan: 'gospels' })).toBe('');
  });
  it('refuses what is no plan, and takes a plan with no pace at its own', () => {
    expect(planOfLink('psalms')).toEqual({ kind: 'psalms', pace: null });
    for (const bad of ['', 'custom', 'gospels', 'psalms:', 'psalms:0', 'psalms:99999', 'psalms:30x', 'psalms:30:1', '<b>']) expect(planOfLink(bad), bad).toBeNull();
  });
});
