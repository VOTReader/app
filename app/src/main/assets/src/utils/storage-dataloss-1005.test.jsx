// @ts-nocheck
/* datasafe 2026-10-05 — the slow-cold-start wipe.
   ────────────────────────────────────────────────
   Corbin: "My phone keeps losing VOTReader data." A vot-state hydration slower
   than the 3 s timeout settled 'degraded', App rendered on defaults, the store
   then loaded the real record (and made it the merge base), and the next
   ordinary write carried the defaults: every read mark, last-read place,
   setting and tab gone. storage-backup-3.repro.test.js stopped at the recovery
   and never ran that next write; these tests run it, against fake-indexeddb. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, render, act, cleanup, fireEvent } from '@testing-library/react';
import { StateStore } from '../stores/state-store.js';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { CachedStore, _resetStoreRegistry } from '../stores/cached-store.js';
import { mergeStateStore, allowProgressClear, _resetProgressClearForTests } from '../stores/store-merge.js';
import { usePersistedState, RESUME_STATE_KEY } from '../hooks/use-persisted-state.js';
import { useSavedState } from '../hooks/use-saved-state.js';
import { HydrationGate, REMOUNT_COALESCE_MS } from '../components/HydrationGate.jsx';
import { TYPING_RECHECK_MS, TYPING_IDLE_MS } from './update-hold.js';
import { DiagnosticLog, PERSIST_KEY } from './diagnostic-log.js';
import { holdUpdateReload, _resetForTests as _resetUpdateHolds } from './update-hold.js';

const marks = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['bible:john:' + (i + 1), 1]));

const REAL = {
  theme: 'light',
  settings: { translation: 'kjv', fontStyle: 'classic', fontScale: '1.2' },
  tabs: [{ id: 't1', screen: 'bible-ch', bookId: 'john', chapterNum: 3 }],
  activeTabIdx: 0,
  activeReadKey: null,
  readItems: { ...marks(12), 'vot1:chosen-by-god': 2 },
  lastReadChapters: { john: 3 },
  lastReadLetterMap: { vot1: 'chosen-by-god' },
};

const DEFAULTS = {
  theme: 'dark',
  settings: { fontStyle: 'modern', fontScale: '1.0' },
  tabs: [{ id: 'd1', screen: 'home' }],
  activeTabIdx: 0,
  activeReadKey: null,
  readItems: {},
  lastReadChapters: {},
  lastReadLetterMap: {},
};

/** Make the next vot-state read slow: it answers only when released. */
function slowFirstStateRead() {
  const realGet = IDBAdapter.get.bind(IDBAdapter);
  let release;
  const gate = new Promise((r) => { release = r; });
  let first = true;
  vi.spyOn(IDBAdapter, 'get').mockImplementation((store, key) => {
    if (store === 'vot-state' && key === 'v' && first) {
      first = false;
      return gate.then(() => realGet(store, key));
    }
    return realGet(store, key);
  });
  return { release: () => release(), realGet };
}

async function settle(ms = 0) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  localStorage.clear();
  sessionStorage.clear();
  DiagnosticLog.clear();
  _resetProgressClearForTests();
  IDBAdapter._resetForTests();
  StateStore._resetForTests();
  await IDBAdapter.put('vot-state', 'v', REAL);   // last session's real record
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  StateStore._resetForTests();
  IDBAdapter._resetForTests();
});

