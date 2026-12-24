/*
   SongPage -- one song and its versions (README §3.4, L3; picture final-03).

   A frame of the Songs screen ({ k: 'song', v: <family id>, or the id of the
   version a link was sent for, which then leads }), drawn by AudioSongsScreen. A centred cover; what its words are ("The Lord's Word
   only", "Partly the Letter's words", "Inspired by the letters"); the title;
   its sound, length and maker; "From the letter: … ›" only for a medium or
   high link whose lead version sings the letter's own words (the verbatim
   gate), "Inspired by the letter: … ›" for an interpretation; PLAY (filled) and SAVE (outlined); Download; the
   version rows (first four, then "Show all N versions ›"); a lyrics preview;
   more songs from the same letter.

   Bundle-h, reading the catalog, the player and the song pieces as FREE
   GLOBALS from bundle-d, like the rest of the Listening Library.
*/

import { useOnline } from '../components/OfflineAudioControls.jsx';
import { SongVotePair, SongVoteAsk } from '../components/SongVoteParts.jsx';
import { ListGroup, ListRow, UiButton } from '../components/UiParts.jsx';
import { SongFileRow } from '../components/SongFilesParts.jsx';
import { useListView } from '../components/LibraryList.jsx';
import { SongFiles } from '../../utils/song-files.js';
import { songCountLabel, songLyricsFoot, SongsShare, useSongLyrics } from '../components/SongParts.jsx';
import { shareSongs, songFamily, songLink } from '../../utils/song-link.js';
import { songDownload, useSongKeep } from '../components/SongKeepParts.jsx';

/** Version rows before "Show all N versions". */
const VERSIONS_SHOWN = 4;
/** Other songs of the same letter shown under MORE SONGS FROM THIS LETTER. */
const MORE_SHOWN = 3;

/**
 * What a song is, over its title: every word His, part of them, else the words of its shelf, by its sorted basis (bs) where the catalog has one, so a song not sorted
 * yet says nothing about what it is (hub 11-28); else (an older catalog) by its family's collection.
 * @param {any} song @param {string} col @param {any} letter
 */
function songWhat(song, col, letter) {
  if (SongCatalog.isWordOnly(song)) return 'The Lord’s Word only';
  const mix = SongCatalog.songMixLabel(song);
  if (mix) return mix;
  const bs = song && song.bs;
  if (!bs) return letter ? letter.colLabel : shelfWords(col);
  if (bs === 'letter-words' || bs === 'letter-inspired') return letter ? letter.colLabel : '';
  if (bs === 'bible-words' || bs === 'bible-inspired') return shelfWords('bible');
  if (bs === 'original') return shelfWords('originals');
  if (bs === 'prayer') return shelfWords('prayers');
  if (bs === 'inspired') return shelfWords('inspired');
  return '';
}

/** What a song without a letter is, in the words of its shelf. @param {string} col */
function shelfWords(col) {
  if (col === 'bible') return 'A Bible song';
  if (col === 'originals') return 'A flock original';
  if (col === 'prayers') return 'A flock prayer';
  return 'Inspired by the Letters';
}

/** "by hmarie777", "by hmarie777 and others", or "by members of the flock". @param {any[]} versions */
function makersLine(versions) {
  const makers = [];
  for (const s of versions) if (s.cr && makers.indexOf(s.cr) < 0) makers.push(s.cr);
  if (!makers.length) return 'made with Suno by members of the flock';
  const others = versions.some((s) => !s.cr) || makers.length > 2;
  const named = makers.slice(0, 2).join(' and ');
  return 'made with Suno by ' + named + (others ? (makers.length > 1 ? ', and others' : ' and others') : '');
}

/**
 * @param {{ familyId: string, library: any, playingId: string, active: boolean, onPush: (f: any) => void, FamilyRow: any }} props
 */
