// @ts-nocheck
/* Two windows on one library, and a clock that steps back: what either wrote is kept, what either deleted stays gone. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CachedStore, extendStore, _resetStoreRegistry, setStoreWriteFence } from './cached-store.js';
import { IDBAdapter } from './idb-adapter.js';
import { mergeListStore, mergeJournalStore, mergeNotesStore, mergeParts, mergeStateStore, recentNavSig } from './store-merge.js';
import { JournalStore } from './journal-store.js';
import { NoteStore } from './note-store.js';
import { AnnotationStore } from './annotation-store.js';
import { BookmarkStore } from './bookmark-store.js';
import { NotebookStore } from './notebook-store.js';
import { ReadingPlanStore } from './reading-plan-store.js';

vi.mock('../utils/diagnostic-log.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get DiagnosticLog() { return 'DiagnosticLog' in globalThis ? /** @type {any} */ (globalThis).DiagnosticLog : real.DiagnosticLog; } }; });

describe('two windows, one store', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
  // With no stub set, the real logger: storage-health (reached through cached-store) imports it too.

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

  describe('one note written in two windows', () => {
    const n = (body, updated, more) => ({ g: { groupId: 'g', body, color: 'yellow', updated, ...more } });
    it('keeps the words of both, and a color or a notebook given in either', () => {
      const got = mergeNotesStore(n('Grace.', 10), n('Grace. Mine.', 20, { color: 'blue' }), n('Grace. Theirs.', 30)).g;
      expect(got).toMatchObject({ body: 'Grace. Mine. Theirs.', color: 'blue', updated: 31 });
      expect(mergeNotesStore(n('Grace.', 10), n('Grace. Mine.', 30), n('Grace.', 11, { notebookIds: ['nb'] })).g, 'filed there while he wrote here')
        .toMatchObject({ body: 'Grace. Mine.', notebookIds: ['nb'] });
      expect(mergeNotesStore(n('Grace.', 10), n('Mercy.', 20), n('Truth.', 30)).g.body, 'the same words changed').toBe('Truth.\n\nMercy.');
    });
  });
});

