/* ═══════════════════════════════════════════════════════════════════════
   SongRows — a song as it stands in a list, anywhere in the app (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   Songs and every list behind it, a letter's own songs, Saved and what is on the phone all draw a song with these
   (utils/song-places.js says what a row holds):

     SongRow          one song: its cover, large, with the edges of its other versions behind it; its name, who made it
     SongPeopleCard   one song two or more people have each made their own way, or a letter sung under several names: a cover for each
     SongRows         a list of both, with one menu and one ear on the player and the phone for all of them
     openSong         what a tap does: it plays, in its list, and its page opens; the one that plays already only opens

   A row draws from plain props and is memoized: a list can hold 1,300, and the player's clock ticks once a second. */

import { deviceCopy } from '../../utils/device-word.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { NetStatus } from '../../utils/net-status.js';
import { areTakes, placeIn } from '../../utils/song-catalog.js';
import { SongKeep } from '../../utils/song-keep.js';
import { songOffSaved } from '../../utils/saved-shelf.js';
import { personName, personWord, songFaces, songPart } from '../../utils/song-people.js';
import { usePlayerShape, useStoreVersion } from '../../hooks/use-store-version.js';
import { audioLibraryStore } from './AudioShelf.jsx';
import { requestFullPlayer } from './player-open.js';
import { KeepIcon, useSongsOnline } from './SongKeepParts.jsx';
import { SongCover, SongEq, SongMenuSheet, currentSongId, playerIsActive } from './SongParts.jsx';
import { UiIcon } from './UiIcon.jsx';
import { whole } from './UiParts.jsx';

/** @typedef {import('../../utils/song-catalog.js').Song} Song */
/** @typedef {import('../../utils/song-places.js').SongLine} SongLine */

/** The most songs a queue takes by name (audio-player/songs.js); every song there is goes by a filter. */
const BY_NAME = 1000;

/**
 * What a list hands the player: its rows as they stand; `song`, where it has no row (a version off a card), in its own song's place.
 * @param {Song[]} leads @param {Song | null} song @param {string} label
 */
export function queueOf(leads, song, label) {
  if (leads.length > BY_NAME) {
    // The filter knows only each song's first version: with no signal, what is on the phone goes by name.
    const here = NetStatus.isOffline() ? leads.filter((s) => SongKeep.isKept(s.id)) : [];
    if (!here.length || here.length > BY_NAME) return { filter: {}, onePerFamily: true, label };
    leads = here;
  }
  let at = !song || leads.some((s) => s.id === song.id) ? -2 : placeIn(leads, song);
  if (at === -1) at = leads.findIndex((s) => areTakes(s, song));
  return { ids: leads.map((s, i) => (i === at && song ? song.id : s.id)), label };
}

/** A tap on a song: it plays, the rest of its list after it, and its page opens. @param {Song} song @param {Song[]} leads @param {string} label */
export function openSong(song, leads, label) {
  const st = AudioPlayer.getState();
  if (currentSongId(st) !== song.id && !AudioPlayer.playSongs({ ...queueOf(leads, song, label), startId: song.id })) return;
  requestFullPlayer();
}

/** Play a list from its top, or shuffled: no page opens, the bar has it. @param {Song[]} leads @param {string} label @param {boolean} [shuffle] */
export function playList(leads, label, shuffle = false) {
  AudioPlayer.playSongs({ ...queueOf(leads, null, label), shuffle });
}

/** The song the player holds and whether it sounds, without its clock: the lists hear the player through this. */
function playerMark() {
  const st = AudioPlayer.getState();
  return currentSongId(st) + '|' + (playerIsActive(st) ? 'on' : '');
}

/** @returns {{ playingId: string, active: boolean }} the song on now; the screen draws again only when that changes */
export function useSongNow() {
  const [playingId, on] = usePlayerShape(playerMark).split('|');
  return { playingId, active: !!on };
}

/** A name that is one long word breaks where its own words do: "Escritura|Moderna", "Steadfast|Repetition|0776".
 *  `end`, a sign after it, stays on the line of its last word. @param {{ children: string, end?: any }} props */
export function Name({ children, end = null }) {
  const parts = children.split(' ').map((w) => (w.length > 11 ? w.replace(/([a-z])(?=[A-Z\d])/g, '$1\n') : w)).join(' ').split('\n');
  const tail = end ? parts.pop() || '' : '', cut = tail.lastIndexOf(' ') + 1;
  return (
    <>
      {parts.map((p, i) => <React.Fragment key={i}>{i ? <wbr /> : null}{p}</React.Fragment>)}
      {end ? <>{parts.length ? <wbr /> : null}{tail.slice(0, cut)}<span className="ui-nowrap">{tail.slice(cut)}{end}</span></> : null}
    </>
  );
}

/**
 * A cover, and behind it the edges of up to two others: there is more than one version. `mark`: 1 it is on, 2 it sounds.
 * @param {{ song: any, others?: any[], mark?: number, className?: string, children?: any }} props
 */