export function SongPage({ familyId, library, playingId, active, onPush, FamilyRow }) {
  const online = useOnline();
  const cat = SongCatalog;
  const fam = songFamily(familyId);
  const versions = fam ? cat.versionsOf(fam) : [];
  // Kept with the tab: the letter a song is from, and back, or a reload in the middle of the lyrics, finds them open.
  const [kept, setKept] = useListView('song', { of: '', versions: false, lyrics: false });
  const { versions: allVersions, lyrics: lyricsOpen } = kept.of === familyId ? kept : { versions: false, lyrics: false };
  /** @param {{ versions?: boolean, lyrics?: boolean }} patch */
  const show = (patch) => setKept({ of: familyId, versions: allVersions, lyrics: lyricsOpen, ...patch });
  const lead = versions.find((s) => s.id === familyId) || versions[0] || null;
  // The lyrics preview reads the first version that has words.
  const worded = [lead, ...versions].find((s) => s && s.lyr > 0) || null;
  const lyrics = useSongLyrics(worded);
  useSongKeep();
  if (!fam || !lead) return <p className="songs-empty">This song is no longer shared.</p>;

  const letter = songLetterOf(fam) || songLetterOf(lead);
  // The verbatim gate (Corbin 2026-09-25): only a song that sings the letter's own words may say it is "from the
  // letter" or that its words are the letter's. The link names the version the page leads with (and PLAY plays);
  // the lyrics footer names the version whose words it shows. A catalog without `vs` claims nothing.
  const wordsVerbatim = cat.isVerbatimSong(worded);
  const isCurrent = familyIsPlaying(fam.id, playingId);
  // n3-08: the desk saves the version playing, so the page counts ANY version
  // saved (it looked at the first only, and its Save then made a second copy)
  const savedIds = library && typeof library.isSongSaved === 'function'
    ? versions.filter((v) => library.isSongSaved(v.id)).map((v) => v.id) : [];
  const saved = savedIds.length > 0;
  // What Save keeps and Share sends: the version playing, else the one the page leads with.
  const heard = (isCurrent && versions.find((v) => v.id === playingId)) || lead;
  const toggleSave = () => {
    if (!library || typeof library.toggleSongSaved !== 'function') return;
    if (saved) savedIds.forEach((id) => library.toggleSongSaved(id)); else library.toggleSongSaved(heard.id);
  };
  const play = (song) => {
    if (playingId === song.id) { AudioPlayer.toggle(); return; }
    AudioPlayer.playSongs({ filter: { family: fam.id }, startId: song.id, label: fam.t });
  };
  const shownVersions = allVersions ? versions : versions.slice(0, VERSIONS_SHOWN);
  const openLetter = () => {
    if (letter && typeof window.__openAudioText === 'function') window.__openAudioText({ key: letter.key, title: letter.title });
  };
  // More songs from the same letter (medium or high links only), this one left out.
  /** @type {any[]} */
  const more = [];
  if (letter) {
    for (const s of cat.songsForLetter(letter.key)) {
      const other = cat.familyById(s.f);
      if (other && other.id !== fam.id && more.indexOf(other) < 0) more.push(other);
    }
  }
  const lines = lyrics ? lyrics.lines : [];

  const instrumental = lead.dl === 'instrumental';
  const filesHere = SongFiles.availability();
  const canFile = filesHere === 'folder' || filesHere === 'files';
  const keep = songDownload(lead, fam.t);
  // listen.html au-song: the cover, the title, one line, Play | Save, the vote, From the letter and Lyrics, more songs.
  const what = songWhat(lead, fam.col, letter);
  // Its sound, and the next one: the row opens every song that sounds like it.
  const sounds = [lead.g, lead.g2].filter(Boolean).map((g) => cat.styles()[g]).filter(Boolean);
  // Who made it, each a way to the rest of their songs.
  const makers = cat.songMakers().filter((m) => m.n > 1 && versions.some((s) => s.cr === m.name)).slice(0, 3);
  const line = [versions.length > 1 ? versions.length + ' versions' : songClock(lead.d), makersLine(versions)]
    .filter(Boolean).join(' · ');

  return (
    <div className="song-page">
      <SongCover song={lead} large className="song-page-cover" />
      {what ? <p className={'ui-eyebrow song-page-what' + (cat.isWordOnly(lead) ? ' is-only' : '')}>{what}</p> : null}
      <h1>{fam.t}</h1>
      <p className="song-page-line">{line}</p>
      <div className="ui-btn-row song-page-actions">
        <UiButton kind="primary" icon={isCurrent && active ? 'pause' : 'play'} onClick={() => (isCurrent ? AudioPlayer.toggle() : play(lead))}>
          {isCurrent && active ? 'Pause' : 'Play'}
        </UiButton>
        <UiButton icon="star" className={'song-page-save' + (saved ? ' is-saved' : '')} onClick={toggleSave}>{saved ? 'Saved' : 'Save'}</UiButton>
      </div>
      <div className="songs-set-tools"><SongsShare onClick={() => shareSongs(fam.t, songLink(heard))} /></div>
      {versions.length === 1 ? <SongVoteAsk song={lead} title={fam.t} /> : null}
      {/* Download (into the app) and Download the MP3 (songs-sort 11-28) end the group; it shows for them alone too. */}
      {letter || instrumental || lines.length || makers.length || sounds.length || keep || canFile ? (
        <ListGroup ariaLabel="About this song" className="song-page-about">
          {letter ? (
            <ListRow noLead over={cat.songLetterOver(lead)} title={letter.title || 'Open the letter'} meta={letter.colLabel || null} onClick={openLetter} />
          ) : null}
          {instrumental ? <ListRow noLead title="Lyrics" meta="Instrumental" /> : lines.length ? (
            <ListRow noLead title="Lyrics" expanded={lyricsOpen} meta={cat.isWordOnly(worded) ? 'Word for word · lyrics transcribed' : songLyricsFoot(wordsVerbatim, letter)}
              ariaLabel={(lyricsOpen ? 'Hide the lyrics of ' : 'Show the lyrics of ') + fam.t} onClick={() => show({ lyrics: !lyricsOpen })} />
          ) : null}
          {/* The words open right under their row: below the rows that follow they opened off the screen. */}
          {lyricsOpen && lines.length ? (
            <div className="song-page-lyrics" role="region" aria-label={'Lyrics of ' + fam.t}>
              {/* a stanza break is an empty line: it keeps its space (U 8.6 bug list) */}
              {lines.map((l, i) => (String(l.t || '').trim() ? <p key={i} dir="auto">{l.t}</p> : <p key={i} className="is-break" aria-hidden="true" />))}
            </div>
          ) : null}
          {makers.map((m) => (
            <ListRow key={m.name} noLead title={'More by ' + m.name} value={songCountLabel(m.n)} onClick={() => onPush({ k: 'list', v: 'set:maker:' + m.name })} />
          ))}
          {sounds.length ? <ListRow noLead over="Sound" title={sounds.join(' · ')} onClick={() => onPush({ k: 'hub', st: lead.g })} /> : null}
          {keep ? <ListRow noLead title={keep.label} meta={keep.sub} chevron={false} onClick={keep.onSelect} /> : null}
          {canFile ? <SongFileRow song={lead} /> : null}
        </ListGroup>
      ) : null}

      {versions.length > 1 ? (
        <section className="songs-section" aria-labelledby="song-versions">
          <h2 className="ui-label" id="song-versions">Versions</h2>
          <div className="ui-group song-versions">
            {shownVersions.map((s) => {
              const now = playingId === s.id;
              // Offline, a version not kept on this phone cannot play (2026-10-05); the one playing can always pause.
              const off = !online && !now && !(typeof SongKeep !== 'undefined' && SongKeep.isKept(s.id));
              return (
                <div key={s.id} className={'song-version' + (now ? ' is-current' : '') + (off ? ' is-unavailable' : '')}>
                  <SongPlayButton playing={now && active} label={fam.t + ', ' + (s.v || 'version')} onClick={() => play(s)} disabled={off} />
                  <button type="button" className="song-version-main" onClick={() => play(s)} disabled={off}>
                    <span className="song-version-text">
                      <span className="song-version-label">{s.v.split(' · ').filter((p) => p !== s.cr).join(' · ') || 'Version'}</span>
                      <span className="songs-row-len">{[s.cr, songClock(s.d)].filter(Boolean).join(' · ')}</span>
                    </span>
                  </button>
                  <SongVotePair song={s} title={fam.t + ', ' + (s.v || 'version')} />
                </div>
              );
            })}
          </div>
          {versions.length > VERSIONS_SHOWN && !allVersions ? (
            <UiButton kind="text" className="song-page-more" onClick={() => show({ versions: true })}>Show all {versions.length} versions</UiButton>
          ) : null}
        </section>
      ) : null}

      {more.length ? (
        <section className="songs-section" aria-labelledby="song-more">
          <h2 className="ui-label" id="song-more">More songs from this letter</h2>
          <div className="ui-group songs-list">
            {more.slice(0, MORE_SHOWN).map((other) => (
              <FamilyRow key={other.id} fam={other} playingId={playingId} active={active} mark
                onPlay={(s) => AudioPlayer.playSongs({ filter: { family: other.id }, startId: s.id, label: other.t })}
                onOpen={() => onPush({ k: 'song', v: other.id })} />
            ))}
          </div>
          {more.length > MORE_SHOWN ? (
            <UiButton kind="text" className="song-page-more" onClick={() => onPush({ k: 'list', v: 'letter:' + letter.key })}>
              All {more.length + 1} songs of this letter
            </UiButton>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
