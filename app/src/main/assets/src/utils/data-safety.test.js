// @ts-nocheck
/* The copies the app makes by itself: when one is taken, which are kept, that damage is noticed and a wiped library comes back. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { CachedStore, _resetStoreRegistry, setStoreWriteFence } from '../stores/cached-store.js';
import { StorageHealth } from './storage-health.js';
import { DataSafety, summarize, looksDamaged, mergeForRestore, HEALTH_SKIP_KEY, SKIP_CLEAR_ALL, PROGRESS_RESET_KEY, weeklyCopyJson } from './data-safety.js';
import { validateImportEnvelope } from './import-validators.js';
import { applyImportPayload } from './backup.js';
import { pruneSnapshotNames, newestFirst, snapshotName, snapshotTime, KEEP_DAYS, KEEP_WEEKS, snapshotSink, PRE_KEEP_MS } from './snapshot-sink.js';
import { announceLibraryChange, heldByOtherTab } from './other-tabs.js';
import { createBackupFlow } from './backup-flow.js';

vi.mock('./other-tabs.js', async (importOriginal) => ({ ...(/** @type {any} */ (await importOriginal())), announceLibraryChange: vi.fn(), heldByOtherTab: vi.fn(() => false) }));

describe('damage, copies, restore', () => {
  // W8: what this page tells the other open tabs (the channel itself: other-tabs.test.js).

  const ANN = { 'bible:john:3:16': [{ id: 'a1', groupId: 'a1', kind: 'highlight', start: 0, end: 5, color: 'yellow', created: 1, updated: 1 }],
    'letter:x:1': [{ id: 'a2', groupId: 'a2', kind: 'highlight', start: 0, end: 5, color: 'gold', created: 2, updated: 2 }] };
  const NOTES = { a1: { groupId: 'a1', body: 'n1', keys: ['bible:john:3:16'], created: 1, updated: 1 },
    a2: { groupId: 'a2', body: 'n2', keys: ['letter:x:1'], created: 2, updated: 2 } };
  const LINKS = [{ id: 'l1', source: { key: 'a' }, target: { key: 'b' }, created: 1 }];
  const STATE = { theme: 'dark', readItems: Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['k' + i, 1])), tabs: [{ id: 't' }] };

  /** A sink held in memory, the same shape snapshot-sink returns (the phone app's, unless `kind` says the web's). */
  function memorySink(kind = 'android') {
    const files = new Map();
    return {
      kind,
      files,
      save: vi.fn(async (json) => { files.set(snapshotName(Date.now() + files.size * 1000), json); return true; }),
      list: async () => [...files.keys()].sort().reverse().map((name) => ({ name, at: snapshotTime(name), size: files.get(name).length })),
      read: async (name) => files.get(name) || '',
      clear: async () => { files.clear(); return true; },
    };
  }

  let stores;
  async function seed(data) {
    for (const [name, v] of Object.entries(data)) await IDBAdapter.put(name, 'v', v);
  }

  beforeEach(async () => {
    localStorage.clear();
    IDBAdapter._resetForTests();
    await new Promise((r) => { const q = indexedDB.deleteDatabase('votreader'); q.onsuccess = q.onerror = q.onblocked = () => r(); });
    // An ordinary boot: the database was there. (Each case's fake database is created afresh,
    // which would otherwise read as a database the browser threw away - W9.)
    vi.spyOn(IDBAdapter, 'openInfo').mockReturnValue(null);
    await IDBAdapter.delete('meta', 'new');
    _resetStoreRegistry();
    stores = ['vot-annotations', 'vot-notes', 'vot-links', 'vot-state', 'vot-history', 'vot-reading-plans'].map((n) => {
      const s = CachedStore(n, /links|history|plans/.test(n) ? [] : {}, { idb: true });
      s._resetForTests({ forceLoaded: true });
      return s;
    });
    StorageHealth.setDataMissing(null);
    DataSafety._resetForTests();
  });

  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); setStoreWriteFence(false); });

  describe('summarize / score / looksDamaged', () => {
    it('a small library lost whole is damage where its marks were many records; one or two things taken away are not', () => {
      const over = (/** @type {number} */ n) => ({ 'vot-annotations': Object.fromEntries(Array.from({ length: n * 3 }, (_, i) => ['bible:john:3:' + i, [{ id: 's' + i, groupId: 'g' + (i % n), kind: 'highlight' }]])) });
      const old = (/** @type {number} */ n) => ({ 'vot-bookmarks': Array.from({ length: n * 3 }, (_, i) => ({ id: 'b' + i, hlKey: 'bible:john:' + (i % n + 1) + ':' + (i + 1), label: 'x' })) });
      const gone = (/** @type {any} */ was, /** @type {any} */ is) => looksDamaged(summarize(was), summarize(is));
      for (const of of [over, old]) {
        expect(gone(of(4), {})).toBe(true);
        expect([gone(of(1), {}), gone(of(2), {}), gone(of(4), of(3))]).toEqual([false, false, false]);
      }
      expect(gone(over(4), old(4))).toBe(true);   // the one gone, the other come: each is judged by itself
    });

    it('10-02 on the owner phone (55 highlights, 6 notes ... -> 0) is damage; a small library is never judged', () => {
      const then = { highlights: 55, notes: 6, links: 3, bookmarks: 0, journal: 0, notebooks: 1, readMarks: 627, history: 1755 };
      const now = { highlights: 0, notes: 0, links: 0, bookmarks: 0, journal: 0, notebooks: 0, readMarks: 96, history: 172 };
      expect(looksDamaged(then, now)).toBe(true);
      expect(looksDamaged({ ...now, highlights: 2 }, now)).toBe(false);          // under MIN_SCORE
      expect(looksDamaged(then, { ...then, highlights: 40 })).toBe(false);        // a few deletions
    });
  });

  describe('run(): the boot pass', () => {
    it('snapshots once a day after every store loaded, with a summary', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      expect(await DataSafety.run({ sink })).toBe('snapshotted');
      expect(await DataSafety.run({ sink })).toBe('fresh');
      expect(sink.files.size).toBe(1);
      const snap = JSON.parse([...sink.files.values()][0]);
      expect(snap.stores['vot-annotations']).toEqual(ANN);
      expect(snap.summary.highlights).toBe(2);
    });

    it('waits while any store is not loaded', async () => {
      stores[0]._resetForTests();                   // pending
      expect(await DataSafety.run({ sink: memorySink() })).toBe('not-loaded');
    });

    it('a library much smaller than the newest snapshot raises data-missing and is NOT snapshotted', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      const yesterday = Date.now() - 86400000;
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(yesterday);
      await DataSafety.run({ sink });
      vi.useRealTimers();
      // The WebView comes back nearly empty (one read mark: a TOTAL wipe restores on its
      // own since 2026-10-11, see 'wipe-proof' below; anything less asks).
      for (const n of ['vot-annotations', 'vot-notes', 'vot-links']) await IDBAdapter.put(n, 'v', n === 'vot-links' ? [] : {});
      await IDBAdapter.put('vot-state', 'v', { theme: 'dark', readItems: { k0: 1 } });
      expect(await DataSafety.run({ sink })).toBe('damaged');
      expect(sink.files.size).toBe(1);
      const missing = StorageHealth.getReport().dataMissing;
      expect(missing.then.highlights).toBe(2);
      expect(missing.now.highlights).toBe(0);
    });

    it('an import or Clear All reload (HEALTH_SKIP_KEY) is not a loss, and the token is used once', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      await DataSafety.run({ sink });
      vi.useRealTimers();
      await IDBAdapter.put('vot-annotations', 'v', {});
      await IDBAdapter.put('vot-notes', 'v', {});
      await IDBAdapter.put('vot-state', 'v', {});
      localStorage.setItem(HEALTH_SKIP_KEY, '1');
      expect(await DataSafety.run({ sink })).toBe('snapshotted');      // the reader's new library, snapshotted now
      expect(localStorage.getItem(HEALTH_SKIP_KEY)).toBeNull();
      expect(StorageHealth.getReport().dataMissing).toBeNull();
    });
  });

  describe('restoreMissing(): a merge, never a replace', () => {
    it('adds back what the snapshot has and keeps what was made since', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      await DataSafety.run({ sink });
      vi.useRealTimers();
      // The loss, then one new highlight and one new read mark made since.
      const fresh = { 'bible:gen:1:1': [{ id: 'a9', groupId: 'a9', kind: 'highlight', start: 0, end: 3, color: 'blue', created: 9, updated: 9 }] };
      await IDBAdapter.put('vot-annotations', 'v', fresh);
      await IDBAdapter.put('vot-notes', 'v', {});
      await IDBAdapter.put('vot-links', 'v', []);
      await IDBAdapter.put('vot-state', 'v', { theme: 'light', readItems: { new1: 1 }, tabs: [{ id: 'now' }] });
      expect(await DataSafety.run({ sink })).toBe('damaged');
      const was = document.URL;
      history.replaceState({ n: 1 }, '', '?p=bible:john:3:16');   // as a friend's link that has opened leaves it
      const reload = vi.fn(() => { expect(history.state, 'the link opens again after this reload').toBeNull(); });
      expect(await DataSafety.restoreMissing({ sink, reload })).toBe(true);
      expect(reload).toHaveBeenCalled();
      history.replaceState(null, '', was);
      const ann = await IDBAdapter.get('vot-annotations', 'v');
      expect(Object.keys(ann).sort()).toEqual(['bible:gen:1:1', 'bible:john:3:16', 'letter:x:1']);
      expect(Object.keys(await IDBAdapter.get('vot-notes', 'v')).sort()).toEqual(['a1', 'a2']);
      const st = await IDBAdapter.get('vot-state', 'v');
      expect(Object.keys(st.readItems)).toHaveLength(31);
      expect(st.theme).toBe('light');                    // the live session fields win
      expect(st.tabs).toEqual([{ id: 'now' }]);
      // No skip token: the next boot checks the restored library like any other.
      expect(localStorage.getItem(HEALTH_SKIP_KEY)).toBeNull();
    });

    it('a copy the reader picks comes back with no finding at all, and nothing made since goes', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      await DataSafety.run({ sink });
      const { copies } = await DataSafety.status({ sink });
      expect(copies).toHaveLength(1);
      await IDBAdapter.put('vot-notes', 'v', { mine: { id: 'mine', text: 'since', updated: 9 } });
      const reload = vi.fn();
      expect(await DataSafety.restoreMissing({ sink, reload, pick: copies[0] })).toBe(true);
      expect(reload).toHaveBeenCalled();
      expect(Object.keys(await IDBAdapter.get('vot-notes', 'v')).sort()).toEqual(['a1', 'a2', 'mine']);
    });

    /* 12-27: the entries newer than the copy are gone, their photos and voice notes are not, and the sweep deleted those a week later. */
    it('what the entries newer than the copy held is kept from the sweep; by hand, what is on its list since the loss as well', async () => {
      const seen = () => JSON.parse(localStorage.getItem('vot-media-orphans-seen'));
      localStorage.setItem('vot-media-orphans-seen', '{"older":5}');
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      await DataSafety.run({ sink });
      const { copies } = await DataSafety.status({ sink });
      expect(seen(), 'a healthy start is no loss').toEqual({ older: 5 });
      await seed({ 'vot-annotations': {}, 'vot-notes': {}, 'vot-links': [], 'vot-state': {} });
      expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('restored');
      expect(seen()).toEqual({ older: 5, '*': 1 });
      expect(await DataSafety.restoreMissing({ sink, reload: vi.fn(), pick: copies[0] })).toBe(true);
      expect(seen()).toEqual({ '*': 1 });
    });

    it('from the library before a restore, words of a note or an entry written in since come back too; from a daily copy each stays as it is now', async () => {
      const note = (updated, body) => ({ g: { groupId: 'g', body, updated } });
      await seed({ 'vot-annotations': ANN, 'vot-notes': note(5, 'NEW words'), 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      await DataSafety.run({ sink, force: true });
      const copy = (await DataSafety.status({ sink })).copies[0];
      const body = async () => (await IDBAdapter.get('vot-notes', 'v')).g.body;
      await IDBAdapter.put('vot-notes', 'v', note(9, 'old words, and a line'));
      expect(await DataSafety.restoreMissing({ sink, reload: vi.fn(), pick: copy })).toBe(true);
      expect(await body()).toBe('old words, and a line');
      expect(await DataSafety.restoreMissing({ sink, reload: vi.fn(), pick: { ...copy, before: true } })).toBe(true);
      expect(await body()).toBe('old words, and a line\n\nNEW words');

      const entry = (updated, text) => ({ list: [{ id: 'e', title: 'T', created: 1, updated, blocks: [{ id: 'a', type: 'p', text }] }] });
      const texts = (opts) => mergeForRestore('vot-journal', entry(9, 'old words, and a line'), entry(5, 'NEW words'), opts).list.map((e) => e.blocks.map((b) => b.text));
      expect(texts()).toEqual([['old words, and a line']]);
      expect(texts({ before: true })).toEqual([['old words, and a line', 'NEW words']]);
    });

    it('mergeForRestore keeps flags set on either side and history from both', () => {
      expect(mergeForRestore('vot-tour-done', false, true)).toBe(true);
      const h = mergeForRestore('vot-history', [{ key: 'a', ts: 2 }], [{ key: 'b', ts: 1 }, { key: 'a', ts: 2 }]);
      expect(h.map((e) => e.key)).toEqual(['a', 'b']);
    });
  });

  describe('pruneSnapshotNames (the web copy of SnapshotStore.prune)', () => {
    const prune = (names, broken) => pruneSnapshotNames(newestFirst(names.map((name) => ({ name }))), broken);
    it('keeps one per day for 7 days, then one per week for 4 weeks', () => {
      const names = [];
      const d = new Date(2026, 7, 1, 9);
      for (let i = 0; i < 60; i++) {
        names.push(snapshotName(d.getTime()), snapshotName(d.getTime() + 8 * 3600000));
        d.setDate(d.getDate() + 1);
      }
      const drop = prune(names);
      const keep = names.filter((n) => !drop.includes(n)).sort().reverse();
      expect(keep).toHaveLength(KEEP_DAYS + KEEP_WEEKS);
      expect(new Set(keep.slice(0, 7).map((n) => n.slice(5, 13))).size).toBe(7);
      expect(keep.slice(0, 7).every((n) => n.endsWith('170000.json'))).toBe(true);   // the later save of each day
    });

    it('W9: a broken file (a save killed before it wrote) never keeps its day, so the good copy before it stays', () => {
      const names = ['snap-20261001-090000.json', 'snap-20261001-180000.json', 'snap-20261002-090000.json'];
      expect(prune(names, new Set(['snap-20261001-180000.json']))).toEqual(['snap-20261001-180000.json']);
    });
  });

  describe('refuter findings (datasafe 10-05 second pass)', () => {
    it('one store lost on its own is damage even when the total holds up', () => {
      const then = { highlights: 55, notes: 0, links: 0, bookmarks: 0, journal: 0, notebooks: 0, readMarks: 700, history: 0 };
      const now = { ...then, highlights: 0 };
      expect(looksDamaged(then, now)).toBe(true);
    });

    it('streak, stats and audio merge field by field, not live-wins', () => {
      const streak = mergeForRestore('vot-reading-streak',
        { currentStreak: 1, longestStreak: 1, lastReadDate: '2026-10-05', totalDays: 1 },
        { currentStreak: 48, longestStreak: 48, lastReadDate: '2026-09-24', totalDays: 48 });
      expect(streak).toEqual({ currentStreak: 1, longestStreak: 48, lastReadDate: '2026-10-05', totalDays: 48 });
      const stats = mergeForRestore('vot-reading-stats',
        { totalWordsRead: 10, wordsByDay: { '2026-10-05': 10 }, progress: { a: { t: 5, w: 1 } } },
        { totalWordsRead: 300000, wordsByDay: { '2026-09-24': 900 }, progress: { a: { t: 1, w: 9 }, b: { t: 2, w: 3 } } });
      expect(stats.totalWordsRead).toBe(300000);
      expect(stats.wordsByDay).toEqual({ '2026-10-05': 10, '2026-09-24': 900 });
      expect(stats.progress).toEqual({ a: { t: 5, w: 1 }, b: { t: 2, w: 3 } });
      // the newer place in a recording, not the one further in: he had begun it anew (sweep v084)
      const pos = mergeForRestore('vot-audio-positions', { v: 1, positions: { x: { t: 300, at: 2000 } } }, { v: 1, positions: { x: { t: 2400, at: 1000 }, y: { t: 2 } } });
      expect(pos.positions).toEqual({ x: { t: 300, at: 2000 }, y: { t: 2 } });
    });

    it('Keep as is clears the finding and snapshots the smaller library at once', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      StorageHealth.setDataMissing({ name: 'x', at: 0, then: {}, now: {} });
      expect(await DataSafety.acceptCurrent({ sink })).toBe('snapshotted');
      expect(StorageHealth.getReport().dataMissing).toBeNull();
      expect(sink.files.size).toBe(1);
    });

    // id-datasafe 4: a tap before the stores were loaded took the question away and saved nothing.
    it('Keep as is before every store has loaded keeps the finding and saves nothing', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink(), finding = { name: 'x', at: 0, then: {}, now: {} };
      StorageHealth.setDataMissing(finding);
      stores[0]._resetForTests();                   // pending
      expect(await DataSafety.acceptCurrent({ sink })).toBe('not-loaded');
      expect(StorageHealth.getReport().dataMissing).toEqual(finding);
      expect(sink.files.size).toBe(0);
    });

    it('a restore whose write fails lifts the fence, changes nothing and keeps the finding', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      await DataSafety.run({ sink });
      vi.useRealTimers();
      await IDBAdapter.put('vot-annotations', 'v', {});
      await IDBAdapter.put('vot-notes', 'v', {});
      await IDBAdapter.put('vot-state', 'v', {});
      expect(await DataSafety.run({ sink })).toBe('damaged');
      const { isStoreWriteFenced } = await import('../stores/cached-store.js');
      vi.spyOn(IDBAdapter, 'put').mockRejectedValue(Object.assign(new Error('quota'), { name: 'QuotaExceededError' }));
      const reload = vi.fn();
      expect(await DataSafety.restoreMissing({ sink, reload })).toBe(false);
      expect(reload).not.toHaveBeenCalled();
      expect(isStoreWriteFenced()).toBe(false);
      expect(StorageHealth.getReport().dataMissing).not.toBeNull();
    });

    /* W8 (sweep 2026-10-13): a Restore writes into the database the other tabs keep open, so they
       get no versionchange; they hear it on the channel, or their next save writes the old copy
       back over the restored stores. */
    it('W8: the other open tabs hear "changing" before the first write and "changed" with the reload', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      await DataSafety.run({ sink });
      vi.useRealTimers();
      await IDBAdapter.put('vot-annotations', 'v', {});
      await IDBAdapter.put('vot-notes', 'v', {});
      await IDBAdapter.put('vot-state', 'v', {});
      expect(await DataSafety.run({ sink })).toBe('damaged');
      const order = [];
      vi.mocked(announceLibraryChange).mockReset().mockImplementation((kind) => { order.push(kind); });
      const realPut = IDBAdapter.put;
      vi.spyOn(IDBAdapter, 'put').mockImplementation((...a) => { order.push('put'); return realPut.apply(IDBAdapter, a); });
      expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(true);
      expect(order[0]).toBe('changing');
      expect(order).toContain('put');
      expect(order.at(-1)).toBe('changed');
    });

    /* data-rest-n2 (audit 11-23): a restore that wrote some parts and then failed said "Your data is unchanged". */
    it('data-rest-n2: a restore cut off after a write says what it put back, never "unchanged"', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      await DataSafety.run({ sink });
      vi.useRealTimers();
      await IDBAdapter.put('vot-annotations', 'v', {});
      await IDBAdapter.put('vot-notes', 'v', {});
      await IDBAdapter.put('vot-state', 'v', {});
      expect(await DataSafety.run({ sink })).toBe('damaged');
      const quota = Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      const realPut = IDBAdapter.put;
      vi.spyOn(IDBAdapter, 'put').mockImplementationOnce((...a) => realPut.apply(IDBAdapter, a)).mockRejectedValue(quota);
      expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(false);
      const text = document.getElementById('vot-toast-restore').textContent;
      expect(text).not.toMatch(/unchanged/i);
      expect(text).toMatch(/part way.*highlights/i);
      expect(StorageHealth.getReport().dataMissing).not.toBeNull();   // the finding stays: Restore can be tapped again
    });

    it('data-rest-n2: a snapshot holding a part this build does not know restores the rest, and leaves that part alone', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      await DataSafety.run({ sink });
      vi.useRealTimers();
      // a snapshot a newer build wrote: one more part, before (so the restore meets it first) the parts this build knows
      const [name] = [...sink.files.keys()];
      const snap = JSON.parse(sink.files.get(name));
      snap.stores = { 'vot-from-a-newer-build': { x: 1 }, ...snap.stores };
      sink.files.set(name, JSON.stringify(snap));
      await IDBAdapter.put('vot-annotations', 'v', {});
      await IDBAdapter.put('vot-notes', 'v', {});
      await IDBAdapter.put('vot-state', 'v', {});
      expect(await DataSafety.run({ sink })).toBe('damaged');
      const reload = vi.fn();
      expect(await DataSafety.restoreMissing({ sink, reload })).toBe(true);
      expect(reload).toHaveBeenCalled();
      expect(Object.keys(await IDBAdapter.get('vot-notes', 'v')).sort()).toEqual(['a1', 'a2']);
    });

    it('W8: a tab whose library another tab changed restores nothing (its writes would not land)', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      await DataSafety.run({ sink });
      vi.useRealTimers();
      await IDBAdapter.put('vot-annotations', 'v', {});
      await IDBAdapter.put('vot-notes', 'v', {});
      await IDBAdapter.put('vot-state', 'v', {});
      expect(await DataSafety.run({ sink })).toBe('damaged');
      vi.mocked(heldByOtherTab).mockReturnValueOnce(true);
      vi.mocked(announceLibraryChange).mockReset();
      const reload = vi.fn();
      expect(await DataSafety.restoreMissing({ sink, reload })).toBe(false);
      expect(reload).not.toHaveBeenCalled();
      expect(announceLibraryChange).not.toHaveBeenCalled();
    });

    it('a progress reset tells the next boot the smaller read ledger is the reader\'s own, with its own token (W9)', async () => {
      const { allowProgressClear } = await import('../stores/store-merge.js');
      allowProgressClear();
      expect(localStorage.getItem(PROGRESS_RESET_KEY)).toBe('1');
      expect(localStorage.getItem(HEALTH_SKIP_KEY)).toBeNull();      // never the whole-library skip
    });
  });

  describe('the weekly copy in Downloads/VOTReader (dl-weekly)', () => {
    /** DownloadsCopy.kt in memory: keeps the newest 4, like the real one. */
    function fakeBridge(supported = true) {
      const files = [];
      return {
        files,
        weeklyCopySave: vi.fn((json) => { files.push({ json, at: Date.now() }); files.splice(0, Math.max(0, files.length - 4)); return true; }),
        weeklyCopyStatus: () => JSON.stringify({ supported, count: files.length, newestAt: files.length ? files[files.length - 1].at : 0 }),
        weeklyCopyClear: vi.fn(() => { files.length = 0; return true; }),
      };
    }
    const DAY = 86400000;
    async function runOn(day, sink, bridge) {
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.UTC(2026, 9, 1, 15) + day * DAY);
      try { return await DataSafety.run({ sink, weeklyBridge: bridge }); } finally { vi.useRealTimers(); }
    }

    it('is written on the first healthy pass, then once a week', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      const bridge = fakeBridge();
      for (let day = 0; day < 15; day++) await runOn(day, sink, bridge);
      expect(bridge.weeklyCopySave).toHaveBeenCalledTimes(3);          // days 0, 7, 14
      expect(DataSafety.weeklyStatus({ bridge })).toMatchObject({ supported: true, on: true, count: 3 });
    });

    it('is never written from a library that looks damaged or empty', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const sink = memorySink();
      const bridge = fakeBridge();
      await runOn(0, sink, bridge);
      for (const n of ['vot-annotations', 'vot-notes', 'vot-links']) await IDBAdapter.put(n, 'v', n === 'vot-links' ? [] : {});
      await IDBAdapter.put('vot-state', 'v', { theme: 'dark', readItems: { k0: 1 } });
      expect(await runOn(8, sink, bridge)).toBe('damaged');
      expect(bridge.weeklyCopySave).toHaveBeenCalledTimes(1);
    });

    it('Clear All deletes every copy, and a pass already saving writes no new one (vs3)', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      const bridge = fakeBridge();
      for (let day = 0; day < 22; day += 7) await runOn(day, memorySink(), bridge);
      expect(DataSafety.weeklyStatus({ bridge }).count).toBe(4);
      expect(DataSafety.clearWeeklyCopies({ bridge })).toBe(true);
      expect(DataSafety.weeklyStatus({ bridge }).count).toBe(0);
      // Clear All lands while the day's snapshot is still saving.
      DataSafety._resetForTests();
      const sink = memorySink();
      const save = sink.save;
      sink.save = vi.fn(async (json) => { DataSafety.clearWeeklyCopies({ bridge }); return save(json); });
      await runOn(30, sink, bridge);
      expect(DataSafety.weeklyStatus({ bridge }).count).toBe(0);
    });

    it('is a backup Import accepts, and importing it never prunes journal photos', async () => {
      localStorage.setItem('vot-state', JSON.stringify(STATE));
      const parsed = JSON.parse(weeklyCopyJson({ 'vot-annotations': ANN, 'vot-notes': NOTES }, Date.UTC(2026, 9, 5)));
      expect(validateImportEnvelope(parsed)).toEqual([]);
      expect(parsed.data['vot-state']).toBe(JSON.stringify(STATE));
      expect('media' in parsed).toBe(false);
      const mediaStore = { allIds: vi.fn(async () => ['photo-1']), delete: vi.fn(async () => {}), put: vi.fn(async () => {}) };
      await applyImportPayload(parsed, {
        storesMap: {}, flagMap: {}, mediaStore,
        validateStorePayload: () => [], validateMediaRecord: () => [],
      });
      expect(mediaStore.delete).not.toHaveBeenCalled();
      // The trap it avoids: the same file with media: {} deletes every photo on the phone.
      await applyImportPayload({ ...parsed, media: {} }, {
        storesMap: {}, flagMap: {}, mediaStore,
        validateStorePayload: () => [], validateMediaRecord: () => [],
      });
      expect(mediaStore.delete).toHaveBeenCalledWith('photo-1');
    });
  });

  describe('wipe-proof (2026-10-11: the owner phone lost its database again, and Restore left settings and tabs reset)', () => {
    const SNAP_STATE = {
      theme: 'dark', settings: { translation: 'rnkjv', fontScale: '0.9' }, activeTabIdx: 1, activeReadKey: 'mark',
      tabs: [{ screen: 'bible-idx', bookId: 'mark' }, { screen: 'home' }],
      readItems: Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['k' + i, 1])),
    };
    const WIPED_STATE = { theme: 'light', settings: { translation: 'nkjv' }, tabs: [{ screen: 'home' }], activeTabIdx: 0, activeReadKey: null, readItems: {} };
    const LIBRARY = { 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': SNAP_STATE, 'vot-history': [{ key: 'h1', ts: 1 }] };
    const byName = (n) => stores.find((s) => s._idbStoreName === n);

    /** Yesterday's healthy boot: a snapshot of `library`. */
    async function snapshotYesterday(sink, library = LIBRARY) {
      await seed(library);
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      try { expect(await DataSafety.run({ sink })).toBe('snapshotted'); } finally { vi.useRealTimers(); }
      DataSafety._resetForTests();                       // a new boot
    }
    /** The WebView threw the database away: every store back to its default. */
    async function wipe() {
      for (const n of ['vot-annotations', 'vot-notes']) await IDBAdapter.put(n, 'v', {});
      for (const n of ['vot-links', 'vot-history', 'vot-reading-plans']) await IDBAdapter.put(n, 'v', []);
      await IDBAdapter.put('vot-state', 'v', WIPED_STATE);
    }
    /** Today's healthy boot with LIBRARY in memory (the stores loaded it). */
    async function healthyBoot(sink) {
      await seed(LIBRARY);
      for (const [n, v] of Object.entries(LIBRARY)) byName(n)._cache = JSON.parse(JSON.stringify(v));
      expect(['snapshotted', 'fresh']).toContain(await DataSafety.run({ sink }));
    }

    it("Restore after a total wipe takes the snapshot's settings, theme and tabs; a partial loss keeps the live ones", () => {
      const st = mergeForRestore('vot-state', WIPED_STATE, SNAP_STATE, { wiped: true });
      expect(st).toMatchObject({ theme: 'dark', settings: SNAP_STATE.settings, tabs: SNAP_STATE.tabs, activeTabIdx: 1, activeReadKey: 'mark' });
      expect(Object.keys(st.readItems)).toHaveLength(30);
      expect(mergeForRestore('vot-state', { ...WIPED_STATE, readItems: { x: 1 } }, SNAP_STATE).theme).toBe('light');
    });

    it('counters keep the higher value, id lists union, and a list of samples is never emptied', () => {
      const lib = mergeForRestore('vot-audio-library', { v: 3, recent: [], saved: [], plays: 71, completions: 2, rate: 1 },
        { v: 3, recent: [], saved: [], plays: 416, completions: 765, rate: 1.25 }, { wiped: true });
      expect(lib).toMatchObject({ plays: 416, completions: 765, rate: 1.25 });
      expect(mergeForRestore('vot-audio-library', { plays: 1, rate: 1 }, { plays: 5, rate: 1.25 }).rate).toBe(1);
      const stats = mergeForRestore('vot-reading-stats', { milestonesUnlocked: ['read-first'], wpmSamples: [] },
        { milestonesUnlocked: ['read-first', 'read-200'], wpmSamples: [210, 230] });
      expect(stats.milestonesUnlocked).toEqual(['read-first', 'read-200']);
      expect(stats.wpmSamples).toEqual([210, 230]);
    });

    it('a total wipe at boot restores on its own, settings and tabs included, and the next boot says from when', async () => {
      const sink = memorySink();
      byName('vot-state')._idbLsShim = (v) => ({ theme: v.theme });     // the boot script's copy
      await snapshotYesterday(sink);
      await wipe();
      localStorage.setItem('vot-state', JSON.stringify({ theme: 'light' }));
      const reload = vi.fn();
      expect(await DataSafety.run({ sink, reload })).toBe('restored');
      expect(reload).toHaveBeenCalledTimes(1);
      expect(JSON.parse(localStorage.getItem('vot-state')).theme).toBe('dark');   // no light first paint
      const st = await IDBAdapter.get('vot-state', 'v');
      expect(st).toMatchObject({ theme: 'dark', tabs: SNAP_STATE.tabs, settings: SNAP_STATE.settings });
      expect(Object.keys(st.readItems)).toHaveLength(30);
      expect(Object.keys(await IDBAdapter.get('vot-annotations', 'v')).sort()).toEqual(['bible:john:3:16', 'letter:x:1']);
      expect(await IDBAdapter.get('vot-history', 'v')).toHaveLength(1);
      DataSafety._resetForTests();                       // the reload
      setStoreWriteFence(false);
      expect(['snapshotted', 'fresh']).toContain(await DataSafety.run({ sink }));
      expect(document.getElementById('vot-toast-restored').textContent).toMatch(/restored/i);
      expect(localStorage.getItem('vot-restored-note')).toBeNull();
    });

    it.each([
      ['a highlight and its note', { 'vot-annotations': { 'bible:john:3:16': ANN['bible:john:3:16'] }, 'vot-notes': { a1: NOTES.a1 } }],
      ['four highlights', { 'vot-annotations': { 'bible:john:3:16': [1, 2, 3, 4].map((i) => ({ id: 'a' + i, groupId: 'a' + i, kind: 'highlight', color: 'gold', start: i, end: i + 1 })) } }],
      ['places and history only', { 'vot-history': [{ key: 'h1', ts: 1 }] }],
    ])('a small library comes back on its own too when the database was thrown away: %s', async (_name, small) => {
      const sink = memorySink();
      await snapshotYesterday(sink, { 'vot-annotations': {}, 'vot-notes': {}, 'vot-links': [], 'vot-history': [], 'vot-state': { ...SNAP_STATE, readItems: {} }, ...small });
      await wipe();
      expect(await DataSafety.run({ sink, reload: vi.fn() }), 'the same database, emptied by the reader').not.toBe('restored');
      DataSafety._resetForTests();
      vi.spyOn(IDBAdapter, 'openInfo').mockReturnValue(/** @type {any} */ ({ oldVersion: 0 }));
      expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('restored');
      for (const [store, v] of Object.entries(small)) expect(await IDBAdapter.get(store, 'v'), store).toEqual(v);
      expect(await IDBAdapter.get('vot-state', 'v')).toMatchObject({ theme: 'dark', tabs: SNAP_STATE.tabs });
    });

    it('restores on its own once per snapshot in ten minutes; if the loss comes back at once, the banner asks', async () => {
      const sink = memorySink();
      await snapshotYesterday(sink);
      await wipe();
      expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('restored');
      DataSafety._resetForTests(); setStoreWriteFence(false);
      await wipe();
      const reload = vi.fn();
      expect(await DataSafety.run({ sink, reload })).toBe('damaged');
      expect(reload).not.toHaveBeenCalled();
      expect(StorageHealth.getReport().dataMissing).toMatchObject({ coming: false });
    });

    it('REPRO: a nearly full phone that Chrome clears every half hour gets its library back every time', async () => {
      const sink = memorySink();
      await snapshotYesterday(sink);
      for (const later of [0, 30 * 60000, 60 * 60000]) {
        await wipe();
        StorageHealth.setDataMissing(null);
        const at = Date.now() + later;
        expect(await DataSafety.run({ sink, now: () => at, reload: vi.fn() })).toBe('restored');
        DataSafety._resetForTests(); setStoreWriteFence(false);
      }
    });

    // Refuter 10-11: an empty library the reader chose (a progress reset, Clear All whose
    // snapshot delete failed, Keep as is) must be recorded, or the boot after next compares
    // it with an older full snapshot and restores over the reader's choice.
    it('a library the reader emptied on purpose (the skip token) is snapshotted, so no later boot restores over it', async () => {
      const sink = memorySink();
      await snapshotYesterday(sink);
      await wipe();                                      // what a reset of everything leaves
      localStorage.setItem(HEALTH_SKIP_KEY, '1');
      expect(await DataSafety.run({ sink })).toBe('snapshotted');
      DataSafety._resetForTests();
      const reload = vi.fn();
      expect(await DataSafety.run({ sink, reload })).toBe('fresh');      // the boot after next
      expect(reload).not.toHaveBeenCalled();
      expect(StorageHealth.getReport().dataMissing).toBeNull();
    });

    it('a partial loss still asks (the banner); it never restores on its own', async () => {
      const sink = memorySink();
      const six = Object.fromEntries(Array.from({ length: 6 }, (_, i) => ['bible:ps:1:' + i, [{ id: 'p' + i, groupId: 'p' + i, kind: 'highlight', start: 0, end: 2, created: i, updated: i }]]));
      await snapshotYesterday(sink, { ...LIBRARY, 'vot-annotations': six });
      await IDBAdapter.put('vot-annotations', 'v', {});  // every highlight gone, notes and read marks intact
      const reload = vi.fn();
      expect(await DataSafety.run({ sink, reload })).toBe('damaged');
      expect(reload).not.toHaveBeenCalled();
    });

    describe('saveLatest: a snapshot every time the reader leaves the app', () => {
      it("does nothing before this boot's health pass found the library healthy", async () => {
        expect(await DataSafety.saveLatest({ sink: memorySink() })).toBe('off');
      });

      it('saves what the stores hold in memory, a save still in flight included', async () => {
        const sink = memorySink();
        await healthyBoot(sink);
        const before = sink.save.mock.calls.length;
        byName('vot-annotations')._cache = { ...ANN, 'bible:gen:1:1': [{ id: 'a9', groupId: 'a9', kind: 'highlight', start: 0, end: 3, created: 9, updated: 9 }] };
        expect(await DataSafety.saveLatest({ sink })).toBe('snapshotted');
        expect(sink.save.mock.calls.length).toBe(before + 1);
        const snap = JSON.parse(sink.save.mock.calls.at(-1)[0]);
        expect(Object.keys(snap.stores['vot-annotations'])).toContain('bible:gen:1:1');
        expect(snap.summary.highlights).toBe(3);
        expect(await DataSafety.saveLatest({ sink })).toBe('unchanged');
      });

      it('a library in memory under half of the last snapshot raises the finding and is not saved', async () => {
        const sink = memorySink();
        await healthyBoot(sink);
        const before = sink.save.mock.calls.length;
        byName('vot-annotations')._cache = {};
        byName('vot-notes')._cache = {};
        byName('vot-state')._cache = { ...SNAP_STATE, readItems: {} };
        expect(await DataSafety.saveLatest({ sink })).toBe('damaged');
        expect(sink.save.mock.calls.length).toBe(before);
        expect(StorageHealth.getReport().dataMissing).not.toBeNull();
        expect(await DataSafety.saveLatest({ sink })).toBe('off');       // nothing more until the reader chooses
      });

      it('never while a restore, an import or Clear All has fenced the stores', async () => {
        const sink = memorySink();
        await healthyBoot(sink);
        byName('vot-notes')._cache = { ...NOTES, a3: { groupId: 'a3', body: 'n3', created: 3, updated: 3 } };
        setStoreWriteFence(true, { storesOnly: true });
        expect(await DataSafety.saveLatest({ sink })).toBe('off');
      });

      it('leaving the app (the page goes hidden) takes one', async () => {
        const sink = memorySink();
        await healthyBoot(sink);
        const before = sink.save.mock.calls.length;
        byName('vot-notes')._cache = { ...NOTES, a3: { groupId: 'a3', body: 'n3', created: 3, updated: 3 } };
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        try {
          document.dispatchEvent(new Event('visibilitychange'));
          await vi.waitFor(() => expect(sink.save.mock.calls.length).toBe(before + 1));
        } finally {
          delete document.visibilityState;
        }
      });

      it('on the web it snapshots the database, not this tab\'s possibly stale memory', async () => {
        const sink = memorySink('opfs');
        await healthyBoot(sink);
        const before = sink.save.mock.calls.length;
        // Another tab added a note: it is in the database, not in this tab's memory.
        await IDBAdapter.put('vot-notes', 'v', { ...NOTES, b1: { groupId: 'b1', body: 'other tab', created: 7, updated: 7 } });
        expect(await DataSafety.saveLatest({ sink })).toBe('snapshotted');
        expect(sink.save.mock.calls.length).toBe(before + 1);
        expect(Object.keys(JSON.parse(sink.save.mock.calls.at(-1)[0]).stores['vot-notes'])).toContain('b1');
      });

      it('a page whose database another tab deleted or upgraded (versionchange) saves nothing more', async () => {
        const sink = memorySink();
        await healthyBoot(sink);
        byName('vot-notes')._cache = { ...NOTES, a7: { groupId: 'a7', body: 'n7', created: 7, updated: 7 } };
        const db = await IDBAdapter.open();
        db.onversionchange(new Event('versionchange'));  // Clear All in another tab deletes the database
        expect(await DataSafety.saveLatest({ sink })).toBe('off');
      });

      it('the browser closing the database for good mid-session takes one from memory at once', async () => {
        const sink = memorySink();
        await healthyBoot(sink);
        const before = sink.save.mock.calls.length;
        byName('vot-notes')._cache = { ...NOTES, a4: { groupId: 'a4', body: 'n4', created: 4, updated: 4 } };
        const db = await IDBAdapter.open();
        db.close();
        await new Promise((res) => { indexedDB.deleteDatabase(IDBAdapter.DB_NAME).onsuccess = res; });
        db.onclose();                                    // what Chromium does when it finds the store corrupt
        await vi.waitFor(() => expect(sink.save.mock.calls.length).toBe(before + 1));
        expect(Object.keys(JSON.parse(sink.save.mock.calls.at(-1)[0]).stores['vot-notes'])).toContain('a4');
      });

      // Chrome throws a whole site's storage away on a nearly full phone, under the open page (2026-12-26). What the page holds in
      // memory goes into one last copy, and the next document puts that back.
      describe('the storage is gone under the open page (web)', () => {
        const note = (id) => ({ groupId: id, body: id, created: 5, updated: 5 });
        const notes = () => Object.keys(JSON.parse(sink.save.mock.calls.at(-1)[0]).stores['vot-notes']);
        let sink;
        let n;
        beforeEach(async () => {
          localStorage.setItem('vot-ls-cleanup-done', '1');
          sink = memorySink('opfs');
          sink.save.mockImplementation(async (json) => { const name = snapshotName(Date.now() + 1000 * (sink.files.size + 1)); sink.files.set(name, json); return name; });
        });
        const gone = async () => {
          n = sink.save.mock.calls.length;
          const db = await IDBAdapter.open();
          db.close();
          await new Promise((res) => { indexedDB.deleteDatabase(IDBAdapter.DB_NAME).onsuccess = res; });
          db.onclose();
        };
        const saved = () => vi.waitFor(() => expect(sink.save.mock.calls.length).toBe(n + 1));

        it('the Liked Songs, which no store holds, are in it', async () => {
          const votes = { 'song-votes': { ASLJwIIL: { v: 1, at: 5 } } };
          await IDBAdapter.put('meta', 'song-votes', votes['song-votes']);
          await healthyBoot(sink);
          byName('vot-notes')._cache = { ...NOTES, a4: note('a4') };
          vi.stubGlobal('SongVotes', { all: () => ({ Zj7pQ2xK: { v: 1, at: 9 } }) });   // liked a minute ago
          try {
            await gone();
            await saved();
          } finally { vi.unstubAllGlobals(); }
          expect(JSON.parse(sink.save.mock.calls.at(-1)[0]).meta).toEqual({ 'song-votes': { ...votes['song-votes'], Zj7pQ2xK: { v: 1, at: 9 } } });
        });

        it('what another tab saved meanwhile is in it, and what this page deleted since its own copy is not', async () => {
          await healthyBoot(sink);
          byName('vot-notes')._cache = { a1: NOTES.a1, mine: note('mine') };
          await gone();
          await saved();
          expect(notes()).toEqual(['a1', 'mine']);
          const theirs = { ...JSON.parse(sink.save.mock.calls[0][0]) };
          theirs.stores = { ...theirs.stores, 'vot-notes': { ...NOTES, theirs: note('theirs') } };
          await sink.save(JSON.stringify(theirs));
          expect(await DataSafety.saveLatest({ sink })).toBe('snapshotted');
          expect(notes().sort()).toEqual(['a1', 'a2', 'mine', 'theirs']);
          byName('vot-notes')._cache = { mine: note('mine') };   // deleted here since: gone from the next one, but for what the other copy has
          await DataSafety.saveLatest({ sink });
          expect(notes().sort()).toEqual(['a1', 'a2', 'mine', 'theirs']);
        });

        it('an entry of the journal that one of two tabs deleted does not come back by the other one, whichever saves last', async () => {
          const e = (/** @type {string} */ id, updated = 5) => ({ id, title: id, blocks: [], created: 1, updated });
          const entries = () => JSON.parse(sink.save.mock.calls.at(-1)[0]).stores['vot-journal'].list.map((/** @type {any} */ x) => x.id).sort();
          const journal = CachedStore('vot-journal', { list: [] }, { idb: true });
          await IDBAdapter.put('vot-journal', 'v', { list: [e('a')] });
          await journal._hydrate();
          await healthyBoot(sink);
          journal._cache = { list: [e('a'), e('deleted'), e('back'), e('written', 90)] };        // it never heard of the deletions
          await gone();
          await saved();
          const theirs = JSON.parse(sink.save.mock.calls.at(-1)[0]);
          theirs.stores = { ...theirs.stores, 'vot-journal': { list: [e('a'), e('back'), e('theirs')], gone: { deleted: 50, back: 40, written: 50 } } };
          await sink.save(JSON.stringify(theirs));
          expect(await DataSafety.saveLatest({ sink })).toBe('snapshotted');
          expect(entries()).toEqual(['a', 'back', 'theirs', 'written']);
          journal._cache = { list: [e('a'), e('back')], gone: { theirs: 60, back: 60 } };        // and the other way about
          await DataSafety.saveLatest({ sink });
          expect(entries()).toEqual(['a', 'back']);
          // The later time of each deletion, from either of the two: an older one let the entry come back by a third tab.
          journal._cache = { list: [e('a'), e('back')], gone: { theirs: 60, back: 60, deleted: 20 } };
          await DataSafety.saveLatest({ sink });
          expect(JSON.parse(sink.save.mock.calls.at(-1)[0]).stores['vot-journal'].gone).toEqual({ deleted: 50, written: 50, theirs: 60, back: 60 });
          // He once deleted all his data, so '*' is in both: an entry written since and deleted in the other tab is no entry put back.
          journal._cache = { list: [e('a', 200), e('x', 200)], gone: { '*': 100 } };
          theirs.stores['vot-journal'] = { list: [e('a', 200)], gone: { '*': 100, x: 300 } };
          await sink.save(JSON.stringify(theirs));
          await DataSafety.saveLatest({ sink });
          expect(entries()).toEqual(['a']);
        });

        it('the reader cleared the site himself (localStorage went too): nothing is kept, now or later', async () => {
          await healthyBoot(sink);
          byName('vot-notes')._cache = { ...NOTES, a4: note('a4') };
          localStorage.clear();
          await gone();
          expect(await DataSafety.saveLatest({ sink })).toBe('off');
          localStorage.setItem('vot-ls-cleanup-done', '1');      // whatever is written there after it
          expect(await DataSafety.saveLatest({ sink })).toBe('off');
          expect(sink.save.mock.calls.length).toBe(n);
        });
      });
    });

    // W9 (sweep 2026-10-13): one book's progress reset switched the whole check off for the next
    // boot, and an unreadable newest snapshot meant no check at all, so a wipe or a damaged
    // library became the newest snapshot and the good copies rotated out.
    describe('W9: wipe detection is never switched off, nor anchored to a broken snapshot', () => {
      const MANY_READ = { ...SNAP_STATE, readItems: Object.fromEntries(Array.from({ length: 300 }, (_, i) => ['k' + i, 1])) };
      const SIX = Object.fromEntries(Array.from({ length: 6 }, (_, i) => ['bible:ps:3:' + i, [{ id: 'w' + i, groupId: 'w' + i, kind: 'highlight', start: 0, end: 2, created: i, updated: i }]]));
      const FRESH = { oldVersion: 0, newVersion: 13, dataLoss: 'total', dataLossMessage: 'IndexedDB (database was corrupt): Unknown corruption', at: 1 };
      const progressReset = async () => (await import('../stores/store-merge.js')).allowProgressClear();

      it("after one book's progress reset, a wipe at the next cold start still restores on its own", async () => {
        const sink = memorySink();
        await snapshotYesterday(sink);
        await progressReset();                             // then the app is closed
        await wipe();                                      // and the WebView throws the database away
        const reload = vi.fn();
        expect(await DataSafety.run({ sink, reload })).toBe('restored');
        expect(reload).toHaveBeenCalledTimes(1);
      });

      it('a database created or reset this boot is a loss whatever the token: an import\'s or a progress reset\'s', async () => {
        const readsOnly = { 'vot-state': MANY_READ, 'vot-history': [{ key: 'h1', ts: 1 }] };   // mostly read marks
        for (const token of ['import', 'progress']) {
          const sink = memorySink();
          await snapshotYesterday(sink, readsOnly);
          if (token === 'import') localStorage.setItem(HEALTH_SKIP_KEY, '1'); else await progressReset();
          await wipe();
          vi.mocked(IDBAdapter.openInfo).mockReturnValue(FRESH);
          const reload = vi.fn();
          expect(await DataSafety.run({ sink, reload }), token).toBe('restored');
          expect(Object.keys((await IDBAdapter.get('vot-state', 'v')).readItems), token).toHaveLength(300);
          vi.mocked(IDBAdapter.openInfo).mockReturnValue(null);
          localStorage.clear(); DataSafety._resetForTests(); setStoreWriteFence(false); StorageHealth.setDataMissing(null);
        }
      });

      it('where the database is new, the library comes back by itself beside what was made since', async () => {
        const sink = memorySink(), marks = (/** @type {string[]} */ ids) => ({ 'vot-notes': Object.fromEntries(ids.map((id) => [id, { id, text: id }])) });
        await snapshotYesterday(sink, { ...marks(['one', 'two', 'three']), 'vot-state': SNAP_STATE });
        await wipe();
        await seed(marks(['since']));
        const reload = vi.fn(() => { expect(StorageHealth.getReport().dataMissing.coming).toBe(true); }), ids = async () => Object.keys(await IDBAdapter.get('vot-notes', 'v')).sort();
        await IDBAdapter.put('meta', 'new', 1);
        expect(await DataSafety.run({ sink, reload })).toBe('restored');
        expect(await ids()).toEqual(['one', 'since', 'three', 'two']);
        expect(reload).toHaveBeenCalledTimes(1);
        const { theme, tabs, settings } = await IDBAdapter.get('vot-state', 'v');
        expect({ theme, tabs, settings }, 'his own, not what a new database begins with').toEqual({ theme: SNAP_STATE.theme, tabs: SNAP_STATE.tabs, settings: SNAP_STATE.settings });
      });

      it('a reading plan alone is a library too: it has its copy, and comes back where the database is new', async () => {
        const sink = memorySink(), plans = [{ id: 'p1', name: 'John', tracks: [], ticks: {} }];
        await snapshotYesterday(sink, { 'vot-reading-plans': plans });
        await wipe();
        await IDBAdapter.put('meta', 'new', 1);
        expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('restored');
        expect(await IDBAdapter.get('vot-reading-plans', 'v')).toMatchObject(plans);
      });

      it('where the database is new, a library that has more than its copy is whole', async () => {
        const sink = memorySink(), marks = (/** @type {number} */ n) => ({ 'vot-annotations': Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, [{ id: 'a' + i, start: 0, end: 2, text: 'x' }]])) });
        await snapshotYesterday(sink, marks(9));
        await seed(marks(12));
        await IDBAdapter.put('meta', 'new', 1);
        expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('snapshotted');
        expect(StorageHealth.getReport().dataMissing).toBeNull();
        expect(await IDBAdapter.get('meta', 'new')).toBeUndefined();
      });

      it('a restore of its own that comes to no end is no secret', async () => {
        const sink = memorySink(), read = sink.read.bind(sink), timer = vi.spyOn(globalThis, 'setTimeout');
        await snapshotYesterday(sink);
        await wipe();
        let asked = 0;
        sink.read = (/** @type {string} */ name) => (asked++ ? new Promise(() => {}) : read(name));   // Chrome, its storage just cleared: one answer, and no second
        void DataSafety.run({ sink, reload: vi.fn() });
        const missing = () => StorageHealth.getReport().dataMissing;
        await vi.waitFor(() => { expect(asked).toBe(2); });
        expect(missing()).toMatchObject({ coming: true });
        /** @type {any} */ (timer.mock.calls.find((c) => c[1] === 20000)?.[0])?.();
        expect(missing()).toBeTruthy();
        expect(missing().coming).toBeFalsy();
      });

      it("Clear All's own token holds on the fresh database Clear All made: a copy its delete left goes now, or is no more the newest", async () => {
        for (const goes of [true, false]) {
          const sink = memorySink();
          await snapshotYesterday(sink);
          if (!goes) sink.clear = async () => false;
          await wipe();
          localStorage.setItem(HEALTH_SKIP_KEY, SKIP_CLEAR_ALL);
          vi.mocked(IDBAdapter.openInfo).mockReturnValue({ oldVersion: 0, newVersion: 13, dataLoss: 'none', dataLossMessage: '', at: 1 });
          const reload = vi.fn();
          expect(await DataSafety.run({ sink, reload }), String(goes)).toBe(goes ? 'empty' : 'snapshotted');
          expect(sink.files.size, String(goes)).toBe(goes ? 0 : 2);
          expect(reload).not.toHaveBeenCalled();
          expect(StorageHealth.getReport().dataMissing).toBeNull();
          vi.mocked(IDBAdapter.openInfo).mockReturnValue(null);
          DataSafety._resetForTests();
          // and the start after it brings nothing back
          expect(['empty', 'fresh'], String(goes)).toContain(await DataSafety.run({ sink, reload }));
          expect(reload).not.toHaveBeenCalled();
          localStorage.clear(); DataSafety._resetForTests();
        }
      });

      it('a newest snapshot cut short (a power cut) is walked past: the library is judged against the newest that reads', async () => {
        const sink = memorySink();
        await snapshotYesterday(sink, { ...LIBRARY, 'vot-annotations': SIX });
        const good = [...sink.files.keys()][0];
        sink.files.set(snapshotName(snapshotTime(good) + 3600000), sink.files.get(good).slice(0, 300));
        await IDBAdapter.put('vot-annotations', 'v', {});  // every highlight gone, the rest intact
        const saves = sink.save.mock.calls.length;
        expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('damaged');
        expect(StorageHealth.getReport().dataMissing.name).toBe(good);
        expect(sink.save.mock.calls.length).toBe(saves);  // the damaged library never becomes the baseline
      });

      it('when every snapshot is broken for good, the library is saved so a good copy exists again', async () => {
        const sink = memorySink();
        sink.files.set(snapshotName(Date.now() - 86400000), '{"app":"VOTReader","stores":{"vot-no');
        await seed(LIBRARY);
        expect(await DataSafety.run({ sink })).toBe('snapshotted');
      });
    });

    // sweep v034: Clear All deleted the safety copies before its database deletes and left this
    // page marked cleared, so one whose library delete failed left the library on the device with
    // no copy of it, and none taken again until a reload.
    describe('sweep v034: Clear All is marked before its deletes, and one that fails is not', () => {
      const NOTE8 = { ...NOTES, a8: { groupId: 'a8', body: 'n8', created: 8, updated: 8 } };
      /** A delete's versionchange (newVersion null), or an upgrade's. @param {number | null} newVersion */
      const versionChange = (newVersion) => Object.assign(new Event('versionchange'), { newVersion });

      it('nothing is saved while Clear All runs; once it fails, the session saves again', async () => {
        const sink = memorySink();
        await healthyBoot(sink);
        byName('vot-notes')._cache = NOTE8;
        DataSafety.beginClear();
        expect(await DataSafety.saveLatest({ sink })).toBe('off');
        // Its own deleteDatabase told this page's connection to close before it failed.
        (await IDBAdapter.open()).onversionchange(versionChange(null));
        DataSafety.abortClear();
        expect(await DataSafety.saveLatest({ sink })).toBe('snapshotted');
      });

      describe('end to end, through the Clear All flow on the phone app', () => {
        /** SnapshotStore.kt and DownloadsCopy.kt in memory, behind the AndroidBridge methods the sinks call. */
        function phoneBridge() {
          const snaps = new Map();
          const weekly = [];
          return {
            snaps, weekly,
            snapshotSave: (json) => { snaps.set(snapshotName(Date.now() + snaps.size * 1000), json); return true; },
            snapshotList: () => JSON.stringify([...snaps.keys()].sort().reverse().map((name) => ({ name, at: snapshotTime(name), size: snaps.get(name).length }))),
            snapshotRead: (name) => snaps.get(name) || '',
            snapshotClear: () => { snaps.clear(); return true; },
            weeklyCopySave: (json) => { weekly.push({ json, at: Date.now() }); return true; },
            weeklyCopyStatus: () => JSON.stringify({ supported: true, count: weekly.length, newestAt: weekly.length ? weekly[weekly.length - 1].at : 0 }),
            weeklyCopyClear: () => { weekly.length = 0; return true; },
          };
        }
        const GLOBALS = ['AndroidBridge', 'DataSafety', 'showToast', 'setStoreWriteFence'];
        afterEach(() => { for (const g of GLOBALS) delete globalThis[g]; });

        it('a library delete that fails leaves the library, its snapshots and its weekly copy, and the next leave snapshots it', async () => {
          const bridge = phoneBridge();
          Object.assign(globalThis, { AndroidBridge: bridge, DataSafety, showToast: vi.fn(), setStoreWriteFence });
          await healthyBoot(undefined);                  // the phone app's own sinks
          expect(bridge.snaps.size).toBe(1);
          expect(bridge.weekly.length).toBe(1);
          // The library's delete closes this page's own connection (versionchange), then fails.
          const db = await IDBAdapter.open();
          vi.spyOn(indexedDB, 'deleteDatabase').mockImplementation((name) => {
            const req = {};
            queueMicrotask(() => {
              if (name !== 'votreader') { req.onsuccess(); return; }
              db.onversionchange(versionChange(null));
              req.onerror();
            });
            return req;
          });
          vi.spyOn(console, 'warn').mockImplementation(() => {});
          const flow = createBackupFlow({
            busyRef: { current: false }, reloadPendingRef: { current: false }, reloadTimerRef: { current: 0 },
            setBusy: () => {}, setVerifyReport: () => {}, confirmImport: async () => true, diagnosticLog: [],
          });
          await flow.clearAllPersonalData();
          expect(globalThis.showToast).toHaveBeenLastCalledWith(expect.objectContaining({ text: expect.stringMatching(/not everything/i) }));
          expect(bridge.snaps.size).toBe(1);
          expect(bridge.weekly.length).toBe(1);
          byName('vot-notes')._cache = NOTE8;
          expect(await DataSafety.saveLatest()).toBe('snapshotted');
          expect(bridge.snaps.size).toBe(2);
        });
      });
    });
  });
  describe('mergeForRestore: the stores no restore test reached yet (votreader-tests-7 item 6)', () => {
    it('reading plans: runs from both sides survive and their ticks union', () => {
      const merged = mergeForRestore('vot-reading-plans',
        [{ id: 'p1', updated: 5, ticks: { 'gen:1': '2026-10-01' } }],
        [{ id: 'p1', updated: 3, ticks: { 'gen:2': '2026-10-02' } }, { id: 'p2', updated: 1, ticks: {} }]);
      expect(merged.map((r) => r.id)).toEqual(['p1', 'p2']);
      expect(merged[0].ticks).toEqual({ 'gen:1': '2026-10-01', 'gen:2': '2026-10-02' });
    });

    it('notebooks, journal and journal-notebooks: list entries from both sides survive, the newer edit wins', () => {
      for (const name of ['vot-notebooks', 'vot-journal', 'vot-journal-notebooks']) {
        const merged = mergeForRestore(name,
          { list: [{ id: 'e1', updated: 5, title: 'live' }] },
          { list: [{ id: 'e2', updated: 1, title: 'snap only' }, { id: 'e1', updated: 9, title: 'snap newer' }] });
        expect(merged.list.map((r) => r.id).sort()).toEqual(['e1', 'e2']);
        expect(merged.list.find((r) => r.id === 'e1').title).toBe('snap newer');
      }
    });

    it('streak: a run the wipe cut joins back up, and a wiped day count adds', () => {
      const live = { currentStreak: 3, longestStreak: 3, lastReadDate: '2026-10-04', totalDays: 3 };
      const snap = { currentStreak: 10, longestStreak: 10, lastReadDate: '2026-10-01', totalDays: 30 };
      expect(mergeForRestore('vot-reading-streak', live, snap))
        .toMatchObject({ currentStreak: 13, longestStreak: 13, lastReadDate: '2026-10-04', totalDays: 30 });
      expect(mergeForRestore('vot-reading-streak', live, snap, { wiped: true }).totalDays).toBe(33);
    });

    it('audio library: kept playlists (songSets) union by key, this phone\'s choice first', () => {
      const lib = mergeForRestore('vot-audio-library',
        { songSets: [{ k: 'words', all: false, grow: false, at: 2 }] },
        { songSets: [{ k: 'spoken', all: false, grow: true, at: 1 }, { k: 'words', all: true, grow: true, at: 1 }] });
      expect(lib.songSets).toEqual([{ k: 'words', all: false, grow: false, at: 2 }, { k: 'spoken', all: false, grow: true, at: 1 }]);
    });
  });

  describe('data-1: whenJudged, the verdict the journal media prune waits for', () => {
    const JOURNAL = { list: [1, 2, 3, 4].map((i) => ({ id: 'j' + i, blocks: [{ type: 'image', mediaId: 'm' + i }] })) };

    it('REPRO: the journal record gone under a 4-entry snapshot judges damaged, so nothing may prune', async () => {
      const journal = CachedStore('vot-journal', { list: [] }, { idb: true });
      journal._resetForTests({ forceLoaded: true });
      await seed({ 'vot-state': STATE, 'vot-journal': JOURNAL });
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      expect(await DataSafety.run({ sink })).toBe('snapshotted');
      vi.useRealTimers();
      DataSafety._resetForTests();                  // the next boot
      await IDBAdapter.delete('vot-journal', 'v');  // the record loads as defaults, still "ready"
      expect(await DataSafety.run({ sink })).toBe('damaged');
      const verdict = await DataSafety.whenJudged();
      expect(verdict).toBe('damaged');
      expect(DataSafety.judgedHealthy(verdict)).toBe(false);
    });
  });

  describe('data-rest-n1: Liked Songs ride in the snapshots and come back on Restore', () => {
    const VOTES = { 'song-a': { v: 1, at: 100 } };

    it('REPRO: the snapshot carries meta.song-votes; a restore after a wipe merges it back', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      await IDBAdapter.put('meta', 'song-votes', VOTES);
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      expect(await DataSafety.run({ sink })).toBe('snapshotted');
      vi.useRealTimers();
      expect(JSON.parse([...sink.files.values()][0]).meta).toEqual({ 'song-votes': VOTES });
      for (const n of ['vot-annotations', 'vot-notes']) await IDBAdapter.put(n, 'v', {});
      await IDBAdapter.put('vot-links', 'v', []);
      await IDBAdapter.put('meta', 'song-votes', { 'song-z': { v: -1, at: 5 } });
      expect(await DataSafety.run({ sink })).toBe('damaged');
      expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(true);
      expect(await IDBAdapter.get('meta', 'song-votes')).toEqual({ 'song-z': { v: -1, at: 5 }, 'song-a': { v: 1, at: 100 } });
    });
  });

  describe('data-3: one unreadable store does not stop the snapshots', () => {
    const HIST = [{ key: 'bible:john:3', at: 1 }, { key: 'bible:john:4', at: 2 }];
    const BROKEN = { __votChunks: 1, gen: 'auditgone', n: 2, len: 20000 };

    it('REPRO: vot-history unreadable: the pass snapshots, carrying its last good copy, and Restore puts that back too', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE, 'vot-history': HIST });
      const sink = memorySink();
      vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
      expect(await DataSafety.run({ sink })).toBe('snapshotted');
      vi.useRealTimers();
      DataSafety._resetForTests();
      await IDBAdapter.put('vot-history', 'v', BROKEN);
      stores[4]._state = 'degraded'; stores[4]._unreadable = true;          // what hydration made of it
      expect(await DataSafety.run({ sink })).toBe('snapshotted');
      expect(sink.files.size).toBe(2);
      const newest = JSON.parse(sink.files.get([...sink.files.keys()].sort().reverse()[0]));
      expect(newest.stores['vot-history']).toEqual(HIST);
      expect(newest.stores['vot-annotations']).toEqual(ANN);
      // A restore puts the copy over the broken record: nothing of it can be read.
      StorageHealth.setDataMissing({ name: [...sink.files.keys()][0], at: Date.now(), then: {}, now: {} });
      await IDBAdapter.put('vot-notes', 'v', {});
      expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(true);
      expect(await IDBAdapter.get('vot-notes', 'v')).toEqual(NOTES);
      expect(await IDBAdapter.get('vot-history', 'v')).toEqual(HIST);
    });

    describe('bringBack: before the app opens, a part whose pieces are gone comes back by itself (12-26)', () => {
      /** The history's record as Safari leaves it: the key points at pieces that are gone. */
      const breakIt = async (left) => {
        await IDBAdapter.put('vot-history', 'v', BROKEN);
        if (left) await IDBAdapter.put('vot-history', 'v#chunk:' + left + ':00000', 'x'.repeat(100));
        stores[4]._resetForTests();
        await stores[4]._hydrate();
        expect(stores[4].isUnreadable()).toBe(true);
      };
      const said = () => (document.getElementById('vot-toast-restored') || { textContent: '' }).textContent;
      beforeEach(() => { stores[4]._backgroundRetryDelays = []; document.getElementById('vot-toast-restored')?.remove(); });
      const copy = (name, stored) => [name, JSON.stringify({ app: 'VOTReader', exportVersion: 3, snapshot: true, data: {}, media: [], stores: stored })];

      it('from the newest copy that holds it, past one that does not and one that is broken', async () => {
        const sink = memorySink();
        for (const [n, json] of [copy('snap-20261226-211400.json', { 'vot-notes': NOTES }), ['snap-20261226-201400.json', '{"app":'],
          copy('snap-20261226-191400.json', { 'vot-history': HIST }), copy('snap-20261225-191400.json', { 'vot-history': HIST.slice(1) })]) sink.files.set(n, json);
        await breakIt();
        await DataSafety.bringBack({ sink });
        expect(await IDBAdapter.get('vot-history', 'v')).toEqual(HIST);
        expect(stores[4].getState()).toBe('loaded');
        expect(stores[4]._load()).toEqual(HIST);
        expect(StorageHealth.getStoresUnreadable()).toEqual([]);
        expect(said()).toMatch(/reading history.*December 26\b.*7:14/);
      });

      it('no copy anywhere and not one piece left: it begins empty, takes changes again, and the reader is told', async () => {
        await breakIt();
        await DataSafety.bringBack({ sink: memorySink() });
        expect(stores[4].getState()).toBe('loaded');
        expect(stores[4]._load()).toEqual([]);
        expect(said()).toMatch(/reading history.*empty.*backup/i);
        stores[4]._cache = HIST; stores[4]._save();
        expect(await stores[4].whenSaved()).toBe(true);
        expect(await IDBAdapter.get('vot-history', 'v')).toEqual(HIST);
      });

      it('left as it is: some of its pieces are there and no copy is, or a copy cannot be read just now', async () => {
        // Its own, or a newer save's that was cut short before the key pointed at it.
        for (const gen of ['auditgone', 'newer']) {
          await breakIt(gen);
          await DataSafety.bringBack({ sink: memorySink() });
          await expect(IDBAdapter.get('vot-history', 'v')).rejects.toMatchObject({ name: 'DataError', left: 1 });
          await IDBAdapter.delete('vot-history', 'v');
        }
        await breakIt();
        const sink = memorySink();
        sink.files.set(...copy('snap-20261226-191400.json', { 'vot-history': HIST }));
        sink.read = async () => '';
        await DataSafety.bringBack({ sink });
        await expect(IDBAdapter.get('vot-history', 'v')).rejects.toMatchObject({ name: 'DataError' });
        expect(stores[4].isUnreadable()).toBe(true);
        expect(said()).toBe('');
      });

      it('the journal came back short: the photos its lost entries held are kept (the sweep is told); no other part tells it so', async () => {
        const seen = () => JSON.parse(localStorage.getItem('vot-media-orphans-seen'));
        localStorage.setItem('vot-media-orphans-seen', '{"old":5}');
        await breakIt();
        await DataSafety.bringBack({ sink: memorySink() });                            // the history
        expect(seen()).toEqual({ old: 5 });
        const journal = CachedStore('vot-journal', { list: [] }, { idb: true });
        journal._backgroundRetryDelays = [];
        const sink = memorySink();
        sink.files.set(...copy('snap-20261226-191400.json', { 'vot-journal': { list: [{ id: 'j1', blocks: [] }] } }));
        for (const from of [memorySink(), sink]) {                                     // begun empty; then from a copy older than the last entries
          localStorage.setItem('vot-media-orphans-seen', from === sink ? '{"old":' : '{"old":5}');   // a broken list keeps too
          await IDBAdapter.put('vot-journal', 'v', BROKEN);
          journal._resetForTests();
          await journal._hydrate();
          expect(journal.isUnreadable()).toBe(true);
          await DataSafety.bringBack({ sink: from });
          expect((journal._load().list || []).length).toBe(from === sink ? 1 : 0);
          expect(seen()).toEqual(from === sink ? { '*': 1 } : { old: 5, '*': 1 });
        }
      });
    });

  });

  describe('data-2: the library as it was before an import is kept', () => {
    it('savePreImport writes a preImport copy through the sink; the snapshot list is untouched', async () => {
      await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
      await IDBAdapter.put('meta', 'song-votes', { 'song-a': { v: 1, at: 1 } });
      const sink = Object.assign(memorySink('opfs'), { savePreImport: vi.fn(async () => true) });
      expect(await DataSafety.savePreImport({ sink })).toBe(true);
      const json = JSON.parse(sink.savePreImport.mock.calls[0][0]);
      expect(json).toMatchObject({ snapshot: true, preImport: true, summary: { highlights: 2, notes: 2 } });
      expect(json.stores['vot-annotations']).toEqual(ANN);
      expect(json.meta).toEqual({ 'song-votes': { 'song-a': { v: 1, at: 1 } } });
      expect(sink.files.size).toBe(0);
    });
  });
});

