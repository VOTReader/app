/* ═══════════════════════════════════════════════════════════════════════
   SongPlayer — a song's page, which is the player while it plays (Corbin 2026-12-24: "having to go to a song then tap
   the song page at the open feels odd"; the design is number five of songs2). Cluster D; AudioManagerSheet puts it on
   its full screen in a reading's place and hands it the controls.

     above the cover   its name, and the letter it sings: the versions of a letter can each have a name of their own
     the covers        side by side: sideways is always another version, made by this person or another, the whole letter first
     under it          who made it, how it sounds, how long, whether it is a part; "20 versions ⌄" lays all of them out
     the people        a cover for each, the one playing ringed
     the words         on the letter's own lines, the sung one gold. A change of version goes on at that line
                       (utils/song-words.js). Scroll them and they take the page; pull down and the cover is back
     after the words   what is not a version of it: more from this letter, by whose words they are, and another song of this name

   Next and Previous go through the list it plays in: from a letter, its versions. The page is always the one that sounds.
   ═══════════════════════════════════════════════════════════════════════ */

import { AudioPlayer } from '../../utils/audio-player.js';
import { songIdOfKey } from '../../utils/audio-track.js';
import { SongCatalog, areTakes, songThumbUrl } from '../../utils/song-catalog.js';
import { songPeople, personName, plainTitle, versionWord, songPart, songPlace, songClock, songFromLine, songUnit } from '../../utils/song-people.js';
import { rankOf, songLine } from '../../utils/song-places.js';
import { letterLines, songWords, sameLine, LEAD } from '../../utils/song-words.js';
import { sungTimes } from '../../utils/song-times.js';
import { shareSongs, songLink } from '../../utils/song-link.js';
import { SongKeep, formatSongBytes } from '../../utils/song-keep.js';
import { SongVotes } from '../../utils/song-votes.js';
import { prefersReducedMotion, scrollBehavior } from '../../utils/reduced-motion.js';
import { useCorporaVersion, useStoreVersion } from '../../hooks/use-store-version.js';
import { useFollowWords, useLiveIndex } from '../../hooks/use-live-words.js';
import { SongCover, loadSongLyrics, useSongLyrics, lyricLineAt } from './SongParts.jsx';
import { songDownload, useSongsOnline } from './SongKeepParts.jsx';
import { songFile } from './SongFilesParts.jsx';
import { CoverStack, Name } from './SongRows.jsx';
import { useSongVote } from './SongVoteParts.jsx';
import { audioLibraryStore, PlayIcon } from './AudioShelf.jsx';
import { unitOfKey, unitParas } from './PlayerWords.jsx';
import { useDragToClose } from './SheetHandle.jsx';
import { playerFailLine } from './player-open.js';
import { sayDone } from './queue-menu.js';
import { ActionSheet } from './SelectField.jsx';
import { ListGroup, ListRow, SectionLabel } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';

/** @typedef {import('../../utils/song-catalog.js').Song} Song */
/** @typedef {import('../../utils/song-words.js').SongWords} SongWords */

/* ── the words of a version ─────────────────────────────────────────────── */

/** The letter a version sings, or the one its song is linked with. @param {Song} song @returns {string} its key, or '' */
function letterKeyOf(song) {
  const place = songPlace(song) || songPlace(SongCatalog.familyById(song.f));
  return place ? place.key : '';
}

/** @type {Map<string, import('../../utils/song-words.js').LetterLines | null>} */
const _letters = new Map();
/** @type {WeakMap<object, Map<string, SongWords | null>>} */
const _words = new WeakMap();

/** A version's words on the letter's lines, worked out once. Those of a song that came without times, or without any, stand in the
 *  app's own table (song-times.js), so they are there before its words file is, or in its place.
 *  @param {Song} song @param {any} lyrics @returns {SongWords | null} */
function wordsOf(song, lyrics) {
  const sung = SongCatalog.isWordOnly(song) ? sungTimes(song.id) : null;
  if (!lyrics && (!sung || sung.inside)) return null;
  const key = letterKeyOf(song);
  const unit = key ? unitOfKey(key) : null;
  if (unit && !_letters.has(key)) _letters.set(key, letterLines(key, unitParas(unit, null)));
  const at = unit ? key : '';
  let known = _words.get(lyrics || song);
  if (!known) { known = new Map(); _words.set(lyrics || song, known); }
  if (!known.has(at)) known.set(at, songWords(lyrics, unit ? _letters.get(key) || null : null, SongCatalog.isWordOnly(song), sung));
  return known.get(at) || null;
}

/** How long a change of version waits for the words that say where to go on. */
const WORDS_WAIT_MS = 1500;

/**
 * Another version of the song that plays, at the line being sung.
 * @param {Song} from @param {Song} to @param {() => boolean} still whether it is still wanted once the words are here
 * @returns {Promise<void>}
 */
async function changeVersion(from, to, still) {
  const late = new Promise((done) => { setTimeout(() => done(null), WORDS_WAIT_MS); });
  const got = await Promise.race([Promise.all([loadSongLyrics(from), loadSongLyrics(to)]), late]);
  if (!still()) return;
  const at = got ? sameLine(wordsOf(from, got[0]), AudioPlayer.getPreciseTime(), wordsOf(to, got[1])) : 0;
  AudioPlayer.switchSongVersion(to.id, { at: to.d && at > to.d - 2 ? 0 : at });
}

