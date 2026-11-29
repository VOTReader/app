// @ts-nocheck
/* songs-sort slice 1 (Corbin 2026-11-27, "if I want all the letters that are spoken ... download that playlist"):
   the two sets the Songs hub offers, read from the catalog's own fields (vs, dl, src) so a corrected catalog fills
   them with no app build. No count is fixed here beyond the fixture's own rows. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  SongCatalog, adoptSongCatalog, songsInSet, isShelfGuest, songMixLabel, songsInVolume, songMakers, isSongSet, basisOf, basisLabel, SONG_SETS, songsForKey, leadsOf, joinedSince,
  _resetSongCatalogForTests,
} from './song-catalog.js';
import { SONG_FIXTURE } from './song-catalog.fixture.js';

const song = (o) => ({
  t: 'Untitled', f: '', v: '', st: [], dl: 'sung', lang: 'en', src: { k: 'none', id: '', c: 'l' },
  d: 180, b: 3000000, sh: 1, cr: null, lyr: 0, rd: null, fs: '2025-09-21', hid: false, dup: null, ...o,
});
const fam = (o) => ({ n: 1, col: 'inspired', src: { k: 'none', id: '', c: 'l' }, lb: 'unknown', ...o });

/** One family per edge: each row says why it is in or out of 'words'. */
const EDGES = {
  schema: 1, version: 'sets.1', generated: '', readings: [], styles: {},
  songs: [
    song({ id: 'a00000000001', f: 'w', vs: true, src: { k: 'letter', id: 'one:a', c: 'h' } }),              // in: sung, vs, high link
    song({ id: 'a00000000002', f: 'w', vs: true, src: { k: 'letter', id: 'one:a', c: 'h' }, sh: 2 }),     // in, and the family's vfeat
    song({ id: 'a00000000003', f: 'w', vs: false, src: { k: 'letter', id: 'one:a', c: 'h' } }),            // out: not the Letter's words
    song({ id: 'b00000000001', f: 'b', vs: true, src: { k: 'bible', id: 'john:1', c: 'h' } }),             // out: the Bible's words
    song({ id: 'c00000000001', f: 'l', vs: true, src: { k: 'letter', id: 'one:b', c: 'l' } }),             // out: a low link is never shown
    song({ id: 'd00000000001', f: 's', vs: true, dl: 'spoken', src: { k: 'letter', id: 'one:c', c: 'm' } }), // out of words (spoken), in spoken
    song({ id: 'e00000000001', f: 'h', vs: true, hid: true, src: { k: 'letter', id: 'one:d', c: 'h' } }),  // out: hidden
    song({ id: 'f00000000001', f: 'u', dl: 'spoken' }),                                                    // in spoken: no link needed
  ],
  families: [
    fam({ id: 'w', t: 'W', feat: 'a00000000001', n: 3, col: 'one', vfeat: 'a00000000002' }),
    fam({ id: 'b', t: 'B', feat: 'b00000000001', col: 'bible' }),
    fam({ id: 'l', t: 'L', feat: 'c00000000001', col: 'one' }),
    fam({ id: 's', t: 'S', feat: 'd00000000001', col: 'one' }),
    fam({ id: 'h', t: 'H', feat: 'e00000000001', col: 'one' }),
    fam({ id: 'u', t: 'U', feat: 'f00000000001' }),
  ],
};

const ids = (list) => list.map((s) => s.id);

beforeEach(() => { _resetSongCatalogForTests(); });

describe('songsInSet', () => {
  it('names the sets the hub offers, and a maker\'s', () => {
    expect(SONG_SETS).toEqual(['words', 'spoken', 'about', 'inspired', 'bible', 'originals', 'prayers', 'unsorted']);
    expect(SongCatalog.songsInSet).toBe(songsInSet);
    expect(isSongSet('maker:Sky')).toBe(true);
    expect(isSongSet('maker:')).toBe(false);
    expect(isSongSet('shelf:inspired')).toBe(false);
  });

  it('words: only visible songs that sing a shown Letter\'s own words, the family\'s vfeat first', () => {
    adoptSongCatalog(EDGES);
    expect(ids(songsInSet('words'))).toEqual(['a00000000002', 'a00000000001']);
  });

  it('spoken: every visible spoken song, linked to a Letter or not', () => {
    adoptSongCatalog(EDGES);
    expect(ids(songsInSet('spoken'))).toEqual(['d00000000001', 'f00000000001']);
  });

  it('on the app\'s fixture: a1 and a2 (vfeat a1 first), then c2; the spoken one is b1', () => {
    adoptSongCatalog(SONG_FIXTURE);
    expect(ids(songsInSet('words'))).toEqual(['aaaaaaaaaaa1', 'aaaaaaaaaaa2', 'ccccccccccc2']);
    expect(ids(songsInSet('spoken'))).toEqual(['bbbbbbbbbbb1']);
  });

  it('an unknown set, or no catalog yet, is empty; a catalog with no bs fills no basis set', () => {
    expect(songsInSet('words')).toEqual([]);
    adoptSongCatalog(EDGES);
    expect(songsInSet('inspired')).toEqual([]);
    expect(songsInSet('unsorted')).toEqual([]);
    expect(songsInSet('nonsense')).toEqual([]);
    expect(songsInSet(undefined)).toEqual([]);
  });
});

