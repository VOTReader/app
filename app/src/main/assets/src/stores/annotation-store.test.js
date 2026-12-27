/* Q5.3 — hlTick cache-bust regression test (validates Bin 4 suppresses).
   ─────────────────────────────────────────────────────────────────────
   This test resolves an UNVERIFIED HYPOTHESIS: the 24 `eslint-disable-
   next-line react-hooks/exhaustive-deps -- cache-bust signal` cites
   added in Q3.3e-hlTick claim that listing `hlTick` in a useMemo's deps
   array is load-bearing — that removing it would cause consumers to see
   stale store data. Per [[test-the-suppresses]], every suppress is a
   hypothesis that tests must validate.

   The pattern under test (lifted verbatim from NoteSheet,
   LibraryScreen, etc.):

       const x = React.useMemo(() => SomeStore.get(hlKey), [hlKey, hlTick]);

   We test it at the level it's actually used: a renderHook scenario
   that mirrors what a real React component does — hlKey and hlTick
   threaded as props so they're proper render-tracked values (ESLint's
   exhaustive-deps rule correctly rejects outer-const refs in deps).
   NO MOCKS on the stores per [[dont-over-mock]] — real AnnotationStore
   + jsdom localStorage.

   Two scenarios validated:
     A) WITH hlTick in deps (the production pattern): mutation + hlTick
        bump → consumer sees the new data.
     B) WITHOUT hlTick in deps (the would-be-broken pattern): mutation +
        rerender → consumer sees the OLD data (stale).

   If A passes and B passes (asserting stale), the suppress is JUSTIFIED.
   If both show fresh data, the suppress is unnecessary.
*/

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { AnnotationStore } from './annotation-store.js';

beforeEach(() => {
  // Isolate each test: clear localStorage + bust the AnnotationStore
  // module cache so a fresh load() picks up the cleared storage.
  localStorage.clear();
  AnnotationStore._resetForTests({ forceLoaded: true });
});

