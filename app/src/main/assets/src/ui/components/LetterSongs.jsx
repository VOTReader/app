/* ═══════════════════════════════════════════════════════════════════════
   LetterSongs — Songs of the Letters on a letter page (README §3.7, L4;
   picture final-05). Cluster D, beside LetterView and WtlbEntryView.

     LetterListenRow   the hero row: the FILLED ▶ LISTEN (when the letter is
                       recorded) and, beside it at the same height, the
                       outlined ♪ HEAR IT SUNG (when the catalog links a song
                       that SINGS THE LETTER'S OWN WORDS, verbatim, to this
                       letter with medium or high confidence). One tap to
                       sound: the first verbatim family's `vfeat`, then the
                       rest of this letter's verbatim songs. BOTH pills show a
                       playing state (W3-08) and pause on a second tap.
     LetterSongsCard   SONGS FROM THIS LETTER, a related card below the text
                       and above the external ↗ links: up to 3 verbatim families
                       as in-app rows (a tap plays its `vfeat`; "N versions ›"
                       opens the song), then "All N songs of this letter ›"
                       (verbatim families), then READ WITH MUSIC, the flock's
                       recordings that read the letter aloud, and the keep line (K1).

   The verbatim gate (Corbin 2026-09-25, catalog-schema.md): a musical
   interpretation with new lyrics is never offered here, only songs whose
   words are the letter's. A catalog without `vs` offers nothing.
   And sung means sung (Corbin 2026-12-23, Letter 63: "Hear it sung is actually
   just the audio recording for this letter"): a recording that reads the letter
   aloud is never behind HEAR IT SUNG nor under the songs. It has a group of its
   own on the card, by the name Listen gives such a reader.

   Each subscribes to the player and the catalog ITSELF, so a clock tick
   re-renders a pill, never the letter. "Show songs on letter pages" (Settings
   → Listening, default on) turns both song parts off; LISTEN is untouched.
   A song is never the letter's reading: nothing here gives read credit.

   OFFLINE (Corbin 2026-10-05: "Disable certain features when offline"): a
   pill that cannot make sound with no network (the reading not downloaded,
   no song of this letter kept) is disabled, and one calm line under the row
   says why. What is on the phone stays live; a pill already playing can
   always pause. NetStatus decides offline (useSongsOnline).
   ═══════════════════════════════════════════════════════════════════════ */

import { deviceCopy } from '../../utils/device-word.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { isSongKey, songIdOfKey } from '../../utils/audio-track.js';
import { listenInPlan } from '../../utils/plan-mode.js';
import { listenFace, pausedHere, useStillLoading } from './AudioPlayButton.jsx';
import { useAudioPositions } from './AudioShelf.jsx';
import { SongCatalog } from '../../utils/song-catalog.js';
import { SongListRow, songClock, songCountLabel, currentSongId, playerIsActive } from './SongParts.jsx';
import { SongKeepAction, useSongsOnline } from './SongKeepParts.jsx';
import { SongKeep } from '../../utils/song-keep.js';
import { NotOnPhonePill, useListenMinutes } from './OfflineAudioControls.jsx';
import { ListGroup, ListLink } from './UiParts.jsx';
import { useStoreVersion } from '../../hooks/use-store-version.js';

/** Songs of this letter shown in the card before "All N songs". */
const CARD_SONGS = 3;

/** Subscribe to the catalog and ask for it once (the pill self-hides until it lands); answers the catalog's version. @param {boolean} want @returns {number} */
function useSongCatalog(want) {
  const ver = useStoreVersion(SongCatalog);
  React.useEffect(() => {
    if (want && !SongCatalog.loaded && !SongCatalog.error) void SongCatalog.load();
  }, [want]);
  return ver;
}

/** lettersSongs, worked out again only when the catalog changes: a player tick re-renders the pills, not the catalog walk. */
function useLettersSongs(want, letterKey, spoken = false) {
  const ver = useSongCatalog(want);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ver is the catalog's version: songsForLetter reads the module's catalog, so a new catalog must recompute though the callback never names ver.
  return React.useMemo(() => lettersSongs(want, letterKey, spoken), [want, letterKey, spoken, ver]);
}

/**
 * A pill that comes in after the letter was drawn never pushes the text down (12-22): where it would take a row of its
 * own, it waits for the next time the letter is opened (the songs are under the letter's text all the same).
 * @param {boolean} shown  the pill has something to play @param {string} letterKey
 * @returns {[{ current: HTMLDivElement | null }, boolean]}
 */
