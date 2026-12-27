/* id-datasafe 245 (s39.2, L5.2): the web app's OPFS snapshot sink is its only copy of the
   library outside IndexedDB, and nothing exercised it. A small in-memory OPFS stands in for
   navigator.storage.getDirectory(): save writes and prunes, list is newest first with sizes,
   read refuses names that are no snapshot, a save killed mid-write (an empty file older than a
   minute) is dropped, clear empties the folder, and without writable streams there is no sink. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { snapshotSink, snapshotName, snapshotTime, pruneSnapshotNames, newestFirst, prunePreImportNames, PRE_KEEP_MS, KEEP_DAYS, KEEP_WEEKS } from './snapshot-sink.js';

/** What a save at `now` would delete of these names (copies from before the numbers). @param {string[]} names @param {Set<string>} [broken] @param {number} [now] */
const prune = (names, broken, now) => pruneSnapshotNames(newestFirst(names.map((name) => ({ name })), now), broken, now);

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
      if (text == null) throw new Error('NotFoundError');
      return { size: new TextEncoder().encode(text).length, text: async () => text, slice: (/** @type {number} */ a, /** @type {number} */ b) => ({ text: async () => text.slice(a, b) }) };
    }
  }
  const dirHandle = (/** @type {Map<string, string>} */ files) => ({
    async *keys() { for (const k of [...files.keys()]) yield k; },
    async getFileHandle(/** @type {string} */ name, /** @type {any} */ opts) {
      if (!files.has(name)) {
        if (!(opts && opts.create)) throw new Error('NotFoundError');
        files.set(name, '');                 // OPFS creates the file empty
      }
      return new FakeFileHandle(files, name);
    },
    async removeEntry(/** @type {string} */ name) { files.delete(name); },
  });
  const root = {
    async getDirectoryHandle(/** @type {string} */ name, /** @type {any} */ opts) {
      if (!dirs.has(name)) { if (!(opts && opts.create)) throw new Error('NotFoundError'); dirs.set(name, new Map()); }
      return dirHandle(/** @type {Map<string, string>} */ (dirs.get(name)));
    },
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
    expect(await sink.save('{"day":1}')).toBe(true);
    vi.setSystemTime(Date.UTC(2026, 9, 21, 12));
    expect(await sink.save('{"day":2}')).toBe(true);
    const list = await sink.list();
    expect(list.map((x) => x.name)).toEqual([snapshotName(Date.UTC(2026, 9, 21, 12)), snapshotName(Date.UTC(2026, 9, 20, 12))]);
    expect(list[0].size).toBe('{"seq":2,"day":2}'.length);
    expect(await sink.read(list[1].name)).toBe('{"seq":1,"day":1}');
  });

  it('refuses to read a name that is no snapshot, and answers empty for one that is gone', async () => {
    const sink = snapshotSink();
    expect(await sink.save('{"x":1}')).toBe(true);
    files().set('notes.txt', 'private');
    expect(await sink.read('notes.txt')).toBe('');
    expect(await sink.read('../vot-snapshots/notes.txt')).toBe('');
    expect(await sink.read(snapshotName(Date.UTC(2020, 0, 1)))).toBe('');
    expect((await sink.list()).every((x) => x.name !== 'notes.txt')).toBe(true);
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

  it('clear empties the folder and leaves files that are no snapshot', async () => {
    const sink = snapshotSink();
    await sink.save('{"x":1}');
    files().set('other.bin', 'x');
    expect(await sink.clear()).toBe(true);
    expect([...files().keys()]).toEqual(['other.bin']);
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

  it('snapshotTime reads a valid name back and answers 0 for anything else', () => {
    const ms = noon(2026, 9, 20);
    expect(snapshotTime(snapshotName(ms))).toBe(ms);
    expect(snapshotTime('')).toBe(0);
    expect(snapshotTime('notes.txt')).toBe(0);
    expect(snapshotTime('snap-20261020-120000.txt')).toBe(0);
    expect(snapshotTime('snap-2026-10-20.json')).toBe(0);
    expect(snapshotTime('xsnap-20261020-120000.json')).toBe(0);
  });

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

  it('a bridge without snapshotSave is no Android sink: OPFS answers instead', () => {
    /** @type {any} */ (window).AndroidBridge = {};
    const a = snapshotSink();
    expect(a && a.kind).toBe('opfs');
    /** @type {any} */ (window).AndroidBridge = { snapshotSave: 'yes' };
    const b = snapshotSink();
    expect(b && b.kind).toBe('opfs');
  });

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

  it('falsy and empty bridge answers stay quiet: false, empty list, empty read', async () => {
    /** @type {any} */ (window).AndroidBridge = {
      snapshotSave: () => 0,
      snapshotList: () => '',
      snapshotRead: () => null,
      snapshotClear: () => '',
    };
    const sink = snapshotSink();
    expect(await sink.save('x')).toBe(false);
    expect(await sink.list()).toEqual([]);
    expect(await sink.read(goodName)).toBe('');
    expect(await sink.clear()).toBe(false);
    /** @type {any} */ (window).AndroidBridge = {
      snapshotSave: () => true,
      snapshotList: () => '"not-an-array"',
      snapshotRead: () => 'y',
      snapshotClear: () => true,
    };
    const s2 = snapshotSink();
    expect(await s2.list()).toEqual([]);
    /** @type {any} */ (window).AndroidBridge = {
      snapshotSave: () => true,
      snapshotList: () => 'not json at all',
      snapshotRead: () => 'y',
      snapshotClear: () => true,
    };
    const s3 = snapshotSink();
    expect(await s3.list()).toEqual([]);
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

describe('the OPFS sink, failure arms', () => {
  it('is no sink without storage, or without a FileSystemFileHandle that can write', () => {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined });
    expect(snapshotSink()).toBeNull();
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => opfs.root } });
    /** @type {any} */ (globalThis).FileSystemFileHandle = {};
    expect(snapshotSink()).toBeNull();
    /** @type {any} */ (globalThis).FileSystemFileHandle = class {};
    expect(snapshotSink()).toBeNull();
  });

  it('when OPFS itself refuses: list is empty, read is empty, save and clear say false', async () => {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => { throw new Error('denied'); } } });
    const sink = snapshotSink();
    expect(sink && sink.kind).toBe('opfs');
    expect(await sink.list()).toEqual([]);
    expect(await sink.read(snapshotName(Date.UTC(2026, 9, 20, 12)))).toBe('');
    expect(await sink.save('{"x":1}')).toBe(false);
    expect(await sink.clear()).toBe(false);
  });

  it('read refuses non-string names without touching OPFS', async () => {
    const sink = snapshotSink();
    expect(await sink.read(/** @type {any} */ (null))).toBe('');
    expect(await sink.read(/** @type {any} */ (12345))).toBe('');
  });

  it('a young empty file across midnight is no killed save yet and survives the prune', async () => {
    const sink = snapshotSink();
    await sink.list();
    vi.useFakeTimers({ toFake: ['Date'] });
    const midnight = new Date(2026, 9, 21, 0, 0, 0).getTime();
    const youngEmpty = snapshotName(midnight - 15000);
    files().set(youngEmpty, '');
    vi.setSystemTime(midnight + 15000);
    expect(await sink.save('{"after":"midnight"}')).toBe(true);
    expect(files().has(youngEmpty)).toBe(true);
  });

  it('a file that vanishes before its size is read is judged next time, and the save still lands', async () => {
    const sink = snapshotSink();
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.UTC(2026, 9, 20, 12);
    vi.setSystemTime(t0);
    expect(await sink.save('{"day":1}')).toBe(true);
    const oldName = snapshotName(t0);
    const map = files();
    const origGet = map.get.bind(map);
    map.get = (k) => { if (k === oldName) throw new Error('gone'); return origGet(k); };
    vi.setSystemTime(t0 + DAY);
    expect(await sink.save('{"day":2}')).toBe(true);
    map.get = origGet;
  });

  it('a prune that cannot remove a file still saves: the next prune retries', async () => {
    const sink = snapshotSink();
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.UTC(2026, 9, 1, 12);
    vi.setSystemTime(start);
    expect(await sink.save('{"d":0}')).toBe(true);
    const first = snapshotName(start);
    const map = files();
    const origDelete = map.delete.bind(map);
    map.delete = () => { throw new Error('locked'); };
    vi.setSystemTime(start + 3600000);
    expect(await sink.save('{"d":0,"later":1}')).toBe(true);
    map.delete = origDelete;
    expect(files().has(first)).toBe(true);
    expect(files().size).toBe(2);
  });
});

