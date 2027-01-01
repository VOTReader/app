// @ts-nocheck — drives fake stores, fetch and a fake phone bridge in jsdom
/* song-keep — Songs of the Letters kept on this phone (K1).

   Each test fails on the lie it names: a song kept whose bytes are not the
   catalog's, a stored copy nobody checked, a batch started that cannot fit,
   an iPhone tab promised storage Safari will clear, two object URLs alive at
   once, a removed song still on the backup's list, a restore that forgets
   what was kept, and (the phone app) a kept song the native store holds at
   the wrong size. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SONG_FIXTURE } from './song-catalog.fixture.js';

const SONG_URL = (sh, id) => 'https://votreader.github.io/songs-' + sh + '/' + id + '.mp3';
const A1 = 'aaaaaaaaaaa1';
const A2 = 'aaaaaaaaaaa2';
const B1 = 'bbbbbbbbbbb1';

let SongKeep;
let Songs;

/** An in-memory offline-songs store with the real one's API. */
function fakeStore() {
  const map = new Map();
  return {
    map,
    corruptNextGet: 0,
    all: vi.fn(async () => [...map.values()]),
    get: vi.fn(async function (id) {
      const rec = map.get(id);
      if (rec && this.corruptNextGet > 0) {
        this.corruptNextGet--;
        return { ...rec, blob: new Blob([new Uint8Array(rec.bytes)]) };   // right size, wrong bytes
      }
      return rec || null;
    }),
    put: vi.fn(async (rec) => { map.set(rec.id, rec); }),
    delete: vi.fn(async (id) => { map.delete(id); }),
    stagedId: (id) => id + '.new',
    dropStaged: vi.fn(async () => { for (const k of [...map.keys()]) if (k.endsWith('.new')) map.delete(k); }),
  };
}

/** A library bridge recording the kept list. */
function fakeLibrary(kept = []) {
  return {
    kept: kept.slice(),
    songKept() { return this.kept.slice(); },
    setSongsKept: vi.fn(function (ids, on) {
      const rest = this.kept.filter((x) => ids.indexOf(x) < 0);
      this.kept = on ? ids.concat(rest) : rest;
    }),
  };
}

/** bytes of a song: n bytes of a pattern that differs per song. */
const bytes = (n, seed = 1) => { const u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = (i * seed) % 251; return u; };

let store;
let lib;
let fetchMock;
let estimate;
let persist;

async function load() {
  vi.resetModules();
  const m = await import('./song-keep.js');
  SongKeep = m.SongKeep;
  Songs = await import('./song-catalog.js');
  Songs.adoptSongCatalog(SONG_FIXTURE);
}

/** A small catalog-sized song answer (the fixture says b: 3,000,000; tests shrink b to keep memory small). */
function smallCatalog(b = 1000) {
  return { ...SONG_FIXTURE, songs: SONG_FIXTURE.songs.map((s) => ({ ...s, b })) };
}

beforeEach(async () => {
  store = fakeStore();
  lib = fakeLibrary();
  globalThis.OfflineSongsStore = store;
  globalThis.AudioLibraryStore = lib;
  fetchMock = vi.fn(async (url) => ({ ok: true, arrayBuffer: async () => bytes(1000, url.length).buffer }));
  globalThis.fetch = fetchMock;
  estimate = vi.fn(async () => ({ quota: 10e9, usage: 1e6 }));
  persist = vi.fn(async () => true);
  Object.defineProperty(window.navigator, 'storage', { configurable: true, value: { estimate, persist } });
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
  if (!globalThis.indexedDB) globalThis.indexedDB = {};
  localStorage.removeItem('vot-song-refresh-tried');
  localStorage.removeItem('vot-song-queue');
  await load();
  Songs.adoptSongCatalog(smallCatalog());
});

afterEach(() => {
  delete globalThis.OfflineSongsStore;
  delete globalThis.AudioLibraryStore;
  delete window.AndroidBridge;
  delete window.navigator.standalone;
  delete window.navigator.locks;
  vi.useRealTimers();
});

/** Resolve once nothing is on its way. */
async function settled() {
  await vi.waitFor(() => { expect(SongKeep.progressOf([A1, A2, B1]).busy).toBe(0); });
}

