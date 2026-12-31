// @ts-nocheck
/* songs-sort slice 1 (Corbin 2026-11-27, "if I want all the letters that are spoken ... download that playlist"):
   the two sets the Songs hub offers, read from the catalog's own fields (vs, dl, src) so a corrected catalog fills
   them with no app build. No count is fixed here beyond the fixture's own rows. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  SongCatalog, adoptSongCatalog, songsInSet, songTier, rankFamilies, songMixLabel, songsInVolume, songMakers, isSongSet, isPlaylistKey, basisOf,
  SONG_SETS, songsForKey, songsForLetter, leadsOf, joinedSince, _resetSongCatalogForTests,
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
  it('names the sets the hub offers, closest to the Word first, an older build\'s set, and a maker\'s', () => {
    expect(SONG_SETS).toEqual(['words', 'spoken', 'scripture', 'partly', 'about', 'inspired', 'passage', 'originals', 'prayers', 'unsorted']);
    expect(isSongSet('maker:Sky')).toBe(true);
    expect(isSongSet('maker:')).toBe(false);
    expect(isSongSet('shelf:inspired')).toBe(false);
    // 'bible' (Scripture's words and songs about a passage, 11-27 to 12-01) is still read for a playlist kept or shared then
    expect(isSongSet('bible')).toBe(true);
    expect(isPlaylistKey('bible')).toBe(true);
    expect(SONG_SETS).not.toContain('bible');
  });

  it('words: only visible songs that sing a shown Letter\'s own words, the family\'s vfeat first', () => {
    adoptSongCatalog(EDGES);
    expect(ids(songsInSet('words'))).toEqual(['a00000000002', 'a00000000001']);
  });

  it('spoken: a shown Letter\'s own words, spoken; an older catalog names no other spoken song the Word', () => {
    adoptSongCatalog(EDGES);
    expect(ids(songsInSet('spoken'))).toEqual(['d00000000001']);
  });

  it('on the app\'s fixture: Volume One\'s c2 before Words to Live By\'s a1 and a2 (vfeat a1 first); b1 is not the Word', () => {
    adoptSongCatalog(SONG_FIXTURE);
    expect(ids(songsInSet('words'))).toEqual(['ccccccccccc2', 'aaaaaaaaaaa1', 'aaaaaaaaaaa2']);
    expect(ids(songsInSet('spoken'))).toEqual([]);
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

  it('spoken is the Word spoken (dv spoken-*); a spoken song in the maker\'s own words is on its own basis\'s set', () => {
    expect(ids(songsInSet('spoken'))).toEqual(['a00000000002']);
    expect(ids(songsInSet('inspired'))).toEqual(['e00000000001']);
  });

  it('each basis set holds only its own basis; unsorted is never inspired; Scripture\'s words and a passage part', () => {
    expect(ids(songsInSet('about'))).toEqual(['a00000000003']);
    expect(ids(songsInSet('scripture'))).toEqual(['b00000000001']);
    expect(ids(songsInSet('passage'))).toEqual(['b00000000002']);
    expect(ids(songsInSet('bible'))).toEqual(['b00000000001', 'b00000000002']);
    expect(ids(songsInSet('originals'))).toEqual(['f00000000001']);
    expect(ids(songsInSet('prayers'))).toEqual(['c00000000001']);
    expect(ids(songsInSet('unsorted'))).toEqual(['d00000000001']);
  });

  it('every sorted, visible song is on exactly one of the hub\'s sets', () => {
    const seen = new Map();
    for (const name of SONG_SETS) for (const s of songsInSet(name)) seen.set(s.id, (seen.get(s.id) || 0) + 1);
    const sorted = SongCatalog.songs().filter((s) => !s.hid && s.sh && basisOf(s));
    for (const s of sorted) expect([s.id, seen.get(s.id)]).toEqual([s.id, 1]);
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
});

describe('a kept playlist by its key', () => {
  beforeEach(() => { adoptSongCatalog(SORTED); });

  it('reads a set, a maker, a volume and a volume split; one of each takes each song\'s lead', () => {
    expect(ids(songsForKey('maker:Sky', false))).toEqual(['a00000000001', 'a00000000003']);
    expect(ids(songsForKey('maker:Sky', true))).toEqual(['a00000000001']);
    expect(ids(songsForKey('col:one:words', false))).toEqual(['a00000000001', 'a00000000002']);
    expect(ids(songsForKey('col:one', true))).toEqual(['a00000000001', 'd00000000001']);
    expect(ids(songsForKey('bible', true)), 'one title: Scripture\'s words, and a song about them').toEqual(['b00000000001', 'b00000000002']);
    expect(ids(songsForKey('scripture', true))).toEqual(['b00000000001']);
    expect(ids(songsForKey('passage', true))).toEqual(['b00000000002']);
    expect(songsForKey('col:one:bogus', false)).toEqual([]);
    expect(songsForKey(7, false)).toEqual([]);
    expect(ids(leadsOf(songsInSet('words')))).toEqual(['a00000000001']);
  });

  it('joinedSince: songs first seen on a later day than the keep, none for no date', () => {
    const list = [{ id: '1', fs: '2026-11-27' }, { id: '2', fs: '2026-11-28' }, { id: '3', fs: '' }, { id: '4', fs: '2026-11-29T01:00:00Z' }];
    expect(joinedSince(list, Date.parse('2026-11-27T20:00:00Z')).map((s) => s.id)).toEqual(['2', '4']);
    expect(joinedSince(list, 0)).toEqual([]);
  });
});

/* hybrids (songs-sort 11-28, catalog 2166): bs the words a song quotes, bs2 the inspired basis beside them. Since
   12-02 (Corbin: "strictly on the word, then the word with music, hybrids, etc") a hybrid is on Partly the Word, its
   own set after the Word's, and no other; a volume's chips still find it by either basis. */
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

  it('a hybrid is on Partly the Word and no other set; a volume\'s chips find it by either basis, closest to the Word first', () => {
    expect(ids(songsInSet('partly'))).toEqual(['aa0000000001', 'aa0000000002', 'ba0000000001']);
    for (const name of ['words', 'spoken', 'scripture', 'about', 'inspired', 'passage']) {
      expect(ids(songsInSet(name))).not.toContain('aa0000000001');
      expect(ids(songsInSet(name))).not.toContain('aa0000000002');
      expect(ids(songsInSet(name))).not.toContain('ba0000000001');
    }
    expect(ids(songsInSet('about'))).toEqual(['a00000000003']);
    expect(ids(songsInSet('inspired'))).toEqual(['e00000000001']);
    // an older build's Bible songs still holds every song with a Bible basis, the Word's own words first
    expect(ids(songsInSet('bible'))).toEqual(['b00000000001', 'ba0000000001', 'b00000000002']);
    expect(ids(songsInVolume('one', 'about'))).toEqual(['aa0000000001', 'a00000000003']);
    expect(ids(songsInVolume('one', 'words'))).toContain('aa0000000001');
    expect(ids(songsForKey('col:one:about', true))).toEqual(['aa0000000001', 'a00000000003']);
    for (const name of SONG_SETS) { const l = ids(songsInSet(name)); expect(new Set(l).size).toBe(l.length); }
  });

  it('it is one song: the same object on its set and on a volume\'s chips, so liked, kept, played and downloaded state is shared', () => {
    const a = songsInSet('partly').find((x) => x.id === 'aa0000000001');
    const b = songsInVolume('one', 'about').find((x) => x.id === 'aa0000000001');
    expect(a).toBe(b);
    expect(a).toBe(SongCatalog.songById('aa0000000001'));
    expect(SongCatalog.songShelfLabel(a)).toBe(SongCatalog.songShelfLabel(SongCatalog.songById('a00000000001')));
  });

  it('songTier: the one set a song is on', () => {
    const at = (id) => songTier(SongCatalog.songById(id));
    expect(at('a00000000001')).toBe('words');
    expect(at('a00000000002')).toBe('spoken');
    expect(at('a00000000003')).toBe('about');
    expect(at('b00000000001')).toBe('scripture');
    expect(at('b00000000002')).toBe('passage');
    expect(at('aa0000000001')).toBe('partly');
    expect(at('ba0000000001')).toBe('partly');
    expect(at('e00000000001')).toBe('inspired');
    expect(at('d00000000001')).toBe('unsorted');
    expect(at('ab0000000001')).toBe('');
    expect(songTier(null)).toBe('');
    expect(SongCatalog.songTier).toBe(songTier);
  });

  it('the mark: partly the Letter\'s words, partly Bible words, nothing for a song with one basis', () => {
    expect(songMixLabel(SongCatalog.songById('aa0000000001'))).toBe('Partly the Letter’s words');
    expect(songMixLabel(SongCatalog.songById('aa0000000002'))).toBe('Partly the Letter’s words');
    expect(songMixLabel(SongCatalog.songById('ba0000000001'))).toBe('Partly Bible words');
    expect(songMixLabel(SongCatalog.songById('a00000000001'))).toBe('');
    expect(songMixLabel(null)).toBe('');
  });
});