export function CoverStack({ song, others = [], mark = 0, className = '', children = null }) {
  return (
    <span className={'sg-cv' + (others.length ? ' has-more' : '') + (className ? ' ' + className : '')} aria-hidden="true">
      <SongCover song={song} />
      {others.map((s) => <span className="sg-edge" key={s.id}><SongCover song={s} /></span>)}
      {mark ? <SongEq on={mark > 1} /> : null}
      {children}
    </span>
  );
}

/**
 * One song. @param {{ key?: any, row: SongLine, mark?: number, keep?: string, off?: boolean, onOpen: (song: any, row: SongLine) => void,
 *   onMenu?: (song: any, row: SongLine) => void, action?: any }} props  keep: where it stands with the phone (SongKeep.statusOf);
 *   off: no signal and not on the phone; action: a button of the list's own (the star of Saved, the x of what is on the phone)
 */
function SongRowPlain({ row, mark = 0, keep = '', off = false, onOpen, onMenu, action = null }) {
  const { lead, title } = row;
  const line = off ? deviceCopy('Not on this phone') : keep === 'keeping' ? 'Downloading…' : keep === 'failed' ? 'It didn’t download' : row.line;
  const menu = onMenu ? () => onMenu(lead, row) : undefined;
  const here = keep === 'kept' ? <span className="songs-row-kept" title={deviceCopy('On this phone')}><KeepIcon /><span className="sr-only">{deviceCopy('On this phone')}, </span></span> : null;
  return (
    <div data-place={row.id} className={'sg-row' + (mark ? ' is-current' : '') + (off ? ' is-unavailable' : '')}
      onContextMenu={menu ? (event) => { event.preventDefault(); menu(); } : undefined}>
      <button type="button" className="sg-row-main" disabled={off} aria-current={mark ? 'true' : undefined} onClick={() => onOpen(lead, row)}>
        <CoverStack song={lead} others={row.others} mark={mark} />
        <span className="sg-row-text">
          <span className="sg-row-title">{title}</span>
          {line ? <span className="sg-row-line">{here}{whole(line)}</span> : null}
          {row.sung ? <span className="sg-row-line is-sung">“{row.sung}”</span>
            : row.sub ? <span className="sg-row-line is-quiet">{line ? null : here}{whole(row.sub.replace(/ · (?=\d)/, '\u00a0·\u00a0'))}</span> : null}
        </span>
      </button>
      {action ? action(lead) : null}
      {menu ? (
        <button type="button" className="ui-row-menu" aria-label={'More for ' + title} title={'More for ' + title} aria-haspopup="dialog" onClick={menu}><UiIcon name="more" /></button>
      ) : null}
    </div>
  );
}
export const SongRow = React.memo(SongRowPlain);

/**
 * One song and everybody who made it: a cover each, and their name; a song's own, where it is not the card's. A tap plays theirs.
 * @param {{ key?: any, row: SongLine, playingId?: string, active?: boolean, offline?: boolean, onOpen: (song: any, row: SongLine) => void,
 *   onMenu?: (song: any, row: SongLine) => void }} props
 */
function PeopleCardPlain({ row, playingId = '', active = false, offline = false, onOpen, onMenu }) {
  // Whose takes stand in this list; each with all they made of the song, as its page counts them.
  const every = songFaces(row.all, row.title), playing = row.lit.find((s) => s.id === playingId), lit = playing && songFaces([playing], row.title)[0].key;
  const faces = songFaces(row.list, row.title).map((p) => ({ ...p, all: (every.find((q) => q.key === p.key) || p).songs }));
  const canPlay = (/** @type {any} */ s) => !offline || SongKeep.isKept(s.id);
  const first = playing || row.list.find(canPlay) || null, n = [row.count, row.part].filter(Boolean).join(' · ');
  return (
    <article data-place={row.id} className="sg-card">
      <button type="button" className="sg-card-head" disabled={!first} onClick={() => first && onOpen(first, row)}>
        <span className="sg-card-title">{row.title}</span>
        {n ? <span className="sg-card-n">{n}</span> : null}
        {row.sung ? <span className="sg-row-line is-sung">“{row.sung}”</span> : null}
      </button>
      <div className={'sg-rail sg-faces' + (faces.some((p) => p.title) ? ' is-named' : '')} role="group" aria-label={'Versions of ' + row.title}>
        {faces.map((p) => {
          const on = p.key === lit ? playing : undefined, song = on || p.songs.find(canPlay);
          return (
            <button key={p.key} type="button" className={'sg-face' + (on ? ' is-current' : '')} disabled={!song} aria-current={on ? 'true' : undefined}
              onClick={() => song && onOpen(song, row)} onContextMenu={song && onMenu ? (event) => { event.preventDefault(); onMenu(song, row); } : undefined}>
              <CoverStack song={on || p.songs[0]} others={p.all.filter((s) => s !== (on || p.songs[0])).slice(0, 2)} mark={on ? (active ? 2 : 1) : 0} />
              {p.title ? <span className="sg-face-title">{p.title}</span> : null}
              <span className="sg-face-name"><Name>{personName(p)}</Name></span>
              <span className="sg-face-word">{song ? personWord({ name: p.name, songs: p.all }, row.word) : deviceCopy('Not on this phone')}</span>
              {!row.part && p.all.every((s) => s.pt) ? <span className="sg-face-word">{songPart(p.all[0])}</span> : null}
            </button>
          );
        })}
      </div>
    </article>
  );
}
/** The face lit on a card: the version of its song that is on. @param {any} p */
const faceOn = (p) => { const s = p.row.lit.find((/** @type {any} */ x) => x.id === p.playingId); return s ? s.id + p.active : ''; };
export const SongPeopleCard = React.memo(PeopleCardPlain, (a, b) => a.row === b.row && a.offline === b.offline && a.onOpen === b.onOpen
  && a.onMenu === b.onMenu && faceOn(a) === faceOn(b));

