import { afterEach, describe, it, expect } from 'vitest';
import { basesOf, shortPart, songSort, versionName } from './song-sort.js';
import { SORTED_PARTS } from './song-sort-table.js';
import {
  SONG_SETS, SongCatalog, _resetSongCatalogForTests, adoptSongCatalog, familiesFor, isPlaylistKey, songById, songQueue, songsForKey, songsForLetter, songTier,
} from './song-catalog.js';

const row = (o) => ({ t: 'A song', f: 'fam-' + o.id, v: '', st: [], dl: 'sung', lang: 'en', src: { k: 'none', id: '', c: 'l' }, d: 180, b: 1, sh: 1, fs: '2026-12-01', ...o });
const catalogOf = (songs) => ({ schema: 1, version: 't', generated: '', songs, families: [], readings: [], styles: { pop: 'Pop', retro: 'Retro', spanish: 'Spanish', blues: 'Blues' } });
const LETTER = { k: 'letter', id: 'one:the-letter', c: 'h' };
const ids = (list) => list.map((s) => s.id.slice(-1)).join('');

afterEach(() => _resetSongCatalogForTests());

describe('what a song is', () => {
  it('goes by the catalog where it says', () => {
    expect(songSort({ id: 'aaaaaaaaaaa1', w: 'only', k: 'letter', g: 'rock', g2: 'metal' }, ['pop'])).toMatchObject({ w: 'only', k: 'letter', g: 'rock', g2: 'metal' });
  });
  it('knows which Letter a song says that was never linked to one', () => {
    expect(songSort({ id: 'c46e76ffacc9' }, [])).toMatchObject({ from: 'wtlb1:eternity-with-the-lord' });
  });
  it('knows which songs sing a part of their text, until the catalog says it itself', () => {
    const id = '861fdb4810c1';                                       // "I AM" by Yah's Beats: the first quarter of the Letter
    expect(SORTED_PARTS).toContain(shortPart(id, [25, 0]));
    expect(songSort({ id }, []).pt).toEqual([25, 0]);
    expect(songSort({ id, pt: 0 }, []).pt, 'heard to the end after all').toBeNull();
    expect(songSort({ id, pt: [40, 25] }, []).pt).toEqual([40, 25]);
    expect(songSort({ id: 'aaaaaaaaaaa1' }, []).pt).toBeNull();
    for (const pt of [[0, 0], [120, 0], [50], ['x', 'y'], 'half']) expect(songSort({ id: 'aaaaaaaaaaa1', pt }, []).pt).toBeNull();
  });
  it('reads a song nobody has sorted by the tags it came with, and a value it does not know as nothing', () => {
    expect(songSort({ id: 'aaaaaaaaaaa1', w: 'most', g: 'polka' }, ['retro', 'blues', 'pop'])).toEqual({ w: '', k: '', g: 'rnb', g2: 'pop', from: '', heard: false, pt: null });
    expect(songSort({ id: 'aaaaaaaaaaa1' }, [])).toEqual({ w: '', k: '', g: '', g2: '', from: '', heard: false, pt: null });
  });
  it('a version is named by the sound it has, not by the folder it came from', () => {
    expect(versionName('Main version · Hip-hop · Cinematic · Taylor', 'rock', '')).toBe('Main version · Rock · Taylor');
    expect(versionName('Spoken · Cinematic', 'ambient', 'cinematic')).toBe('Spoken · Calm · Cinematic');
    expect(versionName('Take 2', 'rock', '')).toBe('Take 2');
    expect(versionName('Spoken · Cinematic', '', '')).toBe('Spoken');
  });
  it('read aloud with no music, it has no sound, whatever its row or an old tag says', () => {
    expect(songSort({ id: 'f5a7ff0b3f6b', dv: 'spoken', g: 'rock', g2: 'folk' }, ['cinematic', 'spoken'])).toMatchObject({ g: '', g2: '', heard: true });
    expect(songSort({ id: 'f5a7ff0b3f6b', dv: 'spoken-music', g: 'cinematic' }, []).g, 'music under the voice has a sound').toBe('cinematic');
  });
  it('the proof decides what a song was sorted as', () => {
    expect(basesOf('only', 'letter', 'inspired', '', 0.3)).toEqual({ bs: 'letter-words', bs2: '' });
    expect(basesOf('only', 'both', 'letter-words', '', 1)).toEqual({ bs: 'letter-words', bs2: 'bible-words' });
    expect(basesOf('part', 'bible', 'original', '', 0.3)).toEqual({ bs: 'bible-words', bs2: 'original' });
    expect(basesOf('part', 'letter', 'letter-words', '', 0.9)).toEqual({ bs: 'letter-words', bs2: 'inspired' });
    expect(basesOf('own', '', 'letter-words', 'letter-inspired', 0.1)).toEqual({ bs: 'letter-inspired', bs2: '' });
    expect(basesOf('', '', 'prayer', '', 0)).toEqual({ bs: 'prayer', bs2: '' });
  });
  it('a new song nobody has proved claims to be the Word only when nearly every word was found', () => {
    expect(basesOf('', '', 'letter-words', '', 0.55)).toEqual({ bs: 'letter-words', bs2: 'inspired' });
    expect(basesOf('', '', 'letter-words', '', 0.97)).toEqual({ bs: 'letter-words', bs2: '' });
    expect(basesOf('', '', 'letter-words', '', null)).toEqual({ bs: 'letter-words', bs2: '' });
  });
});

