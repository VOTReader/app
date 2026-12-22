/*
   AudioSongsScreen -- Songs of the Letters (README §3.2-3.3, L2; pictures
   final-01, final-02, final-07).

   ONE routed screen ('audio-library-songs') drawing the top frame of a small
   stack kept in the tab's audioColKey (utils/songs-route.js): the hub, a
   collection's or shelf's list. Back pops a frame; screen-routes owns the
   stack and the way out.

   Songs are not scripture and not readings (README §1): nothing here gives
   read credit or touches a letter's key. Every sound goes through the one
   player (AudioPlayer.playSongs); every row's ▶ reads the player's state.

   Cluster H (bundle-d since lz1; lazy bundle-h before) with the rest of the
   Listening Library. The
   catalog store, the player, the song pieces (cover, round play, clock,
   icons, choice sheet) and the route helpers stay in bundle-d and are read
   here as FREE GLOBALS — one catalog, one player.
*/

import { deviceCopy } from '../../utils/device-word.js';
import { SongPage } from './SongPage.jsx';
import { ReadWithMusic, readingLetters } from './ReadWithMusic.jsx';
import { OfflineNote } from '../components/OfflineAudioControls.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { EmptyState, LeadCard, ListGroup, ListRow, SectionLabel, UiButton } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { SongFilesAction, SongFilesSheet, SongFilesAllRow, SongFilesAllSheet } from '../components/SongFilesParts.jsx';
import { OWN_LETTER_COLS } from '../../data/scripture-resolution.js';
import { useStoreVersionByName } from '../../hooks/use-store-version.js';
import { shareText } from '../../utils/copy-share.js';
import { PUBLIC_APP_URL } from '../../utils/passage-link.js';
import { songsFrameOfKey } from '../../utils/songs-route.js';
import { SongFiles } from '../../utils/song-files.js';
import { isGenre } from '../../utils/song-sort.js';
import { useRouteSubpage } from '../../hooks/use-route-focus.js';

/** Sounds shown on the hub before "All N sounds". */
const SOUNDS_SHOWN = 8;
/** Offered beside the sounds, by the catalog's own names: what a listener asks for that is not a sound. */
const ALSO = ['spanish', 'instrumental'];
/** A list shorter than this needs no chips to find a song in. */
const CHIPS_FROM = 12;
const NEW_TOTAL = 10;
/* sy4-3 (Corbin 2026-10-22, pictures calls/song-voting-mockups 01-04): All-time loved and New as shelves of
   tiles on the hub, each with See all: one page, two tabs. All-time loved = liked most, ranked by the daily
   votes.json (best version per family); New = newest by first-seen date. A family shows once. No numbers.
   Popular (liked lately) is gone (Corbin 10-30: "get rid of the popular among users surface"). */
/** Covers on a hub shelf's rail (songs-modern: the rail scrolls sideways); See all opens the rest. */
const SHELF_TILES = 10;
/** A shelf offers See all once it holds more than a phone shows without scrolling the rail. */
const RAIL_PEEK = 3;
/** Rows on the See all page's New tab. */
const NEW_PAGE = 50;
/** All-time loved stays hidden while it has fewer songs than this (sv-mock README: "too thin"). */
const LOVED_MIN = 3;
const TOP_TABS = [
  { v: 'loved', label: 'All-time loved', line: 'Songs listeners have loved most', play: 'All-time loved' },
  { v: 'new', label: 'New', line: 'Newest songs first', play: 'New from the flock' },
];
const SHELVES = [
  { v: 'shelf:inspired', title: 'Inspired by the Letters', cols: ['inspired'] },
  { v: 'shelf:bible', title: 'Bible songs', cols: ['bible'] },
  { v: 'shelf:originals', title: 'Flock originals and prayers', cols: ['originals', 'prayers'] },
];
/* Word first (Corbin 2026-12-02: "the most important (based strictly on the word, then the word with music, hybrids,
   etc) surfaced immediately and just regular flock songs later down"; Timothy's playlists, #music-and-videos 11-27/28:
   the songs that use the Letters' and the Bible's actual words, the spoken ones, and the hybrids he approved). The
   songs whose every word is His come first and stand apart (Corbin 2026-12-22: "songs that are just readings of
   letters of His word, nothing added word wise ... are special"; "The Lord's Word only" is the flock's own name for
   them), then the hybrids, then the rest. A song is on exactly one set (SongCatalog.songTier, from what its words were
   proved to be: song-sort.js); 'only' is the first three together. `line` is the hub row's, `about` the set page's.
   A `hidden` set has no row on the hub: Not sorted yet (Corbin: no need to surface it), and an older build's Bible
   songs, still read for a playlist kept or a link shared then. */
const SECTIONS = [
  { id: 'only', label: 'The Lord’s Word only' },
  { id: 'partly', label: 'Partly the Word' },
  { id: 'own', label: 'In the flock’s own words' },
];
const ONLY = 'only';
const SETS = [
  { name: 'words', sec: 'only', title: 'The Letters, sung', line: '', about: 'Songs that sing a Letter, word for word.' },
  { name: 'spoken', sec: 'only', title: 'Spoken word', line: '', about: 'A Letter or Scripture, read aloud over music.' },
  { name: 'scripture', sec: 'only', title: 'Scripture, sung', line: '', about: 'Songs that sing Scripture, word for word.' },
  { name: 'partly', sec: 'partly', title: 'Partly the Word', line: 'The maker’s own song, quoting a Letter or Scripture', about: 'Songs in the maker’s own words that quote a Letter, or Scripture.', eyebrow: 'His words and the maker’s' },
  { name: 'about', sec: 'own', title: 'About a Letter', line: 'One Letter’s message, retold', about: 'Songs about one Letter, in the maker’s own words.' },
  { name: 'inspired', sec: 'own', title: 'Inspired by the Letters', line: 'Grown out of the Letters', about: 'Songs the Letters inspired, in the makers’ own words.' },
  { name: 'passage', sec: 'own', title: 'About a Bible passage', line: 'A passage retold', about: 'Songs about a Bible passage, in the maker’s own words.' },
  { name: 'prayers', sec: 'own', title: 'Prayers', line: 'Prayers the flock sing', about: 'Prayers the flock sing.' },
  { name: 'originals', sec: 'own', title: 'Flock originals', line: 'Praise, testimony and more', about: 'The flock’s own songs.' },
  { name: ONLY, sec: '', title: 'The Lord’s Word only', line: '', about: 'Every word is from a Letter or from Scripture.', eyebrow: 'Nothing added', hidden: true },
  { name: 'unsorted', sec: '', title: 'Not sorted yet', line: '', about: 'Songs not sorted yet.', hidden: true },
  { name: 'bible', sec: '', title: 'Bible songs', line: '', about: 'Songs that sing Scripture’s own words, and songs about a passage.', hidden: true },
];
/** The section a set (or a song's tier) is in, by name; '' for none. @param {string} name */
function sectionOf(name) {
  const set = SETS.find((x) => x.name === name);
  const sec = set ? SECTIONS.find((x) => x.id === set.sec) : null;
  return sec ? sec.label : '';
}
const MAKER = 'maker:';
/** Your songs' empty lists (songs-modern): the icon and the headline over the one line that says how each fills. */
const EMPTY_LISTS = {
  saved: { icon: 'star', title: 'No saved songs yet' },
  recent: { icon: 'clock', title: 'Nothing played yet' },
  liked: { icon: 'like', title: 'No liked songs yet' },
  kept: { icon: 'dl', title: deviceCopy('No songs on this phone yet') },
};
/** The volume page's chips: every song, or split by what their words are. */
const SPLITS = [
  { sp: '', label: 'All' },
  { sp: 'words', label: 'The Letter’s words' },
  { sp: 'about', label: 'About the Letter' },
];

/**
 * A playlist's key and words for a list frame: a sorted set ('set:words'), a maker ('set:maker:<cr>') or a volume
 * ('col:<vol>', its chip in sp). The key is what keeping it remembers (audio library songSets) and what ?songs= opens.
 * @param {any} frame @returns {{ key: string, title: string, about: string, eyebrow: string } | null}
 */
function playlistOf(frame) {
  const v = String((frame && frame.v) || '');
  if (v.indexOf('set:') === 0) {
    const name = v.slice(4);
    if (name.indexOf(MAKER) === 0 && name.length > MAKER.length) {
      return { key: name, title: name.slice(MAKER.length), about: 'Songs by ' + name.slice(MAKER.length) + '.', eyebrow: 'By maker' };
    }
    const set = SETS.find((x) => x.name === name);
    return set ? { key: set.name, title: set.title, about: set.about, eyebrow: set.eyebrow || sectionOf(set.name) || 'Playlists' } : null;
  }
  if (v.indexOf('col:') === 0) {
    const col = v.slice(4);
    const sp = frame.sp === 'words' || frame.sp === 'about' ? frame.sp : '';
    return { key: 'col:' + col + (sp ? ':' + sp : ''), title: colLabel(col), about: '', eyebrow: 'From the letters' };
  }
  return null;
}

/** The list frame a kept playlist's key opens (songs-route's reader, the one ?songs= uses). @param {string} key @returns {any} */
function frameOfKey(key) {
  return songsFrameOfKey(key) || { k: 'list', v: 'set:' + key };
}

/** A kept playlist's name in the Kept list. @param {string} key @returns {string} */
function keyTitle(key) {
  const p = playlistOf(frameOfKey(key));
  if (!p) return key;
  if (key.indexOf('col:') === 0) {
    const split = SPLITS.find((x) => x.sp && key.endsWith(':' + x.sp));
    return p.title + (split ? ' · ' + split.label : '');
  }
  return p.title;
}

/** The playlists kept on this phone (audio library songSets), or none. @param {any} library @returns {any[]} */
function keptSets(library) {
  return library && typeof library.songSets === 'function' ? library.songSets() : [];
}

