// @ts-nocheck
/* song-catalog — Songs of the Letters: the trust pattern, the catalog's
   adoption rules, the lookups, and THE queue order (seeded shuffle, one
   version per family). Contract: D:/Swarm/calls/ai-music/catalog-schema.md. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { isVotAudioUrl, normalizeAudioTrack, isSongKey, songIdOfKey } from './audio-track.js';
import {
  SONGS_HOST,
  adoptSongCatalog,
  areTakes,
  loadSongCatalog,
  familiesFor,
  familyById,
  featuredOf,
  normalizeSongCatalog,
  seededShuffle,
  songAlbumLabel,
  songAssetUrl,
  songById,
  songQueue,
  songsForLetter,
  takesOf,
  songThumbUrl,
  songTrack,
  versionsOf,
  SongCatalog,
  _resetSongCatalogForTests,
} from './song-catalog.js';
import { SONG_FIXTURE, TAKES_FIXTURE, VERBATIM_FIXTURE, bigSongCatalog } from './song-catalog.fixture.js';

beforeEach(() => {
  _resetSongCatalogForTests();
});

describe('a song named with nothing but marks (the catalog of 12-21 named a family ”)', () => {
  it('is an untitled song, and a name in any script or an emoji is kept', () => {
    const [one, two, three] = SONG_FIXTURE.songs, [fam] = SONG_FIXTURE.families;
    const cat = normalizeSongCatalog({ ...SONG_FIXTURE, songs: [{ ...one, t: '” ' }, { ...two, t: 'שלום' }, { ...three, t: '🔥' }], families: [{ ...fam, t: '”' }] });
    expect(cat.songs.map((s) => s.t)).toEqual(['Untitled song', 'שלום', '🔥']);
    expect(cat.famById.get(fam.id).t).toBe('Untitled song');
  });
});

describe('the song trust boundary — ONE exact pattern, not a prefix', () => {
  const ok = 'https://votreader.github.io/songs-3/3fa9c1d2e4b5.mp3';

  it('accepts exactly a shard mp3 named by a 12-hex id', () => {
    expect(isVotAudioUrl(ok)).toBe(true);
    expect(isVotAudioUrl('https://votreader.github.io/songs-12/000000000000.mp3')).toBe(true);
  });

  it('rejects every near miss', () => {
    for (const bad of [
      'http://votreader.github.io/songs-3/3fa9c1d2e4b5.mp3',               // not https
      'https://votreader.github.io/songs/3fa9c1d2e4b5.mp3',                // the catalog site, not a shard
      'https://votreader.github.io/songs-/3fa9c1d2e4b5.mp3',               // no shard number
      'https://votreader.github.io/songs-3/3FA9C1D2E4B5.mp3',              // upper-case hex is not an id
      'https://votreader.github.io/songs-3/3fa9c1d2e4b.mp3',               // 11 hex
      'https://votreader.github.io/songs-3/3fa9c1d2e4b55.mp3',             // 13 hex
      'https://votreader.github.io/songs-3/3fa9c1d2e4b5.mp3?x=1',          // query
      'https://votreader.github.io/songs-3/3fa9c1d2e4b5.mp3#t',            // fragment
      'https://votreader.github.io/songs-3/../app/3fa9c1d2e4b5.mp3',       // traversal
      'https://votreader.github.io/songs-3/3fa9c1d2e4b5.mp3/../../x.mp3',  // a "prefix" with a tail
      'https://votreader.github.io/songs-3/sub/3fa9c1d2e4b5.mp3',          // a sub-folder
      'https://votreader.github.io/songs-3/3fa9c1d2e4b5.ogg',              // not an mp3
      'https://votreader.github.io.evil.test/songs-3/3fa9c1d2e4b5.mp3',    // look-alike host
      'https://evil.test/https://votreader.github.io/songs-3/3fa9c1d2e4b5.mp3',
      // The Releases fallback was dropped when Pages was chosen (2026-09-24).
      'https://github.com/VOTReader/votreader-songs/releases/download/songs-v1/3fa9c1d2e4b5.mp3',
    ]) {
      expect(isVotAudioUrl(bad), bad).toBe(false);
    }
  });

  it('a stored track with a song URL outside the pattern normalizes to nothing', () => {
    expect(normalizeAudioTrack({ key: 'song:3fa9c1d2e4b5', title: 'x', url: ok })).toMatchObject({ url: ok });
    expect(normalizeAudioTrack({ key: 'song:3fa9c1d2e4b5', title: 'x', url: ok + '?x' })).toBe(null);
  });

  it('a song URL can never carry a letter’s key: the key is derived from the URL', () => {
    expect(normalizeAudioTrack({ key: 'wtlb1:come-love-awaits-you', title: 'x', url: ok }).key).toBe('song:3fa9c1d2e4b5');
    expect(normalizeAudioTrack({ key: null, title: 'x', url: ok }).key).toBe('song:3fa9c1d2e4b5');
  });

  it('song keys are `song:` plus a 12-hex id, nothing else', () => {
    expect(isSongKey('song:3fa9c1d2e4b5')).toBe(true);
    expect(songIdOfKey('song:3fa9c1d2e4b5')).toBe('3fa9c1d2e4b5');
    for (const bad of ['song:', 'song:3FA9C1D2E4B5', 'songs:3fa9c1d2e4b5', 'wtlb1:3fa9c1d2e4b5', null, 42]) {
      expect(isSongKey(bad)).toBe(false);
      expect(songIdOfKey(bad)).toBe('');
    }
  });

  it('songAssetUrl builds the shard URL from { id, sh } and refuses anything else', () => {
    expect(SONGS_HOST.catalogUrl).toBe('https://votreader.github.io/songs/catalog.json');
    expect(songAssetUrl({ id: '3fa9c1d2e4b5', sh: 3 })).toBe(ok);
    expect(songAssetUrl({ id: '3fa9c1d2e4b5', sh: 0 })).toBe('');
    expect(songAssetUrl({ id: '3fa9c1d2e4b5', sh: 1.5 })).toBe('');
    expect(songAssetUrl({ id: '../x', sh: 1 })).toBe('');
    expect(songThumbUrl({ id: '3fa9c1d2e4b5' })).toBe('https://votreader.github.io/songs/thumbs/512/3fa9c1d2e4b5.webp');
    expect(songThumbUrl({ id: '3fa9c1d2e4b5' }, 256)).toBe('https://votreader.github.io/songs/thumbs/256/3fa9c1d2e4b5.webp');
    expect(songThumbUrl({ id: 'nope' })).toBe('');
  });
});

describe('adopting a catalog', () => {
  it('adopts schema 1 and notifies subscribers', () => {
    let calls = 0;
    const was = SongCatalog.getVersion();
    SongCatalog.subscribe(() => { calls++; });
    expect(SongCatalog.loaded).toBe(false);
    expect(adoptSongCatalog(SONG_FIXTURE)).toBe(true);
    expect(SongCatalog.loaded).toBe(true);
    expect(SongCatalog.catalogVersion()).toBe('2026-09-24.6');
    expect(calls).toBe(1);
    expect(SongCatalog.getVersion()).toBe(was + 1);
  });

  it('REFUSES an unknown schema major and keeps the copy it had', () => {
    adoptSongCatalog(SONG_FIXTURE);
    const before = SongCatalog.getVersion();
    expect(adoptSongCatalog({ ...SONG_FIXTURE, schema: 2, version: 'future' })).toBe(false);
    expect(adoptSongCatalog({ ...SONG_FIXTURE, schema: '2.0', version: 'future' })).toBe(false);
    expect(adoptSongCatalog({ ...SONG_FIXTURE, schema: undefined })).toBe(false);
    expect(SongCatalog.catalogVersion()).toBe('2026-09-24.6');
    expect(SongCatalog.getVersion()).toBe(before);
    // A minor bump within major 1 is still read.
    expect(normalizeSongCatalog({ ...SONG_FIXTURE, schema: '1.3' })).toBeTruthy();
    expect(normalizeSongCatalog({ ...SONG_FIXTURE, schema: 1.3 })).toBeTruthy();
  });

  it('refuses shapes that are not a catalog', () => {
    for (const bad of [null, [], 'x', { schema: 1 }, { schema: 1, songs: [] }, { schema: 1, songs: [{ id: 'nope' }] }]) {
      expect(adoptSongCatalog(bad)).toBe(false);
    }
    expect(SongCatalog.loaded).toBe(false);
  });
});

describe('lookups', () => {
  beforeEach(() => { adoptSongCatalog(SONG_FIXTURE); });

  it('songById resolves hidden rows too (a saved id must still resolve)', () => {
    expect(songById('aaaaaaaaaaa3')).toMatchObject({ hid: true, dup: 'aaaaaaaaaaa2' });
    expect(songById('ffffffffffff')).toBe(null);
  });

  it('versions: featured first, hidden excluded', () => {
    const fam = familyById('fam-a');
    expect(versionsOf(fam).map((s) => s.id)).toEqual(['aaaaaaaaaaa1', 'aaaaaaaaaaa2']);
    expect(featuredOf(fam).id).toBe('aaaaaaaaaaa1');
    // fam-c features c2 although c1 comes first in the file.
    expect(versionsOf(familyById('fam-c')).map((s) => s.id)).toEqual(['ccccccccccc2', 'ccccccccccc1']);
  });

  it('familiesFor filters by collection, style, words and family', () => {
    expect(familiesFor({}).map((f) => f.id)).toEqual(['fam-a', 'fam-b', 'fam-c']);
    expect(familiesFor({ col: 'inspired' }).map((f) => f.id)).toEqual(['fam-b']);
    expect(familiesFor({ style: 'worship' }).map((f) => f.id)).toEqual(['fam-b', 'fam-c']);
    expect(familiesFor({ style: 'spoken' }).map((f) => f.id)).toEqual(['fam-b']);   // a delivery chip
    expect(familiesFor({ q: 'HMARIE' }).map((f) => f.id)).toEqual(['fam-a']);
    expect(familiesFor({ family: 'fam-c' }).map((f) => f.id)).toEqual(['fam-c']);
    expect(familiesFor({ bogus: 'x' }).map((f) => f.id)).toEqual(['fam-a', 'fam-b', 'fam-c']);
  });

  it('songsForLetter shows medium and high confidence only — low is never shown', () => {
    expect(songsForLetter('wtlb1:come-love-awaits-you').map((s) => s.id)).toEqual(['aaaaaaaaaaa1', 'aaaaaaaaaaa2']);
    // ccccccccccc1 names one:the-letter at LOW confidence; only c2 (medium) shows.
    expect(songsForLetter('one:the-letter').map((s) => s.id)).toEqual(['ccccccccccc2']);
    expect(songsForLetter('two:none')).toEqual([]);
  });

  it('album labels: the letter collection, or the shelf name', () => {
    globalThis.COL_BY_KEY = new Map([['wtlb1', { label: 'Words To Live By: Part One' }]]);
    try {
      expect(songAlbumLabel(songById('aaaaaaaaaaa1'))).toBe('Words To Live By: Part One');
      expect(songAlbumLabel(songById('bbbbbbbbbbb1'))).toBe('Inspired by the Letters');
      expect(songAlbumLabel(songById('ccccccccccc1'))).toBe('Songs of the Letters');   // 'one' not in this registry
    } finally { delete globalThis.COL_BY_KEY; }
  });

  it('songTrack is a plain six-field Track under a song: key', () => {
    expect(songTrack(songById('aaaaaaaaaaa1'))).toEqual({
      key: 'song:aaaaaaaaaaa1', title: 'Come, Love Awaits You', sub: 'Songs of the Letters',
      url: 'https://votreader.github.io/songs-1/aaaaaaaaaaa1.mp3', readerCode: '', partLabel: 'Country · hmarie777',
    });
    expect(songTrack(songById('ddddddddddd1'))).toBe(null);   // sh 0: no playable URL
  });
});

describe('order — the seeded shuffle and songQueue', () => {
  it('seededShuffle is a permutation, reproducible by seed', () => {
    const list = Array.from({ length: 50 }, (_u, i) => i);
    const a = seededShuffle(list, 42);
    expect(a.slice().sort((x, y) => x - y)).toEqual(list);
    expect(seededShuffle(list, 42)).toEqual(a);
    expect(seededShuffle(list, 43)).not.toEqual(a);
    expect(list[0]).toBe(0);   // the input is untouched
  });

  it('shuffle plays ONE version of each song — the featured one, unless a filter needs another', () => {
    adoptSongCatalog(SONG_FIXTURE);
    const all = songQueue({ filter: {}, one: true, shuffle: true, seed: 7 }).map((s) => s.id).sort();
    // fam-c's two are not one song: c2 sings the letter, c1 only has its title.
    expect(all).toEqual(['aaaaaaaaaaa1', 'bbbbbbbbbbb1', 'ccccccccccc1', 'ccccccccccc2']);
    // Worship: fam-c's featured version is rock, so its worship take stands in.
    expect(songQueue({ filter: { style: 'worship' }, one: true, shuffle: true, seed: 7 }).map((s) => s.id).sort()).toEqual(['bbbbbbbbbbb1', 'ccccccccccc1']);
  });

  it('a 900-family shuffle holds 900 different songs', () => {
    adoptSongCatalog(bigSongCatalog(900));
    const order = songQueue({ filter: {}, one: true, shuffle: true, seed: 99 });
    expect(order).toHaveLength(900);
    expect(new Set(order.map((s) => s.f)).size).toBe(900);
  });

  it('songQueue: plain lists are forward-only from the start; shuffled ones open on it', () => {
    adoptSongCatalog(SONG_FIXTURE);
    expect(songQueue({ filter: {} }).map((s) => s.id))
      .toEqual(['aaaaaaaaaaa1', 'aaaaaaaaaaa2', 'bbbbbbbbbbb1', 'ccccccccccc2', 'ccccccccccc1']);
    expect(songQueue({ filter: {}, startKey: 'song:bbbbbbbbbbb1' }).map((s) => s.id))
      .toEqual(['bbbbbbbbbbb1', 'ccccccccccc2', 'ccccccccccc1']);
    // One version of each song: the chosen take fills its song's slot.
    const one = songQueue({ filter: {}, one: true, shuffle: true, seed: 3, startKey: 'song:aaaaaaaaaaa2' }).map((s) => s.id);
    expect(one[0]).toBe('aaaaaaaaaaa2');
    expect(one).not.toContain('aaaaaaaaaaa1');
    expect(one).toHaveLength(4);
    expect(songQueue({ filter: {}, one: true, startKey: 'song:ccccccccccc1' }).map((s) => s.id))
      .toEqual(['ccccccccccc1']);                     // plain: forward-only from its slot, the last
    // Shuffle REORDERS: the same five songs as the plain list, the chosen one first.
    const all = songQueue({ filter: {}, shuffle: true, seed: 3, startKey: 'song:aaaaaaaaaaa2' }).map((s) => s.id);
    expect(all[0]).toBe('aaaaaaaaaaa2');
    expect(all.slice().sort()).toEqual(['aaaaaaaaaaa1', 'aaaaaaaaaaa2', 'bbbbbbbbbbb1', 'ccccccccccc1', 'ccccccccccc2']);
    // Explicit ids keep their order; hidden and unknown ids drop out.
    expect(songQueue({ ids: ['ccccccccccc1', 'aaaaaaaaaaa3', 'ffffffffffff', 'bbbbbbbbbbb1'] }).map((s) => s.id))
      .toEqual(['ccccccccccc1', 'bbbbbbbbbbb1']);
  });
});

describe('the loader — network first, the last good copy kept (landing B)', () => {
  /** A fake IDBAdapter holding the last good copy in `meta`. */
  function fakeIdb(initial) {
    const map = new Map();
    if (initial) map.set('meta/songs-catalog', initial);
    return {
      map,
      get: vi.fn(async (store, key) => map.get(store + '/' + key)),
      put: vi.fn(async (store, key, value) => { map.set(store + '/' + key, value); }),
    };
  }
  const ok = (body) => Promise.resolve({ ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body });
  const v2 = { ...SONG_FIXTURE, version: '2026-09-25.6' };

  afterEach(() => {
    delete globalThis.IDBAdapter;
    delete globalThis.fetch;
    vi.useRealTimers();
  });

  it('fetches the published catalog URL, adopts it and keeps it as the last good copy', async () => {
    const idb = fakeIdb(SONG_FIXTURE);
    globalThis.IDBAdapter = idb;
    globalThis.fetch = vi.fn(() => ok(v2));
    let notified = 0;
    SongCatalog.subscribe(() => { notified++; });
    const p = loadSongCatalog();
    expect(notified).toBe(0);                                  // async-notify-only: nothing synchronous
    expect(await p).toBe(true);
    expect(globalThis.fetch.mock.calls[0][0]).toBe('https://votreader.github.io/songs/catalog.json');
    expect(globalThis.fetch.mock.calls[0][1]).toMatchObject({ cache: 'no-cache', credentials: 'omit' });
    expect(SongCatalog.catalogVersion()).toBe('2026-09-25.6');   // the network wins over the stored copy
    expect(idb.put).toHaveBeenCalledWith('meta', 'songs-catalog', v2);
    expect(await loadSongCatalog()).toBe(true);                 // once per launch: no second fetch
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('offline: the last good copy is adopted', async () => {
    globalThis.IDBAdapter = fakeIdb(SONG_FIXTURE);
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await loadSongCatalog()).toBe(true);
    expect(SongCatalog.loaded).toBe(true);
    expect(SongCatalog.error).toBe(false);
    expect(SongCatalog.catalogVersion()).toBe('2026-09-24.6');
    expect(songById('aaaaaaaaaaa1')).toBeTruthy();
  });

  it('a 404 or a non-JSON body also falls back to the last good copy', async () => {
    globalThis.IDBAdapter = fakeIdb(SONG_FIXTURE);
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: false, status: 404, json: async () => ({}) }));
    expect(await loadSongCatalog()).toBe(true);
    _resetSongCatalogForTests();
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, text: async () => '<html>portal</html>', json: async () => { throw new SyntaxError('bad'); } }));
    expect(await loadSongCatalog()).toBe(true);
    expect(SongCatalog.catalogVersion()).toBe('2026-09-24.6');
  });

  it('an unknown schema major from the network is REFUSED: the old copy stays, and is not overwritten', async () => {
    const idb = fakeIdb(SONG_FIXTURE);
    globalThis.IDBAdapter = idb;
    globalThis.fetch = vi.fn(() => ok({ ...SONG_FIXTURE, schema: 2, version: 'from-the-future' }));
    expect(await loadSongCatalog()).toBe(true);
    expect(SongCatalog.catalogVersion()).toBe('2026-09-24.6');
    expect(idb.put).not.toHaveBeenCalled();
    expect(idb.map.get('meta/songs-catalog')).toBe(SONG_FIXTURE);
  });

  it('nothing anywhere: not loaded, error set — and the next ask tries again', async () => {
    globalThis.IDBAdapter = fakeIdb(null);
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('offline')));
    expect(await loadSongCatalog()).toBe(false);
    expect(SongCatalog.loaded).toBe(false);
    expect(SongCatalog.error).toBe(true);
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    expect(await loadSongCatalog()).toBe(true);
    expect(SongCatalog.error).toBe(false);
  });

  it('a stored copy of an unknown schema is not adopted either', async () => {
    globalThis.IDBAdapter = fakeIdb({ ...SONG_FIXTURE, schema: 9 });
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('offline')));
    expect(await loadSongCatalog()).toBe(false);
  });
});

