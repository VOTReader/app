/* ═══════════════════════════════════════════════════════════════════════
   AudioSongsScreen — Songs of the Letters: one routed screen, a thin switch between its pages (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   'audio-library-songs' draws the top frame of a small stack kept in the tab's audioColKey (utils/songs-route.js): the first
   page (SongsFront), a list (SongsList), finding, Download (SongsDownload), the letters read with music. Back pops a frame;
   screen-routes owns the stack and the way out. A song has no page here: its page is the player (SongPlayer), so a frame
   that names one opens the list it is in with that very version's page over it, silent until Play is pressed.
   Songs are not scripture and not readings (README §1): nothing here gives read credit or touches a letter's key. */

import { deviceCopy } from '../../utils/device-word.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { SongCatalog } from '../../utils/song-catalog.js';
import { songFamily } from '../../utils/song-link.js';
import { SongKeep } from '../../utils/song-keep.js';
import { SongVotes } from '../../utils/song-votes.js';
import { groupOf, listOf, placeName, placesIn, songsOf } from '../../utils/song-places.js';
import { useRouteSubpage } from '../../hooks/use-route-focus.js';
import { useStoreVersion, useStoreVersionByName } from '../../hooks/use-store-version.js';
import { audioLibraryStore } from '../components/AudioShelf.jsx';
import { BgDrawContext } from '../components/bg-draw.js';
import { OfflineNote } from '../components/OfflineAudioControls.jsx';
import { BarAction } from '../components/RootNav.jsx';
import { currentSongId } from '../components/SongParts.jsx';
import { queueOf } from '../components/SongRows.jsx';
import { UiButton } from '../components/UiParts.jsx';
import { requestFullPlayer } from '../components/player-open.js';
import { sayDone } from '../components/queue-menu.js';
import { ReadWithMusic } from './ReadWithMusic.jsx';
import { SongsDownload } from './SongsDownload.jsx';
import { SongsFront, SongsPeople } from './SongsFront.jsx';
import { SongsFind, SongsFindField, SongsList, SongsStrip } from './SongsList.jsx';

/** The title a frame shows, for the back pill of the page over it. @param {any} frame */
export function songsFrameTitle(frame) {
  if (!frame || frame.k === 'hub') return 'Songs';
  if (frame.k === 'find') return 'Find a song';
  if (frame.k === 'down') return 'Download songs';
  if (frame.k === 'readings') return 'Letters read with music';
  if (frame.k === 'song') { const lead = SongCatalog.featuredOf(songFamily(frame.v)); return (lead && SongCatalog.songTitle(lead)) || 'Song'; }
  return placeName(frame.v || '', true);
}

/** The reader's own list the star opens: the first with songs in it. @param {any} library */
const firstOwn = (library) => (placesIn('yours').find((p) => songsOf(p.v, '', library).length) || { v: 'saved' }).v;

/**
 * @param {{ route: any[], onPush: (frame: any) => void, onReplaceTop: (frame: any) => void, onBack: () => void, rootBackLabel?: string }} props
 */