/** The link that opens the app on a playlist (?songs=), for Share. @param {string} key */
function playlistLink(key) {
  return PUBLIC_APP_URL + '?songs=' + encodeURIComponent(key);
}

/** @returns {any} the catalog store, or null before bundle-d published it */
function catalog() {
  return typeof SongCatalog !== 'undefined' ? SongCatalog : null;
}

/** @returns {any} the vote store (bundle-d's SongVotes), or null */
function votes() {
  return typeof SongVotes !== 'undefined' ? SongVotes : null;
}

/** @param {any} song @returns {boolean} */
function visible(song) {
  return !!song && !song.hid && !!song.sh;
}

/** Visible songs of a family list, one count. @param {any[]} fams @returns {number} */
function songsIn(fams) {
  const cat = catalog();
  let n = 0;
  for (const fam of fams) n += cat.versionsOf(fam).length;
  return n;
}

/** A collection's label from the registry, or the catalog's own words. @param {string} col */
function colLabel(col) {
  const entry = typeof COL_BY_KEY !== 'undefined' ? COL_BY_KEY.get(col) : null;
  return (entry && entry.label) || col;
}

/**
 * The families of a list of songs, once each, in the list's own order: the catalog's (SongCatalog.songsInSet,
 * songsInVolume), closest to the Word first, a Letter's in reading order, then A to Z (Corbin 2026-12-02).
 * @param {any[]} songs @returns {any[]}
 */
function familiesOfSongs(songs) {
  const cat = catalog();
  const seen = new Set();
  const fams = [];
  for (const s of songs) {
    if (seen.has(s.f)) continue;
    seen.add(s.f);
    const fam = cat.familyById(s.f);
    if (fam) fams.push(fam);
  }
  return fams;
}

/** A volume's families, its Letters in reading order, each Letter's songs closest to the Word first. @param {string} col @param {string} [sp] */
function volumeFamilies(col, sp) {
  return familiesOfSongs(catalog().songsInVolume(col, sp || 'all'));
}

/** The name of the hub's section a song sits in (a song on no section's set, one not sorted yet, sits with the flock's
 *  own: every song here is the flock's). @param {any} song */
function sectionLabelOf(song) {
  return (song && sectionOf(catalog().songTier(song))) || SECTIONS[SECTIONS.length - 1].label;
}

/** The name of the set a song sits in. @param {any} song */
function setLabelOf(song) {
  const set = song ? SETS.find((x) => x.name === catalog().songTier(song)) : null;
  return set ? set.title : '';
}

/**
 * Families already closest to the Word first, cut where their lead song's label changes.
 * @param {any[]} fams @param {(fam: any) => any} leadOf @param {(song: any) => string} labelOf @returns {{ label: string, fams: any[] }[]}
 */
function groupsOf(fams, leadOf, labelOf) {
  /** @type {{ label: string, fams: any[] }[]} */
  const out = [];
  for (const fam of fams) {
    const label = labelOf(leadOf(fam));
    const last = out[out.length - 1];
    if (last && last.label === label) last.fams.push(fam); else out.push({ label, fams: [fam] });
  }
  return out;
}

/** The song a volume's card shows: of those that sing its Letters word for word (else any), the one sung most often.
 *  @param {string} col @param {any[]} fams @returns {any} */
function coverOfVolume(col, fams) {
  const cat = catalog();
  const only = cat.leadsOf(cat.songsInVolume(col, 'words')).filter((s) => cat.isWordOnly(s));
  let best = null, most = 0;
  for (const s of only.length ? only : fams.map((f) => cat.featuredOf(f)).filter(Boolean)) {
    const n = cat.versionsOf(cat.familyById(s.f)).length;
    if (n > most) { best = s; most = n; }
  }
  return best;
}

/** Up to four covers for a playlist row: its first songs, one per family. @param {any[]} songs @returns {any[]} */
function coversOf(songs) {
  return catalog().leadsOf(songs).slice(0, 4);
}

/**
 * A playlist row (picture sheet-1): a mosaic of up to four covers, the name, what it is, how many.
 * @param {{ key?: any, covers: any[], title: string, line?: string, value?: any, onClick: () => void,
 *   remove?: { label: string, onClick: () => void } | null }} props
 */
function PlaylistRow({ covers, title, line, value, onClick, remove = null }) {
  const lead = (
    <span className="ui-row-lead is-cover songs-set-cover songs-mosaic" aria-hidden="true">
      {covers.map((s) => <SongCover key={s.id} song={s} className="songs-set-cover-cell" />)}
    </span>
  );
  return <ListRow lead={lead} title={title} meta={line} value={value} remove={remove} onClick={onClick} className="songs-set-row" />;
}

/** A mosaic of up to four covers (a playlist's card, a list's header, a volume's card). @param {{ covers: any[], className?: string }} props */
function Mosaic({ covers, className = '' }) {
  return (
    <span className={'songs-mosaic' + (className ? ' ' + className : '')} aria-hidden="true">
      {covers.map((s) => <SongCover key={s.id} song={s} />)}
    </span>
  );
}

/**
 * The Lord's Word only: the hub's first card, and under it the three ways His words are sung or read. The words open all
 * of them.
 * @param {{ sets: { set: any, n: number }[], n: number, onOpen: (name: string) => void, onPlay: (shuffle: boolean) => void, extra?: any }} props
 */
function WordCard({ sets, n, onOpen, onPlay, extra = null }) {
  return (
    <div className="songs-word">
      <LeadCard label={'Nothing added · ' + songCountLabel(n)} name="The Lord’s Word only" facts="Every word is from a Letter or from Scripture"
        open={{ onClick: () => onOpen(ONLY), label: 'The Lord’s Word only, all ' + songCountLabel(n) }}
        action={{ icon: 'play', onClick: () => onPlay(false), label: 'Play the songs of the Lord’s Word only' }}
        second={n > 1 ? { icon: 'shuffle', onClick: () => onPlay(true), label: 'Shuffle the songs of the Lord’s Word only' } : null} />
      <div className="ui-group songs-word-rows">
        {sets.map((x) => <ListRow key={x.set.name} noLead one title={x.set.title} value={songCountLabel(x.n)} onClick={() => onOpen(x.set.name)} />)}
        {extra}
      </div>
    </div>
  );
}

/**
 * A sound to browse by: a cover, its name, how many songs. @param {{ key?: any, song: any, title: string, n: number, onClick: () => void }} props
 */
function SoundTile({ song, title, n, onClick }) {
  return (
    <button type="button" className="songs-sound" onClick={onClick}>
      <SongCover song={song} />
      <span className="songs-sound-text">
        <span className="songs-sound-name">{title}</span>
        <span className="songs-sound-n">{songCountLabel(n)}</span>
      </span>
    </button>
  );
}

/**
 * A line of chips that slides: the one picked is brought into sight. @param {{ label: string, picked: string, children: any }} props
 */
function ChipLine({ label, picked, children }) {
  const ref = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useEffect(() => {
    const line = ref.current;
    const chip = /** @type {HTMLElement | null} */ (line && line.querySelector('[aria-checked="true"]'));
    if (line && chip) line.scrollLeft = Math.max(0, chip.offsetLeft - (line.clientWidth - chip.offsetWidth) / 2);
  }, [picked]);
  return <div className="ui-chips songs-chips songs-chip-line" role="radiogroup" aria-label={label} ref={ref}>{children}</div>;
}

/**
 * One of Your songs on the hub (songs-modern): an icon tile, its name, how many it holds.
 * @param {{ icon: string, title: string, value: any, none?: boolean, tone?: string, onClick: () => void }} props
 */
function MineTile({ icon, title, value, none = false, tone = '', onClick }) {
  return (
    <button type="button" className={'songs-mine-tile' + (tone ? ' is-' + tone : '')} onClick={onClick}>
      <span className="songs-mine-icon" aria-hidden="true"><UiIcon name={icon} filled={tone === 'liked'} /></span>
      <span className="songs-mine-text">
        <span className="songs-mine-title">{title}</span>
        <span className={'songs-mine-value' + (none ? ' is-none' : '')}>{value}</span>
      </span>
    </button>
  );
}

/** The newest visible songs by first-seen date (a tie keeps the later catalog row first). @param {number} n */
function newestSongs(n) {
  const all = catalog().songs();
  const list = [];
  for (let i = all.length - 1; i >= 0; i--) if (visible(all[i])) list.push({ s: all[i], i });
  list.sort((a, b) => (a.s.fs < b.s.fs ? 1 : a.s.fs > b.s.fs ? -1 : b.i - a.i));
  // n3-09: one place per song - a song new in three versions took three
  const seen = new Set();
  const out = [];
  for (const x of list) {
    const fam = x.s.f || x.s.id;
    if (seen.has(fam)) continue;
    seen.add(fam);
    out.push(x.s);
    if (out.length >= n) break;
  }
  return out;
}

/** Saved or recent ids as the songs they name — a hidden duplicate stands in for its kept twin. @param {string[]} ids */
function songsOfIds(ids) {
  const cat = catalog();
  const out = [];
  const seen = new Set();
  for (const id of ids) {
    let s = cat.songById(id);
    if (s && s.hid && s.dup) s = cat.songById(s.dup);
    if (visible(s) && !seen.has(s.id)) { seen.add(s.id); out.push(s); }
  }
  return out;
}

/** Ranked ids as songs, in order, one per family (votes.json already sends one; a hidden twin may repeat one). @param {string[]} ids */
function rankedSongs(ids) {
  const out = [];
  const fams = new Set();
  for (const s of songsOfIds(ids)) {
    const f = s.f || s.id;
    if (fams.has(f)) continue;
    fams.add(f);
    out.push(s);
  }
  return out;
}

