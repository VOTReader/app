/* lw-data-8: two windows of the app on one profile (the installed app and a browser tab, or two tabs).
   ─────────────────────────────────────────────────────────────────────
   Each "window" here is its OWN module graph (vi.resetModules, then import): its own StateStore, its own
   cached-store registry, its own usePersistedState, rendered with the real hook. Both read and write ONE
   shared in-memory IDB under the navigator.locks shim (vitest.setup.js), which is what two pages on one
   browser profile share. Reproduced in Chrome first (lanes/lw-data/out/walk/two-windows.mjs): a theme and
   text size set in one window came back at the old values after the other window, opened earlier, wrote.
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
/** @type {Record<string, Record<string, any>>} */
let idb;
/** @type {Array<{ unmount: () => void }>} */
let mounted;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The 8-value union, as useSavedState hands it to App. */
function union(over) {
  return {
    tabs: [{ screen: 'home' }], activeTabIdx: 0, theme: 'dark',
    lastReadChapters: {}, lastReadLetterMap: {}, activeReadKey: null,
    settings: { fontStyle: 'modern', fontScale: '1', lineHeight: 'normal' },
    readItems: { 'letter:a': 1 },
    ...over,
  };
}

/** One window: a fresh module graph over the shared IDB, StateStore loaded, the real hook rendered on what it read. */
async function openWindow(opts) {
  vi.resetModules();
  const { IDBAdapter } = await import('../stores/idb-adapter.js');
  vi.spyOn(IDBAdapter, 'get').mockImplementation((s, k) => Promise.resolve(clone(idb[s] && idb[s][String(k)])));
  vi.spyOn(IDBAdapter, 'put').mockImplementation((s, k, v) => { (idb[s] || (idb[s] = {}))[String(k)] = clone(v); return Promise.resolve(); });
  vi.spyOn(IDBAdapter, 'delete').mockImplementation((s, k) => { if (idb[s]) delete idb[s][String(k)]; return Promise.resolve(); });
  const { StateStore } = await import('../stores/state-store.js');
  const { usePersistedState } = await import('./use-persisted-state.js');
  await /** @type {any} */ (StateStore)._hydrate();
  expect(StateStore.getState()).toBe('loaded');
  let props = clone(StateStore.get());
  // viaSaved: boot as App does, through useSavedState (which takes a leave record this tab left on a reload).
  if (opts && opts.viaSaved) {
    const { useSavedState } = await import('./use-saved-state.js');
    const sv = renderHook(() => useSavedState());
    props = clone(sv.result.current);
    sv.unmount();
  }
  const view = renderHook((p) => usePersistedState(p), { initialProps: props });
  mounted.push(view);
  // This window's own bridges (the globals are shared here; in a browser each window has its own).
  const bridges = { flush: /** @type {any} */ (window).__flushPersistState, freeze: /** @type {any} */ (window).__freezePersistState };
  await StateStore.whenSaved();
  const w = {
    StateStore, bridges,
    /** A render with these fields changed (what a tap in this window does), then its write settled. */
    async change(over) {
      props = { ...props, ...over };
      act(() => { view.rerender(props); });
      await sleep(300);            // past the 250 ms debounce (a boot-critical change writes at once anyway)
      await StateStore.whenSaved();
    },
    /** A render with these fields changed, its write still pending (inside the debounce). */
    render(over) { props = { ...props, ...over }; act(() => { view.rerender(props); }); },
    get props() { return props; },
    close() { act(() => { view.unmount(); }); mounted.splice(mounted.indexOf(view), 1); },
  };
  return w;
}

const disk = () => idb['vot-state'].v;

