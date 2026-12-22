/* AudioLibraryStore — Listening Library metadata and import hardening. */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AudioLibraryStore,
  MAX_RECENT_AUDIO_TRACKS,
  MAX_KEPT_SONGS,
  MAX_RECENT_SONGS,
  MAX_SAVED_AUDIO_TRACKS,
  MAX_SAVED_SONGS,
  normalizeAudioLibrary,
} from './audio-library-store.js';
import { AUDIO_RELEASE_PREFIX } from '../utils/audio-track.js';
import { IDBAdapter } from './idb-adapter.js';

/** @param {number} id */
function track(id) {
  return {
    key: 'one:letter-' + id,
    title: 'Letter ' + id,
    sub: 'Volume One',
    url: AUDIO_RELEASE_PREFIX + 'track_' + id + '.mp3',
    readerCode: 'B',
    partLabel: null,
  };
}

beforeEach(() => {
  localStorage.clear();
  AudioLibraryStore._resetForTests({ forceLoaded: true });
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-08-08T12:00:00Z'));
});

// h1104-16: the store merges across tabs, so each save re-reads IndexedDB under the store's lock, and
// fake-indexeddb answers on the faked timers. Let a case's saves finish before the real clock returns,
// or the next case's save waits forever behind a lock nothing will release.
afterEach(async () => { if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(100); vi.useRealTimers(); });