/** A shelf's songs: All-time loved or New. `n` 0 = all. @param {string} v @param {number} n @returns {any[]} */
function topSongs(v, n) {
  if (v === 'new') return newestSongs(n || NEW_PAGE);
  const store = votes();
  const list = store ? rankedSongs(store.lovedIds()) : [];
  return n ? list.slice(0, n) : list;
}

/** so-liked (Corbin 10-24 "scroll through Liked Songs"): this listener's 👍 songs, newest like first. */
function likedSongs() {
  const store = votes();
  return store && typeof store.likedIds === 'function' ? songsOfIds(store.likedIds()) : [];
}

/** Kept ids as songs, hidden ones included (a kept song must stay removable). @param {string[]} ids */
function keptSongs(ids) {
  const cat = catalog();
  const out = [];
  for (const id of ids) { const s = cat.songById(id); if (s) out.push(s); }
  return out;
}

/** The italic line of a single song: its maker, else its shelf by its sorted basis (none for Not sorted yet). @param {any} song */
function songLine(song) {
  return song.cr || catalog().songShelfLabel(song);
}

/**
 * What a list frame shows: its words, and either families or single songs.
 * @param {string} v @param {any} library
 * @returns {{ eyebrow: string, title: string, about?: string, families: any[] | null, songs: any[] | null, empty: string }}
 */
function listContent(v, library, sp) {
  const cat = catalog();
  if (v === 'saved' || v === 'recent') {
    const ids = library ? (v === 'saved' ? library.songSaved() : library.songRecent()) : [];
    return {
      eyebrow: 'Your songs', title: v === 'saved' ? 'Saved songs' : 'Recently played songs',
      families: null, songs: songsOfIds(ids),
      empty: v === 'saved' ? 'Tap the star on any song, and you find it here.' : 'Songs you play are listed here.',
    };
  }
  if (v === 'liked') {
    return {
      eyebrow: 'Your songs', title: 'Liked songs', families: null, songs: likedSongs(),
      empty: 'Tap the thumbs-up on any song, and you find it here.',
    };
  }
  if (v === 'kept') {
    // K1: newest kept first. A kept song the catalog has since hidden still shows (so it can be removed); its twin
    // stands in for a hidden duplicate, as on the other shelves.
    const keep = typeof SongKeep !== 'undefined' ? SongKeep : null;
    return {
      eyebrow: 'Your songs', title: deviceCopy('On this phone'), families: null, songs: keep ? keptSongs(keep.keptIds()) : [],
      empty: 'Tap Download on a playlist, or on the songs of a letter. They then play here offline too.',
    };
  }
  if (v === 'new') return { eyebrow: 'New from the flock', title: 'New from the flock', families: null, songs: newestSongs(NEW_TOTAL), empty: 'No songs yet.' };
  if (v.indexOf('top:') === 0) {
    const tab = TOP_TABS.find((x) => 'top:' + x.v === v) || TOP_TABS[0];
    return { eyebrow: 'Songs of the Letters', title: tab.label, families: null, songs: topSongs(tab.v, 0), empty: '' };
  }
  // 'sung:' is the letter card's "All N songs of this letter ›": only the families that sing the letter's own
  // words (the verbatim gate, Corbin 2026-09-25). 'letter:' (the song page's link) lists every song made from it.
  const sung = v.indexOf('sung:') === 0;
  if (sung || v.indexOf('letter:') === 0) {
    const key = v.slice(sung ? 5 : 7);
    /** @type {any[]} */
    const fams = [];
    for (const s of cat.songsForLetter(key, { verbatim: sung })) {
      const fam = cat.familyById(s.f);
      if (fam && fams.indexOf(fam) < 0) fams.push(fam);
    }
    const letter = songLetterOf({ src: { k: 'letter', id: key, c: 'h' } });
    return { eyebrow: 'Songs from this letter', title: (letter && letter.title) || 'Songs from this letter', families: fams, songs: null, empty: 'No songs from this letter yet.' };
  }
  if (v === 'makers') return { eyebrow: 'Playlists', title: 'By maker', families: null, songs: null, empty: '' };
  const pl = v.indexOf('set:') === 0 ? playlistOf({ v }) : null;
  if (pl) return { eyebrow: pl.eyebrow, title: pl.title, about: pl.about, families: familiesOfSongs(cat.songsForKey(pl.key, false)), songs: null, empty: 'This playlist may have another name now.' };
  const shelf = SHELVES.find((x) => x.v === v);
  if (shelf) {
    /** @type {any[]} */
    let fams = [];
    for (const col of shelf.cols) fams = fams.concat(cat.familiesFor({ col }));
    return { eyebrow: 'Songs of the Letters', title: shelf.title, families: fams, songs: null, empty: 'No songs here yet.' };
  }
  const col = v.indexOf('col:') === 0 ? v.slice(4) : '';
  // songs-sort: a volume's chip keeps the families with songs of that kind (SongCatalog.songsInVolume).
  const fams = col ? volumeFamilies(col, sp) : [];
  return { eyebrow: 'From the letters', title: col ? colLabel(col) : 'Songs', families: fams, songs: null, empty: sp === 'about' ? 'No songs about a Letter here yet.' : col ? 'No songs here yet.' : 'This playlist may have another name now.' };
}

/** The title a frame shows, for the back pill of the frame above it. @param {any} frame @param {any} library */
export function songsFrameTitle(frame, library) {
  const cat = catalog();
  if (!frame || frame.k === 'hub') return (frame && frame.st && cat && cat.loaded && cat.styles()[frame.st]) || 'Songs of the Letters';
  if (frame.k === 'readings') return 'Letters read with music';
  if (frame.k === 'song') { const fam = cat && cat.loaded ? cat.familyById(frame.v) : null; return (fam && fam.t) || 'Song'; }
  return cat && cat.loaded ? listContent(frame.v, library, frame.sp).title : 'Songs';
}

/**
 * What the songs screens draw of the player: the track it holds and whether it sounds — never its clock
 * (n3-04: the player notifies once a second while anything plays, and a list can hold 900 rows).
 * @returns {string}
 */
function playerMark() {
  const state = AudioPlayer.getState();
  const cur = state && Array.isArray(state.queue) ? state.queue[state.qi] : null;
  return (cur && cur.key ? cur.key + '|' + (cur.readerCode || '') : '') + '|' + (playerIsActive(state) ? 'on' : 'off');
}

/**
 * A stable function that always calls the latest `fn`: rows are memoized, and a row's tap must act on the
 * list as it is now, not as it was when that row last drew. @template {(...args: any[]) => any} F
 * @param {F} fn @returns {F}
 */
function useLatestFn(fn) {
  const ref = React.useRef(fn);
  ref.current = fn;
  return /** @type {F} */ (/** @type {unknown} */ (React.useCallback((...args) => ref.current(...args), [])));
}

/**
 * Memo for a row: every prop the same, except that the player's song and state count only as this row's own
 * mark (not current / current and paused / current and sounding), so a pause redraws one row, not the list.
 * @param {(props: any) => number} markOf
 */
function sameRowFor(markOf) {
  return (/** @type {any} */ a, /** @type {any} */ b) => {
    for (const key of Object.keys(a)) if (key !== 'playingId' && key !== 'active' && a[key] !== b[key]) return false;
    for (const key of Object.keys(b)) if (!(key in a)) return false;
    return markOf(a) === markOf(b);
  };
}

/* ── rows ─────────────────────────────────────────────────────────────── */

/**
 * `mark`: a song whose every word is His says so (a list of all kinds; a list of only those need not).
 * One song family: cover, title, an italic line, its length, and the round ▶. A tap on the row plays the family's
 * lead version (W-02); "N versions ›" opens its song page.
 * `inList`: the row sits in its own collection's list, so its italic line names the version, not the collection again.
 * @param {{ key?: any, fam: any, song?: any, playingId: string, active: boolean, onPlay: (song: any) => void, onOpen?: (fam: any) => void, inList?: boolean, mark?: boolean }} props
 */
function FamilyRowPlain({ fam, song, playingId, active, onPlay, onOpen, inList = false, mark = false }) {
  const cat = catalog();
  const lead = song || cat.featuredOf(fam);
  if (!lead) return null;
  const count = cat.versionsOf(fam).length;
  const isCurrent = familyIsPlaying(fam.id, playingId);
  const line = count > 1 ? '' : inList ? lead.cr || lead.v || songLine(lead) : songLine(lead);
  const tap = () => { if (isCurrent) AudioPlayer.toggle(); else onPlay(lead); };
  return (
    <SongListRow song={lead} title={fam.t} mark={mark} line={line} versions={count} onVersions={onOpen ? () => onOpen(fam) : undefined}
      len={songClock(lead.d)} current={isCurrent} playing={isCurrent && active} onPlay={tap} />
  );
}
const FamilyRow = React.memo(FamilyRowPlain, sameRowFor((p) => (familyIsPlaying(p.fam.id, p.playingId) ? (p.active ? 2 : 1) : 0)));

/**
 * One single song (a saved one, a recent one, a new one, a kept one): cover, title, its maker or shelf in italic,
 * its length, the round ▶ — and Remove on the Kept list. A tap on the row plays it (W-02); a song with other
 * versions carries "N versions ›" to its song page.
 * @param {{ key?: any, song: any, playingId: string, active: boolean, onPlay: (song: any) => void, onOpen?: (song: any) => void, onRemove?: (song: any) => void }} props
 */