export function AudioSongsScreen({ route, onPush, onReplaceTop, onBack, rootBackLabel = 'Listen' }) {
  useStoreVersion(SongCatalog);
  const library = audioLibraryStore();
  useStoreVersion(library);
  // The letters' titles and order ride the lazy corpus.
  useStoreVersionByName('__votCorpus');
  React.useEffect(() => {
    if (!SongCatalog.loaded) void SongCatalog.load();
    void SongVotes.load();   // Liked, and what a shuffle leaves out
    if (typeof window.__loadVotCorpus === 'function') void window.__loadVotCorpus();
  }, []);
  const frames = Array.isArray(route) && route.length ? route : [{ k: 'hub' }];
  const top = frames[frames.length - 1], under = frames[frames.length - 2], loaded = SongCatalog.loaded;
  // Every page of Songs is a page to the reader's focus: its heading as it opens, its row again on Back.
  useRouteSubpage(top.k === 'hub' ? null : top.k + ':' + (top.v || ''));

  // What is typed lives in the frame (a short pause after typing), so a list opened from the results goes Back to them.
  const [query, setQuery] = React.useState(top.q || '');
  const [page, setPage] = React.useState(top.k);
  if (page !== top.k) { setPage(top.k); setQuery(top.q || ''); }   // as finding opens; its own write-back is no news
  const replaceTop = React.useRef(onReplaceTop);
  replaceTop.current = onReplaceTop;
  React.useEffect(() => {
    if (top.k !== 'find' || (top.q || '') === query) return undefined;
    const t = setTimeout(() => replaceTop.current({ k: 'find', q: query }), 400);
    return () => clearTimeout(t);
  }, [top.k, top.q, query]);
  const push = (/** @type {any} */ frame) => { if (top.k === 'find') onReplaceTop({ k: 'find', q: query }); onPush(frame); };

  // A link to one song, or a tab left open on an older build's song page (it named the song, or had no list under it).
  const drawn = React.useContext(BgDrawContext);
  React.useEffect(() => {
    if (top.k !== 'song' || !loaded || drawn) return;
    const st = AudioPlayer.getState(), sent = SongCatalog.songById(top.v), fam = songFamily(top.v), on = SongCatalog.songById(currentSongId(st));
    // A version since found to be another's double opens as that one; one taken off, as its song's other version.
    let song = sent;
    for (let i = 0; song && song.hid && i < 4; i++) song = SongCatalog.songById(song.dup);
    if (!song || song.hid) song = SongCatalog.featuredOf(fam);
    const back = under && under.k === 'list' ? under : null;
    // A link names the volume of the song's letter: a song of no letter has none, and the list of its own kind stands under it.
    const list = back && listOf(back, library).rows.length ? back : { k: 'list', v: 'set:' + ((song && SongCatalog.songTier(song)) || 'all') };
    if ((!sent || !back) && st.status !== 'idle') {   // the old page: what was playing or waiting stays, its page opens if it is this song
      if (on && fam && on.f === fam.id) requestFullPlayer();
    } else if (song) {
      const leads = listOf(list, library).rows.map((r) => r.lead), hold = /** @type {any} */ (AudioPlayer).holdSong;
      if (currentSongId(st) === song.id || (hold && hold(song.id, queueOf(leads, song, placeName(list.v, true))))) requestFullPlayer();
    } else if (sent) sayDone('This song is no longer shared.');
    if (back) onBack();
    if (list !== back) onReplaceTop(list);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for the frame, when the catalog is in
  }, [top.k, top.v, loaded, drawn]);

  let body;
  if (!loaded) {
    body = SongCatalog.error ? (
      <div className="songs-state" role="status">
        <p>The songs didn’t load. Check your connection, then try again.</p>
        <UiButton onClick={() => { void SongCatalog.load(); }}>Try again</UiButton>
      </div>
    ) : <div className="songs-skeleton" role="status" aria-label="Loading songs">{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} />)}</div>;
  } else if (top.k === 'readings') body = <ReadWithMusic state={AudioPlayer.getState()} />;
  else if (top.k === 'down') body = <SongsDownload library={library} />;
  else if (top.k === 'find') body = <SongsFind query={query} onPush={push} />;
  else if (top.k === 'hub') body = <SongsFront onPush={push} />;
  else if (top.v === 'makers') body = <SongsPeople onPush={push} />;
  else if (top.k === 'list') body = <SongsList frame={top} library={library} onPush={push} onReplaceTop={onReplaceTop} onBrowse={under && under.k === 'hub' ? onBack : null} />;

  const list = loaded && top.k === 'list' && top.v !== 'makers', strip = list && !!groupOf(top.v);
  const utility = {
    title: songsFrameTitle(top), onBack, backLabel: 'Back to ' + (under ? songsFrameTitle(under) : rootBackLabel),
    field: top.k === 'find' ? <SongsFindField key="find" value={query} onChange={setQuery} /> : strip ? <SongsStrip v={top.v} onGo={(v) => onReplaceTop({ k: 'list', v })} /> : null,
    actions: top.k === 'hub' ? [<BarAction key="yours" icon="star" label="Your songs" onClick={() => push({ k: 'list', v: firstOwn(library) })} />]
      : list || top.v === 'makers' ? [<BarAction key="find" icon="search" label="Find a song" onClick={() => push({ k: 'find' })} />] : [],
  };
  return (
    <ScreenLayout utility={utility} hideTabsBtn={strip || top.k === 'find'}>
      <div className={'songs-screen is-' + top.k}>
        <OfflineNote text={deviceCopy('You’re offline. ' + (SongKeep.keptIds().length ? 'The songs on this phone still play.' : 'No songs are on this phone yet.'))} />
        {body}
      </div>
    </ScreenLayout>
  );
}