describe('AudioLibraryStore — normalized metadata', () => {
  it('starts with a conservative empty library and normal playback speed', () => {
    expect(AudioLibraryStore.get()).toEqual({ v: 1, saved: [], recent: [], rate: 1, plays: 0, completions: 0, songSaved: [], songRecent: [], songKept: [], songSets: [], places: {} });
  });

  /* 12-22: a volume's Listen page goes on where the listening in it has come to. */
  it('each volume keeps its own place, and says once that it was heard to its end', () => {
    const inVol = (vol, n) => ({ ...track(n), key: vol + ':letter-' + n });
    AudioLibraryStore.recordPlayed(inVol('one', 1));
    AudioLibraryStore.recordPlace(inVol('one', 2), null);
    AudioLibraryStore.recordPlayed(inVol('two', 9));
    expect(AudioLibraryStore.place('one')).toMatchObject({ key: 'one:letter-2', url: track(2).url, heard: false });
    expect(AudioLibraryStore.place('two')).toMatchObject({ key: 'two:letter-9' });
    expect(AudioLibraryStore.place('three')).toBeNull();
    AudioLibraryStore.recordHeard(inVol('one', 1));   // left long ago: not the place
    expect(AudioLibraryStore.place('one').heard).toBe(false);
    AudioLibraryStore.recordHeard(inVol('one', 2));
    expect(AudioLibraryStore.place('one').heard).toBe(true);
    AudioLibraryStore.recordPlace(inVol('one', 2), null);   // played again
    expect(AudioLibraryStore.place('one').heard).toBe(false);
    AudioLibraryStore.clearRecent();
    expect(AudioLibraryStore.place('one'), 'the list is cleared, not where the listener is').toMatchObject({ key: 'one:letter-2' });
  });

  it('a library from before places were kept answers from its shelf, the newest row of the volume', () => {
    const row = (vol, n, playedAt) => ({ ...track(n), key: vol + ':letter-' + n, savedAt: 0, playedAt });
    AudioLibraryStore.replaceAll({ v: 1, saved: [], recent: [row('one', 1, 10), row('two', 5, 30), row('one', 3, 20)], rate: 1 });
    expect(AudioLibraryStore.place('one')).toMatchObject({ key: 'one:letter-3', at: 20, heard: false });
  });

  it('an imported place must be a recording of the volume it is filed under', () => {
    const good = { ...track(1), key: 'one:letter-1', at: 5, heard: true };
    const places = normalizeAudioLibrary({ places: { one: good, two: good, three: { key: 'three:x', url: 'https://example.test/x.mp3' }, four: 7 } }).places;
    expect(Object.keys(places)).toEqual(['one']);
    expect(places.one).toMatchObject({ at: 5, heard: true });
    expect(normalizeAudioLibrary({ places: [good] }).places).toEqual({});
  });

  it('recordPlace puts where a run has come to on top, in place of the row it leaves', () => {
    AudioLibraryStore.recordPlayed(track(1));
    AudioLibraryStore.recordPlace(track(2), null);
    AudioLibraryStore.recordPlace(track(3), track(2).url);
    expect(AudioLibraryStore.recent().map((t) => t.url)).toEqual([track(3).url, track(1).url]);
    expect(AudioLibraryStore.getPlays()).toBe(0);   // a place reached is no play
    AudioLibraryStore.recordPlace({ url: 'https://example.test/x.mp3' }, track(3).url);
    expect(AudioLibraryStore.recent()).toHaveLength(2);
  });

  it('recordPlayed keeps the recent shelf without crediting a lifetime play', () => {
    AudioLibraryStore.recordPlayed(track(1));
    AudioLibraryStore.recordPlayed(track(1));
    AudioLibraryStore.recordPlayed(track(2));
    expect(AudioLibraryStore.recent()).toHaveLength(2);   // history dedupes
    // The player starts a track on every auto-advance; only the tap counts.
    expect(AudioLibraryStore.getPlays()).toBe(0);
  });

  it('countPlay counts one play at a time and stays bounded', () => {
    expect(AudioLibraryStore.countPlay()).toBe(1);
    AudioLibraryStore.countPlay();
    AudioLibraryStore.countPlay();
    expect(AudioLibraryStore.getPlays()).toBe(3);

    AudioLibraryStore.replaceAll({ plays: 10000000 });
    expect(AudioLibraryStore.countPlay()).toBe(10000000);
  });

  it('counts completions separately from plays, and stays bounded', () => {
    AudioLibraryStore.countPlay();
    expect(AudioLibraryStore.getCompletions()).toBe(0);   // started ≠ finished

    expect(AudioLibraryStore.countCompletion()).toBe(1);
    AudioLibraryStore.countCompletion();
    expect(AudioLibraryStore.getCompletions()).toBe(2);
    expect(AudioLibraryStore.getPlays()).toBe(1);         // untouched by the above

    AudioLibraryStore.replaceAll({ completions: 10000000 });
    expect(AudioLibraryStore.countCompletion()).toBe(10000000);
  });

  it('saves once by release URL, then toggles that save off', () => {
    const first = track(1);
    expect(AudioLibraryStore.toggleSaved(first)).toBe(true);
    expect(AudioLibraryStore.isSaved(first)).toBe(true);
    expect(AudioLibraryStore.saved()).toMatchObject([{ title: 'Letter 1', savedAt: Date.now() }]);

    expect(AudioLibraryStore.toggleSaved({ ...first, title: 'Corrected title' })).toBe(false);
    expect(AudioLibraryStore.saved()).toEqual([]);
  });

  it('moves repeat playback to the top instead of duplicating history', () => {
    const first = track(1);
    const second = track(2);
    AudioLibraryStore.recordPlayed(first);
    vi.advanceTimersByTime(1000);
    AudioLibraryStore.recordPlayed(second);
    vi.advanceTimersByTime(1000);
    AudioLibraryStore.recordPlayed(first);

    const recent = AudioLibraryStore.recent();
    expect(recent).toHaveLength(2);
    expect(recent.map((item) => item.url)).toEqual([first.url, second.url]);
    expect(recent[0].playedAt).toBe(Date.now());
  });

  it('persists any 1 % rate in 0.50-3.00 and clamps the rest', () => {
    expect(AudioLibraryStore.setPlaybackRate(1.5)).toBe(1.5);
    expect(AudioLibraryStore.getPlaybackRate()).toBe(1.5);
    // Corbin 2026-09-21: speed is continuous in 1 % steps, not quarter jumps.
    expect(AudioLibraryStore.setPlaybackRate(1.37)).toBe(1.37);
    expect(AudioLibraryStore.getPlaybackRate()).toBe(1.37);
    expect(AudioLibraryStore.setPlaybackRate(1.2500000001)).toBe(1.25);  // float noise still lands on the step
    expect(AudioLibraryStore.setPlaybackRate(0.2)).toBe(0.5);            // below the floor
    expect(AudioLibraryStore.setPlaybackRate(9)).toBe(3);                // above the ceiling (Chromium throws past 16)
    expect(AudioLibraryStore.setPlaybackRate('fast')).toBe(1);           // garbage = normal
    expect(AudioLibraryStore.setPlaybackRate(0.75)).toBe(0.75);          // an old preset migrates unchanged
  });

  it('removeRecent drops exactly one row, by its immutable release URL', () => {
    AudioLibraryStore.recordPlayed(track(1));
    AudioLibraryStore.recordPlayed(track(2));
    AudioLibraryStore.toggleSaved(track(1));

    expect(AudioLibraryStore.removeRecent(track(1).url)).toBe(true);
    expect(AudioLibraryStore.recent().map((item) => item.url)).toEqual([track(2).url]);
    // A saved copy of the same recording is a different shelf and survives.
    expect(AudioLibraryStore.isSaved(track(1))).toBe(true);

    // Nothing to remove, and nothing that could name an arbitrary URL.
    expect(AudioLibraryStore.removeRecent(track(1).url)).toBe(false);
    expect(AudioLibraryStore.removeRecent('')).toBe(false);
    expect(AudioLibraryStore.removeRecent(null)).toBe(false);
    expect(AudioLibraryStore.recent()).toHaveLength(1);
  });

  it('clearRecent leaves saved recordings and speed intact', () => {
    AudioLibraryStore.toggleSaved(track(1));
    AudioLibraryStore.recordPlayed(track(2));
    AudioLibraryStore.setPlaybackRate(1.25);
    AudioLibraryStore.clearRecent();

    expect(AudioLibraryStore.recent()).toEqual([]);
    expect(AudioLibraryStore.saved()).toHaveLength(1);
    expect(AudioLibraryStore.getPlaybackRate()).toBe(1.25);
  });

  // s18.8: Clear history gets an Undo, which puts the rows back beside anything played since.
  it('clearRecent hands back what it cleared, and restoreRecent puts it back', () => {
    AudioLibraryStore.recordPlayed(track(1));
    AudioLibraryStore.recordPlayed(track(2));
    const gone = AudioLibraryStore.clearRecent();
    expect(gone).toHaveLength(2);
    AudioLibraryStore.recordPlayed(track(3));
    AudioLibraryStore.restoreRecent(gone);
    expect(AudioLibraryStore.recent().map((t) => t.url)).toEqual([track(3).url, track(2).url, track(1).url]);
    expect(AudioLibraryStore.clearRecent()).toHaveLength(3);
    expect(AudioLibraryStore.clearRecent()).toEqual([]);
  });
});

