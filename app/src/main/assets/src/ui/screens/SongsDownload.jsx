/* ═══════════════════════════════════════════════════════════════════════
   SongsDownload — taking songs along: a list's size button, and the page that has everything
   ═══════════════════════════════════════════════════════════════════════
   Corbin 2026-12-24: "the download all button mentions 9 playlists, but what are those playlists?" So Download shows the
   covers Songs shows, each with its size: tick one, a few, or Everything. Two ways, the same two everywhere: on this phone
   (to play here offline), or as MP3 files, which are offered only where the publisher has made them (by kind of words, by
   person and by volume; none by sound).

     SongsTake      a list's size button, and its sheet: this list on the phone, as MP3 files, or something else
     SongsDownload  the page (frame 'down') */

import { deviceCopy } from '../../utils/device-word.js';
import { SongCatalog } from '../../utils/song-catalog.js';
import { IOS_TAB_TEXT, formatSongBytes, oneOfEach } from '../../utils/song-keep.js';
import { SongFiles } from '../../utils/song-files.js';
import { FILE_SETS, WORD_ONLY, bytesOf, faceOf, keyName, keyOf, placeName, placesIn, songsOf } from '../../utils/song-places.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { KeptIcon, SongKeepAction, useSongKeep, useSongsOnline } from '../components/SongKeepParts.jsx';
import { SongFilesSheet } from '../components/SongFilesParts.jsx';
import { songCountLabel } from '../components/SongParts.jsx';
import { CoverStack } from '../components/SongRows.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { ListGroup, ListRow, Segmented, UiButton } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { LinkRow } from '../components/about-parts.jsx';
import { SongTiles, SongsPart } from './SongsFront.jsx';

/** @typedef {import('../../utils/song-catalog.js').Song} Song */
/** @typedef {{ key: string, title: string }} Shelf  a list by its key ('' for one that has none) and its name */

const size = (/** @type {number} */ b) => formatSongBytes(b).replace(' ', '\u00a0');
const idsOf = (/** @type {Song[]} */ songs) => songs.map((s) => s.id);

/** The lists that hold what `key` holds, each with files of its own. @param {string} key @returns {string[]} */
const listsOf = (key) => (key === 'all' ? FILE_SETS : key === 'only' ? FILE_SETS.slice(0, 3) : [key]);
/** Those with files now; [] where there are none. @param {string} key @returns {Shelf[]} */
export const filesOf = (key) => listsOf(key).filter((k) => SongCatalog.zipOf(k)).map((k) => ({ key: k, title: keyName(k) }));
/** Those whose files are missing: their songs are in none of the others'. @param {string} key @returns {string[]} */
const lacksOf = (key) => listsOf(key).filter((k) => !SongCatalog.zipOf(k));

/** @param {any} library @returns {any[]} the playlists kept on this phone */
export const keptSets = (library) => (library && library.songSets ? library.songSets() : []);

/** What a list takes on the phone: every version, or one of each song where he keeps it that way or has those already.
 *  @param {any} keep @param {any} library @param {string} key @param {Song[]} songs @returns {Song[]} */
const taken = (keep, library, key, songs) => {
  const all = (/** @type {Song[]} */ list) => list.every((s) => keep.isKept(s.id));
  const rec = keptSets(library).find((x) => x.k === key), one = oneOfEach(songs);
  return all(songs) || (rec ? rec.all : !all(one)) ? songs : one;
};

/**
 * Download to this phone: every version or one of each song, whether new ones follow, what is here already and the room
 * left; one button. What is taken by its key is remembered (audio library songSets), so the backup carries it and
 * On this phone lists it by name.
 * @param {{ onClose: () => void, name: string, shelves: Shelf[], songs: Song[], library: any, noteKey: string }} props
 */