/** What a version is, said whole: a letter read aloud without music has no sound to name. @param {Song} s @param {string} [by] */
const said = (s, by = ', ') => [personName({ name: s.cr || '' }), versionWord(s), songClock(s.d), songPart(s)].filter(Boolean).join(by);

/** What a version says where the next may say something longer: each stands in the room of the longest, so the page keeps still.
 *  @param {{ all: string[], now: string, end?: any }} props  end: a sign after it */
const Steady = ({ all, now, end }) => (
  <span className="sp-steady">{[...new Set([now, ...all])].map((t) => <span key={t} aria-hidden={t === now ? undefined : 'true'}><Name end={end}>{t}</Name></span>)}</span>
);

/* ── the covers side by side ────────────────────────────────────────────── */

/** The large cover: the one the lists hold (kept on the phone with a downloaded song) under the sharp one. @param {{ song: Song }} props */
function BigCover({ song }) {
  const [bad, setBad] = React.useState('');
  const url = songThumbUrl(song, 512);
  return (
    <>
      <SongCover song={song} className="sp-cover" />
      {bad === url ? null : <img className="sp-cover sp-cover-sharp" src={url} alt="" decoding="async" onError={() => setBad(url)} />}
    </>
  );
}

const SLOP_PX = 6;
/** A swipe past this share of the way to the next cover, or this fast (px a ms), goes there. */
const FAR = 0.2;
const FLICK = 0.4;
const GAP_PX = 18;

/**
 * This version's cover and the next one on either side, moved by a finger, the keys or a change made elsewhere.
 * @param {{ versions: Song[], at: number, size: number, width: number, held: boolean, isOff: (s: Song) => boolean, sayAs: (s: Song) => string,
 *   onGo: (s: Song) => boolean, onNear: (i: number, share: number) => void, onPlay: () => void }} props
 *   at: the version that plays, or that is on its way; onGo: false when it is refused; onNear: the one nearest the middle
 */
function Covers({ versions, at, size, width, held, isOff, sayAs, onGo, onNear, onPlay }) {
  const [shown, setShown] = React.useState(at);
  const off = React.useRef(0);
  const anim = React.useRef(0);
  const root = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const drag = React.useRef(/** @type {{ id: number, x: number, y: number, t: number, on: boolean } | null} */ (null));
  const swiped = React.useRef(false);
  const from = Math.min(shown, versions.length - 1);
  const dir = Math.sign(at - from);
  const slot = (/** @type {number} */ d) => (d && d === dir ? at : from + d);
  const step = size * 0.9 + GAP_PX;
  const place = () => {
    const box = root.current;
    if (!box) return;
    box.querySelectorAll('[data-d]').forEach((/** @type {any} */ el) => {
      const d = Number(el.dataset.d) - off.current, far = Math.min(1, Math.abs(d));
      el.style.transform = 'translateX(' + (width / 2 - size / 2 + d * step).toFixed(1) + 'px) scale(' + (1 - 0.2 * far).toFixed(3) + ')';
      el.style.opacity = String(1 - 0.45 * far);
    });
    onNear(Math.abs(off.current) > 0.5 ? slot(Math.sign(off.current)) : from, Math.abs(off.current));
  };
  const ease = (/** @type {number} */ to, /** @type {(() => void) | undefined} */ done) => {
    cancelAnimationFrame(anim.current);
    const a = off.current, t0 = performance.now(), ms = to ? 300 : 200;
    const tick = (/** @type {number} */ t) => {
      const x = Math.min(1, Math.max(0, (t - t0) / ms));
      off.current = a + (to - a) * (1 - Math.pow(1 - x, 3));
      place();
      if (x < 1) anim.current = requestAnimationFrame(tick); else if (done) done();
    };
    anim.current = requestAnimationFrame(tick);
  };
  React.useLayoutEffect(place);
  React.useEffect(() => {
    if (at === shown) { if (off.current && !drag.current) ease(0, undefined); return undefined; }
    const there = () => { off.current = 0; setShown(at); };
    if (prefersReducedMotion()) there(); else ease(dir, there);
    return () => cancelAnimationFrame(anim.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a change of version, and nothing else, moves them
  }, [at, shown]);

  const go = (/** @type {number} */ d) => {
    const to = versions[from + d];
    if (d && to && onGo(to)) return;
    ease(0, undefined);
  };
  const onPointerDown = (/** @type {any} */ e) => {
    swiped.current = false;
    if (dir || (e.pointerType === 'mouse' && e.button !== 0)) return;
    cancelAnimationFrame(anim.current);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), on: false };
  };
  const onPointerMove = (/** @type {any} */ e) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    if (!g.on) {
      if (Math.abs(dx) < SLOP_PX || Math.abs(dx) < Math.abs(e.clientY - g.y)) return;
      g.on = swiped.current = true;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_e) { /* a synthetic pointer */ }
    }
    let o = -dx / step;
    if (!versions[from + Math.sign(o)]) o *= 0.25;   // nothing that way: it gives a little
    off.current = Math.max(-1, Math.min(1, o));
    place();
  };
  const onPointerUp = (/** @type {any} */ e) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    if (!g.on) return;
    const fast = Math.abs(e.clientX - g.x) / Math.max(1, performance.now() - g.t) > FLICK && Math.abs(e.clientX - g.x) > 24;
    go(e.type !== 'pointercancel' && (Math.abs(off.current) > FAR || fast) ? Math.sign(off.current) : 0);
  };
  const near = [-1, 0, 1].map((d) => ({ d, s: versions[slot(d)] })).filter((x, i, all) => x.s && all.findIndex((y) => y.s === x.s) === i);
  return (
    <div className="sp-covers" ref={root} style={{ height: size }} role="group" aria-label="Versions"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onClickCapture={(e) => { if (swiped.current) { swiped.current = false; e.stopPropagation(); e.preventDefault(); } }}
      onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d && versions[from + d]) { e.preventDefault(); go(d); } }}>
      {near.map(({ d, s }) => (
        <div key={s.id} data-d={d} className={'sp-card' + (isOff(s) ? ' is-off' : '')} style={{ width: size, height: size }}>
          <BigCover song={s} />
          {d ? (
            <button type="button" className="sp-card-hit" onClick={() => go(d)}
              aria-label={(d > 0 ? 'Next' : 'Previous') + ' version: ' + sayAs(s)} />
          ) : held ? <button type="button" className="sp-card-hit" onClick={onPlay} aria-label="Play"><span className="sp-play"><PlayIcon /></span></button> : null}
        </div>
      ))}
    </div>
  );
}

