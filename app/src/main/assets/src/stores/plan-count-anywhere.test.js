/* What counts for a plan (Corbin 11-26 "it looks like all your reading counts towards the plan, which I don't like", 12-22 "I
   want my plan to be independent"). countAnywhere false: only a read made in the plan counts (its page on screen, or its
   own Listen); one made elsewhere ticks nothing and is kept on the run with its date (own), so the plan's page can offer it.
   Absent (every run before 11-26) or true: a read counts wherever it was made. */

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ReadingPlanStore } from './reading-plan-store.js';
import { mergePlanStore } from './store-merge.js';
import { newRun, countsAnywhere } from '../data/plan-engine.js';

const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 9); };
const mk = (items, extra = {}) => ({ ...newRun({ plan: 'x', tracks: [{ kind: 'bible', by: 'count', items: items.map((k) => ({ k, w: 600 })) }],
  pace: { mode: 'days', n: items.length } }, at('2026-10-22')), ...extra });
const put = (...runs) => runs.forEach((r) => ReadingPlanStore.put(r));
const got = (r) => { const { ticks, own } = ReadingPlanStore.get(r.id); return own ? { ticks, own } : { ticks }; };
const DAY = '2026-10-23', OFF = { countAnywhere: false };

beforeEach(() => { localStorage.clear(); ReadingPlanStore._resetForTests({ forceLoaded: true }); ReadingPlanStore.setSitting(null); });
afterEach(() => { ReadingPlanStore.setListening(null); });

describe('noteRead', () => {
  it('absent or true counts from anywhere; only false does not', () => {
    expect([mk(['genesis:1']), mk(['genesis:1'], { countAnywhere: true }), mk(['genesis:1'], OFF)].map(countsAnywhere)).toEqual([true, true, false]);
  });
  it('a read made elsewhere: counts where everything counts, is kept with its date where it does not', () => {
    const off = mk(['genesis:1', 'genesis:2'], OFF), on = mk(['genesis:1', 'exodus:1']);
    put(off, on);
    ReadingPlanStore.noteRead('genesis', 1, at(DAY));
    expect([got(off), got(on)]).toEqual([{ ticks: {}, own: { 'genesis:1': DAY } }, { ticks: { 'genesis:1': DAY } }]);
    ReadingPlanStore.noteRead('genesis', 1, at('2026-10-25'));
    expect(got(off).own).toEqual({ 'genesis:1': '2026-10-25' });   // the newest
    const v = ReadingPlanStore.getVersion();
    ReadingPlanStore.noteRead('genesis', 1, at('2026-10-25')); ReadingPlanStore.noteRead('exodus', 9, at(DAY));
    expect(ReadingPlanStore.getVersion()).toBe(v);
  });
  it('nothing is noted for a reading already checked off, a paused plan, or one that has not begun', () => {
    const done = mk(['genesis:1'], { ...OFF, ticks: { 'genesis:1': '2026-10-22' } }), paused = mk(['genesis:1', 'genesis:2'], { ...OFF, status: 'paused', paused: '2026-10-22' }), later = mk(['genesis:1', 'genesis:2'], { ...OFF, start: '2026-11-01' });
    put(done, paused, later);
    ReadingPlanStore.noteRead('genesis', 1, at(DAY));
    expect([got(done), got(paused), got(later)]).toEqual([{ ticks: { 'genesis:1': '2026-10-22' } }, { ticks: {} }, { ticks: {} }]);
  });
  it('a read made in the plan counts for that plan and its day only', () => {
    const a = mk(['genesis:1', 'genesis:2'], OFF), b = mk(['genesis:1', 'genesis:3'], OFF);
    put(a, b);
    ReadingPlanStore.setSitting({ runId: a.id, keys: ['genesis:1'] });
    ReadingPlanStore.noteRead('genesis', 1, at(DAY)); ReadingPlanStore.noteRead('genesis', 2, at(DAY));
    expect([got(a), got(b)]).toEqual([{ ticks: { 'genesis:1': DAY }, own: { 'genesis:2': DAY } }, { ticks: {}, own: { 'genesis:1': DAY } }]);
  });
  it("the Matthew Study Bible's chapter is Matthew's in a Bible plan", () => {
    const off = mk(['matthew-plain:5', 'matthew-plain:6'], OFF);
    put(off);
    ReadingPlanStore.noteRead('matthew', 6, at(DAY));
    ReadingPlanStore.setSitting({ runId: off.id, keys: ['matthew-plain:5'] });
    ReadingPlanStore.noteRead('matthew', 5, at(DAY));
    expect(got(off)).toEqual({ ticks: { 'matthew-plain:5': DAY }, own: { 'matthew-plain:6': DAY } });
  });
  it("the plan's own Listen: a full listen counts, once; a read of the same page elsewhere does not; another plan's Listen does not", () => {
    const off = mk(['genesis:1', 'genesis:2', 'genesis:3'], OFF), other = mk(['genesis:1'], OFF);
    put(off, other);
    ReadingPlanStore.setListening({ runId: off.id, keys: ['genesis:1', 'genesis:2'] });
    ReadingPlanStore.noteRead('genesis', 2);
    expect(got(off).ticks).toEqual({});
    ReadingPlanStore.noteRead('genesis', 1, undefined, { listen: true }); ReadingPlanStore.noteRead('genesis', 3, undefined, { listen: true });
    expect([Object.keys(got(off).ticks), got(other).ticks]).toEqual([['genesis:1'], {}]);
    ReadingPlanStore.setListening(null);
    ReadingPlanStore.noteRead('genesis', 2, undefined, { listen: true });
    expect(Object.keys(got(off).ticks)).toEqual(['genesis:1']);
  });
  it('holds() names a chapter of any plan, so the read detector stays on for it with Mark as read off', () => {
    put(mk(['genesis:1', 'genesis:2'], { ...OFF, start: '2020-01-01' }));
    expect([ReadingPlanStore.holds('genesis', 1), ReadingPlanStore.holds('exodus', 1)]).toEqual([true, false]);
  });
});