describe('a mount that began before vot-state loaded writes nothing', () => {
  it('keeps every read mark, setting and tab through recovery and the next write', async () => {
    const { release, realGet } = slowFirstStateRead();
    const hydration = StateStore._hydrate();
    await settle(3000);
    await hydration;
    expect(StateStore.getState()).toBe('degraded');

    // App mounts on the degraded store: its union is the hook defaults.
    const { rerender, unmount } = renderHook((u) => usePersistedState(u), { initialProps: DEFAULTS });
    expect(StateStore._queue).toHaveLength(0);

    release();                                     // the slow read lands
    await settle(10);
    expect(StateStore.getState()).toBe('loaded');

    // The reader taps something: a new union, still built from defaults.
    rerender({ ...DEFAULTS, tabs: [{ id: 'd1', screen: 'volumes-home' }] });
    await settle(300);
    await StateStore.whenSaved();
    window.dispatchEvent(new Event('pagehide'));   // the leave record path
    unmount();                                     // the unmount flush path
    await settle(10);
    await StateStore.whenSaved();

    const disk = await realGet('vot-state', 'v');
    expect(disk.readItems).toEqual(REAL.readItems);
    expect(disk.lastReadChapters).toEqual(REAL.lastReadChapters);
    expect(disk.lastReadLetterMap).toEqual(REAL.lastReadLetterMap);
    expect(disk.theme).toBe('light');
    expect(disk.settings).toEqual(REAL.settings);
    expect(disk.tabs).toEqual(REAL.tabs);
    expect(sessionStorage.getItem(RESUME_STATE_KEY)).toBeNull();
  });

  it('a mount over a loaded store still writes as before', async () => {
    const realGet = IDBAdapter.get.bind(IDBAdapter);
    StateStore._resetForTests({ forceLoaded: true });
    StateStore._cache = { ...REAL };
    StateStore._base = { ...REAL };
    const { rerender } = renderHook((u) => usePersistedState(u), { initialProps: REAL });
    rerender({ ...REAL, tabs: [{ id: 't1', screen: 'volumes-home' }] });
    await settle(300);
    await StateStore.whenSaved();
    const disk = await realGet('vot-state', 'v');
    expect(disk.tabs).toEqual([{ id: 't1', screen: 'volumes-home' }]);
    expect(disk.readItems).toEqual(REAL.readItems);
  });

  it('a store that never loads: nothing is written all session', async () => {
    slowFirstStateRead();                         // never released: this read never answers
    const delays = StateStore._backgroundRetryDelays;
    StateStore._backgroundRetryDelays = [];
    const hydration = StateStore._hydrate();
    await settle(3000);
    await hydration;
    const put = vi.spyOn(IDBAdapter, 'put');
    const { rerender, unmount } = renderHook((u) => usePersistedState(u), { initialProps: DEFAULTS });
    rerender({ ...DEFAULTS, theme: 'light' });
    await settle(300);
    window.dispatchEvent(new Event('pagehide'));
    unmount();
    expect(put).not.toHaveBeenCalled();
    expect(StateStore._queue).toHaveLength(0);
    StateStore._backgroundRetryDelays = delays;
  });

  it('useSavedState leaves the leave record for the remount when the store is not loaded', async () => {
    sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: { ...REAL, tabs: [{ id: 't9', screen: 'volumes-home' }] }, base: null }));
    slowFirstStateRead();
    const hydration = StateStore._hydrate();
    await settle(3000);
    await hydration;
    expect(StateStore.getState()).toBe('degraded');
    renderHook(() => useSavedState());
    expect(sessionStorage.getItem(RESUME_STATE_KEY)).not.toBeNull();
  });
});

