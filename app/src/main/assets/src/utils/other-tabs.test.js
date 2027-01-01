// @ts-nocheck
/* W8 (sweep 2026-10-13): other open tabs undid Clear All and Import.
   Tab A clears everything (deletes 'votreader') or imports a backup (writes into it); tab B,
   still open on the old library, saved its history, reading stats, streak or audio positions
   next - a whole-value put that recreated the deleted database or wrote the old copy over
   the import. And a tab left on an old build after a newer one upgraded the database said
   "storage is full" on every edit. Here tab B is this page (the real IDBAdapter + a real
   store on fake-indexeddb); tab A is a raw connection plus a channel of its own. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { CachedStore, _resetStoreRegistry, setStoreWriteFence } from '../stores/cached-store.js';
import { mergeArrayStore } from '../stores/store-merge.js';
import { StorageHealth } from './storage-health.js';
import { watchOtherTabs, announceLibraryChange, heldByOtherTab, _resetOtherTabsForTests } from './other-tabs.js';
import { BACKUP_LOCK } from './backup-lock.js';
import { RESTORE_INFLIGHT_KEY, newRestoreMarker } from './restore-marker.js';

/** An in-memory BroadcastChannel: a message reaches every OTHER channel of the same name, a task later. */
const bus = new Set();
class FakeChannel {
  constructor(name) { this.name = name; this.listeners = new Set(); this.onmessage = null; bus.add(this); }
  postMessage(data) {
    for (const ch of bus) {
      if (ch === this || ch.name !== this.name) continue;
      const ev = { data: structuredClone(data) };
      setTimeout(() => { if (ch.onmessage) ch.onmessage(ev); for (const fn of ch.listeners) fn(ev); }, 0);
    }
  }
  addEventListener(type, fn) { if (type === 'message') this.listeners.add(fn); }
  removeEventListener(type, fn) { this.listeners.delete(fn); }
  close() { bus.delete(this); }
}

const tick = () => new Promise((r) => setTimeout(r, 5));
const deleteDb = () => new Promise((r) => { const q = indexedDB.deleteDatabase('votreader'); q.onsuccess = q.onerror = q.onblocked = () => r(); });

