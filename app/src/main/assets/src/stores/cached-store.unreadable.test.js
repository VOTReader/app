// @ts-nocheck
/* data-3 (audit 11-23): a record whose chunk pieces are gone throws a DataError on every
   read. That store is not slow, it is unreadable: it says so (isUnreadable, storesUnreadable,
   StorageHealth.getStoresUnreadable for the banner), and a later good load clears it. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IDBAdapter } from './idb-adapter.js';
import { CachedStore, extendStore, _resetStoreRegistry, storesUnreadable } from './cached-store.js';
import { StorageHealth } from '../utils/storage-health.js';

/** The audit's scen3 record: a manifest whose two pieces were never written. */
const BROKEN = { __votChunks: 1, gen: 'auditgone', n: 2, len: 20000 };

beforeEach(async () => {
  globalThis.StorageHealth = StorageHealth;
  StorageHealth._resetForTests && StorageHealth._resetForTests();
  IDBAdapter._resetForTests();
  await new Promise((r) => { const q = indexedDB.deleteDatabase('votreader'); q.onsuccess = q.onerror = q.onblocked = () => r(); });
  _resetStoreRegistry();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); });

describe('data-3: an unreadable store says so', () => {
  it('REPRO: a manifest with no pieces leaves the store unreadable, named to StorageHealth', async () => {
    await IDBAdapter.put('vot-history', 'v', BROKEN);
    await expect(IDBAdapter.get('vot-history', 'v')).rejects.toMatchObject({ name: 'DataError' });
    const s = CachedStore('vot-history', [], { idb: true });
    s._backgroundRetryDelays = [];
    await s._hydrate();
    expect(s.getState()).toBe('degraded');
    expect(s.isUnreadable()).toBe(true);
    expect(storesUnreadable()).toEqual([s]);
    expect(StorageHealth.getStoresUnreadable()).toEqual(['vot-history']);
  });

  it('a slow or failing store that is not broken is not unreadable', async () => {
    vi.spyOn(IDBAdapter, 'get').mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
    const s = CachedStore('vot-notes', {}, { idb: true });
    s._backgroundRetryDelays = [];
    await s._hydrate();
    expect(s.getState()).toBe('degraded');
    expect(s.isUnreadable()).toBe(false);
    expect(storesUnreadable()).toEqual([]);
  });

  it('REFUTE: a store that timed out first and then reads as broken tells its subscribers (HydrationGate waits on them)', async () => {
    // A slow cold open: the 3 s hydration timeout fires first (degraded, subscribers told), and the
    // read rejects with a DataError only after it. HydrationGate stops waiting on a store only when it
    // hears from it, so without a second notify the safety pass (and the media sweep's verdict) never run.
    let reject;
    vi.spyOn(IDBAdapter, 'get').mockImplementation(() => new Promise((_res, rej) => { reject = rej; }));
    const s = CachedStore('vot-history', [], { idb: true, hydrationTimeoutMs: 5 });
    s._backgroundRetryDelays = [];
    const heard = vi.fn();
    s.subscribe(heard);
    const p = s._hydrate();
    await vi.waitFor(() => expect(s.getState()).toBe('degraded'));
    const before = heard.mock.calls.length;
    reject(Object.assign(new Error('pieces gone'), { name: 'DataError' }));
    await p;
    await new Promise((r) => setTimeout(r, 0));
    expect(s.isUnreadable()).toBe(true);
    expect(heard.mock.calls.length).toBeGreaterThan(before);
  });

  it('a retry that finally reads clears it', async () => {
    await IDBAdapter.put('vot-history', 'v', BROKEN);
    const s = CachedStore('vot-history', [], { idb: true });
    s._backgroundRetryDelays = [30];
    await s._hydrate();
    expect(s.isUnreadable()).toBe(true);
    await IDBAdapter.put('vot-history', 'v', [{ key: 'a', at: 1 }]);
    await vi.waitFor(() => expect(s.getState()).toBe('loaded'), { timeout: 2000 });
    expect(s.isUnreadable()).toBe(false);
    expect(StorageHealth.getStoresUnreadable()).toEqual([]);
  });
});