/* The Word's own words in one song (a Letter's and Scripture's), and a song a reviewer settled with an unsorted bs. */
describe('songTier edges', () => {
  it('a Letter\'s and Scripture\'s words together are the Word (no mark), spoken or sung; an unsorted bs gives way to bs2', () => {
    adoptSongCatalog({
      ...SORTED, version: 'sets.4',
      songs: [
        song({ id: 'ad0000000001', f: 'k', bs: 'letter-words', bs2: 'bible-words', dv: 'sung' }),
        song({ id: 'ad0000000002', f: 'k', bs: 'bible-words', bs2: 'letter-words', dv: 'spoken-music', dl: 'spoken' }),
        song({ id: 'ad0000000003', f: 'm', bs: 'bible-words', dv: 'spoken-music', dl: 'spoken' }),
        song({ id: 'ad0000000004', f: 'n', bs: 'unsorted', bs2: 'inspired', dv: 'sung' }),
        song({ id: 'ad0000000005', f: 'n', bs: 'original', bs2: 'letter-words', dv: 'sung' }),
      ],
      families: [fam({ id: 'k', t: 'K', feat: 'ad0000000001' }), fam({ id: 'm', t: 'M', feat: 'ad0000000003' }), fam({ id: 'n', t: 'N', feat: 'ad0000000004' })],
    });
    const at = (id) => songTier(SongCatalog.songById(id));
    expect(at('ad0000000001')).toBe('words');
    expect(at('ad0000000002')).toBe('spoken');
    expect(at('ad0000000003')).toBe('spoken');
    expect(at('ad0000000004')).toBe('inspired');
    expect(at('ad0000000005')).toBe('partly');
    expect(songMixLabel(SongCatalog.songById('ad0000000001'))).toBe('');
    expect(songMixLabel(SongCatalog.songById('ad0000000005'))).toBe('Partly the Letter’s words');
  });
});