describe('AnnotationStore hlTick cache-bust regression (Bin 4 validation)', () => {
  it('A) WITH hlTick in deps — consumer sees fresh data after mutation + hlTick bump', () => {
    const { result, rerender } = renderHook(
      (/** @type {{ hlKey: string, hlTick: number }} */ { hlKey, hlTick }) => React.useMemo(
        () => AnnotationStore.get(hlKey),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- cache-bust signal: this test EXERCISES the production Bin 4 pattern; the disable cite mirrors what NoteSheet/etc. carry. (Removing the cite would lint-fail this very test that proves the pattern works.)
        [hlKey, hlTick]
      ),
      { initialProps: { hlKey: 'letter:test:0', hlTick: 0 } }
    );

    // Initial state — empty.
    expect(result.current).toEqual([]);

    // Mutate the store (the same way the app does on selection → highlight).
    act(() => {
      AnnotationStore.add('letter:test:0', {
        id: 'ann_1', groupId: 'ann_1', kind: 'highlight', color: 'yellow',
        start: 0, end: 10, text: 'hello world',
      });
    });

    // Bump hlTick — what the app does after every store mutation (via
    // setHlTick(t => t + 1)). This re-renders the consumer.
    rerender({ hlKey: 'letter:test:0', hlTick: 1 });

    // With hlTick in deps, the memo recomputes and the consumer sees
    // the new annotation.
    expect(result.current.length).toBe(1);
    expect(result.current[0].id).toBe('ann_1');
    expect(result.current[0].kind).toBe('highlight');
  });

  it('B) WITHOUT hlTick in deps — consumer sees stale data (suppress is justified)', () => {
    // The broken pattern: deps array is `[hlKey]` only. We don't even
    // pass hlTick — just rerender with the same hlKey to simulate a
    // parent re-render (e.g. a sibling state update). The memo's deps
    // don't change, so it returns the cached initial value forever.
    const { result, rerender } = renderHook(
      (/** @type {{ hlKey: string }} */ { hlKey }) => React.useMemo(
        () => AnnotationStore.get(hlKey),
        [hlKey]
      ),
      { initialProps: { hlKey: 'letter:test:0' } }
    );

    expect(result.current).toEqual([]);

    act(() => {
      AnnotationStore.add('letter:test:0', {
        id: 'ann_2', groupId: 'ann_2', kind: 'highlight', color: 'yellow',
        start: 0, end: 10, text: 'hello world',
      });
    });

    rerender({ hlKey: 'letter:test:0' });  // same hlKey — just retrigger render

    // Without hlTick in deps and with hlKey unchanged, useMemo returns
    // its cached result from the initial render — the empty array. The
    // consumer sees STALE data even though the store has been mutated
    // AND the parent re-rendered.
    //
    // This proves the Bin 4 cite is justified: removing hlTick from the
    // production pattern's deps would silently break highlight/note/
    // bookmark refresh after every store mutation.
    expect(result.current.length).toBe(0);
  });

  it('C) hlTick bump alone (no store mutation) — consumer state unchanged but memo recomputes', () => {
    // Edge case: hlTick increments but the store hasn't been mutated.
    // The memo recomputes (because hlTick is in deps) but returns the
    // same data. No false-positive update — just a (cheap) recompute.
    AnnotationStore.add('letter:test:0', {
      id: 'ann_seed', groupId: 'ann_seed', kind: 'highlight', color: 'yellow',
      start: 0, end: 5, text: 'seed',
    });

    const { result, rerender } = renderHook(
      (/** @type {{ hlKey: string, hlTick: number }} */ { hlKey, hlTick }) => React.useMemo(
        () => AnnotationStore.get(hlKey),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- cache-bust signal (production Bin 4 pattern; see test A's cite)
        [hlKey, hlTick]
      ),
      { initialProps: { hlKey: 'letter:test:0', hlTick: 0 } }
    );

    expect(result.current.length).toBe(1);
    expect(result.current[0].id).toBe('ann_seed');

    rerender({ hlKey: 'letter:test:0', hlTick: 1 });

    // Same data — but the memo DID recompute (we can't directly observe
    // the recompute count without a spy; this is implicit).
    expect(result.current.length).toBe(1);
    expect(result.current[0].id).toBe('ann_seed');
  });

  it('D) hlKey change — memo recomputes via hlKey alone (the always-tracked dep)', () => {
    AnnotationStore.add('letter:test:0', {
      id: 'ann_a', groupId: 'ann_a', kind: 'highlight', color: 'yellow',
      start: 0, end: 5, text: 'a',
    });
    AnnotationStore.add('letter:test:1', {
      id: 'ann_b', groupId: 'ann_b', kind: 'underline', color: 'green',
      start: 0, end: 5, text: 'b',
    });

    // hlTick stays 0 — only hlKey changes. Proves hlKey alone drives
    // the recompute when the anchor changes (e.g. user navigates to a
    // different verse).
    const { result, rerender } = renderHook(
      (/** @type {{ hlKey: string, hlTick: number }} */ { hlKey, hlTick }) => React.useMemo(
        () => AnnotationStore.get(hlKey),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- cache-bust signal (production Bin 4 pattern; see test A's cite)
        [hlKey, hlTick]
      ),
      { initialProps: { hlKey: 'letter:test:0', hlTick: 0 } }
    );

    expect(result.current[0].id).toBe('ann_a');

    rerender({ hlKey: 'letter:test:1', hlTick: 0 });

    expect(result.current[0].id).toBe('ann_b');
    expect(result.current[0].kind).toBe('underline');
  });
});

/* ─────────────────────────────────────────────────────────────────────────
   Post-Q5.3: useSyncExternalStore pattern (Q7 migration).
   ─────────────────────────────────────────────────────────────────────────
   The new pattern that REPLACES the hlTick cache-bust. The store's _bump()
   call after each mutation notifies useSyncExternalStore subscribers, which
   triggers React to call getVersion() and re-render the component. The
   component then reads fresh data directly from the store — no useMemo,
   no phantom deps, no eslint disable.
   ───────────────────────────────────────────────────────────────────────── */
describe('AnnotationStore useSyncExternalStore (Q7.2 pattern)', () => {
  it('E) subscribe + read pattern — consumer sees fresh data after mutation', () => {
    const { result } = renderHook(
      (/** @type {{ hlKey: string }} */ { hlKey }) => {
        React.useSyncExternalStore(
          React.useCallback((cb) => AnnotationStore.subscribe(cb), []),
          () => AnnotationStore.getVersion()
        );
        return AnnotationStore.get(hlKey);
      },
      { initialProps: { hlKey: 'letter:test:0' } }
    );
    expect(result.current).toEqual([]);

    // Mutation triggers _bump() internally → useSyncExternalStore
    // notifies subscribers → React re-renders → fresh read.
    act(() => {
      AnnotationStore.add('letter:test:0', {
        id: 'ann_e', groupId: 'ann_e', kind: 'highlight', color: 'yellow',
        start: 0, end: 5, text: 'e',
      });
    });

    // NO rerender({...}) call needed — the store self-notified.
    expect(result.current.length).toBe(1);
    expect(result.current[0].id).toBe('ann_e');
  });

  it('F) every mutation method calls _bump (add / update / remove / removeGroup / recolorGroup / convertGroup)', () => {
    let notifyCount = 0;
    const unsubscribe = AnnotationStore.subscribe(() => { notifyCount++; });
    try {
      const baselineVersion = AnnotationStore.getVersion();

      // add
      AnnotationStore.add('letter:test:f', {
        id: 'ann_f1', groupId: 'g_f', kind: 'highlight', color: 'yellow',
        start: 0, end: 5, text: 'f1',
      });
      // update
      AnnotationStore.update('letter:test:f', 'ann_f1', { color: 'pink' });
      // recolorGroup
      AnnotationStore.recolorGroup('g_f', 'blue');
      // convertGroup
      AnnotationStore.convertGroup('g_f', 'underline');
      // remove
      AnnotationStore.remove('letter:test:f', 'ann_f1');
      // re-add for removeGroup test
      AnnotationStore.add('letter:test:f', {
        id: 'ann_f2', groupId: 'g_f2', kind: 'highlight', color: 'red',
        start: 0, end: 5, text: 'f2',
      });
      // removeGroup
      AnnotationStore.removeGroup('g_f2');

      // 7 mutations should have fired 7 notifications.
      expect(notifyCount).toBe(7);
      // getVersion should have incremented 7 times.
      expect(AnnotationStore.getVersion()).toBe(baselineVersion + 7);
    } finally {
      unsubscribe();
    }
  });
});

describe('AnnotationStore — replaceAll drops malformed segments (ds5 s09.2)', () => {
  it('a null or shapeless segment in a backup is dropped, so removeGroup still works for that key', () => {
    AnnotationStore.replaceAll(/** @type {any} */ ({
      'b-1-1': [null, { id: 'a1', groupId: 'g1', color: 'yellow' }, 'junk', { groupId: 'g2' }],
      'b-1-2': 'not-an-array',
      'b-1-3': [null],
    }));
    expect(AnnotationStore.get('b-1-1')).toEqual([{ id: 'a1', groupId: 'g1', color: 'yellow' }, { groupId: 'g2' }]);
    expect(Object.keys(AnnotationStore._load())).toEqual(['b-1-1']);
    expect(() => AnnotationStore.removeGroup('g1')).not.toThrow();
    expect(AnnotationStore.get('b-1-1')).toEqual([{ groupId: 'g2' }]);
  });
});

describe('AnnotationStore — branch coverage (tests-6 item 6)', () => {
  /** @param {string} id @param {string} groupId @param {number} [start] @param {number} [end] @returns {{ id: string, groupId: string, kind: 'highlight', color: string, start: number, end: number, text: string }} */
  const ann = (id, groupId, start = 0, end = 10) => ({
    id, groupId, kind: 'highlight', color: 'yellow', start, end, text: id,
  });

  it('add keeps caller-supplied groupId, kind and created stamps', () => {
    AnnotationStore.add('k:stamps', { ...ann('s1', 'g1'), kind: 'underline', created: 12345 });
    const [stored] = AnnotationStore.get('k:stamps');
    expect(stored.groupId).toBe('g1');
    expect(stored.kind).toBe('underline');
    expect(stored.created).toBe(12345);
    expect(stored.updated).toEqual(expect.any(Number));
  });

  it('add to an existing bucket appends instead of replacing', () => {
    AnnotationStore.add('k:pair', ann('p1', 'g1'));
    AnnotationStore.add('k:pair', ann('p2', 'g1'));
    expect(AnnotationStore.get('k:pair').map((h) => h.id)).toEqual(['p1', 'p2']);
  });

  it('update on an unknown key and an unknown id are no-ops', () => {
    expect(() => AnnotationStore.update('no-key', 'x', { color: 'red' })).not.toThrow();
    AnnotationStore.add('k:upd', ann('u1', 'g1'));
    AnnotationStore.update('k:upd', 'nope', { color: 'red' });
    expect(AnnotationStore.get('k:upd')[0].color).toBe('yellow');
    expect(AnnotationStore.get('k:upd')).toHaveLength(1);
  });

  it('remove on an unknown key is a no-op; removing one of two keeps the bucket', () => {
    expect(() => AnnotationStore.remove('no-key', 'x')).not.toThrow();
    AnnotationStore.add('k:rem', ann('r1', 'g1'));
    AnnotationStore.add('k:rem', ann('r2', 'g1'));
    AnnotationStore.remove('k:rem', 'r1');
    expect(AnnotationStore.get('k:rem').map((h) => h.id)).toEqual(['r2']);
    expect(Object.keys(AnnotationStore.all())).toContain('k:rem');
  });

  it('removeAllForKey drops the whole bucket', () => {
    AnnotationStore.add('k:all', ann('a1', 'g1'));
    AnnotationStore.add('k:other', ann('a2', 'g1'));
    AnnotationStore.removeAllForKey('k:all');
    expect(AnnotationStore.get('k:all')).toEqual([]);
    expect(AnnotationStore.get('k:other')).toHaveLength(1);
  });

  // review of 12-24: a mark over verses 7 and 8, verse 8 marked before, went out as "Isaiah 53:8-7"
  it('getByGroup gives them in the order they are read, whichever was marked first', () => {
    const mark = (/** @type {string} */ key, /** @type {string} */ groupId) => AnnotationStore.add(key, { id: key + groupId, groupId, kind: 'highlight', start: 0, end: 5, color: 'yellow', text: 'words', created: 1 });
    const order = (/** @type {string[]} */ keys) => { keys.forEach((k) => mark(k, keys[0])); return AnnotationStore.getByGroup(keys[0]).map((x) => x.key); };
    mark('bible:isaiah:53:8', 'before');
    mark('bible:isaiah:53:10', 'before');
    expect(order(['bible:isaiah:53:7', 'bible:isaiah:53:8', 'bible:isaiah:53:9', 'bible:isaiah:53:10'])).toEqual(['bible:isaiah:53:7', 'bible:isaiah:53:8', 'bible:isaiah:53:9', 'bible:isaiah:53:10']);
    // A prophecy card: the Old Testament's words stand over the New's.
    expect(order(['letter:more-than-a-man:2:ot:1', 'letter:more-than-a-man:2:nt:0', 'letter:more-than-a-man:2:vot:0'])).toEqual(['letter:more-than-a-man:2:ot:1', 'letter:more-than-a-man:2:nt:0', 'letter:more-than-a-man:2:vot:0']);
    // An answer's block ids do not always follow its page: as they were marked.
    expect(order(['wtlb:abortion:12', 'wtlb:abortion:3'])).toEqual(['wtlb:abortion:12', 'wtlb:abortion:3']);
  });

  // lane marks 12-27: three paragraphs of Words To Live By marked over a mark on the third: its sheet, its copy and its note began at the third
  it('getByGroup reads an entry of short pieces from its top, whatever was marked before and wherever an id stands', () => {
    const w = /** @type {any} */ (window);
    w.WTLB_ONE = [{ id: 'come-love-awaits-you', paragraphs: [{}, {}, {}, {}] }];
    w.ANSWERS = [{ id: 'regarding-marriage', paragraphs: [{ bid: 0 }, { bid: 3 }, { bid: 1 }, { bid: 2 }] }];
    try {
      const mark = (/** @type {string} */ key, /** @type {string} */ groupId) => AnnotationStore.add(key, { id: key + groupId, groupId, kind: 'highlight', start: 0, end: 5, color: 'yellow', text: 'words', created: 1 });
      for (const id of ['come-love-awaits-you', 'regarding-marriage']) {
        mark('wtlb:' + id + ':2', 'before ' + id);
        for (const n of [0, 1, 2, 3]) mark('wtlb:' + id + ':' + n, id);
      }
      const read = (/** @type {string} */ id) => AnnotationStore.getByGroup(id).map((x) => x.key.split(':')[2]).join();
      expect(read('come-love-awaits-you')).toBe('0,1,2,3');
      expect(read('regarding-marriage')).toBe('0,3,1,2');
    } finally { delete w.WTLB_ONE; delete w.ANSWERS; }
  });

  it('getByGroup gathers only the matching group across keys', () => {
    AnnotationStore.add('k:g1a', ann('g1a', 'g1'));
    AnnotationStore.add('k:g2', ann('g2a', 'g2'));
    AnnotationStore.add('k:g1b', ann('g1b', 'g1'));
    const found = AnnotationStore.getByGroup('g1');
    expect(found.map((f) => f.ann.id).sort()).toEqual(['g1a', 'g1b']);
    expect(found.map((f) => f.key).sort()).toEqual(['k:g1a', 'k:g1b']);
  });

  it('recolorGroup touches only the matching group', () => {
    AnnotationStore.add('k:rc', ann('c1', 'g1'));
    AnnotationStore.add('k:rc', ann('c2', 'g2'));
    AnnotationStore.recolorGroup('g1', 'blue');
    const [one, two] = AnnotationStore.get('k:rc');
    expect(one.color).toBe('blue');
    expect(two.color).toBe('yellow');
  });

  it('recolorGroup makes an old note-kind mark a highlight, so its new color shows', () => {
    AnnotationStore.add('k:old', { ...ann('o1', 'g_old'), kind: 'note' });
    AnnotationStore.recolorGroup('g_old', 'green');
    expect(AnnotationStore.get('k:old')[0]).toMatchObject({ kind: 'highlight', color: 'green' });
  });

  it('convertGroup touches only the matching group', () => {
    AnnotationStore.add('k:cv', ann('v1', 'g1'));
    AnnotationStore.add('k:cv', ann('v2', 'g2'));
    AnnotationStore.convertGroup('g1', 'note');
    const [one, two] = AnnotationStore.get('k:cv');
    expect(one.kind).toBe('note');
    expect(two.kind).toBe('highlight');
  });

  it('replaceAll(null) clears to an empty map', () => {
    AnnotationStore.add('k:ra', ann('ra1', 'g1'));
    AnnotationStore.replaceAll(null);
    expect(AnnotationStore.all()).toEqual({});
    expect(AnnotationStore.get('k:ra')).toEqual([]);
  });
});

describe('AnnotationStore — default stamps (tests-6 item 6)', () => {
  it('add without groupId or kind stamps groupId from id and kind highlight', () => {
    AnnotationStore.add('k:defaults', { id: 'd1', start: 0, end: 5, text: 'd' });
    const [stored] = AnnotationStore.get('k:defaults');
    expect(stored.groupId).toBe('d1');
    expect(stored.kind).toBe('highlight');
  });
});
