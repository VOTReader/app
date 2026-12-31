/* The orphan sweep against a sibling PWA tab (review 2026-11-26). A tab's journal in memory does not see another
   tab's saves until it saves itself, so the boot sweep (use-journal-media-sweep.js) took a photo the other tab had
   just linked for an orphan and deleted it. The sweep now also keeps what the stored journal names, read with the
   journal's save lock held. Real stores on fake-indexeddb. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { JournalStore } from './journal-store.js';
import { JournalMediaStore } from './journal-media-store.js';
import { IDBAdapter } from './idb-adapter.js';
import { JournalHelpers } from '../data/journal-helpers.js';

describe('orphan sweep vs a sibling tab', () => {
  // Each case starts from the same disk: no media, a stored journal with no entries. The four share one fake
  // IndexedDB, so without this a case's leftovers (m7, p-old's sweep, e3) decide another's count, and the
  // marker case read an empty disk when it ran first (shuffled run, seed 20261206).
  beforeEach(async () => {
    await JournalMediaStore.abortImportReplace();
    const ids = await JournalMediaStore.allIds();
    await Promise.all(ids.map((id) => JournalMediaStore.delete(id)));
    await IDBAdapter.put('vot-journal', 'v', { list: [] });
  });

  it('keeps media another tab linked after this tab loaded the journal', async () => {
    // This tab boots: one entry, no media.
    await IDBAdapter.put('vot-journal', 'v', { list: [{ id: 'e1', created: 1, updated: 1, title: 'old', blocks: [{ id: 'b1', type: 'text', text: 'x' }] }] });
    await JournalStore._hydrate();
    expect(JournalStore.isReady()).toBe(true);
    // The sibling tab: photo stored, an entry naming it saved, the link marked.
    const created = Date.now() - 1000;
    await JournalMediaStore.put({ id: 'm1', type: 'image', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 3, created, unlinked: true });
    const cur = await IDBAdapter.get('vot-journal', 'v');
    cur.list.push({ id: 'e2', created, updated: created, title: 'new', blocks: [{ id: 'b2', type: 'image', mediaId: 'm1' }] });
    await IDBAdapter.put('vot-journal', 'v', cur);
    await JournalMediaStore.markLinked('m1');
    // An orphan nobody names, for the sweep still to take.
    await JournalMediaStore.put({ id: 'm9', type: 'image', blob: new Blob([new Uint8Array([9])], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 1, created });
    // This tab's sweep, as use-journal-media-sweep.js runs it.
    const referenced = JournalStore.collectAllMediaIds();
    expect(referenced).toEqual([]);
    const n = await JournalStore.withSavesHeld(() => JournalMediaStore.pruneOrphans(referenced, Date.now(), () => JournalStore.mediaIdsOnDisk()));
    expect(await JournalMediaStore.get('m1')).toBeTruthy();
    expect(await JournalMediaStore.get('m9')).toBeFalsy();
    expect(n).toBe(1);
  });

  it('deletes nothing when the stored journal cannot be read', async () => {
    const created = Date.now() - 1000;
    await JournalMediaStore.put({ id: 'm7', type: 'image', blob: new Blob([new Uint8Array([7])], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 1, created });
    await expect(JournalMediaStore.pruneOrphans([], Date.now(), () => Promise.reject(new Error('read failed')))).rejects.toThrow('read failed');
    expect(await JournalMediaStore.get('m7')).toBeTruthy();
  });

  it('keeps a new photo whose entry has not reached the disk, and lets a week-old one go', async () => {
    const now = Date.now();
    const blob = () => new Blob([new Uint8Array([4])], { type: 'image/jpeg' });
    // A sibling tab's photo: stored and marked, its entry still only in that tab's memory.
    await JournalMediaStore.put({ id: 'p-new', type: 'image', blob: blob(), mime: 'image/jpeg', size: 1, created: now - 60 * 1000, unlinked: true });
    // A photo whose entry never saved at all, eight days ago, and a recording as old (offered back, never pruned).
    await JournalMediaStore.put({ id: 'p-old', type: 'image', blob: blob(), mime: 'image/jpeg', size: 1, created: now - 8 * 864e5, unlinked: true });
    await JournalMediaStore.put({ id: 'a-old', type: 'audio', blob: new Blob([new Uint8Array([5])], { type: 'audio/webm' }), mime: 'audio/webm', size: 1, created: now - 8 * 864e5, unlinked: true });
    await JournalMediaStore.pruneOrphans([], now, () => JournalStore.mediaIdsOnDisk());
    expect(await JournalMediaStore.get('p-new')).toBeTruthy();
    expect(await JournalMediaStore.get('p-old')).toBeFalsy();
    expect(await JournalMediaStore.get('a-old')).toBeTruthy();
    // Only recordings are offered back as unclaimed.
    expect((await JournalMediaStore.unclaimed([])).map((r) => r.id)).toEqual(['a-old']);
  });

  /* 12-31: "Discard" with a storage place that never answers held the journal's save lock for good, and no tab saved an entry again. */
  it('a delete that never answers keeps no tab from saving its journal, and one that takes its time is still waited for', async () => {
    vi.useFakeTimers();
    let last = Promise.resolve();
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: (/** @type {string} */ _n, /** @type {() => any} */ fn) => { const p = last.then(fn); last = p.catch(() => {}); return p; } } });
    try {
      let saved = 0, end = (/** @type {string} */ _x) => {};
      const deleting = JournalStore.withSavesHeld(() => new Promise((ok) => { end = ok; }));
      const save = navigator.locks.request('vot-store:vot-journal', async () => { saved++; });
      await vi.advanceTimersByTimeAsync(5000);
      expect(saved).toBe(0);                                   // no tab links it while it goes
      await vi.advanceTimersByTimeAsync(15000);
      expect(saved).toBe(1);
      end('deleted');
      expect(await deleting).toBe('deleted');
      await save;
      await expect(JournalStore.withSavesHeld(async () => { throw new Error('refused'); })).rejects.toThrow('refused');
    } finally { delete (/** @type {any} */ (navigator).locks); vi.useRealTimers(); }
  });

  it('knows what he let go himself with an entry, so that no voice note of his is offered again after a loss', () => {
    const block = (/** @type {string} */ mediaId) => JournalHelpers.newBlock('audio', { mediaId, duration: 1 });
    const e = JournalStore.add({ title: 'e', blocks: [block('m-thrown')] });
    JournalStore.add({ title: 'f', blocks: [block('m-stays')] });
    expect(JournalStore.letGo('m-thrown')).toBe(false);
    JournalStore.remove(e.id);
    expect(['m-thrown', 'm-stays', 'm-lost'].filter((id) => JournalStore.letGo(id))).toEqual(['m-thrown']);
  });

  it('clears a marker only once the stored journal names the media', async () => {
    await JournalMediaStore.put({ id: 'p-link', type: 'image', blob: new Blob([new Uint8Array([6])], { type: 'image/jpeg' }), mime: 'image/jpeg', size: 1, unlinked: true });
    expect(await JournalStore.linkMediaWhenSaved(['p-link'])).toEqual([]);   // not on disk yet: stays marked
    expect((await JournalMediaStore.get('p-link'))?.unlinked).toBe(true);
    const cur = await IDBAdapter.get('vot-journal', 'v');
    cur.list.push({ id: 'e3', created: 1, updated: 1, title: 'p', blocks: [{ id: 'b3', type: 'image', mediaId: 'p-link' }] });
    await IDBAdapter.put('vot-journal', 'v', cur);
    expect(await JournalStore.linkMediaWhenSaved(['p-link'])).toEqual(['p-link']);
    expect((await JournalMediaStore.get('p-link'))?.unlinked).toBeUndefined();
  });

  it('and not before that journal stands on the disk itself, where a power cut leaves it', async () => {
    await JournalMediaStore.put({ id: 'p-flush', type: 'audio', blob: new Blob([new Uint8Array([6])], { type: 'audio/webm' }), mime: 'audio/webm', size: 1, unlinked: true });
    const cur = await IDBAdapter.get('vot-journal', 'v'), done = [];
    cur.list.push({ id: 'e4', created: 1, updated: 1, title: 'f', blocks: [{ id: 'b4', type: 'audio', mediaId: 'p-flush' }] });
    await IDBAdapter.put('vot-journal', 'v', cur);
    const start = IDBDatabase.prototype.transaction;
    const spy = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function(stores, mode, how) {
      const tx = start.call(this, stores, mode, how);
      if (mode === 'readwrite') tx.addEventListener('complete', () => done.push(this.name + ' ' + ((how && how.durability) || 'when it likes')));
      return tx;
    });
    await JournalStore.linkMediaWhenSaved(['p-flush']);
    expect(done).toEqual(['votreader strict', 'vot-journal-media when it likes']);
    const no = vi.spyOn(IDBAdapter, 'settle').mockRejectedValue(new Error('full'));
    await JournalMediaStore.put({ id: 'p-flush', type: 'audio', blob: new Blob([new Uint8Array([6])], { type: 'audio/webm' }), mime: 'audio/webm', size: 1, unlinked: true });
    expect(await JournalStore.linkMediaWhenSaved(['p-flush'])).toEqual([]);      // it keeps its marker, which is safe
    no.mockRestore(); spy.mockRestore();
  });
});