/* songs-sort slice 2: the catalog's own basis (bs) and delivery (dv), catalog 2026-11-27.2157.2 on. */
const SORTED = {
  schema: 1, version: 'sets.2', generated: '', readings: [], styles: {},
  bases: { 'letter-words': 'A Letter\'s own words', original: 'Flock originals', bogus: 'never read' },
  songs: [
    song({ id: 'a00000000001', f: 'w', bs: 'letter-words', dv: 'sung', src: { k: 'letter', id: 'one:a', c: 'h' }, cr: 'Sky' }),
    song({ id: 'a00000000002', f: 'w', bs: 'letter-words', dv: 'spoken-music', dl: 'spoken', src: { k: 'letter', id: 'one:a', c: 'h' } }),
    song({ id: 'a00000000003', f: 'w', bs: 'letter-inspired', dv: 'sung', src: { k: 'letter', id: 'one:a', c: 'h' }, cr: 'Sky' }),
    song({ id: 'b00000000001', f: 'b', bs: 'bible-words', dv: 'sung', vs: true, src: { k: 'bible', id: 'john:1', c: 'h' } }),
    song({ id: 'b00000000002', f: 'b', bs: 'bible-inspired', dv: 'sung' }),
    song({ id: 'e00000000001', f: 'g', bs: 'inspired', dv: 'spoken-music', dl: 'spoken', cr: 'Ana' }),
    song({ id: 'f00000000001', f: 'o', bs: 'original', dv: 'sung', cr: 'Ana' }),
    song({ id: 'c00000000001', f: 'p', bs: 'prayer', dv: 'sung' }),
    song({ id: 'd00000000001', f: 'u', bs: 'unsorted', dv: 'sung', vs: true, src: { k: 'letter', id: 'one:b', c: 'h' } }),
    song({ id: 'ab0000000001', f: 'x', bs: 'made-up', dv: 'sung', hid: false }),
    song({ id: 'ae0000000001', f: 'h', bs: 'original', dv: 'sung', hid: true, cr: 'Hidden' }),
  ],
  families: [
    fam({ id: 'w', t: 'W', feat: 'a00000000001', n: 3, col: 'one', vfeat: 'a00000000001' }),
    fam({ id: 'b', t: 'B', feat: 'b00000000001', n: 2, col: 'bible' }),
    fam({ id: 'g', t: 'G', feat: 'e00000000001' }),
    fam({ id: 'o', t: 'O', feat: 'f00000000001', col: 'originals' }),
    fam({ id: 'p', t: 'P', feat: 'c00000000001', col: 'prayers' }),
    fam({ id: 'u', t: 'U', feat: 'd00000000001', col: 'one' }),
    fam({ id: 'x', t: 'X', feat: 'ab0000000001' }),
    fam({ id: 'h', t: 'H', feat: 'ae0000000001', col: 'originals' }),
  ],
};

