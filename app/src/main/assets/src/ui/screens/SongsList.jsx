/* ═══════════════════════════════════════════════════════════════════════
   SongsList — every list of Songs, one page for all of them (Corbin 2026-12-24)
   ═══════════════════════════════════════════════════════════════════════
   The strip in the bar is the list's name and the way to the next one: Folk, Country, Rock ... The list before it peeks in
   at the left, the arrow at its end shows them all. Under it Play all, Shuffle and the list's size (what Download would
   take, SongsDownload), then what it can be narrowed by, then its songs. A reader's own songs, one letter's songs, one person and
   finding are the same page. */

import { deviceCopy } from '../../utils/device-word.js';
import { nearFound } from '../../utils/list-find.js';
import { SongCatalog, bySong } from '../../utils/song-catalog.js';
import { formatSongBytes, oneOfEach } from '../../utils/song-keep.js';
import { SongLines, lineOf } from '../../utils/song-lines.js';
import { SongVotes } from '../../utils/song-votes.js';
import { playlistLink, shareSongs } from '../../utils/song-link.js';
import { songsFrameOfKey } from '../../utils/songs-route.js';
import { countOf, faceOf, groupOf, keyName, keyOf, listOf, placeName, placesIn, songLine, tellApart } from '../../utils/song-places.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { EmptyState, ListGroup, ListRow, SectionLabel, UiButton } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { ListNone, ListSearch } from '../components/LibraryList.jsx';
import { SongKeepAction, useSongKeep, useSongsOnline } from '../components/SongKeepParts.jsx';
import { findSongs, songCountLabel, songNameIs } from '../components/SongParts.jsx';
import { CoverStack, SongRows, playList, starOff, useLatestFn } from '../components/SongRows.jsx';
import { SongsTake, TakeLine, keptSets } from './SongsDownload.jsx';
import { readingLetters } from './ReadWithMusic.jsx';

/** @typedef {import('../../utils/songs-route.js').SongsFrame} SongsFrame */

/** What a strip's names are, over the sheet that shows them all. @type {Record<string, string>} */
const STRIP_OF = { word: 'The Word', own: 'In the flock’s own words', all: 'Songs', yours: 'Your songs', sound: 'Sounds', person: 'People', col: 'Volumes' };
/** What a list is narrowed by, over its choices. @type {Record<string, string>} */
const WAY_OF = { vol: 'Volume', st: 'Sound', by: 'Person', w: 'Words', sp: 'Words' };
/** A reader's own lists while they are empty: the headline, and the one line that says how each fills. @type {Record<string, [string, string, string]>} */
const NONE = {
  saved: ['star', 'No saved songs yet', 'Tap the star on any song’s page.'],
  liked: ['like', 'No liked songs yet', 'Tap “I like it” in any song’s menu.'],
  recent: ['clock', 'Nothing played yet', 'Songs you play are listed here.'],
  kept: ['dl', deviceCopy('No songs on this phone yet'), 'Tap Download on any list, or in a song’s menu.'],
};

/** How many songs some recordings are: "2 songs", and "1 song · 2 versions" where one has several. @param {any[]} list */
const howMany = (list) => {
  const n = bySong(list).length;
  return songCountLabel(n) + (n < list.length ? ' · ' + songCountLabel(list.length, 'version', 'versions') : '');
};

/** With no signal a song's row stands for what is on the phone (leadNow): what changes the rows then, '' with one. */
const useNear = () => { const keep = useSongKeep(); return useSongsOnline() ? '' : 'near' + keep.getVersion(); };

/** The names to choose from, one a row, how many songs each holds. @param {{ title: string, options: { k: string, name: string, n?: number }[], value: string,
 *   onPick: (k: string) => void, onClose: () => void }} props */
function PickSheet({ title, options, value, onPick, onClose }) {
  return (
    <ActionSheet open onClose={onClose} title={title} className="sg-pick">
      <div className="ui-sheet-actions" role="group" aria-label={title}>
        {options.map((o) => (
          <ListRow key={o.k} noLead one title={o.name} value={o.n ? o.n.toLocaleString('en-US') : null} chevron={false} current={o.k === value}
            onClick={() => { onClose(); if (o.k !== value) onPick(o.k); }} />
        ))}
      </div>
    </ActionSheet>
  );
}

/**
 * A list's name among its neighbors: they slide under the bar, the one before it peeking in at the left, and the arrow at
 * the end shows them all. One that stands alone (a letter's songs) is a plain title. @param {{ v: string, onGo: (v: string) => void }} props
 */
