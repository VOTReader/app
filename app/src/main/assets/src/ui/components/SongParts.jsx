/* ═══════════════════════════════════════════════════════════════════════
   SongParts — the small shared pieces of Songs of the Letters (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   The cover, the round play button, the length clock, the icons and the
   select sheet every songs surface draws with. They live HERE, beside the
   player, because the mini-player bar and the listening desk (both in the
   always-mounted shell) draw a song with them too; the Songs screens
   (lazy bundle-h until lz1) read them as free globals, one copy of each.

   The build rules come from the approved pictures (calls/ai-music/mockups,
   "Build rules taken from the pictures"): covers with a radius and a gold
   hairline, a 44 px OUTLINED round ▶ that turns FILLED gold while its song
   plays, tokens only.
   ═══════════════════════════════════════════════════════════════════════ */

import { deviceCopy } from '../../utils/device-word.js';
import { songThumbUrl, songById, SONGS_HOST, SongCatalog, songTrack } from '../../utils/song-catalog.js';
import { songIdOfKey } from '../../utils/audio-track.js';
import { PlayIcon, PauseIcon, audioLibraryStore } from './AudioShelf.jsx';
import { SheetHandle } from './SheetHandle.jsx';
import { SongKeep } from '../../utils/song-keep.js';
import { shareSongs, songLink } from '../../utils/song-link.js';
import { NetStatus, isNetworkError } from '../../utils/net-status.js';
import { KeepIcon, songDownload, useSongsOnline } from './SongKeepParts.jsx';
import { useSongVote } from './SongVoteParts.jsx';
import { SongVotes } from '../../utils/song-votes.js';
import { queueMenuItems } from './queue-menu.js';
import { ActionSheet } from './SelectField.jsx';
import { UiIcon } from './UiIcon.jsx';
import { whole } from './UiParts.jsx';
import { useStoreVersion } from '../../hooks/use-store-version.js';

/**
 * A length in seconds as the pictures print it: 4:12 (1:02:05 past an hour).
 * @param {unknown} value @returns {string}
 */
