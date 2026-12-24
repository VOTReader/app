/* store-merge — 3-way cross-tab merge helpers (STORE-1).
   ─────────────────────────────────────────────────────────────────────
   Pure-function suite. Exercises every cell of the conflict matrix for
   both mergeRecordsById (id-keyed arrays) and mergeMapByKey (keyed maps),
   the pre-built per-store strategies, totality against garbage input, and
   the load-bearing real-world scenarios:
     - the STORE-1 clobber itself (A adds X, B adds Y → both survive)
     - delete vs untouched (honor delete) vs delete vs edit (keep edit)
     - immutable links (no `updated` — add/delete only)
     - annotation segment-bucket merge under a shared hlKey
     - import reduces to the imported value when no sibling diverged
   ───────────────────────────────────────────────────────────────────── */

import { describe, it, expect } from 'vitest';
import {
  mergeRecordsById, mergeMapByKey, unionStrings,
  mergeArrayStore, mergeListStore, mergeMapStore,
  mergeAnnotationsStore, mergeJournalIndexStore,
  mergeRecentNavStore, mergeHistoryStore, mergeReadingStatsStore, mergeReadingStreakStore, mergeJournalStatsStore,
  mergeAudioLibraryStore, mergeAudioPositionsStore, putBackJournal, putBackNotes,
} from './store-merge.js';

const rec = (id, updated, extra) => ({ id, updated, created: updated, ...(extra || {}) });
const ids = (arr) => arr.map((r) => r.id);

/* review of batch 50: "What you had is also kept for a week", and words of an entry written in since the restore stayed in
   that copy: the later-changed entry won whole. */
describe('putBackJournal / putBackNotes: a picked copy, and an entry written in since', () => {
  const p = (id, text) => ({ id, type: 'p', text });
  const entry = (updated, blocks, more) => ({ list: [{ id: 'e', title: 'Prayers', created: 1, updated, blocks, ...more }] });
  const show = (j) => j.list[0].blocks.map((b) => b.mediaId ? b.mediaId + (b.caption ? '(' + b.caption + ')' : '') : b.type === 'p' ? b.text : b.type + ':' + (b.text || b.ref));
  /** Picked once, then once more: the second time nothing is added. */
  const back = (live, copy, media) => {
    const once = putBackJournal(live, copy, media), twice = putBackJournal(once, copy, media);
    expect(twice.list[0], 'picked twice').toBe(once.list[0]);
    expect(new Set(once.list[0].blocks.map((b) => b.id)).size, 'one id each').toBe(once.list[0].blocks.length);
    return once;
  };
  const photo = (caption) => ({ id: 'i', type: 'image', mediaId: 'red', caption });

  it('what he had stands below the old words, what is the same is there once, and his new line stays', () => {
    const live = entry(9, [p('a', 'old words'), photo(''), p('z', 'one more line')]);
    const out = back(live, entry(5, [p('a', 'NEW words, a page long'), photo(''), p('b', 'only in the copy'), p('z', '')]));
    expect(show(out)).toEqual(['old words', 'NEW words, a page long', 'red', 'only in the copy', 'one more line']);
    expect(out.list[0]).toMatchObject({ id: 'e', title: 'Prayers', created: 1 });
    expect(out.list[0].updated).toBeGreaterThan(9);
  });

  it('a paragraph gone on with holds both; one split, joined or moved since is not doubled; a short one is not taken for part of a word', () => {
    expect(show(back(entry(9, [p('a', 'Mom, Dad')]), entry(5, [p('a', 'Mom')])))).toEqual(['Mom, Dad']);
    expect(show(back(entry(9, [p('a', 'Mom'), p('n', 'new')]), entry(5, [p('a', 'Mom, Dad')])))).toEqual(['Mom, Dad', 'new']);
    const long = 'The Lord is my shepherd.', more = 'I shall not want, ever.';
    expect(show(back(entry(9, [p('a', long + more)]), entry(5, [p('a', long), p('b', more)])))).toEqual([long + more]);
    expect(show(back(entry(9, [p('a', long), p('c', more)]), entry(5, [p('a', long + ' ' + more)])))).toEqual([long, more]);
    expect(show(back(entry(9, [p('a', 'Alpha words.Beta words.')]), entry(5, [p('a', 'Alpha words.'), p('b', 'Beta words.')])))).toEqual(['Alpha words.Beta words.']);
    expect(show(back(entry(9, [p('b', 'two'), p('a', 'one')]), entry(5, [p('a', 'one'), p('b', 'two')])))).toEqual(['two', 'one']);
    expect(show(back(entry(9, [p('a', 'Moments of quiet')]), entry(5, [p('a', 'Moments of quiet'), p('b', 'Mom')])))).toEqual(['Moments of quiet', 'Mom']);
  });

  it('a photo is there once, with both captions; one deleted since does not come back as missing', () => {
    expect(show(back(entry(9, [photo('at the lake')]), entry(5, [photo('June')])))).toEqual(['red(at the lake)', 'June']);
    expect(show(back(entry(9, [photo('')]), entry(5, [photo('June')])))).toEqual(['red(June)']);
    const gone = entry(5, [p('a', 'x'), photo('')]);
    expect(show(back(entry(9, [p('a', 'x')]), gone, new Set()))).toEqual(['x']);
    expect(show(back(entry(9, [p('a', 'x')]), gone, new Set(['red'])))).toEqual(['x', 'red']);
  });

  // review of batch 51: a part that comes more than once was taken for the first of its kind, and the days stood backwards
  it('days with a divider, an "Amen." or the same heading between them come back in their order, each with its own', () => {
    const day = (n) => 'December ' + n + '. I prayed.', rule = (id) => ({ id, type: 'divider' }), h = (id) => ({ id, type: 'h2', text: 'Prayer' });
    const kinds = { divider: { make: rule, says: 'divider:undefined' }, amen: { make: (id) => p(id, 'Amen.'), says: 'Amen.' }, heading: { make: h, says: 'h2:Prayer' },
      'long heading': { make: (id) => ({ id, type: 'h2', text: 'What I learned in prayer today' }), says: 'h2:What I learned in prayer today' } };   // review of batch 54: 20 letters and more came back once
    for (const [kind, { make, says }] of Object.entries(kinds)) {
      const copy = entry(5, [p('a', day(1)), make('r1'), p('b', day(2)), make('r2'), p('c', day(3)), make('r3'), p('d', day(4))]);
      const out = back(entry(9, [p('a', day(1)), make('r1'), p('z', day(24))]), copy);
      expect(show(out), kind).toEqual([day(1), says, day(2), says, day(3), says, day(4), day(24)]);
    }
  });

  it('an entry or a note typed as one paragraph: the lines both begin with are there once', () => {
    const live = 'December 1. For Mom.\nDecember 24. Thank You.', copy = 'December 1. For Mom.\nDecember 2. For Dad.\nDecember 3. For Sue.', rest = 'December 2. For Dad.\nDecember 3. For Sue.';
    expect(show(back(entry(9, [p('a', live)]), entry(5, [p('a', copy)])))).toEqual([live, rest]);
    const n = (body, updated) => ({ g: { groupId: 'g', body, updated } }), once = putBackNotes(n(live, 9), n(copy, 5));
    expect(once.g.body).toBe(live + '\n\n' + rest);
    expect(putBackNotes(once, n(copy, 5)).g).toBe(once.g);
  });

  it('it is in the notebooks of both, also when no word is missing', () => {
    const live = entry(9, [p('a', 'x')], { notebookIds: ['mine'] });
    const out = back(live, entry(5, [p('a', 'x')], { notebookIds: ['Healing', 'mine'] }));
    expect(out.list[0]).toMatchObject({ notebookIds: ['mine', 'Healing'], blocks: [p('a', 'x')] });
    expect(back(live, entry(5, [p('a', 'x')], { notebookIds: ['mine'] })).list[0]).toBe(live.list[0]);
    const n = (books, updated) => ({ g: { groupId: 'g', body: 'x', updated, notebookIds: books } }), once = putBackNotes(n([], 9), n(['Psalms'], 5));
    expect(once.g).toMatchObject({ body: 'x', notebookIds: ['Psalms'] });
    expect(putBackNotes(once, n(['Psalms'], 5)).g).toBe(once.g);
  });

  it('another title stands above the words; the longer of two takes the place', () => {
    const live = entry(9, [p('a', 'x')], { title: 'Old' });
    const out = back(live, entry(5, [p('a', 'x')], { title: 'For Mom' }));
    expect([out.list[0].title, show(out)]).toEqual(['Old', ['h2:For Mom', 'x']]);
    expect(back(live, entry(5, [p('a', 'x')], { title: 'Old and new' })).list[0]).toMatchObject({ title: 'Old and new', blocks: [p('a', 'x')] });
  });

  it('not written in since: the copy\'s entry as it was; the same words: the entry itself; one gone: back', () => {
    const copy = entry(5, [p('a', 'NEW')]);
    expect(putBackJournal(entry(2, [p('a', 'old')]), copy).list[0]).toBe(copy.list[0]);
    const live = entry(9, [p('a', 'NEW'), p('b', 'more')]);
    expect(putBackJournal(live, copy).list[0]).toBe(live.list[0]);
    expect(putBackJournal({ list: [] }, copy).list).toEqual(copy.list);
    for (const bad of [null, undefined, {}, { list: [null, {}] }, { list: [{ id: 'e', updated: 9 }] }]) expect(() => { putBackJournal(bad, copy); putBackJournal(copy, bad); putBackNotes(bad, bad); }).not.toThrow();
  });

  it('a note written in since holds the words of both, once', () => {
    const n = (body, updated) => ({ g: { groupId: 'g', body, updated, notebookIds: ['mine'], keys: ['k'] } });
    const once = putBackNotes(n('old, and a line', 9), n('NEW words', 5));
    expect(once.g).toMatchObject({ body: 'old, and a line\n\nNEW words', notebookIds: ['mine'], keys: ['k'], updated: 10 });
    expect(putBackNotes(once, n('NEW words', 5)).g).toBe(once.g);
    expect(putBackNotes(n('old', 9), n('old, and more', 5)).g.body).toBe('old, and more');
    expect(putBackNotes(n('old', 2), n('NEW', 5)).g.body).toBe('NEW');
  });
});

