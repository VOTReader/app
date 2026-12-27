// @ts-nocheck — tests construct partial Bookmark literals to exercise guards
/* BookmarkStore: what is stored, and the one bookmark a page has of it.
   A bookmark is a whole letter or chapter (Corbin 2026-12-26). Before that it was a line or a paragraph, and a page could
   hold several: those records stay as they were made and show as the page's one bookmark. */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BookmarkStore, bkmId } from './bookmark-store.js';
import { IDBAdapter } from './idb-adapter.js';
import { _bookmarkWords } from '../utils/bookmark-source.js';

beforeEach(() => {
  localStorage.clear();
  BookmarkStore._resetForTests({ forceLoaded: true });
});

describe('BookmarkStore — add()', () => {
  it('stamps created and updated timestamps when absent', () => {
    const t0 = Date.now();
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'Beginning' });

    const bm = BookmarkStore.get('b1');
    expect(bm).not.toBeNull();
    expect(bm.id).toBe('b1');
    expect(bm.hlKey).toBe('bible:genesis:1');
    expect(bm.label).toBe('Beginning');
    expect(bm.created).toBeGreaterThanOrEqual(t0);
    expect(bm.updated).toBeGreaterThanOrEqual(t0);
  });

  it('preserves caller-supplied created/updated timestamps', () => {
    const customCreated = 1000;
    const customUpdated = 2000;
    BookmarkStore.add({
      id: 'b1',
      hlKey: 'bible:genesis:1',
      label: 'L',
      created: customCreated,
      updated: customUpdated,
    });

    const bm = BookmarkStore.get('b1');
    expect(bm.created).toBe(customCreated);
    expect(bm.updated).toBe(customUpdated);
  });

  it('stamps the caller\'s object in place (current behavior)', () => {
    // BookmarkStore.add stamps created/updated directly on the caller's
    // bookmark reference (no spread-copy). This is asymmetric with
    // AnnotationStore.add which does spread-copy, but matches the
    // intentional current behavior — pinning it here so a future
    // accidental change is caught.
    /** @type {any} */
    const bm = { id: 'b1', hlKey: 'bible:genesis:1' };

    BookmarkStore.add(bm);

    expect(bm.created).toBeGreaterThan(0);
    expect(bm.updated).toBeGreaterThan(0);
  });

  it('is a no-op when bookmark is null', () => {
    BookmarkStore.add(null);
    expect(BookmarkStore.count()).toBe(0);
  });

  it('is a no-op when bookmark is undefined', () => {
    BookmarkStore.add(undefined);
    expect(BookmarkStore.count()).toBe(0);
  });

  it('rejects bookmarks without id', () => {
    /** @type {any} */
    const noId = { hlKey: 'bible:genesis:1' };
    BookmarkStore.add(noId);
    expect(BookmarkStore.count()).toBe(0);
  });

  it('rejects bookmarks without hlKey', () => {
    /** @type {any} */
    const noKey = { id: 'b1' };
    BookmarkStore.add(noKey);
    expect(BookmarkStore.count()).toBe(0);
  });
});

describe('BookmarkStore — get()', () => {
  it('returns null for an unknown id', () => {
    expect(BookmarkStore.get('never')).toBeNull();
  });

  it('returns the bookmark for a known id', () => {
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'A' });
    BookmarkStore.add({ id: 'b2', hlKey: 'bible:genesis:2', label: 'B' });

    expect(BookmarkStore.get('b1').label).toBe('A');
    expect(BookmarkStore.get('b2').label).toBe('B');
  });
});

