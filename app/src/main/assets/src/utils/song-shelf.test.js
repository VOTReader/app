// @ts-nocheck
/* A song's shelf line follows its sorted basis (bs), not its family's old collection (col) (hub 11-28: "A song we say
   is not sorted cannot carry a shelf name under it"). Not sorted yet shows no shelf at all; the media card's album
   falls back to the app's own "Songs of the Letters". A catalog with no bs keeps the col rule (song-catalog.test.js). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { adoptSongCatalog, _resetSongCatalogForTests, songById, songAlbumLabel, songShelfLabel, songTrack } from './song-catalog.js';
import { SONG_FIXTURE } from './song-catalog.fixture.js';

/** fam-a (col wtlb1), fam-b (col inspired), fam-c (col one), fam-d (col originals), each song given a basis. */
function sorted(bs) {
  return { ...SONG_FIXTURE, version: 'shelf.1', songs: SONG_FIXTURE.songs.map((s) => ({ ...s, bs: bs[s.id] || 'original', dv: 'sung' })) };
}

beforeEach(() => {
  _resetSongCatalogForTests();
  globalThis.COL_BY_KEY = new Map([['wtlb1', { label: 'Words To Live By: Part One' }], ['one', { label: 'Volume One' }]]);
});
afterEach(() => { delete globalThis.COL_BY_KEY; });

describe('a song\'s shelf line', () => {
  it('Not sorted yet carries no shelf, even in a family filed under Inspired', () => {
    adoptSongCatalog(sorted({ bbbbbbbbbbb1: 'unsorted' }));
    expect(songShelfLabel(songById('bbbbbbbbbbb1'))).toBe('');
    expect(songAlbumLabel(songById('bbbbbbbbbbb1'))).toBe('Songs of the Letters');
    expect(songTrack(songById('bbbbbbbbbbb1')).sub).toBe('Songs of the Letters');
  });

  it('each basis names its own shelf; a Letter\'s songs name their volume', () => {
    adoptSongCatalog(sorted({
      aaaaaaaaaaa1: 'letter-words', aaaaaaaaaaa2: 'letter-inspired', bbbbbbbbbbb1: 'prayer',
      ccccccccccc1: 'bible-words', ccccccccccc2: 'inspired', ddddddddddd1: 'original',
    }));
    expect(songShelfLabel(songById('aaaaaaaaaaa1'))).toBe('Words To Live By: Part One');
    expect(songShelfLabel(songById('aaaaaaaaaaa2'))).toBe('Words To Live By: Part One');
    expect(songShelfLabel(songById('bbbbbbbbbbb1'))).toBe('Flock prayers');   // filed under Inspired, sorted as a prayer
    expect(songShelfLabel(songById('ccccccccccc1'))).toBe('Bible songs');
    expect(songShelfLabel(songById('ccccccccccc2'))).toBe('Inspired by the letters');
    expect(songShelfLabel(songById('ddddddddddd1'))).toBe('Flock originals');
  });

  it('a Letter\'s song outside a known volume names no volume', () => {
    adoptSongCatalog(sorted({ bbbbbbbbbbb1: 'letter-words' }));
    expect(songShelfLabel(songById('bbbbbbbbbbb1'))).toBe('');
    expect(songAlbumLabel(songById('bbbbbbbbbbb1'))).toBe('Songs of the Letters');
  });

  it('a catalog with no basis keeps the collection rule', () => {
    adoptSongCatalog(SONG_FIXTURE);
    expect(songShelfLabel(songById('bbbbbbbbbbb1'))).toBe('Inspired by the letters');
    expect(songShelfLabel(songById('aaaaaaaaaaa1'))).toBe('Words To Live By: Part One');
  });
});
