// @vitest-environment jsdom
// @ts-nocheck
/* plan-runs — what the app keeps in order by itself: missed days, new letters, rp1's plans; and Home's plan row. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import FIX from '../stores/plan-runs-31a76523e.fixture.json';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { usePlanKeeper, usePlanLine, usePlans, stopped, deleteRun } from './plan-runs.js';
import { goOn } from './plan-acts.js';
import { planNow } from './plan-now.js';
import { withNewLetters } from './plan-edit.js';
import { setPlanHost, _resetPlanModeForTests } from './plan-mode.js';
import { missedDates, pauseRun, runStatus, tickItem } from '../data/plan-engine.js';
import { startPlan } from '../data/plan-catalog.js';
import { mergePlanStore } from '../stores/store-merge.js';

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