describe('the sets on bs and dv', () => {
  beforeEach(() => { adoptSongCatalog(SORTED); });

  it('words is bs letter-words and not spoken; the vs gate alone no longer decides it', () => {
    expect(ids(songsInSet('words'))).toEqual(['a00000000001']);
  });

  it('spoken is every dv spoken-*, whatever its basis', () => {
    expect(ids(songsInSet('spoken'))).toEqual(['a00000000002', 'e00000000001']);
  });

  it('each basis set holds only its own basis; unsorted is never inspired', () => {
    expect(ids(songsInSet('about'))).toEqual(['a00000000003']);
    expect(ids(songsInSet('bible'))).toEqual(['b00000000001', 'b00000000002']);
    expect(ids(songsInSet('inspired'))).toEqual(['e00000000001']);
    expect(ids(songsInSet('originals'))).toEqual(['f00000000001']);
    expect(ids(songsInSet('prayers'))).toEqual(['c00000000001']);
    expect(ids(songsInSet('unsorted'))).toEqual(['d00000000001']);
  });

  it('a basis this build does not know is no basis', () => {
    expect(basisOf(SongCatalog.songById('ab0000000001'))).toBe('');
    for (const name of SONG_SETS) expect(ids(songsInSet(name))).not.toContain('ab0000000001');
  });

  it('makers: credited, visible songs counted by family, most first; a maker set holds their songs', () => {
    expect(songMakers()).toEqual([{ name: 'Ana', n: 2 }, { name: 'Sky', n: 1 }]);
    expect(ids(songsInSet('maker:Sky'))).toEqual(['a00000000001', 'a00000000003']);
    expect(songsInSet('maker:Hidden')).toEqual([]);
  });

  it('a volume splits into the Letter\'s words (sung or spoken) and about the Letter', () => {
    expect(ids(songsInVolume('one', 'words'))).toEqual(['a00000000001', 'a00000000002']);
    expect(ids(songsInVolume('one', 'about'))).toEqual(['a00000000003']);
    expect(ids(songsInVolume('one', 'all'))).toEqual(['a00000000001', 'a00000000002', 'a00000000003', 'd00000000001']);
    expect(songsInVolume('', 'all')).toEqual([]);
  });

  it('basis words come from the catalog, only for a basis it knows', () => {
    expect(basisLabel('letter-words')).toBe('A Letter\'s own words');
    expect(basisLabel('bogus')).toBe('');
    expect(basisLabel('prayer')).toBe('');
  });
});

describe('a kept playlist by its key', () => {
  beforeEach(() => { adoptSongCatalog(SORTED); });

  it('reads a set, a maker, a volume and a volume split; one of each takes each family\'s lead', () => {
    expect(ids(songsForKey('maker:Sky', false))).toEqual(['a00000000001', 'a00000000003']);
    expect(ids(songsForKey('maker:Sky', true))).toEqual(['a00000000001']);
    expect(ids(songsForKey('col:one:words', false))).toEqual(['a00000000001', 'a00000000002']);
    expect(ids(songsForKey('col:one', true))).toEqual(['a00000000001', 'd00000000001']);
    expect(ids(songsForKey('bible', true))).toEqual(['b00000000001']);
    expect(songsForKey('col:one:bogus', false)).toEqual([]);
    expect(songsForKey(7, false)).toEqual([]);
    expect(ids(leadsOf(songsInSet('bible')))).toEqual(['b00000000001']);
  });

  it('joinedSince: songs first seen on a later day than the keep, none for no date', () => {
    const list = [{ id: '1', fs: '2026-11-27' }, { id: '2', fs: '2026-11-28' }, { id: '3', fs: '' }, { id: '4', fs: '2026-11-29T01:00:00Z' }];
    expect(joinedSince(list, Date.parse('2026-11-27T20:00:00Z')).map((s) => s.id)).toEqual(['2', '4']);
    expect(joinedSince(list, 0)).toEqual([]);
  });
});

/* hybrids (songs-sort 11-28, catalog 2166): bs the words a song quotes, bs2 the inspired basis beside them. One song,
   on both shelves; the publisher's zips are built from bs alone. */
const HYBRID = {
  ...SORTED, version: 'sets.3',
  songs: SORTED.songs.concat([
    song({ id: 'aa0000000001', f: 'y', bs: 'letter-words', bs2: 'letter-inspired', dv: 'sung', src: { k: 'letter', id: 'one:c', c: 'h' } }),
    song({ id: 'aa0000000002', f: 'z', bs: 'letter-words', bs2: 'inspired', dv: 'sung', src: { k: 'letter', id: 'one:d', c: 'h' } }),
    song({ id: 'ba0000000001', f: 'q', bs: 'bible-words', bs2: 'bible-inspired', dv: 'sung' }),
    song({ id: 'ac0000000001', f: 'r', bs: 'letter-words', bs2: 'letter-words', dv: 'sung', src: { k: 'letter', id: 'one:e', c: 'h' } }),
    song({ id: 'ac0000000002', f: 'r', bs: 'letter-words', bs2: 'made-up', dv: 'sung', src: { k: 'letter', id: 'one:e', c: 'h' } }),
    song({ id: 'ac0000000003', f: 'r', bs: 'letter-words', bs2: 'unsorted', dv: 'sung', src: { k: 'letter', id: 'one:e', c: 'h' } }),
    song({ id: 'ac0000000004', f: 'r', bs: 'made-up', bs2: 'inspired', dv: 'sung', src: { k: 'letter', id: 'one:e', c: 'h' } }),
  ]),
  families: SORTED.families.concat([
    fam({ id: 'y', t: 'Y', feat: 'aa0000000001', col: 'one' }), fam({ id: 'z', t: 'Z', feat: 'aa0000000002', col: 'one' }),
    fam({ id: 'q', t: 'Q', feat: 'ba0000000001', col: 'bible' }), fam({ id: 'r', t: 'R', feat: 'ac0000000001', n: 4, col: 'one' }),
  ]),
};