export function songClock(value) {
  // Fix list 46: no length in the catalog prints nothing ('Collection · 0:00' read as a song of no length).
  if (!(Number(value) > 0)) return '';
  const total = Math.max(0, Math.round(Number(value) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = (s < 10 ? '0' : '') + s;
  return h ? h + ':' + (m < 10 ? '0' : '') + m + ':' + ss : m + ':' + ss;
}

/**
 * "1 song", "1,082 songs" — the count words every songs label uses.
 * @param {number} n @param {string} [one] @param {string} [many] @returns {string}
 */
export function songCountLabel(n, one = 'song', many = 'songs') {
  const count = Math.max(0, Math.floor(Number(n) || 0));
  return count.toLocaleString('en-US') + ' ' + (count === 1 ? one : many);
}

/**
 * The id of the song the player holds now, or '' when it holds none.
 * @param {any} state the AudioPlayer state @returns {string}
 */
export function currentSongId(state) {
  const queue = state && Array.isArray(state.queue) ? state.queue : [];
  const cur = queue[state ? state.qi : 0];
  return cur && typeof cur.key === 'string' ? songIdOfKey(cur.key) || '' : '';
}

/** @param {any} state @returns {boolean} the player is sounding or about to */
export function playerIsActive(state) {
  return !!state && (state.status === 'playing' || state.status === 'loading');
}

/**
 * The letter a song or family was made from, when the catalog links it with
 * medium or high confidence (README §1.4; low is never shown): its key, its
 * title once the letters have loaded, and its collection's label.
 * @param {{ src?: { k?: string, id?: string, c?: string } } | null | undefined} item
 * @param {(letter: any) => void} [take] handed the letter itself, once the letters have loaded
 * @returns {{ key: string, title: string, colLabel: string } | null}
 */
export function songLetterOf(item, take) {
  const src = item && item.src;
  if (!src || src.k !== 'letter' || !src.id || (src.c !== 'h' && src.c !== 'm')) return null;
  const at = src.id.indexOf(':');
  if (at < 1) return null;
  const volKey = src.id.slice(0, at);
  const id = src.id.slice(at + 1);
  const reg = /** @type {any} */ (globalThis).COL_BY_KEY;
  const col = reg && typeof reg.get === 'function' ? reg.get(volKey) : null;
  const arrFn = /** @type {any} */ (globalThis).colLetterArr;
  const letters = col && typeof arrFn === 'function' ? arrFn(col) : [];
  const letter = Array.isArray(letters) ? letters.find((l) => l && l.id === id) : null;
  if (take) take(letter);
  return { key: src.id, title: (letter && letter.title) || '', colLabel: (col && col.label) || '' };
}

/**
 * The line under a song's lyrics. Only a song that sings the letter's own words
 * (the verbatim gate, Corbin 2026-09-25) names the letter as their source; an
 * interpretation's words are the song's own.
 * @param {boolean} verbatim @param {{ title: string } | null | undefined} letter @returns {string}
 */
export function songLyricsFoot(verbatim, letter) {
  if (!verbatim) return 'Lyrics transcribed from the song';
  return letter && letter.title ? 'Words from the letter “' + letter.title + '” · lyrics transcribed' : 'Lyrics transcribed';
}

/**
 * The song a family row speaks for: the version the player holds when it is
 * one of this family's, else the family's featured one.
 * @param {string} familyId @param {string} playingId @returns {boolean}
 */
export function familyIsPlaying(familyId, playingId) {
  const song = playingId ? songById(playingId) : null;
  return !!(song && song.f === familyId);
}

/**
 * A song's cover: the publisher's square thumb, over a ♪ tile that shows while
 * it loads, when it fails, and offline. Decorative (the row names the song).
 * @param {{ song: any, large?: boolean, className?: string }} props
 */
export function SongCover({ song, large = false, className = '' }) {
  const url = song ? songThumbUrl(song, large ? 512 : 256) : '';
  const [failed, setFailed] = React.useState('');
  return (
    <span className={'song-cover' + (className ? ' ' + className : '')} aria-hidden="true">
      <span className="song-cover-note">♪</span>
      {url && failed !== url ? <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(url)} /> : null}
    </span>
  );
}

/**
 * The mark of the song that is playing (songs-modern): three small bars over its cover, moving while it sounds and
 * still while it is paused. Decorative: the row and its play control say the state.
 * @param {{ on?: boolean }} props
 */
export function SongEq({ on = false }) {
  return <span className={'song-eq' + (on ? ' is-on' : '')} aria-hidden="true"><i /><i /><i /></span>;
}

/**
 * The round ▶ at the right of a song row: 44 px, outlined, FILLED gold while
 * its song plays (then it pauses).
 * @param {{ playing: boolean, label: string, onClick: () => void, disabled?: boolean }} props
 */
export function SongPlayButton({ playing, label, onClick, disabled = false }) {
  return (
    <button
      type="button"
      className={'song-play' + (playing ? ' is-playing' : '')}
      disabled={disabled}
      onClick={(event) => { event.stopPropagation(); onClick(); }}
      aria-label={(playing ? 'Pause ' : 'Play ') + label}
    >
      {playing ? <PauseIcon /> : <PlayIcon />}
    </button>
  );
}

/**
 * One song row (walk W-02, 2026-09-25): a tap ANYWHERE on the row plays its song (a family row plays its lead
 * version) — for an older listener the natural first tap must make sound. The round ▶ stays as the visible
 * affordance and the pause state, and is the row's accessible control (the row-wide hit area is a pointer
 * convenience, out of the tab order like the bar's pull-tab). A family with more than one version carries a
 * tappable "N versions ›" in its second line (44 px tall) that opens its song page. `children` sit before the ▶
 * (the Kept list's Remove). A row whose song is kept on this phone leads its second line with a quiet ⤓ "On this
 * phone" (W2-02): offline, those are the rows that play, and every other row is disabled (Corbin 2026-10-05: "Disable
 * certain features when offline"; NetStatus via useSongsOnline). The row now playing can always pause. `mark`: a song
 * whose every word is a Letter's or Scripture's says "The Word only" first, in gold (a list that holds all kinds).
 * @param {{ key?: any, song: any, title: string, mark?: boolean, line?: string, versions?: number, onVersions?: () => void, len?: string,
 *   current?: boolean, playing?: boolean, onPlay: () => void, children?: any, by?: string }} props
 */
export function SongListRow({ song, title, mark = false, by = '', line = '', versions = 0, onVersions, len = '', current = false, playing = false, onPlay, children = null }) {
  // Each row hears the keep store and Saved itself: the letter card and the hub draw rows without subscribing to them.
  useStoreVersion(SongKeep);
  const library = songLibrary();
  useStoreVersion(library);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const id = song && song.id ? String(song.id) : '';
  const keep = SongKeep.statusOf(id);
  const kept = keep === 'kept';
  const off = !useSongsOnline() && !kept && !current;
  // W3d (listen.html au-style): cover, title, one meta line ("maker · 4:30", "4:10 · 2 versions"), the star, one menu.
  // A hybrid says so first (hub 11-28): "Partly the Letter's words · 4:30", wherever its row shows (Partly the Word
  // holds Letter and Bible hybrids alike, so the mark tells them apart there too).
  const only = mark && keep !== 'keeping' && SongCatalog.isWordOnly(song);
  const many = versions > 1 ? versions + '\u00a0versions' : '';
  // With "The Word only" before it the line has room for one more thing: how many versions, else the maker, else how long.
  const meta = keep === 'keeping' ? 'Downloading…' : keep === 'failed' ? 'It didn’t download' : only ? many || line || len : [SongCatalog.songMixLabel(song), line, len, many].filter(Boolean).join(' · ');
  const saved = !!id && !!library && typeof library.isSongSaved === 'function' && library.isSongSaved(id);
  const openPage = onVersions || (song && song.f && typeof window !== 'undefined' && typeof window.__openSongs === 'function'
    ? () => window.__openSongs([{ k: 'song', v: song.f }], '') : undefined);
  return (
    <div data-place={id || undefined} className={'ui-row songs-row' + (current ? ' is-current' : '') + (off ? ' is-unavailable' : '')}
      onContextMenu={id ? (event) => { event.preventDefault(); setMenuOpen(true); } : undefined}>
      <button type="button" className="ui-row-main" onClick={onPlay} disabled={off} aria-current={current ? 'true' : undefined}
        aria-label={(playing ? 'Pause ' : 'Play ') + title}>
        <SongCover song={song} className="ui-row-lead is-cover" />
        {current ? <SongEq on={playing} /> : null}
        <span className="ui-row-text">
          <span className="ui-row-title">{title}</span>
          {meta || kept || only ? (
            <span className="ui-row-meta">
              {kept ? <span className="songs-row-kept" title={deviceCopy('On this phone')}><KeepIcon /><span className="sr-only">{deviceCopy('On this phone')}</span></span> : null}
              {only ? <span className="songs-row-only">The Word only</span> : null}{only && meta ? '\u00a0· ' : ''}{whole(meta)}
            </span>
          ) : null}
        </span>
      </button>
      {children}
      {id && library ? (
        <button type="button" className={'ui-row-star' + (saved ? ' is-on' : '')} title={saved ? 'Saved' : 'Save'}
          aria-label={(saved ? 'Remove ' + title + ' from Saved' : 'Save ' + title)} onClick={() => library.toggleSongSaved(id)}>
          <UiIcon name="star" filled={saved} />
        </button>
      ) : null}
      {id ? (
        <button type="button" className="ui-row-menu" aria-label={'More for ' + title} title={'More for ' + title} aria-haspopup="dialog"
          onClick={(event) => { event.stopPropagation(); setMenuOpen(true); }}>
          <UiIcon name="more" />
        </button>
      ) : null}
      {menuOpen ? <SongMenuSheet song={song} title={title} by={by} line={line} onOpenPage={openPage} onClose={() => setMenuOpen(false)} /> : null}
    </div>
  );
}

/** Who made the song a track is, '' for a reading or before the catalog is here. @param {any} track @returns {string} */
export function songwriterOf(track) {
  const song = songById(songIdOfKey(track && track.key) || '');
  return (song && song.cr) || '';
}

/** The listen store (Saved, Recently played), or null before it is published. @returns {any} */
function songLibrary() {
  return typeof audioLibraryStore === 'function' ? audioLibraryStore() : null;
}

/** Share, under Play on a playlist's page and a song's. @param {{ onClick: () => void }} props */
export function SongsShare({ onClick }) {
  return <button type="button" className="songs-tool songs-share-btn" onClick={onClick}><UiIcon name="share" /><span className="songs-tool-name">Share</span></button>;
}

/**
 * The song menu (listen.html au-songmenu): the song and its line, I like it | Not for me, then Play next, Add to the
 * end of Up next, Song page and lyrics, Open the letter, More by its songwriter, Share, Download. One menu, the same order on every song row. Save is the row's
 * star, not a menu line (listen item 3).
 * `by`: the songwriter whose page it opens over: that page is not offered again.
 * @param {{ song: any, title: string, by?: string, line?: string, onOpenPage?: () => void, onClose: () => void }} props
 */
export function SongMenuSheet({ song, title, by = '', line = '', onOpenPage, onClose }) {
  const id = String(song.id);
  useStoreVersion(SongKeep);
  // With no signal a song that is not on the phone cannot play: it is not lined up either (its row's play is off).
  const canPlay = useSongsOnline() || SongKeep.isKept(id);
  const vote = useSongVote(id);
  const letter = songLetterOf(song);
  const keep = songDownload(song, title);
  const writer = song.cr !== by && SongCatalog.songMakers().some((m) => m.name === song.cr && m.n > 1) ? song.cr : '';
  // The song's collection, not the row's line (a style list's row names its maker): "Letters from Timothy · 2:53".
  // Its shelf by its sorted basis; a song not sorted yet names none (hub 11-28).
  const sub = [SongCatalog.songShelfLabel(song) || (song.bs === 'unsorted' ? '' : line), songClock(song.d)].filter(Boolean).join(' · ');
  const actions = [
    ...(canPlay ? queueMenuItems({ tracks: [songTrack(song)], name: title }) : []).map((m) => ({
      id: m.id, icon: m.id === 'next' ? 'next' : 'plus', label: m.id === 'queue' ? 'Add to Up next' : m.text, onSelect: m.onSelect,
    })),
    ...(onOpenPage ? [{ id: 'page', icon: 'music', label: 'Song page and lyrics', onSelect: onOpenPage }] : []),
    ...(letter && typeof window.__openAudioText === 'function'
      ? [{ id: 'letter', icon: 'book', label: 'Open the letter', sub: letter.title, onSelect: () => window.__openAudioText({ key: letter.key, title: letter.title }) }] : []),
    ...(writer && typeof window.__openSongs === 'function'
      ? [{ id: 'writer', icon: 'pen', label: 'More by ' + writer, onSelect: () => window.__openSongs([{ k: 'list', v: 'set:maker:' + writer }], '') }] : []),
    ...(song.f ? [{ id: 'share', icon: 'share', label: 'Share', onSelect: () => shareSongs(title, songLink(song)) }] : []),
    ...(keep ? [keep] : []),
  ];
  const tap = (/** @type {1 | -1} */ v) => { SongVotes.tap(id, v); };
  return (
    <ActionSheet open portal onClose={onClose} title={title} sub={sub} lead={<SongCover song={song} className="ui-sheet-lead" />} actions={actions} className="song-menu-sheet">
      <div className="ui-btn-row song-menu-votes" role="group" aria-label={'Your vote on ' + title}>
        <button type="button" className={'ui-btn song-vote-up' + (vote === 1 ? ' is-on' : '')} role="switch" aria-checked={vote === 1} onClick={() => tap(1)}>
          <UiIcon name="like" filled={vote === 1} />I like it
        </button>
        <button type="button" className={'ui-btn song-vote-down' + (vote === -1 ? ' is-on' : '')} role="switch" aria-checked={vote === -1} onClick={() => tap(-1)}>
          <UiIcon name="nope" filled={vote === -1} />Not for me
        </button>
      </div>
    </ActionSheet>
  );
}

/** @type {import('react').SVGProps<SVGSVGElement>} */
const ICON = { viewBox: '0 0 24 24', 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };

export function ShuffleIcon() {
  return <svg {...ICON}><path d="M3.5 7h3.2c2.2 0 3.6 1 4.9 3l1.8 3c1.2 2 2.7 3 4.9 3h2.2M3.5 17h3.2c1.6 0 2.8-.5 3.8-1.6M14 8.6c1-1.1 2.2-1.6 3.8-1.6h2.7" /><path d="M18 4.5l2.5 2.5L18 9.5M18 14.5l2.5 2.5-2.5 2.5" /></svg>;
}

/** @param {{ one?: boolean }} props */
export function RepeatIcon({ one = false }) {
  return <svg {...ICON}><path d="M5 11V9.5A2.5 2.5 0 0 1 7.5 7H19M16.5 4.5L19 7l-2.5 2.5M19 13v1.5a2.5 2.5 0 0 1-2.5 2.5H5M7.5 19.5L5 17l2.5-2.5" />{one ? <path d="M11.3 10.8l1.2-.8v4" strokeWidth="1.6" /> : null}</svg>;
}

export function NextIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M6 5.2v13.6L15.6 12 6 5.2z" /><path d="M16.4 5.2h2.2v13.6h-2.2z" /></svg>;
}