function useNoPush(shown, letterKey) {
  const row = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  /** The row's height without the pill, once this letter has been drawn so. */
  const without = React.useRef({ letterKey: '', height: 0 });
  const [heldFor, setHeldFor] = React.useState('');
  React.useLayoutEffect(() => {
    const height = row.current ? row.current.offsetHeight : 0, was = without.current;
    if (!shown) without.current = { letterKey, height };
    else if (was.letterKey === letterKey) {
      without.current = { letterKey: '', height: 0 };
      if (height > was.height + 1) setHeldFor(letterKey);
    }
  }, [shown, letterKey]);
  return [row, heldFor === letterKey];
}

/** The songs of `volKey:id` that sing its own words (`spoken`: that read them aloud), each family's `vfeat` first, or [] (setting off, catalog not in). */
function lettersSongs(want, letterKey, spoken = false) {
  return want && SongCatalog.loaded ? SongCatalog.songsForLetter(letterKey, { verbatim: true, spoken }) : [];
}

const MUSIC_NOTE = <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 3.5v11.1a3.6 3.6 0 1 0 2 3.2V8.2l6.5-1.6V3z" /></svg>;
const PLAY = <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>;
const PAUSE = <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" /></svg>;

/**
 * @param {{ volKey: string, letter: { id: string, title?: string }, collectionLabel: string | null, showSongs?: boolean }} props
 */
export function LetterListenRow({ volKey, letter, collectionLabel, showSongs = true }) {
  useStoreVersion(AudioPlayer);
  useStoreVersion(SongKeep);
  useAudioPositions();
  const online = useSongsOnline();
  const letterKey = volKey + ':' + letter.id;
  const songs = useLettersSongs(showSongs, letterKey);
  const st = AudioPlayer.getState();
  const cur = Array.isArray(st.queue) ? st.queue[st.qi] : null;
  const readingHere = !!(cur && cur.key === letterKey);
  // U10.2: a load that runs long says so (a hook, so above the early return).
  const lateLoad = useStillLoading(readingHere && st.status === 'loading', (cur && cur.url) || '');
  const recorded = AudioPlayer.hasAudio(volKey, letter.id);
  // What Listen plays (the Letter Voice where that reader recorded it): its length on the pill, its download beside it.
  const tracks = recorded && typeof AudioPlayer.playbackTracks === 'function' ? AudioPlayer.playbackTracks(volKey, letter, collectionLabel) : [];
  const minutes = useListenMinutes(tracks);
  const coming = showSongs && SongCatalog.songsComing(letterKey);
  const [row, held] = useNoPush(coming || songs.length > 0, letterKey);
  const sung = (coming || songs.length > 0) && !held;
  const [asked, setAsked] = React.useState(false);   // tapped before the catalog was in
  const singLoads = asked && coming;
  if (!recorded && !sung) return null;

  const active = playerIsActive(st);
  const songHere = !!(cur && isSongKey(cur.key) && songs.some((s) => s.id === songIdOfKey(cur.key)));
  const listen = () => {
    if (readingHere) { AudioPlayer.toggle(); return; }
    // In a plan day, Listen plays the day from this page to its end, and no further, as a chapter's does (HeroListen).
    if (!listenInPlan()) AudioPlayer.playLetter({ volKey, letter, collectionLabel });
  };
  const sing = () => {
    if (songHere) { AudioPlayer.toggle(); return; }
    const play = (/** @type {any[]} */ list) => {
      if (list.length) AudioPlayer.playSongs({ ids: list.map((s) => s.id), startId: list[0].id, label: letter.title || 'Songs from this letter' });
    };
    if (!coming) { play(songs); return; }
    if (asked) return;
    setAsked(true);
    void SongCatalog.load().then(() => { setAsked(false); play(lettersSongs(showSongs, letterKey)); });
  };
  const listening = readingHere && active;
  const singing = songHere && active;
  // Offline: only what is on the phone can sound (online, playableNow is always true).
  const listenOff = recorded && !readingHere && !AudioPlayer.playableNow(volKey, letter.id);
  const singOff = songs.length > 0 && !online && !songHere && !songs.some((s) => SongKeep.isKept(s.id));
  const offLine = listenOff && !singOff ? deviceCopy('You’re offline. This isn’t on this phone.') : offlineLine(listenOff, singOff);
  // ra4: "Resume · N min left" when the tap picks the reading up part-way. Loaded and paused here, the tap
  // un-pauses at the bar's own clock (the player's resume thresholds still apply); otherwise the player says
  // what a Listen would resume.
  const resume = !recorded || listening || listenOff ? null
    : readingHere ? pausedHere(st)
      : AudioPlayer.listenResume({ volKey, letter, collectionLabel });
  // U10.2: while this reading loads the pill says Loading…, never Pause at 0:00.
  const face = listenFace({ playing: readingHere && st.status === 'playing', loading: readingHere && st.status === 'loading', late: lateLoad, waiting: readingHere && !!st.waiting, resume, minutes });

  return (
    <>
      <div ref={row} className={'hero-play-row letter-listen-row' + (sung ? ' has-songs' : '')}>
        {/* D4b: offline and not on the phone, the pill says so. No download beside it (Corbin 11-11: Downloads is the one place). */}
        {recorded && listenOff ? <NotOnPhonePill /> : null}
        {recorded && !listenOff ? (
          <button type="button" className={'hero-play-pill letter-listen-pill' + (face.pause ? ' is-playing' : '') + (face.busy ? ' is-loading' : '')} onClick={listen} aria-busy={face.busy || undefined} aria-label={face.label}>
            {face.pause ? PAUSE : PLAY}<span>{face.text}</span>
          </button>
        ) : null}
        {sung ? (
          <button type="button" className={'hero-play-pill letter-sung-pill' + (singing ? ' is-playing' : '') + (singLoads ? ' is-loading' : '')} onClick={sing} disabled={singOff} aria-busy={singLoads || undefined} aria-label={singing ? 'Pause the song' : 'Hear it sung'}>
            {singing ? PAUSE : MUSIC_NOTE}<span>{singLoads ? 'Loading…' : singing ? 'Pause song' : 'Hear it sung'}</span>
          </button>
        ) : null}
      </div>
      {offLine ? <p className="hero-offline-line" role="status">{offLine}</p> : null}
    </>
  );
}