describe('normalizeAudioLibrary — import boundary', () => {
  it('drops arbitrary remote URLs before they reach the player', () => {
    const data = normalizeAudioLibrary({
      saved: [{ ...track(1), url: 'https://example.test/untrusted.mp3', savedAt: 20 }],
      recent: [{ ...track(2), url: 'javascript:alert(1)', playedAt: 30 }],
      rate: 2,
    });
    expect(data).toEqual({ v: 1, saved: [], recent: [], rate: 2, plays: 0, completions: 0, songSaved: [], songRecent: [], songKept: [], songSets: [], places: {} });
  });

  it('bounds an imported plays counter', () => {
    expect(normalizeAudioLibrary({ plays: 41 }).plays).toBe(41);
    expect(normalizeAudioLibrary({ plays: -3 }).plays).toBe(0);
    expect(normalizeAudioLibrary({ plays: 'lots' }).plays).toBe(0);
    expect(normalizeAudioLibrary({ plays: 99999999999 }).plays).toBe(10000000);
  });

  it('bounds an imported completions counter the same way', () => {
    expect(normalizeAudioLibrary({ completions: 12 }).completions).toBe(12);
    expect(normalizeAudioLibrary({ completions: -3 }).completions).toBe(0);
    expect(normalizeAudioLibrary({ completions: 'many' }).completions).toBe(0);
    expect(normalizeAudioLibrary({ completions: 99999999999 }).completions).toBe(10000000);
  });

  it('never infers completions from the recent shelf', () => {
    // A started recording is not a finished one — plays may take the shelf as
    // a lower bound; completions has no such evidence and must stay at zero.
    const legacy = normalizeAudioLibrary({
      recent: [{ ...track(1), playedAt: 11 }, { ...track(2), playedAt: 10 }],
    });
    expect(legacy.plays).toBe(2);
    expect(legacy.completions).toBe(0);
  });

  it('keeps a conservative listening lower bound for pre-counter libraries', () => {
    const legacy = normalizeAudioLibrary({
      recent: [
        { ...track(1), playedAt: 11 },
        { ...track(2), playedAt: 10 },
      ],
    });
    expect(legacy.plays).toBe(2);
    expect(normalizeAudioLibrary({ ...legacy, plays: 0 }).plays).toBe(0);
  });

  it('deduplicates by immutable URL, sorts newest first, and bounds imported lists', () => {
    const saved = Array.from({ length: MAX_SAVED_AUDIO_TRACKS + 4 }, (_unused, i) => ({ ...track(i), savedAt: i }));
    const recent = Array.from({ length: MAX_RECENT_AUDIO_TRACKS + 4 }, (_unused, i) => ({ ...track(i + 200), playedAt: i }));
    saved.push({ ...track(1), title: 'Duplicate', savedAt: 9999 });
    recent.push({ ...track(201), title: 'Duplicate', playedAt: 9999 });

    const data = normalizeAudioLibrary({ saved, recent, rate: 1.25000001 });
    expect(data.saved).toHaveLength(MAX_SAVED_AUDIO_TRACKS);
    expect(data.recent).toHaveLength(MAX_RECENT_AUDIO_TRACKS);
    expect(data.saved[0].savedAt).toBe(9999);
    expect(data.recent[0].playedAt).toBe(9999);
    expect(data.rate).toBe(1.25);
  });

  it('replaceAll accepts only the normalized durable shape', () => {
    AudioLibraryStore.replaceAll({
      saved: [{ ...track(3), savedAt: 42 }, { ...track(4), url: 'https://not-vot.invalid/a.mp3', savedAt: 99 }],
      recent: [{ ...track(5), playedAt: 73 }],
      rate: 0.75,
    });
    expect(AudioLibraryStore.get()).toMatchObject({
      v: 1,
      saved: [{ url: track(3).url, savedAt: 42 }],
      recent: [{ url: track(5).url, playedAt: 73 }],
      rate: 0.75,
    });
  });
});

