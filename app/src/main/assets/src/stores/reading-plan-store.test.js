/* Reading plans in the store: what a read ticks, and that two copies of a plan (two windows, a backup) become one that keeps
   every tick and every choice. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { ReadingPlanStore } from './reading-plan-store.js';
import { mergePlanStore } from './store-merge.js';
import { newRun, runStatus, tickItem, catchUp, spreadOut, monthCells, markOn, countsAnywhere, pauseRun, changePace, streak, untickItem, markDay, changeWeekdays, dayNum, dateOf } from '../data/plan-engine.js';
import { mergeForRestore } from '../utils/data-safety.js';

describe('plans', () => {
  const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 9); };
  const run = (items, plan = 'x') => newRun({ plan, tracks: [{ kind: 'bible', by: 'count', items: items.map((k) => ({ k, w: 600 })) }], pace: { mode: 'days', n: items.length } }, at('2026-10-22'));

  beforeEach(() => {
    localStorage.clear();
    ReadingPlanStore._resetForTests({ forceLoaded: true });
  });

  describe('ReadingPlanStore', () => {
    it('puts, gets and lists runs; a malformed record never gets in', () => {
      const r = run(['genesis:1', 'genesis:2']);
      ReadingPlanStore.put(r);
      ReadingPlanStore.put(/** @type {any} */ ({ id: 'bad' }));
      expect(ReadingPlanStore.all().map((x) => x.id)).toEqual([r.id]);
      expect(ReadingPlanStore.get(r.id)).toEqual(r);
      expect(ReadingPlanStore.active().length).toBe(1);
    });

    it('a run with a null or keyless item never gets in, so reading and Home never trip on it (review 11-26)', () => {
      const good = run(['genesis:1']);
      const bad = run(['genesis:1', 'genesis:2']);
      bad.tracks[0].items[1] = /** @type {any} */ (null);
      const keyless = run(['exodus:1']);
      keyless.tracks[0].items[0] = /** @type {any} */ ({ w: 600 });
      ReadingPlanStore.put(good); ReadingPlanStore.put(bad); ReadingPlanStore.put(keyless);
      expect(ReadingPlanStore.all().map((x) => x.id)).toEqual([good.id]);
      expect(() => ReadingPlanStore.noteRead('genesis', 1, at('2026-10-23'))).not.toThrow();
    });

    it('a damaged record that is no list reads as no plans, and a new plan can still be saved (12-28: Home did not open)', () => {
      for (const junk of ['x', {}, { a: null }, 7]) {
        ReadingPlanStore._cache = /** @type {any} */ (junk);
        expect(ReadingPlanStore.active()).toEqual([]);
        const r = run(['genesis:1']);
        ReadingPlanStore.put(r);
        expect(ReadingPlanStore.all().map((x) => x.id)).toEqual([r.id]);
      }
    });

    it('noteRead ticks every running run that holds the chapter, dated today, and nothing else', () => {
      const a = run(['genesis:1', 'genesis:2']), b = run(['genesis:1', 'exodus:1']);
      ReadingPlanStore.put(a); ReadingPlanStore.put(b);
      ReadingPlanStore.noteRead('genesis', 1, at('2026-10-23'));
      expect(ReadingPlanStore.get(a.id).ticks).toEqual({ 'genesis:1': '2026-10-23' });
      expect(ReadingPlanStore.get(b.id).ticks).toEqual({ 'genesis:1': '2026-10-23' });
      ReadingPlanStore.noteRead('john', 3, at('2026-10-23'));
      expect(Object.keys(ReadingPlanStore.get(a.id).ticks)).toEqual(['genesis:1']);
    });

    it('a paused run is not ticked and does not hold the read (P2 3.8: counts nothing while paused)', () => {
      const a = { ...run(['genesis:1', 'genesis:2']), status: /** @type {'paused'} */ ('paused'), paused: '2026-10-22' };
      ReadingPlanStore.put(a);
      ReadingPlanStore.noteRead('genesis', 1, at('2026-10-23'));
      expect(ReadingPlanStore.get(a.id).ticks).toEqual({});
    });

    it('a run whose start is still ahead is not ticked by a read and does not hold it; from its start day it is (C6)', () => {
      const a = { ...run(['genesis:1', 'genesis:2']), start: '2026-10-25' };
      ReadingPlanStore.put(a);
      ReadingPlanStore.noteRead('genesis', 1, at('2026-10-23'));
      expect(ReadingPlanStore.get(a.id).ticks).toEqual({});
      ReadingPlanStore.noteRead('genesis', 1, at('2026-10-25'));
      expect(ReadingPlanStore.get(a.id).ticks).toEqual({ 'genesis:1': '2026-10-25' });
      const later = { ...run(['exodus:1'], 'y'), start: '2999-01-01' };
      ReadingPlanStore.put(later);
      expect(ReadingPlanStore.holds('exodus', 1)).toBe(false);
      expect(ReadingPlanStore.holds('genesis', 2)).toBe(true);
    });

    it('the Matthew Study Bible\'s "matthew" read ticks a Bible plan\'s "matthew-plain" chapter (bug 2)', () => {
      const a = run(['matthew-plain:5']);
      ReadingPlanStore.put(a);
      ReadingPlanStore.noteRead('matthew', 5, at('2026-10-23'));
      const got = /** @type {any} */ (ReadingPlanStore.get(a.id));
      expect(got.ticks['matthew-plain:5']).toBe('2026-10-23');
      expect(got.status).toBe('finished');
      expect(runStatus(got, at('2026-10-23')).finished).toBe(true);
    });
  });

  describe('mergePlanStore', () => {
    it('two tabs that ticked different chapters of one run keep both ticks', () => {
      const base = run(['genesis:1', 'genesis:2', 'genesis:3']);
      const ours = { ...base, ticks: { 'genesis:1': '2026-10-22' }, updated: 5 };
      const theirs = { ...base, ticks: { 'genesis:2': '2026-10-22' }, updated: 6 };
      const out = mergePlanStore([base], [ours], [theirs]);
      expect(out.length).toBe(1);
      expect(Object.keys(out[0].ticks).sort()).toEqual(['genesis:1', 'genesis:2']);
    });
    it('a chapter un-marked in one tab stays un-marked when the other tab did not touch it (C4)', () => {
      const base = { ...run(['genesis:1', 'genesis:2']), ticks: { 'genesis:1': '2026-10-21', 'genesis:2': '2026-10-21' } };
      const ours = { ...base, ticks: { 'genesis:2': '2026-10-21' }, updated: 7 };
      const theirs = { ...base, ticks: { ...base.ticks, 'genesis:3': '2026-10-22' }, updated: 6 };
      const out = mergePlanStore([base], [ours], [theirs]);
      expect(Object.keys(out[0].ticks).sort()).toEqual(['genesis:2', 'genesis:3']);
    });
    it('a run removed in one tab stays removed; a run added in the other is kept', () => {
      const a = run(['genesis:1']), b = run(['exodus:1']);
      const out = mergePlanStore([a], [], [a, b]);
      expect(out.map((r) => r.id)).toEqual([b.id]);
    });
  });

  describe('a run\'s pinned rest days (rested) survive the store, backups and merges (Hub Lock 11-26, point 2)', () => {
    /** A Ruth run over 20 days, read Dec 3, caught up Dec 10: it holds `rested`. */
    const pinned = () => catchUp(tickItem(newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: [1, 2, 3, 4].map((c) => ({ k: 'ruth:' + c, w: 600 })) }], pace: { mode: 'days', n: 20 } }, at('2026-12-01')), 'ruth:1', '2026-12-03', at('2026-12-03').getTime()), at('2026-12-10'));

    it('(d) put, get and replaceAll keep it, and so does a stored copy read back', () => {
      const r = pinned();
      expect(r.rested && r.rested.until).toBe('2026-12-10');
      ReadingPlanStore.put(r);
      expect(ReadingPlanStore.get(r.id)).toEqual(r);
      ReadingPlanStore.replaceAll([JSON.parse(JSON.stringify(r))]);
      expect(ReadingPlanStore.get(r.id).rested).toEqual(r.rested);
    });

    it('(b) a backup from before the field (no rested, or the older list of dates) restores as it was', () => {
      const r = pinned();
      const bare = { ...r }; delete bare.rested;
      ReadingPlanStore.replaceAll([bare]);
      expect('rested' in ReadingPlanStore.get(r.id)).toBe(false);
    });

    const one = (/** @type {any[]} */ out, /** @type {string} */ id) => out.find((x) => x.id === id);

    /* refute aeb5ec7dd: a read the other copy made before this copy pinned (offline on the phone, then Catch me up on the
       tablet) is the same data as (g)'s "I read it on Dec 5" made after the pin, but cutting for it re-judged the days after
       it against the caught-up target: a past neither copy showed, a missed day among them. Only a copy changed on or after
       the day the pins end can have dated a read back over them; one saved before that day made its reads before the pins. */
    const ruthN = (/** @type {number} */ c, /** @type {number} */ n) => newRun({ id: 'p-j', plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: Array.from({ length: c }, (_, i) => ({ k: 'ruth:' + (i + 1), w: 600 })) }], pace: { mode: 'days', n } }, at('2026-12-01'));
    const before = (/** @type {any} */ r, /** @type {number} */ d, /** @type {string} */ today) => monthCells(r, 2026, 11, at(today)).filter((c) => c.date < d).map((c) => c.state);
    it('(j) a read the other copy made before the pins, offline, leaves them whole: no day shows what neither copy showed', () => {
      // Ruth 3 chapters over 8 days; the phone reads Dec 3 offline; the tablet, without it, catches up Dec 6.
      const base = ruthN(3, 8);
      const phone = tickItem(base, 'ruth:1', '2026-12-03', at('2026-12-03').getTime());
      const tablet = catchUp(base, at('2026-12-06'));
      expect(before(phone, 6, '2026-12-08')).toEqual(['none', 'missed', 'read', 'missed', 'missed']);
      expect(before(tablet, 6, '2026-12-08')).toEqual(['none', 'missed', 'missed', 'missed', 'missed']);
      for (const [ours, theirs] of [[phone, tablet], [tablet, phone]]) {
        const m = one(mergePlanStore([base], [ours], [theirs]), base.id);
        expect(m.rested).toEqual(tablet.rested);
        expect(before(m, 6, '2026-12-08')).toEqual(['none', 'missed', 'read', 'missed', 'missed']);   // aeb5ec7dd: Dec 4 'none'
      }
      // Ruth 4 over 15 days, read Dec 2; the phone reads Dec 3 offline; the tablet spreads it out Dec 8. Both copies show
      // Dec 5 as a rest day; aeb5ec7dd's merge showed it missed.
      const b2 = tickItem(ruthN(4, 15), 'ruth:1', '2026-12-02', at('2026-12-02').getTime());
      const p2 = tickItem(b2, 'ruth:2', '2026-12-03', at('2026-12-03').getTime());
      const t2 = spreadOut(b2, at('2026-12-08'));
      expect(before(p2, 8, '2026-12-10')[4]).toBe('none');
      expect(before(t2, 8, '2026-12-10')[4]).toBe('none');
      for (const [ours, theirs] of [[p2, t2], [t2, p2]]) {
        const m = one(mergePlanStore([b2], [ours], [theirs]), b2.id);
        expect(m.rested).toEqual(t2.rested);
        expect(before(m, 8, '2026-12-10')).toEqual(['none', 'read', 'read', 'none', 'none', 'missed', 'missed']);   // the tablet's past, with the phone's read
      }
      // The same read dated back AFTER the pins ((g)'s markOn on the phone, Dec 7) still cuts them, as on the tablet.
      const late = markOn(base, '2026-12-03', at('2026-12-07'));
      expect(one(mergePlanStore([base], [late], [tablet]), base.id).rested).toEqual(markOn(tablet, '2026-12-03', at('2026-12-07')).rested);
    });
  });
});