beforeEach(() => {
  idb = { 'vot-state': { v: union() } };
  mounted = [];
  try { localStorage.clear(); } catch (_e) { /* none */ }
});
afterEach(() => {
  for (const v of mounted.splice(0)) { try { act(() => { v.unmount(); }); } catch (_e) { /* gone */ } }
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('two windows, real usePersistedState: a setting changed in one is not reverted by the other', () => {
  it('the reported case: theme + text size set in A survive B (opened before) writing a tab change', async () => {
    const A = await openWindow();
    const B = await openWindow();
    await A.change({ theme: 'light', settings: { ...A.props.settings, fontScale: '1.3' } });
    await B.change({ tabs: [{ screen: 'home' }, { screen: 'library' }], activeTabIdx: 1 });
    expect(disk().theme).toBe('light');
    expect(disk().settings.fontScale).toBe('1.3');
    // B changed its tabs, so B's strip is the one kept (whole, with its index).
    expect(disk().tabs).toHaveLength(2);
    expect(disk().activeTabIdx).toBe(1);
    // The boot copy the next cold start paints from follows the disk, not B's stale memory.
    expect(JSON.parse(localStorage.getItem('vot-state')).theme).toBe('light');
  });

  it('a later change in the other window still wins (last CHANGE, not last write)', async () => {
    const A = await openWindow();
    const B = await openWindow();
    await A.change({ theme: 'light' });
    await B.change({ theme: 'sepia' });
    await A.change({ activeReadKey: 'letter:b' });     // A writes again, its theme unchanged since its own last write
    expect(disk().theme).toBe('sepia');
    expect(disk().activeReadKey).toBe('letter:b');
  });

  it('settings merge key by key: one key set in each window, both kept', async () => {
    const A = await openWindow();
    const B = await openWindow();
    await A.change({ settings: { ...A.props.settings, fontScale: '1.6' } });
    await B.change({ settings: { ...B.props.settings, lineHeight: 'loose' } });
    expect(disk().settings).toMatchObject({ fontScale: '1.6', lineHeight: 'loose', fontStyle: 'modern' });
  });

  it("B's idle tabs never replace the strip A changed; a close with nothing new writes nothing", async () => {
    const A = await openWindow();
    const B = await openWindow();
    await A.change({ tabs: [{ screen: 'home' }, { screen: 'reader', chapterId: 'x' }], activeTabIdx: 1 });
    await B.change({ readItems: { ...B.props.readItems, 'letter:b': 1 } });
    B.close();
    await sleep(20);
    expect(disk().tabs).toEqual([{ screen: 'home' }, { screen: 'reader', chapterId: 'x' }]);
    expect(disk().activeTabIdx).toBe(1);
    expect(disk().readItems).toEqual({ 'letter:a': 1, 'letter:b': 1 });
  });

  it("B (stale) reloading leaves A's theme and text size alone, and keeps a change B made just before (the refuter)", async () => {
    const A = await openWindow();
    const B = await openWindow();
    await A.change({ theme: 'light', settings: { ...A.props.settings, fontScale: '1.3' } });
    // B: a reading option changed, still inside the debounce, then a reload (pagehide leaves the record).
    B.render({ settings: { ...B.props.settings, lineHeight: 'loose' } });
    act(() => { B.bridges.flush(undefined, { reload: true }); });
    await B.StateStore.whenSaved();
    B.close();
    const B2 = await openWindow({ viaSaved: true });
    await sleep(300);
    await B2.StateStore.whenSaved();
    expect(B2.props.theme).toBe('light');
    expect(B2.props.settings).toMatchObject({ fontScale: '1.3', lineHeight: 'loose' });
    expect(disk().theme).toBe('light');
    expect(disk().settings).toMatchObject({ fontScale: '1.3', lineHeight: 'loose' });
  });

  it('holds through a Replace restore in A: B (stale) writing afterwards keeps the restored settings and marks', async () => {
    const A = await openWindow();
    const B = await openWindow();
    const restored = union({ theme: 'light', settings: { fontStyle: 'classic', fontScale: '1.2', lineHeight: 'normal' }, readItems: { 'letter:r': 3 } });
    // SettingsScreen's order: flush, freeze, then the exact write.
    act(() => { A.bridges.flush(); A.bridges.freeze(true); });
    /** @type {any} */ (A.StateStore).replaceExact('set', restored);
    await A.StateStore.whenSaved();
    await B.change({ tabs: [{ screen: 'library' }], activeTabIdx: 0 });
    expect(disk().theme).toBe('light');
    expect(disk().settings).toEqual(restored.settings);
    expect(disk().readItems).toEqual({ 'letter:r': 3 });
    expect(disk().tabs).toEqual([{ screen: 'library' }]);
  });
});
