/* ProphecyCardsStore — getAll/setAll tests.
   ──────────────────────────────────────────────────────────
   Record<string, boolean> map where true = expanded, false = collapsed
   by hand, absent = expanded (ProphecyCard's default). setAll() keeps
   true and false and drops other falsy values. getAll() returns a
   defensive copy.
*/

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ProphecyCardsStore } from './prophecy-cards-store.js';

beforeEach(() => {
  localStorage.clear();
  ProphecyCardsStore._resetForTests({ forceLoaded: true });
});

/* ═══════════════════════════════════════════════════════════════════
   getAll() — defensive copy
   ═══════════════════════════════════════════════════════════════════ */

describe('ProphecyCardsStore — getAll()', () => {
  it('returns {} on empty store', () => {
    expect(ProphecyCardsStore.getAll()).toEqual({});
  });

  it('returns all truthy keys', () => {
    ProphecyCardsStore.setAll({ a: true, b: true });
    expect(ProphecyCardsStore.getAll()).toEqual({ a: true, b: true });
  });

  it('returns a defensive copy (mutating it does not affect cache)', () => {
    ProphecyCardsStore.setAll({ a: true });
    const copy = ProphecyCardsStore.getAll();
    copy.smuggled = true;
    expect(ProphecyCardsStore.getAll()).toEqual({ a: true });
  });
});

/* ═══════════════════════════════════════════════════════════════════
   setAll() — full replacement; keeps true and false
   ═══════════════════════════════════════════════════════════════════ */

describe('ProphecyCardsStore — setAll()', () => {
  it('replaces entire cache', () => {
    ProphecyCardsStore.setAll({ old: true });
    ProphecyCardsStore.setAll({ newKey: true });
    expect(ProphecyCardsStore.getAll()).toEqual({ newKey: true });
  });

  it('keeps true and false, drops other falsy values', () => {
    // @ts-expect-error — testing defensive falsy filtering
    ProphecyCardsStore.setAll({ a: true, b: false, c: true, d: 0, e: null, f: undefined });
    expect(ProphecyCardsStore.getAll()).toEqual({ a: true, b: false, c: true });
  });

  it('setAll(null) becomes {}', () => {
    ProphecyCardsStore.setAll({ x: true });
    ProphecyCardsStore.setAll(null);
    expect(ProphecyCardsStore.getAll()).toEqual({});
  });

  it('setAll(undefined) becomes {}', () => {
    ProphecyCardsStore.setAll(undefined);
    expect(ProphecyCardsStore.getAll()).toEqual({});
  });

  it('setAll(non-object) becomes {}', () => {
    // @ts-expect-error — testing defensive non-object handling
    ProphecyCardsStore.setAll('string');
    expect(ProphecyCardsStore.getAll()).toEqual({});
  });

  it('setAll([]) becomes {} (arrays are not plain objects)', () => {
    // @ts-expect-error — testing defensive array handling
    ProphecyCardsStore.setAll([]);
    expect(ProphecyCardsStore.getAll()).toEqual({});
  });

  it('setAll({}) is valid empty map', () => {
    ProphecyCardsStore.setAll({ x: true });
    ProphecyCardsStore.setAll({});
    expect(ProphecyCardsStore.getAll()).toEqual({});
  });

  it('bumps version', () => {
    const v0 = ProphecyCardsStore.getVersion();
    ProphecyCardsStore.setAll({ a: true });
    expect(ProphecyCardsStore.getVersion()).toBe(v0 + 1);
  });

  it('notifies subscribers', () => {
    const spy = vi.fn();
    ProphecyCardsStore.subscribe(spy);
    ProphecyCardsStore.setAll({ a: true });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   Deferred writes while hydration is pending (tests-9 item 11)
   ═══════════════════════════════════════════════════════════════════ */

describe('ProphecyCardsStore — deferred writes (pending hydration)', () => {
  beforeEach(() => {
    // No forceLoaded: the store sits in 'pending' until IDB hydrates, so
    // writes must queue + surface on the pending overlay instead of
    // writing through.
    ProphecyCardsStore._resetForTests();
  });

  it('setAll defers in pending state: overlay shows the replacement map', () => {
    const v0 = ProphecyCardsStore.getVersion();
    ProphecyCardsStore.setAll({ old: true });
    expect(ProphecyCardsStore.getVersion()).toBe(v0 + 1);
    ProphecyCardsStore.setAll({ a: true, b: false });
    expect(ProphecyCardsStore.getAll()).toEqual({ a: true, b: false });
    expect(ProphecyCardsStore._queue.length).toBe(2);
    expect(ProphecyCardsStore._queue[1].op).toBe('setAll');
  });
});