function SongRowPlain({ song, playingId, active, onPlay, onOpen, onRemove }) {
  const cat = catalog();
  const fam = cat.familyById(song.f);
  const count = fam ? cat.versionsOf(fam).length : 1;
  const isCurrent = playingId === song.id;
  const tap = () => { if (isCurrent) AudioPlayer.toggle(); else onPlay(song); };
  const line = onRemove ? (song.v || songLine(song)) + ' · ' + formatSongBytes(song.b) : songLine(song);
  return (
    <SongListRow song={song} title={song.t} mark line={line} versions={count} onVersions={onOpen ? () => onOpen(song) : undefined}
      len={onRemove ? '' : songClock(song.d)} current={isCurrent} playing={isCurrent && active} onPlay={tap}>
      {onRemove ? <button type="button" className="song-keep-remove" onClick={() => onRemove(song)} aria-label={'Remove ' + song.t + deviceCopy(' from this phone')}>Remove</button> : null}
    </SongListRow>
  );
}
const SongRow = React.memo(SongRowPlain, sameRowFor((p) => (p.playingId === p.song.id ? (p.active ? 2 : 1) : 0)));

/**
 * A shelf of song tiles (01; songs-modern: a rail that scrolls sideways): cover, title, and "3 versions" for a family
 * with several, else its maker. No vote UI on tiles. A tap plays the shelf from that song; the tile of the song now
 * playing wears the playing mark and a tap pauses it.
 * @param {{ songs: any[], onPlay: (song: any) => void, playingId?: string, active?: boolean }} props
 */
