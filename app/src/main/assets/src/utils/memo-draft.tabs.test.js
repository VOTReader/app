// @ts-nocheck
/* One recording, two tabs (refuters of 2026-12-27): the take one tab had in Review stood in the other under "voice notes that
   are not in any entry"; Delete there left the first tab's Save with nothing behind it, and "Put it in an entry" put it in
   two. Each tab is this module loaded afresh; the browser's locks, the journal on the disk and the media are one. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

let locks, onDisk, media;
/** The browser's lock manager, as far as it is asked here. */
function lockManager() {
  const held = new Set();
  return {
    held,
    request: async (name, opts, run) => {
      if (typeof opts === 'function') return opts({ name });
      if (held.has(name)) return run(null);
      held.add(name);
      try { return await run({ name }); } finally { held.delete(name); }
    },
    query: async () => ({ held: [...held].map((name) => ({ name })) }),
  };
}
const tab = async () => { vi.resetModules(); return import('./memo-draft.js'); };
const soon = () => new Promise((r) => setTimeout(r, 5));

beforeEach(() => {
  locks = lockManager(); onDisk = []; media = new Set(['t']);
  Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
  globalThis.JournalStore = { whenSaved: async () => true, withSavesHeld: (fn) => locks.request('vot-store:vot-journal', fn), mediaIdsOnDisk: async () => onDisk, collectAllMediaIds: () => [] };
  globalThis.JournalMediaStore = { delete: async (id) => { media.delete(id); } };
});
afterEach(() => { delete navigator.locks; delete globalThis.JournalStore; delete globalThis.JournalMediaStore; });

describe('a recording is in one tab’s hands at a time', () => {
  it('while one tab has the take in Review another neither offers it, nor deletes it, nor puts it in an entry', async () => {
    const a = await tab(), b = await tab();
    a.holdTake('t');
    expect(await b.notInHand([{ id: 't' }, { id: 'u' }])).toEqual([{ id: 'u' }]);
    await b.dropMedia('t');
    expect([...media]).toEqual(['t']);
    expect(await b.takeUp('t')).toBe(false);
    expect(await a.notInHand([{ id: 't' }]), 'nor does this one').toEqual([]);
    a.letTakeGo('t', true);
    await soon();
    expect(await b.notInHand([{ id: 't' }])).toEqual([{ id: 't' }]);
  });

  it('put in an entry in two tabs at once, it goes into one; and into no second one afterwards', async () => {
    const a = await tab(), b = await tab();
    expect(await Promise.all([a.takeUp('t'), b.takeUp('t')])).toEqual([true, false]);
    onDisk = ['t'];                                              // the entry of the first tab is saved
    a.letTakeGo('t');
    await soon();
    expect(await b.takeUp('t')).toBe(false);
    await b.dropMedia('t');
    expect([...media], 'deleted from a list that had not heard of it').toEqual(['t']);
    expect(b.takeInHand('t')).toBe(false);
  });

  it('a photo cut from an entry stays while the disk names it, and where the disk does not say; else it goes, one in this tab’s own hands too', async () => {
    const a = await tab();
    onDisk = ['t'];
    await a.dropMedia('t', true);
    expect([...media]).toEqual(['t']);
    globalThis.JournalStore.mediaIdsOnDisk = async () => { throw new Error('DataError'); };
    await expect(a.dropMedia('t', true)).rejects.toThrow('DataError');
    expect([...media]).toEqual(['t']);
    globalThis.JournalStore.mediaIdsOnDisk = async () => [];
    a.holdTake('t');
    await a.dropMedia('t', true);
    expect([...media]).toEqual([]);
    await soon();
    expect([...locks.held]).toEqual([]);
  });

  it('a browser with no locks to ask: this tab’s own hands alone, as before', async () => {
    delete navigator.locks;
    const a = await tab();
    globalThis.JournalStore.withSavesHeld = (fn) => fn();
    a.holdTake('t');
    expect(await a.notInHand([{ id: 't' }, { id: 'u' }])).toEqual([{ id: 'u' }]);
    a.letTakeGo('t');
    expect(await a.takeUp('t')).toBe(true);
    a.letTakeGo('t');
    await a.dropMedia('t');
    expect([...media]).toEqual([]);
  });
});