describe('BookmarkStore — update()', () => {
  it('patches an existing bookmark and bumps updated', () => {
    BookmarkStore.add({
      id: 'b1',
      hlKey: 'bible:genesis:1',
      label: 'Original',
      created: 1000,
      updated: 1000,
    });
    const before = BookmarkStore.get('b1').updated;

    // TEST3: deterministic clock advance (was a real setTimeout(r,5)); restore the
    // mock before the assertions so a failure can't leak it into later tests.
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(before + 10);
    BookmarkStore.update('b1', { label: 'Patched', thought: 'why' });
    nowSpy.mockRestore();

    const bm = BookmarkStore.get('b1');
    expect(bm.label).toBe('Patched');
    expect(bm.thought).toBe('why');
    expect(bm.created).toBe(1000);                  // untouched
    expect(bm.updated).toBe(before + 1);            // a new name is no new bookmark: its date stays

  });

  it('is a no-op when id is unknown', () => {
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'A' });
    BookmarkStore.update('never', { label: 'X' });

    // Existing bookmark unchanged; no bogus entry created.
    expect(BookmarkStore.count()).toBe(1);
    expect(BookmarkStore.get('b1').label).toBe('A');
  });
});

describe('BookmarkStore — remove()', () => {
  it('deletes the target bookmark', () => {
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'A' });
    BookmarkStore.add({ id: 'b2', hlKey: 'bible:genesis:2', label: 'B' });

    BookmarkStore.remove('b1');

    expect(BookmarkStore.get('b1')).toBeNull();
    expect(BookmarkStore.get('b2')).not.toBeNull();
    expect(BookmarkStore.count()).toBe(1);
  });

  it('is idempotent on unknown id', () => {
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'A' });
    BookmarkStore.remove('never');
    expect(BookmarkStore.count()).toBe(1);
  });
});

describe('BookmarkStore — replaceAll()', () => {
  it('replaces the entire bookmark list', () => {
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'A' });
    BookmarkStore.add({ id: 'b2', hlKey: 'bible:genesis:2', label: 'B' });
    expect(BookmarkStore.count()).toBe(2);

    BookmarkStore.replaceAll([
      { id: 'b3', hlKey: 'bible:exodus:1', label: 'C', created: 1, updated: 1 },
    ]);

    expect(BookmarkStore.count()).toBe(1);
    expect(BookmarkStore.get('b1')).toBeNull();
    expect(BookmarkStore.get('b2')).toBeNull();
    expect(BookmarkStore.get('b3').label).toBe('C');
  });

  it('resets to empty array when given null', () => {
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'A' });

    BookmarkStore.replaceAll(null);

    expect(BookmarkStore.count()).toBe(0);
    expect(BookmarkStore.all()).toEqual([]);
  });

  it('resets to empty array when given a non-array', () => {
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'A' });

    // Implementation guard: `Array.isArray(data) ? data.slice() : []`.
    /** @type {any} */
    const notAnArray = { not: 'an array' };
    BookmarkStore.replaceAll(notAnArray);

    expect(BookmarkStore.count()).toBe(0);
    expect(BookmarkStore.all()).toEqual([]);
  });

  it('copies the input array (caller cannot mutate the cache by mutating its array)', () => {
    /** @type {any} */
    const input = [
      { id: 'b1', hlKey: 'bible:genesis:1', label: 'A', created: 1, updated: 1 },
    ];
    BookmarkStore.replaceAll(input);

    // Mutate the caller's array — should not affect the store.
    input.push({ id: 'b_smuggled', hlKey: 'bible:genesis:2', label: 'X', created: 1, updated: 1 });

    expect(BookmarkStore.count()).toBe(1);
    expect(BookmarkStore.get('b_smuggled')).toBeNull();
  });
});

