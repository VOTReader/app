/* ═══════════════════════════════════════════════════════════════════════
   SongsFront — Songs, its first page (Corbin 2026-12-24: "more navigable ... I want to see cover art")
   ═══════════════════════════════════════════════════════════════════════
   One page of covers, the Lord's Word first: a song sung by several people (another each day), then what is spoken, what is
   Scripture and what is partly the Word, and the songs of each volume; then every sound, everybody who made songs, what is
   new, and the flock's own words.
   A cover opens its list; a list is one page further and nothing lies behind it but the song itself (SongsList). */

import { SongCatalog } from '../../utils/song-catalog.js';
import { WORD_ONLY, castLine, faceOf, leadsNow, placeName, placesIn, songLine, songOfTheDay, songsOf } from '../../utils/song-places.js';
import { ListRow } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { songCountLabel } from '../components/SongParts.jsx';
import { CoverStack, Name, SongPeopleCard, openSong, playList, useLatestFn, useSongNow } from '../components/SongRows.jsx';
import { useSongsOnline } from '../components/SongKeepParts.jsx';

/** How far each shelf of covers was slid. @type {Map<string, number>} */
const _slid = new Map();
/** A shelf comes back where it was left: whoever opens the last person on it finds them there on Back. @param {string} name */
function useSlide(name) {
  const ref = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useLayoutEffect(() => { if (ref.current && _slid.has(name)) ref.current.scrollLeft = /** @type {number} */ (_slid.get(name)); }, [name]);
  return { ref, onScroll: (/** @type {any} */ e) => { _slid.set(name, e.currentTarget.scrollLeft); } };
}

/** Covers on New's shelf; its list has the rest. */
const NEW_SHOWN = 14;

/**
 * A part of the page: its name leads to all of it, its button plays it.
 * @param {{ title: string, onOpen?: () => void, onPlay?: () => void }} props
 */
export function SongsPart({ title, onOpen, onPlay }) {
  return (
    <div className="sg-part">
      <h2>{onOpen ? <button type="button" onClick={onOpen}>{title}<UiIcon name="chev" size="sm" /></button> : title}</h2>
      {onPlay ? <button type="button" className="sg-round" onClick={onPlay} aria-label={'Play ' + title}><UiIcon name="play" filled size="sm" /></button> : null}
    </div>
  );
}

/**
 * The covers of some lists, three across. `line`: a second line under a name; `picked`: they are ticked, not opened (Download).
 * @param {{ places: import('../../utils/song-places.js').SongPlace[], onPick: (v: string) => void, line?: (v: string) => string,
 *   picked?: ((v: string) => boolean) | null, className?: string }} props
 */
export function SongTiles({ places, onPick, line, picked = null, className = 'sg-tiles' }) {
  const slide = useSlide(places.length ? places[0].v : '');
  return (
    <div className={className} {...slide}>
      {places.map(({ v, name }) => {
        const on = picked ? picked(v) : undefined;
        return (
          <button key={v} type="button" className={'sg-tile' + (on ? ' is-picked' : '')} role={picked ? 'checkbox' : undefined} aria-checked={on} onClick={() => onPick(v)}>
            <CoverStack song={faceOf(v)}>{picked ? <span className="sg-tick"><UiIcon name="check" size="sm" /></span> : null}</CoverStack>
            <span className="sg-tile-name"><Name>{name}</Name></span>
            {line ? <span className="sg-tile-line">{line(v)}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** @param {{ onPush: (f: any) => void }} props */
export function SongsFront({ onPush }) {
  const { playingId, active } = useSongNow();
  const offline = !useSongsOnline();
  const list = (/** @type {string} */ v) => onPush({ k: 'list', v });
  const only = leadsNow(songsOf('set:only'));
  const today = songOfTheDay(), several = leadsNow(songsOf('set:several'));
  const card = React.useMemo(() => (today.length ? songLine(today, { group: 'word', several: true }) : null), [today]);
  const fresh = songsOf('top:new'), own = placesIn('own').concat({ v: 'set:all', name: placeName('set:all') });
  const slide = useSlide('top:new');
  const openToday = useLatestFn((/** @type {any} */ song) => openSong(song, several, placeName('set:several')));
  return (
    <div className="sg-front">
      <button type="button" className="sg-find" onClick={() => onPush({ k: 'find' })}><UiIcon name="search" />Song, letter or person</button>
      {only.length ? <SongsPart title={WORD_ONLY} onOpen={() => list('set:only')} onPlay={() => playList(only, WORD_ONLY)} /> : null}
      {card ? <SongPeopleCard row={card} playingId={playingId} active={active} offline={offline} onOpen={openToday} /> : null}
      {several.length > 1 ? <button type="button" className="ui-link sg-more" onClick={() => list('set:several')}>All sung by several</button> : null}
      <SongTiles places={placesIn('word').filter((p) => /spoken|scripture|partly/.test(p.v))} onPick={list} />
      <SongsPart title="Volumes" />
      <SongTiles places={placesIn('col')} onPick={list} className="sg-rail" />
      <SongsPart title="Sounds" />
      <SongTiles places={placesIn('sound')} onPick={list} />
      <SongsPart title="People" onOpen={() => list('makers')} />
      <SongTiles places={placesIn('person')} onPick={list} className="sg-rail sg-people" />
      <SongsPart title="New" onOpen={() => list('top:new')} onPlay={() => playList(fresh, 'New songs')} />
      <div className="sg-rail" {...slide}>
        {fresh.slice(0, NEW_SHOWN).map((s) => (
          <button key={s.id} type="button" className={'sg-tile' + (s.id === playingId ? ' is-current' : '')} aria-current={s.id === playingId ? 'true' : undefined}
            onClick={() => openSong(s, fresh, 'New songs')}>
            <CoverStack song={s} mark={s.id === playingId ? (active ? 2 : 1) : 0} />
            <span className="sg-tile-name">{songLine([s]).title}</span>
            <span className="sg-tile-line"><Name>{castLine([s])}</Name></span>
          </button>
        ))}
      </div>
      <SongsPart title="In the flock’s own words" />
      <SongTiles places={own} onPick={list} />
      <div className="ui-group sg-foot"><ListRow lead={<UiIcon name="dl" />} one title="Download everything, or a part" onClick={() => onPush({ k: 'down' })} /></div>
      <p className="sg-made">{songCountLabel(SongCatalog.familiesFor({}).length, 'AI song', 'AI songs') + ', made by members of the flock.'}</p>
    </div>
  );
}

/** Everybody who made songs. @param {{ onPush: (f: any) => void }} props */
export function SongsPeople({ onPush }) {
  return (
    <SongTiles places={placesIn('person')} onPick={(v) => onPush({ k: 'list', v })} className="sg-tiles sg-people"
      line={(v) => songCountLabel(SongCatalog.leadsOf(songsOf(v)).length)} />
  );
}