describe('the progress-wipe guard in mergeStateStore', () => {
  it('keeps the disk ledger when a write would empty it with no clear armed', () => {
    const out = mergeStateStore(REAL, DEFAULTS, REAL);
    expect(out.readItems).toEqual(REAL.readItems);
    expect(out.lastReadChapters).toEqual(REAL.lastReadChapters);
    expect(out.lastReadLetterMap).toEqual(REAL.lastReadLetterMap);
    expect(DiagnosticLog.entries().some((e) => e.tag === 'state-guard')).toBe(true);
  });

  it('lets a deliberate clear empty it', () => {
    allowProgressClear();
    const out = mergeStateStore(REAL, { ...REAL, readItems: {} }, REAL);
    expect(out.readItems).toEqual({});
  });

  it('the clear token expires', () => {
    allowProgressClear();
    vi.advanceTimersByTime(61000);
    const out = mergeStateStore(REAL, { ...REAL, readItems: {} }, REAL);
    expect(out.readItems).toEqual(REAL.readItems);
  });

  it('a tab whose base never had the marks (a sibling imported them) is not refused', () => {
    const fresh = { ...DEFAULTS, tabs: [{ id: 'x', screen: 'volumes-home' }] };
    const out = mergeStateStore(DEFAULTS, fresh, REAL);
    expect(out.readItems).toEqual(REAL.readItems);       // the 3-way merge keeps the sibling's adds
    expect(out.tabs).toEqual(fresh.tabs);                // and this tab's session fields win as usual
    expect(DiagnosticLog.entries().some((e) => e.tag === 'state-guard')).toBe(false);
  });

  it('when it fires it keeps the ledger only; session fields merge as usual', () => {
    const out = mergeStateStore(REAL, { ...REAL, readItems: {}, tabs: [{ id: 'y', screen: 'home' }] }, REAL);
    expect(out.readItems).toEqual(REAL.readItems);
    expect(out.tabs).toEqual([{ id: 'y', screen: 'home' }]);
  });

  it('the leave-record merge (noGuard) honours a clear the leaving page armed', () => {
    const out = mergeStateStore(REAL, { ...REAL, readItems: {} }, REAL, { noGuard: true });
    expect(out.readItems).toEqual({});
  });

  it('a small ledger merges as before (unmarking the last few reads works)', () => {
    const small = { ...REAL, readItems: { a: 1, b: 1 } };
    const out = mergeStateStore(small, { ...small, readItems: {} }, small);
    expect(out.readItems).toEqual({});
  });
});