// W10 (sweep 2026-10-13): an imported list arrived unchecked, and one null or
// hlKey-less entry made a lookup throw while a letter, chapter, study or WTLB
// screen rendered. replaceAll keeps only what add() would accept; the lookups
// step over anything an earlier import already stored.
describe('BookmarkStore — damaged imports (W10)', () => {
  const good = { id: 'b1', hlKey: 'letter:the-wide-path:2', label: 'A', created: 1, updated: 1 };

  it('replaceAll keeps only entries with an id and a string hlKey', () => {
    BookmarkStore.replaceAll(/** @type {any} */ ([
      null, 5, 'x', [], { id: 'b2' }, { hlKey: 'letter:x:1' }, { id: 'b3', hlKey: 42 }, { id: 'b4', hlKey: '' }, good,
    ]));
    expect(BookmarkStore.records()).toEqual([good]);
    expect(BookmarkStore.all().map((b) => b.id)).toEqual(['b1']);
  });

  it('the lookups step over damaged entries already in the store', () => {
    BookmarkStore._cache = /** @type {any} */ ([null, { id: 'b2' }, { id: 'b3', hlKey: 7 }, good]);
    expect(BookmarkStore.ofPage('letter:the-wide-path').id).toBe('b1');
    expect(BookmarkStore.count()).toBe(1);
    expect(BookmarkStore.get('b1').hlKey).toBe('letter:the-wide-path');
    expect(BookmarkStore.get('b2')).toBeNull();
    expect(BookmarkStore.get('nope')).toBeNull();
    BookmarkStore.update('b1', { label: 'B' });
    expect(BookmarkStore.get('b1').label).toBe('B');
    BookmarkStore.remove('b1');
    expect(BookmarkStore.get('b1')).toBeNull();
    expect(BookmarkStore.records()).toHaveLength(3);
  });
});