describe('mergeRecordsById — conflict matrix', () => {
  it('add / add: both siblings\' new records survive (the STORE-1 clobber)', () => {
    const base = [rec('a', 1)];
    const ours = [rec('a', 1), rec('y', 5)];   // we added y
    const theirs = [rec('a', 1), rec('x', 4)]; // sibling committed x
    const out = mergeRecordsById(base, ours, theirs);
    expect(ids(out).sort()).toEqual(['a', 'x', 'y']);
  });

  it('delete vs untouched: honors the sibling delete', () => {
    const base = [rec('a', 1), rec('x', 1)];
    const ours = [rec('a', 1), rec('x', 1)];   // we still hold x, unchanged
    const theirs = [rec('a', 1)];              // sibling deleted x
    const out = mergeRecordsById(base, ours, theirs);
    expect(ids(out)).toEqual(['a']);           // x stays deleted
  });

  it('our delete vs their untouched: honors our delete', () => {
    const base = [rec('a', 1), rec('x', 1)];
    const ours = [rec('a', 1)];                // we deleted x
    const theirs = [rec('a', 1), rec('x', 1)]; // sibling still holds it, unchanged
    const out = mergeRecordsById(base, ours, theirs);
    expect(ids(out)).toEqual(['a']);
  });

  it('delete vs edit: the edit wins (never lose content)', () => {
    const base = [rec('x', 1, { body: 'v1' })];
    const ours = [rec('x', 9, { body: 'v2' })]; // we edited x (newer)
    const theirs = [];                          // sibling deleted x
    const out = mergeRecordsById(base, ours, theirs);
    expect(out).toEqual([rec('x', 9, { body: 'v2' })]);
  });

  it('their edit vs our delete: the edit wins (resurrects with their content)', () => {
    const base = [rec('x', 1, { body: 'v1' })];
    const ours = [];                            // we deleted x
    const theirs = [rec('x', 9, { body: 'v2' })]; // sibling edited x
    const out = mergeRecordsById(base, ours, theirs);
    expect(out).toEqual([rec('x', 9, { body: 'v2' })]);
  });

  it('edit vs edit: newer `updated` wins', () => {
    const base = [rec('x', 1, { body: 'base' })];
    const ours = [rec('x', 3, { body: 'ours' })];
    const theirs = [rec('x', 7, { body: 'theirs' })];
    expect(mergeRecordsById(base, ours, theirs)).toEqual([rec('x', 7, { body: 'theirs' })]);
    // symmetric: ours newer
    expect(mergeRecordsById(base, [rec('x', 9, { body: 'ours' })], theirs))
      .toEqual([rec('x', 9, { body: 'ours' })]);
  });

  it('edit/edit tie resolves to theirs (committed) — deterministic', () => {
    const base = [rec('x', 1)];
    const out = mergeRecordsById(base, [rec('x', 5, { who: 'ours' })], [rec('x', 5, { who: 'theirs' })]);
    expect(out[0].who).toBe('theirs');
  });

  it('both deleted: stays deleted', () => {
    expect(mergeRecordsById([rec('x', 1)], [], [])).toEqual([]);
  });

  it('preserves our order, appends sibling additions at the end', () => {
    const base = [rec('a', 1), rec('b', 1)];
    const ours = [rec('a', 1), rec('b', 1), rec('c', 2)];
    const theirs = [rec('a', 1), rec('b', 1), rec('z', 2)];
    expect(ids(mergeRecordsById(base, ours, theirs))).toEqual(['a', 'b', 'c', 'z']);
  });
});