/* ── one version's cover, wherever they stand side by side ──────────────── */

/** One version, or the one of a person's that a tap plays. `others`: the edges behind it, that person's other versions.
 *  @param {{ song: Song, name: string, more?: string, others?: Song[], on: boolean, off: boolean, label: string, onClick: () => void }} props */
function VersionTile({ song, name, more = '', others = [], on, off, label, onClick }) {
  return (
    <button type="button" className={'sp-tile' + (on ? ' is-on' : '') + (off ? ' is-off' : '')} role="radio" aria-checked={on} aria-label={label} onClick={onClick}>
      <CoverStack song={song} others={others} className="sp-tile-pic" />
      <span className="sp-tile-name"><Name>{name}</Name></span>
      {more ? <span className="sp-tile-more">{more}</span> : null}
    </button>
  );
}

/** One person's songs, over the page he is on. @param {string} name @returns {(() => void) | null} */
function personPage(name) {
  const known = name && typeof window !== 'undefined' && typeof window.__openSongs === 'function'
    && SongCatalog.songMakers().some((/** @type {any} */ m) => m.name === name);
  return known ? () => window.__openSongs([{ k: 'list', v: 'set:maker:' + name }], '') : null;
}

/* ── what stands after the words ────────────────────────────────────────── */

/**
 * The songs that are not versions of this one, and yet belong beside it, each with its versions: from its letter, the ones in
 * the letter's own words (read aloud, in another language), partly in them, in the flock's own; then others of its name.
 * @param {Song | null} song @returns {Song[][][]}
 */
function besideSong(song) {
  /** @type {Song[][][]} */
  const out = [[], [], [], []];
  if (!song) return out;
  const from = (/** @type {Song} */ s) => s.src.k + s.src.id, letter = songPlace(song) ? from(song) : '', name = plainTitle(SongCatalog.songTitle(song)), own = SongCatalog.takesOf(song);
  for (const fam of SongCatalog.families()) {
    const versions = SongCatalog.versionsOf(fam), named = versions.length > 0 && (fam.id === song.f || plainTitle(SongCatalog.songTitle(versions[0])) === name);
    for (const s of versions) {
      const group = from(s) === letter && songPlace(s) ? out[rankOf(s)] : named ? out[3] : null;
      if (!group || own.includes(s)) continue;
      const same = group.find((l) => l[0].f === s.f && areTakes(l[0], s));
      if (same) same.push(s); else group.push([s]);
    }
  }
  return out;
}

/** @param {{ title: string, songs: Song[][] }} props */
function BesideRows({ title, songs }) {
  if (!songs.length) return null;
  const rows = songs.map((l) => songLine(l)), ids = rows.map((r) => r.lead.id);
  return (
    <ListGroup label={title} className="sp-beside">
      {rows.map((r, i) => (
        <ListRow key={r.lead.id} lead={<SongCover song={r.lead} className="ui-row-lead is-cover" />} title={r.title} chevron={false}
          meta={[r.line, r.count ? '' : versionWord(r.lead)].filter(Boolean).join(' · ')} ariaLabel={'Play ' + r.title}
          onClick={() => { AudioPlayer.playSongs({ ids: ids.slice(i).concat(ids.slice(0, i)), label: title }); }} />
      ))}
    </ListGroup>
  );
}

/* ── the words ──────────────────────────────────────────────────────────── */

