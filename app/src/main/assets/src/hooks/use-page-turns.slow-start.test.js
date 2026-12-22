// @vitest-environment jsdom
/* A slow start lets App in before the plans are read from the disk (components/HydrationGate.jsx), and draws it again when they
   are. The tab a reader left inside a plan must still be inside it then. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePageTurns } from './use-page-turns.js';
import { DEFAULT_TAB } from './use-tabs.js';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { newRun } from '../data/plan-engine.js';
import { openPatch } from '../utils/reading-list.js';
import { placeOfKey } from '../utils/reading-order.js';
import '../ui/components/PlanMode.jsx';

const S = /** @type {any} */ (ReadingPlanStore); /** @type {any} */ (globalThis).ReadingPlanStore = ReadingPlanStore;
const run = { ...newRun({ id: 'r1', plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: [1, 2, 3, 4].map((n) => ({ k: 'genesis:' + n, w: 500 })) }], pace: { mode: 'days', n: 2 } }, new Date(2026, 11, 22)) };
const inPlan = () => ({ ...DEFAULT_TAB, screen: 'reading-plans', ...openPatch({ ...DEFAULT_TAB, screen: 'reading-plans' }, 'plan:r1:0', /** @type {any} */ (placeOfKey('genesis:2'))) });
const app = (/** @type {any} */ first) => renderHook(() => { const [tab, setTab] = React.useState(first); const at = usePageTurns({ activeTab: tab, updateActiveTab: (p) => setTab((/** @type {any} */ t) => ({ ...t, ...(typeof p === 'function' ? p(t) : p) })) }); return { tab, at, setTab }; });

describe('a tab in a plan, on a start where the plans load late', () => {
  beforeEach(() => { S._resetForTests(); S._state = 'degraded'; });

  it('is in its plan once they have loaded', () => {
    const early = app(inPlan());
    expect([early.result.current.tab.listId, early.result.current.at.inList]).toEqual(['plan:r1:0', false]);
    S._rebaseAndPromote([run]);
    const again = app(early.result.current.tab);
    expect([again.result.current.tab.listId, again.result.current.at.inList]).toEqual(['plan:r1:0', true]);
  });

  it('has left it when the reader went elsewhere meanwhile, or the plan is not there', () => {
    const early = app(inPlan());
    act(() => early.result.current.setTab((/** @type {any} */ t) => ({ ...t, screen: 'home', navOrigin: null, fromLetterStack: [] })));
    expect(early.result.current.tab.listId).toBe(null);
    const waits = app(inPlan());
    S._rebaseAndPromote([]);
    expect(app(waits.result.current.tab).result.current.tab.listId).toBe(null);
  });
});