export function SongsStrip({ v, onGo }) {
  const group = groupOf(v), places = placesIn(group), at = places.findIndex((p) => p.v === v);
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useLayoutEffect(() => {
    const strip = ref.current, on = /** @type {HTMLElement | null} */ (strip && strip.querySelector('[aria-current]'));
    if (strip && on) strip.scrollLeft = at > 0 ? on.offsetLeft - strip.offsetLeft - 46 : 0;
  }, [v, at, places.length]);
  if (at < 0 || places.length < 2) return <h1 className="bar-title">{placeName(v, true)}</h1>;
  return (
    <>
      <h1 className="sr-only">{placeName(v, true)}</h1>
      <div className="sg-strip" role="group" aria-label={STRIP_OF[group]} ref={ref}>
        {places.map((p) => <button key={p.v} type="button" aria-current={p.v === v ? 'page' : undefined} onClick={() => { if (p.v !== v) onGo(p.v); }}>{p.name}</button>)}
      </div>
      {places.length > 3 ? (
        <button type="button" className="bar-action sg-strip-all" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={'All: ' + STRIP_OF[group]} title="All"><UiIcon name="down" size="sm" /></button>
      ) : null}
      {open ? (
        <PickSheet title={STRIP_OF[group]} value={v} onPick={onGo} onClose={() => setOpen(false)}
          options={places.map((p) => ({ k: p.v, name: p.name, n: group === 'yours' ? 0 : countOf(p.v) }))} />
      ) : null}
    </>
  );
}

/** The playlists kept on this phone by name, over the songs themselves: how far each has got, and what joined it since.
 *  The x takes one off this list; its songs stay. @param {{ library: any, onPush: (f: any) => void }} props */
function KeptPlaylists({ library, onPush }) {
  const keep = useSongKeep();
  const rows = keptSets(library);
  if (!rows.length) return null;
  return (
    <ListGroup label="Playlists" className="sg-places">
      {rows.map((r) => {
        const every = SongCatalog.songsForKey(r.k, false), songs = r.all ? every : oneOfEach(every), name = keyName(r.k), p = keep.progressOf(songs.map((s) => s.id));
        const fresh = r.grow ? [] : SongCatalog.joinedSince(songs, r.at).filter((s) => !keep.isKept(s.id));
        const line = !songs.length ? 'No songs here now'
          : p.busy ? 'Downloading ' + Math.min(p.total, p.kept + 1) + ' of ' + p.total + '…'
            : p.kept === p.total ? 'All ' + p.total + ' · ' + formatSongBytes(p.bytes)
              : p.kept + ' of ' + p.total + (fresh.length ? ' · ' + songCountLabel(fresh.length, 'new song', 'new songs') : '');
        return (
          <ListRow key={r.k} lead={<CoverStack song={songs[0]} className="ui-row-lead" />} title={name} meta={line} onClick={() => onPush(songsFrameOfKey(r.k) || { k: 'list', v: 'set:' + r.k })}
            remove={{ label: 'Remove ' + name + deviceCopy(' from this list (its songs stay on this phone)'), onClick: () => { library.removeSongSet(r.k); } }} />
        );
      })}
    </ListGroup>
  );
}

/** The songs on the phone: what a backup lists and is not here any more, the playlists, and taking all of it off.
 *  @param {{ songs: any[], library: any, onPush: (f: any) => void }} props */
function KeptHead({ songs, library, onPush }) {
  const keep = useSongKeep();
  const [asking, setAsking] = React.useState(false);
  const missing = keep.missing(), one = songs.length === 1;
  return (
    <>
      {missing.length ? (
        <div className="song-keep-restore">
          <p>{'Your backup lists ' + songCountLabel(missing.length) + deviceCopy(' that you had downloaded. They aren’t on this phone now.')}</p>
          <SongKeepAction ids={missing} noteKey="keep-restore" label={'Download your ' + songCountLabel(missing.length) + ' again ({size})'} />
        </div>
      ) : null}
      {songs.length && asking ? (
        <ConfirmStrip card label={deviceCopy('Remove all songs from this phone')}
          question={(one ? 'Remove this song' : 'Remove all ' + (bySong(songs).length < songs.length ? songCountLabel(songs.length, 'version', 'versions') : songCountLabel(songs.length))) + ' (' + formatSongBytes(keep.bytesOf(songs.map((s) => s.id))) + deviceCopy(') from this phone?')}
          lines={[one ? 'You can download it again.' : 'You can download them again.']}
          cancelLabel={one ? 'Keep it' : 'Keep them'} yesLabel={one ? 'Yes, remove it' : 'Yes, remove all'}
          onCancel={() => setAsking(false)} onConfirm={() => { void keep.removeAll(); setAsking(false); }} />
      ) : songs.length ? <UiButton kind="text" danger className="song-keep-remove-all" onClick={() => setAsking(true)}>{deviceCopy('Remove all from this phone')}</UiButton> : null}
      <KeptPlaylists library={library} onPush={onPush} />
    </>
  );
}

