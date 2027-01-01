// @ts-nocheck -- the real stores on the classic globals
/* Reading plans: what each tap makes of a plan, Undo has it back, and a change half made is neither lost nor saved by itself. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { PlansScreen } from './PlansScreen.jsx';
import { PlanDayPage, bookmarkOf } from '../components/PlanMode.jsx';
import { usePageTurns } from '../../hooks/use-page-turns.js';
import { ReadingPlanStore } from '../../stores/reading-plan-store.js';
import { dayItems, markDay, pauseRun, runStatus, tickItem, todayKey } from '../../data/plan-engine.js';
import { startPlan } from '../../data/plan-catalog.js';
import { _resetPlanNavForTests } from '../../utils/plan-nav.js';
import { openReading, setPlanHost, _resetPlanModeForTests } from '../../utils/plan-mode.js';
import { newSet, planOfSet } from '../../utils/plan-set.js';
import { HOLY_DAYS_LETTER_IDS } from '../../utils/hl-keys.js';
import { setReadingHost } from '../../utils/reading-list.js';
import { guardDoubleTaps } from '../../utils/tap-guard.js';
import { _resetToasts } from '../../utils/toast.js';
import { tap, control, controls, memoryDisk } from '../test-utils.js';

vi.mock('../../utils/plan-mode.js', async (real) => ({ ...(await real()), openReading: vi.fn() }));

const UNDO = /^undo$/i, PAUSE = /^pause/i, START = /^start(?! over)/i, MORE = /^more( for .*)?$/i, CHANGE = /^change$/i, SAVE = /^save$/i, DONE = /^done$/i, BACK = /^(back|yours)/i;
const NEW = /^new( plan)?$/i, ADD = /^add$/i, BIBLE = /open the bible/i, RUTH = /^ruth/i, PACE = /^pace/i, ALL_DAYS = /all days/i, LATER = /later/i, NO = /^don.t/i;
const NOW = new Date(2026, 11, 27, 9, 30), on = (n) => new Date(2026, 11, 27 + n, 9, 30);
const G = { ReadingPlanStore, __scrollEl: null, ScreenLayout: ({ utility: u, children }) => <div><button onClick={u?.onBack}>{u?.backLabel}</button><h1>{u?.title}</h1>{u?.actions}{u?.menu}{children}</div> };
const part = (name, n) => ({ name, picks: [{ t: 'b', id: name.toLowerCase(), some: null }], n, at: null });
/** Ruth 1 a day, and John 2 a day. */
const two = (n = 0) => ({ ...planOfSet({ ...newSet(), name: 'Two at once', parts: [part('Ruth', 1), part('John', 2)] }, on(n)), id: 'two', created: on(n).getTime() });
const read = (run, day, n) => markDay(run, day, true, on(n));
const plan = (id = 'two') => ReadingPlanStore.get(id);
/** What a plan is to its reader: where it stands, what is read, and what today asks. */
const is = (r = plan()) => r && { id: r.id, name: r.name, status: r.status, start: r.start, ticks: r.ticks, dates: r.dates || {}, today: dayItems(r, runStatus(r, new Date()).day).map((it) => it.k) };
const ms = (n = 20) => act(async () => { await vi.advanceTimersByTimeAsync(n); });
const go = async (...words) => { for (const w of words) { tap(w); await ms(); } };
const type = async (value, el = document.querySelector('input:not([type]), input[type="text"]')) => { fireEvent.change(el, { target: { value } }); await ms(); };
const name = () => document.querySelector('input:not([type]), input[type="text"]')?.value;
let tab;
function App() {
  const [t, setT] = React.useState(tab), patch = (p) => setT((was) => ({ ...was, ...(typeof p === 'function' ? p(was) : p) }));
  usePageTurns({ activeTab: t, updateActiveTab: patch }); tab = t; App.go = async (screen) => { act(() => patch({ screen, navOrigin: null })); await ms(400); };
  return t.screen === 'reading-plans' ? <PlansScreen isRead={() => false} onBack={() => {}} /> : null;
}
const open = async (...runs) => { ReadingPlanStore.replaceAll(runs); render(<App />); await ms(); };
const onPage = async (run) => { await open(run); await go(/^two at once/i); };

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk(); vi.useFakeTimers({ now: NOW }); localStorage.clear(); modalRegistry._reset(); _resetToasts(); openReading.mockReset();
  Object.assign(globalThis, G); ReadingPlanStore._resetForTests({ forceLoaded: true }); _resetPlanNavForTests();
  tab = { id: 't', screen: 'reading-plans', plansAt: null, fromLetterStack: [], navOrigin: null };
});
afterEach(() => { cleanup(); setReadingHost(null); _resetPlanModeForTests(); vi.useRealTimers(); for (const k of Object.keys(G)) delete globalThis[k]; });