describe('what counts for a plan', () => {
  const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 9); };
  const mk = (items, extra = {}) => ({ ...newRun({ plan: 'x', tracks: [{ kind: 'bible', by: 'count', items: items.map((k) => ({ k, w: 600 })) }],
    pace: { mode: 'days', n: items.length } }, at('2026-10-22')), ...extra });
  const put = (...runs) => runs.forEach((r) => ReadingPlanStore.put(r));
  const got = (r) => { const { ticks, own } = ReadingPlanStore.get(r.id); return own ? { ticks, own } : { ticks }; };
  const DAY = '2026-10-23', OFF = { countAnywhere: false };

  beforeEach(() => { localStorage.clear(); ReadingPlanStore._resetForTests({ forceLoaded: true }); ReadingPlanStore.setSitting(null); });

  describe('noteRead', () => {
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
    it('a read made in the plan counts for that plan and its day only', () => {
      const a = mk(['genesis:1', 'genesis:2'], OFF), b = mk(['genesis:1', 'genesis:3'], OFF);
      put(a, b);
      ReadingPlanStore.setSitting({ runId: a.id, keys: ['genesis:1'] });
      ReadingPlanStore.noteRead('genesis', 1, at(DAY)); ReadingPlanStore.noteRead('genesis', 2, at(DAY));
      expect([got(a), got(b)]).toEqual([{ ticks: { 'genesis:1': DAY }, own: { 'genesis:2': DAY } }, { ticks: {}, own: { 'genesis:1': DAY } }]);
    });
    it("the plan's own Listen: a full listen counts; a read of the same page elsewhere does not; another plan's Listen does not", () => {
      const off = mk(['genesis:1', 'genesis:2', 'genesis:3'], OFF), other = mk(['genesis:1'], OFF);
      put(off, other);
      ReadingPlanStore.noteRead('genesis', 2);
      ReadingPlanStore.noteRead('genesis', 3, undefined, { run: undefined });   // heard, but not in a plan's Listen
      expect(got(off).ticks).toEqual({});
      ReadingPlanStore.noteRead('genesis', 1, undefined, { run: off.id });
      expect([Object.keys(got(off).ticks), got(other).ticks]).toEqual([['genesis:1'], {}]);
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

  describe('a chapter read in a second window leaves the plan as the reader set it in the first', () => {
    const LATER = new Date(2026, 11, 20, 9), KEYS = ['genesis:1', 'genesis:2', 'genesis:3'];
    /** The stale window's copy after noteRead: checked off in the plan, or noted as read outside it. */
    const reads = {
      'read in the plan': (/** @type {any} */ r) => tickItem(r, 'genesis:2', DAY, LATER.getTime() + 5000),
      'read outside it': (/** @type {any} */ r) => ({ ...r, own: { ...(r.own || {}), 'genesis:2': DAY }, updated: LATER.getTime() + 5000 }),
    };
    const did = {
      paused: (/** @type {any} */ r) => pauseRun(r, LATER),
      stopped: (/** @type {any} */ r) => ({ ...r, status: 'stopped', stopped: '2026-12-20', updated: LATER.getTime() }),
      'given a new pace': (/** @type {any} */ r) => changePace(r, { mode: 'days', n: 2 }, LATER),
    };
    for (const [what, act] of Object.entries(did)) for (const [how, read] of Object.entries(reads)) {
      it(what + ', then ' + how + ' elsewhere', () => {
        const base = mk(KEYS, OFF), mine = act(base), stale = read(base);
        for (const [m] of [mergePlanStore([base], [mine], [stale]), mergePlanStore([base], [stale], [mine])]) {
          expect(m).toEqual({ ...mine, ticks: stale.ticks, ...(stale.own ? { own: stale.own } : {}), updated: stale.updated });
        }
      });
    }
    it('a check taken off elsewhere takes nothing of it back either', () => {
      const base = tickItem(mk(KEYS, OFF), 'genesis:1', DAY, 1), stale = { ...base, ticks: {}, held: { 'genesis:1': 1 }, updated: LATER.getTime() + 5000 };
      for (const act of Object.values(did)) for (const [m] of [mergePlanStore([base], [act(base)], [stale]), mergePlanStore([base], [stale], [act(base)])]) {
        expect(m).toEqual({ ...act(base), ticks: {}, updated: stale.updated });
      }
    });
    it('two windows that both read outside the plan: it knows of both chapters', () => {
      const base = mk(KEYS, OFF), a = { ...base, own: { 'genesis:1': DAY }, updated: Number(base.updated) + 500 }, b = { ...base, own: { 'genesis:2': DAY }, updated: Number(base.updated) + 900 };
      for (const [m] of [mergePlanStore([base], [a], [b]), mergePlanStore([base], [b], [a])]) expect(m.own).toEqual({ 'genesis:1': DAY, 'genesis:2': DAY });
    });
  });

  describe('the choice survives a merge and a backup', () => {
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
});

describe('either way round', () => {
  const at = (/** @type {string} */ s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 9); };
  const HOUR = 3600000;
  const one = (/** @type {any[]} */ out, /** @type {string} */ id) => out.find((x) => x.id === id);

  /** What the reader sees of the run on every day from Dec 1 to `to`, as of that day. @param {any} r @param {string} to */
  function calendar(r, to) {
    const days = [];
    for (let n = dayNum('2026-12-01'); n <= /** @type {number} */ (dayNum(to)); n++) {
      const now = at(dateOf(n));
      days.push({ date: dateOf(n), status: runStatus(r, now), cells: monthCells(r, 2026, 11, now), streak: streak(r, now) });
    }
    return days;
  }

  /** `x` stamped an hour after `y`, unless it already is. @param {any} x @param {any} y */
  const newerThan = (x, y) => (x.updated > y.updated ? x : { ...x, updated: y.updated + HOUR });

  const ruthItems = [1, 2, 3, 4].map((c) => ({ k: 'ruth:' + c, w: 600 }));
  const ruth = (/** @type {string} */ id, /** @type {number} */ n) => newRun({ id, plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: ruthItems }], pace: { mode: 'days', n } }, at('2026-12-01'));
  const jude = () => {
    let r = newRun({ id: 'p-jude', plan: 'custom', weekdays: [false, false, true, true, true, true, true], tracks: [{ kind: 'bible', by: 'count', items: [1, 2, 3].map((c) => ({ k: 'jude:' + c, w: 500 })) }], pace: { mode: 'days', n: 9 } }, at('2026-12-01'));
    return changePace(tickItem(r, 'jude:1', '2026-12-02', 1), { mode: 'by', date: '2026-12-20' }, at('2026-12-04'));
  };

  /** @type {{ name: string, base: any, a: any, b: any, to: string }[]} */
  const cases = [];
  {
    // (g): the second tab (no pins) takes a read back or dates one back; this tab caught up on Dec 10.
    const before = tickItem(ruth('p-g', 20), 'ruth:1', '2026-12-03', at('2026-12-03').getTime());
    const r = catchUp(before, at('2026-12-10'));
    cases.push({ name: '(g) untick', base: before, a: r, b: untickItem(before, 'ruth:1', at('2026-12-11')), to: '2026-12-12' });
    cases.push({ name: '(g) Not read yet', base: before, a: r, b: markDay(before, 2, false, at('2026-12-11')), to: '2026-12-12' });
    cases.push({ name: '(g) I read it on Dec 5', base: before, a: r, b: markOn(before, '2026-12-05', at('2026-12-11')), to: '2026-12-12' });
    cases.push({ name: '(g) a plain read today', base: before, a: r, b: tickItem(before, 'ruth:2', '2026-12-11', at('2026-12-11').getTime()), to: '2026-12-12' });
  }
  {
    // (h): this copy took the Dec 4 read back before it pinned; the other still holds it.
    let base = tickItem(ruth('p-h', 10), 'ruth:1', '2026-12-03', at('2026-12-03').getTime());
    base = tickItem(base, 'ruth:2', '2026-12-04', at('2026-12-04').getTime());
    const mine = catchUp(untickItem(base, 'ruth:2', at('2026-12-05')), at('2026-12-08'));
    cases.push({ name: '(h)', base, a: mine, b: { ...base, notes: { 1: 'a note' }, updated: mine.updated }, to: '2026-12-09' });
  }
  {
    // (i) and the Jude days off: Tue-Sat, Jude 1 read Dec 2, Finish by Dec 20 set Dec 4, every day from Dec 10.
    const base = jude();
    const pinned = changeWeekdays(base, [true, true, true, true, true, true, true], at('2026-12-10'));
    expect(pinned.rested.off).toEqual([['2026-12-06', '2026-12-07']]);
    cases.push({ name: '(i) Jude: the other tab unticks Jude 1', base, a: pinned, b: untickItem(base, 'jude:1', at('2026-12-11')), to: '2026-12-12' });
    cases.push({ name: 'Jude: the other tab says I read it on Dec 3', base, a: pinned, b: markOn(base, '2026-12-03', at('2026-12-11')), to: '2026-12-12' });
    cases.push({ name: 'Jude: the pinned tab unticks Jude 1, the other adds a note', base, a: untickItem(pinned, 'jude:1', at('2026-12-11')), b: { ...base, notes: { 1: 'a note' }, updated: at('2026-12-11').getTime() }, to: '2026-12-12' });
  }
  {
    // The reviewer's Ruth: 20 days, caught up Dec 17; tab A unmarks Dec 13's read on Dec 21; tab B edits its old copy.
    let run = ruth('p-m', 20);
    run = tickItem(run, 'ruth:1', '2026-12-03', 1); run = tickItem(run, 'ruth:2', '2026-12-08', 1); run = tickItem(run, 'ruth:3', '2026-12-13', 1);
    const base = catchUp(run, at('2026-12-17'));
    cases.push({ name: 'reviewer Ruth', base, a: untickItem(base, 'ruth:3', at('2026-12-21')), b: { ...base, notes: { 3: 'a note' }, updated: at('2026-12-21').getTime() }, to: '2026-12-22' });
  }

  describe('merge order: A into B and B into A give the same plan and calendar (review 11-26)', () => {
    for (const c of cases) {
      for (const [label, a, b] of [['A newer', newerThan(c.a, c.b), c.b], ['B newer', c.a, newerThan(c.b, c.a)]]) {
        it(c.name + ', ' + label + ': mergePlanStore and mergeForRestore, either way round', () => {
          expect(a.updated).not.toBe(b.updated);
          const id = c.base.id;
          const ab = one(mergePlanStore([c.base], [a], [b]), id), ba = one(mergePlanStore([c.base], [b], [a]), id);
          expect(ba).toEqual(ab);
          expect(calendar(ba, c.to)).toEqual(calendar(ab, c.to));
          const ra = one(mergeForRestore('vot-reading-plans', [a], [b]), id), rb = one(mergeForRestore('vot-reading-plans', [b], [a]), id);
          expect(rb).toEqual(ra);
          expect(calendar(rb, c.to)).toEqual(calendar(ra, c.to));
          // The copy the merge keeps is the newer one, whichever side it came in on.
          const newer = a.updated > b.updated ? a : b;
          expect(ab.updated).toBe(newer.updated);
          expect(ra.updated).toBe(newer.updated);
        });
      }
    }
  });

  describe('C4: a read one copy took back and the other read again on a new day is kept, in either order (review 11-26)', () => {
    // The header says a chapter un-marked in one tab stays un-marked "unless the other tab changed it too"; the merge
    // dropped it whenever one copy lacked it, so the other tab's new read was lost (in both orders). Losing a read is the
    // worse error: the new read stays, and the pins are cut from the earliest date that differs, as on the copy that
    // made the read.
    const before = tickItem(ruth('p-c4', 20), 'ruth:1', '2026-12-03', at('2026-12-03').getTime());
    const pinned = catchUp(before, at('2026-12-10'));
    const variants = [
      // Both tabs had the pins (caught up Dec 10); A takes Ruth 1 back on Dec 11, B takes it back and reads it again Dec 12.
      { name: 'both pinned', base: pinned, a: untickItem(pinned, 'ruth:1', at('2026-12-11')),
        b: tickItem(untickItem(pinned, 'ruth:1', at('2026-12-11')), 'ruth:1', '2026-12-12', at('2026-12-12').getTime()) },
      // Only A caught up (and then took Ruth 1 back); B, from before the pins, took it back and read it again Dec 12.
      { name: 'only the untick copy pinned', base: before, a: untickItem(pinned, 'ruth:1', at('2026-12-11')),
        b: tickItem(untickItem(before, 'ruth:1', at('2026-12-11')), 'ruth:1', '2026-12-12', at('2026-12-12').getTime()) },
    ];
    for (const v of variants) {
      for (const [label, a, b] of [['A newer', newerThan(v.a, v.b), v.b], ['B newer', v.a, newerThan(v.b, v.a)]]) {
        it(v.name + ', ' + label, () => {
          const ab = one(mergePlanStore([v.base], [a], [b]), v.base.id), ba = one(mergePlanStore([v.base], [b], [a]), v.base.id);
          expect(ba).toEqual(ab);
          expect(calendar(ba, '2026-12-13')).toEqual(calendar(ab, '2026-12-13'));
          expect(ab.ticks).toEqual({ 'ruth:1': '2026-12-12' });
          // The pins as the untick cut them (from Dec 3): the read of Dec 12 is after they end, so it cuts nothing more.
          expect(ab.rested).toEqual(v.a.rested);
          expect(ab.rested.until).toBe('2026-12-03');
        });
      }
    }

    it('the Jude days off: Jude 1 taken back on the pinned copy, read again Dec 12 on the copy from before the change of days', () => {
      const base = jude();
      const pinnedJ = changeWeekdays(base, [true, true, true, true, true, true, true], at('2026-12-10'));
      const a = untickItem(pinnedJ, 'jude:1', at('2026-12-11'));
      const b = tickItem(untickItem(base, 'jude:1', at('2026-12-11')), 'jude:1', '2026-12-12', at('2026-12-12').getTime());
      for (const [x, y] of [[newerThan(a, b), b], [a, newerThan(b, a)]]) {
        const ab = one(mergePlanStore([base], [x], [y]), base.id), ba = one(mergePlanStore([base], [y], [x]), base.id);
        expect(ba).toEqual(ab);
        expect(ab.ticks).toEqual({ 'jude:1': '2026-12-12' });
        // The newer copy's rested: the pinned copy's (days off kept) when it is the newer; else the older plan's, whose
        // Tue-Sat days (the record is the newer copy's) make Dec 6 and 7 days off on their own.
        const newer = x.updated > y.updated ? x : y;
        expect(ab.rested).toEqual(newer.rested);
        if (newer === x) expect(ab.rested.off).toEqual([['2026-12-06', '2026-12-07']]);
        expect(monthCells(ab, 2026, 11, at('2026-12-13')).filter((c) => c.date === 6 || c.date === 7).map((c) => c.state)).toEqual(['none', 'none']);
      }
    });

    it('a chapter one copy took back while the other left it as it was stays taken back (C4 unchanged)', () => {
      const a = untickItem(pinned, 'ruth:1', at('2026-12-11'));
      const b = { ...pinned, notes: { 1: 'a note' }, updated: at('2026-12-12').getTime() };
      for (const [x, y] of [[a, b], [b, a]]) expect(one(mergePlanStore([pinned], [x], [y]), pinned.id).ticks).toEqual({});
    });
  });
});