describe('Chrome clears a nearly full phone: the copies stand in a bucket of their own', () => {
  let bucket;
  let opened;
  const nav = (over) => Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => opfs.root, ...over } });
  const kept = () => bucket.dirs.get('vot-snapshots');

  beforeEach(() => {
    bucket = fakeOpfs();
    opened = [];
    Object.defineProperty(navigator, 'storageBuckets', { configurable: true, value: { open: async (name, o) => { opened.push([name, o]); return { getDirectory: async () => bucket.root }; } } });
  });
  afterEach(() => { delete /** @type {any} */ (navigator).storageBuckets; });

  it('REPRO: the storage of the site is thrown away, the copies are still there', async () => {
    const sink = snapshotSink();
    expect(await sink.save('{"day":1}')).toBe(true);
    expect(opened[0]).toEqual(['vot-copies', { persisted: true }]);
    opfs.dirs.clear();                                  // what Chrome does to the rest
    const [c] = await sink.list();
    expect(await sink.read(c.name)).toBe('{"seq":1,"day":1}');
  });

  it('copies from before are listed, read and counted on from, and go when newer ones have their places', async () => {
    const was = await opfs.root.getDirectoryHandle('vot-snapshots', { create: true });
    const day = (n) => Date.UTC(2026, 9, n, 12);
    for (const n of [1, 2]) { const w = await (await was.getFileHandle(snapshotName(day(n)), { create: true })).createWritable(); await w.write('{"seq":' + n + ',"day":' + n + '}'); await w.close(); }
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(day(3));
    const sink = snapshotSink();
    expect((await sink.list()).map((c) => c.seq)).toEqual([2, 1]);
    expect(await sink.save('{"day":3}')).toBe(true);
    expect((await sink.list()).map((c) => c.seq)).toEqual([3, 2, 1]);
    expect(await sink.read(snapshotName(day(1)))).toBe('{"seq":1,"day":1}');
    expect([...kept().keys()]).toEqual([snapshotName(day(3))]);
    for (let n = 4; n <= 40; n++) { vi.setSystemTime(day(n)); await sink.save('{"day":' + n + '}'); }
    expect(files().size).toBe(0);
    expect(await sink.clear()).toBe(true);
    expect(kept().size).toBe(0);
  });

  it('Delete all my data empties both places, the copies from before an import too', async () => {
    const was = await opfs.root.getDirectoryHandle('vot-snapshots', { create: true });
    await was.getFileHandle(snapshotName(Date.UTC(2026, 9, 1)), { create: true });
    const sink = snapshotSink();
    await sink.save('{"a":1}');
    expect(await sink.savePreImport('{"b":1}')).toBe(true);
    expect(await sink.listPreImport()).toHaveLength(1);
    expect(await sink.clear()).toBe(true);
    expect([files().size, kept().size, (await sink.list()).length, (await sink.listPreImport()).length]).toEqual([0, 0, 0, 0]);
  });

  it('no bucket to be had: the copies stand where they stood', async () => {
    Object.defineProperty(navigator, 'storageBuckets', { configurable: true, value: { open: async () => { throw new Error('UnknownError'); } } });
    const sink = snapshotSink();
    expect(await sink.save('{"day":1}')).toBe(true);
    expect(files().size).toBe(1);
  });

  it('the browser is asked to keep the storage, once a page, and a save does not wait for its answer', async () => {
    vi.resetModules();
    const persist = vi.fn(() => new Promise(() => {}));
    nav({ persist });
    const fresh = await import('./snapshot-sink.js');
    const sink = fresh.snapshotSink();
    expect(await sink.save('{"day":1}')).toBe(true);
    expect(await sink.save('{"day":2}')).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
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

  it('prunePreImportNames looks only at pre- names', () => {
    const now = Date.UTC(2026, 10, 30, 12);
    const old = snapshotName(now - PRE_KEEP_MS - DAY);
    expect(prunePreImportNames([old, old.replace('snap-', 'pre-'), 'pre-x.json'], now)).toEqual([old.replace('snap-', 'pre-')]);
  });

  it('avoids overwriting a snapshot saved in the same second', async () => {
    const sink = snapshotSink();
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.UTC(2026, 10, 23, 10, 0, 0);
    vi.setSystemTime(t0);
    expect(await sink.save('{"first":1}')).toBe(true);
    expect(await sink.save('{"second":2}')).toBe(true);
    const list = await sink.list();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe(snapshotName(t0 + 1000));
    expect(await sink.read(list[0].name)).toBe('{"seq":2,"second":2}');
  });
});
