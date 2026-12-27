/* W7.1 — LinkStore._normalize malformed-record guard.
   ───────────────────────────────────────────────────
   The legacy {a,b} → {source,target} conversion was RETIRED in W7.1: live
   data is already in the {source,target} shape, and future shape changes go
   through the CachedStore versioned-migration framework, not an ad-hoc
   one-shot. What survives is the real-data guard — _normalize drops malformed
   records (any non-object, or any link missing a source.key / target.key). An
   ancient {a,b}-only record that surfaced via an old import now lacks
   source/target keys and is simply dropped.

   No mocks (per [[dont-over-mock]]) — real LinkStore + jsdom localStorage.
*/

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { LinkStore, persistLink, lnkId, hlId } from './link-store.js';
import { mergeArrayStore } from './store-merge.js';
import { StorageHealth } from '../utils/storage-health.js';

// Build a typed endpoint for persistLink — coerces the literal so
// `type: 'bible'` narrows to the LinkEndpoint union instead of widening to
// string. Pure type-level coercion at the call site.
/** @param {any} x @returns {import('./link-store.js').LinkEndpoint} */
const ep = (x) => /** @type {any} */ (x);

beforeEach(() => {
  localStorage.clear();
  LinkStore._resetForTests({ forceLoaded: true });
});

// Pending-state writes live here, FIRST in the file, on purpose: the
// post-hydration subscriber in link-store.js is a one-shot that unsubscribes
// the first time a bump lands while the store is loaded, so a bump while the
// store is still hydrating is only observable before any loaded-state bump
// in this file has fired it.
describe('LinkStore — writes while the store is still hydrating (pending state)', () => {
  const pend = (/** @type {string} */ id) => ({
    id,
    source: { type: 'bible', key: 'bible:genesis:1:1', label: 'Gen 1:1' },
    target: { type: 'letter', key: 'letter:a:0', label: 'A' },
    created: 1,
  });

  it('loads the pending overlay, not the durable list, while hydrating', () => {
    LinkStore._resetForTests(); // pending: _cache null, _pendingCache null
    expect(LinkStore.getState()).toBe('pending');
    expect(LinkStore.all()).toEqual([]); // _pendingCache null → []
    LinkStore.add(/** @type {any} */ (pend('p1')));
    expect(LinkStore._queue.map((o) => o.op)).toEqual(['add']);
    expect(LinkStore.all().map((l) => l.id)).toEqual(['p1']); // overlay
  });

  it('queues every mutation while pending and leaves the durable list alone', () => {
    LinkStore._resetForTests(); // pending
    LinkStore.add(/** @type {any} */ (pend('p1')));
    LinkStore.remove('p1');
    LinkStore.restore(/** @type {any} */ (pend('p1')), 0);
    LinkStore.replaceAll(/** @type {any} */ ([pend('p2'), pend('p3')]));
    expect(LinkStore._queue.map((o) => o.op)).toEqual(['add', 'remove', 'restore', 'replaceAll']);
    expect(LinkStore.all().map((l) => l.id)).toEqual(['p2', 'p3']); // overlay
    // Nothing was durable: a fresh loaded read finds an empty store.
    LinkStore._resetForTests({ forceLoaded: true });
    expect(LinkStore.all()).toEqual([]);
  });

  it('a bump while hydrating does not prune the pending overlay', () => {
    LinkStore._resetForTests(); // pending
    // A malformed record queued while pending sits in the overlay untouched:
    // the post-hydration subscriber only normalizes once the store is loaded.
    LinkStore.add(/** @type {any} */ ({ id: 'p_bad' }));
    LinkStore._bump();
    expect(LinkStore.all().map((l) => l.id)).toEqual(['p_bad']);
  });
});