/* dl1 (2026-11-04): in one tab `theirs` is this tab's own last save. An edit stamped no
   later than it (a clock set back, two saves in one millisecond) lost to it, and the merge
   result replaced the cache, so the edit was gone from memory too. A side still equal to
   the base gives way to the side that changed, whatever the stamps say. */
describe('dl1 — edit vs untouched: the changed side wins whatever the clocks say', () => {
  it('our edit stamped EARLIER than the stored copy (clock set back) is kept', () => {
    const base = [rec('x', 100, { body: 'v1' })];
    const ours = [rec('x', 40, { body: 'v2' })];     // edited after the clock went back a minute
    const theirs = [rec('x', 100, { body: 'v1' })];  // our own last save, untouched since
    expect(mergeRecordsById(base, ours, theirs)).toEqual([rec('x', 40, { body: 'v2' })]);
  });

  it('our edit in the same millisecond as the stored copy is kept', () => {
    const base = [rec('x', 100, { body: 'v1' })];
    const ours = [rec('x', 100, { body: 'v2' })];
    expect(mergeRecordsById(base, ours, [rec('x', 100, { body: 'v1' })])[0].body).toBe('v2');
  });

  it("a sibling's edit stamped earlier than our untouched copy is kept too", () => {
    const base = [rec('x', 100, { body: 'v1' })];
    const out = mergeRecordsById(base, [rec('x', 100, { body: 'v1' })], [rec('x', 40, { body: 'theirs' })]);
    expect(out[0].body).toBe('theirs');
  });

  it('edit vs delete: an edit stamped under a clock set back still beats the delete', () => {
    const base = [rec('x', 100, { body: 'v1' })];
    expect(mergeRecordsById(base, [rec('x', 40, { body: 'v2' })], [])).toEqual([rec('x', 40, { body: 'v2' })]);
    expect(mergeRecordsById(base, [], [rec('x', 40, { body: 'v2' })])).toEqual([rec('x', 40, { body: 'v2' })]);
  });

  it('keyed maps (notes) follow the same rule', () => {
    const base = { g: rec('g', 100, { body: 'v1' }) };
    expect(mergeMapByKey(base, { g: rec('g', 40, { body: 'v2' }) }, { g: rec('g', 100, { body: 'v1' }) }).g.body).toBe('v2');
    expect(mergeMapStore(base, { g: rec('g', 100, { body: 'v1' }) }, { g: rec('g', 40, { body: 't' }) }).g.body).toBe('t');
  });

  it('annotation buckets follow it segment by segment', () => {
    const seg = (id, updated, color) => ({ id, groupId: id, kind: 'highlight', color, start: 0, end: 4, updated, created: 1 });
    const base = { k: [seg('s1', 100, 'yellow')] };
    const out = mergeAnnotationsStore(base, { k: [seg('s1', 40, 'blue')] }, { k: [seg('s1', 100, 'yellow')] });
    expect(out.k[0].color).toBe('blue');
  });

  it('both sides changed: still the newer stamp, a tie to theirs', () => {
    const base = [rec('x', 100, { body: 'b' })];
    expect(mergeRecordsById(base, [rec('x', 300, { body: 'o' })], [rec('x', 200, { body: 't' })])[0].body).toBe('o');
    expect(mergeRecordsById(base, [rec('x', 200, { body: 'o' })], [rec('x', 300, { body: 't' })])[0].body).toBe('t');
    expect(mergeRecordsById(base, [rec('x', 200, { body: 'o' })], [rec('x', 200, { body: 't' })])[0].body).toBe('t');
  });

  it('no ancestor for the record (no base yet): the newer stamp, as before', () => {
    expect(mergeRecordsById(null, [rec('x', 40, { body: 'o' })], [rec('x', 100, { body: 't' })])[0].body).toBe('t');
  });

  it('records with no stamp at all are compared whole', () => {
    const base = [{ id: 'l', v: 1 }];
    expect(mergeRecordsById(base, [{ id: 'l', v: 2 }], [{ id: 'l', v: 1 }])[0].v).toBe(2);
    expect(mergeRecordsById(base, [{ id: 'l', v: 1 }], [{ id: 'l', v: 3 }])[0].v).toBe(3);
  });
});

describe('mergeRecordsById — immutable records (links: no `updated`)', () => {
  const link = (id, created) => ({ id, created, source: {}, target: {} });

  it('two tabs add different links → both survive', () => {
    const base = [link('l1', 1)];
    const ours = [link('l1', 1), link('l2', 2)];
    const theirs = [link('l1', 1), link('l3', 3)];
    expect(ids(mergeRecordsById(base, ours, theirs)).sort()).toEqual(['l1', 'l2', 'l3']);
  });

  it('sibling deletes a link we never touched → honored (no resurrection)', () => {
    const base = [link('l1', 1), link('l2', 2)];
    const ours = [link('l1', 1), link('l2', 2)]; // unchanged (links are immutable)
    const theirs = [link('l1', 1)];              // sibling removed l2
    expect(ids(mergeRecordsById(base, ours, theirs))).toEqual(['l1']);
  });
});