function SongTiles({ songs, onPlay, playingId = '', active = false }) {
  const cat = catalog();
  return (
    <div className="songs-rail songs-top-tiles">
      {songs.map((s) => {
        const fam = cat.familyById(s.f);
        const n = fam ? cat.versionsOf(fam).length : 1;
        const title = fam && n > 1 ? fam.t : s.t;
        const now = !!playingId && (playingId === s.id || (!!fam && familyIsPlaying(fam.id, playingId)));
        return (
          <button key={s.id} type="button" className={'songs-top-tile' + (now ? ' is-current' : '')} onClick={() => { if (now) AudioPlayer.toggle(); else onPlay(s); }}
            aria-label={(now && active ? 'Pause ' : 'Play ') + title + (n > 1 ? ', ' + n + ' versions' : '')}>
            <span className="songs-top-art">
              <SongCover song={s} className="songs-top-cover" />
              {now ? <SongEq on={active} /> : <span className="songs-top-play" aria-hidden="true"><UiIcon name="play" filled size="sm" /></span>}
            </span>
            <span className="songs-top-title">{title}</span>
            {n > 1 ? <span className="songs-top-meta">{n + ' versions'}</span> : s.cr ? <span className="songs-top-meta">{s.cr}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Empty All-time loved: what the tab says instead of a list, and the way to New. @param {{ onNew: () => void }} props */
function LovedEmpty({ onNew }) {
  return (
    <EmptyState icon="like" title="No loved songs yet" text="Songs come here as listeners like them."
      action={{ label: 'Start with New', onClick: onNew, kind: 'secondary' }} />
  );
}

/* ── the screen ───────────────────────────────────────────────────────── */

/**
 * The bar's title for the top frame (listen.html au-songs, au-style, au-song): the hub "Songs of the Letters", a
 * style its own name, a song page "Song", a list its own title.
 * @param {any} top @param {any} library @returns {string}
 */
function barTitleOf(top, library) {
  const cat = catalog();
  if (top.k === 'hub' && top.st && cat && cat.loaded) return cat.styles()[top.st] || 'Songs';
  if (top.k === 'song') return 'Song';
  return songsFrameTitle(top, library);
}

/**
 * @param {{
 *   route: any[],
 *   onPush: (frame: any) => void,
 *   onReplaceTop: (frame: any) => void,
 *   onBack: () => void,
 *   rootBackLabel?: string,
 *   onSearch?: () => void,
 *   onHistory?: () => void,
 *   onSettings?: () => void,
 *   theme?: any,
 *   onThemeChange?: (theme: any) => void,
 * }} props
 */
export function AudioSongsScreen({ route, onPush, onReplaceTop, onBack, rootBackLabel = 'Listen' }) {
  const cat = catalog();
  React.useSyncExternalStore(
    React.useCallback((cb) => (cat ? cat.subscribe(cb) : () => {}), [cat]),
    React.useCallback(() => (cat ? cat.getVersion() : 0), [cat])
  );
  const library = audioLibraryStore();
  React.useSyncExternalStore(
    React.useCallback((cb) => library && typeof library.subscribe === 'function' ? library.subscribe(cb) : () => {}, [library]),
    React.useCallback(() => library && typeof library.getVersion === 'function' ? library.getVersion() : 0, [library])
  );
  React.useSyncExternalStore(React.useCallback((cb) => AudioPlayer.subscribe(cb), []), playerMark);
  // sy4-3: the All-time loved shelf reads the daily tallies.
  const vstore = votes();
  React.useSyncExternalStore(
    React.useCallback((cb) => (vstore ? vstore.subscribe(cb) : () => {}), [vstore]),
    React.useCallback(() => (vstore ? vstore.getVersion() : 0), [vstore])
  );
  React.useEffect(() => { if (vstore) { void vstore.load(); void vstore.loadTally(); } }, [vstore]);
  // The letters' titles (the Find box and "From the letter") ride the lazy VOT corpus.
  useStoreVersionByName('__votCorpus');
  React.useEffect(() => {
    if (cat && !cat.loaded) void cat.load();
    if (typeof window.__loadVotCorpus === 'function') void window.__loadVotCorpus();
  }, [cat]);

  const frames = Array.isArray(route) && route.length ? route : [{ k: 'hub' }];
  const top = frames[frames.length - 1];
  // A list, a sound and a song's page are pages to the reader's focus: the heading as one opens, its row again on Back.
  // What a frame remembers of itself (the words in Find, the split) is no page of its own.
  useRouteSubpage(top.k === 'hub' ? top.st || null : top.k + ':' + (top.v || ''));
  const backLabel = 'Back to ' + (frames.length > 1 ? songsFrameTitle(frames[frames.length - 2], library) : rootBackLabel);
  const state = AudioPlayer.getState();
  const playingId = currentSongId(state);
  const active = playerIsActive(state);

  let body;
  if (!cat || !cat.loaded) {
    body = cat && cat.error ? (
      <div className="songs-state" role="status">
        <p>The songs didn’t load. Check your connection, then try again.</p>
        <UiButton onClick={() => { void cat.load(); }}>Try again</UiButton>
      </div>
    ) : (
      <div className="songs-skeleton" role="status" aria-label="Loading songs">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="songs-skeleton-row"><span /><span><i /><i /></span></div>)}
      </div>
    );
  } else if (top.k === 'readings') {
    body = <ReadWithMusic state={state} />;
  } else if (top.k === 'song') {
    // Keyed by the song (s23.1): a song opened from another song's page is a new page, not the last one's open lists.
    body = <SongPage key={top.v} familyId={top.v} library={library} playingId={playingId} active={active} onPush={onPush} FamilyRow={FamilyRow} />;
  } else if (top.k === 'list' && String(top.v || '').indexOf('top:') === 0) {
    body = <SongsTopPage frame={top} playingId={playingId} active={active} onPush={onPush} onReplaceTop={onReplaceTop} />;
  } else if (top.k === 'list') {
    body = top.v === 'makers'
      ? <MakersPage onPush={onPush} />
      : <SongsList frame={top} library={library} playingId={playingId} active={active} onPush={onPush} onReplaceTop={onReplaceTop}
          onBrowse={frames.length === 2 && frames[0].k === 'hub' && !frames[0].st ? onBack : null} />;
  } else {
    body = <SongsHub frame={top} library={library} playingId={playingId} active={active} onPush={onPush} onReplaceTop={onReplaceTop} />;
  }

  return (
    <ScreenLayout utility={{ title: barTitleOf(top, library), onBack, backLabel }}>
      <div className={'songs-screen' + (top.k === 'song' ? ' is-song' : '')}>
        <OfflineNote text={deviceCopy('You’re offline. The songs on this phone still play.')} />
        {body}
      </div>
    </ScreenLayout>
  );
}

/**
 * The hub: Find; the Lord's Word only, first and in the one warm card (Corbin 2026-12-22); the hybrids; Your songs; the
 * sounds; what is new; the Letters by volume; the flock's own words. A sound is its own frame ({ k: 'hub', st }): its
 * name in the bar, Find in it, Play and Shuffle, its songs closest to the Word first.
 * @param {{ frame: any, library: any, playingId: string, active: boolean, onPush: (f: any) => void, onReplaceTop: (f: any) => void }} props
 */
function SongsHub({ frame, library, playingId, active, onPush, onReplaceTop }) {
  const cat = catalog();
  const version = cat.getVersion();
  const [query, setQuery] = React.useState(frame.q || '');
  const style = frame.st || '';
  const [allSounds, setAllSounds] = React.useState(false);
  const mineId = React.useId();
  const soundsId = React.useId();
  const colsId = React.useId();
  // Download everything (download-all, Corbin 11-29): its sheet.
  const [allFiles, setAllFiles] = React.useState(false);
  // A frame restored or pushed with a query (Search's shortcut row) refills the box. The hub's own write-back
  // below echoes here too, so the box is only reset when the frame says something else.
  React.useEffect(() => {
    setQuery((q) => (q === (frame.q || '') ? q : frame.q || ''));
  }, [frame.q, frame.st]);
  // W2-07: the Find words live in the hub's frame as they change (a short pause after typing), so a letter opened
  // from the desk and Back return to the same results. Only while the hub is on top: a list opened over it writes
  // its own frame first (`open`), and unmounting drops a write still waiting.
  const replaceTopRef = React.useRef(onReplaceTop);
  replaceTopRef.current = onReplaceTop;
  const hubFrame = () => {
    const keep = { k: 'hub' };
    if (query.trim()) keep.q = query;
    if (style) keep.st = style;
    return keep;
  };
  React.useEffect(() => {
    if ((frame.q || '') === (query.trim() ? query : '')) return undefined;
    const t = setTimeout(() => replaceTopRef.current(hubFrame()), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hubFrame reads query and style, the deps
  }, [query, style, frame.q]);

  const styles = cat.styles();
  // Every sound with songs, most songs first, then Spanish and Instrumental. Each wears the cover of a song of its own.
  const sounds = React.useMemo(() => {
    const worn = new Set();
    const tiles = Object.keys(styles).filter((k) => isGenre(k) || ALSO.indexOf(k) >= 0).map((k) => {
      const fams = cat.familiesFor({ style: k });
      return { k, title: styles[k], n: fams.length, fams };
    }).filter((x) => x.n > 0).sort((a, b) => Number(isGenre(b.k)) - Number(isGenre(a.k)) || b.n - a.n);
    return tiles.map(({ k, title, n, fams }) => {
      const leads = cat.rankFamilies(fams).map((f) => cat.versionsOf(f).find((s) => cat.songSounds(s, k))).filter(Boolean);
      const song = leads.find((s) => (!isGenre(k) || s.g === k) && !worn.has(s.id)) || leads[0];
      if (song) worn.add(song.id);
      return { k, title, n, song };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the catalog's version is what these read
  }, [version]);
  const styleName = style ? styles[style] || style : '';

  const words = query.trim() ? query.trim().split(/\s+/) : [];
  const filtering = !!(words.length || style);
  // A letter's title joins the words once the letters land: the screen re-renders on the corpus, and
  // findSongFamilies rebuilds its cache by the corpus version.
  // What it finds reads closest to the Word first, as every list does (Corbin 2026-12-02).
  const results = filtering ? cat.rankFamilies(findSongFamilies(query, style)) : [];
  const leadOf = (fam) => (style ? cat.versionsOf(fam).find((s) => cat.songSounds(s, style)) : null) || cat.featuredOf(fam);

  const shuffleEverything = () => AudioPlayer.playSongs({ filter: {}, shuffle: true, onePerFamily: true, label: 'Songs of the Letters' });
  // Leaving the hub keeps its Find box in its frame, so Back returns to the same results.
  const open = (next) => {
    onReplaceTop(hubFrame());
    onPush(next);
  };
  const playResults = (song, shuffle = false) => {
    AudioPlayer.playSongs({ ids: results.map(leadOf).filter(Boolean).map((s) => s.id), startId: song ? song.id : undefined, shuffle, label: style ? styleName + ' songs' : 'Songs of the Letters' });
  };

  // The shelves are sorts over the whole catalog: work them out again only when the catalog or the letters change.
  const corpusVersion = typeof window.__votCorpus !== 'undefined' ? window.__votCorpus.getVersion() : 0;
  const { newest, readings, tiles, shelves, sets, makers, only } = React.useMemo(() => ({
    newest: newestSongs(NEW_TOTAL),
    // Only a set the catalog has songs for is offered, and never a hidden one; its count is its songs, one per
    // family, as its page says.
    sets: SETS.filter((set) => !set.hidden).map((set) => {
      return { set, n: cat.leadsOf(cat.songsInSet(set.name)).length };
    }).filter((x) => x.n > 0),
    // The Lord's Word only: one of each song, as its page plays them.
    only: cat.songsForKey(ONLY, true),
    makers: cat.songMakers(),
    readings: readingLetters(),
    // Every collection with songs, in reading order (songs-modern: a rail holds them all, so none hides behind
    // "Show all"); and how many songs, as its page counts them.
    tiles: OWN_LETTER_COLS.map((col) => {
      const fams = volumeFamilies(col);
      return { col, fams, n: fams.length, cover: coverOfVolume(col, fams) };
    }).filter((t) => t.fams.length),
    shelves: SHELVES.map((shelf) => {
      /** @type {any[]} */
      let fams = [];
      for (const col of shelf.cols) fams = fams.concat(cat.familiesFor({ col }));
      return { shelf, fams: fams.length, n: fams.length ? songsIn(fams) : 0 };
    }).filter((x) => x.fams > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the catalog and corpus versions are what these read
  }), [version, corpusVersion]);
  // Rows are memoized: their taps call through these, so they act on the results and shelves as they are now.
  const playResultRow = useLatestFn((s) => playResults(s));
  const openFamily = useLatestFn((f) => open({ k: 'song', v: f.id }));
  const playNewRow = useLatestFn((s) => AudioPlayer.playSongs({ ids: newest.map((x) => x.id), startId: s.id, label: 'New from the flock' }));
  const vstore = votes();
  const tallyReady = !!(vstore && vstore.tallyLoaded);
  const loved = tallyReady ? topSongs('loved', 0) : [];
  const playShelf = useLatestFn((s, list, label) => AudioPlayer.playSongs({ ids: list.map((x) => x.id), startId: s.id, label }));
  const playLoved = useLatestFn((s) => playShelf(s, loved, 'All-time loved'));
  const liked = likedSongs();
  const savedCount = library ? songsOfIds(library.songSaved()).length : 0;
  const keptCount = typeof SongKeep !== 'undefined' ? SongKeep.keptIds().length : 0;
  // The catalog sorts its songs (bs) once a set beyond the two slice-1 ones has songs; a spoken set holds the readings.
  // The catalog sorts its songs once it carries their basis (bs, songs-sort: catalog 2026-11-27.2157.2 on): then the
  // sets hold them all and the collection shelves below give way. Spoken word holds the Letters read with music; with
  // no spoken song of the Word to offer, they keep a row of their own in The Word.
  const sorted = cat.songs().some((s) => !!s.bs);
  const readingsOnly = sorted && readings.length > 0 && !sets.some((x) => x.set.name === 'spoken');
  const recentCount = library ? songsOfIds(library.songRecent()).length : 0;
  // Download everything: the sorted shelves in the hub's order (Not sorted yet has no file and is not offered).
  const fileShelves = sorted ? sets.map((x) => ({ key: x.set.name, title: x.set.title })) : [];
  const total = cat.familiesFor({}).length;
  const hasMine = !!(liked.length || savedCount || recentCount || keptCount);
  const wordSets = sets.filter((x) => x.set.sec === 'only');
  const partly = sets.find((x) => x.set.sec === 'partly') || null;
  const ownSets = sets.filter((x) => x.set.sec === 'own');
  const playOnly = (shuffle) => AudioPlayer.playSongs({ ids: only.map((s) => s.id), shuffle, label: 'The Lord’s Word only' });

  const find = (
    <label className="ui-field songs-find">
      <UiIcon name="search" />
      <span className="sr-only">{style ? 'Find a song in ' + styleName : 'Find a song, a letter, or a maker'}</span>
      <input type="search" aria-label="Find a song" value={query} onChange={(event) => setQuery(event.target.value)}
        placeholder={style ? 'Find a song in ' + styleName : 'Song, letter, or maker'} enterKeyHint="search" />
      {query ? <button type="button" className="songs-find-clear" onClick={() => setQuery('')} aria-label="Clear the song search"><UiIcon name="x" size="sm" /></button> : null}
    </label>
  );
  // Your songs (songs-modern): one home for everything that is the listener's own. Liked joins Saved, Recently played
  // and Kept here (it was a shelf of its own among the flock's). Once any of them holds a song the block sits right
  // under the hero; a newcomer's two empty tiles wait below the shelves instead.
  const mine = (
    <section className="songs-section" key="mine">
      <SectionLabel id={mineId}>Your songs</SectionLabel>
      <div className="songs-mine" role="group" aria-labelledby={mineId}>
        {liked.length ? <MineTile tone="liked" icon="like" title="Liked songs" value={songCountLabel(liked.length)} onClick={() => open({ k: 'list', v: 'liked' })} /> : null}
        <MineTile icon="star" title="Saved songs" value={savedCount ? songCountLabel(savedCount) : 'None yet'} none={!savedCount} onClick={() => open({ k: 'list', v: 'saved' })} />
        <MineTile icon="clock" title="Recently played" value={recentCount ? songCountLabel(recentCount) : 'None yet'} none={!recentCount} onClick={() => open({ k: 'list', v: 'recent' })} />
        {keptCount ? <MineTile icon="dl" title={deviceCopy('On this phone')} value={songCountLabel(keptCount)} onClick={() => open({ k: 'list', v: 'kept' })} /> : null}
      </div>
    </section>
  );
  const openSet = (name) => open({ k: 'list', v: 'set:' + name });
  const setRow = ({ set, n }) => (
    <ListRow key={set.name} noLead title={set.title} meta={set.line} value={songCountLabel(n)} onClick={() => openSet(set.name)} />
  );
  const readingsRow = (
    <ListRow noLead one title="Letters read with music" value={songCountLabel(readings.length, 'letter', 'letters')} onClick={() => open({ k: 'readings' })} />
  );
  const resultRow = (fam) => (
    <FamilyRow key={fam.id} fam={fam} song={leadOf(fam)} mark={!style} playingId={playingId} active={active} onPlay={playResultRow} onOpen={openFamily} />
  );
  // A sound's songs stand under what their words are; a Find in it reads as one list.
  const groups = style && !words.length ? groupsOf(results, leadOf, sectionLabelOf) : [];

  return (
    <>
      <div className="songs-controls">{find}</div>
      {style && !words.length && results.length ? (
        <>
          <p className="songs-intro songs-sound-facts">{songCountLabel(results.length)}</p>
          <div className="ui-btn-row songs-list-actions">
            <UiButton kind="primary" icon="play" onClick={() => playResults(null)}>Play all</UiButton>
            {results.length > 1 ? <UiButton icon="shuffle" onClick={() => playResults(null, true)}>Shuffle</UiButton> : null}
          </div>
        </>
      ) : null}
      <SongFilesAllSheet open={allFiles && fileShelves.length > 0} onClose={() => setAllFiles(false)} shelves={fileShelves} />

      {filtering ? (
        <section className="songs-section" aria-label={style && !words.length ? styleName : 'Songs'}>
          {words.length ? <SectionLabel aside={songCountLabel(results.length)} asideLive>Songs</SectionLabel> : null}
          {groups.length ? groups.map((g) => (
            <React.Fragment key={g.label}>
              <SectionLabel aside={songCountLabel(g.fams.length)}>{g.label}</SectionLabel>
              <div className="ui-group songs-list">{g.fams.map(resultRow)}</div>
            </React.Fragment>
          )) : results.length ? (
            <div className="ui-group songs-list">{results.map(resultRow)}</div>
          ) : (
            <EmptyState icon="search" title="No song with those words" text="Try a word from the letter." />
          )}
        </section>
      ) : (
        <>
          {/* Word first (Corbin 2026-12-02): the songs of His words alone, the hybrids, then the sounds, the new songs and
              the Letters by volume, and the flock's own words further down. Your songs follow the Word. */}
          {only.length ? <WordCard sets={wordSets} n={only.length} onOpen={openSet} onPlay={playOnly} extra={readingsOnly ? readingsRow : null} />
            : readingsOnly ? <ListGroup className="songs-sets">{readingsRow}</ListGroup> : null}
          {partly ? <ListGroup className="songs-sets songs-partly">{setRow(partly)}</ListGroup> : null}
          {hasMine ? mine : null}
          {sounds.length ? (
            <section className="songs-section">
              <SectionLabel id={soundsId} aside="Shuffle all" asideLabel="Shuffle all songs" onAside={shuffleEverything}>By sound</SectionLabel>
              <div className="songs-sounds" role="group" aria-labelledby={soundsId}>
                {(allSounds || sounds.length <= SOUNDS_SHOWN + 1 ? sounds : sounds.slice(0, SOUNDS_SHOWN)).map((x) => (
                  <SoundTile key={x.k} song={x.song} title={x.title} n={x.n} onClick={() => open({ k: 'hub', st: x.k })} />
                ))}
              </div>
              {!allSounds && sounds.length > SOUNDS_SHOWN + 1
                ? <UiButton kind="text" className="songs-sounds-more" onClick={() => setAllSounds(true)}>{'All ' + sounds.length + ' sounds'}</UiButton> : null}
            </section>
          ) : null}
          {newest.length ? (
            <section className="songs-section songs-top-shelf">
              {newest.length > RAIL_PEEK
                ? <SectionLabel aside="See all" asideLabel="See all new songs" onAside={() => open({ k: 'list', v: 'top:new' })}>New from the flock</SectionLabel>
                : <SectionLabel>New from the flock</SectionLabel>}
              <SongTiles songs={newest.slice(0, SHELF_TILES)} onPlay={playNewRow} playingId={playingId} active={active} />
            </section>
          ) : null}
          {tiles.length ? (
            <section className="songs-section">
              <SectionLabel id={colsId}>From the Letters, by volume</SectionLabel>
              <div className="songs-rail songs-col-rail" role="group" aria-labelledby={colsId}>
                {tiles.map(({ col, n, cover }) => (
                  <button key={col} type="button" className="songs-col-card" onClick={() => open({ k: 'list', v: 'col:' + col })}>
                    <SongCover song={cover} className="songs-col-cover" />
                    <span className="songs-col-title">{colLabel(col)}</span>
                    <span className="songs-col-n">{songCountLabel(n)}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          {ownSets.length || makers.length ? (
            <ListGroup label="In the flock’s own words" className="songs-sets">
              {ownSets.map(setRow)}
              {makers.length ? <ListRow noLead title="By maker" meta="Hear one maker’s songs" value={songCountLabel(makers.length, 'maker', 'makers')} onClick={() => open({ k: 'list', v: 'makers' })} /> : null}
            </ListGroup>
          ) : null}
          {tallyReady && loved.length >= LOVED_MIN ? (
            <section className="songs-section songs-top-shelf">
              <SectionLabel aside="See all" asideLabel="See all all-time loved songs" onAside={() => open({ k: 'list', v: 'top:loved' })}>All-time loved</SectionLabel>
              <SongTiles songs={loved.slice(0, SHELF_TILES)} onPlay={playLoved} playingId={playingId} active={active} />
            </section>
          ) : null}
          {fileShelves.length ? <SongFilesAllRow shelves={fileShelves} onOpen={() => setAllFiles(true)} /> : null}
          {hasMine ? null : mine}
          <p className="songs-intro songs-made">{songCountLabel(total) + ', made with Suno by members of the flock.'}</p>

          {/* The shelves by collection, and the readings, until the catalog sorts its songs (bs, songs-sort): then the
              Playlists hold them all, and the readings sit on Spoken word. */}
          {!sorted && (shelves.length || readings.length) ? (
            <ListGroup label="More to hear" className="songs-cols">
              {shelves.map(({ shelf, n }) => (
                <ListRow key={shelf.v} noLead one title={shelf.title} value={songCountLabel(n)} onClick={() => open({ k: 'list', v: shelf.v })} />
              ))}
              {readings.length ? (
                <ListRow noLead one title="Letters read with music" value={songCountLabel(readings.length, 'letter', 'letters')} onClick={() => open({ k: 'readings' })} />
              ) : null}
            </ListGroup>
          ) : null}
        </>
      )}
    </>
  );
}

/**
 * See all (03, 04): one page, two tabs (All-time loved / New); a shelf's See all opens it on its tab. A
 * family shows once ("Come Home · 3 versions ›"). A tap on a row plays the tab's list from there.
 * @param {{ frame: any, playingId: string, active: boolean, onPush: (f: any) => void, onReplaceTop: (f: any) => void }} props
 */
function SongsTopPage({ frame, playingId, active, onPush, onReplaceTop }) {
  const cat = catalog();
  const tab = TOP_TABS.find((x) => 'top:' + x.v === frame.v) || TOP_TABS[0];
  const store = votes();
  const waiting = tab.v !== 'new' && !(store && store.tallyLoaded);
  const songs = waiting ? [] : topSongs(tab.v, 0);
  const playRow = useLatestFn((s) => AudioPlayer.playSongs({ ids: songs.map((x) => x.id), startId: s.id, label: tab.play }));
  const openFamily = useLatestFn((f) => onPush({ k: 'song', v: f.id }));
  const openSongFamily = useLatestFn((s) => onPush({ k: 'song', v: s.f }));
  return (
    <>
      <header className="songs-hero songs-list-hero songs-top-hero">
        <div className="songs-top-tabs" role="tablist" aria-label="Song lists">
          {TOP_TABS.map((x) => (
            <button key={x.v} type="button" role="tab" id={'songs-top-' + x.v} aria-selected={x.v === tab.v}
              className={'songs-top-tab' + (x.v === tab.v ? ' is-on' : '')} onClick={() => { if (x.v !== tab.v) onReplaceTop({ k: 'list', v: 'top:' + x.v }); }}>
              {x.label}
            </button>
          ))}
        </div>
        <p className="songs-top-line">{tab.line}</p>
        {songs.length ? (
          <div className="ui-btn-row songs-list-actions">
            <UiButton kind="primary" icon="play" onClick={() => AudioPlayer.playSongs({ ids: songs.map((x) => x.id), label: tab.play })}>Play all</UiButton>
            {songs.length > 1 ? <UiButton icon="shuffle" onClick={() => AudioPlayer.playSongs({ ids: songs.map((x) => x.id), shuffle: true, label: tab.play })}>Shuffle</UiButton> : null}
          </div>
        ) : null}
      </header>
      <section className="songs-section songs-top-list" role="tabpanel" aria-labelledby={'songs-top-' + tab.v}>
        {songs.length ? (
          <div className="ui-group songs-list">
            {songs.map((s) => {
              const fam = cat.familyById(s.f);
              return fam && cat.versionsOf(fam).length > 1
                ? <FamilyRow key={s.id} fam={fam} song={s} playingId={playingId} active={active} onPlay={playRow} onOpen={openFamily} />
                : <SongRow key={s.id} song={s} playingId={playingId} active={active} onPlay={playRow} onOpen={openSongFamily} />;
            })}
          </div>
        ) : waiting ? null : tab.v === 'new' ? (
          <p className="songs-empty">No songs yet.</p>
        ) : (
          <LovedEmpty onNew={() => onReplaceTop({ k: 'list', v: 'top:new' })} />
        )}
      </section>
    </>
  );
}

/**
 * By maker (picture sheet-2): every maker the catalog names (`cr`) as a playlist row, most songs first. The catalog
 * names a maker wherever it knows who made the song (Corbin 2026-11-29); the page claims nothing about asking them.
 * @param {{ onPush: (f: any) => void }} props
 */
function MakersPage({ onPush }) {
  const cat = catalog();
  const makers = cat.songMakers();
  const total = makers.reduce((n, m) => n + m.n, 0);
  return (
    <>
      <header className="songs-hero songs-list-hero">
        {makers.length ? <p className="songs-intro">{songCountLabel(makers.length, 'maker', 'makers') + ' · ' + songCountLabel(total)}</p> : null}
      </header>
      <section className="songs-section" aria-label="By maker">
        {makers.length ? (
          <ListGroup className="songs-sets songs-makers" ariaLabel="Makers">
            {makers.map((m) => (
              <PlaylistRow key={m.name} covers={coversOf(cat.songsInSet(MAKER + m.name))} title={m.name} value={songCountLabel(m.n)}
                onClick={() => onPush({ k: 'list', v: 'set:' + MAKER + m.name })} />
            ))}
          </ListGroup>
        ) : null}
      </section>
    </>
  );
}

/**
 * Keep a playlist (picture sheet-3): one of each song (what Play all plays) or every version, keep new songs as they
 * join, what is on the phone already and the room left; one button. Keeping records the playlist (audio library
 * songSets, so the backup carries it and Kept lists it by name) and hands the songs to song-keep.
 * `onFiles`: the other way, "Or download the MP3 files" (MP3s outside the app), where this device can.
 * @param {{ open: boolean, onClose: () => void, pkey: string, title: string, one: string[], every: string[], library: any, onFiles?: (() => void) | null }} props
 */
function KeepSheet({ open, onClose, pkey, title, one, every, library, onFiles = null }) {
  const keep = useSongKeep();
  const kept = keptSets(library).find((x) => x.k === pkey) || null;
  const [all, setAll] = React.useState(!!(kept && kept.all));
  const [grow, setGrow] = React.useState(kept ? kept.grow : true);
  const [room, setRoom] = React.useState(-1);
  React.useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setAll(!!(kept && kept.all));
    setGrow(kept ? kept.grow : true);
    void keep.roomLeft().then((n) => { if (live) setRoom(n); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once each time the sheet opens
  }, [open]);
  const ids = all ? every : one;
  const p = keep.progressOf(ids);
  const left = p.total - p.kept;
  const pOne = keep.progressOf(one);
  const pAll = keep.progressOf(every);
  const go = () => {
    if (library && typeof library.setSongSet === 'function') library.setSongSet(pkey, { all, grow });
    if (left) void keep.keep(ids, 'keep-set-' + pkey);
  };
  return (
    <ActionSheet open={open} onClose={onClose} title={deviceCopy('Download to this phone')} className="songs-keep-sheet"
      confirm={{ label: left ? 'Download ' + songCountLabel(left) + ' · ' + formatSongBytes(p.needBytes) : 'Save these choices', onConfirm: go }}>
      <p className="songs-keep-for">{title}</p>
      <ListGroup>
        <ListRow noLead title="One of each song" meta={songCountLabel(one.length) + ' · ' + formatSongBytes(pOne.bytes) + ' · what Play all plays'}
          mark={!all ? { label: 'Chosen', tick: true } : null} onClick={() => setAll(false)} chevron={false} />
        {every.length > one.length ? (
          <ListRow noLead title="Every version" meta={songCountLabel(every.length) + ' · ' + formatSongBytes(pAll.bytes)}
            mark={all ? { label: 'Chosen', tick: true } : null} onClick={() => setAll(true)} chevron={false} />
        ) : null}
      </ListGroup>
      <ListGroup>
        <ListRow noLead title="Download new songs too" meta="When the flock adds a song here, on Wi-Fi" switchOn={grow} onClick={() => setGrow(!grow)} />
      </ListGroup>
      {p.kept ? <p className="songs-keep-facts"><KeptIcon /><span>{(p.kept === p.total ? 'All ' + p.total : p.kept) + deviceCopy(' on this phone already')}</span></p> : null}
      {room >= 0 ? <p className="songs-keep-facts"><UiIcon name="phone" size="sm" /><span>{formatSongBytes(room) + deviceCopy(' free on this phone')}</span></p> : null}
      {onFiles ? (
        <ListGroup className="songs-files-other">
          <ListRow noLead title="Or download the MP3 files" meta="For any music player, and to share" onClick={onFiles} />
        </ListGroup>
      ) : null}
    </ActionSheet>
  );
}

/**
 * A playlist's keep and share line under Play all: the keep line (keep, keeping, kept) opens the keep sheet, and
 * Share sends the link that opens the app on this playlist.
 * @param {{ pkey: string, title: string, one: string[], every: string[], library: any }} props
 */
function PlaylistTools({ pkey, title, one, every, library }) {
  // The one sheet open: '' none, 'keep' Download to this phone, 'files' Download the MP3 files.
  const [sheet, setSheet] = React.useState('');
  const cat = catalog();
  // Download the MP3 files: one of each song, what Play all plays, in its order (the ready-made zip's contents too).
  const songs = React.useMemo(() => (cat ? one.map((id) => cat.songById(id)).filter(Boolean) : []), [cat, one]);
  // Not sorted yet has no ready-made file (songs-sort 11-28): it is a waiting room, not a playlist to hand on.
  const canFiles = pkey !== 'unsorted' && !!SongFiles.wayFor(pkey);
  const [said, setSaid] = React.useState('');
  const kept = keptSets(library).find((x) => x.k === pkey) || null;
  const ids = kept && kept.all ? every : one;
  const share = () => {
    void shareText(title + ' · Songs of the Letters\n' + playlistLink(pkey)).then((r) => {
      setSaid(r === 'copied-instead' ? 'Link copied' : r === 'failed' ? 'Couldn’t share' : '');
    });
  };
  return (
    <div className="songs-set-tools">
      <SongKeepAction compact ids={ids} noteKey={'keep-set-' + pkey} label={'Download all ' + songCountLabel(ids.length)} onAsk={() => setSheet('keep')} />
      {canFiles ? <SongFilesAction compact pkey={pkey} title={title} songs={songs} onAsk={() => setSheet('files')} /> : null}
      <button type="button" className="songs-tool songs-share-btn" onClick={share} aria-label="Share">
        <UiIcon name="share" /><span className="songs-tool-name">Share</span><span className="songs-tool-sub">Send a link</span>
      </button>
      {said ? <p className="song-keep-note" role="status">{said}</p> : null}
      <KeepSheet open={sheet === 'keep'} onClose={() => setSheet('')} pkey={pkey} title={title} one={one} every={every} library={library}
        onFiles={canFiles ? () => setSheet('files') : null} />
      <SongFilesSheet open={canFiles && sheet === 'files'} onClose={() => setSheet('')} pkey={pkey} title={title} songs={songs}
        onKeep={() => setSheet('keep')} />
    </div>
  );
}

/**
 * The playlists kept on this phone, by name, above the songs kept one by one (picture sheet-3, Kept). Each says how
 * far its keep has got, or what joined it since. Forget takes the playlist off the list; its songs stay.
 * @param {{ library: any, onPush: (f: any) => void }} props
 */
function KeptPlaylists({ library, onPush }) {
  const cat = catalog();
  const keep = useSongKeep();
  const rows = keptSets(library);
  if (!rows.length) return null;
  return (
    <ListGroup label="Playlists" className="songs-sets">
      {rows.map((r) => {
        const songs = cat.songsForKey(r.k, !r.all);
        const ids = songs.map((s) => s.id);
        const p = keep.progressOf(ids);
        const fresh = r.grow ? [] : cat.joinedSince(songs, r.at).filter((s) => !keep.isKept(s.id));
        const line = !ids.length ? 'No songs here now'
          : p.busy ? 'Downloading ' + Math.min(p.total, p.kept + 1) + ' of ' + p.total + '…'
            : p.kept === p.total ? 'All ' + p.total + deviceCopy(' on this phone · ') + formatSongBytes(p.bytes)
              : p.kept + ' of ' + p.total + deviceCopy(' on this phone') + (fresh.length ? ' · ' + songCountLabel(fresh.length, 'new song', 'new songs') : '');
        return (
          <PlaylistRow key={r.k} covers={coversOf(songs)} title={keyTitle(r.k)} line={line} onClick={() => onPush(frameOfKey(r.k))}
            remove={{ label: 'Remove ' + keyTitle(r.k) + deviceCopy(' from this list (its songs stay on this phone)'), onClick: () => { library.removeSongSet(r.k); } }} />
        );
      })}
    </ListGroup>
  );
}

/**
 * A collection's or shelf's list: its title, Play all and Shuffle, its rows.
 * `onBrowse`: where an empty list of the listener's own sends them (the hub), when the hub is the page below.
 * @param {{ frame: any, library: any, playingId: string, active: boolean, onPush: (f: any) => void, onReplaceTop?: (f: any) => void, onBrowse?: (() => void) | null }} props
 */
function SongsList({ frame, library, playingId, active, onPush, onReplaceTop, onBrowse = null }) {
  const cat = catalog();
  const keep = useSongKeep();
  const [askingRemoveAll, setAskingRemoveAll] = React.useState(false);
  const keptList = frame.v === 'kept';
  const content = listContent(frame.v, library, frame.sp);
  // A family row in a letter's list leads with that letter's own version.
  const letterKey = frame.v.indexOf('letter:') === 0 ? frame.v.slice(7) : '';
  // The letter card's list ('sung:') holds only the versions that sing the letter's words, each family's vfeat first.
  const sungKey = frame.v.indexOf('sung:') === 0 ? frame.v.slice(5) : '';
  // A playlist (songs-sort: a sorted set, a maker, a volume) can be kept and shared by its key; a sorted set or a
  // volume's chip holds only its own versions, each family's lead first, as the letter card's list does.
  const pl = playlistOf(frame);
  const col = frame.v.indexOf('col:') === 0 ? frame.v.slice(4) : '';
  const split = col && (frame.sp === 'words' || frame.sp === 'about') ? frame.sp : '';
  const setName = pl && !col ? pl.key : '';
  const isMaker = setName.indexOf(MAKER) === 0;
  const allSongs = sungKey ? cat.songsForLetter(sungKey, { verbatim: true })
    : pl && !col ? cat.songsForKey(pl.key, false) : split ? cat.songsInVolume(col, split) : null;
  // A sound picked on a set's or a maker's page: the list, Play all and Shuffle are those songs.
  const styles = cat.styles();
  const sounds = React.useMemo(() => {
    if (!pl || col || !allSongs || cat.leadsOf(allSongs).length < CHIPS_FROM) return [];
    const out = Object.keys(styles).filter((k) => isGenre(k) || ALSO.indexOf(k) >= 0)
      .map((k) => ({ k, label: styles[k], n: cat.leadsOf(allSongs.filter((s) => cat.songSounds(s, k))).length })).filter((x) => x.n > 0)
      .sort((a, b) => Number(isGenre(b.k)) - Number(isGenre(a.k)) || b.n - a.n);
    return out.length > 1 ? out : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the catalog's version is what these read
  }, [frame.v, cat.getVersion()]);
  const sound = sounds.some((x) => x.k === frame.st) ? frame.st : '';
  const onlySongs = sound && allSongs ? allSongs.filter((s) => cat.songSounds(s, sound)) : allSongs;
  const fams = sound && onlySongs ? familiesOfSongs(onlySongs) : content.families;
  const versionsHere = (fam) => (onlySongs ? onlySongs.filter((s) => s.f === fam.id) : cat.versionsOf(fam));
  const leadFor = (fam) => (onlySongs ? versionsHere(fam)[0] || null
    : (letterKey ? cat.versionsOf(fam).find((s) => s.src && s.src.id === letterKey) : null) || cat.featuredOf(fam));
  const leads = fams ? fams.map(leadFor).filter(Boolean) : content.songs || [];
  const count = fams ? (onlySongs ? onlySongs.length : songsIn(fams)) : leads.length;
  // Spoken word: the whole Letters read with music sit one tap away, beside the spoken songs.
  const readings = setName === 'spoken' ? readingLetters() : [];
  // A volume's chips, each with its count of songs (one per family), shown once the catalog sorts that volume.
  const chips = React.useMemo(() => {
    if (!col) return [];
    const n = { '': cat.familiesFor({ col }).length, words: cat.leadsOf(cat.songsInVolume(col, 'words')).length, about: cat.leadsOf(cat.songsInVolume(col, 'about')).length };
    return n.words || n.about ? SPLITS.map((x) => ({ ...x, n: n[x.sp] })) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the catalog's version is what these read
  }, [col, cat.getVersion()]);
  const every = onlySongs ? onlySongs.map((s) => s.id) : fams ? fams.reduce((a, fam) => a.concat(cat.versionsOf(fam).map((s) => s.id)), []) : [];
  const seconds = (fams ? fams.reduce((sum, fam) => sum + versionsHere(fam).reduce((a, s) => a + s.d, 0), 0) : leads.reduce((a, s) => a + s.d, 0));
  const hours = seconds >= 3600 ? (Math.round(seconds / 360) / 10) + '\u00a0h' : Math.max(1, Math.round(seconds / 60)) + '\u00a0min';
  const ids = leads.map((s) => s.id);
  const play = (song, shuffle) => AudioPlayer.playSongs({ ids, startId: song ? song.id : undefined, shuffle: !!shuffle, label: content.title + (sound ? ' · ' + styles[sound] : '') });
  // K1: Keep all keeps every version shown here (the count the header states); the Kept list removes instead.
  const missing = keptList ? keep.missing() : [];
  const keptBytes = keptList ? keep.bytesOf(ids) : 0;
  // Rows are memoized: their taps call through these, so they play and open the list as it is now.
  const playRow = useLatestFn((s) => play(s, false));
  const openFamily = useLatestFn((f) => onPush({ k: 'song', v: f.id }));
  const openSongFamily = useLatestFn((s) => onPush({ k: 'song', v: s.f }));
  const removeRow = useLatestFn((s) => { void keep.remove([s.id]); });
  // A maker's, a volume's and the listener's own lists wear their first covers; a set says what it is in words.
  const art = ids.length && !(setName && !isMaker) ? coversOf(leads) : [];
  // newcomer: a link to a playlist that has no songs under that name any more (a maker renamed, a set gone) leads on to the songs.
  const emptyOf = EMPTY_LISTS[frame.v] || (/^set:/.test(frame.v) ? { icon: 'songs', title: 'No songs under this name' } : null);
  // A maker's songs come closest to the Word first (the catalog's order), and the Lord's Word only holds three sets:
  // each part wears its label, so the order reads at a glance (Corbin 2026-12-02).
  const groups = fams && isMaker ? groupsOf(fams, leadFor, sectionLabelOf) : fams && setName === ONLY ? groupsOf(fams, leadFor, setLabelOf) : null;
  const famRow = (fam) => <FamilyRow key={fam.id} fam={fam} song={leadFor(fam)} playingId={playingId} active={active} onPlay={playRow} onOpen={openFamily} inList mark={(!!col && !split) || !!letterKey} />;

  return (
    <>
      <header className={'songs-hero songs-list-hero' + (art.length ? ' has-art' : '')}>
        {ids.length ? (
          <div className="songs-list-head">
            {art.length ? <Mosaic covers={art} className="songs-list-art" /> : null}
            <div className="songs-list-facts">
              <p className="songs-list-eyebrow">{content.eyebrow}</p>
              {content.about ? <p className="songs-set-what">{content.about}</p> : null}
              <p className="songs-intro">{fams && count > fams.length
                // n3-09: Play all plays one version per song, so the songs and their versions are counted apart
                ? songCountLabel(fams.length) + ' · ' + songCountLabel(count, 'version', 'versions')
                : songCountLabel(count)} · {keptList ? formatSongBytes(keptBytes) + ' · they play offline' : hours}</p>
            </div>
          </div>
        ) : null}
        {ids.length ? (
          <div className="ui-btn-row songs-list-actions">
            <UiButton kind="primary" icon="play" onClick={() => play(null, false)}>Play all</UiButton>
            {ids.length > 1 ? <UiButton icon="shuffle" onClick={() => play(null, true)}>Shuffle</UiButton> : null}
          </div>
        ) : null}
        {/* songs-sort: a playlist keeps what Play all plays by default (the keep sheet offers every version and the
            grow switch); "Keep the other N" once some are here, "All N on this phone" once all are. Share sends its link. */}
        {pl && ids.length && !sound ? <PlaylistTools pkey={pl.key} title={keyTitle(pl.key)} one={ids} every={every} library={library} /> : null}
        {chips.length ? (
          <div className="ui-chips songs-chips songs-set-chips" role="radiogroup" aria-label="Which songs">
            {chips.map((x) => (
              <button key={x.sp || 'all'} type="button" className="ui-chip" role="radio" aria-checked={x.sp === split}
                onClick={() => { if (x.sp !== split && onReplaceTop) onReplaceTop(x.sp ? { k: 'list', v: frame.v, sp: x.sp } : { k: 'list', v: frame.v }); }}>
                {x.label}{x.sp ? <span className="songs-chip-n">{x.n}</span> : null}
              </button>
            ))}
          </div>
        ) : null}
        {sounds.length ? (
          <ChipLine label="Sounds" picked={sound}>
            {[{ k: '', label: 'All', n: 0 }].concat(sounds).map((x) => (
              <button key={x.k || 'all'} type="button" className="ui-chip" role="radio" aria-checked={x.k === sound}
                onClick={() => { if (x.k !== sound && onReplaceTop) onReplaceTop(x.k ? { k: 'list', v: frame.v, st: x.k } : { k: 'list', v: frame.v }); }}>
                {x.label}{x.n ? <span className="songs-chip-n">{x.n}</span> : null}
              </button>
            ))}
          </ChipLine>
        ) : null}
        {keptList && missing.length ? (
          <div className="song-keep-restore">
            <p>{'Your backup lists ' + songCountLabel(missing.length) + deviceCopy(' that you had downloaded. They aren’t on this phone now.')}</p>
            <SongKeepAction ids={missing} noteKey="keep-restore" label={'Download your ' + songCountLabel(missing.length) + ' again ({size})'} />
          </div>
        ) : null}
        {keptList && ids.length ? (
          askingRemoveAll ? (
            // W2-05: the Downloads screen's own strip (AudioOfflineScreen), words and buttons alike.
            <ConfirmStrip card label={deviceCopy('Remove all songs from this phone')}
              // One song left reads as that song, not 'all 1 song' (vot-ui walk, 11-18).
              question={(ids.length === 1 ? 'Remove this song' : 'Remove all ' + songCountLabel(ids.length)) + ' (' + formatSongBytes(keptBytes) + deviceCopy(') from this phone?')}
              lines={[ids.length === 1 ? 'You can download it again.' : 'You can download them again.']}
              cancelLabel={ids.length === 1 ? 'Keep it' : 'Keep them'} yesLabel={ids.length === 1 ? 'Yes, remove it' : 'Yes, remove all'}
              onCancel={() => setAskingRemoveAll(false)} onConfirm={() => { void keep.removeAll(); setAskingRemoveAll(false); }} />
          ) : (
            <UiButton kind="text" danger className="song-keep-remove-all" onClick={() => setAskingRemoveAll(true)}>{deviceCopy('Remove all from this phone')}</UiButton>
          )
        ) : null}
      </header>
      {keptList ? <KeptPlaylists library={library} onPush={onPush} /> : null}
      {readings.length ? (
        <ListGroup label="Whole Letters" className="songs-cols">
          <ListRow noLead one title="Letters read with music" value={songCountLabel(readings.length, 'letter', 'letters')} onClick={() => onPush({ k: 'readings' })} />
        </ListGroup>
      ) : null}
      <section className="songs-section" aria-label={content.title}>
        {readings.length && fams && fams.length ? <SectionLabel>Spoken songs</SectionLabel> : null}
        {keptList && content.songs && content.songs.length && keptSets(library).length ? <SectionLabel>{deviceCopy('Songs on this phone')}</SectionLabel> : null}
        {groups && groups.length ? groups.map((g) => (
          <React.Fragment key={g.label}>
            <SectionLabel>{g.label}</SectionLabel>
            <div className="ui-group songs-list">{g.fams.map(famRow)}</div>
          </React.Fragment>
        )) : fams && fams.length ? (
          <div className="ui-group songs-list">{fams.map(famRow)}</div>
        ) : content.songs && content.songs.length ? (
          <div className="ui-group songs-list">{content.songs.map((song) => <SongRow key={song.id} song={song} playingId={playingId} active={active} onPlay={playRow} onOpen={openSongFamily} onRemove={keptList ? removeRow : undefined} />)}</div>
        ) : emptyOf ? (
          <EmptyState icon={emptyOf.icon} title={emptyOf.title} text={content.empty}
            action={onBrowse ? { label: 'Browse the songs', onClick: onBrowse, kind: 'secondary' } : null} />
        ) : (
          <p className="songs-empty">{content.empty}</p>
        )}
      </section>
    </>
  );
}