function KeepSheet({ onClose, name, shelves, songs, library, noteKey }) {
  const keep = useSongKeep();
  const keyed = shelves.filter((s) => s.key);
  const kept = keyed.length === 1 ? keptSets(library).find((x) => x.k === keyed[0].key) : null;
  const one = oneOfEach(songs);
  const [all, setAll] = React.useState(kept ? !!kept.all : true);
  const [grow, setGrow] = React.useState(kept ? !!kept.grow : true);
  const [room, setRoom] = React.useState(-1);
  React.useEffect(() => {
    let live = true;
    void keep.roomLeft().then((n) => { if (live) setRoom(n); });
    return () => { live = false; };
  }, [keep]);
  const p = keep.progressOf(idsOf(all ? songs : one)), left = p.total - p.kept;
  const choice = (/** @type {string} */ title, /** @type {Song[]} */ list, /** @type {boolean} */ on, /** @type {boolean} */ value) => (
    <ListRow noLead title={title} meta={songCountLabel(list.length, 'version', 'versions') + ' · ' + size(bytesOf(list))}
      mark={on ? { label: 'Chosen', tick: true } : null} onClick={() => setAll(value)} chevron={false} />
  );
  const go = () => {
    if (library && library.setSongSet) for (const s of keyed) library.setSongSet(s.key, { all, grow });
    if (left) void keep.keep(idsOf(all ? songs : one), noteKey);
  };
  return (
    <ActionSheet open onClose={onClose} title={deviceCopy('On this phone')} sub={name} className="songs-keep-sheet"
      confirm={{ label: left ? 'Download ' + size(p.needBytes) : 'Save these choices', onConfirm: go }}>
      {songs.length > one.length ? (
        <ListGroup>
          {choice('Every version', songs, all, true)}
          {choice('One of each song', one, !all, false)}
        </ListGroup>
      ) : null}
      {keyed.length ? <ListGroup><ListRow noLead title="Download new songs too" meta="On Wi-Fi" switchOn={grow} onClick={() => setGrow(!grow)} /></ListGroup> : null}
      {p.kept ? <p className="songs-keep-facts"><KeptIcon /><span>{(p.kept === p.total ? 'All ' + p.total : p.kept) + deviceCopy(' on this phone already')}</span></p> : null}
      {room >= 0 ? <p className="songs-keep-facts"><UiIcon name="phone" size="sm" /><span>{formatSongBytes(room) + deviceCopy(' free on this phone')}</span></p> : null}
    </ActionSheet>
  );
}

/** How far a download has got, or why it did not: nothing while there is nothing to say.
 *  @param {{ songs: Song[], noteKey: string }} props */
export function TakeLine({ songs, noteKey }) {
  const keep = useSongKeep();
  const every = keep.progressOf(idsOf(songs)), one = idsOf(SongCatalog.leadsOf(songs));
  return <SongKeepAction quiet ids={every.kept + every.busy + every.failed < every.total ? one : idsOf(songs)} noteKey={noteKey} label="" />;
}

/**
 * A list's size, and what a tap on it offers. @param {{ pkey: string, name: string, songs: Song[], n: number, library: any, noteKey: string,
 *   onMore: () => void }} props  songs: every version in the list; n: how many songs they are; onMore: the page that has everything
 */