const WordsPara = React.memo(function WordsPara(/** @type {{ para: import('../../utils/song-words.js').WordsPara, now: number, sung: Set<number> }} */ { para, now, sung }) {
  return (
    <p dir="auto" className={(para.verse ? '' : 'is-prose') + (para.kind ? ' is-' + para.kind : '') + (para.tight ? ' is-tight' : '')}>
      {para.lines.map((ln, i) => (
        <span key={i} className="sp-line">
          {ln.map((x, k) => <React.Fragment key={x.c}>{k ? ' ' : ''}<span data-c={x.c} className={x.c === now ? 'is-now' : sung.has(x.c) ? 'is-sung' : undefined}>{x.t}</span></React.Fragment>)}
        </span>
      ))}
    </p>
  );
});

/* ── the page ───────────────────────────────────────────────────────────── */

/** The page's box, and how large the words are: what decides how large the cover may be. */
function useRoom(/** @type {any} */ ref) {
  const [room, setRoom] = React.useState({ w: 412, h: 915, scale: 1 });
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => {
      const w = el.clientWidth || 412, h = el.clientHeight || 915;
      const scale = Number(getComputedStyle(document.documentElement).getPropertyValue('--font-scale')) || 1;
      setRoom((was) => (was.w === w && was.h === h && was.scale === scale ? was : { w, h, scale }));
    };
    read();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null;
    if (ro) ro.observe(el);
    return () => { if (ro) ro.disconnect(); };
  }, [ref]);
  return room;
}

/**
 * @param {{ state: any, track: any, song: Song | null, dock: any, onClose: () => void, onSheet: (name: 'sleep' | 'upnext') => void, sleepValue: string, upValue: string }} props
 *   song: null until the catalog is here; dock: the slider and the buttons under everything
 */
