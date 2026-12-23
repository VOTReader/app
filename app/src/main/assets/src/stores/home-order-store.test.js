/* HomeOrderStore — schema-tolerant merge on read + persist tests.
   ───────────────────────────────────────────────────────────────
   HomeOrderStore.get() MERGES the saved order against the current
   defaults instead of demanding an exact match: saved ids that are
   no longer in DEFAULT_HOME_ORDER are dropped in place, then every
   default id the save is missing is placed beside its default
   neighbour (after the nearest present tile that precedes it in
   DEFAULT_HOME_ORDER, else before the nearest that follows). Only a
   value that isn't an array of strings falls back to
   DEFAULT_HOME_ORDER wholesale.

   Why tolerant, not strict: the old exact-length + full-membership
   check meant a single schema move — adding a 7th home tile, or
   retiring one — silently discarded every user's hand-arranged home
   screen. Per [[user-data-paramount]] a schema change must never
   cost a user their arrangement. The merge keeps the arrangement AND
   keeps the screen renderable, since the result can never carry an
   unknown id or omit a real tile — which is what the fallback was
   guarding in the first place:
     - A schema bump adding a new tile (old saves keep their order,
       the new tile appears beside its default neighbour).
     - A retired tile still sitting in an old save (dropped, the
       rest of the arrangement survives).
     - A corrupted/truncated save (missing ids restored beside their
       neighbours).
     - An import payload with foreign ids (W2.6 import path).
*/

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach } from 'vitest';
import { HomeOrderStore, DEFAULT_HOME_ORDER } from './home-order-store.js';

beforeEach(() => {
  localStorage.clear();
  HomeOrderStore._resetForTests({ forceLoaded: true });
});

describe('HomeOrderStore — DEFAULT_HOME_ORDER constant', () => {
  it('is frozen (Object.isFrozen)', () => {
    expect(Object.isFrozen(DEFAULT_HOME_ORDER)).toBe(true);
  });

  it('is Home as it comes, every card of it (12-22: each can be carried), then the ids older versions knew', () => {
    expect([...DEFAULT_HOME_ORDER]).toEqual([
      'volumes', 'scriptures', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise', 'listening', 'songs', 'library', 'settings', 'history',
    ]);
  });
});