/* n3-06 (sweep 2): a takedown or a new song reached a reader only on a later
   cold launch, and never in an APK process left running for days (the loader
   fetched once per process). Now the catalog is checked again when the app
   comes back into view, when the link returns, or when a screen asks for it,
   at most once per SONG_CATALOG_RECHECK_MS. */
describe('the loader — re-checked when the reader comes back (n3-06)', () => {
  const ok = (body) => Promise.resolve({ ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body });
  const T0 = new Date('2026-09-25T12:00:00Z');
  const firstSong = SONG_FIXTURE.songs[0].id;
  /** The fixture with its first song taken down (the publisher's `hid` flag), stamped anew. */
  const takenDown = {
    ...SONG_FIXTURE,
    version: '2026-09-25.7',
    songs: SONG_FIXTURE.songs.map((s, i) => (i === 0 ? { ...s, hid: true } : s)),
  };
  let hidden = false;
  let made = false;
  function setHidden(v) {
    hidden = v;
    document.dispatchEvent(new Event('visibilitychange'));
  }
  const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(T0);
    hidden = false;
    // Under jsdom (the repo-root run) the real document and window; under node
    // (this folder's own config) bare event targets in their place.
    made = typeof document === 'undefined';
    if (made) {
      globalThis.document = new EventTarget();
      globalThis.window = new EventTarget();
    }
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    globalThis.IDBAdapter = { get: vi.fn(async () => null), put: vi.fn(async () => {}) };
  });
  afterEach(() => {
    delete globalThis.IDBAdapter;
    delete globalThis.fetch;
    _resetSongCatalogForTests();   // drops the listeners before the targets go
    delete document.visibilityState;   // jsdom's own getter (on the prototype) answers again
    if (made) {
      delete globalThis.document;
      delete globalThis.window;
    }
    vi.useRealTimers();
  });

  it('coming back after the interval fetches again and adopts a takedown', async () => {
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    expect(await loadSongCatalog()).toBe(true);
    expect(songById(firstSong).hid).toBe(false);
    globalThis.fetch = vi.fn(() => ok(takenDown));
    setHidden(true);
    vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
    setHidden(false);
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(SongCatalog.catalogVersion()).toBe('2026-09-25.7');
    expect(songById(firstSong).hid).toBe(true);
    expect(globalThis.IDBAdapter.put).toHaveBeenLastCalledWith('meta', 'songs-catalog', takenDown);
  });

  it('coming back within the interval does not fetch', async () => {
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    await loadSongCatalog();
    setHidden(true);
    vi.setSystemTime(new Date(T0.getTime() + 5 * 60 * 1000));
    setHidden(false);
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('the same bytes again: no redraw, no rewrite of the last good copy', async () => {
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    await loadSongCatalog();
    const v = SongCatalog.getVersion();
    const puts = globalThis.IDBAdapter.put.mock.calls.length;
    vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
    setHidden(true); setHidden(false);
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    expect(SongCatalog.getVersion()).toBe(v);
    expect(globalThis.IDBAdapter.put.mock.calls.length).toBe(puts);
  });

  it('a failed re-check keeps the catalog as it was (no error, no empty shelf), and tries again next time', async () => {
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    await loadSongCatalog();
    const v = SongCatalog.getVersion();
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('offline')));
    vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
    setHidden(true); setHidden(false);
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(SongCatalog.loaded).toBe(true);
    expect(SongCatalog.error).toBe(false);
    expect(SongCatalog.getVersion()).toBe(v);
    // The link comes back: the 'online' event re-checks without waiting another interval.
    globalThis.fetch = vi.fn(() => ok(takenDown));
    vi.setSystemTime(new Date(T0.getTime() + 32 * 60 * 1000));
    window.dispatchEvent(new Event('online'));
    await flush();
    expect(SongCatalog.catalogVersion()).toBe('2026-09-25.7');
  });

  it('a hidden page never fetches; a screen asking load() again after the interval re-checks in the background', async () => {
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    await loadSongCatalog();
    globalThis.fetch = vi.fn(() => ok(takenDown));
    vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
    setHidden(true);
    await flush();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    hidden = false;   // an APK left in the foreground: no visibility event at all
    expect(await loadSongCatalog()).toBe(true);   // answers at once from memory
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(SongCatalog.catalogVersion()).toBe('2026-09-25.7');
  });

  it("the service worker's marked copy is no fresh answer: the link coming back asks again at once", async () => {
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    await loadSongCatalog();
    // Offline PWA: the worker answers 200 with its copy, marked.
    const marked = { ok: true, status: 200, headers: new Headers({ 'X-VOT-Fallback': '1' }), text: async () => JSON.stringify(SONG_FIXTURE) };
    globalThis.fetch = vi.fn(() => Promise.resolve(marked));
    vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
    setHidden(true); setHidden(false);
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    globalThis.fetch = vi.fn(() => ok(takenDown));
    vi.setSystemTime(new Date(T0.getTime() + 31.5 * 60 * 1000));
    window.dispatchEvent(new Event('online'));
    await flush();
    expect(SongCatalog.catalogVersion()).toBe('2026-09-25.7');
  });

  it('after a check with no fresh answer, coming back a minute later asks again (no 30 min wait)', async () => {
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    await loadSongCatalog();
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('offline')));
    vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
    setHidden(true); setHidden(false);
    await flush();
    vi.setSystemTime(new Date(T0.getTime() + 31.5 * 60 * 1000));
    setHidden(true); setHidden(false);
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);   // under a minute: no storm
    globalThis.fetch = vi.fn(() => ok(takenDown));
    vi.setSystemTime(new Date(T0.getTime() + 32.1 * 60 * 1000));
    setHidden(true); setHidden(false);
    await flush();
    expect(SongCatalog.catalogVersion()).toBe('2026-09-25.7');
  });

  it('an OLDER catalog (a CDN edge, a stale copy) never replaces the one loaded: a takedown stays', async () => {
    globalThis.fetch = vi.fn(() => ok({ ...takenDown, generated: '2026-09-25T10:00:00-06:00' }));
    await loadSongCatalog();
    expect(songById(firstSong).hid).toBe(true);
    const puts = globalThis.IDBAdapter.put.mock.calls.length;
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));   // generated 2026-09-24T23:40:00-06:00
    vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
    setHidden(true); setHidden(false);
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(songById(firstSong).hid).toBe(true);
    expect(globalThis.IDBAdapter.put.mock.calls.length).toBe(puts);
  });

  it('a launch that found no catalog anywhere loads when the link comes back', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('offline')));
    expect(await loadSongCatalog()).toBe(false);
    expect(SongCatalog.error).toBe(true);
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    window.dispatchEvent(new Event('online'));
    await flush();
    expect(SongCatalog.loaded).toBe(true);
    expect(SongCatalog.error).toBe(false);
  });

  it('two triggers at once share one request', async () => {
    globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
    await loadSongCatalog();
    let release;
    globalThis.fetch = vi.fn(() => new Promise((r) => { release = r; }));
    vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
    setHidden(true); setHidden(false);
    window.dispatchEvent(new Event('online'));
    void loadSongCatalog();
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    release({ ok: true, status: 200, text: async () => JSON.stringify(takenDown) });
    await flush();
    expect(SongCatalog.catalogVersion()).toBe('2026-09-25.7');
  });
});

