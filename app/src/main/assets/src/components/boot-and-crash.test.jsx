// @ts-nocheck -- the real gate and boundary, the real stores
/* The app opens whatever became of its data, brings back by itself what it can, and one thing that crashes takes nothing else with it. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { HydrationGate } from './HydrationGate.jsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { RouteSlot } from './RouteSlot.jsx';
import { AppShellSheets } from '../ui/components/AppShellSheets.jsx';
import { StorageHealthBanner } from '../ui/components/StorageHealthBanner.jsx';
import { AppShellOverlays } from '../ui/components/AppShellOverlays.jsx';
import { CachedStore, LS_CLEANUP_DONE_KEY, _resetStoreRegistry } from '../stores/cached-store.js';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { JournalStore } from '../stores/journal-store.js';
import { DataSafety } from '../utils/data-safety.js';
import { StorageHealth } from '../utils/storage-health.js';
import { tap, controls, memoryDisk } from '../ui/test-utils.js';

const RELOAD = /^reload/i, READ_TAB = /read tab/i, FEEDBACK = /feedback/i, RESTORE = /^restore/i, KEEP = /^keep/i;
const ms = (n) => act(async () => { await vi.advanceTimersByTimeAsync(n); });
const there = (word) => document.body.textContent.includes(word);
const ours = (e) => { if (/^on purpose/.test(e.error?.message)) e.preventDefault(); };   // jsdom prints what a render throws
let fails;
const Maybe = ({ name }) => { if (fails.has(name)) throw new Error('on purpose: ' + name); return <p>{name}</p>; };
const Nothing = () => null;
const G = {
  ErrorBoundary, PlatformBridge: { isAndroid: false }, showToast: vi.fn(),
  SelectionToolbar: () => <Maybe name="toolbar" />, NoteSheet: () => <Maybe name="note sheet" />, BookmarkPopover: () => <Maybe name="bookmark sheet" />,
  AnnotationActionChip: Nothing, LinkSidebar: Nothing, LinkPicker: Nothing, NotebookPickerSheet: Nothing, MultiNotePopover: Nothing, BookmarkCreateSheet: Nothing,
  StorageHealthBanner: () => <Maybe name="storage banner" />, TourOverlay: () => <Maybe name="tour" />, Safari7DayModal: Nothing, IosPwaWelcomeCard: Nothing,
};

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk(); vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.clear(); sessionStorage.clear(); _resetStoreRegistry(); fails = new Set();
  Object.assign(globalThis, G); window.addEventListener('error', ours);
});
afterEach(() => { cleanup(); vi.useRealTimers(); _resetStoreRegistry(); window.removeEventListener('error', ours); for (const k of Object.keys(G)) delete globalThis[k]; });

describe('the start', () => {
  const store = () => { const s = CachedStore('vot-history', [], { idb: true }); s._backgroundRetryDelays = []; return s; };
  const start = () => render(<HydrationGate><p>the app</p></HydrationGate>);
  beforeEach(() => { vi.spyOn(DataSafety, 'run').mockResolvedValue('made'); });

  it.each([
    ['all is well', () => {}],
    ['the phone’s database gives an error', () => { IDBAdapter.get.mockRejectedValue(new Error('no')); IDBAdapter.put.mockRejectedValue(new Error('no')); }],
    ['the phone’s database never answers', () => { IDBAdapter.get.mockReturnValue(new Promise(() => {})); localStorage.setItem(LS_CLEANUP_DONE_KEY, '1'); }],
    ['a journal from long ago cannot be put in order', () => { vi.spyOn(JournalStore, 'rekeyMarks').mockImplementation(() => { throw new Error('no'); }); }],
  ])('opens the app: %s', async (_how, ails) => {
    ails(); store(); start();
    await ms(3500);
    expect(there('the app')).toBe(true);
  });

  it('a list that broke on the disk is brought back before the app is there, and that holds it up five seconds at most', async () => {
    const bring = vi.spyOn(DataSafety, 'bringBack').mockReturnValue(new Promise(() => {}));
    IDBAdapter.get.mockRejectedValue(Object.assign(new Error('0 of 2 pieces'), { name: 'DataError' }));
    store(); start();
    await ms(4900);
    expect([bring.mock.calls.length, there('the app')]).toEqual([1, false]);
    await ms(200);
    expect(there('the app')).toBe(true);
  });

  it.each([['where the phone was cleared, at once', true, 1], ['else once he has settled in', false, 0]])('looks to his data and its copies by itself: %s', async (_when, cleared, at) => {
    vi.spyOn(DataSafety, 'freshDatabase').mockReturnValue(cleared);
    start();
    await ms(50); await ms(50);
    expect(DataSafety.run).toHaveBeenCalledTimes(at);
    await ms(10000);
    expect(DataSafety.run).toHaveBeenCalledTimes(1);
  });
});

it('data that looks lost is offered back, once more where that failed, and not while the phone saves nothing', async () => {
  Object.assign(globalThis, { StorageHealth, DataSafety, formatBytes: String });
  const back = vi.spyOn(DataSafety, 'restoreMissing').mockRejectedValueOnce(new Error('no')).mockResolvedValue(true), keep = vi.spyOn(DataSafety, 'acceptCurrent').mockResolvedValue('made');
  StorageHealth._resetForTests({ platform: 'chrome', storageApi: { estimate: async () => ({ quota: 1e9, usage: 1e8 }), persisted: async () => true } });
  act(() => { StorageHealth.setDataMissing({ name: 'a copy', at: 1, then: { notes: 6 }, now: { notes: 0 } }); });
  render(<StorageHealthBanner />);
  tap(RESTORE); await ms(1); tap(RESTORE); await ms(1);
  expect([back.mock.calls.length, keep.mock.calls.length]).toEqual([2, 0]);
  tap(KEEP); await ms(1);
  expect([back.mock.calls.length, keep.mock.calls.length]).toEqual([2, 1]);
  act(() => { StorageHealth.onWriteFailure(new Error('closed'), 'vot-notes'); });
  expect([controls(RESTORE).length, document.body.textContent.length > 20]).toEqual([0, true]);
  cleanup(); StorageHealth._resetForTests(); for (const k of ['StorageHealth', 'DataSafety', 'formatBytes']) delete globalThis[k];
});

describe('a crash', () => {
  const crash = () => { fails.add('page'); cleanup(); render(<ErrorBoundary><Maybe name="page" /></ErrorBoundary>); };
  const noop = () => {}, WHAT = ['annChip', 'linkRefineRequest', 'noteSheetTarget', 'notebookPickerTarget', 'multiNotePayload', 'bookmarkPopoverPayload', 'bookmarkCreatePending', 'lastLinkCreated'];
  let open;
  function Sheets() {
    const [on, set] = React.useState({});
    open = (what) => act(() => set((o) => ({ ...o, [what]: { id: 'x', groupId: 'x' } })));
    const mine = Object.fromEntries(WHAT.flatMap((w) => [[w, on[w] ?? null], ['set' + w[0].toUpperCase() + w.slice(1), (v) => set((o) => ({ ...o, [w]: v }))]]));
    return <AppShellSheets {...mine} openLinkPicker={noop} openNoteSheet={noop} closeNoteSheet={noop} closeLinkSidebar={noop} closeLinkPicker={noop} navigateToLink={noop} linkPickerOnPickRef={{ current: null }} />;
  }

  it('a page that crashes again and again has a way out: the Read tab, or telling us, and neither opens that page again', () => {
    crash();
    expect([controls(RELOAD).length, controls(READ_TAB).length]).toEqual([1, 0]);
    for (const [out, flag] of [[READ_TAB, '1'], [FEEDBACK, 'write']]) {
      history.replaceState(null, '', '/app/john-3');
      crash(); tap(out);
      expect([sessionStorage.getItem('vot-crash-recover'), location.pathname]).toEqual([flag, '/app/']);
    }
    history.replaceState(null, '', '/app/john-3');
    crash(); tap(RELOAD);
    expect(location.pathname).toBe('/app/john-3');
  });

  it('a page that cannot even be begun leaves the rest of the app standing', () => {
    render(<ErrorBoundary fallback={null}><p>the tab bar</p><ErrorBoundary><RouteSlot route={() => { throw new Error('on purpose: route'); }} /></ErrorBoundary></ErrorBoundary>);
    expect([there('the tab bar'), controls(RELOAD).length]).toEqual([true, 1]);
  });

  it('a sheet that crashes closes alone, and opens again; one that always does is left alone after the third time', () => {
    render(<Sheets />); fails.add('note sheet');
    open('noteSheetTarget');
    expect([there('toolbar'), there('note sheet')]).toEqual([true, false]);
    open('bookmarkPopoverPayload');
    expect(there('bookmark sheet')).toBe(true);
    fails.clear(); open('noteSheetTarget');
    expect(there('note sheet')).toBe(true);
    cleanup(); render(<Sheets />); fails.add('note sheet');
    for (let i = 0; i < 3; i++) open('noteSheetTarget');
    expect([there('toolbar'), controls(RELOAD)]).toEqual([false, []]);
  });

  it('a notice that crashes is gone for that screen only', () => {
    const at = (screen) => <AppShellOverlays screen={screen} setScreen={noop} />;
    fails.add('tour');
    const { rerender } = render(at('home'));
    expect(there('storage banner')).toBe(false);
    fails.clear(); rerender(at('library'));
    expect(there('storage banner')).toBe(true);
  });
});