/**
 * @param {{ frame: SongsFrame, library: any, onPush: (f: any) => void, onReplaceTop: (f: any) => void, onBrowse?: (() => void) | null }} props
 *   onBrowse: Songs' first page, where an empty list sends its reader
 */
export function SongsList({ frame, library, onPush, onReplaceTop, onBrowse = null }) {
  const keep = useSongKeep();
  useStoreVersion(SongVotes);
  const v = frame.v || '', group = groupOf(v), yours = group === 'yours', key = keyOf(frame), kept = v === 'kept';
  const letters = typeof window.__votCorpus !== 'undefined' ? window.__votCorpus.getVersion() : 0;
  // A reader's own lists change under them (a star, a thumb, a song played); the catalog's only with the catalog.
  const own = yours ? [library && library.getVersion(), SongVotes.getVersion(), kept && keep.getVersion()].join() : '';
  const near = useNear();
  const { songs, rows, ways } = React.useMemo(() => {
    const list = listOf(frame, library);
    return kept ? { ...list, rows: list.rows.map((r) => ({ ...r, sub: formatSongBytes(r.lead.b) })) } : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the frame by what it says, the stores by their versions
  }, [JSON.stringify(frame), SongCatalog.getVersion(), letters, own, near]);
  const [way, setWay] = React.useState('');
  const removeRow = useLatestFn((/** @type {any} */ s) => { void keep.remove([s.id]); });
  const remove = React.useCallback((/** @type {any} */ s) => (
    <button type="button" className="ui-row-star" onClick={() => removeRow(s)} title="Remove" aria-label={'Remove ' + s.t + deviceCopy(' from this phone')}><UiIcon name="x" /></button>
  ), [removeRow]);
  const leads = rows.map((r) => r.lead), cuts = /** @type {any} */ (frame);
  const cutName = (/** @type {any} */ w) => (w.options.find((/** @type {any} */ o) => o.k === cuts[w.way]) || { name: w.any }).name;
  const name = placeName(v, true), label = [name, ...ways.filter((w) => cuts[w.way]).map(cutName)].join(' · ');
  const noteKey = key ? 'keep-set-' + key : 'keep-list-' + label;
  const sized = !kept && v !== 'top:new', asked = ways.find((w) => w.way === way);
  const readings = v === 'set:spoken' ? readingLetters().length : 0;
  const none = NONE[v] || ['songs', 'No songs here', ''];
  const narrow = (/** @type {string} */ k) => { const next = { ...cuts, [way]: k }; if (!k) delete next[way]; onReplaceTop(next); };
  return (
    <>
      {rows.length ? (
        <div className="sg-acts">
          <UiButton small icon="play" onClick={() => playList(leads, label)}>Play all</UiButton>
          {rows.length > 1 ? <UiButton small icon="shuffle" onClick={() => playList(leads, label, true)}>Shuffle</UiButton> : null}
          {sized ? <SongsTake pkey={key} name={label} songs={songs} n={rows.length} library={library} noteKey={noteKey} onMore={() => onPush({ k: 'down' })} /> : null}
        </div>
      ) : null}
      {sized && songs.length ? <TakeLine songs={songs} noteKey={noteKey} /> : null}
      {ways.length || key ? (
        <div className="sg-ways-bar">
          <div className="sg-ways-row">
            {ways.map((w) => (
              <button key={w.way} type="button" className={'ui-tool' + (cuts[w.way] ? ' is-on' : '')} aria-haspopup="dialog" onClick={() => setWay(w.way)}>
                <UiIcon name="down" />{cutName(w)}
              </button>
            ))}
          </div>
          {key && rows.length ? <button type="button" className="bar-action sg-share" onClick={() => shareSongs(name, playlistLink(key))} aria-label="Share this list" title="Share this list"><UiIcon name="share" size="sm" /></button> : null}
        </div>
      ) : null}
      {v === 'set:spoken' ? <p className="sg-note">A Letter or Scripture, read aloud.</p> : null}
      {asked ? <PickSheet title={WAY_OF[way]} value={cuts[way] || ''} onPick={narrow} onClose={() => setWay('')} options={[{ k: '', name: asked.any }, ...asked.options]} /> : null}
      {kept ? <KeptHead songs={songs} library={library} onPush={onPush} /> : null}
      {readings ? <ListGroup className="sg-places"><ListRow noLead one title="Letters read with music" value={songCountLabel(readings, 'letter', 'letters')} onClick={() => onPush({ k: 'readings' })} /></ListGroup> : null}
      {rows.length ? (
        <SongRows key={v} rows={rows} label={label} leads={leads} single={yours} by={group === 'person' ? name : ''} action={kept ? remove : v === 'saved' ? starOff : null}
          heading={(t, n) => <SectionLabel aside={t ? n.toLocaleString('en-US') : undefined}>{t || howMany(leads)}</SectionLabel>} />
      ) : <EmptyState icon={none[0]} title={none[1]} text={none[2]} action={onBrowse ? { label: 'Browse the songs', onClick: onBrowse } : null} />}
    </>
  );
}