/* The order of a list (Corbin 2026-12-02: "the sorting is also just sort of, poor"): closest to the Word first, then
   where the words come from (a Letter in reading order, Scripture in canon order), then A to Z. */
const ORDER = {
  schema: 1, version: 'order.1', generated: '', readings: [], styles: {},
  songs: [
    song({ id: '0a0000000001', f: 'n1', t: '30.4 My Watchmen Are Sent', bs: 'inspired', cr: 'Trent' }),
    song({ id: '0a0000000002', f: 'n2', t: 'Abide', bs: 'inspired', cr: 'Trent' }),
    song({ id: '0a0000000003', f: 'n3', t: '_The Origin of Life_', bs: 'inspired' }),
    song({ id: '0a0000000004', f: 'n4', t: 'zion Rising', bs: 'inspired' }),
    song({ id: '0b0000000001', f: 'l1', t: 'Second', bs: 'letter-words', src: { k: 'letter', id: 'one:second', c: 'h' }, cr: 'Trent' }),
    song({ id: '0b0000000002', f: 'l2', t: 'A First', bs: 'letter-words', src: { k: 'letter', id: 'one:first', c: 'h' } }),
    song({ id: '0b0000000003', f: 'l3', t: 'Rebuke', bs: 'letter-words', src: { k: 'letter', id: 'rebuke:r', c: 'h' } }),
    song({ id: '0b0000000004', f: 'l4', t: 'Aaa Low Link', bs: 'letter-words', src: { k: 'letter', id: 'one:first', c: 'l' } }),
    song({ id: '0c0000000001', f: 'p1', t: 'Psalm', bs: 'bible-words', src: { k: 'bible', id: 'psalms:23', c: 'h' } }),
    song({ id: '0c0000000002', f: 'p2', t: 'Genesis', bs: 'bible-words', src: { k: 'bible', id: 'genesis:1', c: 'h' } }),
    song({ id: '0c0000000003', f: 'p3', t: 'Matthew', bs: 'bible-words', src: { k: 'bible', id: 'matthew-plain:5', c: 'm' } }),
    song({ id: '0c0000000004', f: 'p4', t: 'Psalm Later', bs: 'bible-words', src: { k: 'bible', id: 'psalms:119', c: 'h' } }),
    song({ id: '0d0000000001', f: 'h1', t: 'Hybrid', bs: 'letter-words', bs2: 'inspired', src: { k: 'letter', id: 'one:first', c: 'h' }, cr: 'Trent' }),
    song({ id: '0e0000000001', f: 'o1', t: 'Own', bs: 'original', cr: 'Trent' }),
    song({ id: '0e0000000002', f: 'a1', t: 'About First', bs: 'letter-inspired', src: { k: 'letter', id: 'one:first', c: 'h' }, cr: 'Trent' }),
  ],
  families: [],
};
for (const s of ORDER.songs) ORDER.families.push(fam({ id: s.f, t: s.t, feat: s.id, col: s.src.k === 'letter' ? s.src.id.split(':')[0] : 'inspired' }));

