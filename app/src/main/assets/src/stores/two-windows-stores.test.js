/* lw-data-8: the two small stores that two windows on one profile used to overwrite whole.
   Reproduced in Chrome (lanes/lw-data/out/walk/two-windows.mjs): a prophecy card collapsed in one window and a
   recent visit in either were gone after the other window saved. Each "window" is its own module graph over one
   shared in-memory IDB, under the navigator.locks shim (vitest.setup.js): the real stores, not copies. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mergeRecentNavStore, recentNavSig, mergeStateStore } from './store-merge.js';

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

describe('mergeRecentNavStore', () => {
  const it3 = (id, ts) => ({ kind: 'letter', letterId: id, ts });
  it('the same item in both: the later visit, once', () => {
    const out = mergeRecentNavStore([it3('x', 1)], [it3('x', 5)], [it3('x', 3)]);
    expect(out).toEqual([it3('x', 5)]);
  });
  it('dropped by the other window at the cap (held at the base visit): stays dropped', () => {
    expect(mergeRecentNavStore([it3('x', 1), it3('y', 2)], [it3('x', 1), it3('y', 2)], [it3('y', 2)])).toEqual([it3('y', 2)]);
  });
  it('dropped here, still at its base visit there: stays dropped; revisited there: back', () => {
    expect(mergeRecentNavStore([it3('x', 1)], [], [it3('x', 1)])).toEqual([]);
    expect(mergeRecentNavStore([it3('x', 1)], [], [it3('x', 9)])).toEqual([it3('x', 9)]);
  });
  it('caps at 30 and nothing stored yet is this window\'s list', () => {
    const many = Array.from({ length: 40 }, (_, i) => it3('n' + i, i));
    expect(mergeRecentNavStore(null, many, many)).toHaveLength(30);
    expect(mergeRecentNavStore(null, [it3('a', 1)], undefined)).toEqual([it3('a', 1)]);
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