/* The verbatim gate (Corbin 2026-09-25; catalog-schema.md): "Hear it sung" is offered only for songs that sing the
   letter's or the scripture's own words. Golden rows copied from the live catalog 2026-09-25.1092.2. */
describe('song-catalog -- the verbatim gate', () => {
  beforeEach(() => { _resetSongCatalogForTests(); adoptSongCatalog(VERBATIM_FIXTURE); });
  afterEach(() => { _resetSongCatalogForTests(); });

  it('(golden) reads vb and vs: "Born Again" 0 / false; "Come, Love Awaits You" Country 0.99 / true', () => {
    expect(songById('620080f78d26')).toMatchObject({ t: 'Born Again', vb: 0, vs: false });
    expect(songById('179aabfb6748')).toMatchObject({ vb: 0.99, vs: true });
    expect(familyById('born-again')).toMatchObject({ vs: false, vfeat: '', nvs: 0 });
    expect(familyById('the-kingdom')).toMatchObject({ vs: true, vfeat: '00000000cab2', nvs: 1 });
    expect(SongCatalog.isVerbatimSong(songById('179aabfb6748'))).toBe(true);
    expect(SongCatalog.isVerbatimSong(songById('620080f78d26'))).toBe(false);
  });

  it('a row without vs (an older cached catalog) counts as false', () => {
    expect(songById('fffffffffff1')).toMatchObject({ vb: null, vs: false });
    expect(familyById('no-vs')).toMatchObject({ vs: false, vfeat: '' });
    expect(songsForLetter('one:old-letter', { verbatim: true })).toEqual([]);
    // a vs that is not literally true is not a pass
    adoptSongCatalog({ ...VERBATIM_FIXTURE, version: 'x', songs: VERBATIM_FIXTURE.songs.map((s) => (s.id === '620080f78d26' ? { ...s, vs: 'true', vb: 7 } : s)) });
    expect(songById('620080f78d26')).toMatchObject({ vs: false, vb: null });
  });

  it('verbatim songs are sung ones; a read-aloud comes only when it is asked for (Corbin 2026-12-23, Letter 63)', () => {
    const read = { ...VERBATIM_FIXTURE.songs[3], id: '00000000cab3', dl: 'spoken', dv: 'spoken-music' };
    adoptSongCatalog({ ...VERBATIM_FIXTURE, songs: VERBATIM_FIXTURE.songs.concat(read),
      families: VERBATIM_FIXTURE.families.map((f) => (f.id === 'the-kingdom' ? { ...f, vfeat: read.id } : f)) });
    const ids = (/** @type {any} */ opts) => songsForLetter('wtlb1:the-kingdom', opts).map((s) => s.id);
    expect(ids({ verbatim: true })).toEqual(['00000000cab2']);
    expect(ids({ verbatim: true, spoken: true })).toEqual(['00000000cab3']);
    expect(ids(undefined).sort()).toEqual(['00000000cab1', '00000000cab2', '00000000cab3']);
  });

  it('songsForLetter takes an explicit verbatim filter; without it every linked song still comes back', () => {
    expect(songsForLetter('three:born-again', { verbatim: true })).toEqual([]);
    expect(songsForLetter('three:born-again').map((s) => s.id)).toEqual(['620080f78d26']);
    expect(songsForLetter('wtlb1:come-love-awaits-you', { verbatim: true }).map((s) => s.id)).toEqual(['179aabfb6748']);
    // of one title the version in the letter's own words leads the interpretation the catalog features, and stands alone here
    expect(songsForLetter('wtlb1:the-kingdom').map((s) => s.id)).toEqual(['00000000cab2', '00000000cab1']);
    expect(songsForLetter('wtlb1:the-kingdom', { verbatim: true }).map((s) => s.id)).toEqual(['00000000cab2']);
  });

  it('the vfeat leads its family even when catalog order puts another verbatim version first', () => {
    adoptSongCatalog({ ...VERBATIM_FIXTURE, version: 'y',
      songs: VERBATIM_FIXTURE.songs.map((s) => (s.id === '00000000cab1' ? { ...s, vs: true, vb: 0.7 } : s)) });
    expect(songsForLetter('wtlb1:the-kingdom', { verbatim: true }).map((s) => s.id)).toEqual(['00000000cab2', '00000000cab1']);
  });
});