describe('LinkStore._normalize — malformed-record guard', () => {
  it('passes a modern {source, target} record through unchanged', () => {
    const modern = {
      id: 'lnk_modern',
      source: { type: 'bible', key: 'bible:genesis:1:1', label: 'Gen 1:1' },
      target: { type: 'letter', key: 'letter:the-wide-path:0', label: 'The Wide Path' },
      created: 1700000000000,
    };
    localStorage.setItem('vot-links', JSON.stringify([modern]));

    const loaded = LinkStore.all();

    expect(loaded.length).toBe(1);
    expect(loaded[0]).toEqual(modern);  // strict equality on full shape — guard never mutates valid records
  });

  it('drops a legacy {a, b}-only record (conversion retired — no source/target keys)', () => {
    const legacy = {
      id: 'lnk_legacy',
      a: { type: 'bible', key: 'bible:genesis:1:1', label: 'Gen 1:1' },
      b: { type: 'letter', key: 'letter:the-wide-path:0', label: 'The Wide Path' },
      created: 1700000000000,
    };
    localStorage.setItem('vot-links', JSON.stringify([legacy]));

    // No source/target keys → malformed → dropped. Pre-W7.1 this was
    // converted; the conversion is gone.
    expect(LinkStore.all().length).toBe(0);
  });

  it('keeps a valid record even if it carries stray legacy a/b fields', () => {
    // A record with valid endpoints AND leftover a/b is still valid — a/b are
    // ignored downstream (clean data never has them); the guard only drops on
    // a missing source.key / target.key.
    const withStray = {
      id: 'lnk_stray',
      source: { type: 'bible', key: 'bible:psalms:23:1', label: 'Ps 23:1' },
      target: { type: 'letter', key: 'letter:still-waters:0', label: 'Still Waters' },
      a: { type: 'bible', key: 'bible:psalms:23:1' },
      created: 1700000000002,
    };
    localStorage.setItem('vot-links', JSON.stringify([withStray]));

    const loaded = LinkStore.all();
    expect(loaded.length).toBe(1);
    expect(loaded[0].source.key).toBe('bible:psalms:23:1');
    expect(loaded[0].target.key).toBe('letter:still-waters:0');
  });

  it('drops records missing an endpoint key (both sides, or just one)', () => {
    const malformed = [
      { id: 'lnk_bad_1' },                                                    // no endpoints at all
      { id: 'lnk_bad_2', source: { /* no key */ }, target: { /* no key */ } },
      { id: 'lnk_bad_3', source: { type: 'bible', key: 'bible:john:1:1' } },  // target missing
      { id: 'lnk_bad_4', target: { type: 'letter', key: 'letter:x:0' } },     // source missing
      'not-an-object',
      null,
    ];
    localStorage.setItem('vot-links', JSON.stringify(malformed));

    expect(LinkStore.all().length).toBe(0);
  });

  it('persists the pruned list — dropped records do not reappear on reload', () => {
    const mixed = [
      {
        id: 'lnk_good',
        source: { type: 'bible', key: 'bible:psalms:1:1', label: 'Ps 1:1' },
        target: { type: 'letter', key: 'letter:a:0', label: 'A' },
        created: 1,
      },
      { id: 'lnk_bad' },  // malformed → dropped + pruned from storage
    ];
    localStorage.setItem('vot-links', JSON.stringify(mixed));

    const first = LinkStore.all();
    expect(first.length).toBe(1);
    expect(first[0].id).toBe('lnk_good');

    // Reload from storage — the pruned list was persisted, so still 1.
    LinkStore._resetForTests({ forceLoaded: true });
    const second = LinkStore.all();
    expect(second.length).toBe(1);
    expect(second[0].id).toBe('lnk_good');
  });

  it('is idempotent — clean data reloads unchanged', () => {
    const clean = [{
      id: 'lnk_clean',
      source: { type: 'bible', key: 'bible:genesis:1:1', label: 'Gen 1:1' },
      target: { type: 'letter', key: 'letter:foo:0', label: 'Foo' },
      created: 5,
    }];
    localStorage.setItem('vot-links', JSON.stringify(clean));

    const first = JSON.stringify(LinkStore.all());
    LinkStore._resetForTests({ forceLoaded: true });
    const second = JSON.stringify(LinkStore.all());
    expect(second).toBe(first);
  });

  it('handles a mixed batch — valid kept, malformed + legacy dropped', () => {
    const mixed = [
      {
        id: 'lnk_mixed_modern',
        source: { type: 'bible', key: 'bible:psalms:1:1', label: 'Ps 1:1' },
        target: { type: 'letter', key: 'letter:a:0', label: 'A' },
        created: 1,
      },
      {
        id: 'lnk_mixed_modern2',
        source: { type: 'bible', key: 'bible:psalms:2:1', label: 'Ps 2:1' },
        target: { type: 'letter', key: 'letter:b:0', label: 'B' },
        created: 2,
      },
      // {a,b}-only → dropped (conversion retired)
      { id: 'lnk_mixed_legacy', a: { type: 'bible', key: 'bible:psalms:3:1' }, b: { type: 'letter', key: 'letter:c:0' } },
      { id: 'lnk_mixed_bad' },  // malformed → dropped
    ];
    localStorage.setItem('vot-links', JSON.stringify(mixed));

    const loaded = LinkStore.all();
    expect(loaded.length).toBe(2);
    expect(loaded.map(l => l.id).sort()).toEqual(['lnk_mixed_modern', 'lnk_mixed_modern2']);
    for (const l of loaded) {
      expect(l.source.key).toBeTruthy();
      expect(l.target.key).toBeTruthy();
    }
  });
});

