/* Kept playlists (songs-sort slice 2, Corbin 2026-11-27: "if I want to download that playlist ... I can easily").
   A sorted set kept on the phone is remembered by its key, so the Kept list names it and a set that grows can keep its
   new songs. The record rides vot-audio-library (beside songKept), so the Settings backup carries it, a restore
   brings it back, and two tabs merge it. The songs' bytes are song-keep's, as before. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioLibraryStore, MAX_SONG_SETS, normalizeAudioLibrary } from './audio-library-store.js';
import { mergeAudioLibraryStore } from './store-merge.js';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));
  AudioLibraryStore.replaceAll({});
});
afterEach(() => { vi.useRealTimers(); });

describe('songSets in the audio library record', () => {
  it('an older record has none; the empty record lists none', () => {
    expect(normalizeAudioLibrary({ songKept: [], songSets: [] }).songSets).toEqual([]);
    expect(normalizeAudioLibrary(null).songSets).toEqual([]);
    expect(AudioLibraryStore.songSets()).toEqual([]);
  });

  it('keeps a set by its key with its two choices, newest first; keeping again updates it in place at the top', () => {
    AudioLibraryStore.setSongSet('words', { all: false, grow: true });
    vi.setSystemTime(new Date('2026-11-28T10:05:00Z'));
    AudioLibraryStore.setSongSet('maker:Sariah & Eliana', { all: true, grow: false });
    expect(AudioLibraryStore.songSets()).toEqual([
      { k: 'maker:Sariah & Eliana', all: true, grow: false, at: Date.parse('2026-11-28T10:05:00Z') },
      { k: 'words', all: false, grow: true, at: Date.parse('2026-11-28T10:00:00Z') },
    ]);
    vi.setSystemTime(new Date('2026-11-28T10:09:00Z'));
    AudioLibraryStore.setSongSet('words', { all: true, grow: false });
    expect(AudioLibraryStore.songSets().map((x) => [x.k, x.all, x.grow])).toEqual([['words', true, false], ['maker:Sariah & Eliana', true, false]]);
  });

  it('removes a set by its key, and nothing else', () => {
    AudioLibraryStore.setSongSet('words', { all: false, grow: true });
    AudioLibraryStore.setSongSet('spoken', { all: false, grow: true });
    expect(AudioLibraryStore.removeSongSet('words')).toBe(true);
    expect(AudioLibraryStore.removeSongSet('words')).toBe(false);
    expect(AudioLibraryStore.songSets().map((x) => x.k)).toEqual(['spoken']);
  });

  it('refuses a bad key; a returned list is a copy', () => {
    expect(AudioLibraryStore.setSongSet('', { all: false, grow: false })).toBe(false);
    expect(AudioLibraryStore.setSongSet('x'.repeat(121), { all: false, grow: false })).toBe(false);
    expect(AudioLibraryStore.setSongSet(42, { all: false, grow: false })).toBe(false);
    AudioLibraryStore.setSongSet('words', { all: false, grow: true });
    AudioLibraryStore.songSets()[0].grow = false;
    expect(AudioLibraryStore.songSets()[0].grow).toBe(true);
  });

  it('normalizes what a backup brings: valid rows only, first of a key wins, flags are strict, bounded', () => {
    const data = normalizeAudioLibrary({ songSets: [
      { k: 'words', all: 1, grow: true, at: 5 },
      { k: 'words', all: true, grow: false, at: 9 },
      { k: 'spoken', all: true, grow: 'yes', at: -3 },
      { k: 'a\u0000b', all: false, grow: false, at: 1 },
      'words', null, { all: true },
    ] });
    expect(data.songSets).toEqual([{ k: 'words', all: false, grow: true, at: 5 }, { k: 'spoken', all: true, grow: false, at: 0 }]);
    const many = Array.from({ length: MAX_SONG_SETS + 4 }, (_u, i) => ({ k: 'maker:m' + i, all: false, grow: false, at: i }));
    expect(normalizeAudioLibrary({ songSets: many }).songSets).toHaveLength(MAX_SONG_SETS);
  });

  it('rides the backup: replaceAll restores the kept playlists with the kept songs', () => {
    AudioLibraryStore.setSongSet('words', { all: false, grow: true });
    const backup = JSON.parse(JSON.stringify(AudioLibraryStore.get()));
    AudioLibraryStore.replaceAll({});
    expect(AudioLibraryStore.songSets()).toEqual([]);
    AudioLibraryStore.replaceAll(backup);
    expect(AudioLibraryStore.songSets()).toEqual([{ k: 'words', all: false, grow: true, at: Date.parse('2026-11-28T10:00:00Z') }]);
  });
});

describe('two tabs merge their kept playlists (mergeAudioLibraryStore)', () => {
  const lib = (o) => ({ v: 1, saved: [], recent: [], rate: 1, plays: 0, completions: 0, songSaved: [], songRecent: [], songKept: [], songSets: [], ...o });
  const set = (k, at, more) => ({ k, all: false, grow: true, at, ...more });

  it('a set kept in either tab stays; one taken off in either tab goes; a set both changed takes the later', () => {
    const base = lib({ songSets: [set('words', 1), set('spoken', 1), set('bible', 1)] });
    const ours = lib({ songSets: [set('inspired', 5), set('words', 4, { grow: false }), set('bible', 1)] });    // kept inspired, changed words, dropped spoken
    const theirs = lib({ songSets: [set('maker:Ana', 6), set('words', 3, { all: true }), set('spoken', 1)] });   // kept Ana, changed words, dropped bible
    const out = mergeAudioLibraryStore(base, ours, theirs);
    expect(out.songSets.map((x) => x.k)).toEqual(['maker:Ana', 'inspired', 'words']);
    expect(out.songSets.find((x) => x.k === 'words')).toEqual(set('words', 4, { grow: false }));
  });

  it('a set only one tab changed keeps that change, whatever the clocks say', () => {
    const base = lib({ songSets: [set('words', 9)] });
    const ours = lib({ songSets: [set('words', 9)] , songKept: ['a00000000001'] });
    const theirs = lib({ songSets: [set('words', 2, { grow: false })] });
    expect(mergeAudioLibraryStore(base, ours, theirs).songSets).toEqual([set('words', 2, { grow: false })]);
  });
});