describe('where the copies stand', () => {
  /** What a save at `now` would delete of these names (copies from before the numbers). @param {string[]} names @param {Set<string>} [broken] @param {number} [now] */
  const prune = (names, broken, now) => pruneSnapshotNames(newestFirst(names.map((name) => ({ name })), now), broken, now);

  const notFound = () => Object.assign(new Error('gone'), { name: 'NotFoundError' });

  /** One OPFS directory in memory: name -> text. */
  function fakeOpfs() {
    /** @type {Map<string, Map<string, string>>} */ const dirs = new Map();
    class FakeFileHandle {
      /** @param {Map<string, string>} files @param {string} name */
      constructor(files, name) { this.files = files; this.name = name; }
      async createWritable() {
        let buf = '';
        return { write: async (/** @type {string} */ t) => { buf += t; }, close: async () => { this.files.set(this.name, buf); } };
      }
      async getFile() {
        const text = this.files.get(this.name);
        if (text == null) throw notFound();
        return { size: new TextEncoder().encode(text).length, text: async () => text, slice: (/** @type {number} */ a, /** @type {number} */ b) => ({ text: async () => text.slice(a, b) }) };
      }
    }
    const dirHandle = (/** @type {Map<string, string>} */ files) => ({
      async *keys() { for (const k of [...files.keys()]) yield k; },
      async getFileHandle(/** @type {string} */ name, /** @type {any} */ opts) {
        if (!files.has(name)) {
          if (!(opts && opts.create)) throw notFound();
          files.set(name, '');                 // OPFS creates the file empty
        }
        return new FakeFileHandle(files, name);
      },
      async removeEntry(/** @type {string} */ name) { files.delete(name); },
    });
    const root = {
      async getDirectoryHandle(/** @type {string} */ name, /** @type {any} */ opts) {
        if (!dirs.has(name)) { if (!(opts && opts.create)) throw notFound(); dirs.set(name, new Map()); }
        return dirHandle(/** @type {Map<string, string>} */ (dirs.get(name)));
      },
      async removeEntry(/** @type {string} */ name) { if (!dirs.delete(name)) throw notFound(); },
    };
    return { dirs, root, FakeFileHandle };
  }

  const DAY = 86400000;
  let opfs;
  let savedStorage;

  beforeEach(() => {
    opfs = fakeOpfs();
    savedStorage = Object.getOwnPropertyDescriptor(navigator, 'storage');
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => opfs.root } });
    /** @type {any} */ (globalThis).FileSystemFileHandle = opfs.FakeFileHandle;
    delete /** @type {any} */ (window).AndroidBridge;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (savedStorage) Object.defineProperty(navigator, 'storage', savedStorage);
    else delete /** @type {any} */ (navigator).storage;
    delete /** @type {any} */ (globalThis).FileSystemFileHandle;
  });

  const files = () => /** @type {Map<string, string>} */ (opfs.dirs.get('vot-snapshots'));

  describe('the OPFS snapshot sink (web)', () => {
    it('saves, lists newest first with sizes, and reads a snapshot back', async () => {
      const sink = snapshotSink();
      expect(sink && sink.kind).toBe('opfs');
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.UTC(2026, 9, 20, 12));
      expect(await sink.save('{"day":1}')).toBeTruthy();
      vi.setSystemTime(Date.UTC(2026, 9, 21, 12));
      expect(await sink.save('{"day":2}')).toBeTruthy();
      const list = await sink.list();
      expect(list.map((x) => x.name)).toEqual([snapshotName(Date.UTC(2026, 9, 21, 12)), snapshotName(Date.UTC(2026, 9, 20, 12))]);
      expect(list[0].size).toBe('{"seq":2,"day":2}'.length);
      expect(await sink.read(list[1].name)).toBe('{"seq":1,"day":1}');
    });

    it('keeps one per day, prunes past the kept days, and drops a save killed mid-write', async () => {
      const sink = snapshotSink();
      vi.useFakeTimers({ toFake: ['Date'] });
      const start = Date.UTC(2026, 9, 1, 12);
      for (let d = 0; d < KEEP_DAYS; d++) {
        vi.setSystemTime(start + d * DAY);
        await sink.save('{"d":' + d + '}');
        vi.setSystemTime(start + d * DAY + 3600000);
        await sink.save('{"d":' + d + ',"later":1}');           // a second save the same day
      }
      expect(files().size).toBe(KEEP_DAYS);                     // the newest of each day
      // A killed save: an empty file from an hour before the next one.
      const killed = snapshotName(start + KEEP_DAYS * DAY - 3600000);
      files().set(killed, '');
      vi.setSystemTime(start + KEEP_DAYS * DAY);
      await sink.save('{"d":"new"}');
      expect(files().has(killed)).toBe(false);
      expect([...files().values()].every((t) => t.length > 0)).toBe(true);
    });

    it('a file in the folder that is no snapshot is never pruned', async () => {
      const sink = snapshotSink();
      await sink.list();
      for (let i = 0; i < 20; i++) files().set('snap-bad' + i + '.json', 'x');
      await sink.save('{"x":1}');
      expect(files().size).toBe(21);
      expect(await sink.list()).toHaveLength(1);
    });

    it('clear takes the folder, half-written files too, and one that is not there is no failure', async () => {
      const sink = snapshotSink();
      await sink.save('{"x":1}');
      files().set('snap-20261020-060000.json.crswap', '{"x"');
      expect([await sink.clear(), opfs.dirs.size]).toEqual([true, 0]);
      expect(await sink.clear()).toBe(true);
      expect(await sink.list()).toEqual([]);
    });

    it('a save that cannot write says so', async () => {
      const sink = snapshotSink();
      opfs.FakeFileHandle.prototype.createWritable = async () => { throw new Error('QuotaExceededError'); };
      expect(await sink.save('{"x":1}')).toBe(false);
    });

    it('is no sink without writable streams (Safari before 26) or without OPFS', () => {
      delete /** @type {any} */ (globalThis).FileSystemFileHandle;
      expect(snapshotSink()).toBeNull();
      Object.defineProperty(navigator, 'storage', { configurable: true, value: {} });
      /** @type {any} */ (globalThis).FileSystemFileHandle = opfs.FakeFileHandle;
      expect(snapshotSink()).toBeNull();
    });
  });

  describe('snapshotTime and pruneSnapshotNames (pure helpers)', () => {
    const noon = (/** @type {number} */ y, /** @type {number} */ m, /** @type {number} */ d) => new Date(y, m, d, 12, 0, 0).getTime();

    it('prune keeps one per day for KEEP_DAYS days, then one per week for KEEP_WEEKS weeks', () => {
      const dayNames = [20, 21, 22, 23, 24, 25, 26].map((d) => snapshotName(noon(2026, 9, d)));
      const sun = new Date(2026, 8, 1, 12, 0, 0);
      while (sun.getDay() !== 0) sun.setDate(sun.getDate() + 1);
      const sunMs = sun.getTime();
      const sundays = [0, 1, 2, 3, 4].map((w) => snapshotName(sunMs + w * 7 * DAY));
      const newestMon = snapshotName(sunMs + 4 * 7 * DAY + DAY);
      const drop = prune([...dayNames, ...sundays, newestMon]);
      expect(drop.sort()).toEqual([sundays[0], sundays[4]].sort());
      expect(dayNames.length).toBe(KEEP_DAYS);
      expect(KEEP_WEEKS).toBe(4);
    });

    it('a broken snapshot never keeps its day: the good copy before it survives', () => {
      const newest = snapshotName(noon(2026, 9, 26));
      const earlierSameDay = snapshotName(noon(2026, 9, 26) - 3600000);
      const dayBefore = snapshotName(noon(2026, 9, 25));
      expect(prune([newest, earlierSameDay, dayBefore])).toEqual([earlierSameDay]);
      expect(prune([newest, earlierSameDay, dayBefore], new Set([newest]))).toEqual([newest]);
      expect(prune([])).toEqual([]);
    });
  });

  describe('copies saved while the clock was wrong', () => {
    const at = (/** @type {number} */ y, /** @type {number} */ m, /** @type {number} */ d, h = 9) => new Date(y, m, d, h, 0, 0).getTime();
    const name = (/** @type {number} */ y, /** @type {number} */ m, /** @type {number} */ d, h = 9) => snapshotName(at(y, m, d, h));
    const ahead = name(2030, 2, 1);
    /** Save each [time, text] in turn, the clock at that time. @param {any} sink @param {[number, string][]} list */
    const saves = async (sink, list) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      for (const [ms, text] of list) { vi.setSystemTime(ms); await sink.save(text); }
    };
    const names = async (/** @type {any} */ sink) => (await sink.list()).map((/** @type {any} */ x) => x.name);

    it('REPRO: one from 2030 is not the newest once the clock is right: a restore reads the library as it is now', async () => {
      const sink = snapshotSink();
      await saves(sink, [[at(2030, 2, 1), '{"old":1}'], [at(2026, 11, 27), '{"now":1}']]);
      expect(await names(sink)).toEqual([name(2026, 11, 27), ahead]);
    });

    it('one from 2015 (an empty battery) that holds the newest work is the newest, until the next save', async () => {
      const sink = snapshotSink();
      await saves(sink, [[at(2026, 11, 20), '{"before":1}'], [at(2015, 0, 1), '{"newest":1}']]);
      vi.setSystemTime(at(2026, 11, 21));
      expect(await names(sink)).toEqual([name(2015, 0, 1), name(2026, 11, 20)]);
      await sink.save('{"after":1}');
      expect(await names(sink)).toEqual([name(2026, 11, 21), name(2015, 0, 1), name(2026, 11, 20)]);
    });

    it('a phone hit before this version: its copy from 2030 ranks last at the first look, and the next save is the newest', async () => {
      const sink = snapshotSink();
      await sink.list();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(at(2026, 11, 27));
      for (const n of [ahead, name(2026, 11, 26), name(2026, 11, 25)]) files().set(n, '{"app":"VOTReader"}');
      expect(await names(sink)).toEqual([name(2026, 11, 26), name(2026, 11, 25), ahead]);
      vi.setSystemTime(at(2026, 11, 25, 12));                       // and a clock a little behind now
      await sink.save('{"work":1}');
      expect((await names(sink))[0]).toBe(name(2026, 11, 25, 12));
    });

    it('it takes no place from a good copy, and goes when newer ones have filled all the places', async () => {
      const sink = snapshotSink();
      /** @type {[number, string][]} */ const good = [];
      for (let d = 0; d < 60; d++) good.push([at(2026, 9, 1 + d), '{"d":' + d + '}']);
      await saves(sink, good);
      const kept = await names(sink);
      expect(kept).toHaveLength(KEEP_DAYS + KEEP_WEEKS);
      for (let y = 2000; y < 2020; y++) await saves(sink, [[at(y, 0, 1), '{"behind":' + y + '}']]);
      expect((await names(sink)).filter((/** @type {string} */ n) => n > 'snap-2026')).toEqual(kept);
      expect(await names(sink)).toHaveLength(kept.length + KEEP_DAYS);      // and they never pile up
      vi.setSystemTime(at(2030, 2, 1)); await sink.save('{"ahead":1}');
      const dayAfter = Array.from({ length: 80 }, (_, d) => /** @type {[number, string]} */ ([at(2026, 10, 30 + d), '{"n":' + d + '}']));
      await saves(sink, dayAfter.slice(0, 5));
      expect(await names(sink)).toContain(ahead);
      await saves(sink, dayAfter.slice(5));
      expect((await names(sink)).filter((/** @type {string} */ n) => n > 'snap-2028' || n < 'snap-2026')).toEqual([]);
      expect(await names(sink)).toHaveLength(KEEP_DAYS + KEEP_WEEKS);
    });

    it('a flight west (the local day goes back one) changes nothing', async () => {
      const sink = snapshotSink();
      await sink.list();
      vi.useFakeTimers({ toFake: ['Date'] });
      files().set(name(2026, 11, 24), '{"home":1}');
      files().set(name(2026, 11, 23), '{"before":1}');
      vi.setSystemTime(at(2026, 11, 23, 10));
      expect((await names(sink))[0]).toBe(name(2026, 11, 24));
    });

    it('the phone app: the same order, whatever its shell lists', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(at(2026, 11, 27));
      const good = name(2026, 11, 26);
      /** @type {any} */ (window).AndroidBridge = { snapshotSave: () => true, snapshotList: () => JSON.stringify([{ name: ahead, at: 2, size: 1 }, { name: good, at: 1, size: 1 }]) };
      expect(await names(snapshotSink())).toEqual([good, ahead]);
      delete /** @type {any} */ (window).AndroidBridge;
    });
  });

  describe('the day\'s largest copy stays beside its newest', () => {
    const at = (/** @type {number} */ d, /** @type {number} */ h) => new Date(2026, 10, d, h, 0, 0).getTime();
    const big = '{"all":"' + 'x'.repeat(200) + '"}';

    it('REPRO: a smaller save later that day does not take the only copy that has everything', async () => {
      const sink = snapshotSink();
      vi.useFakeTimers({ toFake: ['Date'] });
      for (const [h, text] of /** @type {[number, string][]} */ ([[8, '{"early":1}'], [9, big], [10, '{"small":1}'], [11, '{"small":2}']])) { vi.setSystemTime(at(2, h)); await sink.save(text); }
      expect((await sink.list()).map((x) => x.name)).toEqual([snapshotName(at(2, 11)), snapshotName(at(2, 9))]);
      for (let d = 3; d < 3 + KEEP_DAYS; d++) { vi.setSystemTime(at(d, 9)); await sink.save('{"d":' + d + '}'); }
      expect((await sink.list()).map((x) => x.name)).not.toContain(snapshotName(at(2, 9)));      // for a week
    });

    it('not for a word less', async () => {
      const sink = snapshotSink();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(at(2, 9)); await sink.save(big);
      vi.setSystemTime(at(2, 10)); await sink.save(big.replace('xxxxx', ''));
      expect(await sink.list()).toHaveLength(1);
    });
  });

  describe('the Android snapshot sink (bridge)', () => {
    afterEach(() => { delete /** @type {any} */ (window).AndroidBridge; });
    const goodName = 'snap-20261020-120000.json';

    it('saves, lists only snapshot names, reads, and clears through the bridge', async () => {
      const bridge = {
        snapshotSave: vi.fn(() => true),
        snapshotList: vi.fn(() => JSON.stringify([{ name: goodName, at: 1, size: 2 }, { name: 'junk.txt' }, {}, null])),
        snapshotRead: vi.fn((/** @type {string} */ n) => 'data:' + n),
        snapshotClear: vi.fn(() => 1),
      };
      /** @type {any} */ (window).AndroidBridge = bridge;
      const sink = snapshotSink();
      expect(sink && sink.kind).toBe('android');
      expect(await sink.save('{"x":1}')).toBe(true);
      expect(bridge.snapshotSave).toHaveBeenCalledWith('{"x":1}');
      expect(await sink.list()).toEqual([{ name: goodName, at: 1, size: 2 }]);
      expect(await sink.read(goodName)).toBe('data:' + goodName);
      expect(await sink.clear()).toBe(true);
    });

    it('a throwing bridge answers false and empty, never throws', async () => {
      const boom = () => { throw new Error('bridge gone'); };
      /** @type {any} */ (window).AndroidBridge = { snapshotSave: boom, snapshotList: boom, snapshotRead: boom, snapshotClear: boom };
      const sink = snapshotSink();
      expect(await sink.save('x')).toBe(false);
      expect(await sink.list()).toEqual([]);
      expect(await sink.read(goodName)).toBe('');
      expect(await sink.clear()).toBe(false);
    });
  });

  describe('Chrome clears a nearly full phone: the copies stand in a bucket of their own', () => {
    let bucket;
    let opened;
    const kept = () => bucket.dirs.get('vot-snapshots');
    const day = (n) => Date.UTC(2026, 9, n, 12);
    /** The next opening of the app: a sink that knows nothing of this page's. */
    const nextPage = async () => { vi.resetModules(); return (await import('./snapshot-sink.js')).snapshotSink(); };
    /** Copies saved by a build from before the bucket. */
    const before = async (...days) => {
      const was = await opfs.root.getDirectoryHandle('vot-snapshots', { create: true });
      for (const n of days) { const w = await (await was.getFileHandle(snapshotName(day(n)), { create: true })).createWritable(); await w.write('{"seq":' + n + ',"day":' + n + '}'); await w.close(); }
    };

    beforeEach(() => {
      bucket = fakeOpfs();
      opened = [];
      Object.defineProperty(navigator, 'storageBuckets', { configurable: true, value: {
        open: async (name, o) => { opened.push([name, o]); return { getDirectory: async () => bucket.root }; },
        delete: async () => { bucket.dirs.clear(); },
      } });
    });
    afterEach(() => { delete /** @type {any} */ (navigator).storageBuckets; });

    it('REPRO: the storage of the site is thrown away, the copies are still there', async () => {
      const sink = await nextPage();
      expect(await sink.save('{"day":1}')).toBeTruthy();
      expect(opened[0]).toEqual(['vot-copies', { persisted: true }]);
      opfs.dirs.clear();                                  // what Chrome does to the rest
      const [c] = await sink.list();
      expect(await sink.read(c.name)).toBe('{"seq":1,"day":1}');
    });

    it('copies from before come over once, an import\'s too, and are counted on from', async () => {
      await before(1, 2);
      files().set('pre-20261001-120000.json', '{"b":1}');
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(day(3));
      const sink = await nextPage();
      expect((await sink.list()).map((c) => c.seq)).toEqual([2, 1]);
      expect(opfs.dirs.has('vot-snapshots')).toBe(false);
      expect(await sink.save('{"day":3}')).toBe(snapshotName(day(3)));
      expect((await sink.list()).map((c) => c.seq)).toEqual([3, 2, 1]);
      expect(await sink.read(snapshotName(day(1)))).toBe('{"seq":1,"day":1}');
      expect(await sink.listPreImport()).toHaveLength(1);
    });

    it('one that does not come over: they all stand where they stood, and the next page brings them', async () => {
      await before(1, 2);
      const write = bucket.FakeFileHandle.prototype.createWritable;
      let n = 0;
      bucket.FakeFileHandle.prototype.createWritable = function () { if (++n === 2) throw new Error('QuotaExceededError'); return write.call(this); };
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(day(3));
      const sink = await nextPage();
      expect(await sink.save('{"day":3}')).toBeTruthy();
      expect((await sink.list()).map((c) => c.seq)).toEqual([3, 2, 1]);
      expect(files().size).toBe(3);
      expect((await (await nextPage()).list()).map((c) => c.seq)).toEqual([3, 2, 1]);
      expect([opfs.dirs.has('vot-snapshots'), kept().size]).toEqual([false, 3]);
    });

    it('REPRO: the site\'s own folder answers nothing after a clearing: the copies do not wait for it', async () => {
      await (await nextPage()).save('{"day":1}');
      Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: () => new Promise(() => {}) } });
      const sink = await nextPage();
      expect(await sink.list()).toHaveLength(1);
      expect(await sink.save('{"day":2}')).toBeTruthy();
    });

    it('Delete all my data empties both places, the copies from before an import too', async () => {
      const sink = await nextPage();
      await sink.save('{"a":1}');
      expect(await sink.savePreImport('{"b":1}')).toBe(true);
      expect(await sink.listPreImport()).toHaveLength(1);
      await before(1);                                    // a tab still on an older build saved one
      expect(await sink.clear()).toBe(true);
      expect([opfs.dirs.size, bucket.dirs.size, (await sink.list()).length, (await sink.listPreImport()).length]).toEqual([0, 0, 0, 0]);
      expect(await sink.save('{"a":2}')).toBeTruthy();      // and what is made from now on is copied again
      expect(await sink.list()).toHaveLength(1);
    });

    it('a bucket that cannot be deleted is said, not passed over', async () => {
      const sink = await nextPage();
      await sink.save('{"a":1}');
      /** @type {any} */ (navigator).storageBuckets.delete = async () => { throw new Error('UnknownError'); };
      expect(await sink.clear()).toBe(false);
    });

    it('no bucket to be had: the copies stand where they stood', async () => {
      Object.defineProperty(navigator, 'storageBuckets', { configurable: true, value: { open: async () => { throw new Error('UnknownError'); } } });
      const sink = await nextPage();
      expect(await sink.save('{"day":1}')).toBeTruthy();
      expect(files().size).toBe(1);
    });
  });

  describe('data-2: the pre-import copy (web)', () => {
    it('REPRO: the snapshot after an import no longer evicts the library as it was that morning', async () => {
      const sink = snapshotSink();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.UTC(2026, 10, 23, 9));
      await sink.save('{"morning":1}');                         // today's daily
      vi.setSystemTime(Date.UTC(2026, 10, 23, 10));
      expect(await sink.savePreImport('{"before":1}')).toBe(true);
      vi.setSystemTime(Date.UTC(2026, 10, 23, 10, 5));
      await sink.save('{"imported":1}');                        // the import's reload: today's daily goes
      expect((await sink.list()).map((x) => x.name)).toEqual([snapshotName(Date.UTC(2026, 10, 23, 10, 5))]);   // never judged against
      const pre = await sink.listPreImport();
      expect(pre).toHaveLength(1);
      expect(pre[0]).toMatchObject({ at: Date.UTC(2026, 10, 23, 10), size: 12 });
      expect(await sink.read(pre[0].name)).toBe('{"before":1}');   // the reader can pick it (break2)
    });

    it('keeps each for a week, then drops it; Delete all my data takes them too', async () => {
      const sink = snapshotSink();
      vi.useFakeTimers({ toFake: ['Date'] });
      const t0 = Date.UTC(2026, 10, 1, 12);
      vi.setSystemTime(t0); await sink.savePreImport('{"a":1}');
      vi.setSystemTime(t0 + 3 * DAY); await sink.savePreImport('{"b":1}');
      expect(await sink.listPreImport()).toHaveLength(2);
      vi.setSystemTime(t0 + PRE_KEEP_MS + DAY); await sink.savePreImport('{"c":1}');
      expect((await sink.listPreImport()).map((c) => files().get(c.name))).toEqual(['{"c":1}', '{"b":1}']);
      expect(await sink.clear()).toBe(true);
      expect(await sink.listPreImport()).toEqual([]);
      expect(files().size).toBe(0);
    });

    it('a place that never answers does not keep the import from beginning', async () => {
      Object.defineProperty(navigator, 'storageBuckets', { configurable: true, value: { open: () => new Promise(() => {}) } });
      vi.useFakeTimers();
      try {
        let kept = 'waiting';
        snapshotSink().savePreImport('{"a":1}').then((v) => { kept = v; });
        await vi.advanceTimersByTimeAsync(29000);
        expect(kept).toBe('waiting');                 // after a clearing Chrome takes seconds over each call
        await vi.advanceTimersByTimeAsync(2000);
        expect(kept).toBe(false);
      } finally { delete /** @type {any} */ (navigator).storageBuckets; }
    });
  });
});