// Corbin 2026-12-26: "Bookmarks should be just a letter or a chapter, not a portion of either".
describe('BookmarkStore — one bookmark for a page', () => {
  /* One of every kind an earlier version made, by the day it could be made. */
  const OLD = [
    { id: 'page', hlKey: 'letter:the-wide-path', label: 'The Wide Path', created: 10, updated: 10 },
    { id: 'line', hlKey: 'letter:the-wide-path:2:10-40', label: 'Broad is the way of destruction', text: 'Broad is the way of destruction', created: 20, updated: 20 },
    { id: 'named', hlKey: 'letter:the-wide-path:4', label: 'For Dad', text: 'Turn from it, and pass on', thought: 'read it to him', created: 30, updated: 30 },
    { id: 'verse', hlKey: 'bible:john:3:16', label: 'John 3', text: 'For God so loved the world', created: 40, updated: 40 },
    { id: 'verse2', hlKey: 'bible:john:3:3:0-12', label: 'Born again', thought: 'ask Him', created: 5, updated: 50 },
    { id: 'chapter', hlKey: 'bible:psalms:23', label: 'Psalms 23', created: 60, updated: 60 },
    { id: 'study', hlKey: 'study:matthew-5:12-s0', label: 'Matthew 5 (Study)', created: 70, updated: 70 },
    { id: 'study2', hlKey: 'bible:matthew:5:8', label: 'The pure in heart', created: 80, updated: 80 },
    { id: 'wtlb', hlKey: 'wtlb:matters-of-the-heart:0', label: 'Matters of The Heart', created: 90, updated: 90 },
    { id: 'intro', hlKey: 'wtlb:blessed-introduction:3', label: 'Bookmark', created: 100, updated: 100 },
    { id: 'journal', hlKey: 'journal:e1:b7', label: 'my prayer', created: 110, updated: 110 },
  ];
  const seed = () => BookmarkStore.replaceAll(JSON.parse(JSON.stringify(OLD)));
  const stored = () => JSON.parse(JSON.stringify(BookmarkStore.records()));
  beforeEach(() => { globalThis._bookmarkWords = _bookmarkWords; });
  afterEach(() => { delete globalThis._bookmarkWords; });

  it('shows every old bookmark as its letter or chapter, once', () => {
    seed();
    expect(BookmarkStore.all().map((b) => b.hlKey)).toEqual(['letter:the-wide-path', 'bible:john:3', 'bible:psalms:23',
      'study:matthew-5', 'wtlb:matters-of-the-heart', 'wtlb:blessed-introduction', 'journal:e1']);
    expect(BookmarkStore.count()).toBe(7);
    expect(stored()).toEqual(OLD);   // and nothing stored was touched
  });

  it('keeps what he typed: names and thoughts, not the words the app quoted for him', () => {
    seed();
    const letter = BookmarkStore.ofPage('letter:the-wide-path');
    expect(letter).toMatchObject({ id: 'named', label: 'For Dad', thought: 'read it to him', created: 30, updated: 30, ids: ['page', 'line', 'named'] });
    expect(BookmarkStore.ofPage('bible:john:3')).toMatchObject({ label: 'Born again', thought: 'ask Him' });
    expect(BookmarkStore.ofPage('bible:psalms:23').label).toBe('Psalm 23');
    expect(BookmarkStore.ofPage('wtlb:blessed-introduction').label).toBe('Introduction');
    BookmarkStore.update('named', { label: 'For Dad' });
    BookmarkStore.add({ id: 'more', hlKey: 'bible:john:3:30', label: 'He must increase', thought: 'and I decrease', created: 200, updated: 200 });
    expect(BookmarkStore.ofPage('bible:john:3')).toMatchObject({ label: 'He must increase\u00a0· Born again', thought: 'and I decrease\nask Him' });
  });

  it('answers for any key on the page, and for no neighbor', () => {
    seed();
    expect(BookmarkStore.ofPage('bible:john:3:99').hlKey).toBe('bible:john:3');
    expect(BookmarkStore.ofPage('bible:matthew:5').hlKey).toBe('study:matthew-5');
    for (const k of ['bible:john:30', 'bible:john:1', 'letter:the-wide', 'letter:the-wide-path-two', 'wtlb:introduction', 'study:matthew-50']) expect(BookmarkStore.ofPage(k)).toBeNull();
  });

  it('nobody loses his place: the page knows the lines it was marked at, the newest first', () => {
    seed();
    const at = (k) => BookmarkStore.ofPage(k).places.map((p) => [p.key, p.name]);
    expect(at('letter:the-wide-path')).toEqual([['letter:the-wide-path:4', '“Turn from it, and pass on”'], ['letter:the-wide-path:2:10-40', '“Broad is the way of destruction”']]);
    expect(at('bible:john:3')).toEqual([['bible:john:3:3:0-12', 'verse 3'], ['bible:john:3:16', 'verse 16']]);
    expect(at('study:matthew-5')).toEqual([['bible:matthew:5:8', 'verse 8'], ['study:matthew-5:12-s0', 'verse 12']]);
    expect(at('bible:psalms:23')).toEqual([]);
    expect(BookmarkStore.ofPage('letter:the-wide-path').places[0].text).toBe('Turn from it, and pass on');
  });

  it('two marks in one paragraph are two places, and a name given to all of them names none', () => {
    BookmarkStore.replaceAll([{ id: 'a', hlKey: 'letter:x:4:1-9', label: 'One', created: 1, updated: 1 }, { id: 'b', hlKey: 'letter:x:4', label: 'Two', created: 2, updated: 2 },
      { id: 'c', hlKey: 'letter:x:7', label: 'Three', created: 3, updated: 3 }]);
    expect(BookmarkStore.get('a').places.map((p) => p.said)).toEqual(['Three', 'Two', 'One']);
    BookmarkStore.update('a', { label: 'Hope' });
    expect(BookmarkStore.get('a').places.map((p) => p.name)).toEqual(['“Hope”', 'place 2', 'place 3']);
  });

  it('a new name goes on every record of the page, and keeps its date, its thoughts and its places', () => {
    seed();
    const before = BookmarkStore.get('line');
    BookmarkStore.update('line', { label: 'The narrow gate' });
    const but = (/** @type {any} */ b) => ({ ...b, whole: '', places: b.places.map((/** @type {any} */ p) => ({ ...p, said: '', his: '' })) });   // what he says of a place holds the name
    expect(but(BookmarkStore.get('page'))).toEqual(but({ ...before, label: 'The narrow gate', updated: 31 }));
    expect(stored().filter((b) => b.label === 'The narrow gate').map((b) => [b.id, b.updated])).toEqual([['page', 11], ['line', 21], ['named', 31]]);
    expect(BookmarkStore.ofPage('bible:john:3').label).toBe('Born again');
  });

  /* The name is written while it is typed (use-kept-name.js), so Cancel comes after a write: it gave every record the names of all. */
  it('a name taken back: each record of the page has its own again, whatever the page was called meanwhile', () => {
    const own = (recs) => recs.map((b) => ({ ...b, updated: 0 }));
    for (const id of ['line', 'verse', 'chapter']) {
      for (const name of ['Prayer', 'bookmark', 'the wide path']) {   // the last two are read as the page's own title
        seed();
        const back = BookmarkStore.update(id, { label: name });
        BookmarkStore.update(id, { label: name + ' for Anna' });
        back();
        expect(own(stored()), id + ', ' + name).toEqual(own(OLD));
      }
    }
    const kept = [{ id: 'n', hlKey: 'letter:x', label: 'Mine', named: true, created: 1, updated: 1 }, { id: 'o', hlKey: 'letter:x:4', created: 1, updated: 1 }];
    BookmarkStore.replaceAll(kept);
    BookmarkStore.update('n', { label: 'Other' })();
    expect(own(stored())).toEqual(own(kept));
    expect(BookmarkStore.update('gone', { label: 'Other' })()).toBeUndefined();
    expect(own(stored())).toEqual(own(kept));
  });

  it('a delete takes the whole page and nothing else', () => {
    seed();
    BookmarkStore.remove('line');
    expect(BookmarkStore.ofPage('letter:the-wide-path')).toBeNull();
    expect(stored()).toEqual(OLD.slice(3));
  });

  it('a quoted line that cannot be told from a name is shown under the title, never dropped', () => {
    const cut = 'w'.repeat(117) + '...', words = 'Enter through the narrow gate';
    BookmarkStore.replaceAll([
      { id: 'cut', hlKey: 'letter:x:1:0-300', label: cut, created: 1, updated: 1 },
      { id: 'maybe', hlKey: 'letter:x:2:5-' + (5 + words.length), label: words, created: 2, updated: 2 },
      { id: 'short', hlKey: 'letter:x:3:5-60', label: 'Hold on', created: 3, updated: 3 },
    ]);
    expect(BookmarkStore.ofPage('letter:x')).toMatchObject({ label: 'Hold on', thought: words });
  });
});