describe('AudioLibraryStore — Songs of the Letters shelves (2026-09-24)', () => {
  const sid = (n) => n.toString(16).padStart(12, '0');

  it('saves songs by id, newest first, and toggles a save off', () => {
    expect(AudioLibraryStore.toggleSongSaved(sid(1))).toBe(true);
    expect(AudioLibraryStore.toggleSongSaved(sid(2))).toBe(true);
    expect(AudioLibraryStore.songSaved()).toEqual([sid(2), sid(1)]);
    expect(AudioLibraryStore.isSongSaved(sid(1))).toBe(true);
    expect(AudioLibraryStore.toggleSongSaved(sid(1))).toBe(false);
    expect(AudioLibraryStore.songSaved()).toEqual([sid(2)]);
    // Not a song id: refused, nothing stored.
    expect(AudioLibraryStore.toggleSongSaved('https://example.test/a.mp3')).toBe(false);
    expect(AudioLibraryStore.songSaved()).toEqual([sid(2)]);
  });

  it('records played songs on their OWN shelf — never the recordings shelf, never a lifetime play', () => {
    AudioLibraryStore.recordSongPlayed(sid(1));
    AudioLibraryStore.recordSongPlayed(sid(2));
    AudioLibraryStore.recordSongPlayed(sid(1));   // a repeat moves forward, no duplicate row
    expect(AudioLibraryStore.songRecent()).toEqual([sid(1), sid(2)]);
    expect(AudioLibraryStore.recent()).toEqual([]);
    expect(AudioLibraryStore.getPlays()).toBe(0);
    expect(AudioLibraryStore.removeSongRecent(sid(2))).toBe(true);
    expect(AudioLibraryStore.removeSongRecent(sid(2))).toBe(false);
    expect(AudioLibraryStore.songRecent()).toEqual([sid(1)]);
  });

  it('bounds both shelves (500 saved, 30 recent)', () => {
    for (let i = 0; i < MAX_RECENT_SONGS + 5; i++) AudioLibraryStore.recordSongPlayed(sid(i + 1));
    expect(AudioLibraryStore.songRecent()).toHaveLength(MAX_RECENT_SONGS);
    expect(AudioLibraryStore.songRecent()[0]).toBe(sid(MAX_RECENT_SONGS + 5));
    const many = Array.from({ length: MAX_SAVED_SONGS + 20 }, (_u, i) => sid(i + 1));
    expect(normalizeAudioLibrary({ songSaved: many }).songSaved).toHaveLength(MAX_SAVED_SONGS);
  });

  it('normalizes imported song lists: ids only, deduplicated, newest occurrence kept', () => {
    const data = normalizeAudioLibrary({
      songSaved: [sid(3), 'not-an-id', sid(3), 42, 'ABCDEF123456', sid(4)],
      songRecent: 'nope',
    });
    expect(data.songSaved).toEqual([sid(3), sid(4)]);   // upper-case hex is not a catalog id
    expect(data.songRecent).toEqual([]);
    // An older record without the fields reads as empty shelves (additive to v1).
    expect(normalizeAudioLibrary({ saved: [] })).toMatchObject({ songSaved: [], songRecent: [] });
  });

  it('keeps the list of songs kept on this phone (K1): newest first, off removes, ids only, bounded', () => {
    AudioLibraryStore.setSongsKept([sid(1), sid(2)], true);
    AudioLibraryStore.setSongsKept([sid(3)], true);
    expect(AudioLibraryStore.songKept()).toEqual([sid(3), sid(1), sid(2)]);
    AudioLibraryStore.setSongsKept([sid(1), 'nope'], false);
    expect(AudioLibraryStore.songKept()).toEqual([sid(3), sid(2)]);
    AudioLibraryStore.setSongsKept([sid(2)], true);   // kept again: to the top, once
    expect(AudioLibraryStore.songKept()).toEqual([sid(2), sid(3)]);
    const many = Array.from({ length: MAX_KEPT_SONGS + 3 }, (_u, i) => sid(i + 1));
    expect(normalizeAudioLibrary({ songKept: many }).songKept).toHaveLength(MAX_KEPT_SONGS);
    expect(normalizeAudioLibrary({ songKept: [sid(4), 'x', sid(4)] }).songKept).toEqual([sid(4)]);
    // The list rides the backup: replaceAll restores it.
    AudioLibraryStore.replaceAll({ songKept: [sid(9)] });
    expect(AudioLibraryStore.songKept()).toEqual([sid(9)]);
  });

  it('a song TRACK stars and plays onto the songs shelves, never the recordings ones', () => {
    const song = { key: 'song:' + sid(7), title: 'A Song', sub: null, url: 'https://votreader.github.io/songs-1/' + sid(7) + '.mp3', readerCode: '', partLabel: 'Pop' };
    expect(AudioLibraryStore.toggleSaved(song)).toBe(true);
    expect(AudioLibraryStore.isSaved(song)).toBe(true);
    expect(AudioLibraryStore.songSaved()).toEqual([sid(7)]);
    expect(AudioLibraryStore.saved()).toEqual([]);
    AudioLibraryStore.recordPlayed(song);
    expect(AudioLibraryStore.songRecent()).toEqual([sid(7)]);
    expect(AudioLibraryStore.recent()).toEqual([]);
    expect(AudioLibraryStore.toggleSaved(song)).toBe(false);
    expect(AudioLibraryStore.songSaved()).toEqual([]);
  });

  it('carries the song shelves through replaceAll (the backup/import path)', () => {
    AudioLibraryStore.replaceAll({ songSaved: [sid(9)], songRecent: [sid(8), sid(9)] });
    expect(AudioLibraryStore.songSaved()).toEqual([sid(9)]);
    expect(AudioLibraryStore.songRecent()).toEqual([sid(8), sid(9)]);
  });
});

/* sweep v018: before the library has loaded (IndexedDB slow, store 'degraded'),
   every star reads empty, because the overlay starts from defaults. A tap there
   means "save this", and it must still mean that once the real library lands:
   the queued op has to SET the starred state, not flip it again on real data,
   where it would take a recording or song the reader had already saved OFF. */