/** The field in the bar while finding. @param {{ value: string, onChange: (q: string) => void }} props */
export function SongsFindField({ value, onChange }) {
  const ref = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  // Opened to find: the keyboard comes at once. Come back to with words in it: the results are what he wants.
  React.useLayoutEffect(() => {
    const input = !value && ref.current && ref.current.querySelector('input');
    if (input) input.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as it opens, and never again
  }, []);
  return <div className="sg-bar-find" ref={ref}><h1 className="sr-only">Find a song</h1><ListSearch label="Find a song" placeholder="Song, letter, line or person" value={value} onChange={onChange} /></div>;
}

/** What is found: people, lists, then songs: the ones of just that name first, the ones that sing what is typed, with the line, and the ones
 *  of a letter that says it. @param {{ query: string, onPush: (f: any) => void }} props */
export function SongsFind({ query, onPush }) {
  const near = useNear(), q = query.trim(), letters = typeof window.__votCorpus !== 'undefined' ? window.__votCorpus.getVersion() : 0;
  const line = lineOf(q), sings = useStoreVersion(SongLines);
  React.useEffect(() => { if (line) void SongLines.load(); }, [line]);
  const found = React.useMemo(() => {
    const by = findSongs(q), named = SongCatalog.rankFamilies(by.named), exact = named.filter((f) => songNameIs(f.t, q));
    const lines = (/** @type {any[]} */ fams, /** @type {string} */ label) => fams.flatMap((f) => bySong(SongCatalog.versionsOf(f))
      .map((l) => ({ ...songLine(l, { group: 'find', several: true, label }), sung: nearFound((by.sung.get(f.id) || '').replace(/^[“"]+|[”"]+$/g, ''), q, 80) })));
    const has = (/** @type {string} */ g) => (q ? placesIn(g).filter((p) => p.v !== 'set:noname' && songNameIs(p.name, q, true)) : []);
    return {
      people: has('person'), lists: ['word', 'sound', 'own', 'col'].flatMap(has),
      rows: tellApart([...lines([...exact, ...named.filter((f) => exact.indexOf(f) < 0)], 'Songs'),
        ...lines(SongCatalog.rankFamilies([...by.sung.keys()].map(SongCatalog.familyById)), 'With these words'),
        ...lines(SongCatalog.rankFamilies(by.letters), 'From a letter with these words')]),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the catalog, the lines and the letters by their versions
  }, [q, SongCatalog.getVersion(), sings, letters, near]);
  if (!q) return null;
  const places = (/** @type {string} */ label, /** @type {any[]} */ list, round = '') => (list.length ? (
    <ListGroup label={label} className={'sg-places' + round}>
      {list.map((p) => <ListRow key={p.v} one lead={<CoverStack song={faceOf(p.v)} className="ui-row-lead" />} title={p.name} value={songCountLabel(countOf(p.v))} onClick={() => onPush({ k: 'list', v: p.v })} />)}
    </ListGroup>
  ) : null);
  return (
    <>
      {places('People', found.people, ' is-people')}
      {places('Lists', found.lists)}
      {found.rows.length ? <SongRows key={q} rows={found.rows} label="Songs" heading={(t, n) => <SectionLabel aside={n.toLocaleString('en-US')} asideLive>{t}</SectionLabel>} /> : null}
      {found.rows.length || found.people.length || found.lists.length ? null
        : line && !SongLines.loaded && SongLines.loading ? <div className="songs-skeleton" role="status" aria-label="Looking in the songs’ words"><span /><span /><span /></div>
          : <ListNone noun="songs" typed={query} />}
    </>
  );
}