describe('a merge keeps a deliberate choice', () => {
  it('turned off, or on, in one tab, then a stale tab checks a reading off (newer): the choice stays, and so does the check', () => {
    for (const { base, pick } of [{ base: mk(['genesis:1', 'genesis:2']), pick: false }, { base: mk(['genesis:1', 'genesis:2'], OFF), pick: true }]) {
      const ours = { ...base, countAnywhere: pick, updated: Number(base.updated) + 500 }, theirs = { ...base, ticks: { 'genesis:1': DAY }, updated: Number(base.updated) + 1000 };
      for (const m of [mergePlanStore([base], [ours], [theirs]), mergePlanStore([base], [theirs], [ours])]) expect([m[0].countAnywhere, m[0].ticks]).toEqual([pick, { 'genesis:1': DAY }]);
    }
  });
});

describe('the choice survives a merge and a backup', () => {
  it('two copies with different values: the newer copy (updated) wins, as remind and autoAudio do; the ticks of both stay', () => {
    const base = mk(['genesis:1', 'genesis:2']);
    const ours = { ...base, countAnywhere: false, updated: Number(base.updated) + 1000 };
    const theirs = { ...base, ticks: { 'genesis:1': '2026-10-23' }, updated: Number(base.updated) + 500 };
    const m = mergePlanStore([base], [ours], [theirs]);
    expect(m[0].countAnywhere).toBe(false);
    expect(m[0].ticks).toEqual({ 'genesis:1': '2026-10-23' });
    const later = { ...base, countAnywhere: true, updated: base.updated + 2000 };
    expect(mergePlanStore([base], [ours], [later])[0].countAnywhere).toBe(true);
  });

  it('a backup carries it: replaceAll and a stored copy read back keep false and true; a backup without it stays on', () => {
    const off = mk(['genesis:1'], { countAnywhere: false });
    const on = mk(['exodus:1'], { countAnywhere: true });
    const old = mk(['john:1']);
    ReadingPlanStore.replaceAll(JSON.parse(JSON.stringify([off, on, old])));
    expect(ReadingPlanStore.get(off.id).countAnywhere).toBe(false);
    expect(ReadingPlanStore.get(on.id).countAnywhere).toBe(true);
    expect(countsAnywhere(ReadingPlanStore.get(old.id))).toBe(true);
  });
});