describe('the order of a list', () => {
  const g = /** @type {any} */ (globalThis);
  const saved = {};
  beforeEach(() => {
    saved.reg = g.COL_BY_KEY; saved.arr = g.colLetterArr;
    delete g.COL_BY_KEY; delete g.colLetterArr;
    adoptSongCatalog(ORDER);
    return () => { g.COL_BY_KEY = saved.reg; g.colLetterArr = saved.arr; };
  });

  it('A to Z by title, marks before the first word ignored, a title opening with a number after the words', () => {
    expect(ids(songsInSet('inspired'))).toEqual(['0a0000000002', '0a0000000003', '0a0000000004', '0a0000000001']);
  });

  it('a Letter\'s songs in reading order once the letters load; A to Z within a volume before (and in a tool with none)', () => {
    // before: Volume One A to Z ("A First", then "Aaa Low Link": a low link reads as none, after the shown ones), then the Rebuke
    expect(ids(songsInSet('words'))).toEqual(['0b0000000002', '0b0000000001', '0b0000000003', '0b0000000004']);
    const letters = { one: [{ id: 'second' }, { id: 'first' }], rebuke: [{ id: 'r' }] };
    g.COL_BY_KEY = new Map(Object.keys(letters).map((k) => [k, { key: k }]));
    g.colLetterArr = (entry) => letters[entry.key] || [];
    expect(ids(songsInSet('words'))).toEqual(['0b0000000001', '0b0000000002', '0b0000000003', '0b0000000004']);
  });

  it('Scripture in canon order, chapter by chapter', () => {
    expect(ids(songsInSet('scripture'))).toEqual(['0c0000000002', '0c0000000001', '0c0000000004', '0c0000000003']);
  });

  it('a maker\'s songs closest to the Word first: the Letter\'s words, a hybrid, about a Letter, inspired, the flock\'s own', () => {
    expect(ids(songsInSet('maker:Trent'))).toEqual(['0b0000000001', '0d0000000001', '0e0000000002', '0a0000000002', '0a0000000001', '0e0000000001']);
  });

  it('one Letter\'s songs closest to the Word first; rankFamilies orders a search the same way', () => {
    expect(ids(songsForLetter('one:first'))).toEqual(['0b0000000002', '0d0000000001', '0e0000000002']);
    const fams = ['o1', 'n2', 'h1', 'l2', 'p2'].map((id) => SongCatalog.familyById(id));
    expect(rankFamilies(fams).map((f) => f.id)).toEqual(['l2', 'p2', 'h1', 'n2', 'o1']);
    expect(rankFamilies(null)).toEqual([]);
  });

  it('a volume reads its Letters in order, each Letter\'s songs closest to the Word first', () => {
    g.COL_BY_KEY = new Map([['one', { key: 'one' }]]);
    g.colLetterArr = () => [{ id: 'first' }, { id: 'second' }];
    expect(ids(songsInVolume('one', 'all'))).toEqual(['0b0000000002', '0d0000000001', '0e0000000002', '0b0000000001']);   // a low link says nothing: no volume
  });

  it('a song stands under the volume its own line names, whatever its family was filed under; the opening page\'s first (songs-5, songs-16)', () => {
    const of = (id, f, letter) => song({ id, f, t: id, bs: 'letter-words', src: { k: 'letter', id: letter, c: 'h' } });
    adoptSongCatalog({ ...ORDER, version: 'order.2', songs: [of('f10000000001', 'x', 'five:late'), of('f10000000002', 'x', 'seven:mine'), of('f10000000003', 'y', 'five:open')],
      families: [fam({ id: 'x', t: 'My Witnesses', feat: 'f10000000001', col: 'five', src: { k: 'letter', id: 'five:late', c: 'h' } }), fam({ id: 'y', t: 'Opening', feat: 'f10000000003', col: 'five' })] });
    const letters = { five: [{ id: 'early' }, { id: 'late' }], seven: [{ id: 'mine' }] };
    g.COL_BY_KEY = new Map(Object.keys(letters).map((k) => [k, { key: k, label: 'Volume ' + k }]));
    g.colLetterArr = (entry) => letters[entry.key];
    g.colPreface = (entry) => (entry.key === 'five' ? { id: 'open' } : null);
    expect(ids(songsInVolume('five', 'all'))).toEqual(['f10000000003', 'f10000000001']);
    expect(ids(songsInVolume('seven', 'all'))).toEqual(['f10000000002']);
    expect(SongCatalog.songShelfLabel(SongCatalog.songById('f10000000002'))).toBe('Volume seven');
    delete g.colPreface;
  });

  it('a song alone goes by its own title, one with versions by its family\'s (songs-8)', () => {
    adoptSongCatalog({ ...ORDER, version: 'order.3', songs: [song({ id: 'f20000000001', f: 'x', t: 'More Than The Asking' }), song({ id: 'f20000000002', f: 'y', t: 'Two (take 1)' }), song({ id: 'f20000000003', f: 'y', t: 'Two (take 2)' })],
      families: [fam({ id: 'x', t: 'More Than the Asking', feat: 'f20000000001' }), fam({ id: 'y', t: 'Two', feat: 'f20000000002' })] });
    expect(['f20000000001', 'f20000000002'].map((id) => SongCatalog.songTitle(SongCatalog.songById(id)))).toEqual(['More Than The Asking', 'Two']);
  });

  it('those in another language go by their own name, not by the English one of the songs they are filed with', () => {
    const src = { k: 'letter', id: 'wtlb1:come', c: 'h' }, es = { lang: 'es', src, bs: 'letter-words' };
    adoptSongCatalog({ ...ORDER, version: 'order.4', songs: [song({ id: 'f30000000001', f: 'c', t: 'Come (take 2)', src, bs: 'letter-words' }), song({ id: 'f30000000002', f: 'c', t: 'Come', src, bs: 'letter-words' }),
      song({ id: 'f30000000003', f: 'c', t: 'Ven', ...es }), song({ id: 'f30000000004', f: 'c', t: 'Ven (take 2)', ...es })],
      families: [fam({ id: 'c', t: 'Come', feat: 'f30000000002' })] });
    expect(['f30000000001', 'f30000000002', 'f30000000003', 'f30000000004'].map((id) => SongCatalog.songTitle(SongCatalog.songById(id)))).toEqual(['Come', 'Come', 'Ven', 'Ven']);
  });
});