describe('history and counts from two windows', () => {
  const DAY = 86400000;
  const D0 = new Date(2026, 10, 2, 12, 0, 0).getTime();   // local noon, so a day step never crosses a DST edge into another date

  /** @param {number} t */
  function dateKey(t) {
    const d = new Date(t);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /** Every tab a test opened: its saves land before the next test deletes the database. */
  const opened = [];

  /** One tab: fresh copies of the modules, loaded from the shared database. */
  async function openTab() {
    vi.resetModules();
    const [h, rs, rk, js, ad] = await Promise.all([
      import('./history-store.js'),
      import('./reading-stats-store.js'),
      import('./reading-streak-store.js'),
      import('./journal-stats-store.js'),
      import('./idb-adapter.js'),
    ]);
    const tab = {
      History: h.HistoryStore, Stats: rs.ReadingStatsStore, Streak: rk.ReadingStreakStore,
      JStats: js.JournalStatsStore, IDBAdapter: ad.IDBAdapter,
    };
    await Promise.all([tab.History._hydrate(), tab.Stats._hydrate(), tab.Streak._hydrate(), tab.JStats._hydrate()]);
    opened.push(tab);
    return tab;
  }

  /** Let a tab's saves land. */
  async function settle(tab) {
    await Promise.all([tab.History.whenSaved(), tab.Stats.whenSaved(), tab.Streak.whenSaved(), tab.JStats.whenSaved()]);
  }

  const deleteDb = () => new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('votreader');
    req.onsuccess = req.onerror = req.onblocked = () => resolve(undefined);
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(D0);
    localStorage.clear();
    await deleteDb();
  });

  afterEach(async () => {
    // A tab's load ends in a save (cached-store.js _rebaseAndPromote): let every one land, or it
    // reopens the database the next test deletes and writes this test's figures into it.
    await Promise.all(opened.map(settle));
    opened.length = 0;
    vi.useRealTimers();
  });

  describe('dl2 — reading history from two tabs', () => {
    it("both tabs' visits are kept, newest first", async () => {
      const A = await openTab();
      const B = await openTab();
      A.History.add({ type: 'chapter', bookId: 'john', chapterNum: 3 }, D0 + 1000);
      await settle(A);
      B.History.add({ type: 'letter', letterId: 'wide-path' }, D0 + 2000);
      await settle(B);
      A.History.add({ type: 'chapter', bookId: 'john', chapterNum: 4 }, D0 + 3000);
      await settle(A);

      const next = await openTab();
      expect(next.History.list().map((e) => e.key)).toEqual(['ch:john:4', 'lt:wide-path', 'ch:john:3']);
    });

    it('a clear in one tab is kept; a visit the other tab makes after it is kept too', async () => {
      const A = await openTab();
      A.History.add({ type: 'chapter', bookId: 'john', chapterNum: 3 }, D0 + 1000);
      await settle(A);
      const B = await openTab();                 // B opens on the visit A saved
      B.History.clear();
      await settle(B);
      A.History.add({ type: 'chapter', bookId: 'john', chapterNum: 4 }, D0 + 3000);
      await settle(A);

      const next = await openTab();
      expect(next.History.list().map((e) => e.key)).toEqual(['ch:john:4']);
    });
  });

  describe('dl2 — words read from two tabs', () => {
    it("both tabs' completions add up", async () => {
      const A = await openTab();
      const B = await openTab();
      A.Stats.recordCompletion({ key: 'v1:john:3', words: 300, activeMs: 60000 });
      await settle(A);
      B.Stats.recordCompletion({ key: 'v1:john:4', words: 200, activeMs: 40000, wasReadBefore: true });
      await settle(B);
      A.Stats.recordCompletion({ key: 'v1:john:5', words: 100, activeMs: 20000 });
      await settle(A);

      const s = (await openTab()).Stats.get();
      expect(s.totalWordsRead).toBe(600);
      expect(s.totalActiveMs).toBe(120000);
      expect(s.totalCompletions).toBe(3);
      expect(s.rereads).toBe(1);
      expect(s.wordsByDay[dateKey(D0)]).toBe(600);
    });
  });

  describe('dl3 — a merge save writes the copy its ancestor records (cached-store.js _saveMerged)', () => {
    it('a reading credited while the previous save waits in the write queue is counted once', async () => {
      const A = await openTab();
      await settle(A);
      const realPut = A.IDBAdapter.put;
      let release;
      const gate = new Promise((r) => { release = r; });
      let waiting = false;
      const spy = vi.spyOn(A.IDBAdapter, 'put').mockImplementation(function (store, key, value) {
        waiting = true;
        return gate.then(() => realPut.call(A.IDBAdapter, store, key, value));
      });
      A.Stats.recordCompletion({ key: 'v1:john:3', words: 100, activeMs: 30000 });   // its merge runs; the put waits
      await vi.waitFor(() => expect(waiting).toBe(true));
      A.Stats.recordCompletion({ key: 'v1:john:4', words: 50, activeMs: 15000 });    // edits the cache in place meanwhile
      release();
      await settle(A);
      spy.mockRestore();

      const s = (await openTab()).Stats.get();
      expect(s.totalWordsRead).toBe(150);
      expect(s.totalCompletions).toBe(2);
    });
  });

  describe('dl2 — the reading streak with a tab left open overnight', () => {
    it("a stale tab's reading day continues the streak the other tab kept up", async () => {
      const A = await openTab();
      const B = await openTab();                  // opened on day 0, then left alone
      A.Streak.recordReadingDay();                 // day 0
      await settle(A);
      vi.setSystemTime(D0 + DAY);
      A.Streak.recordReadingDay();                 // day 1
      await settle(A);
      vi.setSystemTime(D0 + 2 * DAY);
      B.Streak.recordReadingDay();                 // day 2, in the tab that never saw days 0-1
      await settle(B);

      const s = (await openTab()).Streak.get();
      expect(s.lastReadDate).toBe(dateKey(D0 + 2 * DAY));
      expect(s.currentStreak).toBe(3);
      expect(s.longestStreak).toBe(3);
      expect(s.totalDays).toBe(3);
    });
  });
});