describe('BookmarkStore — restore() (0610: Undo after a delete)', () => {
  const seed = () => {
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'One', created: 1, updated: 1 });
    BookmarkStore.add({ id: 'b2', hlKey: 'bible:genesis:2', label: 'Two', thought: 'why', created: 2, updated: 3 });
    BookmarkStore.add({ id: 'b3', hlKey: 'bible:genesis:3', label: 'Three', created: 4, updated: 4 });
  };
  it('puts the same record back at its old place in the list', () => {
    seed();
    const before = JSON.parse(JSON.stringify(BookmarkStore.all()));
    const rec = BookmarkStore.get('b2');
    BookmarkStore.remove('b2');
    BookmarkStore.restore(rec, 1);
    expect(JSON.parse(JSON.stringify(BookmarkStore.all()))).toEqual(before);
  });
  it('is a no-op when the id is already there, and clamps an index past the end', () => {
    seed();
    BookmarkStore.restore({ id: 'b1', hlKey: 'x', label: 'dup' }, 0);
    expect(BookmarkStore.all().map((b) => b.id)).toEqual(['b1', 'b2', 'b3']);
    const rec = BookmarkStore.get('b3');
    BookmarkStore.remove('b3');
    BookmarkStore.restore(rec, 99);
    expect(BookmarkStore.all().map((b) => b.id)).toEqual(['b1', 'b2', 'b3']);
  });
});