describe('a tap changes the plan, and Undo has it back as it was, with every check', () => {
  const begun = () => read(two(-1), 0, -1), late = () => read(two(-4), 0, -4);
  const caughtUp = (r, was) => { expect(r.ticks).toEqual(expect.objectContaining(was.ticks)); expect(runStatus(r, NOW).behind || 0).toBe(0); };
  it.each([
    ['Pause', begun, [PAUSE], (r) => expect(r.status).toBe('paused')],
    ['Start, of a paused one', () => pauseRun(begun(), on(0)), [START], (r) => expect(r.status).toBe('running')],
    ['Delete', begun, [MORE, /^delete$/i], (r) => expect(r).toBeNull()],
    ['Skip today', begun, [/skip today/i], (r, was) => { expect(r.ticks).toEqual(was.ticks); expect(r.dates).toEqual({ '2026-12-27': 0 }); }],
    ['Catch up, a little more each day', late, [/catch up/i, /little more/i], caughtUp],
    ['Catch up, skip what was missed', late, [/catch up/i, /skip what/i], caughtUp],
    ['another pace, saved', begun, [CHANGE, PACE, /more, john/i, DONE, SAVE], (r, was) => { expect(r.ticks).toEqual(was.ticks); expect(is(r).today).toEqual(['ruth:2', 'john:3', 'john:4', 'john:5']); }],
  ])('%s', async (_what, run, taps, then) => {
    const was = run();
    await onPage(was);
    const before = is();
    await go(...taps);
    then(plan(), was);
    await go(UNDO);
    expect(is()).toEqual(before);
  });

  it('Start over: the same readings from the first, today', async () => {
    await onPage(read(two(-1), 0, -1));
    const before = is();
    await go(MORE, /start over/i);
    expect(ReadingPlanStore.all().map((r) => [r.start, Object.keys(r.ticks), is(r).today])).toEqual([['2026-12-27', [], ['ruth:1', 'john:1', 'john:2']]]);
    await go(UNDO);
    expect(ReadingPlanStore.all().map(is)).toEqual([before]);
  });
});

it('a reading checked off is kept, and is not taken back by Undo of a later press; unchecked, it is unread', async () => {
  await onPage(two());
  await go(/^ruth 1, read/i, /skip today/i);
  act(() => { ReadingPlanStore.put(tickItem(plan(), 'john:1', '2026-12-27')); });   // read in another window meanwhile
  await go(UNDO);
  expect([plan().dates, plan().ticks]).toEqual([undefined, { 'ruth:1': '2026-12-27', 'john:1': '2026-12-27' }]);
  await go(/^ruth 1, read/i);
  expect(Object.keys(plan().ticks)).toEqual(['john:1']);
});

it('the last reading checked off finishes the plan; Start over from there begins another and keeps the one that is read', async () => {
  const most = two(-30), all = most.tracks.flatMap((t) => t.items);
  await onPage(all.slice(0, -1).reduce((r, it) => tickItem(r, it.k, '2026-12-26', on(-1).getTime()), most));
  await go(/^john 21, read/i);
  expect(plan().status).toBe('finished');
  await go(/start over/i);
  expect(ReadingPlanStore.all().map((r) => [r.status, Object.keys(r.ticks).length]).sort()).toEqual([['finished', 25], ['running', 0]]);
});