describe('hybrids: a second basis (bs2)', () => {
  beforeEach(() => { adoptSongCatalog(HYBRID); });

  it('reads bs2 only as a known sorted basis different from bs, beside a known bs', () => {
    expect(SongCatalog.songById('aa0000000001').bs2).toBe('letter-inspired');
    expect(SongCatalog.songById('aa0000000002').bs2).toBe('inspired');
    for (const id of ['ac0000000001', 'ac0000000002', 'ac0000000003', 'ac0000000004', 'a00000000001']) expect(SongCatalog.songById(id).bs2).toBe('');
  });

  it('a hybrid is on its words shelf and its inspired shelf, once on each, and the counts include it', () => {
    expect(ids(songsInSet('words'))).toContain('aa0000000001');
    expect(ids(songsInSet('words'))).toContain('aa0000000002');
    expect(ids(songsInSet('about'))).toEqual(['a00000000003', 'aa0000000001']);
    expect(ids(songsInSet('inspired'))).toEqual(['e00000000001', 'aa0000000002']);
    expect(ids(songsInSet('bible'))).toEqual(['b00000000001', 'b00000000002', 'ba0000000001']);
    expect(ids(songsInVolume('one', 'about'))).toEqual(['a00000000003', 'aa0000000001']);
    expect(ids(songsInVolume('one', 'words'))).toContain('aa0000000001');
    expect(ids(songsForKey('col:one:about', true))).toEqual(['a00000000003', 'aa0000000001']);
    for (const name of SONG_SETS) { const l = ids(songsInSet(name)); expect(new Set(l).size).toBe(l.length); }
  });

  it('it is one song: the same object on both shelves, so liked, kept, played and downloaded state (by id) is shared', () => {
    const a = songsInSet('words').find((x) => x.id === 'aa0000000001');
    const b = songsInSet('about').find((x) => x.id === 'aa0000000001');
    expect(a).toBe(b);
    expect(a).toBe(SongCatalog.songById('aa0000000001'));
    expect(SongCatalog.songShelfLabel(a)).toBe(SongCatalog.songShelfLabel(SongCatalog.songById('a00000000001')));
  });

  it('a guest is a song on a playlist only by its bs2: not in that playlist\'s zip', () => {
    const h = SongCatalog.songById('aa0000000001');
    expect(isShelfGuest('about', h)).toBe(true);
    expect(isShelfGuest('col:one:about', h)).toBe(true);
    expect(isShelfGuest('words', h)).toBe(false);
    expect(isShelfGuest('col:one:words', h)).toBe(false);
    expect(isShelfGuest('col:one', h)).toBe(false);
    expect(isShelfGuest('inspired', SongCatalog.songById('aa0000000002'))).toBe(true);
    // both its bases are on the Bible shelf: it is in that zip by its first
    expect(isShelfGuest('bible', SongCatalog.songById('ba0000000001'))).toBe(false);
    expect(isShelfGuest('about', SongCatalog.songById('a00000000003'))).toBe(false);
    expect(isShelfGuest('about', null)).toBe(false);
  });

  it('the mark: partly the Letter\'s words, partly Bible words, nothing for a song with one basis', () => {
    expect(songMixLabel(SongCatalog.songById('aa0000000001'))).toBe("Partly the Letter's words");
    expect(songMixLabel(SongCatalog.songById('aa0000000002'))).toBe("Partly the Letter's words");
    expect(songMixLabel(SongCatalog.songById('ba0000000001'))).toBe('Partly Bible words');
    expect(songMixLabel(SongCatalog.songById('a00000000001'))).toBe('');
    expect(songMixLabel(null)).toBe('');
  });
});