/**
 * The letter's outside recordings (its own audio file, SoundCloud): web pages, so offline the card goes and the hero
 * row above says what can play (downloads brief 2026-10-23, section 7 item 5: tapped offline, the link opened a page
 * that could not load, beside a Listen that had said why it could not play).
 * @param {{ letter: { audioUrl?: string, soundcloudUrl?: string, videos?: Array<{ url: string, label: string }>, videoVoiceUrl?: string,
 *   videoVoiceLabel?: string, videoMusicUrl?: string } }} props
 */
/* Readers mock r-end (W3b): the rows read "Audio recording" and "SoundCloud", each with its icon. vot-ui 11-15: the
   recordings and the videos are one kit list group, "On the website"; every row opens a web page (the out arrow). */
export function LetterWebLinks({ letter }) {
  const online = useSongsOnline();
  const audio = online && !!(letter.audioUrl || letter.soundcloudUrl);
  // C2-C [C5]: the channel row rides only with a video of this letter; alone it is not one.
  const video = letter.videos?.length > 0 || !!letter.videoVoiceUrl || !!letter.videoMusicUrl;
  if (!audio && !video) return null;
  return (
    <ListGroup label="On the website" className="rd-web">
      {audio && letter.audioUrl ? <ListLink title="Audio recording" href={letter.audioUrl} /> : null}
      {audio && letter.soundcloudUrl ? <ListLink title="SoundCloud" href={letter.soundcloudUrl} /> : null}
      {video ? (
        <>
          {letter.videoVoiceUrl ? <ListLink title={letter.videoVoiceLabel || 'Video with voice over'} href={letter.videoVoiceUrl} /> : null}
          {letter.videoMusicUrl ? <ListLink title="Video set to music" href={letter.videoMusicUrl} /> : null}
          {/* the website's other films of this letter, by its own names for them (site-sync) */}
          {(letter.videos || []).map((v, i) => <ListLink key={i} title={v.label} href={v.url} />)}
          <ListLink title="YouTube channel" href="https://www.youtube.com/user/trumpetcallofgod" />
        </>
      ) : null}
    </ListGroup>
  );
}

/**
 * The one calm line under a hero row whose pills went quiet offline, or '' when nothing is off.
 * @param {boolean} listenOff @param {boolean} singOff @returns {string}
 */