describe('song-keep on the web — the offline-songs store', () => {
  it('keeps a song: fetched once, the catalog size, hashed, stored, read back, listed for the backup', async () => {
    const res = await SongKeep.keep([A1], 'song:fam-a');
    expect(res).toEqual({ ok: true, text: '' });
    await settled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(SONG_URL(1, A1));
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    const rec = store.map.get(A1);
    expect(rec.bytes).toBe(1000);
    expect(rec.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(rec.blob.size).toBe(1000);
    expect(SongKeep.isKept(A1)).toBe(true);
    expect(SongKeep.statusOf(A1)).toBe('kept');
    expect(lib.kept).toEqual([A1]);
    expect(persist).toHaveBeenCalledTimes(1);   // the first keep asks for persistent storage
    expect(SongKeep.progressOf([A1, A2])).toMatchObject({ total: 2, kept: 1, busy: 0, bytes: 2000, needBytes: 1000 });
  });

  it('twice the wrong size: not kept, failed, nothing stored, nothing listed', async () => {
    fetchMock.mockImplementation(async () => ({ ok: true, arrayBuffer: async () => bytes(998).buffer }));
    await SongKeep.keep([A1]);
    await settled();
    expect(SongKeep.isKept(A1)).toBe(false);
    expect(SongKeep.statusOf(A1)).toBe('failed');
    expect(store.map.has(A1)).toBe(false);
    expect(store.put).not.toHaveBeenCalled();   // a wrong size is never written, not even for a moment
    expect(lib.kept).toEqual([]);
  });

  /* Sweep W64 (2026-10-13): the abort covered only the fetch, so a song cancelled or removed while it was hashed,
     stored or read back came back as kept (and on the backup's list); a remove during the store fetched it again. */
  describe('cancelled or removed while it is being stored (sweep W64)', () => {
    let releasePut;
    beforeEach(() => {
      releasePut = null;
      store.put = vi.fn((rec) => new Promise((r) => { releasePut = () => { store.map.set(rec.id, rec); r(); }; }));
    });
    const storing = () => vi.waitFor(() => expect(releasePut).toBeTypeOf('function'));

    it('Cancel: not kept, nothing stored, not listed, not failed', async () => {
      await SongKeep.keep([A1]);
      await storing();
      SongKeep.cancel([A1]);
      releasePut();
      await settled();
      expect(SongKeep.isKept(A1)).toBe(false);
      expect(store.map.has(A1)).toBe(false);
      expect(lib.kept).toEqual([]);
      expect(SongKeep.statusOf(A1)).toBe('none');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    // W64 refuter round 2: a keep still checking for room (before its song is queued) was out of every list a
    // Cancel or Remove all reads, so the song started after them and came back kept.
    it.each([
      ['Remove all', () => SongKeep.removeAll()],
      ['Cancel', () => SongKeep.cancel([A1])],
      ['remove', () => SongKeep.remove([A1])],
    ])('%s while Keep is still checking for room: nothing starts', async (_label, stop) => {
      let roomIn = null;
      estimate.mockImplementation(() => new Promise((r) => { roomIn = () => r({ quota: 10e9, usage: 1e6 }); }));
      const asked = SongKeep.keep([A1]);
      await vi.waitFor(() => expect(roomIn).toBeTypeOf('function'));
      await stop();
      roomIn();
      await asked;
      await settled();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(store.map.has(A1)).toBe(false);
      expect(lib.kept).toEqual([]);
      expect(SongKeep.statusOf(A1)).toBe('none');
    });
  });

  it('a restore brings the list without the bytes: missing() names what to download again', async () => {
    lib.kept = [A1, A2, 'ddddddddddd1'];   // d1 has no shard: never offered
    await SongKeep.ready();
    expect(SongKeep.missing()).toEqual([A1, A2]);
    expect(SongKeep.bytesOf(SongKeep.missing())).toBe(2000);
    await SongKeep.keep(SongKeep.missing(), 'restore');
    await settled();
    expect(SongKeep.missing()).toEqual([]);
  });

  it('what is kept survives a restart: read back from the store', async () => {
    await SongKeep.keep([A1]);
    await settled();
    await load();
    Songs.adoptSongCatalog(smallCatalog());
    await SongKeep.ready();
    expect(SongKeep.isKept(A1)).toBe(true);
  });
});

describe('song-keep in the phone app — the native store', () => {
  let native;
  function bridge() {
    native = { items: [], freeBytes: 5e9, queued: [], active: null };
    const b = {
      offlineAudioState: vi.fn(() => JSON.stringify({
        items: native.items, totalBytes: native.items.reduce((n, i) => n + i.bytes, 0), freeBytes: native.freeBytes,
        active: native.active, queued: native.queued,
      })),
      offlineAudioSave: vi.fn(),
      offlineAudioRemove: vi.fn(),
      offlineAudioCancel: vi.fn(),
      offlineAudioSizes: vi.fn(),
    };
    window.AndroidBridge = b;
    return b;
  }
  const send = (o) => window.__votOfflineAudio(JSON.stringify(o));

  it('hands the songs to the phone under their own URLs, and lists what lands', async () => {
    const b = bridge();
    await load();
    Songs.adoptSongCatalog(smallCatalog());
    await SongKeep.keep([A1, A2], 'k');
    const sent = JSON.parse(b.offlineAudioSave.mock.calls[0][0]);
    expect(sent.map((i) => i.url)).toEqual([SONG_URL(1, A1), SONG_URL(1, A2)]);
    expect(sent[0]).toMatchObject({ key: 'song:' + A1 });
    expect(SongKeep.statusOf(A1)).toBe('queued');
    native.items = [{ url: SONG_URL(1, A1), key: 'song:' + A1, title: 't', bytes: 1000, savedAt: 5 }];
    send({ type: 'done', url: SONG_URL(1, A1), bytes: 1000 });
    expect(SongKeep.isKept(A1)).toBe(true);
    expect(lib.kept).toEqual([A1]);
    expect(fetchMock).not.toHaveBeenCalled();   // the page never fetches in the app
  });
});

/* ra6 (Corbin 2026-10-14, brief design-10): Download only on Wi-Fi holds a keep while the phone is on mobile data. */
describe('song-keep on the web — Download only on Wi-Fi (ra6)', () => {
  let gate;
  let conn;
  beforeEach(async () => {
    gate = await import('./download-gate.js');   // the instance song-keep.js imported (load() reset the modules)
    conn = new EventTarget();
    conn.type = 'cellular';
    conn.move = (t) => { conn.type = t; conn.dispatchEvent(new Event('change')); };
    Object.defineProperty(window.navigator, 'connection', { configurable: true, value: conn });
  });
  afterEach(() => {
    gate._resetDownloadGate();
    delete window.navigator.connection;
  });

  it('on mobile data a keep waits and says so, then goes on by itself on Wi-Fi', async () => {
    gate.setWifiOnly(true);
    await SongKeep.keep([A1]);
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(SongKeep.statusOf(A1)).toBe('queued');
    expect(SongKeep.waiting()).toBe(true);
    conn.move('wifi');
    await settled();
    expect(SongKeep.isKept(A1)).toBe(true);
    expect(SongKeep.waiting()).toBe(false);
  });
});

/* votreader-tests-7 item 4: the edges the first suites did not reach — sizes in
   words, refusals, bad input, a store that fails, and the phone's own edges. */
describe('song-keep — the edges: sizes, refusals and bad input', () => {
  // lw-data-10: the browser's estimate let the keep start (a real full disk, driven in headless Chrome: the estimate
  // said 10 GB free), the disk refused the put, and the row went back to its Keep button with not a word. The rest of
  // a batch was then fetched whole, song by song, only to be refused the same way.
  it('a full disk refused mid-batch: the rest are not fetched, and the button that asked says why', async () => {
    const e = new Error('full');
    e.name = 'QuotaExceededError';
    store.put = vi.fn(async () => { throw e; });
    await SongKeep.keep([A1, A2, B1], 'song:fam-a');
    await settled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(SongKeep.noteFor('song:fam-a')).toMatch(/room.*3 songs/i);
    expect(SongKeep.statusOf(A1)).toBe('failed');
    expect(SongKeep.statusOf(A2)).toBe('none');
    expect(store.map.size).toBe(0);
    // Room again: the next keep clears the note and keeps them.
    store.put = vi.fn(async (rec) => { store.map.set(rec.id, rec); });
    await SongKeep.keep([A1, A2, B1], 'song:fam-a');
    expect(SongKeep.noteFor('song:fam-a')).toBe('');
    await settled();
    expect(SongKeep.keptIds().sort()).toEqual([A1, A2, B1].sort());
  });
});

/* songs-sort slice 2: a kept playlist with "Download new songs too" keeps the songs that join it after it was
   kept (first seen on a later day), when the catalog brings them; with the switch off nothing is fetched unasked. */
describe('song-keep — kept playlists that grow', () => {
  const grown = () => ({ ...smallCatalog(), songs: smallCatalog().songs.map((s) => (s.id === A2 ? { ...s, fs: '2026-12-01' } : s)) });
  const sets = (rows) => { lib.songSets = () => rows.map((r) => ({ ...r })); };

  it('keeps only the set\'s songs first seen after it was kept, and only with grow on', async () => {
    sets([{ k: 'words', all: true, grow: false, at: Date.parse('2026-11-28T10:00:00Z') }]);
    Songs.adoptSongCatalog(grown());
    expect(SongKeep.keepGrowingSets()).toBe(0);
    sets([{ k: 'words', all: true, grow: true, at: Date.parse('2026-11-28T10:00:00Z') }]);
    expect(SongKeep.keepGrowingSets()).toBe(1);
    await vi.waitFor(() => { expect(SongKeep.isKept(A2)).toBe(true); });
    expect(SongKeep.isKept(A1)).toBe(false);
    expect(SongKeep.keepGrowingSets()).toBe(0);    // kept already: nothing new
  });
});

// lw-data-24.6 (audio review LOW 6): a song body that stopped without an error held the keep for good ("Keeping…" with
// no end, the queue stuck behind it). The recordings queue has a 30 s stall abort; songs now have one too.
describe('song-keep on the web: a download that stalls', () => {
  /** A body that sends `n` bytes and then nothing, never ending (until cancelled). */
  const stallingBody = (n) => new ReadableStream({ start(c) { c.enqueue(bytes(n)); } });

  it('a body that stops is given up after the stall time, tried once more, failed, and the queue goes on', async () => {
    SongKeep._setStall(60);
    let calls = 0;
    fetchMock.mockImplementation(async (url) => {
      if (String(url).includes(A1)) { calls++; return { ok: true, body: stallingBody(400), arrayBuffer: async () => { throw new Error('read the body'); } }; }
      return { ok: true, arrayBuffer: async () => bytes(1000, url.length).buffer };
    });
    await SongKeep.keep([A1, A2]);
    await vi.waitFor(() => expect(SongKeep.isKept(A2)).toBe(true), { timeout: 3000 });
    expect(calls).toBe(2);
    expect(SongKeep.statusOf(A1)).toBe('failed');
    expect(store.map.has(A1)).toBe(false);
  });
});

// A moment in a tunnel failed every song still to come at once, a whole night's download; now they wait for the line.
describe('song-keep on the web: the line goes in the middle', () => {
  it('the songs still to come wait, say so, and go on when it is back', async () => {
    let online = true;
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
    fetchMock.mockImplementation(async (url) => {
      if (String(url).includes(A2)) online = false;
      if (!online) throw new TypeError('Failed to fetch');
      return { ok: true, arrayBuffer: async () => bytes(1000, url.length).buffer };
    });
    await SongKeep.keep([A1, A2, B1], 'k');
    await vi.waitFor(() => expect(SongKeep.lineLost()).toBe(true));
    expect(SongKeep.progressOf([A1, A2, B1])).toMatchObject({ kept: 1, busy: 2, failed: 0 });
    expect(SongKeep.noteFor('k')).toBe('');
    fetchMock.mockImplementation(async (url) => ({ ok: true, arrayBuffer: async () => bytes(1000, url.length).buffer }));
    online = true;
    window.dispatchEvent(new Event('online'));
    await settled();
    expect(SongKeep.keptIds().sort()).toEqual([A1, A2, B1].sort());
    expect(SongKeep.lineLost()).toBe(false);
  });
});

// An update reloads the page, a phone ends it: of 8.6 GB what was still to come was gone without a word.
describe('song-keep on the web: the app is closed in the middle', () => {
  it('the songs still to come go on at the next start, a cancelled one does not', async () => {
    let close = () => {}, last = Promise.resolve();
    const request = (/** @type {string} */ _name, /** @type {() => Promise<void>} */ hold) => { const turn = last.then(hold); last = Promise.race([turn, new Promise((ok) => { close = ok; })]); return turn; };
    Object.defineProperty(window.navigator, 'locks', { configurable: true, value: { request } });
    const here = async (/** @type {string} */ url) => ({ ok: true, arrayBuffer: async () => bytes(1000, url.length).buffer });
    fetchMock.mockImplementation((url) => (String(url).includes(A1) ? here(url) : new Promise(() => {})));
    await SongKeep.keep([A1, A2, B1], 'k');
    await vi.waitFor(() => expect(SongKeep.keptIds()).toEqual([A1]));
    SongKeep.cancel([B1]);
    let answer = () => {};
    const answered = new Promise((ok) => { answer = ok; });
    fetchMock.mockImplementation((url) => answered.then(() => here(url)));
    close();
    await load();
    Songs.adoptSongCatalog(smallCatalog());
    await vi.waitFor(() => expect(SongKeep.progressOf(SongKeep.batch())).toMatchObject({ total: 2, kept: 1, busy: 1 }));
    answer();
    await vi.waitFor(() => expect(SongKeep.keptIds().sort()).toEqual([A1, A2].sort()));
    await vi.waitFor(() => expect(localStorage.getItem('vot-song-queue')).toBe(null));
  });
});

// lw-data-24.9 (audio review LOW 9): a kept song on the web never noticed the file was uploaded again (re-tagged: a
// new size in the catalog). The phone app removes and fetches it again; the web now fetches it again quietly, and the
// old copy stays and plays until the new one is stored and checked.
describe('song-keep on the web: a kept song whose file changed', () => {
  const seed = (id, n) => {
    store.map.set(id, { id, blob: new Blob([bytes(n)]), bytes: n, sha256: '', keptAt: 1 });
    lib.kept.push(id);
  };
  const songGets = (id) => fetchMock.mock.calls.filter((c) => String(c[0]).includes(id)).length;

  it('a kept copy at another size than the catalog is fetched again; it stays kept all along, the list untouched', async () => {
    seed(A1, 900);
    let release;
    fetchMock.mockImplementation((url) => new Promise((r) => { release = () => r({ ok: true, arrayBuffer: async () => bytes(1000, url.length).buffer }); }));
    await new Promise((r) => setTimeout(r, 10));   // the catalog is in before the kept list is read
    await SongKeep.ready();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    expect(SongKeep.statusOf(A1)).toBe('kept');   // the old copy plays meanwhile
    expect(store.map.get(A1).bytes).toBe(900);
    release();
    await vi.waitFor(() => expect(store.map.get(A1).bytes).toBe(1000));
    expect(SongKeep.isKept(A1)).toBe(true);
    expect(SongKeep.bytesOf([A1])).toBe(1000);
    expect(lib.setSongsKept).not.toHaveBeenCalled();
    await vi.waitFor(() => expect([...store.map.keys()]).toEqual([A1]));   // the checked copy is not left beside it (lw-data-24b)
  });

  it('one that fails keeps the old copy, is not failed, and is not fetched again before the next start', async () => {
    seed(A1, 900);
    fetchMock.mockImplementation(async () => ({ ok: false, status: 500 }));
    await SongKeep.ready();
    await vi.waitFor(() => expect(songGets(A1)).toBe(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(store.map.get(A1).bytes).toBe(900);
    expect(SongKeep.statusOf(A1)).toBe('kept');
    expect(SongKeep.noteFor('')).toBeFalsy();
    Songs.adoptSongCatalog(smallCatalog());   // the catalog checked again
    await new Promise((r) => setTimeout(r, 20));
    expect(songGets(A1)).toBe(1);
  });
});