describe('cards, recents and the tab strip from two windows', () => {
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  /** @type {Record<string, Record<string, any>>} */
  let idb;

  /** @param {string} path */
  async function openWindow(path) {
    vi.resetModules();
    const { IDBAdapter } = await import('./idb-adapter.js');
    vi.spyOn(IDBAdapter, 'get').mockImplementation((s, k) => Promise.resolve(clone(idb[s] && idb[s][String(k)])));
    vi.spyOn(IDBAdapter, 'put').mockImplementation((s, k, v) => { (idb[s] || (idb[s] = {}))[String(k)] = clone(v); return Promise.resolve(); });
    vi.spyOn(IDBAdapter, 'delete').mockImplementation((s, k) => { if (idb[s]) delete idb[s][String(k)]; return Promise.resolve(); });
    const mod = /** @type {any} */ (await import(path));
    const store = mod.ProphecyCardsStore || mod.RecentNavStore;
    await store._hydrate();
    return store;
  }

  beforeEach(() => { idb = {}; });
  afterEach(() => { vi.restoreAllMocks(); vi.resetModules(); });

  describe('prophecy cards, two windows', () => {
    it("a card collapsed in each window stays collapsed (the consumer's setAll from its own copy)", async () => {
      idb['vot-prophecy-cards'] = { v: { 'c1:0:p': false } };
      const A = await openWindow('./prophecy-cards-store.js');
      const B = await openWindow('./prophecy-cards-store.js');
      // use-reading-position-nav: a ref read once at mount, changed in place, saved whole.
      const refA = A.getAll(); const refB = B.getAll();
      refA['c2:1:p'] = false; A.setAll(refA); await A.whenSaved();
      refB['c3:4:p'] = false; B.setAll(refB); await B.whenSaved();
      refA['c5:0:p'] = false; A.setAll(refA); await A.whenSaved();    // A again, still without B's key
      // And once more: a merge ancestor that took B's key in would now read its absence from A's copy as a delete.
      refA['c6:0:p'] = false; A.setAll(refA); await A.whenSaved();
      expect(idb['vot-prophecy-cards'].v).toEqual({ 'c1:0:p': false, 'c2:1:p': false, 'c3:4:p': false, 'c5:0:p': false, 'c6:0:p': false });
    });

    it('a card one window opened again (key removed) stays open when the other saves', async () => {
      idb['vot-prophecy-cards'] = { v: { 'c1:0:p': false, 'c2:0:p': false } };
      const A = await openWindow('./prophecy-cards-store.js');
      const B = await openWindow('./prophecy-cards-store.js');
      const refA = A.getAll(); delete refA['c1:0:p']; A.setAll(refA); await A.whenSaved();
      const refB = B.getAll(); refB['c9:0:p'] = false; B.setAll(refB); await B.whenSaved();
      expect(idb['vot-prophecy-cards'].v).toEqual({ 'c2:0:p': false, 'c9:0:p': false });
    });

    it('Replace from a backup is written as it is (replaceExact), not merged', async () => {
      idb['vot-prophecy-cards'] = { v: { 'c1:0:p': false } };
      const A = await openWindow('./prophecy-cards-store.js');
      A.replaceExact('setAll', { 'r:0:p': false });
      await A.whenSaved();
      expect(idb['vot-prophecy-cards'].v).toEqual({ 'r:0:p': false });
    });
  });

  describe('recents, two windows', () => {
    it('a visit in each window is kept, newest first', async () => {
      idb['vot-recent-nav'] = { v: [{ kind: 'letter', letterId: 'old', ts: 1 }] };
      const A = await openWindow('./recent-nav-store.js');
      const B = await openWindow('./recent-nav-store.js');
      A.add({ kind: 'letter', letterId: 'a' }); await A.whenSaved();
      await new Promise((r) => setTimeout(r, 5));
      B.add({ kind: 'entry', entryId: 'b' }); await B.whenSaved();
      expect(idb['vot-recent-nav'].v.map(recentNavSig)).toEqual([
        recentNavSig({ kind: 'entry', entryId: 'b' }), recentNavSig({ kind: 'letter', letterId: 'a' }), recentNavSig({ kind: 'letter', letterId: 'old' }),
      ]);
      // A's next visit carries B's in from the merge it adopted.
      A.add({ kind: 'letter', letterId: 'c' }); await A.whenSaved();
      expect(A.list().map((/** @type {any} */ x) => x.letterId || x.entryId)).toEqual(['c', 'b', 'a', 'old']);
    });
  });

  describe('vot-state tab strip: changed here or not (lw-data-8, compared without building strings)', () => {
    const tab = (id, sp) => ({ id, screen: 'letter', scrollPositions: sp || {} });
    const base = () => ({ tabs: [tab('a', { x: 1 }), tab('b', { y: 2 }), tab('c')], activeTabIdx: 1, theme: 'dark' });
    const theirs = { tabs: [tab('z')], activeTabIdx: 0, theme: 'dark' };
    it('the active tab scrolled here: this window\'s strip goes to disk', () => {
      const O = base(); O.tabs[1] = tab('b', { y: 3 });
      expect(mergeStateStore(base(), O, theirs).tabs).toBe(O.tabs);
    });
    it('a tab other than the active one changed here: still this window\'s strip', () => {
      const O = base(); O.tabs[2] = tab('c', { q: 1 });
      expect(mergeStateStore(base(), O, theirs).tabs).toBe(O.tabs);
    });
    it('a key added or dropped inside a tab counts as a change; key order does not', () => {
      const added = base(); added.tabs[0] = { ...added.tabs[0], extra: undefined };
      expect(mergeStateStore(base(), added, theirs).tabs).toBe(added.tabs);
      const dropped = base(); delete dropped.tabs[0].scrollPositions.x;
      expect(mergeStateStore(base(), dropped, theirs).tabs).toBe(dropped.tabs);
      const reordered = base(); reordered.tabs[0] = { scrollPositions: { x: 1 }, screen: 'letter', id: 'a' };
      expect(mergeStateStore(base(), reordered, theirs).tabs).toBe(theirs.tabs);
    });
    it('nothing changed here (a fresh copy of the same strip): the other window\'s strip and active tab stay', () => {
      const out = mergeStateStore(base(), base(), theirs);
      expect(out.tabs).toBe(theirs.tabs);
      expect(out.activeTabIdx).toBe(0);
    });
    it('only the active tab moved here: this window\'s strip and index', () => {
      const O = base(); O.activeTabIdx = 2;
      const out = mergeStateStore(base(), O, theirs);
      expect(out.tabs).toBe(O.tabs);
      expect(out.activeTabIdx).toBe(2);
    });
  });
});

