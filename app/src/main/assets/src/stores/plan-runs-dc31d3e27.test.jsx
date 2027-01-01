// @ts-nocheck
/* Plan runs written by a build of 2026-11-16 (dc31d3e27, plan-runs-dc31d3e27.fixture.json) load in this one record for
   record, every check kept, and open in the plans' pages. (The 36 states of the build before the redesign, 31a76523e, are
   utils/plan-now.test.js.) And a note somebody wrote after a plan day: it is a Journal entry, and stays one. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import FIX from './plan-runs-dc31d3e27.fixture.json';
import { IDBAdapter } from './idb-adapter.js';
import { ReadingPlanStore } from './reading-plan-store.js';
import { JournalStore } from './journal-store.js';
import { planNow } from '../utils/plan-now.js';
import { withNewLetters } from '../utils/plan-edit.js';
import { PlansScreen } from '../ui/screens/PlansScreen.jsx';
import { _resetPlanNavForTests } from '../utils/plan-nav.js';

const NOW = new Date(FIX.now);   // 2026-11-16 12:00, a Monday
const clone = (x) => JSON.parse(JSON.stringify(x));

beforeAll(async () => {
  await IDBAdapter.put('vot-reading-plans', 'v', clone(FIX.runs));
  ReadingPlanStore._resetForTests();
  await ReadingPlanStore._hydrate();
});
beforeEach(() => {
  globalThis.ReadingPlanStore = ReadingPlanStore; _resetPlanNavForTests();
  globalThis.ScreenLayout = ({ children, utility }) => <main><h1>{utility.title}</h1>{utility.actions}{children}</main>;
});
afterEach(() => { cleanup(); delete globalThis.ReadingPlanStore; delete globalThis.ScreenLayout; });

describe('plan runs of 2026-11-16, opened by this build', () => {
  it('load record for record, nothing rewritten', () => {
    expect(ReadingPlanStore.getState()).toBe('loaded');
    expect(clone(ReadingPlanStore.all())).toEqual(FIX.runs);
  });

  it('stand where they stood', () => {
    const facts = (r) => { const { state, line } = planNow(r, NOW); return [state, ...line.match(/\d+|November/g)].join(' '); };
    expect(Object.fromEntries(ReadingPlanStore.all().map((r) => [r.id.slice(3), facts(r)]))).toEqual({
      ontrack: 'today 6 365 November 10 2027', donetoday: 'done 6 365 November 10 2027', missed1: 'today 5 365 November 11 2027',
      missed3: 'today 6 365 November 10 2027', paused: 'paused November 13 8 365', notstarted: 'soon November 20 November 19 2027',
      finished: 'finished November 16', stopped: 'stopped November 10 11 365', custom: 'today 5 10 November 21',
    });
  });

  it('are listed, each under how it stands, and each opens; looking writes nothing', () => {
    const v = ReadingPlanStore.getVersion();
    const r = render(<PlansScreen isRead={() => false} onBack={() => {}} />);
    expect(r.container.querySelectorAll('.pl-card').length).toBe(9);
    expect(r.container.textContent).toMatch(/Three short books.*Ruth in four days/);
    fireEvent.click(r.getByRole('button', { name: /^Three short books/ }));
    expect(r.container.querySelector('h1').textContent).toBe('Three short books');
    expect(ReadingPlanStore.getVersion()).toBe(v);
  });
});

describe('a note written after a plan day', () => {
  it('is still in the Journal under the plan and the day, and the run that points to it loads, changes and keeps the pointer', () => {
    JournalStore._resetForTests({ forceLoaded: true });
    const note = JournalStore.add({ title: 'Bible in a Year · Day 2', blocks: [{ type: 'text', text: 'What I saw in Genesis 5.' }] });
    const run = { ...clone(FIX.runs[0]), id: 'st-noted', notes: { 1: note.id } };
    ReadingPlanStore.put(run);
    expect(planNow(ReadingPlanStore.get('st-noted'), NOW).state).toBe('today');
    ReadingPlanStore.noteRead('genesis', 40, NOW);
    expect(withNewLetters(ReadingPlanStore.get('st-noted'), NOW).notes).toEqual({ 1: note.id });
    expect(JournalStore.get(run.notes[1]).title).toBe('Bible in a Year · Day 2');
    ReadingPlanStore.remove('st-noted');
  });
});
