/* STORE-1 — cross-tab whole-store clobber: 2-tab integration harness.
   ─────────────────────────────────────────────────────────────────────
   Proves the fix end-to-end through the REAL code: cached-store's
   _saveMerged + the store-merge strategies + the navigator.locks shim
   (vitest.setup.js), over a single in-memory IDB SHARED by two store
   instances — exactly the two-PWA-tabs topology.

   Two halves:
     1. UNPROTECTED (no crossTabMerge) — reproduces the clobber: Tab B's
        stale whole-cache write destroys Tab A's committed record. This both
        documents the bug and confirms the shared-IDB mock is faithful.
     2. PROTECTED (crossTabMerge wired) — the same sequence now keeps BOTH
        records, honors deletes without resurrection, and serializes truly
        concurrent flushes through the lock.
   ───────────────────────────────────────────────────────────────────── */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CachedStore, extendStore, _resetStoreRegistry, setStoreWriteFence } from './cached-store.js';
import { IDBAdapter } from './idb-adapter.js';
import { mergeListStore, mergeJournalStore, mergeNotesStore, mergeParts, mergeStateStore } from './store-merge.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
// With no stub set, the real logger: storage-health (reached through cached-store) imports it too.
vi.mock('../utils/diagnostic-log.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get DiagnosticLog() { return 'DiagnosticLog' in globalThis ? /** @type {any} */ (globalThis).DiagnosticLog : real.DiagnosticLog; } }; });

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/* One shared in-memory IDB: { [storeName]: { [key]: value } }. get/put deep-
   clone (mirroring structured-clone) so the two tabs' caches and the store
   never alias — the faithful condition that makes the clobber reproduce. */
/** @type {any} */
let idb;
beforeEach(() => {
  idb = {};
  _resetStoreRegistry();
  vi.spyOn(IDBAdapter, 'get').mockImplementation((store, key) =>
    Promise.resolve(clone(idb[store] && idb[store][String(key)])));
  vi.spyOn(IDBAdapter, 'put').mockImplementation((store, key, val) => {
    if (!idb[store]) idb[store] = {};
    idb[store][String(key)] = clone(val);
    return Promise.resolve();
  });
  vi.spyOn(IDBAdapter, 'delete').mockImplementation((store, key) => {
    if (idb[store]) delete idb[store][String(key)];
    return Promise.resolve();
  });
});
afterEach(() => { vi.restoreAllMocks(); });

/* A journal-like store ({ list: Record[] }) with the same add/remove shape as
   the real precious stores. `merge` opts in to the cross-tab-safe flush. */
function makeJournalLikeStore(storeName, merge) {
  const base = CachedStore(storeName, { list: [] }, merge
    ? { idb: true, crossTabMerge: merge }
    : { idb: true });
  return extendStore(base, {
    list() { return (this._load().list || []).slice(); },
    add(entry) {
      if (this._shouldDefer('add', entry)) return entry;
      const data = this._load();
      if (!data.list) data.list = [];
      data.list.push(entry);
      this._save();
      this._bump();
      return entry;
    },
    remove(id) {
      if (this._shouldDefer('remove', id)) return;
      const data = this._load();
      data.list = (data.list || []).filter((e) => e.id !== id);
      this._save();
      this._bump();
    },
  });
}

const entry = (id, updated) => ({ id, updated: updated || 1, created: updated || 1 });
const idsIn = (store) => ((idb[store] && idb[store].v && idb[store].v.list) || []).map((e) => e.id).sort();

/* Two tabs = two instances over the same storeName + shared IDB. Hydrating
   the SECOND tab before the first writes makes its cache stale — the bug's
   precondition. */
async function twoTabs(storeName, merge) {
  const a = makeJournalLikeStore(storeName, merge);
  const b = makeJournalLikeStore(storeName, merge);
  await a._hydrate();
  await b._hydrate();
  return { a, b };
}

describe('STORE-1 unprotected (no merge) — the clobber reproduces', () => {
  it("Tab B's stale write destroys Tab A's committed record", async () => {
    const { a, b } = await twoTabs('vot-test-unprotected', null);
    a.add(entry('X'));
    await a.whenSaved();
    expect(idsIn('vot-test-unprotected')).toEqual(['X']);   // X committed
    b.add(entry('Y'));                                        // B is stale (pre-X)
    await b.whenSaved();
    // Last-writer-wins blob flush: B wrote its whole stale cache → X is gone.
    expect(idsIn('vot-test-unprotected')).toEqual(['Y']);    // BUG: X lost
  });
});

describe('STORE-1 protected (crossTabMerge) — committed data survives', () => {
  it('both tabs\' additions survive (the headline fix)', async () => {
    const { a, b } = await twoTabs('vot-test-merge-add', mergeListStore);
    a.add(entry('X'));
    await a.whenSaved();
    b.add(entry('Y'));            // still stale (hydrated before X)
    await b.whenSaved();
    expect(idsIn('vot-test-merge-add')).toEqual(['X', 'Y']);
  });

  it('honors a sibling delete — no resurrection of the removed record', async () => {
    const store = 'vot-test-merge-del';
    // Tab A creates 'shared' and commits it.
    const a = makeJournalLikeStore(store, mergeListStore);
    await a._hydrate();
    a.add(entry('shared'));
    await a.whenSaved();
    // Tab B hydrates NOW, so 'shared' is in B's common ancestor (base).
    const b = makeJournalLikeStore(store, mergeListStore);
    await b._hydrate();
    // A deletes 'shared'; B (still holding an UNCHANGED 'shared') adds its own.
    a.remove('shared');
    await a.whenSaved();
    expect(idsIn(store)).toEqual([]);
    b.add(entry('newByB'));
    await b.whenSaved();
    // 'shared' must NOT come back (B never edited it), and B's add is kept.
    expect(idsIn(store)).toEqual(['newByB']);
  });

  it('serializes truly concurrent flushes via the lock (no lost update)', async () => {
    const { a, b } = await twoTabs('vot-test-merge-race', mergeListStore);
    a.add(entry('A1'));
    b.add(entry('B1'));           // both dirty their caches before either flush lands
    await Promise.all([a.whenSaved(), b.whenSaved()]);
    expect(idsIn('vot-test-merge-race')).toEqual(['A1', 'B1']);
  });

  it('the record on the disk cannot be read any more (its pieces are gone): what this tab holds is written, whole', async () => {
    const store = 'vot-test-merge-pieces-gone';
    const { a } = await twoTabs(store, mergeListStore);
    a.add(entry('X'));
    a.add(entry('Y'));
    await a.whenSaved();
    /** @type {any} */ (IDBAdapter.get).mockImplementationOnce(() => Promise.reject(Object.assign(new Error('chunked value v: 0 of 2 pieces'), { name: 'DataError' })));
    a.remove('X');
    a.add(entry('Z'));
    expect(await a.whenSaved()).toBe(true);
    expect(idsIn(store)).toEqual(['Y', 'Z']);
  });

  /* n4-05 refuter R2-2 / R3-1: the ancestor moves only when the put lands, and a
     failed put leaves the disk at exactly what the merge read (`theirs`). */
  it('after a failed put: this tab\'s own add survives, and a record the sibling deletes next stays deleted', async () => {
    const store = 'vot-test-merge-failed-put';
    const { a, b } = await twoTabs(store, mergeListStore);
    b.add(entry('S'));
    await b.whenSaved();
    const realPut = /** @type {any} */ (IDBAdapter.put).getMockImplementation();
    /** @type {any} */ (IDBAdapter.put).mockImplementationOnce(() => Promise.reject(new Error('AbortError')));
    a.add(entry('X'));                        // merges S in, then its put fails
    await a.whenSaved();
    expect(idsIn(store)).toEqual(['S']);
    /** @type {any} */ (IDBAdapter.put).mockImplementation(realPut);
    b.remove('S');
    await b.whenSaved();
    a.add(entry('Y'));
    await a.whenSaved();
    expect(idsIn(store)).toEqual(['X', 'Y']);
  });

  it('adopts the sibling record into the local cache after merge', async () => {
    const { a, b } = await twoTabs('vot-test-merge-adopt', mergeListStore);
    a.add(entry('X'));
    await a.whenSaved();
    b.add(entry('Y'));
    await b.whenSaved();
    // B's in-memory cache now contains X too (pulled in by the merge), so a
    // subsequent B render is consistent without a reload.
    expect(b.list().map((e) => e.id).sort()).toEqual(['X', 'Y']);
  });
});

/* C2-D [D4] — vot-state: the store where the two halves want opposite
   policies. Same two-tab topology, a state-shaped store (the real
   StateStore is a module singleton, so this rebuilds its exact opts:
   idb + lsShim + mergeStateStore). What is asserted here is the SPLIT —
   the accumulating ledger merges, the session fields do not. */

/** The boot-script shim, verbatim in shape from state-store.js. */
const bootShim = (full) => ({
  theme: full && full.theme,
  settings: { fontStyle: full && full.settings && full.settings.fontStyle },
});

function makeStateLikeStore(storeName, merge, baseIsOurs) {
  const base = CachedStore(storeName, {}, merge
    ? { idb: true, lsShim: bootShim, crossTabMerge: merge, baseIsOurs: !!baseIsOurs }
    : { idb: true, lsShim: bootShim });
  return extendStore(base, {
    get() { return this._load(); },
    /** usePersistedState's single write: the whole union, every tick. */
    set(full) {
      if (this._shouldDefer('set', full)) return;
      this._cache = full;
      this._save();
      this._bump();
    },
    /** Read the current union, apply a patch, write it back — how App() moves. */
    patch(fn) { const next = JSON.parse(JSON.stringify(this._load())); fn(next); this.set(next); },
  });
}

const stateIn = (store) => (idb[store] && idb[store].v) || {};

async function twoStateTabs(storeName, merge) {
  const a = makeStateLikeStore(storeName, merge);
  const b = makeStateLikeStore(storeName, merge);
  await a._hydrate();
  await b._hydrate();
  return { a, b };
}

describe('[D4] vot-state unprotected — a read mark dies in the clobber', () => {
  it("Tab B's stale write destroys the chapter Tab A marked read", async () => {
    const store = 'vot-test-state-unprotected';
    const { a, b } = await twoStateTabs(store, null);
    a.set({ tabs: [{ id: 'ta' }], readItems: { 'v1:john:3': 1 } });
    await a.whenSaved();
    b.set({ tabs: [{ id: 'tb' }], readItems: {} });
    await b.whenSaved();
    // The mark is gone from the only place it lived, and Tab B never had it.
    expect(stateIn(store).readItems).toEqual({});
  });
});

describe('[D4] vot-state protected — the ledger merges, the session does not', () => {
  it('keeps a read mark made in the other tab (the headline fix)', async () => {
    const store = 'vot-test-state-marks';
    const { a, b } = await twoStateTabs(store, mergeStateStore);
    a.set({ tabs: [{ id: 'ta' }], readItems: { 'v1:john:3': 1 } });
    await a.whenSaved();
    b.set({ tabs: [{ id: 'tb' }], readItems: { 'v1:genesis:1': 1 } });
    await b.whenSaved();
    expect(stateIn(store).readItems).toEqual({ 'v1:john:3': 1, 'v1:genesis:1': 1 });
  });

  it('leaves tabs / theme / settings LAST-WRITER-WINS, on purpose', async () => {
    const store = 'vot-test-state-session';
    const { a, b } = await twoStateTabs(store, mergeStateStore);
    a.set({ tabs: [{ id: 'ta' }], theme: 'light', settings: { fontScale: '120' }, readItems: {} });
    await a.whenSaved();
    b.set({ tabs: [{ id: 'tb' }], theme: 'dark', settings: { fontScale: '100' }, readItems: {} });
    await b.whenSaved();
    // Not merged, not unioned — B's window is the one that wrote last, and its
    // arrangement is the answer. Merging tab strips would invent a layout
    // neither window had and resurrect tabs the reader closed.
    expect(stateIn(store).tabs).toEqual([{ id: 'tb' }]);
    expect(stateIn(store).theme).toBe('dark');
    expect(stateIn(store).settings).toEqual({ fontScale: '100' });
  });

  /* 2nd-tab stale merge (sweep 2 leftover; n4-05 refuter): the app never folds a
     merged write back into React, so a tab keeps writing its OWN union, which
     never holds a mark another tab made. With the merged value as the next
     ancestor, that mark sat in the base and was missing from ours: the second
     write read it as this tab deleting it. vot-state's ancestor is the union this
     tab last wrote (baseIsOurs), so a mark only another tab made survives any
     number of this tab's writes, and this tab's own clears still land. */
  it('a stale tab writing its own union twice never deletes a mark only the other tab made', async () => {
    const store = 'vot-test-state-stale-twice';
    const a = makeStateLikeStore(store, mergeStateStore, true);
    const b = makeStateLikeStore(store, mergeStateStore, true);
    await a._hydrate();
    await b._hydrate();
    a.set({ tabs: [{ id: 'ta' }], readItems: { 'v1:john:3': 1 } });
    await a.whenSaved();
    b.set({ tabs: [{ id: 'tb' }], readItems: { 'v1:genesis:1': 1 } });   // B's React union: never learns john:3
    await b.whenSaved();
    b.set({ tabs: [{ id: 'tb' }], readItems: { 'v1:genesis:1': 1, 'v1:genesis:2': 1 } });
    await b.whenSaved();
    expect(stateIn(store).readItems).toEqual({ 'v1:john:3': 1, 'v1:genesis:1': 1, 'v1:genesis:2': 1 });
    b.set({ tabs: [{ id: 'tb' }], readItems: { 'v1:genesis:2': 1 } });   // B clears its own genesis:1
    await b.whenSaved();
    expect(stateIn(store).readItems).toEqual({ 'v1:john:3': 1, 'v1:genesis:2': 1 });
  });

  it('refuter R2-1: two of the stale tab\'s saves overlapping (a font-slider burst) still never delete the other tab\'s mark', async () => {
    const store = 'vot-test-state-overlap';
    const a = makeStateLikeStore(store, mergeStateStore, true);
    const b = makeStateLikeStore(store, mergeStateStore, true);
    await a._hydrate();
    await b._hydrate();
    b.set({ readItems: { a: 1 } });
    await b.whenSaved();
    a.set({ readItems: { a: 1, K: 1 } });                              // the sibling adds K
    await a.whenSaved();
    b.set({ theme: 'light', readItems: { a: 1, x: 1 } });              // two back to back: both queue on the lock
    b.set({ theme: 'dark', readItems: { a: 1, x: 1 } });
    await b.whenSaved();
    b.set({ theme: 'dark', readItems: { a: 1, x: 1, y: 1 } });
    await b.whenSaved();
    expect(stateIn(store).readItems).toEqual({ a: 1, K: 1, x: 1, y: 1 });
  });

  it('refuter R2-2: a put that fails never becomes the ancestor, so this tab\'s own new mark survives the next save', async () => {
    const store = 'vot-test-state-failed-put';
    const b = makeStateLikeStore(store, mergeStateStore, true);
    await b._hydrate();
    b.set({ readItems: { a: 1 } });
    await b.whenSaved();
    const realPut = /** @type {any} */ (IDBAdapter.put).getMockImplementation();
    /** @type {any} */ (IDBAdapter.put).mockImplementationOnce(() => Promise.reject(new Error('AbortError')));
    b.set({ readItems: { a: 1, x: 1 } });                              // this put fails
    await b.whenSaved();
    expect(stateIn(store).readItems).toEqual({ a: 1 });
    /** @type {any} */ (IDBAdapter.put).mockImplementation(realPut);
    b.set({ theme: 'dark', readItems: { a: 1, x: 1 } });               // the next save
    await b.whenSaved();
    expect(stateIn(store).readItems).toEqual({ a: 1, x: 1 });
  });

  it('with baseIsOurs a clear made in the other tab still lands over a stale tab\'s writes', async () => {
    const store = 'vot-test-state-stale-clear';
    const a = makeStateLikeStore(store, mergeStateStore, true);
    await a._hydrate();
    a.set({ readItems: { 'v1:john:3': 1 } });
    await a.whenSaved();
    const b = makeStateLikeStore(store, mergeStateStore, true);
    await b._hydrate();
    const bUnion = { readItems: { 'v1:john:3': 1 } };                 // B booted with the mark
    b.set(bUnion);
    await b.whenSaved();
    a.set({ readItems: {} });                                          // A clears it
    await a.whenSaved();
    b.set({ readItems: { 'v1:john:3': 1, 'v1:luke:2': 1 } });          // B, stale, marks something else
    await b.whenSaved();
    expect(stateIn(store).readItems).toEqual({ 'v1:luke:2': 1 });
  });

  it('honors unmarkRead — the cleared mark is not resurrected', async () => {
    const store = 'vot-test-state-unmark';
    const a = makeStateLikeStore(store, mergeStateStore);
    await a._hydrate();
    a.set({ readItems: { 'v1:john:3': 1 } });
    await a.whenSaved();
    // Tab B hydrates now, so the mark is in ITS common ancestor.
    const b = makeStateLikeStore(store, mergeStateStore);
    await b._hydrate();
    a.patch((s) => { delete s.readItems['v1:john:3']; });   // unmarkRead
    await a.whenSaved();
    b.patch((s) => { s.readItems['v1:luke:2'] = 1; });      // B marks something else
    await b.whenSaved();
    expect(stateIn(store).readItems).toEqual({ 'v1:luke:2': 1 });
  });

  it('takes the HIGHER read count rather than summing (no double credit)', async () => {
    const store = 'vot-test-state-counts';
    const a = makeStateLikeStore(store, mergeStateStore);
    await a._hydrate();
    a.set({ readItems: { 'v1:john:3': 1 } });
    await a.whenSaved();
    const b = makeStateLikeStore(store, mergeStateStore);
    await b._hydrate();
    a.patch((s) => { s.readItems['v1:john:3'] = 3; });
    await a.whenSaved();
    b.patch((s) => { s.readItems['v1:john:3'] = 2; });
    await b.whenSaved();
    expect(stateIn(store).readItems['v1:john:3']).toBe(3);
  });

  it('merges the two last-read cursors, resolving a conflict to the writer', async () => {
    const store = 'vot-test-state-cursors';
    const { a, b } = await twoStateTabs(store, mergeStateStore);
    a.set({ lastReadChapters: { john: 3 }, lastReadLetterMap: { one: 'the-wide-path' } });
    await a.whenSaved();
    b.set({ lastReadChapters: { genesis: 7, john: 9 }, lastReadLetterMap: {} });
    await b.whenSaved();
    // john: both sides have it, the writer wins. genesis: B's own. one: A's,
    // and B never touched it, so it survives instead of being clobbered.
    expect(stateIn(store).lastReadChapters).toEqual({ genesis: 7, john: 9 });
    expect(stateIn(store).lastReadLetterMap).toEqual({ one: 'the-wide-path' });
  });

  it('still writes the boot-script localStorage shim on the MERGED path', async () => {
    // The regression this fix could have introduced: _saveMerged returns
    // before _save's LS branch, and vot-state is the one lsShim store. A
    // stale shim is a wrong-theme flash on every cold boot — invisible to
    // every other assertion here.
    const store = 'vot-test-state-lsshim';
    const { a } = await twoStateTabs(store, mergeStateStore);
    localStorage.removeItem(store);
    a.set({ theme: 'light', settings: { fontStyle: 'modern' }, readItems: {} });
    await a.whenSaved();
    expect(JSON.parse(localStorage.getItem(store))).toEqual({
      theme: 'light', settings: { fontStyle: 'modern' },
    });
  });
});

/* review 12-03 data #4: the boot copy (theme, text) is written at once from this window's own copy, before the
   merge; a stale window that saved on close and died before the merge wrote its OLD theme for the next cold boot. */
describe('the boot copy written before the merge', () => {
  it('keeps the other window\'s theme when this window did not change it, and this window\'s when it did', async () => {
    const store = 'vot-test-state-bootcopy';
    idb[store] = { v: { theme: 'light', settings: { fontStyle: 'classic' }, readItems: {} } };
    const a = makeStateLikeStore(store, mergeStateStore, true);
    const b = makeStateLikeStore(store, mergeStateStore, true);
    await a._hydrate();
    await b._hydrate();
    a.patch((s) => { s.theme = 'dark'; });
    await a.whenSaved();
    expect(JSON.parse(localStorage.getItem(store)).theme).toBe('dark');
    b.patch((s) => { s.tabs = [{ id: 'tb' }]; });                  // B still holds 'light', and saves on close
    expect(JSON.parse(localStorage.getItem(store)).theme).toBe('dark');   // before the merge: B dies here
    await b.whenSaved();
    expect(JSON.parse(localStorage.getItem(store)).theme).toBe('dark');
    b.patch((s) => { s.settings.fontStyle = 'modern'; });         // a field B did change goes in at once
    expect(JSON.parse(localStorage.getItem(store))).toEqual({ theme: 'dark', settings: { fontStyle: 'modern' } });
    await b.whenSaved();
  });
  it('refuter 15b: a theme flipped and flipped back before the merge lands is the boot copy\'s too', async () => {
    const store = 'vot-test-state-bootcopy-2';
    idb[store] = { v: { theme: 'light', settings: { fontStyle: 'classic' }, readItems: {} } };
    const b = makeStateLikeStore(store, mergeStateStore, true);
    await b._hydrate();
    b.patch((s) => { s.theme = 'dark'; });
    b.patch((s) => { s.theme = 'light'; });
    expect(JSON.parse(localStorage.getItem(store)).theme).toBe('light');   // the window dies here
    await b.whenSaved();
    expect(JSON.parse(localStorage.getItem(store)).theme).toBe('light');
  });
  it('a window that wrote its own theme earlier still leaves a later theme from another window alone', async () => {
    const store = 'vot-test-state-bootcopy-3';
    idb[store] = { v: { theme: 'light', settings: { fontStyle: 'classic' }, readItems: {} } };
    const a = makeStateLikeStore(store, mergeStateStore, true);
    const b = makeStateLikeStore(store, mergeStateStore, true);
    await a._hydrate();
    await b._hydrate();
    b.patch((s) => { s.theme = 'sepia'; });
    await b.whenSaved();
    await a._hydrate();
    a.patch((s) => { s.theme = 'dark'; });
    await a.whenSaved();
    b.patch((s) => { s.tabs = [{ id: 'tb' }]; });                  // B still holds 'sepia'
    expect(JSON.parse(localStorage.getItem(store)).theme).toBe('dark');
    b.patch((s) => { s.tabs = [{ id: 'tb2' }]; });                 // its boot copy last said 'dark': still not B's
    expect(JSON.parse(localStorage.getItem(store)).theme).toBe('dark');
    await b.whenSaved();
    expect(JSON.parse(localStorage.getItem(store)).theme).toBe('dark');
  });
});

/* STOR5 — no navigator.locks (a sub-floor host below chrome108): the
   merge store must DEGRADE to the pre-STORE-1 blind blob write (data still
   persists, last-writer-wins) and trace the degrade exactly ONCE per store via
   DiagnosticLog. The shim (vitest.setup.js) makes every other test take the
   merge path; this is the ONLY coverage of the fallback (TEST5). */
describe('STOR5 — no navigator.locks: blind-write fallback + one-shot trace', () => {
  let origLocks; let origDiag; let hadDiag;
  beforeEach(() => {
    origLocks = navigator.locks;
    /** @type {any} */ (navigator).locks = undefined; // Web Locks API absent
    hadDiag = 'DiagnosticLog' in globalThis;
    origDiag = /** @type {any} */ (globalThis).DiagnosticLog;
    /** @type {any} */ (globalThis).DiagnosticLog = { warn: vi.fn(), error: vi.fn(), time: vi.fn() };
  });
  afterEach(() => {
    /** @type {any} */ (navigator).locks = origLocks;
    // Put the global back as found: left in place as undefined, the module mock above would hand every later
    // test an undefined DiagnosticLog (the shuffled order that ran one after this one rejected in storage-health)
    if (hadDiag) /** @type {any} */ (globalThis).DiagnosticLog = origDiag;
    else delete (/** @type {any} */ (globalThis)).DiagnosticLog;
  });

  it('still persists the cache (blind write) and traces exactly once per store', async () => {
    const s = makeJournalLikeStore('vot-test-nolocks', mergeListStore);
    await s._hydrate();

    s.add(entry('X'));
    await s.whenSaved();
    // The merge was skipped, but the data still durably landed (last-writer-wins).
    expect(idsIn('vot-test-nolocks')).toEqual(['X']);
    // STOR5: the degrade is traced once, to the 'store' channel...
    // (only the no-locks trace: this test store's name is not in STORE_NAMES, which warns too, ds5 s10.3)
    const noLocks = () => /** @type {any} */ (globalThis).DiagnosticLog.warn.mock.calls.filter((c) => /navigator\.locks/.test(String(c[1])));
    expect(noLocks()).toHaveLength(1);
    expect(noLocks()[0][0]).toBe('store');

    // ...and NOT again on a second save of the same store (_warnedNoLocks guard).
    s.add(entry('Y'));
    await s.whenSaved();
    expect(idsIn('vot-test-nolocks')).toEqual(['X', 'Y']);
    expect(noLocks()).toHaveLength(1);
  });
});

/* v04-02 (improvement sweep 2026-09-22): Clear All raises the store write fence and then
   deletes the databases. A merged flush QUEUED behind this lock before the fence went up
   runs its callback afterwards; its get would reopen the deleted database and its put
   would refill it. The callback re-checks the fence. */
describe('v04-02 — a merged flush queued before the Clear-All fence never reaches IDB', () => {
  afterEach(() => { setStoreWriteFence(false); });

  it('the queued merge sees the fence and neither reads nor writes', async () => {
    const s = makeJournalLikeStore('vot-test-fence-merge', mergeListStore);
    await s._hydrate();
    // Another holder has the store's lock (a sibling tab mid-flush, say).
    let release;
    let started;
    const holding = new Promise((r) => { started = r; });
    const held = navigator.locks.request('vot-store:vot-test-fence-merge', () => {
      started();
      return new Promise((r) => { release = r; });
    });
    await holding;                          // the other holder is inside the lock now
    s.add(entry('A'));                      // _saveMerged queues behind it
    setStoreWriteFence(true);               // Clear All: the fence goes up, the deletes follow
    const getCalls = /** @type {any} */ (IDBAdapter.get).mock.calls.length;
    release();
    await held;
    await s.whenSaved();
    expect(/** @type {any} */ (IDBAdapter.get).mock.calls.length, 'no read: it would reopen the deleted database').toBe(getCalls);
    expect(idsIn('vot-test-fence-merge'), 'no write: the wipe stays a wipe').toEqual([]);
  });
});

/* break2, 2026-12-24: one entry open in two windows. The newer save took the whole entry, and what was written in the
   other window was gone. */
describe('one journal entry written in two windows', () => {
  const p = (id, text) => ({ id, type: 'p', text });
  const base = [p('a', 'One.'), p('b', 'Two.')];
  const words = (parts) => parts.map((x) => x.text);

  it('a part written in each is in it, where it was written', () => {
    expect(words(mergeParts(base, [p('a', 'One, longer.'), p('b', 'Two.')], [p('a', 'One.'), p('n', 'Between.'), p('b', 'Two.'), p('m', 'Last.')])))
      .toEqual(['One, longer.', 'Between.', 'Two.', 'Last.']);
  });
  it('a part deleted in one stays deleted, unless the other wrote in it', () => {
    expect(words(mergeParts(base, [p('a', 'One.')], base))).toEqual(['One.']);
    expect(words(mergeParts(base, base, [p('b', 'Two.')]))).toEqual(['Two.']);
    expect(words(mergeParts(base, [p('a', 'One.')], [p('a', 'One.'), p('b', 'Two, and more.')]))).toEqual(['One.', 'Two, and more.']);
  });
  it('the same words changed in both: both stand, theirs below', () => {
    const got = mergeParts(base, [p('a', 'Uno.'), base[1]], [p('a', 'Ein.'), base[1]]);
    expect(words(got)).toEqual(['Uno.', 'Ein.', 'Two.']);
    expect(new Set(got.map((x) => x.id)).size).toBe(3);
    expect(words(mergeParts(base, [p('a', 'One.'), p('b', 'Two. Three.')], [p('a', 'One.'), p('b', 'Two. Three. Four.')]))).toEqual(['One.', 'Two. Three. Four.']);
  });
  it('one part written on in both holds both, however often they take turns', () => {
    const one = (was, ours, theirs) => mergeParts([p('a', was)], [p('a', ours)], [p('a', theirs)]).map((x) => x.text);
    expect(one('One.', 'One. Mine.', 'One. Theirs.')).toEqual(['One. Mine. Theirs.']);
    expect(one('One. Theirs.', 'One. Theirs. On.', 'One. Mine. Theirs.')).toEqual(['One. Mine. Theirs. On.']);
    expect(one('One. Mine.', 'One.', 'One. Mine. Theirs.'), 'Undo of mine leaves theirs').toEqual(['One. Theirs.']);
    expect(one('A lamp to my feet.', 'My lamp to my feet.', 'A lamp to my path.')).toEqual(['My lamp to my path.']);
    expect(one('A lamp.', 'A lamp and a light.', 'The lamp.')).toEqual(['The lamp and a light.']);
    expect(mergeParts([{ id: 'i', type: 'image', caption: '' }], [{ id: 'i', type: 'image', caption: 'Dawn' }], [{ id: 'i', type: 'image', caption: '', size: 's' }])).toEqual([{ id: 'i', type: 'image', caption: 'Dawn' }]);
  });
  it('nothing new from the other window: the very same list', () => {
    const ours = [p('a', 'One, longer.'), base[1]];
    expect(mergeParts(base, ours, base)).toBe(ours);
  });

  it('through the stores: both windows have it all, and the next save of either keeps it', async () => {
    const win = () => makeJournalLikeStore('vot-journal', mergeJournalStore);
    idb['vot-journal'] = { v: { list: [{ id: 'e', title: '', blocks: base, created: 1, updated: 10 }] } };
    const A = win(), B = win();
    await A._hydrate(); await B._hydrate();
    const put = async (w, blocks, updated) => { w._load().list[0] = { ...w._load().list[0], blocks, updated }; w._save(); await w.whenSaved(); };
    await put(B, [...base, p('n', 'From B.')], 30);
    await put(A, [p('a', 'From A.'), base[1]], 20);   // the older stamp, saved later
    expect(words(idb['vot-journal'].v.list[0].blocks)).toEqual(['From A.', 'Two.', 'From B.']);
    await put(B, [...base, p('n', 'From B, more.')], 40);
    expect(words(idb['vot-journal'].v.list[0].blocks)).toEqual(['From A.', 'Two.', 'From B, more.']);
  });
});

describe('what was deleted from the journal is remembered, and when', () => {
  const e = (id) => ({ id, title: id, blocks: [], created: 1, updated: 1 });
  it('by both windows, the last fifty; a journal nothing was deleted from is as it was', () => {
    const base = { list: [e('a'), e('b')] };
    expect(mergeJournalStore(base, base, base)).toEqual(base);
    expect(mergeJournalStore(base, { list: [e('b')], gone: { a: 5 } }, { list: [e('a')], gone: { b: 7 } })).toEqual({ list: [], gone: { a: 5, b: 7 } });
    const many = Object.fromEntries(Array.from({ length: 80 }, (_, i) => ['g' + i, i + 1]));
    const kept = mergeJournalStore(base, { ...base, gone: { late: 99 } }, { ...base, gone: many }).gone;
    expect(Object.keys(kept)).toHaveLength(50);
    expect(kept).toMatchObject({ late: 99, g79: 80 });
  });

  it('an entry deleted here after the other window wrote in it stays deleted; written in after that, or put back there, it stays', () => {
    const base = { list: [e('a')] }, gone = { list: [], gone: { a: 20 } };
    const there = (/** @type {number} */ updated, own = {}) => ({ list: [{ ...e('a'), title: 'more', updated }], ...own });
    const ids = (/** @type {any} */ v) => v.list.map((/** @type {any} */ r) => r.id);
    expect(ids(mergeJournalStore(base, gone, there(10)))).toEqual([]);                          // he deleted it with an older list before him
    expect(ids(mergeJournalStore(base, gone, there(30)))).toEqual(['a']);                       // words written since are nowhere else
    expect(ids(mergeJournalStore(base, gone, there(10, { gone: { a: 15 } })))).toEqual(['a']);  // deleted there too, and undone
    expect(ids(mergeJournalStore({ list: [] }, gone, there(10)))).toEqual(['a']);               // a restore there brought it, long after
    expect(ids(mergeJournalStore(base, { ...base, gone: { a: 20 } }, base))).toEqual(['a']);    // undone here
    const all = { list: [], gone: { '*': 20 } };
    expect(ids(mergeJournalStore(base, all, there(10)))).toEqual([]);                           // "Delete all my data"
    expect(ids(mergeJournalStore(base, all, there(30)))).toEqual(['a']);
  });
});

describe('one note written in two windows', () => {
  const n = (body, updated, more) => ({ g: { groupId: 'g', body, color: 'yellow', updated, ...more } });
  it('keeps the words of both, and the rest of the newer one', () => {
    const got = mergeNotesStore(n('Grace.', 10), n('Grace. Mine.', 20, { color: 'blue' }), n('Grace. Theirs.', 30)).g;
    expect(got).toMatchObject({ body: 'Grace. Mine. Theirs.', color: 'yellow', updated: 31 });
    expect(mergeNotesStore(n('Grace.', 10), n('Mercy.', 20), n('Truth.', 30)).g.body, 'the same words changed').toBe('Truth.\n\nMercy.');
  });
  it('changed in one only: that one, as it is', () => {
    const theirs = n('Grace. Theirs.', 30);
    expect(mergeNotesStore(n('Grace.', 10), n('Grace.', 10), theirs).g).toBe(theirs.g);
    expect(mergeNotesStore(n('Grace.', 10), n('Grace.', 11, { color: 'blue' }), theirs).g).toMatchObject({ body: 'Grace. Theirs.' });
  });
});