describe('LinkStore._normalize — non-list cache guard', () => {
  it('returns at once when the cache is not a list', () => {
    // _resetForTests leaves _cache null; _normalize must not throw or save.
    LinkStore._normalize();
    expect(LinkStore.all()).toEqual([]);
  });
});

describe('LinkStore._normalize — Holy Days links keyed where their reader paints', () => {
  // Before 2026-09-26 the picker and the Scripture Web keyed every Holy Days
  // target wtlb:<id>, but 11 of the 16 entries render in LetterView, whose
  // blocks are letter:<id>:<n>, so those links never showed a chain icon and
  // a tap could not scroll to the picked block.
  const hdLink = (id, target) => ({
    id, created: 1,
    source: { type: 'bible', key: 'bible:exodus:12:1', label: 'Ex 12:1' },
    target,
  });

  it('rekeys a stored Holy Days target in a block-shaped entry to letter:, excerpt range kept', () => {
    localStorage.setItem('vot-links', JSON.stringify([
      hdLink('lnk_hd', { type: 'holy-days', key: 'wtlb:unleavened:4:10-52', entryId: 'unleavened', screen: 'holy-days-entry', label: 'Unleavened' }),
    ]));
    const [l] = LinkStore.all();
    expect(l.target.key).toBe('letter:unleavened:4:10-52');
    expect(l.target.entryId).toBe('unleavened');
    expect(LinkStore.getForKeyPrefix('letter:unleavened:4').map((x) => x.id)).toEqual(['lnk_hd']);
    // Persisted: a reload reads the new key back.
    LinkStore._resetForTests({ forceLoaded: true });
    expect(LinkStore.all()[0].target.key).toBe('letter:unleavened:4:10-52');
  });

  it('rekeys either endpoint, and one whose type predates holy-days but whose screen names it', () => {
    localStorage.setItem('vot-links', JSON.stringify([{
      id: 'lnk_both', created: 1,
      source: { type: 'holy-days', key: 'wtlb:pentecost:0', entryId: 'pentecost', label: 'Pentecost' },
      target: { type: 'wtlb', key: 'wtlb:atonement:2', entryId: 'atonement', screen: 'holy-days-entry', label: 'Atonement' },
    }]));
    const [l] = LinkStore.all();
    expect(l.source.key).toBe('letter:pentecost:0');
    expect(l.target.key).toBe('letter:atonement:2');
  });

  it('leaves paragraph-shaped Holy Days, WTLB One "devotion" and every other link alone', () => {
    const untouched = [
      hdLink('lnk_para', { type: 'holy-days', key: 'wtlb:the-holy-days:1', entryId: 'the-holy-days', screen: 'holy-days-entry', label: 'The Holy Days' }),
      hdLink('lnk_wtlb', { type: 'wtlb', key: 'wtlb:devotion:3', entryId: 'devotion', screen: 'wtlb-one-entry', label: 'Devotion' }),
      hdLink('lnk_done', { type: 'holy-days', key: 'letter:devotion:3', entryId: 'devotion', screen: 'holy-days-entry', label: 'Devotion' }),
      hdLink('lnk_letter', { type: 'letter', key: 'letter:the-wide-path:0', letterId: 'the-wide-path', label: 'The Wide Path' }),
    ];
    localStorage.setItem('vot-links', JSON.stringify(untouched));
    expect(LinkStore.all()).toEqual(untouched);
  });

  it('survives the cross-tab merge its own save runs against the old copy on disk', () => {
    // IDB mode: _save merges the cache with what another tab (or the store's
    // own earlier write) left on disk; a tie goes to the disk copy.
    const old = [hdLink('lnk_hd', { type: 'holy-days', key: 'wtlb:unleavened:4:10-52', entryId: 'unleavened', label: 'Unleavened' })];
    localStorage.setItem('vot-links', JSON.stringify(old));
    const rekeyed = LinkStore.all();
    expect(rekeyed[0].updated).toBe(1.5);   // created 1, a half-step newer
    const merged = mergeArrayStore(old, rekeyed, old);
    expect(merged[0].target.key).toBe('letter:unleavened:4:10-52');
    // A real edit made after the repair, on the old key, still wins.
    const edited = [{ ...old[0], updated: 2 }];
    expect(mergeArrayStore(old, rekeyed, edited)[0].updated).toBe(2);
  });

  it('rekey stamps from updated when the record already carries one', () => {
    localStorage.setItem('vot-links', JSON.stringify([
      { ...hdLink('lnk_upd', { type: 'holy-days', key: 'wtlb:unleavened:4:10-52', entryId: 'unleavened', screen: 'holy-days-entry', label: 'Unleavened' }), updated: 10 },
    ]));
    const [l] = LinkStore.all();
    expect(l.target.key).toBe('letter:unleavened:4:10-52');
    expect(l.updated).toBe(10.5);
  });

  it('rekey stamps from zero when the record carries neither stamp', () => {
    const bare = {
      id: 'lnk_bare',
      source: { type: 'bible', key: 'bible:exodus:12:1', label: 'Ex 12:1' },
      target: { type: 'holy-days', key: 'wtlb:unleavened:4:10-52', entryId: 'unleavened', screen: 'holy-days-entry', label: 'Unleavened' },
    };
    localStorage.setItem('vot-links', JSON.stringify([bare]));
    const [l] = LinkStore.all();
    expect(l.target.key).toBe('letter:unleavened:4:10-52');
    expect(l.updated).toBe(0.5);
  });

  it('is idempotent: a second load finds nothing to change', () => {
    localStorage.setItem('vot-links', JSON.stringify([
      hdLink('lnk_hd', { type: 'holy-days', key: 'wtlb:keep-the-passover:0', entryId: 'keep-the-passover', label: 'Keep The Passover' }),
    ]));
    const first = JSON.stringify(LinkStore.all());
    LinkStore._resetForTests({ forceLoaded: true });
    expect(JSON.stringify(LinkStore.all())).toBe(first);
  });
});