// tests-9 item 15: the _shouldDefer true sides (pending state), the restore
// guard / NaN-index sides, and bkmId — all uncovered at the re-check.
describe('BookmarkStore — pending-state deferral (tests-9 item 15)', () => {
  it('queues add/update/remove/restore/replaceAll on the overlay, nothing durable', () => {
    BookmarkStore._resetForTests();
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'One', created: 1, updated: 1 });
    expect(BookmarkStore.all().map((b) => b.id)).toEqual(['b1']);
    BookmarkStore.update('b1', { label: 'Uno' });
    expect(BookmarkStore.get('b1').label).toBe('Uno');
    BookmarkStore.add({ id: 'b2', hlKey: 'bible:genesis:2', label: 'Two', created: 2, updated: 2 });
    BookmarkStore.remove('b2');
    expect(BookmarkStore.all().map((b) => b.id)).toEqual(['b1']);
    const rec = BookmarkStore.get('b1');
    BookmarkStore.remove('b1');
    BookmarkStore.restore(rec, 0);
    expect(BookmarkStore.all().map((b) => b.id)).toEqual(['b1']);
    BookmarkStore.replaceAll([{ id: 'b3', hlKey: 'bible:exodus:1', label: 'Three', created: 3, updated: 3 }]);
    expect(BookmarkStore.all().map((b) => b.id)).toEqual(['b3']);
    expect(BookmarkStore._queue.map((q) => q.op)).toEqual(['add', 'update', 'add', 'remove', 'remove', 'restore', 'replaceAll']);
    // Nothing durable: a forced reload from the real backing store is empty.
    BookmarkStore._resetForTests({ forceLoaded: true });
    expect(BookmarkStore.all()).toEqual([]);
  });

  it('a name given before the stored bookmarks are read, and taken back after: the page\'s old ones have their own again too', async () => {
    let read = () => {};
    const get = vi.spyOn(IDBAdapter, 'get').mockReturnValue(new Promise((r) => { read = r; }));
    try {
      BookmarkStore._resetForTests();
      const loaded = BookmarkStore._hydrate(), labels = () => BookmarkStore.records().map((b) => b.label);
      BookmarkStore.add({ id: 'new', hlKey: 'bible:genesis:1', label: 'Genesis 1', created: 2, updated: 2 });
      const back = BookmarkStore.update('new', { label: 'Beginning' });
      read([{ id: 'old', hlKey: 'bible:genesis:1:3', label: 'Let there be light', created: 1, updated: 1 }]);
      await loaded;
      expect(labels()).toEqual(['Beginning', 'Beginning']);
      back();
      expect(labels()).toEqual(['Let there be light', 'Genesis 1']);
    } finally { get.mockRestore(); }
  });
});

describe('BookmarkStore — restore() guards (tests-9 item 15)', () => {
  it('is a no-op for a null, empty, or keyless record', () => {
    BookmarkStore.restore(null);
    BookmarkStore.restore(undefined);
    BookmarkStore.restore(/** @type {any} */ ({}));
    BookmarkStore.restore(/** @type {any} */ ({ id: 'b1' }));
    expect(BookmarkStore.count()).toBe(0);
  });

  it('lands a NaN index at the end of the list', () => {
    BookmarkStore.add({ id: 'b1', hlKey: 'bible:genesis:1', label: 'One', created: 1, updated: 1 });
    BookmarkStore.add({ id: 'b2', hlKey: 'bible:genesis:2', label: 'Two', created: 2, updated: 2 });
    BookmarkStore.add({ id: 'b3', hlKey: 'bible:genesis:3', label: 'Three', created: 3, updated: 3 });
    const rec = BookmarkStore.get('b3');
    BookmarkStore.remove('b3');
    BookmarkStore.restore(rec, NaN);
    expect(BookmarkStore.all().map((b) => b.id)).toEqual(['b1', 'b2', 'b3']);
  });
});

describe('bkmId (tests-9 item 15)', () => {
  it('mints bkm_<millis>_<4-base36> ids, unique per call', () => {
    const a = bkmId();
    const b = bkmId();
    expect(a).toMatch(/^bkm_\d+_[a-z0-9]{4}$/);
    expect(b).toMatch(/^bkm_\d+_[a-z0-9]{4}$/);
    expect(a).not.toBe(b);
  });
});