describe('mergeMapByKey — conflict matrix (keyed records, default newer-wins)', () => {
  it('add / add on distinct keys: both survive', () => {
    const base = { a: rec('a', 1) };
    const ours = { a: rec('a', 1), y: rec('y', 5) };
    const theirs = { a: rec('a', 1), x: rec('x', 4) };
    expect(Object.keys(mergeMapByKey(base, ours, theirs)).sort()).toEqual(['a', 'x', 'y']);
  });

  it('delete vs untouched: honored both directions', () => {
    const base = { a: rec('a', 1), x: rec('x', 1) };
    expect(Object.keys(mergeMapByKey(base, { a: rec('a', 1), x: rec('x', 1) }, { a: rec('a', 1) }))).toEqual(['a']);
    expect(Object.keys(mergeMapByKey(base, { a: rec('a', 1) }, { a: rec('a', 1), x: rec('x', 1) }))).toEqual(['a']);
  });

  it('edit vs edit: newer wins', () => {
    const base = { x: rec('x', 1, { v: 'b' }) };
    const out = mergeMapByKey(base, { x: rec('x', 3, { v: 'o' }) }, { x: rec('x', 8, { v: 't' }) });
    expect(out.x.v).toBe('t');
  });

  it('delete vs edit: edit wins', () => {
    const base = { x: rec('x', 1, { v: 'b' }) };
    const out = mergeMapByKey(base, { x: rec('x', 9, { v: 'o' }) }, {}); // sibling deleted x
    expect(out.x.v).toBe('o');
  });
});