it('a day takes more or nothing, and what was planned again', async () => {
  await onPage(two());
  await go(ALL_DAYS, /^monday, december 28/i, /^more, /i);
  expect(plan().dates).toEqual({ '2026-12-28': 4 });
  await go(/as planned/i);
  expect(plan().dates || {}).toEqual({});
  await go(/skip this day/i);
  expect(plan().dates).toEqual({ '2026-12-28': 0 });
});

it('Pause tapped twice by a finger is one Pause: not the Start, nor the next plan’s Pause, that comes to stand there', async () => {
  const off = guardDoubleTaps();
  const finger = async (el) => {
    document.elementFromPoint = () => el;
    const down = new MouseEvent('pointerdown', { clientX: 340, clientY: 150, bubbles: true });
    Object.defineProperty(down, 'timeStamp', { value: performance.now() });
    fireEvent(el, down); fireEvent.click(el, { clientX: 340, clientY: 150, detail: 1 }); await ms();
  };
  const other = { ...startPlan('john', on(0)), id: 'other', created: on(0).getTime() };
  await open(two(), other);
  await finger(control(/^pause two/i)); await finger(control(/^pause john/i));
  expect([plan().status, plan('other').status]).toEqual(['paused', 'running']);
  await ms(2000); await go(/^john/i);
  await finger(control(PAUSE)); await finger(control(START));
  expect(plan('other').status).toBe('paused');
  off(); delete document.elementFromPoint;
});

describe('Change', () => {
  const half = async (run = two()) => { await onPage(run); await go(CHANGE); await type('Mornings'); };

  it('keeps nothing by itself: Back asks, and it is saved or not as he says', async () => {
    await half(); await go(BACK);
    expect(plan().name).toBe('Two at once');
    await go(NO);
    expect(plan().name).toBe('Two at once');
    await go(CHANGE); await type('Mornings'); act(() => { window.__screenBack(); }); await ms(); await go(SAVE);
    expect(plan().name).toBe('Mornings');
  });

  it.each([['another tab of the app, and back', async () => { await App.go('library'); await App.go('reading-plans'); }], ['the app killed', async () => { await ms(400); cleanup(); tab = JSON.parse(JSON.stringify(tab)); render(<App />); await ms(); }]])('what he has changed outlives %s', async (_what, away) => {
    await half(); await go(PACE, /more, john/i); await away();
    for (const w of [/^two at once/i, CHANGE, DONE]) if (controls(w).length) await go(w);
    expect(name()).toBe('Mornings');
    await go(SAVE);
    expect([plan().name, is().today]).toEqual(['Mornings', ['ruth:1', 'john:1', 'john:2', 'john:3']]);
  });

  it('what was read in another window meanwhile stays read', async () => {
    const run = two();
    await half(run);
    act(() => { ReadingPlanStore.put(tickItem(run, 'ruth:1', '2026-12-27', NOW.getTime())); });
    await go(SAVE);
    expect([plan().name, Object.keys(plan().ticks)]).toEqual(['Mornings', ['ruth:1']]);
  });

  it('a part taken out and chosen again still has what was read in it', async () => {
    await onPage(read(two(), 0, 0)); await go(CHANGE, /what to read/i, /remove ruth/i, ADD, BIBLE, RUTH, ADD, DONE, SAVE);
    expect(Object.keys(plan().ticks).sort()).toEqual(['john:1', 'john:2', 'ruth:1']);
    expect(plan().tracks.filter((t) => !t.gone).flatMap((t) => t.items).filter((it) => it.k.startsWith('ruth'))).toHaveLength(4);
  });

  it('the place in a part, put on by hand: what is before it is not asked for again', async () => {
    await onPage(two()); await go(CHANGE, /where you are/i, /part: ruth/i, /^john$/i, /^john 9$/i, DONE, SAVE);
    expect(is().today).toEqual(['ruth:1', 'john:9', 'john:10']);
  });

  it('a plan begun in an older app keeps its days when only its name is changed', async () => {
    const run = { ...read(startPlan('john', on(-1)), 0, -1), id: 'two', name: 'Two at once' };
    await half(run); await go(SAVE);
    expect([plan().name, plan().segs, plan().target, plan().ticks]).toEqual(['Mornings', run.segs, run.target, run.ticks]);
  });
});

