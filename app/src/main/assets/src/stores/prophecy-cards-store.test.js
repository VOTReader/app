/* ProphecyCardsStore — getAll/getOne/setOne/setAll tests.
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
    ProphecyCardsStore.setOne('a', true);
    ProphecyCardsStore.setOne('b', true);
    expect(ProphecyCardsStore.getAll()).toEqual({ a: true, b: true });
  });

  it('returns a defensive copy (mutating it does not affect cache)', () => {
    ProphecyCardsStore.setOne('a', true);
    const copy = ProphecyCardsStore.getAll();
    copy.smuggled = true;
    expect(ProphecyCardsStore.getOne('smuggled')).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   getOne()
   ═══════════════════════════════════════════════════════════════════ */

describe('ProphecyCardsStore — getOne()', () => {
  it('returns false for missing key', () => {
    expect(ProphecyCardsStore.getOne('missing')).toBe(false);
  });

  it('returns true for set key', () => {
    ProphecyCardsStore.setOne('x', true);
    expect(ProphecyCardsStore.getOne('x')).toBe(true);
  });

  it('returns false for deleted key', () => {
    ProphecyCardsStore.setOne('x', true);
    ProphecyCardsStore.setOne('x', false);
    expect(ProphecyCardsStore.getOne('x')).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   setOne() — mutation
   ═══════════════════════════════════════════════════════════════════ */

describe('ProphecyCardsStore — setOne()', () => {
  it('sets a key to true', () => {
    ProphecyCardsStore.setOne('card1', true);
    expect(ProphecyCardsStore.getOne('card1')).toBe(true);
  });

  it('keeps false: a card collapsed by hand stays collapsed (absent would reopen it)', () => {
    ProphecyCardsStore.setOne('card1', true);
    ProphecyCardsStore.setOne('card1', false);
    expect(ProphecyCardsStore.getAll()).toEqual({ card1: false });
    expect(ProphecyCardsStore.getOne('card1')).toBe(false);
  });

  it('deletes a key when value is 0', () => {
    ProphecyCardsStore.setOne('card1', true);
    // @ts-expect-error — testing defensive falsy handling
    ProphecyCardsStore.setOne('card1', 0);
    expect(ProphecyCardsStore.getOne('card1')).toBe(false);
  });

  it('deletes a key when value is null', () => {
    ProphecyCardsStore.setOne('card1', true);
    ProphecyCardsStore.setOne('card1', null);
    expect(ProphecyCardsStore.getOne('card1')).toBe(false);
  });

  it('no-op when key is empty string', () => {
    const v0 = ProphecyCardsStore.getVersion();
    ProphecyCardsStore.setOne('', true);
    expect(ProphecyCardsStore.getVersion()).toBe(v0);
  });

  it('bumps version on successful mutation', () => {
    const v0 = ProphecyCardsStore.getVersion();
    ProphecyCardsStore.setOne('a', true);
    expect(ProphecyCardsStore.getVersion()).toBe(v0 + 1);
  });

  it('notifies subscribers', () => {
    const spy = vi.fn();
    ProphecyCardsStore.subscribe(spy);
    ProphecyCardsStore.setOne('a', true);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   setAll() — full replacement; keeps true and false
   ═══════════════════════════════════════════════════════════════════ */

describe('ProphecyCardsStore — setAll()', () => {
  it('replaces entire cache', () => {
    ProphecyCardsStore.setOne('old', true);
    ProphecyCardsStore.setAll({ newKey: true });
    expect(ProphecyCardsStore.getOne('old')).toBe(false);
    expect(ProphecyCardsStore.getOne('newKey')).toBe(true);
  });

  it('keeps true and false, drops other falsy values', () => {
    // @ts-expect-error — testing defensive falsy filtering
    ProphecyCardsStore.setAll({ a: true, b: false, c: true, d: 0, e: null, f: undefined });
    expect(ProphecyCardsStore.getAll()).toEqual({ a: true, b: false, c: true });
  });

  it('setAll(null) becomes {}', () => {
    ProphecyCardsStore.setOne('x', true);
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
    ProphecyCardsStore.setOne('x', true);
    ProphecyCardsStore.setAll({});
    expect(ProphecyCardsStore.getAll()).toEqual({});
  });

  it('bumps version', () => {
    const v0 = ProphecyCardsStore.getVersion();
    ProphecyCardsStore.setAll({ a: true });
    expect(ProphecyCardsStore.getVersion()).toBe(v0 + 1);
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

  it('setOne defers in pending state: visible via the overlay, queued for rebase', () => {
    const v0 = ProphecyCardsStore.getVersion();
    ProphecyCardsStore.setOne('card1', true);
    expect(ProphecyCardsStore.getOne('card1')).toBe(true);
    expect(ProphecyCardsStore.getAll()).toEqual({ card1: true });
    expect(ProphecyCardsStore.getVersion()).toBe(v0 + 1);
    expect(ProphecyCardsStore._queue.length).toBe(1);
    expect(ProphecyCardsStore._queue[0].op).toBe('setOne');
  });

  it('setAll defers in pending state: overlay shows the replacement map', () => {
    ProphecyCardsStore.setOne('old', true);
    ProphecyCardsStore.setAll({ a: true, b: false });
    expect(ProphecyCardsStore.getAll()).toEqual({ a: true, b: false });
    expect(ProphecyCardsStore.getOne('old')).toBe(false);
    expect(ProphecyCardsStore._queue.length).toBe(2);
    expect(ProphecyCardsStore._queue[1].op).toBe('setAll');
  });
});