export function SongsTake({ pkey, name, songs, n, library, noteKey, onMore }) {
  const keep = useSongKeep();
  useStoreVersion(SongFiles);
  const online = useSongsOnline();
  const [sheet, setSheet] = React.useState('');
  const can = keep.availability(), files = SongFiles.availability() === 'none' ? [] : filesOf(pkey);
  if ((can === 'none' && !files.length) || !songs.length) return null;
  const p = keep.progressOf(idsOf(taken(keep, library, pkey, songs))), here = p.kept === p.total, big = size(p.bytes);
  const shelves = [{ key: pkey, title: name }], close = () => setSheet('');
  const row = (/** @type {string} */ id, /** @type {string} */ label, /** @type {string} */ value) => (
    { id, label, sub: value, onSelect: () => setSheet(id), keepOpen: true });
  return (
    <>
      <UiButton small ariaLabel={here ? deviceCopy('On this phone, ') + big : 'Download, ' + big} onClick={() => setSheet('ask')}>
        <UiIcon name={here ? 'check' : 'dl'} size="sm" />{big}
      </UiButton>
      {sheet === 'ask' ? (
        <ActionSheet open onClose={close} title={name} sub={[songCountLabel(n), p.total > n ? songCountLabel(p.total, 'version', 'versions') : '', big].filter(Boolean).join(' · ')}
          actions={[
            ...(can === 'ok' && (online || here) ? [row('phone', deviceCopy('On this phone'), here ? 'All downloaded' : 'Plays here offline')] : []),
            ...(files.length && online ? [row('mp3', 'MP3 files', 'For any music player')] : []),
            { id: 'more', label: 'Everything, or another list', onSelect: onMore },
          ]}>
          {can === 'ios-tab' ? <p className="songs-files-note">{IOS_TAB_TEXT}</p> : !online && !here ? <p className="songs-files-note">Go online to download</p> : null}
        </ActionSheet>
      ) : null}
      {sheet === 'phone' ? <KeepSheet onClose={close} name={name} shelves={shelves} songs={songs} library={library} noteKey={noteKey} /> : null}
      {sheet === 'mp3' ? <SongFilesSheet onClose={close} title={name} shelves={files} lacking={lacksOf(pkey)} /> : null}
    </>
  );
}

const EVERYTHING = 'set:all', ONLY = 'set:only';