export function PrevIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M18 5.2v13.6L8.4 12 18 5.2z" /><path d="M5.4 5.2h2.2v13.6H5.4z" /></svg>;
}

/**
 * A choice sheet in the app's select-sheet grammar (the Settings pickers):
 * every version of a song in the desk. `onChange` gets the chosen id; the sheet closes itself.
 * @param {{ title: string, sub?: string, options: { id: string, label: string, meta?: string }[], value?: string, onChange: (id: string) => void, onClose: () => void }} props
 */
export function ChoiceSheet({ title, sub, options, value, onChange, onClose }) {
  const sheetId = 'song-choice-' + React.useId();
  useModalRegistry({ id: sheetId, dismiss: onClose, active: true });
  const trapRef = useFocusTrap(true);
  return (
    <>
      <div className="select-sheet-backdrop open" aria-hidden="true" onClick={onClose} />
      <div id={sheetId} className="select-sheet song-choice-sheet" ref={trapRef} role="dialog" aria-modal="true" aria-labelledby={sheetId + '-t'} onClick={(event) => event.stopPropagation()}>
        <SheetHandle onClose={onClose} />
        <div className="select-sheet-title" id={sheetId + '-t'}>{title}</div>
        {sub ? <div className="ui-sheet-sub ws2-sheet-sub">{whole(sub)}</div> : null}
        <div className="select-sheet-options" role="radiogroup" aria-labelledby={sheetId + '-t'}>
          {options.map((opt) => (
            <button key={opt.id} type="button" role="radio" className={'select-sheet-option' + (opt.id === value ? ' selected' : '')} aria-checked={opt.id === value} onClick={() => { onChange(opt.id); onClose(); }}>
              <div className="select-sheet-option-main">
                <span className="select-sheet-option-label">{opt.label}</span>
                {opt.meta ? <span className="select-sheet-option-meta">{opt.meta}</span> : null}
                {opt.id === value ? <span className="select-sheet-option-check" aria-hidden="true" /> : null}
              </div>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/* ── lyrics (catalog-schema.md: lyrics/<id>.json, only when lyr > 0) ─────── */

const LYRICS_TIMEOUT_MS = 15000;
/** @type {Map<string, Promise<{ synced: boolean, lines: { t: string, s: number, e: number }[] } | null>>} */
const _lyrics = new Map();

/**
 * A song's lyrics, fetched once per launch and kept in memory (the service
 * worker keeps the file stale-while-revalidate in the PWA). Null when the song
 * has none, or the file cannot be read; a failure is forgotten so the next ask
 * tries again. Lines are validated; times are the publisher's own (no offset).
 * @param {any} song @returns {Promise<{ synced: boolean, lines: { t: string, s: number, e: number }[] } | null>}
 */
export function loadSongLyrics(song) {
  const id = song && typeof song.id === 'string' ? song.id : '';
  if (!id || !/^[0-9a-f]{12}$/.test(id) || !(song.lyr > 0)) return Promise.resolve(null);
  const known = _lyrics.get(id);
  if (known) return known;
  const run = (async () => {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), LYRICS_TIMEOUT_MS) : null;
    try {
      const res = await fetch(SONGS_HOST.origin + '/songs/lyrics/' + id + '.json', { credentials: 'omit', signal: ctl ? ctl.signal : undefined });
      NetStatus.reportOk();
      if (!res.ok) throw new Error('lyrics ' + res.status);
      const raw = await res.json();
      const lines = (Array.isArray(raw && raw.lines) ? raw.lines : [])
        .filter((l) => l && typeof l.t === 'string' && l.t.trim())
        .map((l) => ({ t: l.t.trim().slice(0, 400), s: Number(l.s) || 0, e: Number(l.e) || 0 }));
      if (!lines.length) return null;
      // A line is highlighted by its time ONLY when the dual-leg gate passed (lyr 2 = synced true).
      return { synced: raw.synced === true && song.lyr === 2, lines };
    } catch (_e) {
      if (isNetworkError(_e)) NetStatus.reportFailure();
      _lyrics.delete(id);
      return null;
    } finally { if (timer) clearTimeout(timer); }
  })();
  _lyrics.set(id, run);
  return run;
}

/** Test seam. */
export function _resetSongLyricsForTests() { _lyrics.clear(); }

/**
 * The lyrics of a song as React state: undefined while loading, null when there are none.
 * @param {any} song
 */
export function useSongLyrics(song) {
  const id = song && song.id;
  const [state, setState] = React.useState(/** @type {any} */ ({ id: '', value: undefined }));
  React.useEffect(() => {
    let live = true;
    if (!song || !(song.lyr > 0)) { setState({ id, value: null }); return undefined; }
    setState({ id, value: undefined });
    loadSongLyrics(song).then((value) => { if (live) setState({ id, value }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return state.id === id ? state.value : undefined;
}

/**
 * The index of the line sung at `time` in synced lyrics, or -1 (before the
 * first line, or between lines longer than a breath).
 * @param {{ s: number, e: number }[]} lines @param {number} time @returns {number}
 */
export function lyricLineAt(lines, time) {
  let at = -1;
  for (let i = 0; i < lines.length; i++) { if (lines[i].s <= time) at = i; else break; }
  if (at < 0) return -1;
  const next = lines[at + 1];
  const end = Math.max(lines[at].e, next ? Math.min(next.s, lines[at].e + 2) : lines[at].e + 2);
  return time < end ? at : -1;
}

/* ── finding a song (the hub's Find box and Search's shortcut row) ─────── */

/** `sung`: each family's letter as Find compares it, filled when a line is first looked for.
 *  @type {{ key: string, map: Map<string, string>, sung: Map<string, string> | null } | null} */
let _hay = null;

/**
 * n3-07: what Find compares - lowercase, every apostrophe the straight one
 * (the live catalog writes "God’s Glory"; a keyboard types '), accents gone.
 * @param {string} s @returns {string}
 */
function foldSongText(s) {
  return String(s || '').toLocaleLowerCase().replace(/[‘’ʼ`´]/g, "'")
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Words alone, a space on either side: a line is found whatever its commas and line breaks. @param {string} s */
const wordsOf = (s) => ' ' + foldSongText(s).replace(/'/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';

/** The words of the letter behind each family whose song sings nothing else. @param {{ sung: Map<string, string> | null }} hay */
function sungWords(hay) {
  if (hay.sung) return hay.sung;
  /** @type {Map<string, string>} */
  const byLetter = new Map();
  hay.sung = new Map();
  for (const fam of SongCatalog.families()) {
    const lead = SongCatalog.featuredOf(fam);
    if (!SongCatalog.isWordOnly(lead) && !SongCatalog.isVerbatimSong(lead)) continue;
    /** @type {any} */
    let text = null;
    const from = songLetterOf(fam, (l) => { text = l; });
    if (!from || !text) continue;
    if (!byLetter.has(from.key)) {
      byLetter.set(from.key, wordsOf([
        ...(text.blocks || []).map((/** @type {any} */ b) => (b.segments || []).filter((/** @type {any} */ g) => g.t !== 'fn').map((/** @type {any} */ g) => g.v).join('')),
        ...(text.paragraphs || []).map((/** @type {any} */ p) => p.text),
      ].join(' ')));
    }
    hay.sung.set(fam.id, byLetter.get(from.key) || '');
  }
  return hay.sung;
}

/**
 * Everything a search looks through, per family: its title, each version's
 * label and maker, the letter it came from and that letter's collection.
 * Rebuilt only when the catalog or the (lazy) letters change.
 */
function songHaystacks() {
  const corpus = /** @type {any} */ (globalThis).__votCorpus;
  const key = SongCatalog.getVersion() + ':' + (corpus && typeof corpus.getVersion === 'function' ? corpus.getVersion() : 0);
  if (_hay && _hay.key === key) return _hay;
  const reg = /** @type {any} */ (globalThis).COL_BY_KEY;
  /** @type {Map<string, string>} */
  const map = new Map();
  for (const fam of SongCatalog.families()) {
    const parts = [fam.t];
    for (const s of SongCatalog.versionsOf(fam)) parts.push(s.t, s.v, s.cr || '');
    const letter = songLetterOf(fam);
    if (letter) parts.push(letter.title, letter.colLabel);
    const col = fam.col && reg && typeof reg.get === 'function' ? reg.get(fam.col) : null;
    if (col && col.label) parts.push(col.label);
    map.set(fam.id, foldSongText(parts.join(' ')));
  }
  _hay = { key, map, sung: null };
  return _hay;
}

/**
 * The song families a query finds (every word must appear somewhere in the
 * song's words: its title, a version, a maker, its letter), optionally within
 * one style; then the songs of a letter's words alone whose letter has the line
 * typed (two words or more). An in-memory filter over the loaded catalog; no
 * index, nothing fetched. [] before the catalog is in.
 * @param {unknown} query @param {string} [style] @param {any[]} [sung] filled with the ones found by a line
 * @returns {any[]}
 */
export function findSongFamilies(query, style, sung = []) {
  if (!SongCatalog.loaded) return [];
  const words = foldSongText(String(query || '').trim()).split(/\s+/).filter(Boolean);
  const list = SongCatalog.familiesFor(style ? { style } : {});
  if (!words.length) return list;
  const hay = songHaystacks();
  const line = words.length > 1 ? wordsOf(words.join(' ')).trimEnd() : '';
  const lines = line.length > 8 ? sungWords(hay) : null;
  const found = list.filter((fam) => {
    const h = hay.map.get(fam.id) || '';
    if (words.every((w) => h.indexOf(w) >= 0)) return true;
    if (lines && (lines.get(fam.id) || '').indexOf(line) >= 0) sung.push(fam);
    return false;
  });
  return found.concat(sung);
}

/** Whether a song or a songwriter goes by the name typed. @param {string} name @param {string} query @param {boolean} [part] */
export function songNameIs(name, query, part = false) {
  const n = wordsOf(name), q = wordsOf(query);
  return part ? q.length > 4 && n.indexOf(q.trimEnd()) >= 0 : n === q;
}