describe('LinkStore — query + mutation API', () => {
  const mk = (/** @type {string} */ id, /** @type {string} */ srcKey, /** @type {string} */ tgtKey) => ({
    id,
    source: { type: 'bible', key: srcKey, label: srcKey },
    target: { type: 'letter', key: tgtKey, label: tgtKey },
    created: 1,
  });

  it('getForKeyPrefix matches exact, descendant, and ancestor keys on either endpoint', () => {
    localStorage.setItem('vot-links', JSON.stringify([
      mk('exact', 'bible:genesis:1:1', 'letter:a:0'),         // key === prefix
      mk('descend', 'bible:genesis:1:1:5-9', 'letter:b:0'),   // key startsWith prefix+':'
      mk('ancestor', 'bible:genesis', 'letter:c:0'),          // prefix startsWith key+':'
      mk('tgtside', 'letter:z:0', 'bible:genesis:1:1'),       // matches via TARGET endpoint
      mk('nomatch', 'bible:exodus:2:2', 'letter:d:0'),
    ]));
    expect(LinkStore.getForKeyPrefix('bible:genesis:1:1').map(l => l.id).sort())
      .toEqual(['ancestor', 'descend', 'exact', 'tgtside']);
  });

  it('getTouching (mw17 s29.4): a verse finds its whole-verse, partial-verse and covering-range links, not its chapter or neighbours', () => {
    localStorage.setItem('vot-links', JSON.stringify([
      mk('exact', 'bible:john:3:16', 'letter:a:0'),
      mk('partial', 'letter:b:0', 'bible:john:3:16:12-40'),   // the verse picker's partial target
      mk('range', 'bible:john:3:15-17', 'letter:c:0'),        // a span covering 16
      mk('rangepart', 'bible:john:3:16-18:0-9', 'letter:d:0'),
      mk('chapter', 'bible:john:3', 'letter:e:0'),            // chapter-level: not a verse's link
      mk('other', 'bible:john:3:161', 'letter:f:0'),
      mk('before', 'bible:john:3:10-15', 'letter:g:0'),
    ]));
    expect(LinkStore.getTouching('bible:john:3:16').map(l => l.id).sort())
      .toEqual(['exact', 'partial', 'range', 'rangepart']);
    expect(LinkStore.getTouching('bible:john:3:17').map(l => l.id).sort()).toEqual(['range', 'rangepart']);
    // a block key keeps the prefix scan the inline icons use
    expect(LinkStore.getTouching('letter:b:0').map(l => l.id)).toEqual(['partial']);
  });

  it('getTouching: a typed range ("Romans 8:1-4") is found at each of its verses, though its key is the first one\'s', () => {
    const typed = mk('typed', 'letter:a:0', 'bible:romans:8:1');
    typed.target.verseEnd = 4;
    localStorage.setItem('vot-links', JSON.stringify([typed]));
    const at = (v) => LinkStore.getTouching('bible:romans:' + v).map((l) => l.id);
    expect([at('8:1'), at('8:2'), at('8:4')]).toEqual([['typed'], ['typed'], ['typed']]);
    expect([at('8:5'), at('9:2')]).toEqual([[], []]);
  });

  it('getForKeyPrefix skips a record missing an endpoint key (internal guard)', () => {
    localStorage.setItem('vot-links', JSON.stringify([mk('good', 'bible:genesis:1:1', 'letter:a:0')]));
    LinkStore.all();  // load (clean record)
    // Inject a malformed record AFTER load so _normalize didn't drop it — the
    // guard inside getForKeyPrefix is the belt-and-suspenders this exercises.
    LinkStore._load().push(/** @type {any} */ ({ id: 'bad', source: { key: '' }, target: null }));
    expect(LinkStore.getForKeyPrefix('bible:genesis').map(l => l.id)).toEqual(['good']);
  });

  it('add appends a link; all() reflects it', () => {
    expect(LinkStore.all().length).toBe(0);
    LinkStore.add(/** @type {any} */ (mk('a1', 'bible:gen:1:1', 'letter:x:0')));
    expect(LinkStore.all().map(l => l.id)).toEqual(['a1']);
  });

  it('remove deletes by id and is idempotent', () => {
    localStorage.setItem('vot-links', JSON.stringify([
      mk('keep', 'bible:gen:1:1', 'letter:x:0'),
      mk('drop', 'bible:gen:2:2', 'letter:y:0'),
    ]));
    LinkStore.all();
    LinkStore.remove('drop');
    expect(LinkStore.all().map(l => l.id)).toEqual(['keep']);
    LinkStore.remove('drop');  // already gone — no-op
    expect(LinkStore.all().map(l => l.id)).toEqual(['keep']);
  });

  it('replaceAll swaps the whole list and drops malformed entries', () => {
    LinkStore.replaceAll(/** @type {any} */ ([
      mk('r1', 'bible:gen:1:1', 'letter:x:0'),
      { id: 'r_bad' },  // malformed → dropped by _normalize
    ]));
    expect(LinkStore.all().map(l => l.id)).toEqual(['r1']);
  });

  it('replaceAll with null/undefined yields an empty list', () => {
    localStorage.setItem('vot-links', JSON.stringify([mk('pre', 'bible:gen:1:1', 'letter:x:0')]));
    LinkStore.all();
    LinkStore.replaceAll(/** @type {any} */ (null));
    expect(LinkStore.all()).toEqual([]);
  });
});