describe('AudioLibraryStore — a star tapped before the library has loaded (sweep v018)', () => {
  const sid = (n) => n.toString(16).padStart(12, '0');
  const song = (n) => ({ key: 'song:' + sid(n), title: 'Song ' + n, sub: null, url: 'https://votreader.github.io/songs-1/' + sid(n) + '.mp3', readerCode: '', partLabel: 'Pop' });

  /** @type {any} */ let putSpy;

  /** Boot the store into 'degraded' with IndexedDB's answer held back.
   *  @returns {Promise<(data: any) => Promise<void>>} lands the given record */
  async function degradedBoot() {
    /** @type {(v: any) => void} */ let answer = () => {};
    const getSpy = vi.spyOn(IDBAdapter, 'get').mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
    AudioLibraryStore._resetForTests();
    const hydrated = AudioLibraryStore._hydrate();
    await vi.advanceTimersByTimeAsync(3000);
    await hydrated;
    expect(AudioLibraryStore.getState()).toBe('degraded');
    return async (data) => {
      // h1104-16: the store merges across tabs, so its save re-reads the stored copy first: that is this record
      getSpy.mockResolvedValue(data);
      answer(data);
      await vi.advanceTimersByTimeAsync(0);
    };
  }

  /** h1104-16: a merged save re-reads the stored copy under the store's lock before it
   *  writes, and fake-indexeddb answers on the (faked) timers: step them until it has. */
  const written = async () => {
    for (let i = 0; i < 50 && !putSpy.mock.calls.some((c) => c[0] === 'vot-audio-library'); i++) await vi.advanceTimersByTimeAsync(10);
  };

  /** The record the rebase wrote to IndexedDB. */
  const persisted = () => putSpy.mock.calls.filter((c) => c[0] === 'vot-audio-library').pop()[2];

  afterEach(() => vi.restoreAllMocks());

  it('a saved recording starred again while degraded stays saved', async () => {
    const land = await degradedBoot();
    expect(AudioLibraryStore.isSaved(track(1))).toBe(false);   // the empty star the reader sees
    expect(AudioLibraryStore.toggleSaved(track(1))).toBe(true);
    await land({ v: 1, saved: [{ ...track(1), savedAt: 111 }], recent: [], rate: 1, plays: 0, completions: 0 });
    expect(AudioLibraryStore.getState()).toBe('loaded');
    expect(AudioLibraryStore.isSaved(track(1))).toBe(true);
    expect(AudioLibraryStore.saved().map((t) => [t.url, t.savedAt])).toEqual([[track(1).url, 111]]);
    await written();
    expect(persisted().saved.map((t) => t.url)).toEqual([track(1).url]);
  });

  it('a saved song starred again while degraded stays saved (song id and song track)', async () => {
    const land = await degradedBoot();
    expect(AudioLibraryStore.isSongSaved(sid(5))).toBe(false);
    expect(AudioLibraryStore.toggleSongSaved(sid(5))).toBe(true);
    expect(AudioLibraryStore.isSaved(song(6))).toBe(false);
    expect(AudioLibraryStore.toggleSaved(song(6))).toBe(true);
    await land({ v: 1, saved: [], recent: [], songSaved: [sid(6), sid(5)] });
    expect(AudioLibraryStore.songSaved()).toEqual([sid(6), sid(5)]);
    await written();
    expect(persisted().songSaved).toEqual([sid(6), sid(5)]);
  });

  it('the last state the reader saw is the one that lands', async () => {
    const land = await degradedBoot();
    AudioLibraryStore.toggleSaved(track(2));   // starred ...
    AudioLibraryStore.toggleSaved(track(2));   // ... and un-starred again
    AudioLibraryStore.toggleSaved(track(3));   // starred, and not saved before
    AudioLibraryStore.toggleSongSaved(sid(7));
    AudioLibraryStore.toggleSongSaved(sid(7));
    await land({ v: 1, saved: [{ ...track(2), savedAt: 5 }], recent: [], songSaved: [sid(7)] });
    expect(AudioLibraryStore.saved().map((t) => t.url)).toEqual([track(3).url]);
    expect(AudioLibraryStore.songSaved()).toEqual([]);
  });
});

/* sweep v019: a Listening Library or Songs screen reads the store once per row
   (isSaved for each star). Each read re-normalized the whole library, and the
   kept-song ids were deduped with a linear search per id, so one render cost
   rows x (kept ids)^2. Timed for real, with wide margins both ways: the old
   code took over a second here on a desktop, the fixed one about a millisecond. */
describe('AudioLibraryStore — per-row reads on a full library (sweep v019)', () => {
  const sid = (n) => n.toString(16).padStart(12, '0');
  const song = (n) => ({ key: 'song:' + sid(n), title: 'Song ' + n, sub: null, url: 'https://votreader.github.io/songs-1/' + sid(n) + '.mp3', readerCode: '', partLabel: 'Pop' });
  const keptIds = () => Array.from({ length: MAX_KEPT_SONGS }, (_u, i) => sid(i + 1));

  it('a screen of stars reads fast with every song kept', () => {
    vi.useRealTimers();
    AudioLibraryStore.replaceAll({
      saved: Array.from({ length: MAX_SAVED_AUDIO_TRACKS }, (_u, i) => ({ ...track(i + 1), savedAt: i + 1 })),
      songSaved: Array.from({ length: MAX_SAVED_SONGS }, (_u, i) => sid(i + 1)),
      songKept: keptIds(),
    });
    const started = performance.now();
    for (let row = 1; row <= 40; row++) {
      expect(AudioLibraryStore.isSaved(song(row))).toBe(true);
      expect(AudioLibraryStore.isSaved(track(row))).toBe(true);
    }
    expect(performance.now() - started).toBeLessThan(250);
  });

  it('normalizing a full kept list is linear in its length', () => {
    vi.useRealTimers();
    const ids = keptIds().flatMap((id) => [id, id]);   // every id twice: the dedupe has work to do
    // The best of five rounds, so a busy machine cannot fail it: a load spike slows a round, not all five.
    let best = Infinity;
    for (let round = 0; round < 5; round++) {
      const started = performance.now();
      for (let i = 0; i < 10; i++) expect(normalizeAudioLibrary({ songKept: ids }).songKept).toHaveLength(MAX_KEPT_SONGS);
      best = Math.min(best, performance.now() - started);
    }
    expect(best).toBeLessThan(150);
  });

  it('the rows read what was just written, and nobody can change what they read', () => {
    expect(AudioLibraryStore.isSongSaved(sid(1))).toBe(false);
    AudioLibraryStore.toggleSongSaved(sid(1));
    expect(AudioLibraryStore.isSongSaved(sid(1))).toBe(true);
    AudioLibraryStore.setSongsKept([sid(2)], true);
    expect(AudioLibraryStore.songKept()).toEqual([sid(2)]);
    AudioLibraryStore.toggleSaved(track(1));
    expect(AudioLibraryStore.isSaved(track(1))).toBe(true);
    AudioLibraryStore.replaceAll({ songSaved: [sid(3)] });
    expect(AudioLibraryStore.isSongSaved(sid(1))).toBe(false);
    expect(AudioLibraryStore.isSongSaved(sid(3))).toBe(true);
    expect(AudioLibraryStore.isSaved(track(1))).toBe(false);
    AudioLibraryStore.get().songSaved.push(sid(4));   // get() hands out a copy
    AudioLibraryStore.songSaved().push(sid(5));       // and so do the list readers
    expect(AudioLibraryStore.songSaved()).toEqual([sid(3)]);
  });
});