/* lw-data-7 (data-3, the safer half): a change made in a store that cannot be read was queued and shown, then gone at
   the next reload (the audit's journal entry: count 1, then 0). Now it is refused where it is made: nothing is queued,
   nothing appears that will vanish, and the reader is told in words which part cannot take changes. */
describe('data-3: a change to an unreadable store is refused, and said', () => {
  const listStore = (name) => extendStore(CachedStore(name, { list: [] }, { idb: true }), {
    add(item) { if (this._shouldDefer('add', item)) return; const d = this._load(); if (!d.list) d.list = []; d.list.push(item); this._save(); this._bump(); },
    count() { return (this._load().list || []).length; },
  });

  it('REPRO: an entry written to the broken journal is not queued, not shown, and the reader is told', async () => {
    await IDBAdapter.put('vot-journal', 'v', BROKEN);
    const s = listStore('vot-journal');
    s._backgroundRetryDelays = [];
    await s._hydrate();
    expect(s.isUnreadable()).toBe(true);
    const told = vi.spyOn(StorageHealth, 'noteUnreadableWrite');
    s.add({ id: 'e1' });
    expect(s._queue).toEqual([]);
    expect(s.count()).toBe(0);
    expect(told).toHaveBeenCalledWith('vot-journal');
  });

  it('the toast names the part, says the change was not saved, and opens Your data', async () => {
    StorageHealth.noteUnreadableWrite('vot-journal');
    const el = document.getElementById('vot-toast-unreadable');
    expect(el).toBeTruthy();
    expect(el.textContent).toContain('Not saved: this device cannot read your journal');
    expect(el.textContent).toContain('Open Your Data');
  });

  /* review 12-03 data #3: background writes (a listening position every few seconds, each chapter's history) are
     refused too; a toast every 8 s while listening interrupted TalkBack over and over. The banner already names it. */
  it('the toast comes once per part per session; later refusals are only logged', async () => {
    const at = vi.spyOn(Date, 'now').mockReturnValue(5_000_000);
    StorageHealth.noteUnreadableWrite('vot-history');
    const el = document.getElementById('vot-toast-unreadable');
    expect(el && el.textContent).toContain('your reading history');
    el.remove();
    at.mockReturnValue(5_000_000 + 60_000);
    StorageHealth.noteUnreadableWrite('vot-history');
    expect(document.getElementById('vot-toast-unreadable')).toBeNull();
    StorageHealth.noteUnreadableWrite('vot-audio-positions');                    // another part is told once too
    expect(document.getElementById('vot-toast-unreadable')).toBeTruthy();
    at.mockRestore();
  });

  it('review 12-03 data #5: a refused read tells StorageHealth the database did not open (a slow one does not)', async () => {
    const refusedOpen = vi.spyOn(StorageHealth, 'noteStoreOpenRefused');
    vi.spyOn(IDBAdapter, 'get').mockRejectedValue(Object.assign(new Error('x'), { name: 'UnknownError' }));
    const s = listStore('vot-notes');
    s._backgroundRetryDelays = [];
    await s._hydrate();
    expect(refusedOpen).toHaveBeenCalled();
  });

  it('a slow store that is not broken still keeps the change for when it loads', async () => {
    vi.spyOn(IDBAdapter, 'get').mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
    const s = listStore('vot-notes');
    s._backgroundRetryDelays = [];
    await s._hydrate();
    expect(s.getState()).toBe('degraded');
    s.add({ id: 'n1' });
    expect(s._queue.length).toBe(1);
    expect(s.count()).toBe(1);
  });

  it('once a good read brings the store back, changes save again', async () => {
    await IDBAdapter.put('vot-journal', 'v', BROKEN);
    const s = listStore('vot-journal');
    s._backgroundRetryDelays = [30];
    await s._hydrate();
    s.add({ id: 'lost' });
    await IDBAdapter.put('vot-journal', 'v', { list: [{ id: 'old' }] });
    await vi.waitFor(() => expect(s.getState()).toBe('loaded'), { timeout: 2000 });
    s.add({ id: 'e2' });
    expect(s.count()).toBe(2);
    expect(s._load().list.map((e) => e.id)).toEqual(['old', 'e2']);
  });
});