export function SongPlayer({ state, track, song, dock, onClose, onSheet, sleepValue, upValue }) {
  const id = songIdOfKey(track.key) || '';
  const library = audioLibraryStore();
  useStoreVersion(library);
  useStoreVersion(SongKeep);
  const corpora = useCorporaVersion();
  const online = useSongsOnline();
  React.useEffect(() => {
    const load = /** @type {any} */ (globalThis).__loadVotCorpus;
    if (typeof load === 'function') Promise.resolve(load()).catch(() => {});
  }, []);

  const versions = React.useMemo(() => SongCatalog.takesOf(song), [song]);
  const people = React.useMemo(() => songPeople(versions), [versions]);
  const many = versions.length > 1;
  /** The names its versions go by: more than one where people sing a letter by a name of their own. */
  const names = React.useMemo(() => [...new Set(versions.map(SongCatalog.songTitle))], [versions]);
  const sayAs = (/** @type {Song} */ s) => (names.length > 1 ? SongCatalog.songTitle(s) + ', ' : '') + said(s);

  /** The version asked for while its words are looked up; '' when the one that plays is the one shown. */
  const [want, setWant] = React.useState('');
  const asked = React.useRef('');
  asked.current = want;
  React.useEffect(() => { setWant(''); }, [id]);
  const at = Math.max(0, versions.findIndex((s) => s.id === (want || id)));
  const isOff = (/** @type {Song} */ s) => !online && s.id !== id && !SongKeep.isKept(s.id);
  /** Each person's version that was heard last: a tap on them comes back to it. */
  const last = React.useRef(/** @type {Record<string, string>} */ ({}));
  if (song) last.current[song.cr || ''] = song.id;
  /** The one a person's cover stands for and plays: heard last, else the first; with no signal, one that is on the phone. */
  const theirs = (/** @type {string} */ name, /** @type {Song[]} */ songs) => {
    const can = songs.filter((s) => !isOff(s));
    return can.find((s) => s.id === last.current[name]) || can[0] || songs[0];
  };
  const go = (/** @type {Song} */ to) => {
    if (!song || to.id === (want || id)) return false;
    // Not on the phone and no signal: the player says so, and what plays goes on.
    if (isOff(to)) { AudioPlayer.switchSongVersion(to.id); return false; }
    if (to.id === id) { setWant(''); return true; }
    setWant(to.id);
    asked.current = to.id;
    void changeVersion(song, to, () => asked.current === to.id).then(() => { if (asked.current === to.id) setWant(''); });
    return true;
  };
  // The words of the covers beside this one are asked for with it, so a swipe finds them here.
  React.useEffect(() => {
    if (!song || !online) return;
    void loadSongLyrics(song).then(() => { for (const s of [versions[at - 1], versions[at + 1]]) if (s) void loadSongLyrics(s); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Under the covers stands the version nearest the middle, also while a finger moves them.
  const [nearAt, setNearAt] = React.useState(at);
  const nearNow = React.useRef(at);
  const cap = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const head = React.useRef(/** @type {HTMLHeadingElement | null} */ (null));
  const onNear = (/** @type {number} */ i, /** @type {number} */ share) => {
    const ink = String(Math.min(1, Math.max(0, 1 - Math.min(share, 1 - share) * 1.8)));
    if (cap.current) cap.current.style.opacity = ink;
    if (head.current && names.length > 1) head.current.style.opacity = ink;
    if (nearNow.current !== i) { nearNow.current = i; setNearAt(i); }
  };
  const near = versions[nearAt] || versions[at] || song;
  const title = near ? SongCatalog.songTitle(near) : track.title || 'Untitled song';

  const lyrics = useSongLyrics(song);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the letters' own version stands for what wordsOf reads of them
  const words = React.useMemo(() => (song ? wordsOf(song, lyrics) : null), [id, lyrics, corpora]);
  const find = React.useMemo(() => (words && words.at.length ? (/** @type {number} */ t) => { const i = lyricLineAt(words.at, t + LEAD); return i < 0 ? -1 : words.at[i].c; } : null), [words]);
  /** The lines this version sings, with a second to go to. */
  const sung = React.useMemo(() => new Set(words ? words.at.map((x) => x.c) : []), [words]);
  const time = Number(state.time) || 0;
  const now = useLiveIndex(find, time);

  /* The words take the page when they are scrolled, or from the start where the letters are large. */
  const page = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const room = useRoom(page);
  const large = room.scale >= 1.4;
  const side = room.h <= 500 && room.w >= 600;
  const [read, setRead] = React.useState(/** @type {boolean | null} */ (null));
  const [away, setAway] = React.useState(false);
  /** The song, whichever version of it plays. */
  const which = many ? versions[0].id : id;
  React.useEffect(() => { setRead(null); setAway(false); }, [which]);
  const beside = React.useMemo(() => besideSong(song), [which, song && SongCatalog.songTitle(song), corpora]);   // eslint-disable-line react-hooks/exhaustive-deps
  const reading = !side && (read === null ? large && !!(words && words.at.length) && !state.restoring : read);
  const box = useFollowWords((words && words.of) || id, now, { follow: !away });
  const settle = React.useRef(/** @type {any} */ (0));
  const setReading = (/** @type {boolean} */ on) => {
    if (on === reading) return;
    setRead(on);
    clearTimeout(settle.current);
    settle.current = setTimeout(() => { setAway(false); box.letGo(); }, 340);
  };
  React.useEffect(() => () => clearTimeout(settle.current), []);
  const y0 = React.useRef(0);
  const handAt = React.useRef(0);
  const hand = () => { handAt.current = Date.now(); box.hand(); };
  const onWordsScroll = () => {
    // Scrolled far from the sung line by hand, the page stays there till the line is back in sight.
    if (Date.now() - handAt.current > 1500 || !box.ref.current) return;
    const lit = box.ref.current.querySelector('.is-now');
    if (!lit) return;
    const l = lit.getBoundingClientRect(), b = box.ref.current.getBoundingClientRect();
    setAway(l.bottom < b.top - 90 || l.top > b.bottom + 160);
  };
  const hear = (/** @type {any} */ e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-c]') : null;
    const sel = typeof window.getSelection === 'function' ? window.getSelection() : null;
    if (!el || !words || (sel && !sel.isCollapsed)) return;
    const line = words.at.find((x) => x.c === Number(el.dataset.c));
    if (!line) { sayDone(sung.size ? 'Not sung in this version' : 'This song can’t jump to a line yet'); return; }
    setAway(false);
    box.letGo();
    AudioPlayer.seek(line.s - LEAD);
    if (state.status === 'paused') AudioPlayer.toggle();
  };

  const width = side ? room.w / 2 - 12 : room.w;
  const rowed = versions.length > 2, parts = versions.some(songPart);
  // On its side the cover gives up what the lines round it need, whichever of them wrap.
  const [gave, setGave] = React.useState({ at: '', px: 0 }), hero = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const held = [which, room.w, room.h, room.scale].join(' '), give = gave.at === held ? gave.px : 0;
  const size = Math.round(Math.max(72, side ? Math.min(width * 0.5, room.h - (rowed ? 246 : 192)) - give
    : many ? Math.min(width * 0.53, 218, room.h * 0.32) * (large || room.h < 700 ? 0.72 : 1) : (song && !song.lyr ? Math.min(width * 0.8, 340, room.h * 0.42) : Math.min(width * 0.64, 264, room.h * 0.38)) * (large ? 0.8 : 1)));
  React.useLayoutEffect(() => {
    const el = side ? hero.current : null;
    if (!el || !el.firstElementChild) return undefined;
    const fit = () => { const over = el.scrollHeight - el.clientHeight; if (over > 0) setGave((was) => ({ at: held, px: (was.at === held ? was.px : 0) + over })); };
    fit();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(el.firstElementChild);
    return () => { if (ro) ro.disconnect(); };
  }, [side, held]);
  const tight = large || room.h < 800;
  const byPerson = people.length > 1;
  const nearPerson = near ? near.cr || '' : '';
  /** One cover for each who made it, theirs that plays or was heard last; for one person's versions, each of them. */
  const row = !rowed ? [] : byPerson
    ? people.map((p) => ({ key: p.name, song: (near && nearPerson === p.name && near) || theirs(p.name, p.songs), name: personName(p), songs: p.songs, on: nearPerson === p.name }))
    : versions.map((s) => ({ key: s.id, song: s, name: names.length > 1 ? SongCatalog.songTitle(s) : versionWord(s) || songClock(s.d), songs: [s], on: !!near && near.id === s.id }));
  const versionsOf = (/** @type {{ songs: Song[] }} */ c) => (c.songs.length > 1 ? c.songs.length + ' versions' : '');
  const rowLabel = (/** @type {{ name: string, songs: Song[] }} */ c) => [c.name, versionsOf(c)].filter(Boolean).join(', ');
  /** A tap goes to that one; on the person who is playing already it shows what else there is of theirs. */
  const pick = (/** @type {{ on: boolean, song: Song, songs: Song[] }} */ c) => { if (!c.on) go(c.song); else if (c.songs.length > 1) setSheet('versions'); };
  const strip = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const onKey = (row.find((c) => c.on) || {}).key;
  React.useLayoutEffect(() => {
    const el = strip.current, on = /** @type {HTMLElement | null} */ (el && el.querySelector('.is-on'));
    if (el && on && typeof el.scrollTo === 'function') el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2, behavior: scrollBehavior() });
  }, [onKey, reading, tight]);

  const [sheet, setSheet] = React.useState(/** @type {'' | 'versions' | 'menu'} */ (''));
  const close = React.useCallback(() => setSheet(''), []);
  const place = song ? songPlace(song) : null;
  // A song by another name than its letter's says which letter it sings, unless that name is a paragraph.
  const byName = !!place && place.title.length > 0 && place.title.length <= 64 && !!song && SongCatalog.isWordOnly(song) && plainTitle(place.title) !== plainTitle(title);
  const fromLine = byName && place ? place.title : songFromLine(song);
  const unit = !song ? '' : song.src.k === 'bible' ? 'passage' : songUnit(song);
  const [book, chapter] = place && !place.key && song ? song.src.id.split(':') : [];
  const text = !place ? null : place.key ? { key: place.key, title: place.title } : { key: 'bible-kjv:' + book, partLabel: 'Chapter ' + chapter, title: place.line };
  const openLetter = text && typeof window !== 'undefined' && typeof window.__openAudioText === 'function'
    ? () => { window.__openAudioText(text); onClose(); } : null;
  const openPerson = (/** @type {string} */ name) => { const open = personPage(name); return open ? () => { setSheet(''); open(); onClose(); } : null; };
  const saved = !!(library && typeof library.isSongSaved === 'function' && library.isSongSaved(id));
  const kind = !song ? '' : SongCatalog.isWordOnly(song) ? 'The Lord’s Word only' : SongCatalog.songMixLabel(song) ? 'Partly the Word' : '';
  const failLine = playerFailLine(state);
  const nameTap = near ? openPerson(nearPerson) : null;
  const nameLine = <Steady all={people.map(personName)} now={personName({ name: nearPerson })} end={nameTap ? <UiIcon name="chev" size="sm" /> : null} />;

  // The head and the song's name are the drag zone; a tap on the small title brings the cover back.
  const grab = useDragToClose(onClose, (target) => /** @type {HTMLElement | null} */ (target.closest('.audio-manager-sheet')));
  const down = React.useRef(0);
  const topTap = (/** @type {any} */ e) => { if (reading && (!e.detail || Math.abs(e.clientY - down.current) < 5)) setReading(false); };

  return (
    <div className={'sp' + (reading ? ' is-reading' : '') + (side ? ' is-side' : '') + (many ? '' : ' is-one')} ref={page}>
      <header className="sp-head">
        <button type="button" className="sheet-handle-back np-close" onClick={onClose} aria-label="Close player"><UiIcon name="down" /></button>
        <div className="sp-top" {...grab} onPointerDown={(e) => { down.current = e.clientY; grab.onPointerDown(e); }} onClick={topTap}>
          {reading ? (
            <button type="button" className="sp-small" aria-label={title + '. Show the cover'}>
              {song ? <SongCover song={song} className="sp-cover" /> : null}
              <span><b>{title}</b><small>{personName({ name: (song && song.cr) || '' })}</small></span>
            </button>
          ) : kind ? <span className="sp-kind">{kind}</span> : null}
        </div>
        <button type="button" className={'np-star' + (saved ? ' is-on' : '')} onClick={() => { if (library && library.toggleSongSaved) library.toggleSongSaved(id); }}
          aria-label={saved ? 'Remove ' + title + ' from Saved' : 'Save ' + title} title={saved ? 'Saved' : 'Save'}><UiIcon name="star" filled={saved} /></button>
        <button type="button" className="np-star" aria-haspopup="dialog" aria-label={'More for ' + title} title="More" onClick={() => setSheet('menu')} disabled={!song}><UiIcon name="more" /></button>
      </header>

      <div className="sp-hero" ref={hero} aria-hidden={reading || undefined}>
        <div className="sp-hero-in">
          <h2 className="sp-title" id="audio-manager-title" ref={head} {...grab} onClick={undefined}><Steady all={names} now={title} /></h2>
          {fromLine ? (openLetter
            ? <button type="button" className="sp-from" onClick={openLetter}>{fromLine}<UiIcon name="chev" size="sm" /></button>
            : <p className="sp-from">{fromLine}</p>) : null}
          {song ? (
            <Covers key={which} versions={versions} at={at} size={size} width={width} isOff={isOff} sayAs={sayAs}
              held={!!state.restoring && !(time > 0)} onPlay={() => AudioPlayer.toggle()} onGo={go} onNear={onNear} />
          ) : <SongCover song={{ id }} className="sp-cover sp-alone" />}
          {near ? (
            <div className="sp-cap" ref={cap}>
              {nameTap ? <button type="button" className="sp-name" onClick={nameTap}>{nameLine}</button> : <span className="sp-name">{nameLine}</span>}
              <p className={'sp-what' + (parts ? ' has-parts' : '')}>
                <span>{[versionWord(near), songClock(near.d), songPart(near)].filter(Boolean).join(' · ')}</span>
                {many ? <button type="button" className="sp-count" aria-haspopup="dialog" onClick={() => setSheet('versions')}>{versions.length + '\u00a0versions'}<UiIcon name="down" size="sm" /></button> : null}
              </p>
            </div>
          ) : null}
          {failLine ? <p className="sp-status" role="status">{failLine}</p> : null}
          {row.length && !tight ? (
            <div className="sp-people" ref={reading ? undefined : strip} role="radiogroup" aria-label={byPerson ? 'Who made it' : 'Versions'}>
              {row.map((c) => <VersionTile key={c.key} song={c.song} name={c.name} more={versionsOf(c)} others={c.songs.filter((s) => s !== c.song).slice(0, 2)} on={c.on} off={isOff(c.song)}
                label={rowLabel(c)} onClick={() => pick(c)} />)}
            </div>
          ) : null}
        </div>
      </div>
      {row.length && (reading || tight) ? (
        <div className="sp-chips" ref={strip} role="radiogroup" aria-label={byPerson ? 'Who made it' : 'Versions'}>
          {row.map((c) => (
            <button key={c.key} type="button" className={'sp-chip' + (c.on ? ' is-on' : '') + (isOff(c.song) ? ' is-off' : '')} role="radio" aria-checked={c.on} aria-label={rowLabel(c)} onClick={() => pick(c)}>
              <SongCover song={c.song} className="sp-cover" />{c.name}{c.songs.length > 1 ? <span className="sp-n">{c.songs.length}</span> : null}
            </button>
          ))}
        </div>
      ) : null}

      <div className="sp-words" ref={box.ref} tabIndex={0} role="region" aria-label="The words" onClick={hear} onScroll={onWordsScroll}
        onTouchStart={(e) => { y0.current = e.touches[0].clientY; hand(); }}
        onTouchMove={(e) => { hand(); const dy = e.touches[0].clientY - y0.current; if (dy < -14) setReading(true); else if (dy > 40 && e.currentTarget.scrollTop <= 0) setReading(false); }}
        onWheel={(e) => { hand(); if (e.deltaY > 0) setReading(true); else if (e.currentTarget.scrollTop <= 0) setReading(false); }}
        onKeyDown={(e) => { if (e.target !== e.currentTarget) return; hand(); if (/^(ArrowDown|PageDown|End)$/.test(e.key)) setReading(true); else if (/^(ArrowUp|PageUp|Home)$/.test(e.key) && e.currentTarget.scrollTop <= 0) setReading(false); }}>
        {words ? <div className="sp-text">{words.paras.map((p, i) => <WordsPara key={(words.of || id) + i} para={p} sung={sung} now={p.lines.some((ln) => ln.some((x) => x.c === now)) ? now : -1} />)}</div>
          : song && song.dl === 'instrumental' ? <p className="sp-none">Instrumental</p> : null}
        {['More from', 'With words from', 'Inspired by'].map((t, i) => <BesideRows key={t} title={t + ' this ' + unit} songs={beside[i]} />)}
        <BesideRows title={beside[3].length > 1 ? 'Other songs with this name' : 'Another song with this name'} songs={beside[3]} />
      </div>

      {dock}

      {sheet === 'versions' && song ? (
        <VersionsSheet title={names.length > 1 && place ? place.title || place.line : title} named={names.length > 1} versions={versions} now={want || id} isOff={isOff} sayAs={sayAs} onGo={go} openPerson={openPerson} onClose={close}
          line={words && now >= 0 ? words.clauses[now] : ''} first={words && words.at.length ? words.clauses[words.at[0].c] : ''} />
      ) : null}
      {sheet === 'menu' && song ? <SongMenu song={song} title={title} onSheet={onSheet} sleepValue={sleepValue} upValue={upValue} onClose={close} /> : null}
    </div>
  );
}

/**
 * What Next will bring, between the two times: by its name, or where that is the one playing, by who made it, or how it sounds
 * and how long it is. The player says which (comesNext: with no signal the next one on this phone). A tap shows Up next.
 * @param {{ song: Song | null, queue: any[], qi: number, onOpen: () => void }} props
 */
export function SongNext({ song, queue, qi, onOpen }) {
  useSongsOnline();
  useStoreVersion(SongKeep);
  const to = AudioPlayer.comesNext({ queue, qi }), t = queue[to];
  if (!t || to === qi) return null;
  const next = SongCatalog.songById(songIdOfKey(t.key) || ''), title = next ? SongCatalog.songTitle(next) : t.title || 'Untitled song';
  const word = !next || !song || plainTitle(title) !== plainTitle(SongCatalog.songTitle(song)) ? title
    : next.cr !== song.cr ? personName({ name: next.cr || '' }) : [versionWord(next), songClock(next.d)].filter(Boolean).join(' · ');
  return <button type="button" className="sp-next" aria-haspopup="dialog" onClick={onOpen}>{'Next: ' + word}<UiIcon name="chev" size="sm" /></button>;
}

/* ── its sheets ─────────────────────────────────────────────────────────── */

/**
 * All versions, by who made them, the sung line over them; those that sing a part stand under that word. A tap plays one at that
 * line and the sheet stays, to try the next.
 * @param {{ title: string, named: boolean, versions: Song[], now: string, line: string, first: string, isOff: (s: Song) => boolean, sayAs: (s: Song) => string,
 *   onGo: (s: Song) => boolean, openPerson: (name: string) => (() => void) | null, onClose: () => void }} props  named: they go by names of their own
 */
function VersionsSheet({ title, named, versions, now, line, first, isOff, sayAs, onGo, openPerson, onClose }) {
  // Between two lines the last one stands on, in quiet ink; before anything is sung, the first.
  const sung = React.useRef('');
  if (line) sung.current = line;
  const ids = versions.map((s) => s.id);
  const left = versions.filter((s) => !SongKeep.isKept(s.id));
  const can = SongKeep.availability() === 'ok' && !left.some(isOff) && left.length > 0;
  const from = Math.max(0, ids.indexOf(now));
  return (
    <ActionSheet open portal title={title} onClose={onClose} className="sp-versions" actions={[
      { id: 'all', icon: 'play', label: 'Play all ' + ids.length, onSelect: () => { AudioPlayer.playSongs({ ids: ids.slice(from).concat(ids.slice(0, from)), label: title }); } },
      ...(can ? [{ id: 'keep', icon: 'dl', label: left.length < ids.length ? 'Download the other ' + left.length : 'Download all ' + ids.length,
        sub: formatSongBytes(left.reduce((n, s) => n + s.b, 0)) + ' · plays here offline',
        onSelect: () => { void SongKeep.keep(left.map((s) => s.id)).then((r) => sayDone(r.text || 'Downloading: ' + title)); } }] : []),
    ]}>
      {first ? <p className={'sp-sung' + (line ? '' : ' is-still')} aria-hidden="true">{line || sung.current || first}</p> : null}
      {[versions.filter((s) => !s.pt), versions.filter((s) => s.pt)].map((list, i) => (list.length ? (
        <React.Fragment key={i}>
          {i ? <SectionLabel>{songPart(list[0])}</SectionLabel> : null}
          <div className={'sp-walls' + (named ? ' is-named' : '')}>
            {songPeople(list).map((p) => {
              const open = openPerson(p.name);
              return (
                <section key={p.name} className={p.songs.length > 1 ? 'is-full' : ''}>
                  {open ? <button type="button" className="sp-who" onClick={open}><span><Name end={<UiIcon name="chev" size="sm" />}>{personName(p)}</Name></span></button> : <h3 className="sp-who">{personName(p)}</h3>}
                  <div className="sp-wall" role="radiogroup" aria-label={personName(p)}>
                    {p.songs.map((s) => {
                      const [name, ...more] = [named ? SongCatalog.songTitle(s) : '', versionWord(s), songClock(s.d)].filter(Boolean);
                      return <VersionTile key={s.id} song={s} name={name} more={more.join(' · ')} on={s.id === now} off={isOff(s)} label={sayAs(s)} onClick={() => { onGo(s); }} />;
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </React.Fragment>
      ) : null))}
    </ActionSheet>
  );
}

/** @param {{ song: Song, title: string, sleepValue: string, upValue: string, onSheet: (name: 'sleep' | 'upnext') => void, onClose: () => void }} props */
function SongMenu({ song, title, sleepValue, upValue, onSheet, onClose }) {
  const vote = useSongVote(song.id);
  const keep = songDownload(song, title), file = songFile(song);
  const tap = (/** @type {1 | -1} */ v) => { SongVotes.tap(song.id, v); };
  return (
    <ActionSheet open portal title={title} sub={said(song, ' · ')} lead={<SongCover song={song} className="ui-sheet-lead" />} className="song-menu-sheet" onClose={onClose} actions={[
      { id: 'upnext', icon: 'list', label: 'Up next', value: upValue, onSelect: () => onSheet('upnext') },
      { id: 'sleep', icon: 'moon', label: 'Sleep timer', value: sleepValue, onSelect: () => onSheet('sleep') },
      ...(keep ? [keep] : []),
      ...(file ? [file] : []),
      { id: 'share', icon: 'share', label: 'Share', onSelect: () => shareSongs(title, songLink(song)) },
    ]}>
      <div className="ui-btn-row song-menu-votes" role="group" aria-label={'Your vote on ' + title}>
        <button type="button" className={'ui-btn song-vote-up' + (vote === 1 ? ' is-on' : '')} role="switch" aria-checked={vote === 1} onClick={() => tap(1)}><UiIcon name="like" filled={vote === 1} />I like it</button>
        <button type="button" className={'ui-btn song-vote-down' + (vote === -1 ? ' is-on' : '')} role="switch" aria-checked={vote === -1} onClick={() => tap(-1)}><UiIcon name="nope" filled={vote === -1} />Not for me</button>
      </div>
    </ActionSheet>
  );
}