/** The star at the end of a saved song's row: a tap takes it off the list. @param {any} song */
export const starOff = (song) => (
  <button type="button" className="ui-row-star is-on" title="Saved" aria-label={'Remove ' + song.t + ' from Saved'} onClick={() => songOffSaved(audioLibraryStore(), song.id)}>
    <UiIcon name="star" filled />
  </button>
);

/** The newest `fn` behind one name that never changes, so a memoized row's tap acts on the list as it is now.
 * @template {(...args: any[]) => any} F @param {F} fn @returns {F} */
export function useLatestFn(fn) {
  const ref = React.useRef(fn);
  ref.current = fn;
  return /** @type {F} */ (/** @type {unknown} */ (React.useCallback((/** @type {any[]} */ ...args) => ref.current(...args), [])));
}

/** The first rows are drawn at once, the rest a hundred at a time behind them: a list can hold 1,300. */
const AT_ONCE = 40, THEN = 120;

/**
 * Rows of songs. `leads`: what a tap plays the song among (the rows' own when not given). `parts`: where a heading stands.
 * @param {{ rows: SongLine[], label: string, leads?: Song[], by?: string, single?: boolean, action?: any,
 *   heading?: ((label: string, n: number) => any) | null }} props  by: the person whose list it is (the menu leaves them out);
 *   single: each row is one recording, lit when that very one plays
 */
export function SongRows({ rows, label, leads, by = '', single = false, action = null, heading = null }) {
  const { playingId, active } = useSongNow();
  useStoreVersion(SongKeep);
  const offline = !useSongsOnline();
  const [drawn, setDrawn] = React.useState(AT_ONCE);
  React.useEffect(() => {
    if (drawn >= rows.length) return undefined;
    const t = setTimeout(() => setDrawn(drawn + THEN), 20);
    return () => clearTimeout(t);
  }, [drawn, rows.length]);
  const [menu, setMenu] = React.useState(/** @type {any} */ (null));
  const list = leads || rows.map((r) => r.lead);
  const isOn = (/** @type {SongLine} */ row) => (single ? row.lead.id === playingId : row.lit.some((s) => s.id === playingId));
  // The row of the song that is on opens its page, whichever version of it plays; a face on a card is that very person's.
  const open = useLatestFn((/** @type {any} */ song, /** @type {SongLine} */ row) => { if (!row.people && isOn(row)) requestFullPlayer(); else openSong(song, list, label); });
  const more = useLatestFn((/** @type {any} */ song, /** @type {SongLine} */ row) => setMenu({ song, title: row.title }));
  /** @type {any[]} */
  const out = [];
  /** @type {any[]} */
  let part = [], first = '';
  const shown = rows.slice(0, drawn);
  shown.forEach((row, i) => {
    if (!part.length) first = row.id;   // a part goes by its first song: it grows at its end
    const on = isOn(row);
    const keep = SongKeep.statusOf(row.lead.id);
    part.push(row.people
      ? <SongPeopleCard key={row.id} row={row} playingId={playingId} active={active} offline={offline} onOpen={open} onMenu={more} />
      : <SongRow key={row.id} row={row} mark={on ? (active ? 2 : 1) : 0} keep={keep} off={offline && keep !== 'kept' && !on} onOpen={open} onMenu={more} action={action} />);
    const next = shown[i + 1];
    if (next && next.label === row.label) return;
    const n = rows.filter((r) => r.label === row.label).length;
    if (heading) out.push(<React.Fragment key={'h' + first}>{heading(row.label, n)}</React.Fragment>);
    out.push(<div key={first} className="sg-rows">{part}</div>);
    part = [];
  });
  return (
    <>
      {out}
      {menu ? <SongMenuSheet song={menu.song} title={menu.title} by={by} save onClose={() => setMenu(null)} /> : null}
    </>
  );
}