/* s09.3 (idea sweep 2026-10-22): the saved shelf holds 100 recordings, and the 101st pushed the oldest off with no
   word. The store says which one a save would push off, and puts it back on Undo. */
describe('AudioLibraryStore — a full saved shelf (s09.3)', () => {
  const full = () => AudioLibraryStore.replaceAll({
    saved: Array.from({ length: MAX_SAVED_AUDIO_TRACKS }, (_u, i) => ({ ...track(i + 1), savedAt: i + 1 })),
  });
  const song = { key: 'song:00000000000a', title: 'Song', sub: null, url: 'https://votreader.github.io/songs-1/00000000000a.mp3', readerCode: '', partLabel: 'Pop' };

  it('wouldEvict names the oldest saved recording once the shelf is full', () => {
    full();
    expect(AudioLibraryStore.wouldEvict(track(500))).toMatchObject({ title: 'Letter 1', url: track(1).url, savedAt: 1 });
    expect(AudioLibraryStore.maxSaved).toBe(MAX_SAVED_AUDIO_TRACKS);
  });

  it('pushes nothing off with room left, for one already saved, or for a song (songs have their own shelf)', () => {
    expect(AudioLibraryStore.wouldEvict(track(500))).toBeNull();
    full();
    expect(AudioLibraryStore.wouldEvict(track(7))).toBeNull();
    expect(AudioLibraryStore.wouldEvict(song)).toBeNull();
  });

  it('undoEviction takes the new one off and puts the pushed one back, last, with its own date', () => {
    full();
    const pushed = AudioLibraryStore.wouldEvict(track(500));
    AudioLibraryStore.toggleSaved(track(500));
    expect(AudioLibraryStore.isSaved(track(1))).toBe(false);
    AudioLibraryStore.undoEviction(track(500), pushed);
    expect(AudioLibraryStore.isSaved(track(500))).toBe(false);
    expect(AudioLibraryStore.isSaved(track(1))).toBe(true);
    const saved = AudioLibraryStore.saved();
    expect(saved).toHaveLength(MAX_SAVED_AUDIO_TRACKS);
    expect(saved[saved.length - 1]).toMatchObject({ url: track(1).url, savedAt: 1 });
  });
});
/* votreader-tests-7 item 8: the guard arms no earlier case reached — junk
   at the import boundary, junk tracks/ids at the mutators, and the
   deferred (pre-load) returns of every mutator. */
