// @ts-nocheck
/* datasafe 2026-10-05 — automatic snapshots + the data-health check.
   The owner's phone lost its whole library on 10-02 and the only surviving copy
   was a manual export. These pin: a snapshot is taken once a day only after
   every store has loaded; a library much smaller than the newest snapshot
   raises the data-missing finding and is NOT snapshotted (a loss can't roll the
   good copies out); an import's reload is not a loss; Restore MERGES. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { CachedStore, _resetStoreRegistry, setStoreWriteFence } from '../stores/cached-store.js';
import { StorageHealth } from './storage-health.js';
import { DataSafety, summarize, score, looksDamaged, mergeForRestore, HEALTH_SKIP_KEY, SKIP_CLEAR_ALL, PROGRESS_RESET_KEY, WEEKLY_OFF_KEY, WEEKLY_FAIL_KEY, WEEKLY_MAX_BYTES, weeklyCopy, weeklyCopyJson } from './data-safety.js';
import { validateImportEnvelope } from './import-validators.js';
import { applyImportPayload } from './backup.js';
import { pruneSnapshotNames, newestFirst, snapshotName, snapshotTime, KEEP_DAYS, KEEP_WEEKS } from './snapshot-sink.js';
import { announceLibraryChange, heldByOtherTab } from './other-tabs.js';
import { createBackupFlow } from './backup-flow.js';
import { DiagnosticLog } from './diagnostic-log.js';

// W8: what this page tells the other open tabs (the channel itself: other-tabs.test.js).
vi.mock('./other-tabs.js', async (importOriginal) => ({ ...(/** @type {any} */ (await importOriginal())), announceLibraryChange: vi.fn(), heldByOtherTab: vi.fn(() => false) }));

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
  it('counts what a reader would', () => {
    const m = summarize({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE, 'vot-journal': { list: [{ id: 'j' }] } });
    expect(m).toMatchObject({ highlights: 2, notes: 2, links: 1, journal: 1, readMarks: 30 });
    expect(score(m)).toBe(2 + 2 + 1 + 3 + 3);
  });

  it('a highlight over five verses is one, and so are the bookmarks an older version kept on one page', () => {
    const over = Object.fromEntries([14, 15, 16, 17, 18].map((v) => ['bible:john:3:' + v, [{ id: 's' + v, groupId: 'g', kind: 'highlight', color: 'gold', start: 0, end: 9 }]]));
    const old = ['bible:john:3:16', 'bible:john:3:30', 'bible:john:3:3', 'letter:x:4'].map((hlKey, i) => ({ id: 'b' + i, hlKey, label: 'x' }));
    expect(summarize({ 'vot-annotations': { ...over, 'letter:x:1': ANN['letter:x:1'] }, 'vot-bookmarks': old })).toMatchObject({ highlights: 2, bookmarks: 2 });
  });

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

  it('one highlight over five verses taken away is one, against a copy an older version counted by the verse too', async () => {
    const sink = memorySink();
    await seed({ 'vot-annotations': Object.fromEntries([14, 15, 16, 17, 18].map((v) => ['bible:john:3:' + v, [{ id: 's' + v, groupId: 'g', kind: 'highlight', color: 'gold', start: 0, end: 9 }]])), 'vot-history': [{ key: 'h1', ts: 1 }] });
    expect(await DataSafety.run({ sink })).toBe('snapshotted');
    const [name] = sink.files.keys(), copy = JSON.parse(sink.files.get(name));
    sink.files.set(name, JSON.stringify({ ...copy, summary: { ...copy.summary, highlights: 5 } }));
    DataSafety._resetForTests();
    await seed({ 'vot-annotations': {} });
    expect(await DataSafety.run({ sink })).toBe('fresh');
    expect(StorageHealth.getReport().dataMissing).toBeNull();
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
    history.replaceState({ n: 1 }, '');                // as a friend's link that has opened leaves it
    const reload = vi.fn(() => { expect(history.state, 'the link opens again after this reload').toBeNull(); });
    expect(await DataSafety.restoreMissing({ sink, reload })).toBe(true);
    expect(reload).toHaveBeenCalled();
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

  it('does nothing without a finding', async () => {
    expect(await DataSafety.restoreMissing({ sink: memorySink(), reload: vi.fn() })).toBe(false);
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

  /* break2 12-24: the library from before a restore was kept a week and offered to nobody: after Replace and a tap beside
     its sheet, what the reader had could not be reached. */
  it('the library from before a restore can be picked too, and is told apart; the health check never sees it', async () => {
    await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
    const sink = Object.assign(memorySink('opfs'), {
      savePreImport: async (json) => { sink.pre = json; return true; },
      listPreImport: async () => [{ name: 'pre-20261224-042430.json', at: 5, size: 5449 }],
    });
    const read = sink.read;
    sink.read = async (name) => (/^pre-/.test(name) ? sink.pre : read(name));
    expect(await DataSafety.savePreImport({ sink })).toBe(true);
    await IDBAdapter.put('vot-notes', 'v', { november: { id: 'november', text: 'the backup', updated: 9 } });   // the Replace
    await DataSafety.run({ sink, force: true });
    const st = await DataSafety.status({ sink });
    expect(st.copies.map((c) => [c.name.slice(0, 4), !!c.before])).toEqual([['snap', false], ['pre-', true]]);
    expect(st.count).toBe(2);
    expect(st.newestAt).toBe(st.copies[0].at);
    expect((await sink.list()).every((c) => c.name.startsWith('snap-'))).toBe(true);
    expect(await DataSafety.restoreMissing({ sink, reload: vi.fn(), pick: st.copies[1] })).toBe(true);
    expect(Object.keys(await IDBAdapter.get('vot-notes', 'v')).sort()).toEqual(['a1', 'a2', 'november']);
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

  it('merge-2: Restore tapped while this page holds the backup lock for 300 ms (the media sweep) waits and lands', async () => {
    await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
    const sink = memorySink();
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
    await DataSafety.run({ sink });
    vi.useRealTimers();
    await IDBAdapter.put('vot-annotations', 'v', {});
    await IDBAdapter.put('vot-notes', 'v', {});
    await IDBAdapter.put('vot-state', 'v', {});
    expect(await DataSafety.run({ sink })).toBe('damaged');
    // Web Locks as the browser has them: ifAvailable refuses while held (vitest.setup.js's shim always queues).
    const real = Object.getOwnPropertyDescriptor(navigator, 'locks');
    /** @type {Promise<any> | null} */ let tail = null;
    Object.defineProperty(navigator, 'locks', { configurable: true, value: {
      request(/** @type {string} */ name, /** @type {any} */ o, /** @type {any} */ c) {
        const cb = typeof o === 'function' ? o : c; const opts = typeof o === 'function' ? {} : (o || {});
        if (opts.ifAvailable && tail) return Promise.resolve().then(() => cb(null));
        const run = (tail || Promise.resolve()).then(() => cb({ name }));
        const t = run.then(() => {}, () => {}); tail = t; t.then(() => { if (tail === t) tail = null; });
        return run;
      } } });
    try {
      let held = () => {}; const isHeld = new Promise((r) => { held = r; });
      const hold = navigator.locks.request('votreader-backup-import', async () => { held(); await new Promise((r) => setTimeout(r, 300)); });
      await isHeld;
      const reload = vi.fn();
      expect(await DataSafety.restoreMissing({ sink, reload })).toBe(true);
      expect(reload).toHaveBeenCalled();
      await hold;
    } finally { if (real) Object.defineProperty(navigator, 'locks', real); }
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

  it('round-trips a name to its time', () => {
    const t = new Date(2026, 9, 5, 3, 4, 5).getTime();
    expect(snapshotTime(snapshotName(t))).toBe(t);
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
    const pos = mergeForRestore('vot-audio-positions', { v: 1, positions: { x: { t: 9 } } }, { v: 1, positions: { x: { t: 1 }, y: { t: 2 } } });
    expect(pos.positions).toEqual({ x: { t: 9 }, y: { t: 2 } });
  });

  it('an audio position restore keeps the newer place, not the one further into the recording (sweep v084)', () => {
    // The store's records are { t: seconds into the recording, d, at: last touch }.
    // The snapshot holds minute 40 from yesterday; the reader restarted and is at minute 5 now.
    const live = { v: 1, positions: { x: { t: 300, d: 3600, at: 2000 } } };
    const snap = { v: 1, positions: { x: { t: 2400, d: 3600, at: 1000 }, y: { t: 60, d: 900, at: 500 } } };
    expect(mergeForRestore('vot-audio-positions', live, snap).positions)
      .toEqual({ x: { t: 300, d: 3600, at: 2000 }, y: { t: 60, d: 900, at: 500 } });
    // And the other way: a snapshot touched later than the live row wins, even at an earlier second.
    const newerSnap = { v: 1, positions: { x: { t: 120, d: 3600, at: 3000 } } };
    expect(mergeForRestore('vot-audio-positions', live, newerSnap).positions.x).toEqual({ t: 120, d: 3600, at: 3000 });
  });

  it('Keep as is clears the finding and snapshots the smaller library at once', async () => {
    await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
    const sink = memorySink();
    StorageHealth.setDataMissing({ name: 'x', at: 0, then: {}, now: {} });
    expect(await DataSafety.acceptCurrent({ sink })).toBe('snapshotted');
    expect(StorageHealth.getReport().dataMissing).toBeNull();
    expect(sink.files.size).toBe(1);
  });

  // id-datasafe 4: a tap before the stores load hid the banner and snapshotted nothing.
  it('Keep as is before every store has loaded keeps the finding and saves nothing', async () => {
    await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
    const sink = memorySink();
    const finding = { name: 'x', at: 0, then: {}, now: {} };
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

  it('W8: a restore whose first write fails tells them "unchanged" (they save again); one that wrote some says "changed"', async () => {
    await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
    const sink = memorySink();
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
    await DataSafety.run({ sink });
    vi.useRealTimers();
    await IDBAdapter.put('vot-annotations', 'v', {});
    await IDBAdapter.put('vot-notes', 'v', {});
    await IDBAdapter.put('vot-state', 'v', {});
    expect(await DataSafety.run({ sink })).toBe('damaged');
    const said = [];
    vi.mocked(announceLibraryChange).mockReset().mockImplementation((kind) => { said.push(kind); });
    const quota = Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
    const realPut = IDBAdapter.put;
    const putSpy = vi.spyOn(IDBAdapter, 'put').mockRejectedValue(quota);
    expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(false);
    expect(said).toEqual(['changing', 'unchanged']);
    said.length = 0;
    putSpy.mockReset().mockImplementationOnce((...a) => realPut.apply(IDBAdapter, a)).mockRejectedValue(quota);
    expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(false);
    expect(said).toEqual(['changing', 'changed']);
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
    expect(text).toBe('The restore stopped part way. Your highlights came back; the rest is as it was. Try again in a moment.');
    expect(StorageHealth.getReport().dataMissing).not.toBeNull();   // the finding stays: Restore can be tapped again
  });

  it('data-rest-n2: the words name the parts a reader knows and count the rest', async () => {
    const { partialRestoreWords } = await import('./data-safety.js');
    expect(partialRestoreWords(['vot-notes', 'vot-annotations', 'vot-garden-pos', 'song-votes']))
      .toBe('The restore stopped part way. Your notes, highlights and liked songs and 1 other part came back; the rest is as it was. Try again in a moment.');
    expect(partialRestoreWords(['vot-garden-pos', 'vot-recent-nav'])).toBe('The restore stopped part way. 2 parts of your data came back; the rest is as it was. Try again in a moment.');
    expect(partialRestoreWords([])).toMatch(/Nothing was changed/);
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

  it('ds5 s16.1: a Restore that cannot run says why (another tab; an unreadable copy)', async () => {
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
    expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(false);
    expect(document.getElementById('vot-toast-restore').textContent).toMatch(/another tab/i);
    sink.read = async () => 'not json';
    expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(false);
    expect(document.getElementById('vot-toast-restore').textContent).toMatch(/couldn’t read.*nothing was changed/i);
  });

  /* W8 refuter round 2 (2026-10-13): Import and Clear All hold the backup Web Lock, Restore did not,
     so a Restore in one tab and an Import in another could write the library at once (the Restore's
     stale read landing over the import). Restore now holds the same lock, or does nothing. */
  async function damagedWithSnapshot() {
    await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
    const sink = memorySink();
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() - 86400000);
    await DataSafety.run({ sink });
    vi.useRealTimers();
    await IDBAdapter.put('vot-annotations', 'v', {});
    await IDBAdapter.put('vot-notes', 'v', {});
    await IDBAdapter.put('vot-state', 'v', {});
    expect(await DataSafety.run({ sink })).toBe('damaged');
    return sink;
  }

  it('W8: a Restore while another tab holds the backup lock (its Import) writes nothing and announces nothing', async () => {
    const sink = await damagedWithSnapshot();
    vi.spyOn(navigator.locks, 'request').mockImplementation((name, o, cb) => Promise.resolve().then(() => cb(null)));
    vi.mocked(announceLibraryChange).mockReset();
    const putSpy = vi.spyOn(IDBAdapter, 'put');
    const reload = vi.fn();
    expect(await DataSafety.restoreMissing({ sink, reload })).toBe(false);
    expect(putSpy).not.toHaveBeenCalled();
    expect(announceLibraryChange).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    const { isStoreWriteFenced } = await import('../stores/cached-store.js');
    expect(isStoreWriteFenced(), 'nothing fenced').toBe(false);
    expect(StorageHealth.getReport().dataMissing, 'the finding stays up').not.toBeNull();
  });

  it('W8 refuter round 3: the Restore\'s end names the operation its start returned', async () => {
    const sink = await damagedWithSnapshot();
    const calls = [];
    vi.mocked(announceLibraryChange).mockReset().mockImplementation((kind, op) => { calls.push([kind, op]); return kind === 'changing' ? 'op-r' : undefined; });
    expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(true);
    expect(calls).toEqual([['changing', undefined], ['changed', 'op-r']]);
  });

  it('W8: a Restore writes only while it holds the backup lock', async () => {
    const sink = await damagedWithSnapshot();
    const realRequest = navigator.locks.request.bind(navigator.locks);
    let inside = 0;
    const names = [];
    vi.spyOn(navigator.locks, 'request').mockImplementation((name, o, cb) => {
      names.push(name);
      return realRequest(name, o, async (lock) => { inside++; try { return await cb(lock); } finally { inside--; } });
    });
    const realPut = IDBAdapter.put;
    const putsOutside = [];
    vi.spyOn(IDBAdapter, 'put').mockImplementation((...a) => { if (!inside) putsOutside.push(a[0]); return realPut.apply(IDBAdapter, a); });
    expect(await DataSafety.restoreMissing({ sink, reload: vi.fn() })).toBe(true);
    expect(names).toContain('votreader-backup-import');
    expect(putsOutside).toEqual([]);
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

  // id-datasafe 159: a failed copy was silent and retried on every pass.
  // Asked of weeklyCopy itself: a run() pass meets the snapshot's once-a-LOCAL-day gate first,
  // so which of these passes reach the copy depended on the machine's timezone (red in UTC CI).
  it('a failed copy is remembered with its reason, waits a day, and clears once one is written', async () => {
    const bridge = fakeBridge();
    const save = bridge.weeklyCopySave.getMockImplementation();
    bridge.weeklyCopySave.mockImplementation(() => false);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const T0 = Date.UTC(2026, 9, 1, 15);
    const copyAt = (day) => weeklyCopy({ now: () => T0 + day * DAY, stores: { 'vot-notes': NOTES }, bridge });
    expect(await copyAt(0)).toBe('failed');
    expect(bridge.weeklyCopySave).toHaveBeenCalledTimes(1);
    expect(DataSafety.weeklyStatus({ bridge }).failure).toMatchObject({ reason: 'failed' });
    expect(await copyAt(0.5)).toBe('recent');                          // within the day: no retry
    expect(bridge.weeklyCopySave).toHaveBeenCalledTimes(1);
    bridge.weeklyCopySave.mockImplementation(save);
    expect(await copyAt(1.1)).toBe('written');
    expect(bridge.weeklyCopySave).toHaveBeenCalledTimes(2);
    expect(DataSafety.weeklyStatus({ bridge }).failure).toBeNull();
    expect(localStorage.getItem(WEEKLY_FAIL_KEY)).toBeNull();
  });

  it('a copy past the Downloads cap is not sent, and says it is too big', async () => {
    const big = 'x'.repeat(WEEKLY_MAX_BYTES + 1);
    const bridge = fakeBridge();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await weeklyCopy({ now: () => Date.now(), stores: { 'vot-notes': big }, bridge })).toBe('failed');
    expect(bridge.weeklyCopySave).not.toHaveBeenCalled();
    expect(DataSafety.weeklyStatus({ bridge }).failure).toMatchObject({ reason: 'too-big' });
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

  it('the reader can turn it off; off the phone app it is unsupported', async () => {
    await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
    const bridge = fakeBridge();
    DataSafety.setWeeklyOn(false);
    expect(localStorage.getItem(WEEKLY_OFF_KEY)).toBe('1');
    await runOn(0, memorySink(), bridge);
    expect(bridge.weeklyCopySave).not.toHaveBeenCalled();
    expect(DataSafety.weeklyStatus({ bridge }).on).toBe(false);
    DataSafety.setWeeklyOn(true);
    expect(DataSafety.weeklyStatus({ bridge }).on).toBe(true);
    expect(DataSafety.weeklyStatus({ bridge: fakeBridge(false) }).supported).toBe(false);
    expect(DataSafety.weeklyStatus().supported).toBe(false);          // no AndroidBridge (the web app)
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

  it('a copy that will not delete is logged; the web app has none to clear', async () => {
    const { DiagnosticLog } = await import('./diagnostic-log.js');
    const warn = vi.spyOn(DiagnosticLog, 'warn');
    expect(DataSafety.clearWeeklyCopies({ bridge: { ...fakeBridge(), weeklyCopyClear: () => false } })).toBe(false);
    expect(warn).toHaveBeenCalledWith('data-health', 'Clear All could not delete the weekly copies in Downloads');
    expect(DataSafety.clearWeeklyCopies()).toBe(true);                // no AndroidBridge (the web app)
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
    expect(document.getElementById('vot-toast-restored').textContent).toMatch(/restored from the copy saved/i);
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
    expect(StorageHealth.getReport().dataMissing).not.toBeNull();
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

  it('ds5 s34.1: a library past the snapshot cap is logged and shown, and leave checks stay armed', async () => {
    const sink = memorySink();
    await snapshotYesterday(sink);
    const warn = vi.spyOn(DiagnosticLog, 'warn');
    DataSafety._resetForTests({ maxSnapshotBytes: 200 });
    expect(await DataSafety.run({ sink })).toBe('too-big');
    expect(warn.mock.calls.some((c) => c[0] === 'data-health' && /too big/.test(String(c[1])))).toBe(true);
    const st = await DataSafety.status({ sink });
    expect(st.tooBig).toBeGreaterThan(200);
    expect(await DataSafety.saveLatest({ sink })).not.toBe('off');   // the leave check still runs
    warn.mockRestore();
    DataSafety._resetForTests();
    expect((await DataSafety.status({ sink })).tooBig).toBe(0);
  });

  it('ds5 s34.2: an auto-restore that could not run (another tab holds the backup lock) leaves the next start its turn', async () => {
    const sink = memorySink();
    await snapshotYesterday(sink);
    await wipe();
    const req = vi.spyOn(navigator.locks, 'request').mockImplementation((name, o, cb) => Promise.resolve().then(() => cb(null)));
    expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('damaged');
    req.mockRestore();
    DataSafety._resetForTests(); setStoreWriteFence(false);
    const reload = vi.fn();
    expect(await DataSafety.run({ sink, reload })).toBe('restored');     // the next boot still may
    expect(reload).toHaveBeenCalledTimes(1);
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

  it('Keep as is on an empty library is recorded too', async () => {
    const sink = memorySink();
    await snapshotYesterday(sink);
    await wipe();
    StorageHealth.setDataMissing({ name: 'x', at: 0, then: {}, now: {} });
    expect(await DataSafety.acceptCurrent({ sink })).toBe('snapshotted');
    DataSafety._resetForTests();
    expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('fresh');
  });

  it('the data-health line names a browser reset with its reason, and leaves an ordinary upgrade alone', async () => {
    const { DiagnosticLog } = await import('./diagnostic-log.js');
    const six = Object.fromEntries(Array.from({ length: 6 }, (_, i) => ['bible:ps:2:' + i, [{ id: 'q' + i, groupId: 'q' + i, kind: 'highlight', start: 0, end: 2, created: i, updated: i }]]));
    const sink = memorySink();
    await snapshotYesterday(sink, { ...LIBRARY, 'vot-annotations': six });
    await IDBAdapter.put('vot-annotations', 'v', {});
    const warn = vi.spyOn(DiagnosticLog, 'warn');
    const info = vi.spyOn(IDBAdapter, 'openInfo').mockReturnValue({ oldVersion: 12, newVersion: 13, dataLoss: 'none', dataLossMessage: '', at: 1 });
    expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('damaged');
    const upgradeLine = warn.mock.calls.find((c) => /library looks smaller/.test(c[1]))[1];
    expect(upgradeLine).not.toMatch(/database|reset/);
    warn.mockClear();
    DataSafety._resetForTests();
    info.mockReturnValue({ oldVersion: 0, newVersion: 13, dataLoss: 'total', dataLossMessage: 'IndexedDB (database was corrupt): Unknown corruption', at: 1 });
    await DataSafety.run({ sink, reload: vi.fn() });
    expect(warn.mock.calls.find((c) => /library looks smaller/.test(c[1]))[1]).toMatch(/database created this boot, dataLoss total \(IndexedDB \(database was corrupt\): Unknown corruption\)/);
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

    it('data-9: a large library is turned into JSON once per leave, and the file reads as before', async () => {
      const sink = memorySink();
      await healthyBoot(sink);
      const big = Object.fromEntries(Array.from({ length: 4000 }, (_, i) => ['bible:ps:' + i + ':1', [{ id: 'b' + i, groupId: 'b' + i, kind: 'highlight', start: 0, end: 5, created: i, updated: i, text: 'x'.repeat(200) }]]));
      byName('vot-annotations')._cache = big;
      const real = JSON.stringify;
      let made = 0;
      const spy = vi.spyOn(JSON, 'stringify').mockImplementation((...a) => { const out = real(...a); made += out ? out.length : 0; return out; });
      try {
        expect(await DataSafety.saveLatest({ sink })).toBe('snapshotted');
      } finally { spy.mockRestore(); }
      const file = sink.save.mock.calls.at(-1)[0];
      expect(file.length).toBeGreaterThan(1_000_000);
      expect(made).toBeLessThan(file.length * 1.5);         // twice the file before data-9
      const snap = JSON.parse(file);
      expect(Object.keys(snap)).toEqual(['app', 'exportVersion', 'snapshot', 'exportDate', 'summary', 'data', 'media', 'stores', ...(snap.meta ? ['meta'] : [])]);
      expect(snap.stores['vot-annotations']).toEqual(big);
      expect(snap.summary.highlights).toBe(4000);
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

    it('a progress reset the reader asked for (its token) is saved, not flagged', async () => {
      const { allowProgressClear } = await import('../stores/store-merge.js');
      const sink = memorySink();
      await healthyBoot(sink);
      byName('vot-state')._cache = { ...SNAP_STATE, readItems: {} };
      allowProgressClear();
      expect(await DataSafety.saveLatest({ sink })).toBe('snapshotted');
      expect(StorageHealth.getReport().dataMissing).toBeNull();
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

    it('a leave while a save is in flight saves again once it lands', async () => {
      const sink = memorySink();
      await healthyBoot(sink);
      const before = sink.save.mock.calls.length;
      byName('vot-notes')._cache = { ...NOTES, a5: { groupId: 'a5', body: 'n5', created: 5, updated: 5 } };
      const first = DataSafety.saveLatest({ sink });
      byName('vot-notes')._cache = { ...NOTES, a5: { groupId: 'a5', body: 'n5', created: 5, updated: 5 }, a6: { groupId: 'a6', body: 'n6', created: 6, updated: 6 } };
      await DataSafety.saveLatest({ sink });           // the second leave, during the first save
      await first;
      await vi.waitFor(() => expect(sink.save.mock.calls.length).toBe(before + 2));
      expect(Object.keys(JSON.parse(sink.save.mock.calls.at(-1)[0]).stores['vot-notes'])).toContain('a6');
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

    it('a connection the browser ended with the database whole: opened again, no copy is needed', async () => {
      const sink = memorySink();
      await healthyBoot(sink);
      const before = sink.save.mock.calls.length;
      const db = await IDBAdapter.open();
      db.close();
      db.onclose();                                    // what an iPhone does to an app in the background
      await IDBAdapter.put('vot-links', 'v', []);
      expect(sink.save.mock.calls.length).toBe(before);
      expect(await IDBAdapter.get('vot-notes', 'v')).toEqual(NOTES);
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
      });

      it("another tab's note that came into this page's own copy from the database stays, though its memory never saw it", async () => {
        await healthyBoot(sink);
        await IDBAdapter.put('vot-notes', 'v', { ...NOTES, theirs: note('theirs') });
        expect(await DataSafety.saveLatest({ sink })).toBe('snapshotted');
        byName('vot-notes')._cache = { ...NOTES, mine: note('mine') };
        await gone();
        await saved();
        expect(notes().sort()).toEqual(['a1', 'a2', 'mine', 'theirs']);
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

      it('a page behind another one leaves it to that one: its copy was made as it went there', async () => {
        await healthyBoot(sink);
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        byName('vot-notes')._cache = {};                       // stale: opened long ago
        await gone();
        await new Promise((r) => setTimeout(r, 20));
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

    it('a progress reset is still the reader\'s own: the smaller ledger is recorded, and no later boot restores over it', async () => {
      const sink = memorySink();
      await snapshotYesterday(sink, { ...LIBRARY, 'vot-state': MANY_READ });
      await IDBAdapter.put('vot-state', 'v', { ...MANY_READ, readItems: {} });   // Clear all progress
      await progressReset();
      const reload = vi.fn();
      expect(await DataSafety.run({ sink, reload })).toBe('snapshotted');
      expect(StorageHealth.getReport().dataMissing).toBeNull();
      DataSafety._resetForTests();
      expect(await DataSafety.run({ sink, reload })).toBe('fresh');
      expect(reload).not.toHaveBeenCalled();
    });

    it('a progress reset never hides the loss of anything else when the reader leaves', async () => {
      const sink = memorySink();
      await healthyBoot(sink);
      await progressReset();
      byName('vot-annotations')._cache = {};
      byName('vot-notes')._cache = {};
      byName('vot-links')._cache = [];
      byName('vot-state')._cache = { ...SNAP_STATE, readItems: {} };
      const saves = sink.save.mock.calls.length;
      expect(await DataSafety.saveLatest({ sink })).toBe('damaged');
      expect(sink.save.mock.calls.length).toBe(saves);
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

    /* 12-27: the journal's photos stand in a place of their own that a clearing leaves alone. Where there was no copy to bring the library
       back from, no entry named them any more, and the sweep deleted them a week later. */
    it('a database made anew with no copy to put back: what is left of the journal is kept from the sweep, unless Clear All made it so', async () => {
      const seen = () => localStorage.getItem('vot-media-orphans-seen');
      expect(await DataSafety.run({ sink: memorySink() })).toBe('empty');
      expect(seen()).toBeNull();                                  // an empty library is no loss
      vi.mocked(IDBAdapter.openInfo).mockReturnValue(FRESH);
      localStorage.setItem(HEALTH_SKIP_KEY, SKIP_CLEAR_ALL);
      await DataSafety.run({ sink: memorySink() });
      expect(seen()).toBeNull();
      for (const [info, mark] of [[FRESH, 0], [null, 1]]) {       // the start that made it, and the next, when that one was killed first
        vi.mocked(IDBAdapter.openInfo).mockReturnValue(info);
        if (mark) await IDBAdapter.put('meta', 'new', 1);
        localStorage.clear();
        expect(await DataSafety.run({ sink: memorySink() })).toBe('empty');
        expect(JSON.parse(seen())).toEqual({ '*': 1 });
        expect(await IDBAdapter.get('meta', 'new'), 'judged once').toBeUndefined();
      }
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

    /* 12-27: one journal entry weighs 3, and under 5 nothing was ever called a loss: after Chrome's clearing the copy stood there and the
       entry did not come back. */
    it('a small library comes back too, where the database is new: one note, a page read, or with History off a plan alone; also when the start that made it was killed', async () => {
      navigator.storageBuckets = {};
      try {
        for (const lib of [{ 'vot-notes': { n1: { id: 'n1', text: 'One' } } }, { 'vot-history': [{ key: 'h1', ts: 1 }] }, { 'vot-reading-plans': [{ id: 'p1', name: 'John', tracks: [], ticks: {} }] }]) {
          const sink = memorySink('opfs');
          await snapshotYesterday(sink, lib);
          await wipe();
          const run = () => DataSafety.run({ sink, reload: vi.fn() });
          expect(await run(), 'the same database, emptied by the reader').not.toBe('restored');
          DataSafety._resetForTests();
          vi.mocked(IDBAdapter.openInfo).mockReturnValue(FRESH);
          localStorage.setItem(HEALTH_SKIP_KEY, SKIP_CLEAR_ALL);
          expect(await run(), 'Delete all my data').not.toBe('restored');
          localStorage.clear(); DataSafety._resetForTests();
          for (const [info, cut] of [[FRESH, 0], [null, 0], [null, 1]]) {      // the start that made the database; the next; one that had begun to put it back
            const again = memorySink('opfs');
            vi.mocked(IDBAdapter.openInfo).mockReturnValue(null);
            await snapshotYesterday(again, cut ? { ...lib, 'vot-links': LINKS } : lib);
            await wipe();
            if (cut) await seed({ 'vot-links': LINKS });
            vi.mocked(IDBAdapter.openInfo).mockReturnValue(info);
            if (!info) await IDBAdapter.put('meta', 'new', 1);
            expect(await DataSafety.run({ sink: again, reload: vi.fn() })).toBe('restored');
            for (const name in lib) expect(await IDBAdapter.get(name, 'v')).toMatchObject(lib[name]);
            if (cut) expect(await IDBAdapter.get('vot-links', 'v')).toMatchObject(LINKS);
            expect(await IDBAdapter.get('meta', 'new')).toBeUndefined();
            vi.mocked(IDBAdapter.openInfo).mockReturnValue(null);
            await IDBAdapter.delete('meta', 'new');
            localStorage.clear(); DataSafety._resetForTests(); setStoreWriteFence(false); StorageHealth.setDataMissing(null); await wipe();
          }
        }
      } finally { delete navigator.storageBuckets; }
    });

    /* 12-31: the entry that was open when Chrome cleared the phone came back from its draft while the copies could not be read yet, and the
       next start only offered the rest: "Some of your data looks missing". */
    it('where the database is new, the library comes back by itself beside what was made since', async () => {
      const sink = memorySink(), marks = (/** @type {string[]} */ ids) => ({ 'vot-notes': Object.fromEntries(ids.map((id) => [id, { id, text: id }])) });
      await snapshotYesterday(sink, marks(['one', 'two', 'three']));
      await wipe();
      await seed(marks(['since']));
      const reload = vi.fn(), ids = async () => Object.keys(await IDBAdapter.get('vot-notes', 'v')).sort();
      await IDBAdapter.put('meta', 'new', 1);
      expect(await DataSafety.run({ sink, reload })).toBe('restored');
      expect(await ids()).toEqual(['one', 'since', 'three', 'two']);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('and an entry deleted before the copies could be read stays deleted; so does one the copy says was', async () => {
      const sink = memorySink(), entry = (/** @type {string} */ id) => ({ id, title: id, created: 1, updated: 1, blocks: [] });
      CachedStore('vot-journal', { list: [] }, { idb: true })._resetForTests({ forceLoaded: true });
      await snapshotYesterday(sink, { 'vot-journal': { list: ['one', 'two', 'three'].map(entry), gone: { four: Date.now() } } });
      await wipe();
      await seed({ 'vot-journal': { list: ['since', 'four'].map(entry), gone: { one: Date.now() } } });
      await IDBAdapter.put('meta', 'new', 1);
      expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('restored');
      const j = await IDBAdapter.get('vot-journal', 'v');
      expect(j.list.map((/** @type {any} */ e) => e.id).sort()).toEqual(['since', 'three', 'two']);
      expect(Object.keys(j.gone).sort()).toEqual(['four', 'one']);
    });

    /* 12-27: the records were compared as one text, "9,…" > "12,…". Who had put back his 9 beside the 3 he had made since was told again,
       at every start, that something was missing. */
    it('where the database is new, a library that has more than its copy is whole: 9 highlights put back beside 3 newer ones', async () => {
      const marks = (/** @type {number} */ n) => ({ 'vot-annotations': Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, [{ id: 'a' + i, start: 0, end: 2, text: 'x' }]])) });
      const sink = memorySink();
      await snapshotYesterday(sink, marks(9));
      localStorage.setItem('vot-auto-restore', JSON.stringify({ name: [...sink.files.keys()][0], at: Date.now() }));   // put back by itself a moment ago
      for (const [n, verdict] of [[8, 'damaged'], [12, 'snapshotted']]) {
        await seed(marks(/** @type {number} */ (n)));
        await IDBAdapter.put('meta', 'new', 1);
        expect(await DataSafety.run({ sink, reload: vi.fn() }), n + ' of 9').toBe(verdict);
        expect(!!StorageHealth.getReport().dataMissing).toBe(n < 9);
        DataSafety._resetForTests(); StorageHealth.setDataMissing(null);
      }
      expect(await IDBAdapter.get('meta', 'new')).toBeUndefined();
    });

    it('the status says whether every photo and voice note stands in the kept place; one that cannot say is a no', async () => {
      const was = window.JournalMediaStore;
      try {
        for (const [allKept, kept] of [[async () => true, true], [async () => false, false], [async () => null, null], [async () => { throw new Error('no'); }, null]]) {
          window.JournalMediaStore = { allKept };
          expect((await DataSafety.status({ sink: memorySink() })).kept).toBe(kept);
        }
      } finally { window.JournalMediaStore = was; }
    });

    it('a kept place that would not be deleted is told to Delete all my data; the phone app and a browser without one stay as they were', async () => {
      const home = navigator.storage, no = async () => { throw new Error('no'); };
      Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: no } });
      globalThis.FileSystemFileHandle = class { createWritable() {} };
      try {
        expect(await DataSafety.clearSnapshots()).toBe(true);
        navigator.storageBuckets = { delete: no };
        expect(await DataSafety.clearSnapshots()).toBe(false);
      } finally {
        delete navigator.storageBuckets; delete globalThis.FileSystemFileHandle;
        Object.defineProperty(navigator, 'storage', { configurable: true, value: home });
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

    it('a newest snapshot whose stores is no object is walked past, as SnapshotStore.kt judges it (refuter round 3)', async () => {
      const sink = memorySink();
      await snapshotYesterday(sink, { ...LIBRARY, 'vot-annotations': SIX });
      const good = [...sink.files.keys()][0];
      sink.files.set(snapshotName(snapshotTime(good) + 3600000), '{"app":"VOTReader","stores":[1]}');
      await IDBAdapter.put('vot-annotations', 'v', {});
      expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('damaged');
      expect(StorageHealth.getReport().dataMissing.name).toBe(good);
    });

    it('an empty newest file (a web save killed before it wrote) is walked past too', async () => {
      const sink = memorySink('opfs');
      await snapshotYesterday(sink, { ...LIBRARY, 'vot-annotations': SIX });
      const good = [...sink.files.keys()][0];
      sink.files.set(snapshotName(snapshotTime(good) + 3600000), '');
      await IDBAdapter.put('vot-annotations', 'v', {});
      expect(await DataSafety.run({ sink, reload: vi.fn() })).toBe('damaged');
      expect(StorageHealth.getReport().dataMissing.name).toBe(good);
    });

    it('a snapshot that could not be read this boot judges nothing and saves nothing', async () => {
      const sink = memorySink();
      await snapshotYesterday(sink);
      sink.read = async () => '';                        // the read failed (the bridge answers '' on an I/O error)
      await IDBAdapter.put('vot-annotations', 'v', {});
      const saves = sink.save.mock.calls.length;
      expect(await DataSafety.run({ sink })).toBe('failed');
      expect(sink.save.mock.calls.length).toBe(saves);
    });

    it('when every snapshot is broken for good, the library is saved so a good copy exists again', async () => {
      const sink = memorySink();
      sink.files.set(snapshotName(Date.now() - 86400000), '{"app":"VOTReader","stores":{"vot-no');
      await seed(LIBRARY);
      expect(await DataSafety.run({ sink })).toBe('snapshotted');
    });

    it('every snapshot broken for good beside an empty library: the empty library is saved as the good copy (refuter round 2)', async () => {
      const sink = memorySink();
      sink.files.set(snapshotName(Date.now() - 86400000), '{"app":"VOTReader","stores":{"vot-no');
      expect(await DataSafety.run({ sink })).toBe('snapshotted');
      expect(sink.save).toHaveBeenCalledTimes(1);
    });

    it('the leave check offers the newest snapshot that reads', async () => {
      const sink = memorySink();
      await healthyBoot(sink);
      const good = [...sink.files.keys()].sort().reverse()[0];
      sink.files.set(snapshotName(snapshotTime(good) + 60000), '{"app":"VOTReader","stor');
      byName('vot-annotations')._cache = {};
      byName('vot-notes')._cache = {};
      byName('vot-links')._cache = [];
      expect(await DataSafety.saveLatest({ sink })).toBe('damaged');
      expect(StorageHealth.getReport().dataMissing.name).toBe(good);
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

    it('a boot pass already reading when Clear All begins saves nothing', async () => {
      await seed(LIBRARY);
      const sink = memorySink();
      const list = sink.list;
      sink.list = async () => { DataSafety.beginClear(); return list(); };
      expect(await DataSafety.run({ sink })).toBe('empty');
      expect(sink.save).not.toHaveBeenCalled();
    });

    it('a newer version upgrading the database meanwhile still stops the saves', async () => {
      const sink = memorySink();
      await healthyBoot(sink);
      byName('vot-notes')._cache = NOTE8;
      DataSafety.beginClear();
      (await IDBAdapter.open()).onversionchange(versionChange(IDBAdapter.DB_VERSION + 1));
      DataSafety.abortClear();
      expect(await DataSafety.saveLatest({ sink })).toBe('off');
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
        expect(globalThis.showToast).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'Not everything was deleted. Try again.' }));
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
  it('a missing side is the other side, whole', () => {
    const snap = { a1: { body: 'from the snapshot' } };
    const live = { a2: { body: 'made since' } };
    expect(mergeForRestore('vot-notes', null, snap)).toBe(snap);
    expect(mergeForRestore('vot-notes', undefined, snap)).toBe(snap);
    expect(mergeForRestore('vot-notes', live, null)).toBe(live);
    expect(mergeForRestore('vot-notes', live, undefined)).toBe(live);
  });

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

  it('streak: the snapshot wins when the live side has no day or an older day; the same day keeps the higher count', () => {
    expect(mergeForRestore('vot-reading-streak', {},
      { currentStreak: 7, longestStreak: 9, lastReadDate: '2026-10-01', totalDays: 20 }))
      .toMatchObject({ currentStreak: 7, longestStreak: 9, lastReadDate: '2026-10-01', totalDays: 20 });
    expect(mergeForRestore('vot-reading-streak',
      { currentStreak: 2, longestStreak: 2, lastReadDate: '2026-09-01', totalDays: 3 },
      { currentStreak: 5, longestStreak: 5, lastReadDate: '2026-10-01', totalDays: 9 }))
      .toMatchObject({ currentStreak: 5, longestStreak: 5, lastReadDate: '2026-10-01', totalDays: 9 });
    expect(mergeForRestore('vot-reading-streak',
      { currentStreak: 3, longestStreak: 3, lastReadDate: '2026-10-05', totalDays: 4 },
      { currentStreak: 8, longestStreak: 8, lastReadDate: '2026-10-05', totalDays: 10 }))
      .toMatchObject({ currentStreak: 8, longestStreak: 8, lastReadDate: '2026-10-05', totalDays: 10 });
  });

  it('streak: a run the wipe cut joins back up, and a wiped day count adds', () => {
    const live = { currentStreak: 3, longestStreak: 3, lastReadDate: '2026-10-04', totalDays: 3 };
    const snap = { currentStreak: 10, longestStreak: 10, lastReadDate: '2026-10-01', totalDays: 30 };
    expect(mergeForRestore('vot-reading-streak', live, snap))
      .toMatchObject({ currentStreak: 13, longestStreak: 13, lastReadDate: '2026-10-04', totalDays: 30 });
    expect(mergeForRestore('vot-reading-streak', live, snap, { wiped: true }).totalDays).toBe(33);
  });

  it('audio library: the song lists union by key or id, and keyless entries are not collapsed into one', () => {
    const lib = mergeForRestore('vot-audio-library',
      { recent: [{ key: 'k1' }], saved: [{ url: 'u1' }], songSaved: [{ id: 's1' }, { note: 'keyless live' }], songRecent: [{ key: 'r1' }], plays: 1 },
      { recent: [{ key: 'k2' }], saved: [{ url: 'u2' }], songSaved: [{ id: 's2' }, { note: 'keyless snap' }, { note: 'keyless live' }], songRecent: [{ key: 'r2' }], plays: 9, completions: 4 });
    expect(lib.recent.map((e) => e.key)).toEqual(['k1', 'k2']);
    expect(lib.saved.map((e) => e.url)).toEqual(['u1', 'u2']);
    expect(lib.songSaved).toHaveLength(4);
    expect(lib.songRecent.map((e) => e.key)).toEqual(['r1', 'r2']);
    expect(lib).toMatchObject({ plays: 9, completions: 4 });
  });

  it('audio library: preserves songKept and string-keyed songSaved/songRecent entries', () => {
    const lib = mergeForRestore('vot-audio-library',
      { songKept: ['s1'], songSaved: ['a'], songRecent: ['r1'] },
      { songKept: ['s1', 's2'], songSaved: ['a', 'b'], songRecent: ['r1', 'r2'] });
    expect(lib.songKept).toEqual(['s1', 's2']);
    expect(lib.songSaved).toEqual(['a', 'b']);
    expect(lib.songRecent).toEqual(['r1', 'r2']);
  });

  it('audio library: each volume\'s place is the later of the two', () => {
    const p = (at) => ({ key: 'one:l' + at, url: 'https://x/' + at + '.mp3', at });
    const lib = mergeForRestore('vot-audio-library', { places: { one: p(5) } }, { places: { one: p(3), two: p(4) } });
    expect(lib.places).toEqual({ one: p(5), two: p(4) });
  });
  it('audio library: kept playlists (songSets) union by key, this phone\'s choice first', () => {
    const lib = mergeForRestore('vot-audio-library',
      { songSets: [{ k: 'words', all: false, grow: false, at: 2 }] },
      { songSets: [{ k: 'spoken', all: false, grow: true, at: 1 }, { k: 'words', all: true, grow: true, at: 1 }] });
    expect(lib.songSets).toEqual([{ k: 'words', all: false, grow: false, at: 2 }, { k: 'spoken', all: false, grow: true, at: 1 }]);
  });

  it('an unknown store: a flag either side set, an emptied list, plain values, and counters', () => {
    expect(mergeForRestore('vot-unknown-store', true, false)).toBe(true);
    expect(mergeForRestore('vot-unknown-store', [], [1, 2])).toEqual([1, 2]);
    expect(mergeForRestore('vot-unknown-store', [3], [1, 2])).toEqual([3]);
    expect(mergeForRestore('vot-unknown-store', 'live text', 'snap text')).toBe('live text');
    expect(mergeForRestore('vot-unknown-store', { n: 3, deep: { x: 1 } }, { n: 9, deep: { y: 2 } }))
      .toEqual({ n: 9, deep: { x: 1, y: 2 } });
  });

  it('history: an entry with no time sorts as the oldest and still dedupes by key and time', () => {
    const h = mergeForRestore('vot-history', [{ key: 'a', ts: 5 }], [{ key: 'b' }, { key: 'a', ts: 5 }]);
    expect(h.map((e) => e.key)).toEqual(['a', 'b']);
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

  it('a healthy pass resolves healthy; a loss banner up at prune time still says no', async () => {
    await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
    expect(await DataSafety.run({ sink: memorySink() })).toBe('snapshotted');
    const verdict = await DataSafety.whenJudged();
    expect(DataSafety.judgedHealthy(verdict)).toBe(true);
    StorageHealth.setDataMissing({ name: 'x', at: 1, then: {}, now: {} });
    expect(DataSafety.judgedHealthy(verdict)).toBe(false);
    expect(DataSafety.judgedHealthy('no-sink')).toBe(false);   // still the banner
    StorageHealth.setDataMissing(null);
    expect(DataSafety.judgedHealthy('no-sink')).toBe(true);
    for (const v of ['not-loaded', 'failed', 'damaged', 'restored']) expect(DataSafety.judgedHealthy(v)).toBe(false);
  });

  it('only the boot pass gives the verdict: a forced pass (Keep as is) does not', async () => {
    await seed({ 'vot-state': STATE });
    let got = null;
    void DataSafety.whenJudged().then((v) => { got = v; });
    await DataSafety.run({ sink: memorySink(), force: true });
    await Promise.resolve();
    expect(got).toBe(null);
    await DataSafety.run({ sink: memorySink() });
    await Promise.resolve();
    expect(got).not.toBe(null);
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

  it('the weekly copy carries them too', () => {
    expect(JSON.parse(weeklyCopyJson({}, 0, { 'song-votes': VOTES })).meta).toEqual({ 'song-votes': VOTES });
    expect(JSON.parse(weeklyCopyJson({}, 0)).meta).toBeUndefined();
  });

  it('a vote alone changing is a change for the leave snapshot', async () => {
    await seed({ 'vot-annotations': ANN, 'vot-notes': NOTES, 'vot-links': LINKS, 'vot-state': STATE });
    const sink = memorySink('web');
    expect(await DataSafety.run({ sink })).toBe('snapshotted');
    await DataSafety.saveLatest({ sink });        // settles this fixture's memory-vs-disk difference
    expect(await DataSafety.saveLatest({ sink })).toBe('unchanged');
    await IDBAdapter.put('meta', 'song-votes', VOTES);
    expect(await DataSafety.saveLatest({ sink })).toBe('snapshotted');
    expect(await DataSafety.saveLatest({ sink })).toBe('unchanged');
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
      expect(said()).toMatch(/^Your reading history came back from the copy saved December 26\b.*7:14/);
    });

    it('no copy anywhere and not one piece left: it begins empty, takes changes again, and the reader is told', async () => {
      await breakIt();
      await DataSafety.bringBack({ sink: memorySink() });
      expect(stores[4].getState()).toBe('loaded');
      expect(stores[4]._load()).toEqual([]);
      expect(said()).toMatch(/lost your reading history, and there is no copy here\. A backup file/);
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

    it('a record that reads by now is only loaded; with nothing broken nothing is read', async () => {
      await breakIt();
      await IDBAdapter.put('vot-history', 'v', HIST.slice(0, 1));                    // another tab wrote it whole
      const sink = memorySink();
      sink.files.set(...copy('snap-20261226-191400.json', { 'vot-history': HIST }));
      await DataSafety.bringBack({ sink });
      expect(stores[4]._load()).toEqual(HIST.slice(0, 1));
      expect(said()).toBe('');
      sink.read = vi.fn(async () => '');
      await DataSafety.bringBack({ sink });
      expect(sink.read).not.toHaveBeenCalled();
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

    it('another tab is changing the library: nothing is touched', async () => {
      await breakIt();
      heldByOtherTab.mockReturnValueOnce(true);
      await DataSafety.bringBack({ sink: memorySink() });
      await expect(IDBAdapter.get('vot-history', 'v')).rejects.toMatchObject({ name: 'DataError' });
    });
  });

  it('a store still loading (not broken) still waits', async () => {
    stores[4]._state = 'degraded';
    expect(await DataSafety.run({ sink: memorySink() })).toBe('not-loaded');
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

  it('a kept copy is noted and is no problem: Settings\' Problem log stays empty after a good restore', async () => {
    await seed({ 'vot-annotations': ANN });
    DiagnosticLog.clear();
    await DataSafety.savePreImport({ sink: Object.assign(memorySink('opfs'), { savePreImport: async () => true }) });
    await DataSafety.savePreImport({ sink: Object.assign(memorySink('opfs'), { savePreImport: async () => false }) });
    expect(DiagnosticLog.entries().map((e) => [e.lvl, e.msg])).toEqual([
      ['I', 'kept the library as it was before the import'], ['W', 'could not keep a pre-import copy']]);
  });

  it('no sink that keeps one (the phone app, for now), or nothing to keep: false, quietly', async () => {
    await seed({ 'vot-annotations': ANN });
    expect(await DataSafety.savePreImport({ sink: memorySink() })).toBe(false);
    const sink = Object.assign(memorySink('opfs'), { savePreImport: vi.fn(async () => true) });
    await IDBAdapter.put('vot-annotations', 'v', {});
    expect(await DataSafety.savePreImport({ sink })).toBe(false);
    expect(sink.savePreImport).not.toHaveBeenCalled();
  });
});