describe('unionStrings', () => {
  it('dedups, ours first', () => {
    expect(unionStrings(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
  });
  it('coerces garbage to empty', () => {
    expect(unionStrings(null, undefined)).toEqual([]);
    expect(unionStrings('nope', 5)).toEqual([]);
  });
});

describe('totality — never throws on garbage input', () => {
  it('mergeRecordsById coerces non-arrays to empty', () => {
    expect(mergeRecordsById(null, undefined, 0)).toEqual([]);
    expect(mergeRecordsById({}, 'x', 42)).toEqual([]);
  });
  it('mergeRecordsById skips records with no id', () => {
    const out = mergeRecordsById([], [{ noId: 1 }, rec('a', 1)], []);
    expect(ids(out)).toEqual(['a']);
  });
  it('mergeMapByKey coerces non-objects (incl. arrays) to empty', () => {
    expect(mergeMapByKey(null, undefined, [])).toEqual({});
    expect(mergeMapByKey([1], 'x', 9)).toEqual({});
  });
});

describe('pre-built per-store strategies', () => {
  it('mergeArrayStore = mergeRecordsById (bookmarks/links)', () => {
    const base = [rec('a', 1)];
    const out = mergeArrayStore(base, [rec('a', 1), rec('b', 2)], [rec('a', 1), rec('c', 3)]);
    expect(ids(out).sort()).toEqual(['a', 'b', 'c']);
  });

  it('mergeListStore merges inside {list} and always returns the wrapper', () => {
    const base = { list: [rec('a', 1)] };
    const ours = { list: [rec('a', 1), rec('b', 2)] };
    const theirs = { list: [rec('a', 1), rec('c', 3)] };
    const out = mergeListStore(base, ours, theirs);
    expect(out).toHaveProperty('list');
    expect(ids(out.list).sort()).toEqual(['a', 'b', 'c']);
  });

  it('mergeListStore tolerates a null/empty cache (returns {list: []})', () => {
    expect(mergeListStore(null, null, null)).toEqual({ list: [] });
  });

  it('mergeMapStore = mergeMapByKey newer-wins (notes)', () => {
    const base = { g1: rec('g1', 1, { body: 'b' }) };
    const out = mergeMapStore(base, { g1: rec('g1', 1, { body: 'b' }), g2: rec('g2', 2) }, { g1: rec('g1', 5, { body: 't' }) });
    expect(out.g1.body).toBe('t');     // sibling's newer edit
    expect(out.g2).toBeTruthy();       // our add survives
  });

  it('mergeAnnotationsStore merges segment buckets under a shared hlKey', () => {
    // Two tabs highlight the SAME verse differently — both segments must survive.
    const seg = (id, updated) => ({ id, groupId: id, kind: 'highlight', updated, created: updated });
    const base = { 'bible:gen:1:1': [seg('s0', 1)] };
    const ours = { 'bible:gen:1:1': [seg('s0', 1), seg('s2', 5)] };   // we added s2
    const theirs = { 'bible:gen:1:1': [seg('s0', 1), seg('s1', 4)] }; // sibling added s1
    const out = mergeAnnotationsStore(base, ours, theirs);
    expect(ids(out['bible:gen:1:1']).sort()).toEqual(['s0', 's1', 's2']);
  });

  it('mergeAnnotationsStore keeps distinct-verse highlights from both tabs', () => {
    const seg = (id) => ({ id, groupId: id, kind: 'highlight', updated: 1, created: 1 });
    const base = {};
    const ours = { 'bible:gen:1:1': [seg('s1')] };
    const theirs = { 'bible:gen:1:2': [seg('s2')] };
    const out = mergeAnnotationsStore(base, ours, theirs);
    expect(Object.keys(out).sort()).toEqual(['bible:gen:1:1', 'bible:gen:1:2']);
  });

  it('STOR1: deleting our last segment is NOT resurrected by a sibling edit to the same hlKey', () => {
    // Tab A holds s1 under K (base). A sibling adds s2 → committed K:[s1,s2]. Tab A
    // then removes s1, emptying the bucket, so AnnotationStore deletes the key (K
    // absent from ours). The merge must honor our member-delete of s1 while keeping
    // the sibling's s2 — NOT resurrect the whole [s1,s2] bucket.
    const seg = (id, updated) => ({ id, groupId: id, kind: 'highlight', updated, created: updated });
    const base = { 'bible:gen:1:1': [seg('s1', 1)] };
    const ours = {};                                                   // we deleted s1 → bucket gone
    const theirs = { 'bible:gen:1:1': [seg('s1', 1), seg('s2', 2)] };  // sibling added s2
    const out = mergeAnnotationsStore(base, ours, theirs);
    expect(ids(out['bible:gen:1:1'] || [])).toEqual(['s2']);          // s1 stays deleted, s2 survives
  });

  it('STOR1: a whole-bucket delete is honored when the sibling did not touch it (no empty key)', () => {
    const seg = (id, updated) => ({ id, groupId: id, kind: 'highlight', updated, created: updated });
    const base = { 'bible:gen:1:1': [seg('s1', 1)] };
    const ours = {};                                          // we deleted the only segment
    const theirs = { 'bible:gen:1:1': [seg('s1', 1)] };       // sibling unchanged
    const out = mergeAnnotationsStore(base, ours, theirs);
    expect(out['bible:gen:1:1']).toBeUndefined();             // honored delete, no empty bucket left behind
  });

  it('mergeJournalIndexStore unions entry-id lists per refKey', () => {
    const base = { 'verse:gen:1:1': ['e0'] };
    const ours = { 'verse:gen:1:1': ['e0', 'eY'] };   // our entry references it
    const theirs = { 'verse:gen:1:1': ['e0', 'eX'] }; // sibling's entry references it
    const out = mergeJournalIndexStore(base, ours, theirs);
    expect(out['verse:gen:1:1'].sort()).toEqual(['e0', 'eX', 'eY']);
  });
});

describe('import semantics — merge(base, imported, idb) reduces to imported when no sibling diverged', () => {
  it('keyed map: idb === base ⇒ result is exactly the imported value', () => {
    const oldData = { a: rec('a', 1), b: rec('b', 1) };     // pre-import state
    const imported = { a: rec('a', 9, { v: 'new' }), c: rec('c', 9) }; // backup drops b, edits a, adds c
    const out = mergeMapByKey(oldData, imported, oldData);  // theirs == base (no sibling)
    expect(Object.keys(out).sort()).toEqual(['a', 'c']);    // b dropped, c added
    expect(out.a.v).toBe('new');
  });

  it('id array: idb === base ⇒ result is exactly the imported list', () => {
    const oldData = [rec('a', 1), rec('b', 1)];
    const imported = [rec('a', 9, { v: 'new' }), rec('c', 9)];
    const out = mergeRecordsById(oldData, imported, oldData);
    expect(ids(out).sort()).toEqual(['a', 'c']);
  });

  it('import with a concurrent sibling addition keeps the sibling record too (no loss)', () => {
    const oldData = [rec('a', 1)];
    const imported = [rec('a', 9)];                 // backup just re-affirms a
    const siblingNow = [rec('a', 1), rec('s', 2)];  // a sibling tab added s during import
    const out = mergeRecordsById(oldData, imported, siblingNow);
    expect(ids(out).sort()).toEqual(['a', 's']);    // sibling's s is NOT lost
  });
});

/* dl2 (2026-11-04): the reading history and the tallies merge across tabs. Each strategy
   returns this tab's own copy when the stored copy is still the base (one tab), keeps
   this tab's copy with no base, and otherwise adds the two tabs' changes together. */
describe('dl2 — history and tally merges', () => {
  const visit = (key, ts) => ({ type: 'chapter', key, ts });

  it('one tab: every strategy hands back exactly this tab\'s copy', () => {
    const hBase = [visit('ch:a:1', 3), visit('ch:a:2', 2)];
    const hOurs = [visit('ch:a:3', 5), ...hBase];
    expect(mergeHistoryStore(hBase, hOurs, hBase)).toEqual(hOurs);
    const sBase = { totalWordsRead: 100, totalActiveMs: 9, totalCompletions: 1, rereads: 0,
      wordsByDay: { '2026-11-01': 100 }, wpmSamples: [{ w: 1, ms: 2 }, { w: 3, ms: 4 }],
      progress: { a: { b: 3, c: [0], t: 1 } }, milestonesUnlocked: ['x'] };
    const sOurs = { ...sBase, totalWordsRead: 160, totalCompletions: 2, wordsByDay: { '2026-11-01': 100, '2026-11-02': 60 },
      wpmSamples: [{ w: 3, ms: 4 }, { w: 5, ms: 6 }], progress: { b: { b: 2, c: [1], t: 2 } } };
    expect(mergeReadingStatsStore(sBase, sOurs, sBase)).toEqual(sOurs);
    const kBase = { currentStreak: 2, longestStreak: 4, lastReadDate: '2026-11-01', totalDays: 9 };
    const kOurs = { currentStreak: 3, longestStreak: 4, lastReadDate: '2026-11-02', totalDays: 10 };
    expect(mergeReadingStreakStore(kBase, kOurs, kBase)).toEqual(kOurs);
    const jBase = { totalEntries: 4, currentStreak: 1, longestStreak: 2, lastEntryDate: '2026-11-01', milestonesUnlocked: [] };
    const jOurs = { ...jBase, totalEntries: 5, currentStreak: 2, lastEntryDate: '2026-11-02' };
    expect(mergeJournalStatsStore(jBase, jOurs, jBase)).toEqual(jOurs);
  });

  it('no base, or nothing stored yet: this tab\'s copy (never the stored copy counted twice)', () => {
    const ours = { totalWordsRead: 5 };
    expect(mergeReadingStatsStore(null, ours, { totalWordsRead: 7 })).toBe(ours);
    expect(mergeReadingStatsStore({}, ours, null)).toBe(ours);
    expect(mergeHistoryStore(null, [visit('k', 1)], [visit('j', 2)])).toEqual([visit('k', 1)]);
    expect(mergeReadingStreakStore({}, { totalDays: 1 }, undefined)).toEqual({ totalDays: 1 });
    expect(mergeJournalStatsStore(undefined, { totalEntries: 1 }, { totalEntries: 3 })).toEqual({ totalEntries: 1 });
  });

  it('history: the other tab\'s visits are woven in by time, the cap holds, a clear is kept', () => {
    const base = [visit('ch:a:1', 10)];
    const ours = [visit('ch:a:3', 30), visit('ch:a:1', 10)];
    const theirs = [visit('ch:a:2', 20), visit('ch:a:1', 10)];
    expect(mergeHistoryStore(base, ours, theirs).map((e) => e.ts)).toEqual([30, 20, 10]);
    expect(mergeHistoryStore(base, [], theirs).map((e) => e.ts)).toEqual([20]);   // our clear, their new visit
    const many = Array.from({ length: 2000 }, (_, i) => visit('ch:p:' + i, 5000 - i));
    expect(mergeHistoryStore([], many, [visit('ch:z:1', 9999)]).length).toBe(2000);
    expect(mergeHistoryStore([], many, [visit('ch:z:1', 9999)])[0].ts).toBe(9999);
  });

  it('reading stats: both tabs\' words add up; a reset in this tab is kept', () => {
    const base = { totalWordsRead: 100, wordsByDay: { d1: 100 }, wpmSamples: [{ w: 1, ms: 1 }], milestonesUnlocked: ['m'] };
    const ours = { totalWordsRead: 130, wordsByDay: { d1: 130 }, wpmSamples: [{ w: 1, ms: 1 }, { w: 2, ms: 2 }], milestonesUnlocked: ['m'] };
    const theirs = { totalWordsRead: 150, wordsByDay: { d1: 150 }, wpmSamples: [{ w: 1, ms: 1 }, { w: 3, ms: 3 }], milestonesUnlocked: ['m'] };
    const out = mergeReadingStatsStore(base, ours, theirs);
    expect(out.totalWordsRead).toBe(180);
    expect(out.wordsByDay).toEqual({ d1: 180 });
    expect(out.wpmSamples).toEqual([{ w: 1, ms: 1 }, { w: 3, ms: 3 }, { w: 2, ms: 2 }]);
    const reset = mergeReadingStatsStore(base, { totalWordsRead: 0, wordsByDay: {}, wpmSamples: [], milestonesUnlocked: [] }, base);
    expect(reset).toMatchObject({ totalWordsRead: 0, wordsByDay: {}, wpmSamples: [], milestonesUnlocked: [] });
  });

  it('reading stats: 400 day buckets and 50 in-progress places at most', () => {
    const days = {};
    for (let i = 0; i < 400; i++) days['2025-' + String(1 + Math.floor(i / 28)).padStart(2, '0') + '-' + String(1 + (i % 28)).padStart(2, '0')] = 1;
    const out = mergeReadingStatsStore({ wordsByDay: {} }, { wordsByDay: days }, { wordsByDay: { '2026-11-04': 5 } });
    expect(Object.keys(out.wordsByDay).length).toBe(400);
    expect(out.wordsByDay['2026-11-04']).toBe(5);
    const progress = {};
    for (let i = 0; i < 50; i++) progress['k' + i] = { b: 2, c: [0], t: i + 1 };
    const p = mergeReadingStatsStore({ progress: {} }, { progress }, { progress: { fresh: { b: 2, c: [1], t: 999 } } }).progress;
    expect(Object.keys(p).length).toBe(50);
    expect(p.fresh).toBeTruthy();
    expect(p.k0).toBeUndefined();
  });

  it('reading streak: a day both tabs read counts once; a later tab\'s restart joins the run it never saw', () => {
    const base = { currentStreak: 2, longestStreak: 2, lastReadDate: '2026-11-01', totalDays: 2 };
    const day2 = { currentStreak: 3, longestStreak: 3, lastReadDate: '2026-11-02', totalDays: 3 };
    expect(mergeReadingStreakStore(base, day2, day2)).toEqual(day2);
    const stale = { currentStreak: 1, longestStreak: 2, lastReadDate: '2026-11-03', totalDays: 3 };   // never saw 11-02
    expect(mergeReadingStreakStore(base, stale, day2)).toEqual({ currentStreak: 4, longestStreak: 4, lastReadDate: '2026-11-03', totalDays: 4 });
    const broken = { ...base, currentStreak: 0 };                                                       // this tab's load-time break
    const fresh = { currentStreak: 1, longestStreak: 2, lastReadDate: '2026-11-05', totalDays: 3 };
    expect(mergeReadingStreakStore(base, broken, fresh)).toEqual(fresh);
  });

  it('journal counts: new entries and deletes from both tabs; none left, no live streak', () => {
    const base = { totalEntries: 2, currentStreak: 1, longestStreak: 3, lastEntryDate: '2026-11-01', milestonesUnlocked: [] };
    const ours = { ...base, totalEntries: 0, currentStreak: 0 };                                        // deleted both
    const theirs = { ...base, totalEntries: 3, lastEntryDate: '2026-11-01' };                           // added one
    expect(mergeJournalStatsStore(base, ours, theirs)).toMatchObject({ totalEntries: 1, currentStreak: 1 });
    const gone = { ...base, totalEntries: 1 };
    expect(mergeJournalStatsStore(base, ours, gone)).toMatchObject({ totalEntries: 0, currentStreak: 0 });
  });
});

describe('h1104-16 — the listening library and the places in recordings', () => {
  const U = (n) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/track_' + n + '.mp3';
  const saved = (n, at) => ({ key: null, title: 'T' + n, sub: null, url: U(n), readerCode: 'wmb', partLabel: null, savedAt: at });
  const played = (n, at) => ({ ...saved(n, 0), playedAt: at });
  const lib = (o) => ({ v: 1, saved: [], recent: [], rate: 1, plays: 0, completions: 0, songSaved: [], songRecent: [], songKept: [], songSets: [], ...o });

  it("library: no base, or nothing stored, keeps this tab's copy; in one tab, this tab's copy exactly", () => {
    const ours = lib({ saved: [saved(1, 5)], plays: 3 });
    expect(mergeAudioLibraryStore(null, ours, lib({ saved: [saved(2, 6)] }))).toBe(ours);
    expect(mergeAudioLibraryStore(lib({}), ours, null)).toBe(ours);
    const base = lib({ saved: [saved(2, 1)], plays: 1 });
    expect(mergeAudioLibraryStore(base, ours, JSON.parse(JSON.stringify(base)))).toBe(ours);
  });

  it('library: where each volume\'s listening has come to, the later of the two tabs', () => {
    const p = (n, at, heard = false) => ({ key: 'one:l' + n, title: 'T' + n, sub: null, url: U(n), readerCode: 'B', partLabel: null, at, heard });
    const base = lib({ places: { one: p(1, 1) } });
    const ours = lib({ places: { one: p(2, 20, true) } });
    const theirs = lib({ places: { one: p(3, 30), two: { ...p(9, 5), key: 'two:l9' } } });
    const out = mergeAudioLibraryStore(base, ours, theirs);
    expect(out.places.one).toMatchObject({ url: U(3), at: 30 });
    expect(out.places.two).toMatchObject({ url: U(9) });
    expect(mergeAudioLibraryStore(base, ours, lib({ plays: 2, places: { one: p(1, 1) } })).places.one).toMatchObject({ url: U(2), heard: true });
  });

  it('library: a recording saved, a song kept and plays counted in each tab all stay; a removal is honoured', () => {
    const base = lib({ saved: [saved(1, 1), saved(2, 2)], recent: [played(1, 10)], plays: 4, completions: 1, songSaved: ['s1'], songKept: ['k1'] });
    const ours = lib({ saved: [saved(3, 30), saved(1, 1)], recent: [played(3, 31), played(1, 10)], plays: 5, completions: 2, rate: 1.25, songSaved: ['s1', 's2'], songKept: ['k1'] });   // saved 3, removed 2, played 3
    const theirs = lib({ saved: [saved(4, 40), saved(2, 2), saved(1, 1)], recent: [played(4, 41), played(1, 10)], plays: 6, completions: 1, songSaved: [], songKept: ['k2', 'k1'] });   // saved 4, played 4 twice, unsaved song s1
    const out = mergeAudioLibraryStore(base, ours, theirs);
    expect(out.saved.map((r) => r.url)).toEqual([U(4), U(3), U(1)]);
    expect(out.recent.map((r) => r.url)).toEqual([U(4), U(3), U(1)]);
    expect(out.plays).toBe(7);
    expect(out.completions).toBe(2);
    expect(out.rate).toBe(1.25);
    expect(out.songSaved).toEqual(['s2']);
    expect(out.songKept.sort()).toEqual(['k1', 'k2']);
  });

  it("library: the rate the other tab changed wins over this tab's untouched one; a pre-counter base counts its recent shelf", () => {
    const base = { v: 1, saved: [], recent: [played(1, 1), played(2, 2)], rate: 1 };       // no plays field: 2 by the store's lower bound
    const ours = lib({ recent: [played(3, 3), played(1, 1), played(2, 2)], plays: 3 });
    const theirs = lib({ recent: [played(1, 1), played(2, 2)], plays: 2, rate: 1.5 });
    const out = mergeAudioLibraryStore(base, ours, theirs);
    expect(out.rate).toBe(1.5);
    expect(out.plays).toBe(3);
  });

  it('library: a recording replayed in the other tab keeps its later play; the shelves stay capped', () => {
    const base = lib({ recent: [played(1, 10)] });
    const ours = lib({ recent: [played(2, 20), played(1, 10)] });
    const theirs = lib({ recent: [played(1, 30)] });
    expect(mergeAudioLibraryStore(base, ours, theirs).recent.map((r) => [r.url, r.playedAt])).toEqual([[U(1), 30], [U(2), 20]]);
    const many = (from) => Array.from({ length: 30 }, (_, i) => played(from + i, from + i));
    expect(mergeAudioLibraryStore(lib({}), lib({ recent: many(100) }), lib({ recent: many(200) })).recent.length).toBe(30);
  });

  const P = (o) => ({ v: 1, positions: o });
  it("positions: no base keeps this tab's copy; in one tab, this tab's copy exactly", () => {
    const ours = P({ [U(1)]: { t: 10, d: 100, at: 5 } });
    expect(mergeAudioPositionsStore(undefined, ours, P({}))).toBe(ours);
    const base = P({ [U(2)]: { t: 1, d: 9, at: 1 } });
    expect(mergeAudioPositionsStore(base, ours, P({ [U(2)]: { t: 1, d: 9, at: 1 } }))).toBe(ours);
  });

  it("positions: each tab's places stay, the moved side wins, a cleared place stays cleared, oldest touch first", () => {
    const base = P({ [U(1)]: { t: 10, d: 100, at: 1 }, [U(2)]: { t: 20, d: 100, at: 2 }, [U(3)]: { t: 30, d: 100, at: 3 } });
    const ours = P({ [U(2)]: { t: 20, d: 100, at: 2 }, [U(3)]: { t: 30, d: 100, at: 3 }, [U(1)]: { t: 50, d: 100, at: 9 }, [U(5)]: { t: 5, d: 50, at: 10 } });  // moved 1, cleared nothing, new 5
    const theirs = P({ [U(1)]: { t: 10, d: 100, at: 1 }, [U(3)]: { t: 30, d: 100, at: 3 }, [U(4)]: { t: 4, d: 40, at: 8 } });                                    // cleared 2, new 4
    const out = mergeAudioPositionsStore(base, ours, theirs);
    expect(Object.keys(out.positions)).toEqual([U(3), U(4), U(1), U(5)]);
    expect(out.positions[U(1)].t).toBe(50);
    const both = mergeAudioPositionsStore(base, P({ ...base.positions, [U(1)]: { t: 60, d: 100, at: 7 } }), P({ ...base.positions, [U(1)]: { t: 70, d: 100, at: 8 } }));
    expect(both.positions[U(1)].t).toBe(70);                                                                                                              // both moved it: the later touch
  });

  it('positions: the 200 freshest are kept', () => {
    const map = (from) => Object.fromEntries(Array.from({ length: 200 }, (_, i) => [U(from + i), { t: 1, d: 2, at: from + i }]));
    const out = mergeAudioPositionsStore(P({}), P(map(1000)), P(map(2000)));
    expect(Object.keys(out.positions).length).toBe(200);
    expect(out.positions[U(2199)]).toBeTruthy();
    expect(out.positions[U(1199)]).toBeUndefined();
  });
});

describe('lw-data-21: each capped tab-merge join keeps its rule (under the cap nothing either tab holds is lost; over it the oldest go)', () => {
  const tr = (/** @type {string} */ id, /** @type {number} */ at) => ({ url: 'https://x/' + id + '.mp3', title: id, savedAt: at, playedAt: at });
  const ids = (/** @type {string} */ p, /** @type {number} */ k) => Array.from({ length: k }, (_, i) => p + String(i).padStart(4, '0'));
  /** @param {number} base @param {number} each @param {number} cap @param {string} f @param {(id: string, i: number) => any} mk */
  const lib = (base, each, cap, f, mk) => {
    const B = ids('b', base).map(mk);
    const O = ids('o', each).map((x, i) => mk(x, 1000 + i * 2)).concat(B);
    const T = ids('t', each).map((x, i) => mk(x, 1001 + i * 2)).concat(B);
    return mergeAudioLibraryStore({ [f]: B }, { [f]: O }, { [f]: T })[f];
  };
  for (const [f, cap] of /** @type {[string, number][]} */ ([['saved', 100], ['recent', 30]])) {
    it(f + ': both tabs\' recordings kept under the cap; over it the oldest go', () => {
      const under = lib(cap - 10, 5, cap, f, (x, i) => tr(x, i));
      expect(under.length).toBe(cap);
      const over = lib(cap - 4, 5, cap, f, (x, i) => tr(x, i));
      expect(over.length).toBe(cap);
      for (const x of ids('o', 5).concat(ids('t', 5))) expect(over.some((/** @type {any} */ r) => r.title === x)).toBe(true);
      expect(over.some((/** @type {any} */ r) => r.title === 'b0000')).toBe(false);   // the oldest went
    });
  }
  for (const [f, cap] of /** @type {[string, number][]} */ ([['songSaved', 5000], ['songRecent', 30], ['songKept', 5000]])) {
    it(f + ': both tabs\' songs kept under the cap', () => {
      const under = lib(cap - 10, 5, cap, f, (x) => x);
      expect(new Set(under).size).toBe(cap);
    });
  }
  it('songSets: both tabs\' playlists kept under the cap', () => {
    expect(lib(190, 5, 200, 'songSets', (x, i) => ({ k: x, all: false, grow: false, at: i })).length).toBe(200);
  });
  it('history: both tabs\' visits kept under the cap; over it the oldest go', () => {
    const v = (/** @type {string} */ k, /** @type {number} */ ts) => ({ type: 'l', key: k, ts });
    const mk = (/** @type {number} */ base) => {
      const B = ids('b', base).map((k, i) => v(k, base - i));   // newest first, as the store keeps it
      return mergeHistoryStore(B, ids('o', 5).map((k, i) => v(k, 9000 - i * 2)).concat(B), ids('t', 5).map((k, i) => v(k, 8999 - i * 2)).concat(B));
    };
    expect(mk(1990).length).toBe(2000);
    const over = mk(1996);
    expect(over.length).toBe(2000);
    expect(over.some((/** @type {any} */ e) => e.key === 'b1995')).toBe(false);
    for (const k of ids('o', 5).concat(ids('t', 5))) expect(over.some((/** @type {any} */ e) => e.key === k)).toBe(true);
  });
  it('places in recordings: both tabs\' places kept under the cap; over it the stalest go', () => {
    const mk = (/** @type {number} */ base) => {
      /** @type {Record<string, any>} */ const B = {}; ids('b', base).forEach((u, i) => { B[u] = { t: 1, at: i }; });
      /** @type {Record<string, any>} */ const O = { ...B }; ids('o', 5).forEach((u, i) => { O[u] = { t: 1, at: 1000 + i }; });
      /** @type {Record<string, any>} */ const T = { ...B }; ids('t', 5).forEach((u, i) => { T[u] = { t: 1, at: 2000 + i }; });
      return mergeAudioPositionsStore({ positions: B }, { positions: O }, { positions: T }).positions;
    };
    expect(Object.keys(mk(190)).length).toBe(200);
    const over = mk(196);
    expect(Object.keys(over).length).toBe(200);
    expect('b0000' in over).toBe(false);
    for (const u of ids('o', 5).concat(ids('t', 5))) expect(u in over).toBe(true);
  });
});

describe('lw-data-22: link-picker places and reading stats keep the tab-merge rule (under the cap nothing either tab holds is lost; over it the oldest go)', () => {
  const ids = (/** @type {string} */ p, /** @type {number} */ k) => Array.from({ length: k }, (_, i) => p + String(i).padStart(4, '0'));
  it('link-picker places: both tabs\' kept under 30; over it the oldest go', () => {
    const nav = (/** @type {string} */ id, /** @type {number} */ ts) => ({ kind: 'letter', letterId: id, ts });
    const mk = (/** @type {number} */ base) => {
      const B = ids('b', base).map((x, i) => nav(x, base - i));
      return mergeRecentNavStore(B, ids('o', 2).map((x, i) => nav(x, 900 + i * 2)).concat(B), ids('t', 2).map((x, i) => nav(x, 901 + i * 2)).concat(B));
    };
    expect(mk(26).length).toBe(30);
    const over = mk(28);
    expect(over.length).toBe(30);
    for (const x of ids('o', 2).concat(ids('t', 2))) expect(over.some((/** @type {any} */ e) => e.letterId === x)).toBe(true);
    expect(over.some((/** @type {any} */ e) => e.letterId === 'b0027')).toBe(false);   // the oldest went
  });
  it('reading stats: both tabs\' days, samples and places kept under their caps; over them the oldest go', () => {
    const day = (/** @type {number} */ i) => new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10);
    const mk = (/** @type {number} */ base) => {
      /** @type {Record<string, number>} */ const bd = {}; /** @type {Record<string, any>} */ const bp = {};
      for (let i = 0; i < base; i++) { bd[day(i)] = 10; }
      for (let i = 0; i < base / 8; i++) bp['p' + i] = { t: i, w: 1 };
      const B = { wordsByDay: bd, progress: bp, wpmSamples: [] };
      const O = { wordsByDay: { ...bd, [day(500)]: 5 }, progress: { ...bp, oX: { t: 1000, w: 1 } }, wpmSamples: [] };
      const T = { wordsByDay: { ...bd, [day(501)]: 6 }, progress: { ...bp, tX: { t: 1001, w: 1 } }, wpmSamples: [] };
      return mergeReadingStatsStore(B, O, T);
    };
    const under = mk(398);
    expect(Object.keys(under.wordsByDay).length).toBe(400);
    expect(Object.keys(under.progress)).toEqual(expect.arrayContaining(['oX', 'tX']));
    const over = mk(400);
    expect(Object.keys(over.wordsByDay).length).toBe(400);
    expect(over.wordsByDay[day(500)]).toBe(5);
    expect(over.wordsByDay[day(501)]).toBe(6);
    expect(day(0) in over.wordsByDay).toBe(false);   // the oldest day went
    expect(Object.keys(over.progress).length).toBe(50);
    expect(Object.keys(over.progress)).toEqual(expect.arrayContaining(['oX', 'tX']));
    expect('p0' in over.progress).toBe(false);
  });
});