/** Tab A's own connection to the database (what another tab's import writes through). */
function tabADb(version = IDBAdapter.DB_VERSION) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('votreader', version);
    r.onupgradeneeded = () => { for (const n of IDBAdapter.STORE_NAMES) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function tabAWrites(store, value) {
  const db = await tabADb();
  await new Promise((resolve, reject) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(value, 'v'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  db.close();
}
async function onDisk(store) {
  const db = await tabADb();
  const v = await new Promise((resolve, reject) => { const g = db.transaction(store).objectStore(store).get('v'); g.onsuccess = () => resolve(g.result); g.onerror = () => reject(g.error); });
  db.close();
  return v;
}

const ids = (list) => (list || []).map((h) => h.id);
let history;
let other;
/** Tab B's own edit: a history row, saved the way every whole-value store saves. */
function tabBSaves(id) { history._load().push({ id }); history._save(); }

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  _resetOtherTabsForTests();
  IDBAdapter._resetForTests();
  await deleteDb();
  _resetStoreRegistry();
  StorageHealth._resetForTests();
  await StorageHealth.assess();
  await IDBAdapter.put('vot-history', 'v', [{ id: 'h1' }, { id: 'h2' }]);
  history = CachedStore('vot-history', [], { idb: true });
  await history._hydrate();
  other = new FakeChannel('votreader-library');
  watchOtherTabs();
  await tick();                             // its question to the tabs already open has gone by
});

afterEach(async () => {
  _resetOtherTabsForTests();
  other.close();
  setStoreWriteFence(false);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('W8: another tab cleared everything (the database was deleted under this one)', () => {
  it('this tab\'s next save does not bring the old library back, and it asks for a reload', async () => {
    await deleteDb();                         // tab A's Clear All: this page's connection gets versionchange and closes
    tabBSaves('h3');
    await history.whenSaved().catch(() => {});
    await tick();
    expect(await onDisk('vot-history'), 'the wipe stays a wipe').toBeUndefined();
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changed');
  });

  it('CONTROL: this tab\'s own Clear All (it announces, then fences, then deletes) is not another tab\'s, and a failed one keeps saving', async () => {
    announceLibraryChange('changing');
    setStoreWriteFence(true);
    await deleteDb();
    expect(StorageHealth.getReport().libraryElsewhere).toBeFalsy();
    setStoreWriteFence(false);                // the wipe "failed": no reload, this session goes on
    announceLibraryChange('unchanged');
    tabBSaves('h3');
    await history.whenSaved();
    expect(ids(await onDisk('vot-history'))).toEqual(['h1', 'h2', 'h3']);
  });
});

describe('W8: another tab imported a backup (or restored a snapshot) into the same database', () => {
  it('from its start this tab writes nothing over it, and after it this tab asks for a reload', async () => {
    other.postMessage({ kind: 'changing', from: 'tab-a' });
    await tick();
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changing');
    await tabAWrites('vot-history', [{ id: 'imported' }]);
    tabBSaves('h3');                          // a background tab's save during the import...
    await tick();
    other.postMessage({ kind: 'changed', from: 'tab-a' });
    await tick();
    tabBSaves('h4');                          // ...and after it
    await tick();
    expect(ids(await onDisk('vot-history'))).toEqual(['imported']);
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changed');
  });

  it('an import the other tab did not finish (refused, failed, cancelled) lifts the hold and saves what was edited meanwhile', async () => {
    other.postMessage({ kind: 'changing', from: 'tab-a' });
    await tick();
    tabBSaves('h3');
    await tick();
    expect(ids(await onDisk('vot-history'))).toEqual(['h1', 'h2']);
    other.postMessage({ kind: 'unchanged', from: 'tab-a' });
    await tick();
    await history.whenSaved();
    expect(ids(await onDisk('vot-history'))).toEqual(['h1', 'h2', 'h3']);
    expect(StorageHealth.getReport().libraryElsewhere).toBeFalsy();
  });

  it('this page\'s own announcement never holds this page, even from a second copy of the module', async () => {
    const got = [];
    other.addEventListener('message', (e) => got.push(e.data));
    announceLibraryChange('changing');
    await tick();
    expect(got).toEqual([{ kind: 'changing', from: expect.any(String), op: expect.any(String) }]);
    expect(StorageHealth.getReport().libraryElsewhere).toBeFalsy();
    other.postMessage({ kind: 'changing', from: got[0].from });   // a copy bundled twice speaks with this page's id
    await tick();
    expect(StorageHealth.getReport().libraryElsewhere).toBeFalsy();
    tabBSaves('h3');
    await history.whenSaved();
    expect(ids(await onDisk('vot-history'))).toEqual(['h1', 'h2', 'h3']);
  });
});

describe('a link (a mark, a note, a bookmark) made in another window', () => {
  it('shows here at once beside one this window has not saved yet, or when it is looked at again and no note is being written in it; this one tells of its own', async () => {
    const links = CachedStore('vot-links', [], { idb: true, crossTabMerge: mergeArrayStore });
    await links._hydrate();
    await links.whenSaved();
    await tick();
    const said = [], shown = vi.fn(), put = vi.spyOn(IDBAdapter, 'put'), sight = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    other.onmessage = (e) => said.push(e.data.op);
    links.subscribe(shown);
    links._load().push({ id: 'mine', created: 1 });
    const otherSaves = async (list) => { await tabAWrites('vot-links', list); other.postMessage({ kind: 'saved', from: 'tab-a', op: 'vot-links' }); await tick(); await tick(); };
    await otherSaves([{ id: 'l1', created: 2 }]);
    expect(ids(links._load())).toEqual(['mine', 'l1']);
    sight.mockReturnValue('hidden');
    await otherSaves([{ id: 'l2', created: 3 }]);
    expect(ids(links._load())).toEqual(['mine', 'l1']);
    sight.mockReturnValue('visible');
    const sheet = document.body.appendChild(document.createElement('textarea'));
    const back = async () => { document.dispatchEvent(new Event('visibilitychange')); await tick(); await tick(); return ids(links._load()); };
    expect(await back()).toEqual(['mine', 'l1']);
    sheet.remove();
    expect(await back()).toEqual(['mine', 'l2']);
    expect(shown).toHaveBeenCalledTimes(2);
    expect(put).not.toHaveBeenCalled();
    links._save();
    await links.whenSaved();
    await tick();
    expect(said).toEqual(['vot-links']);
    expect(ids(await onDisk('vot-links'))).toEqual(['mine', 'l2']);
  });
});

describe('W8: a newer build upgraded the database while this (older) tab was open', () => {
  it('says "newer version", not "storage is full", and writes nothing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const newer = await tabADb(IDBAdapter.DB_VERSION + 1);    // this page's connection gets versionchange and closes
    tabBSaves('h3');
    await history.whenSaved().catch(() => {});
    await tick();
    const r = StorageHealth.getReport();
    expect(r.versionTooNew).toBe(true);
    expect(r.writeFailedThisSession, 'no "storage is full" banner').toBe(false);
    expect(r.libraryElsewhere).toBeFalsy();
    newer.close();
  });
});

/* W8 self-review (2026-10-13): three tabs, or two tabs both starting a backup operation. The backup
   Web Lock lets only one import or Clear All run, but every tab that STARTS one announces first. */
describe('W8: more than one tab announcing', () => {
  it('one tab\'s cancelled import does not lift the hold another tab\'s import still needs', async () => {
    const c = new FakeChannel('votreader-library');
    other.postMessage({ kind: 'changing', from: 'tab-a' });
    c.postMessage({ kind: 'changing', from: 'tab-c' });      // tab C tries one too; the lock refuses it
    await tick();
    c.postMessage({ kind: 'unchanged', from: 'tab-c' });
    await tick();
    tabBSaves('h3');
    await tick();
    expect(ids(await onDisk('vot-history')), 'tab A is still importing').toEqual(['h1', 'h2']);
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changing');
    other.postMessage({ kind: 'unchanged', from: 'tab-a' });
    await tick();
    await history.whenSaved();
    expect(ids(await onDisk('vot-history'))).toEqual(['h1', 'h2', 'h3']);
    c.close();
  });
});

/* W8 refuter round 1, point 3: a writer that bypasses the stores (offline songs, size samples)
   resolved as if saved while another tab held this one, and was never written. */
describe('W8: a direct write while another tab holds this one', () => {
  it('is refused with WriteFenced (its caller can say so), and lands once the hold lifts if retried', async () => {
    other.postMessage({ kind: 'changing', from: 'tab-a' });
    await tick();
    await expect(IDBAdapter.put('offline-songs', 's1', { id: 's1' })).rejects.toMatchObject({ name: 'WriteFenced' });
    other.postMessage({ kind: 'unchanged', from: 'tab-a' });
    await tick();
    await IDBAdapter.put('offline-songs', 's1', { id: 's1' });
    expect(await IDBAdapter.get('offline-songs', 's1')).toEqual({ id: 's1' });
  });
});

/** The backup lock as the browser tells of it: held, until free(). @param {string | null} by */
function lockOf(by) {
  let held = by ? [{ name: BACKUP_LOCK, clientId: by }] : [];
  vi.stubGlobal('navigator', Object.create(navigator, { locks: { value: Object.assign(Object.create(navigator.locks), {
    request: navigator.locks.request.bind(navigator.locks), query: () => Promise.resolve({ held, pending: [] }) }) } }));
  return { free() { held = []; } };
}

/* Refuter of that review: the tab that changed the library was closed in the middle of it. No word came any more, and this
   tab said "is being changed" for good and saved nothing. */
describe('the tab that was changing the library is gone', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('once nobody holds the backup lock any more, this tab asks for a reload', async () => {
    const locks = lockOf('tab-a');
    vi.useFakeTimers();
    other.postMessage({ kind: 'changing', from: 'tab-a', op: 'restore' });
    await vi.advanceTimersByTimeAsync(60000);
    expect(StorageHealth.getReport().libraryElsewhere, 'as long as it runs').toBe('changing');
    locks.free();                             // the browser lets it go with the tab
    await vi.advanceTimersByTimeAsync(5000);
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changed');
    expect(heldByOtherTab()).toBe(true);
  });
});

/* Review of wave-b (2026-12-27): a tab opened while another one's restore ran was never told. An entry written and saved
   in it went under the restore's own write, and since 0f306ec the editor, which had seen it on the disk, kept no copy. */
describe('a tab that starts while another one changes the library', () => {
  afterEach(() => { vi.useRealTimers(); });

  /** Tab A: what other-tabs.js does there, by hand, its Restore under way. @param {string[]} ops */
  const tabA = (ops) => other.addEventListener('message', (e) => { if (e.data.kind === 'asking') for (const op of ops) other.postMessage({ kind: 'changing', from: 'tab-a', op }); });

  it('asks, is told, and writes nothing over the restore', async () => {
    watchOtherTabs()();                      // this tab was not open yet
    tabA(['restore']);
    watchOtherTabs();                        // now it starts
    await tick(); await tick();
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changing');
    tabBSaves('h3');
    await tick();
    expect(ids(await onDisk('vot-history'))).toEqual(['h1', 'h2']);
    other.postMessage({ kind: 'unchanged', from: 'tab-a', op: 'restore' });
    await tick();
    await history.whenSaved();
    expect(ids(await onDisk('vot-history')), 'what it held is saved once the other tab stopped').toEqual(['h1', 'h2', 'h3']);
  });

  it('is held too when that one sleeps and answers nothing: its marker and its lock say it', async () => {
    watchOtherTabs()();
    const locks = lockOf('tab-a');
    localStorage.setItem(RESTORE_INFLIGHT_KEY, newRestoreMarker('restore'));
    vi.useFakeTimers();
    watchOtherTabs();
    await vi.advanceTimersByTimeAsync(1100);
    vi.useRealTimers();
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changing');
    tabBSaves('h3');
    await tick();
    expect(ids(await onDisk('vot-history'))).toEqual(['h1', 'h2']);
    other.postMessage({ kind: 'changed', from: 'tab-a', op: 'restore' });   // it woke, and ended
    locks.free();
    await tick();
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changed');
  });

  it('is not held by a marker alone (that restore died), nor by the lock alone (a tab that tidies up)', async () => {
    watchOtherTabs()();
    localStorage.setItem(RESTORE_INFLIGHT_KEY, newRestoreMarker('restore'));
    lockOf(null);
    watchOtherTabs();
    await tick(); await tick();
    expect(StorageHealth.getReport().libraryElsewhere).toBeFalsy();
    watchOtherTabs()();
    localStorage.removeItem(RESTORE_INFLIGHT_KEY);
    lockOf('tab-a');
    watchOtherTabs();
    await tick(); await tick();
    expect(StorageHealth.getReport().libraryElsewhere).toBeFalsy();
  });
});