describe('HydrationGate remounts App when a late store loads', () => {
  beforeEach(() => { _resetStoreRegistry(); });

  it('remounts once, after the slow store loads', async () => {
    const realGet = IDBAdapter.get.bind(IDBAdapter);
    let release;
    const gate = new Promise((r) => { release = r; });
    vi.spyOn(IDBAdapter, 'get').mockImplementation((store, key) => (store === 'vot-test-late' ? gate.then(() => ['real']) : realGet(store, key)));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const late = CachedStore('vot-test-late', [], { idb: true });
    late._backgroundRetryDelays = [];
    let mounts = 0;
    function Child() {
      React.useEffect(() => { mounts += 1; }, []);
      return <div>{JSON.stringify(late._load())}</div>;
    }
    const { container } = render(<HydrationGate><Child /></HydrationGate>);
    await settle(3000);
    await settle(10);
    expect(mounts).toBe(1);
    expect(container.textContent).toBe('[]');
    release();
    await settle(10);
    await settle(REMOUNT_COALESCE_MS + 10);
    expect(mounts).toBe(2);
    expect(container.textContent).toBe('["real"]');
    await settle(5000);
    expect(mounts).toBe(2);
  });

  // ds5 s01.5: the remount threw away whatever the reader was typing in component state.
  it('waits while the reader is typing in a field, then remounts once they leave it', async () => {
    const realGet = IDBAdapter.get.bind(IDBAdapter);
    let release;
    const gate = new Promise((r) => { release = r; });
    vi.spyOn(IDBAdapter, 'get').mockImplementation((store, key) => (store === 'vot-test-late2' ? gate.then(() => ['real']) : realGet(store, key)));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const late = CachedStore('vot-test-late2', [], { idb: true });
    late._backgroundRetryDelays = [];
    let mounts = 0;
    function Child() {
      React.useEffect(() => { mounts += 1; }, []);
      return <textarea data-testid="draft" />;
    }
    const { getByTestId } = render(<HydrationGate><Child /></HydrationGate>);
    await settle(3000);
    await settle(10);
    expect(mounts).toBe(1);
    getByTestId('draft').focus();
    fireEvent.input(getByTestId('draft'), { target: { value: 'a thought' } });
    release();
    await settle(10);
    await settle(REMOUNT_COALESCE_MS + 10);
    await settle(TYPING_RECHECK_MS * 3);
    expect(mounts).toBe(1);                    // still typing: the draft's component stays
    for (let i = 0; i < 8; i++) {              // refuter b34-r2: typing on for minutes keeps it
      fireEvent.input(getByTestId('draft'), { target: { value: 'a thought ' + i } });
      await settle(TYPING_IDLE_MS - 5000);
    }
    expect(mounts).toBe(1);
    getByTestId('draft').blur();
    await settle(TYPING_RECHECK_MS + 10);
    expect(mounts).toBe(2);
  });

  // id-datasafe 80: a reader who pauses over 30 s in an open note or entry lost the draft.
  it('waits while a note or entry is open, typing or not, and remounts once it closes', async () => {
    const realGet = IDBAdapter.get.bind(IDBAdapter);
    let release;
    const gate = new Promise((r) => { release = r; });
    vi.spyOn(IDBAdapter, 'get').mockImplementation((store, key) => (store === 'vot-test-late4' ? gate.then(() => ['real']) : realGet(store, key)));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    _resetUpdateHolds();
    const late = CachedStore('vot-test-late4', [], { idb: true });
    late._backgroundRetryDelays = [];
    let mounts = 0;
    function Child() {
      React.useEffect(() => { mounts += 1; }, []);
      return <textarea data-testid="draft" />;
    }
    const { getByTestId } = render(<HydrationGate><Child /></HydrationGate>);
    await settle(3000);
    await settle(10);
    expect(mounts).toBe(1);
    const releaseEntry = holdUpdateReload('journal', { remountOnly: true });
    getByTestId('draft').focus();
    fireEvent.input(getByTestId('draft'), { target: { value: 'a thought' } });
    release();
    await settle(10);
    await settle(REMOUNT_COALESCE_MS + 10);
    await settle(TYPING_IDLE_MS + 5000);         // paused over a thought: the typing hold is gone
    expect(mounts).toBe(1);
    getByTestId('draft').blur();
    await settle(TYPING_RECHECK_MS * 3);
    expect(mounts).toBe(1);                      // the entry is still open
    releaseEntry();
    await settle(TYPING_RECHECK_MS + 10);
    expect(mounts).toBe(2);
  });

  // Refuter b34-r1: an autofocus field nobody types in, or endless typing, must not hold it all session.
  it('a focused field nobody typed in holds nothing', async () => {
    const realGet = IDBAdapter.get.bind(IDBAdapter);
    let release;
    const gate = new Promise((r) => { release = r; });
    vi.spyOn(IDBAdapter, 'get').mockImplementation((store, key) => (store === 'vot-test-late3' ? gate.then(() => ['real']) : realGet(store, key)));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const late = CachedStore('vot-test-late3', [], { idb: true });
    late._backgroundRetryDelays = [];
    let mounts = 0;
    function Child() {
      React.useEffect(() => { mounts += 1; }, []);
      return <textarea data-testid="draft" />;
    }
    const { getByTestId } = render(<HydrationGate><Child /></HydrationGate>);
    await settle(3000);
    await settle(TYPING_IDLE_MS + 10);      // whatever was typed before is long idle
    getByTestId('draft').focus();           // autofocus, no typing
    release();
    await settle(10);
    await settle(REMOUNT_COALESCE_MS + 10);
    expect(mounts).toBe(2);
  });
});

describe('storage-health warnings survive a reload', () => {
  it('persists hydration / state-guard warnings to a capped ring and not ordinary ones', () => {
    DiagnosticLog.warn('hydration', 'vot-state degraded');
    DiagnosticLog.warn('render', 'not kept');
    for (let i = 0; i < 60; i++) DiagnosticLog.warn('state-guard', 'n' + i);
    const ring = JSON.parse(localStorage.getItem(PERSIST_KEY));
    expect(ring).toHaveLength(50);
    expect(ring.every((e) => e.tag !== 'render')).toBe(true);
    expect(ring[49].msg).toBe('n59');
    expect(DiagnosticLog.persisted()).toHaveLength(50);
  });
});