describe('AudioLibraryStore — guards and junk input (tests-7 item 8)', () => {
  const sid = (n) => n.toString(16).padStart(12, '0');
  const song = (n) => ({ key: 'song:' + sid(n), title: 'Song ' + n, sub: null, url: 'https://votreader.github.io/songs-1/' + sid(n) + '.mp3', readerCode: '', partLabel: 'Pop' });

  it('normalizeAudioLibrary answers the empty library for anything that is not a record', () => {
    const empty = { v: 1, saved: [], recent: [], rate: 1, plays: 0, completions: 0, songSaved: [], songRecent: [], songKept: [], songSets: [], places: {} };
    expect(normalizeAudioLibrary(null)).toEqual(empty);
    expect(normalizeAudioLibrary('a library, honest')).toEqual(empty);
    expect(normalizeAudioLibrary([track(1)])).toEqual(empty);
    expect(normalizeAudioLibrary(42)).toEqual(empty);
  });

  it('a small import carrying the same recording twice keeps the newest copy only', () => {
    const data = normalizeAudioLibrary({
      saved: [{ ...track(1), title: 'Old copy', savedAt: 5 }, { ...track(1), title: 'New copy', savedAt: 9 }],
      recent: [{ ...track(2), playedAt: 3 }, { ...track(2), playedAt: 7 }],
    });
    expect(data.saved).toHaveLength(1);
    expect(data.saved[0]).toMatchObject({ title: 'New copy', savedAt: 9 });
    expect(data.recent).toHaveLength(1);
    expect(data.recent[0].playedAt).toBe(7);
  });

  it('junk tracks are refused by every recording mutator', () => {
    expect(AudioLibraryStore.isSaved(null)).toBe(false);
    expect(AudioLibraryStore.isSaved('not a track')).toBe(false);
    expect(AudioLibraryStore.toggleSaved(null)).toBe(false);
    expect(AudioLibraryStore.setSaved(null, true)).toBe(false);
    AudioLibraryStore.recordPlayed(null);
    AudioLibraryStore.recordPlayed({ url: 'https://example.test/x.mp3' });
    expect(AudioLibraryStore.saved()).toEqual([]);
    expect(AudioLibraryStore.recent()).toEqual([]);
  });

  it('setSaved on a song track writes the songs shelf, on and off', () => {
    expect(AudioLibraryStore.setSaved(song(3), true)).toBe(true);
    expect(AudioLibraryStore.songSaved()).toEqual([sid(3)]);
    expect(AudioLibraryStore.saved()).toEqual([]);
    expect(AudioLibraryStore.setSaved(song(3), false)).toBe(false);
    expect(AudioLibraryStore.songSaved()).toEqual([]);
  });

  it('undoEviction with a junk side does nothing; a pushed row already back is not duplicated; a dateless pushed row is stamped now', () => {
    AudioLibraryStore.toggleSaved(track(1));
    AudioLibraryStore.undoEviction(null, { ...track(2), savedAt: 3 });
    AudioLibraryStore.undoEviction(track(2), /** @type {any} */ (null));
    expect(AudioLibraryStore.saved().map((t) => t.url)).toEqual([track(1).url]);
    // track(1) is already saved: putting it "back" must not add a second row.
    AudioLibraryStore.undoEviction(track(9), { ...track(1), savedAt: 5 });
    expect(AudioLibraryStore.saved()).toHaveLength(1);
    // A pushed row whose savedAt did not survive is stamped with now, not 0.
    AudioLibraryStore.undoEviction(track(9), { ...track(2), savedAt: 0 });
    const saved = AudioLibraryStore.saved();
    expect(saved).toHaveLength(2);
    expect(saved[1]).toMatchObject({ url: track(2).url, savedAt: Date.now() });
  });

  it('restoreRecent ignores anything that is not a non-empty list', () => {
    AudioLibraryStore.recordPlayed(track(1));
    AudioLibraryStore.restoreRecent(null);
    AudioLibraryStore.restoreRecent([]);
    AudioLibraryStore.restoreRecent('rows');
    expect(AudioLibraryStore.recent().map((t) => t.url)).toEqual([track(1).url]);
  });

  it('junk song ids are refused by every song mutator', () => {
    expect(AudioLibraryStore.setSongSaved('not-an-id', true)).toBe(false);
    AudioLibraryStore.recordSongPlayed('not-an-id');
    expect(AudioLibraryStore.removeSongRecent('not-an-id')).toBe(false);
    expect(AudioLibraryStore.songSaved()).toEqual([]);
    expect(AudioLibraryStore.songRecent()).toEqual([]);
  });

  it('setSongsKept ignores a non-list, an empty list, and a list of junk; the same list twice is a no-op', () => {
    AudioLibraryStore.setSongsKept(/** @type {any} */ ('kept, trust me'), true);
    AudioLibraryStore.setSongsKept([], true);
    AudioLibraryStore.setSongsKept(['nope', 42], true);
    expect(AudioLibraryStore.songKept()).toEqual([]);
    AudioLibraryStore.setSongsKept([sid(1), sid(2)], true);
    AudioLibraryStore.setSongsKept([sid(1), sid(2)], true);   // already exactly so
    expect(AudioLibraryStore.songKept()).toEqual([sid(1), sid(2)]);
  });

  it('setting the rate it already has answers the rate and changes nothing', () => {
    expect(AudioLibraryStore.setPlaybackRate(1)).toBe(1);
    expect(AudioLibraryStore.getPlaybackRate()).toBe(1);
    AudioLibraryStore.setPlaybackRate(1.5);
    expect(AudioLibraryStore.setPlaybackRate(1.5)).toBe(1.5);
    expect(AudioLibraryStore.getPlaybackRate()).toBe(1.5);
  });

  it('reads during a queue replay are built fresh, not served from the memo', () => {
    AudioLibraryStore.toggleSaved(track(1));
    expect(AudioLibraryStore.isSaved(track(1))).toBe(true);   // memo now warm
    const store = /** @type {any} */ (AudioLibraryStore);
    store._replaying = true;
    try {
      expect(AudioLibraryStore.saved().map((t) => t.url)).toEqual([track(1).url]);
      expect(AudioLibraryStore.getPlays()).toBe(0);
    } finally { store._replaying = false; }
  });
});