describe('a new plan', () => {
  const choose = async () => { await open(); await go(NEW, BIBLE, RUTH, ADD); await type('With Anna'); };
  const all = () => ReadingPlanStore.all().map((r) => [r.name, r.status, r.tracks[0].items.length]);

  it.each([['started', [START], 'running'], ['kept for later', [LATER], 'paused'], ['left, and kept', [BACK, /^keep$/i], 'paused'], ['left, and not kept', [BACK, NO], null]])('%s', async (_what, taps, status) => {
    await choose();
    expect(all()).toEqual([]);
    await go(...taps);
    expect(all()).toEqual(status ? [['With Anna', status, 4]] : []);
    await App.go('library'); await App.go('reading-plans'); await go(NEW);
    expect(controls(BIBLE), 'New begins another').toHaveLength(1);
  });

  it('half made, and another tab of the app opened: it is under New when he comes back', async () => {
    await choose(); await App.go('library'); await App.go('reading-plans'); await go(NEW);
    expect(name()).toBe('With Anna');
    await go(START);
    expect(all()).toEqual([['With Anna', 'running', 4]]);
  });
});

describe('the last page of a day', () => {
  const dayPage = (run, day) => { ReadingPlanStore.replaceAll([run]); return render(<PlanDayPage place={{ kind: 'plan-end', runId: run.id, day }} active />); };

  it('“I have read them”, tapped by mistake on the last day of all, ends the plan, and Undo goes on with it', async () => {
    const run = two(-20), last = Array.from({ length: 10 }, (_, d) => d).reduce((r, d) => read(r, d, d - 20), run);
    dayPage(last, 10);
    await go(/have read/i);
    expect(plan().status).toBe('finished');
    await go(UNDO);
    expect([plan().status, plan().ticks]).toEqual(['running', last.ticks]);
  });

  it('is no blank page once its plan is deleted in another window: back where he came from, else to his plans', () => {
    for (const way of [true, false]) {
      const host = { leave: vi.fn(() => way), openPlans: vi.fn() }, asked = () => [host.leave.mock.calls.length, host.openPlans.mock.calls.length];
      setPlanHost(host); dayPage(two(), 0);
      expect(asked()).toEqual([0, 0]);
      act(() => { ReadingPlanStore.replaceAll([]); });
      expect(asked()).toEqual([1, way ? 0 : 1]);
      cleanup();
    }
  });

  it('an old day read again goes on to what is still to read, not to the next old day', async () => {
    dayPage(read(read(two(-2), 0, -2), 1, -1), 0);
    await go(/keep reading/i);
    expect(openReading).toHaveBeenCalledWith('two', 2, 'ruth:3');
  });
});

it('a page marked in a plan is marked under the key the page itself has', () => {
  const key = (col, id) => bookmarkOf({ kind: 'letter', col, id })?.hlKey;
  expect([key('holydays', 'the-holy-days'), key('wtlb1', 'devotion'), key('blessed', 'introduction'), key('two', 'the-wide-path')]).toEqual(['wtlb:the-holy-days', 'wtlb:devotion', 'wtlb:blessed-introduction', 'letter:the-wide-path']);
  expect([...HOLY_DAYS_LETTER_IDS].map((id) => key('holydays', id))).toEqual([...HOLY_DAYS_LETTER_IDS].map((id) => 'letter:' + id));
});

it('a plan finished in another window while its settings are open: nothing to save over it, and Back is the list', async () => {
  const run = two();
  await onPage(run); await go(CHANGE, PACE);
  act(() => { ReadingPlanStore.put({ ...run, ticks: Object.fromEntries(run.tracks.flatMap((t) => t.items).map((it) => [it.k, todayKey(NOW)])), status: 'finished', finished: todayKey(NOW) }); }); await ms();
  expect(controls(SAVE).concat(controls(DONE))).toEqual([]);
  await go(BACK);
  expect(controls(NEW)).toHaveLength(1);
});