export function offlineLine(listenOff, singOff) {
  if (listenOff && singOff) return deviceCopy('You’re offline. This reading and its songs aren’t on this phone.');
  if (listenOff) return deviceCopy('You’re offline. This reading isn’t on this phone.');
  if (singOff) return deviceCopy('You’re offline. The songs of this letter aren’t on this phone.');
  return '';
}

/**
 * `unit` names the page in the group label: "letter" (default) or "entry" on a WTLB entry.
 * @param {{ volKey: string, letterId: string, letterTitle?: string, showSongs?: boolean, unit?: string }} props
 */
export function LetterSongsCard({ volKey, letterId, letterTitle, showSongs = true, unit = 'letter' }) {
  // The card draws no clock: getShape skips the 1 Hz ticks that getVersion counts.
  React.useSyncExternalStore(React.useCallback((cb) => AudioPlayer.subscribe(cb), []), AudioPlayer.getShape);
  const letterKey = volKey + ':' + letterId;
  const songs = useLettersSongs(showSongs, letterKey);
  const read = useLettersSongs(showSongs, letterKey, true);
  if (!songs.length && !read.length) return null;

  /** One row per verbatim family, led by its `vfeat` (the version that sings the letter's words). */
  const leads = SongCatalog.leadsOf(songs);
  const readLeads = SongCatalog.leadsOf(read);
  const all = songs.concat(read);
  const st = AudioPlayer.getState();
  const playingId = currentSongId(st);
  const active = playerIsActive(st);
  const open = (frames) => { if (typeof window.__openSongs === 'function') window.__openSongs(frames, letterTitle || ''); };

  /** A family's row: a tap plays it, then the rest of its own group (`list`). @param {any} lead @param {any[]} list */
  const row = (lead, list) => {
    const fam = SongCatalog.familyById(lead.f);
    const count = fam ? SongCatalog.versionsOf(fam).length : 1;
    const playingSong = playingId ? SongCatalog.songById(playingId) : null;
    // A family with a sung take and a spoken one has a row in each group: the row of the take that plays is the one lit.
    const playingFam = !!(playingSong && playingSong.f === lead.f && (list.some((s) => s.id === playingId) || !all.some((s) => s.id === playingId)));
    const title = (fam && fam.t) || lead.t;
    const play = () => {
      if (playingFam) { AudioPlayer.toggle(); return; }
      AudioPlayer.playSongs({ ids: list.map((s) => s.id), startId: lead.id, label: letterTitle || 'Songs from this letter' });
    };
    // W-02: the row plays; "N versions ›" opens the song page.
    return (
      <SongListRow key={lead.f} song={lead} title={title} line={count > 1 ? '' : lead.v || (list === read ? songClock(lead.d) : 'Songs of the Letters')}
        versions={count} onVersions={() => open([{ k: 'song', v: lead.f }])}
        current={playingFam} playing={playingFam && active} onPlay={play} />
    );
  };
  // What the keep line counts: songs, or recordings once one of them is read aloud.
  const noun = read.length ? 'recording' : 'song';
  const count = leads.length + readLeads.length;

  return (
    <div className="letter-songs-card">
      {leads.length ? (
        <ListGroup label={'Songs from this ' + unit} className="songs-list">
          {leads.slice(0, CARD_SONGS).map((lead) => row(lead, songs))}
          {/* Past three songs, the rest are one tap away. A song's own versions live on its song page. */}
          {leads.length > CARD_SONGS ? (
            <ListLink title={'All ' + songCountLabel(leads.length) + ' of this letter'} className="letter-songs-all" onClick={() => open([{ k: 'list', v: 'sung:' + letterKey }])} />
          ) : null}
        </ListGroup>
      ) : null}
      {readLeads.length ? (
        <ListGroup label={read.some((s) => s.dv === 'spoken') ? 'Read aloud' : 'Read with music'} className="songs-list">{readLeads.map((lead) => row(lead, read))}</ListGroup>
      ) : null}
      {/* K1: this letter's songs, every version, kept for listening with no signal. The line counts SONGS (the rows
          above), not versions: a WTLB entry's one row said '20 versions' over 'Keep these 19 songs' (vot-ui 11-15). One song with
          several versions says 'Download all versions': it sits under that song's row and fits one line at 360 px (hub 11-15). */}
      <SongKeepAction ids={all.map((s) => s.id)} noteKey={'keep-letter-' + letterKey}
        label={count > 1 ? 'Download these ' + count + ' ' + noun + 's' : all.length > 1 ? 'Download all versions' : 'Download this ' + noun} />
    </div>
  );
}