describe('the catalog, sorted', () => {
  const songs = [
    row({ id: 'aaaaaaaaaaa1', w: 'only', k: 'letter', g: 'rock', src: LETTER, bs: 'letter-inspired', vs: false }),
    row({ id: 'aaaaaaaaaaa2', w: 'only', k: 'letter', g: 'cinematic', src: LETTER, bs: 'letter-words', dv: 'spoken-music' }),
    row({ id: 'aaaaaaaaaaa3', w: 'only', k: 'bible', g: 'folk', bs: 'bible-words' }),
    row({ id: 'aaaaaaaaaaa4', w: 'part', k: 'letter', g: 'pop', g2: 'rock', src: LETTER, bs: 'letter-words', vs: true }),
    row({ id: 'aaaaaaaaaaa5', bs: 'original', st: ['retro', 'pop'] }),
    row({ id: 'aaaaaaaaaaa6', w: 'only', k: 'letter', g: 'pop', lang: 'es', src: LETTER, bs: 'letter-words' }),
  ];
  it('the Lord\'s Word only holds the Letters sung, read aloud, and Scripture, and nothing with a word added', () => {
    adoptSongCatalog(catalogOf(songs));
    expect(ids(songsForKey('only', true))).toBe('1623');
    expect(songTier(songById('aaaaaaaaaaa4'))).toBe('partly');
    expect(isPlaylistKey('only')).toBe(true);
    expect(SONG_SETS).not.toContain('only');           // its three parts have the ready-made files
  });
  it('"Hear it sung" follows the proof, and plays English', () => {
    adoptSongCatalog(catalogOf(songs));
    expect(ids(songsForLetter('one:the-letter', { verbatim: true }))).toBe('1');
    // song 2 says the same words, read aloud: never behind "Hear it sung" (Corbin 2026-12-23)
    expect(ids(songsForLetter('one:the-letter', { verbatim: true, spoken: true }))).toBe('2');
  });
  it('a sound finds the songs that have it first or second', () => {
    adoptSongCatalog(catalogOf(songs));
    expect(familiesFor({ style: 'rock' })).toHaveLength(2);
    expect(SongCatalog.styles()).toMatchObject({ rock: 'Rock', pop: 'Pop', spanish: 'Spanish' });
    expect(SongCatalog.styles()).not.toHaveProperty('world');
  });
  it('a queue saved with a tag of an older build still finds its songs', () => {
    adoptSongCatalog(catalogOf(songs));
    expect(ids(songQueue({ filter: { style: 'retro' } }))).toBe('5');
    expect(ids(songQueue({ filter: { style: 'spanish' } }))).toBe('6');
  });
  it('a song found to say a Letter goes to that Letter, its family with it', () => {
    adoptSongCatalog(catalogOf([row({ id: 'c46e76ffacc9', w: 'only', k: 'letter', lang: 'es', bs: 'inspired' })]));
    expect(SongCatalog.familyById('fam-c46e76ffacc9')).toMatchObject({ col: 'wtlb1', src: { k: 'letter', id: 'wtlb1:eternity-with-the-lord' } });
  });
});