describe('LinkStore — persistLink dedup contract', () => {
  it('returns the new link on first persist', () => {
    const source = ep({ type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' });
    const target = ep({ type: 'letter', key: 'letter:foo:0', label: 'Foo' });

    const link = persistLink(source, target);

    expect(link).not.toBeNull();
    expect(link.source.key).toBe('bible:gen:1:1');
    expect(link.target.key).toBe('letter:foo:0');
    expect(LinkStore.all().length).toBe(1);
  });

  it('a link that is made asks the Safari tab warning; one that is there already does not', () => {
    const check = vi.spyOn(StorageHealth, 'checkFirstDataCreation').mockReturnValue(/** @type {any} */ ({ shouldBlock: false }));
    try {
      const source = ep({ type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' });
      const target = ep({ type: 'letter', key: 'letter:foo:0', label: 'Foo' });
      persistLink(source, target);
      expect(LinkStore.all().length).toBe(1);
      persistLink(source, target);
      expect(check).toHaveBeenCalledTimes(1);
    } finally { check.mockRestore(); }
  });

  it('makes no second record of a link that is there, and Undo of that leaves the first (no id to remove)', () => {
    const source = ep({ type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' });
    const target = ep({ type: 'letter', key: 'letter:foo:0', label: 'Foo' });

    const first = persistLink(source, target);
    const second = persistLink(source, target);

    expect(second.target.label).toBe('Foo');   // the sheet still says what is linked
    expect(LinkStore.all()).toEqual([first]);
    LinkStore.remove(second.id);
    expect(LinkStore.all()).toEqual([first]);
  });

  it('dedups bidirectionally — A→B and B→A are the same link', () => {
    const a = ep({ type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' });
    const b = ep({ type: 'letter', key: 'letter:foo:0', label: 'Foo' });

    const forward = persistLink(a, b);
    const reverse = persistLink(b, a);

    expect(reverse.target.label).toBe('Gen 1:1');   // the end just chosen, not the first link's
    expect(LinkStore.all()).toEqual([forward]);
  });

  it('dedups the same words from the other side: a source keeps its range beside the key, a target in it', () => {
    const verse = ep({ type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' });
    const asSource = ep({ type: 'letter', key: 'letter:foo:0', start: 4, end: 20, text: 'words', label: 'Foo' });
    const asTarget = ep({ type: 'letter', key: 'letter:foo:0:4-20', start: 4, end: 20, text: 'words', label: 'Foo' });
    persistLink(asSource, verse);
    persistLink(verse, asTarget);
    expect(LinkStore.all().length).toBe(1);
  });

  it('other words of the same paragraph make a link of their own, on either end', () => {
    const verse = ep({ type: 'bible', key: 'bible:isaiah:41:10', label: 'Isaiah 41:10' });
    const words = (/** @type {number} */ start, /** @type {number} */ end) =>
      ep({ type: 'letter', key: 'letter:foo:0', start, end, text: 'words', label: 'Foo' });
    const first = persistLink(words(4, 20), verse);
    const second = persistLink(words(40, 60), verse);
    expect(LinkStore.all().map((l) => l.source.start)).toEqual([4, 40]);
    LinkStore.remove(second.id);
    expect(LinkStore.all()).toEqual([first]);
  });

  it('two verses linked from the one and then from the other are one link; some words of a verse are not the verse', () => {
    const text = 'For God so loved the world that He gave His only begotten Son';
    // chosen in the text (its number tapped, or words of it), and chosen as the other end
    const inText = (/** @type {string} */ key, /** @type {string} */ words) => ep({ type: 'bible', key, start: text.indexOf(words), end: text.indexOf(words) + words.length, text: words, label: key });
    const chosen = (/** @type {string} */ key, /** @type {any} */ more = {}) => ep({ type: 'bible', key, preview: text, label: key, ...more });
    persistLink(inText('bible:john:3:16', text), chosen('bible:romans:8:28'));
    persistLink(inText('bible:romans:8:28', text), chosen('bible:john:3:16'));
    expect(LinkStore.all().length).toBe(1);
    persistLink(inText('bible:romans:8:28', 'For God so loved'), chosen('bible:john:3:16'));
    persistLink(inText('bible:romans:8:28', 'only begotten Son'), chosen('bible:john:3:16'));
    expect(LinkStore.all().length).toBe(3);
    // three verses: the same span whichever way its key was written
    persistLink({ ...inText('bible:john:3:16-18', text), verseEnd: 18 }, chosen('bible:romans:8:28'));
    persistLink(inText('bible:romans:8:28', text), chosen('bible:john:3:16', { verseEnd: 18 }));
    expect(LinkStore.all().length).toBe(4);
  });

  it('a letter chosen by its title is not the first words of it', () => {
    const verse = ep({ type: 'bible', key: 'bible:gen:1:1', label: 'Gen 1:1' });
    persistLink(ep({ type: 'letter', key: 'letter:foo:0', start: 0, end: 5, text: 'Thus ', label: 'Foo' }), verse);
    persistLink(verse, ep({ type: 'letter', key: 'letter:foo:0', preview: '', label: 'Foo' }));
    expect(LinkStore.all().length).toBe(2);
  });

  it('a verse and a range that begins with it are two places', () => {
    const letter = ep({ type: 'letter', key: 'letter:foo:0', label: 'Foo' });
    persistLink(letter, ep({ type: 'bible', key: 'bible:romans:8:1', verse: 1, label: 'Romans 8:1' }));
    persistLink(letter, ep({ type: 'bible', key: 'bible:romans:8:1', verse: 1, verseEnd: 4, label: 'Romans 8:1-4' }));
    expect(LinkStore.all().length).toBe(2);
  });

  it('returns null when source has no key', () => {
    const link = persistLink(ep({ type: 'bible', label: 'oops no key' }), ep({ type: 'letter', key: 'k', label: 'L' }));
    expect(link).toBeNull();
    expect(LinkStore.all().length).toBe(0);
  });

  it('returns null when source is null/undefined', () => {
    expect(persistLink(null, ep({ type: 'letter', key: 'k', label: 'L' }))).toBeNull();
    expect(persistLink(undefined, ep({ type: 'letter', key: 'k', label: 'L' }))).toBeNull();
  });
});

describe('LinkStore — id generators', () => {
  it('hlId returns a unique string each call', () => {
    const a = hlId();
    const b = hlId();
    expect(a).toMatch(/^hl_\d+_[a-z0-9]+$/);
    expect(a).not.toBe(b);
  });

  it('lnkId returns a unique string each call', () => {
    const a = lnkId();
    const b = lnkId();
    expect(a).toMatch(/^lnk_\d+_[a-z0-9]+$/);
    expect(a).not.toBe(b);
  });
});

describe('LinkStore — restore() (0610: Undo after a delete)', () => {
  it('puts the same link back at its old index; a link already there is left alone', () => {
    const mk = (id, c) => /** @type {any} */ ({ id, created: c, source: { type: 'bible', key: 'bible:genesis:1:' + c }, target: { type: 'bible', key: 'bible:exodus:1:' + c } });
    LinkStore.replaceAll([mk('l1', 1), mk('l2', 2), mk('l3', 3)]);
    const before = JSON.parse(JSON.stringify(LinkStore.all()));
    const rec = LinkStore.all()[1];
    LinkStore.remove('l2');
    LinkStore.restore(rec, 1);
    expect(JSON.parse(JSON.stringify(LinkStore.all()))).toEqual(before);
    LinkStore.restore(rec, 0);
    expect(LinkStore.all().map((l) => l.id)).toEqual(['l1', 'l2', 'l3']);
  });

  it('ignores a restore with no record or no id', () => {
    const mk = (id, c) => /** @type {any} */ ({ id, created: c, source: { type: 'bible', key: 'bible:genesis:1:' + c }, target: { type: 'bible', key: 'bible:exodus:1:' + c } });
    LinkStore.replaceAll([mk('l1', 1)]);
    LinkStore.restore(/** @type {any} */ (null), 0);
    LinkStore.restore(/** @type {any} */ ({}), 0);
    LinkStore.restore(/** @type {any} */ (undefined), 0);
    expect(LinkStore.all().map((l) => l.id)).toEqual(['l1']);
  });

  it('a non-finite index restores at the end', () => {
    const mk = (id, c) => /** @type {any} */ ({ id, created: c, source: { type: 'bible', key: 'bible:genesis:1:' + c }, target: { type: 'bible', key: 'bible:exodus:1:' + c } });
    LinkStore.replaceAll([mk('l1', 1)]);
    LinkStore.restore(mk('l2', 2), NaN);
    expect(LinkStore.all().map((l) => l.id)).toEqual(['l1', 'l2']);
  });
});