/* Corbin 2026-12-27: "I next-songed into more versions, but those versions weren't actually selectable on the letter itself
   but the app clearly knew about [them] cuz when I clicked the next song button they came up". */
describe('song-catalog -- the versions of a song', () => {
  const ids = (/** @type {any[]} */ list) => list.map((s) => s.id.slice(0, 3) + s.id.slice(-1)).join(' ');
  const of = (/** @type {string} */ id) => ids(takesOf(songById(id)));
  beforeEach(() => { _resetSongCatalogForTests(); adoptSongCatalog(TAKES_FIXTURE); });
  afterEach(() => { _resetSongCatalogForTests(); });

  it('all who sing one letter in its own words are versions of one song, whatever they called it: the whole letter first, then the larger part', () => {
    const all = 'ddd1 ccc1 bbb1 aaa1 aaa2';
    for (const id of ['aaa000000001', 'aaa000000002', 'bbb000000001', 'ccc000000001', 'ddd000000001']) expect(of(id)).toBe(all);
    expect(ids(songsForLetter('one:i-am', { verbatim: true }))).toBe(all);
    expect(areTakes(songById('aaa000000001'), songById('ddd000000001'))).toBe(true);
  });

  it('in Spanish, read aloud, partly its words, in other words, on another letter: each a song of its own', () => {
    for (const id of ['eee000000001', 'fff000000001', 'abc000000001', 'abd000000001', '200000000001']) {
      expect(of(id)).toBe(id.slice(0, 3) + '1');
      expect(areTakes(songById(id), songById('aaa000000001')), id).toBe(false);
    }
    expect(ids(songsForLetter('one:i-am', { verbatim: true, spoken: true }))).toBe('fff1');
  });

  it('the parts: half and more before the shorter ones, and these as the letter goes on, each person\'s together', () => {
    const pt = { aaa000000001: [30, 60], aaa000000002: [10, 5], bbb000000001: [20, 0], ccc000000001: [55, 40], ddd000000001: [90, 5] };
    adoptSongCatalog({ ...TAKES_FIXTURE, version: 'parts', songs: TAKES_FIXTURE.songs.map((s) => (pt[s.id] ? { ...s, cr: s.cr || 'Taylor', pt: pt[s.id] } : s)) });
    expect(of('aaa000000001')).toBe('ddd1 ccc1 bbb1 aaa2 aaa1');
  });

  it('with a name before without one, and words that can be followed before words that cannot', () => {
    const now = { aaa000000001: { lyr: 1 }, bbb000000001: { cr: null }, ddd000000001: { cr: 'Taylor', lyr: 1 }, ccc000000001: { lyr: 2 } };
    adoptSongCatalog({ ...TAKES_FIXTURE, version: 'names', songs: TAKES_FIXTURE.songs.map((s) => ({ ...s, pt: 0, ...now[s.id] })) });
    expect(of('aaa000000001'), 'the letter\'s own title, then that person\'s next').toBe('aaa2 aaa1 ccc1 ddd1 bbb1');
    expect(ids(versionsOf(familyById('i-am')))).toBe('aaa2 aaa1 abd1');
  });

  it('a recording that came without words does not lead as if it sang the whole letter: nobody knows how much it sings', () => {
    adoptSongCatalog({ ...TAKES_FIXTURE, version: 'mute', songs: TAKES_FIXTURE.songs.map((s) => ({ ...s, ...(s.id === 'ddd000000001' ? { lyr: 0 } : s.id === 'ccc000000001' ? { pt: [20, 0] } : { pt: 0 }) })) });
    expect(of('aaa000000001')).toBe('aaa1 aaa2 bbb1 ccc1 ddd1');
  });

  it('a hidden one that somebody kept or was sent has the others beside it; nothing has none', () => {
    adoptSongCatalog({ ...TAKES_FIXTURE, version: 'hid', songs: TAKES_FIXTURE.songs.map((s) => (s.id === 'aaa000000002' ? { ...s, hid: true, dup: 'aaa000000001' } : s)) });
    expect(of('aaa000000002')).toBe('aaa2 ddd1 ccc1 bbb1 aaa1');
    expect(of('aaa000000001')).toBe('ddd1 ccc1 bbb1 aaa1');
    expect(takesOf(null)).toEqual([]);
    expect(areTakes(null, songById('aaa000000001'))).toBe(false);
  });

  it('in every list one letter\'s songs stand together and in that order, the whole letter first, whatever their names', () => {
    expect(ids(SongCatalog.songsForKey('only', false))).toBe('ddd1 ccc1 bbb1 aaa1 aaa2 eee1 fff1 2001');
    expect(ids(SongCatalog.songsForKey('col:one', false)), 'a song of that title about the letter comes after all that sing it').toBe('ddd1 ccc1 bbb1 aaa1 aaa2 eee1 fff1 abc1 abd1');
    expect(SongCatalog.rankFamilies(['i-am', 'i-am-the-amen', 'you-are', 'and-he'].map(familyById)).map((f) => f.id), 'what a search finds').toEqual(['and-he', 'i-am-the-amen', 'i-am', 'you-are']);
  });

  it('a queue of one song each keeps the version chosen in a song\'s place, by any title; never another song', () => {
    const at = (/** @type {any} */ swaps) => ids(songQueue({ filter: { col: 'one' }, one: true, swaps }));
    expect(at(null)).toBe('aaa1 abd1 bbb1 abc1 ccc1 ddd1 eee1 fff1');
    expect(at({ aaa000000001: 'ccc000000001', ccc000000001: 'aaa000000001' })).toBe('ccc1 abd1 bbb1 abc1 aaa1 ddd1 eee1 fff1');
    expect(at({ aaa000000001: 'abd000000001' }), 'its title in other words is a song of its own, and heard once').toBe('aaa1 abd1 bbb1 abc1 ccc1 ddd1 eee1 fff1');
    expect(at({ aaa000000001: 'abc000000001' })).toBe('aaa1 abd1 bbb1 abc1 ccc1 ddd1 eee1 fff1');
  });
});