/** @param {{ library: any }} props */
export function SongsDownload({ library }) {
  const keep = useSongKeep();
  useStoreVersion(SongFiles);
  const online = useSongsOnline();
  const can = keep.availability(), canFiles = SongFiles.availability() !== 'none';
  const [to, setTo] = React.useState(can === 'none' ? 'mp3' : 'phone');
  const [picked, setPicked] = React.useState([EVERYTHING]);
  const [sheet, setSheet] = React.useState(false);
  const mp3 = to === 'mp3';
  const key = (/** @type {string} */ v) => keyOf({ k: 'list', v });
  const has = (/** @type {string} */ v) => !mp3 || filesOf(key(v)).length > 0;
  const zips = (/** @type {string[]} */ vs) => [...new Map(vs.flatMap((v) => filesOf(key(v))).map((f) => [f.key, f])).values()];
  const facts = (/** @type {string[]} */ vs) => {
    if (mp3) return zips(vs).map((f) => /** @type {any} */ (SongCatalog.zipOf(f.key))).reduce((a, z) => ({ n: a.n + z.n, b: a.b + z.b }), { n: 0, b: 0 });
    const songs = songsFor(vs);
    return { n: SongCatalog.leadsOf(songs).length, b: bytesOf(songs) };
  };
  // Files are counted as files: a song both sung and spoken has one of each, so they are more than the songs.
  const counted = (/** @type {number} */ n) => (mp3 ? songCountLabel(n, 'MP3', 'MP3s') : songCountLabel(n));
  const pick = (/** @type {string} */ v) => setPicked((was) => (v === EVERYTHING ? (was[0] === v ? [] : [v])
    : was.indexOf(v) >= 0 ? was.filter((x) => x !== v) : was.filter((x) => x !== EVERYTHING).concat(v)));
  const on = picked.filter(has), songs = React.useMemo(() => songsFor(on), [on.join()]);   // eslint-disable-line react-hooks/exhaustive-deps -- the names are what it reads
  const line = (/** @type {string} */ v) => {
    if (!mp3) { const p = keep.progressOf(idsOf(taken(keep, library, key(v), songsOf(v)))); if (p.kept === p.total) return deviceCopy('On this phone'); }
    return size(facts([v]).b);
  };
  const group = (/** @type {string} */ g) => placesIn(g).filter((p) => has(p.v));
  const tiles = (/** @type {any[]} */ places, className = 'sg-tiles') => <SongTiles places={places} onPick={pick} picked={(v) => picked.indexOf(v) >= 0} line={line} className={className} />;
  const wide = (/** @type {string} */ v, /** @type {string} */ name, /** @type {any} */ cover) => {
    const { n, b } = facts([v]), all = songsOf(v).length;
    return (
      <button type="button" className={'sg-every' + (picked.indexOf(v) >= 0 ? ' is-picked' : '')} role="checkbox" aria-checked={picked.indexOf(v) >= 0} onClick={() => pick(v)}>
        {cover}
        <span className="sg-row-text">
          <span className="sg-row-title">{name}</span>
          <span className="sg-row-line">{counted(n)}</span>
          <span className="sg-row-line">{(mp3 ? 'One version of each\u00a0· ' : all === n ? '' : songCountLabel(all, 'version', 'versions') + '\u00a0· ') + size(b)}</span>
        </span>
        <span className="sg-tick"><UiIcon name="check" size="sm" /></span>
      </button>
    );
  };
  const total = facts(on), name = on.length > 2 ? on.length + ' lists' : on.map((v) => (v === EVERYTHING ? 'Everything' : placeName(v))).join(', ');
  const four = ['snd:worship', 'snd:folk', 'set:partly', 'snd:rock'];
  const way = (/** @type {string} */ id, /** @type {string} */ a, /** @type {string} */ b) => ({ id, label: <span className="sg-way"><b>{a}</b><small>{b}</small></span> });
  return (
    <div className="sg-down">
      {can !== 'none' && canFiles ? (
        <Segmented label="Where to" value={to} onChange={setTo} className="sg-ways"
          options={[way('phone', deviceCopy('On this phone'), 'Plays here offline'), way('mp3', 'MP3 files', 'For any music player')]} />
      ) : null}
      {!mp3 && can === 'ios-tab' ? <p className="songs-files-note">{IOS_TAB_TEXT}</p> : null}
      {wide(EVERYTHING, 'Everything', <span className="sg-four" aria-hidden="true">{four.map((v) => <CoverStack key={v} song={faceOf(v)} />)}</span>)}
      {has(ONLY) ? wide(ONLY, WORD_ONLY, <CoverStack song={faceOf(ONLY)} />) : null}
      {tiles(group('word').filter((p) => /spoken|scripture|partly/.test(p.v)))}
      {group('col').length ? <><SongsPart title="Volumes" />{tiles(group('col'))}</> : null}
      {mp3 ? null : <><SongsPart title="Sounds" />{tiles(group('sound'))}</>}
      <SongsPart title="People" />
      {tiles(group('person'), 'sg-tiles sg-people')}
      <SongsPart title="In the flock’s own words" />
      {tiles(group('own'))}
      {/* The flock's own folder (Corbin 12-26: "Flock resources ... linked somewhere appropriate in the app"): a job keeps it up with the songs here. */}
      <div className="ui-group"><LinkRow href="https://drive.google.com/drive/folders/1o9TkotyHDYsOqXg7z5Q56ql5oxxgTiIg" title="All the songs as MP3 files" meta="Google Drive" /></div>
      {mp3 ? null : <TakeLine songs={songs} noteKey="keep-down" />}
      <div className="dl-footer">
        <div className="dl-footer-text" role="status">
          <p>{name || 'Nothing picked'}</p>
          {name ? <p className="dl-footer-sub">{online ? counted(total.n) + ' · ' + size(total.b) : 'Go online to download'}</p> : null}
        </div>
        <UiButton icon="dl" disabled={!name || !online || (!mp3 && can !== 'ok')} onClick={() => setSheet(true)}>Download</UiButton>
      </div>
      {sheet ? (mp3 ? <SongFilesSheet onClose={() => setSheet(false)} title={name} shelves={zips(on)} everything={on[0] === EVERYTHING} lacking={[...new Set(on.flatMap((v) => lacksOf(key(v))))]} />
        : <KeepSheet onClose={() => setSheet(false)} name={name} shelves={on.map((v) => ({ key: key(v), title: placeName(v, true) }))} songs={songs} library={library} noteKey="keep-down" />) : null}
    </div>
  );
}

/** The songs of some lists, each once. @param {string[]} vs @returns {Song[]} */
const songsFor = (vs) => [...new Set(vs.flatMap((v) => songsOf(v)))];
