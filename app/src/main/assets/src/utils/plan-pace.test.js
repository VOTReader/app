/* plan-pace — the slider's stops: from one reading a day to all of it at once, each a different number of days. */
import { describe, it, expect } from 'vitest';
import { paceStops, nearestStop, paceDays, paceFacts, finishOf } from './plan-pace.js';
import { bibleItems, collectionItems, planKind, PLAN_KINDS } from '../data/plan-catalog.js';
import { dayNum, newRun, totalDays } from '../data/plan-engine.js';

const EVERY = { weekdays: [true, true, true, true, true, true, true] };
const FROM = /** @type {number} */ (dayNum('2026-12-22'));
const bible = bibleItems('genesis', 1, 'revelation');

describe('paceStops', () => {
  it('the Bible: a chapter a day to four hours a day, and its year is a stop of its own', () => {
    const own = { pace: /** @type {any} */ ({ mode: 'days', n: 365 }), days: 365 }, stops = paceStops(bible, own);
    expect(stops[0].days).toBe(1189);
    expect(stops.length).toBeGreaterThan(25);
    expect(stops.filter((s) => s.days === 365)).toEqual([{ ...own, minutes: 11 }]);
    stops.reduce((a, b) => { expect(b.days).toBeLessThan(a.days); expect(b.minutes).toBeGreaterThanOrEqual(a.minutes); return b; });
    expect(stops[nearestStop(stops, 365)].days).toBe(365);
    expect(finishOf(EVERY, FROM, 365)).toBe('2027-12-21');
  });

  it('a short book: as many stops as days that differ, never a day without a reading', () => {
    const stops = paceStops(bibleItems('ruth'));
    expect(stops.map((s) => s.days)).toEqual([4, 3, 2, 1]);
    expect(paceStops(bibleItems('jude')).map((s) => s.days)).toEqual([1]);
  });

  it('a stop makes the plan it says', () => {
    const items = collectionItems('two');
    for (const s of paceStops(items)) {
      const run = newRun({ plan: 'x', tracks: [{ kind: 'letters', by: 'words', items }], pace: s.pace }, new Date(2026, 11, 22, 9));
      expect(totalDays(run)).toBe(s.days);
      expect(run.target).toBe(finishOf(EVERY, FROM, s.days));
      expect(paceDays(items, s.pace, EVERY, FROM)).toBe(s.days);
    }
  });

  it('a date is so many reading days, one reading a day at the least', () => {
    expect(paceDays(bible, { mode: 'by', date: '2026-12-31' }, EVERY, FROM)).toBe(10);
    expect(paceDays(bible, { mode: 'by', date: '2026-12-31' }, { weekdays: [false, true, true, true, true, true, false] }, FROM)).toBe(8);
    expect(paceDays(bibleItems('ruth'), { mode: 'by', date: '2027-12-31' }, EVERY, FROM)).toBe(4);
    expect(paceDays(bible, { mode: 'by', date: '2026-01-01' }, EVERY, FROM)).toBe(1);
  });

  it('what a pace comes to: the days, the minutes, the finish; never more days than readings', () => {
    expect(paceFacts(bible, { mode: 'days', n: 365 }, EVERY, FROM)).toEqual({ days: 365, minutes: 11, finish: '2027-12-21' });
    expect(paceFacts(bibleItems('ruth'), { mode: 'minutes', n: 1 }, EVERY, FROM).days).toBe(4);
    expect(paceFacts(bible, { mode: 'by', date: '2027-06-30' }, EVERY, FROM).finish).toBe('2027-06-30');
  });

  it('every plan of the start page begins on a stop', () => {
    for (const id of PLAN_KINDS.map((k) => k.id)) {
      const k = /** @type {any} */ (planKind(id)), items = k.tracks().flatMap((/** @type {any} */ t) => t.items);
      const days = paceDays(items, k.pace, EVERY, FROM);
      const stops = paceStops(items, k.pace.mode === 'days' ? { pace: k.pace, days: k.pace.n } : null);
      expect([id, stops.some((s) => s.days === days)]).toEqual([id, true]);
    }
  });
});