describe('a clock that steps back', () => {
  const FAST = Date.UTC(2026, 10, 4, 12, 0, 0);   // the clock as it ran ahead
  const BACK = FAST - 60 * 1000;                   // corrected one minute back

  const STORES = [JournalStore, NoteStore, AnnotationStore, BookmarkStore, NotebookStore, ReadingPlanStore];

  const deleteDb = () => new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('votreader');
    req.onsuccess = req.onerror = req.onblocked = () => resolve(undefined);
  });

  /** Drop every cache and the connection, then read each store back from disk. */
  async function reload() {
    await Promise.all(STORES.map((s) => s.whenSaved()));
    STORES.forEach((s) => s._resetForTests());
    IDBAdapter._resetForTests();
    await Promise.all(STORES.map((s) => s._hydrate()));
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FAST);
    await Promise.all(STORES.map((s) => s.whenSaved()));
    IDBAdapter._resetForTests();
    await deleteDb();
    localStorage.clear();
    STORES.forEach((s) => s._resetForTests());
    await Promise.all(STORES.map((s) => s._hydrate()));   // loaded, with a merge ancestor, as at boot
  });

  afterEach(() => { vi.useRealTimers(); });

  describe('dl1 — the clock steps back between two saves of one record', () => {
    it('a journal entry keeps the words written after the clock went back', async () => {
      const e = JournalStore.add({ title: 'Morning', blocks: [{ id: 'b1', type: 'p', text: 'first words' }] });
      await JournalStore.whenSaved();
      vi.setSystemTime(BACK);
      JournalStore.update(e.id, { blocks: [{ id: 'b1', type: 'p', text: 'first words, and the rest of the prayer' }] });
      expect(await JournalStore.whenSaved()).toBe(true);
      // in memory: the merge result replaces the cache, so the old code lost it here already
      expect(JournalStore.get(e.id).blocks[0].text).toBe('first words, and the rest of the prayer');
      await reload();
      expect(JournalStore.get(e.id).blocks[0].text).toBe('first words, and the rest of the prayer');
    });

    it('a note body edited after the clock went back is kept', async () => {
      NoteStore.set('g1', { body: 'draft', keys: ['bible:john:3:16'] });
      await NoteStore.whenSaved();
      vi.setSystemTime(BACK);
      NoteStore.update('g1', { body: 'the whole note' });
      await NoteStore.whenSaved();
      await reload();
      expect(NoteStore.get('g1').body).toBe('the whole note');
    });

    /* dl3, review (myweb lane, 2026-11-04): an exact save (every store an Import & Overwrite
       writes) wrote its private copy AND made that same object both `_cache` and the next
       `_base`, so the reader's first in-place edit after the restore went into the ancestor
       too, read as unchanged at the next merge, and was dropped from screen and disk. */
    it('the first edits after an Import & Overwrite are kept (a bookmark added, another\'s thought, a highlight)', async () => {
      BookmarkStore.replaceExact('replaceAll', [{ id: 'bk_r', hlKey: 'bible:psalms:23:1', label: 'Restored', created: 1, updated: 1 }]);
      AnnotationStore.replaceExact('replaceAll', { 'bible:john:1:1': [{ id: 'a_r', groupId: 'a_r', kind: 'highlight', color: 'yellow', start: 0, end: 2, text: 'In', created: 1, updated: 1 }] });
      await Promise.all([BookmarkStore.whenSaved(), AnnotationStore.whenSaved()]);
      BookmarkStore.add({ id: 'bk_new', hlKey: 'bible:psalms:23:4', label: 'Added after the restore' });
      BookmarkStore.update('bk_r', { thought: 'written after the restore' });
      AnnotationStore.add('bible:john:1:1', { id: 'a_new', start: 3, end: 6, text: 'the' });
      await Promise.all([BookmarkStore.whenSaved(), AnnotationStore.whenSaved()]);
      await reload();
      expect(BookmarkStore.get('bk_new')).toBeTruthy();
      expect(BookmarkStore.get('bk_r').thought).toBe('written after the restore');
      expect(AnnotationStore.get('bible:john:1:1').map((a) => a.id).sort()).toEqual(['a_new', 'a_r']);
    });

    it('two saves of one entry in the same millisecond keep the second', async () => {
      const e = JournalStore.add({ title: 'One', blocks: [] });
      await JournalStore.whenSaved();
      JournalStore.update(e.id, { title: 'Two' });          // the clock has not moved (frozen)
      await JournalStore.whenSaved();
      JournalStore.update(e.id, { title: 'Three' });
      await JournalStore.whenSaved();
      await reload();
      expect(JournalStore.get(e.id).title).toBe('Three');
    });
  });
});