describe('HomeOrderStore — get() schema merge', () => {
  it('returns DEFAULT_HOME_ORDER when no saved data exists', () => {
    const order = HomeOrderStore.get();
    // The fallback path returns the frozen DEFAULT_HOME_ORDER itself
    // (or a structurally identical array). Verify contents match.
    expect(order).toEqual([...DEFAULT_HOME_ORDER]);
    expect(order.length).toBe(DEFAULT_HOME_ORDER.length);
  });

  it('returns a full valid permutation as-is', () => {
    // Same length, same id set, different order.
    const customOrder = ['garden', 'settings', 'library', 'history', 'listening', 'volumes', 'resume', 'answers', 'surprise', 'scriptures', 'studies', 'songs', 'web'];
    HomeOrderStore.set(customOrder);

    const order = HomeOrderStore.get();
    expect(order).toEqual(customOrder);
  });

  it('GROWS: an order made while only the four doors could move keeps every other card where it stood (12-22)', () => {
    // Corbin 12-22: "All elements should be draggable". Scripture Web, The Garden and Surprise me stood under the doors: so they
    // stand until they are carried, whatever the order of the doors, with Continue reading and the plan's row between.
    const onHome = (/** @type {string[]} */ o) => o.filter((id) => !['listening', 'songs', 'library', 'settings', 'history'].includes(id));
    /** @type {any} */ (HomeOrderStore)._cache = ['studies', 'answers', 'scriptures', 'volumes', 'listening', 'songs', 'library', 'settings', 'history'];
    expect(onHome(HomeOrderStore.get())).toEqual(['studies', 'answers', 'scriptures', 'volumes', 'resume', 'web', 'garden', 'surprise']);
    /** @type {any} */ (HomeOrderStore)._cache = ['settings', 'scriptures', 'library', 'history', 'listening', 'songs', 'volumes', 'answers', 'studies'];
    expect(onHome(HomeOrderStore.get())).toEqual(['scriptures', 'volumes', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise']);
  });

  it('an order from the hours Continue reading and the plan were two cards on top: their one row goes under the doors, the rest stays (12-22)', () => {
    // Corbin: "They sit at the top and seem to detract from the volumes of truth, which we want to be front and center".
    /** @type {any} */ (HomeOrderStore)._cache = ['now', 'plan', 'volumes', 'scriptures', 'answers', 'studies', 'web', 'garden', 'surprise', 'listening', 'songs', 'library', 'settings', 'history'];
    expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);
    /** @type {any} */ (HomeOrderStore)._cache = ['plan', 'garden', 'studies', 'now', 'volumes', 'scriptures', 'answers', 'web', 'surprise', 'listening', 'songs', 'library', 'settings', 'history'];
    expect(HomeOrderStore.get().slice(0, 8)).toEqual(['garden', 'studies', 'volumes', 'scriptures', 'answers', 'resume', 'web', 'surprise']);
  });

  it('GROWS: a save predating a new tile keeps its arrangement, the tile joins its neighbour', () => {
    // The shape every install has on the day a tile is ADDED: the save
    // is a custom arrangement of the ids that existed then, and knows
    // nothing about the newcomer — how every install met 'answers' on
    // 2026-09-22. It lands after 'scriptures', its default predecessor,
    // wherever the reader moved that — not below Settings and History.
    /** @type {any} */ (HomeOrderStore)._cache = [
      'settings', 'library', 'history', 'listening', 'volumes', 'scriptures', 'studies',
    ];

    expect(HomeOrderStore.get()).toEqual(
      ['settings', 'library', 'history', 'listening', 'songs', 'volumes', 'scriptures', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise']);
  });

  it('GROWS: Songs of the Letters joins right after the Listening Library, wherever the reader moved it', () => {
    // How every install meets 'songs' (2026-09-25): no migration, the merge
    // places it after its default predecessor.
    /** @type {any} */ (HomeOrderStore)._cache = [
      'history', 'listening', 'volumes', 'scriptures', 'answers', 'studies', 'library', 'settings',
    ];
    expect(HomeOrderStore.get()).toEqual(
      ['history', 'listening', 'songs', 'volumes', 'scriptures', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise', 'library', 'settings']);
    /** @type {any} */ (HomeOrderStore)._cache = [
      'volumes', 'scriptures', 'answers', 'studies', 'listening', 'library', 'settings', 'history',
    ];
    expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);
    expect(DEFAULT_HOME_ORDER.indexOf('songs')).toBe(DEFAULT_HOME_ORDER.indexOf('listening') + 1);
  });

  it('GROWS on the untouched default: a new tile lands exactly where the default puts it', () => {
    /** @type {any} */ (HomeOrderStore)._cache = [
      'volumes', 'scriptures', 'studies', 'listening', 'library', 'settings', 'history',
    ];
    expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);
  });

  it('GROWS by two at once (a save older than listening AND answers)', () => {
    /** @type {any} */ (HomeOrderStore)._cache = [
      'settings', 'library', 'history', 'volumes', 'scriptures', 'studies',
    ];
    expect(HomeOrderStore.get()).toEqual(
      ['settings', 'library', 'history', 'volumes', 'scriptures', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise', 'listening', 'songs']);
  });

  it('SHRINKS: a retired id is dropped in place, the rest of the arrangement survives', () => {
    // The shape every install has on the day a tile is REMOVED — the
    // saved order still names it. Dropping it must not cost the user
    // the others, and must not add anything.
    /** @type {any} */ (HomeOrderStore)._cache = [
      'settings', 'retired-tile', 'library', 'history', 'listening', 'volumes', 'scriptures', 'answers', 'studies',
    ];

    expect(HomeOrderStore.get()).toEqual(
      ['settings', 'library', 'history', 'listening', 'songs', 'volumes', 'scriptures', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise']);
  });

  it('drops a foreign id from an import payload the same way', () => {
    /** @type {any} */ (HomeOrderStore)._cache = [
      'history', 'settings', 'library', 'listening', 'studies', 'answers', 'scriptures', 'foreign-id',
    ];

    // 'volumes' was never in the save, and nothing precedes it by default: before 'scriptures', the nearest that follows it.
    expect(HomeOrderStore.get()).toEqual(
      ['history', 'settings', 'library', 'listening', 'songs', 'studies', 'answers', 'volumes', 'scriptures', 'resume', 'web', 'garden', 'surprise']);
  });

  it('dedupes a corrupted save and restores the missing ids beside their neighbours', () => {
    /** @type {any} */ (HomeOrderStore)._cache = ['volumes', 'volumes', 'history'];

    expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);
  });

  it('falls back to DEFAULT when saved value is not an array', () => {
    // Non-array data → Array.isArray check fails first.
    /** @type {any} */ (HomeOrderStore)._cache = { not: 'an array' };

    const order = HomeOrderStore.get();
    expect(order).toEqual([...DEFAULT_HOME_ORDER]);
  });

  it('falls back to DEFAULT when the saved array holds non-strings', () => {
    // Nothing here is a tile id, so a merge would be guesswork —
    // the whole value is untrustworthy.
    /** @type {any} */ (HomeOrderStore)._cache = ['volumes', 42, 'history'];
    expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);

    /** @type {any} */ (HomeOrderStore)._cache = [{ id: 'volumes' }, null];
    expect(HomeOrderStore.get()).toEqual([...DEFAULT_HOME_ORDER]);
  });
});

describe('HomeOrderStore — set()', () => {
  it('persists a valid order', () => {
    const customOrder = ['history', 'settings', 'library', 'listening', 'songs', 'surprise', 'garden', 'web', 'studies', 'answers', 'scriptures', 'volumes', 'resume'];
    HomeOrderStore.set(customOrder);

    expect(HomeOrderStore.get()).toEqual(customOrder);
  });

  it('persists a defensive COPY — caller cannot mutate the cache by mutating its input', () => {
    /** @type {any} */
    const input = [...DEFAULT_HOME_ORDER];
    HomeOrderStore.set(input);

    // Mutate the caller's array — the saved data should not change.
    input.push('smuggled');

    const stored = HomeOrderStore.get();
    // The stored order still matches DEFAULT_HOME_ORDER (the input's
    // mutation didn't bleed in).
    expect(stored.length).toBe(DEFAULT_HOME_ORDER.length);
    expect(stored).toEqual([...DEFAULT_HOME_ORDER]);
  });

  it('coerces non-array input to an empty array (which then merges to the full DEFAULT)', () => {
    /** @type {any} */
    const notAnArray = 'not-an-array';
    HomeOrderStore.set(notAnArray);

    // The cache holds `[]` after the coercion; get() finds nothing to
    // keep, so every default id is placed → DEFAULT_HOME_ORDER.
    const order = HomeOrderStore.get();
    expect(order).toEqual([...DEFAULT_HOME_ORDER]);
  });
});