describe('AudioLibraryStore — every mutator deferred before load (tests-7 item 8)', () => {
  const sid = (n) => n.toString(16).padStart(12, '0');

  /** @type {any} */ let putSpy;

  /** Boot the store into 'degraded' with IndexedDB's answer held back.
   *  @returns {Promise<(data: any) => Promise<void>>} lands the given record */
  async function degradedBoot() {
    /** @type {(v: any) => void} */ let answer = () => {};
    const getSpy = vi.spyOn(IDBAdapter, 'get').mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    putSpy = vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
    AudioLibraryStore._resetForTests();
    const hydrated = AudioLibraryStore._hydrate();
    await vi.advanceTimersByTimeAsync(3000);
    await hydrated;
    expect(AudioLibraryStore.getState()).toBe('degraded');
    return async (data) => {
      getSpy.mockResolvedValue(data);
      answer(data);
      await vi.advanceTimersByTimeAsync(0);
    };
  }

  const written = async () => {
    for (let i = 0; i < 50 && !putSpy.mock.calls.some((c) => c[0] === 'vot-audio-library'); i++) await vi.advanceTimersByTimeAsync(10);
  };

  afterEach(() => vi.restoreAllMocks());

  it('each deferred mutator answers from the empty overlay, then lands on the real record', async () => {
    const land = await degradedBoot();
    AudioLibraryStore.recordPlayed(track(1));
    expect(AudioLibraryStore.countPlay()).toBe(1);          // the overlay's lower bound: the deferred play above is already on its shelf
    expect(AudioLibraryStore.countCompletion()).toBe(1);    // deferred ops land on the overlay at once, so the reader sees them
    expect(AudioLibraryStore.removeRecent(track(2).url)).toBe(true);
    expect(AudioLibraryStore.clearRecent()).toEqual([]);
    expect(AudioLibraryStore.setPlaybackRate(1.5)).toBe(1.5);
    AudioLibraryStore.recordSongPlayed(sid(1));
    expect(AudioLibraryStore.removeSongRecent(sid(2))).toBe(true);
    AudioLibraryStore.setSongsKept([sid(3)], true);
    AudioLibraryStore.restoreRecent([{ ...track(4), playedAt: 5 }]);
    AudioLibraryStore.undoEviction(track(5), { ...track(6), savedAt: 7 });
    await land({
      v: 1, saved: [], recent: [{ ...track(2), playedAt: 9 }], rate: 1, plays: 0, completions: 0,
      songSaved: [], songRecent: [sid(2)], songKept: [],
    });
    await written();
    expect(AudioLibraryStore.getState()).toBe('loaded');
    // Replay order is call order: t1 played, t2 removed, shelf cleared, t4 restored.
    expect(AudioLibraryStore.recent().map((t) => t.url)).toEqual([track(4).url]);
    expect(AudioLibraryStore.getPlays()).toBe(1);
    expect(AudioLibraryStore.getCompletions()).toBe(1);
    expect(AudioLibraryStore.getPlaybackRate()).toBe(1.5);
    expect(AudioLibraryStore.songRecent()).toEqual([sid(1)]);
    expect(AudioLibraryStore.songKept()).toEqual([sid(3)]);
    expect(AudioLibraryStore.saved()).toMatchObject([{ url: track(6).url, savedAt: 7 }]);
  });

  it('a deferred replaceAll lands as the whole library', async () => {
    const land = await degradedBoot();
    AudioLibraryStore.replaceAll({ saved: [{ ...track(3), savedAt: 42 }], rate: 0.75 });
    await land({ v: 1, saved: [{ ...track(1), savedAt: 1 }], recent: [], rate: 2, plays: 0, completions: 0 });
    await written();
    expect(AudioLibraryStore.saved()).toMatchObject([{ url: track(3).url, savedAt: 42 }]);
    expect(AudioLibraryStore.getPlaybackRate()).toBe(0.75);
  });
});


/* lw-data-19: Saved songs stopped at 500 (MAX_SAVED_SONGS, songs landing A 09-24) against a catalog of ~1,082. The
   501st save showed on screen and the OLDEST saved song left the shelf without a word (memory and disk alike), and a
   cross-tab merge or a Merge restore trimmed the same way. Every song the catalog holds can now be saved, with room
   to grow: the kept-songs bound, the same in the store, the tab merge and the backup merge. */
describe('lw-data-19: Saved songs hold every song the catalog has', () => {
  const sid = (n) => n.toString(16).padStart(12, '0');
  const ids = (from, n) => Array.from({ length: n }, (_u, i) => sid(from + i));

  it('the 501st save keeps the first one (nothing leaves the shelf quietly)', () => {
    AudioLibraryStore.replaceAll({ songSaved: ids(1, 500) });
    expect(AudioLibraryStore.toggleSongSaved(sid(501))).toBe(true);
    const saved = AudioLibraryStore.songSaved();
    expect(saved).toHaveLength(501);
    expect(saved[0]).toBe(sid(501));
    expect(saved).toContain(sid(1));
  });

  it('a whole catalog of saves (1,082) survives the load normalizer', () => {
    expect(normalizeAudioLibrary({ songSaved: ids(1, 1082) }).songSaved).toHaveLength(1082);
  });

  it('a second tab\'s saves merge in whole past 500', async () => {
    const { mergeAudioLibraryStore } = await import('./store-merge.js');
    const base = normalizeAudioLibrary({ songSaved: ids(1, 400) });
    const ours = normalizeAudioLibrary({ songSaved: ids(401, 300).concat(ids(1, 400)) });
    const theirs = normalizeAudioLibrary({ songSaved: ids(701, 300).concat(ids(1, 400)) });
    expect(mergeAudioLibraryStore(base, ours, theirs).songSaved).toHaveLength(1000);
  });

  it('a Merge restore keeps every saved song from the phone and the file past 500', async () => {
    const { mergeBackup } = await import('../utils/backup-merge.js');
    const res = mergeBackup({ 'vot-audio-library': { songSaved: ids(1, 450) } }, { 'vot-audio-library': { songSaved: ids(451, 450) } });
    expect(res.stores['vot-audio-library'].songSaved).toHaveLength(900);
  });

  it('the bound is the kept-songs bound', () => {
    expect(MAX_SAVED_SONGS).toBe(MAX_KEPT_SONGS);
  });
});
