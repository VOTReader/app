/* ═══════════════════════════════════════════════════════════════════════
   SongDeskParts — a song's lyrics in the full player (README §3.6, L3 + L5;
   picture 09 of the player mockups). Cluster D, beside AudioManagerSheet,
   whose Lyrics button shows this card in the cover's place:
     SongLyricsCard     synced lyrics follow the clock with the read-along wash
                        on the current line (Follow along toggle); plain lyrics
                        scroll; none hides the card; instrumentals say so
   The rest of the song player (cover, version chip, transport, keep) is the
   full player's own since pl-l2.
   ═══════════════════════════════════════════════════════════════════════ */
import { useFollowWords, useLiveIndex } from '../../hooks/use-live-words.js';
import { isVerbatimSong } from '../../utils/song-catalog.js';
import { useSongLyrics, lyricLineAt, songLyricsFoot, songLetterOf } from './SongParts.jsx';

/**
 * The words of the song playing. Synced: the current line takes the
 * read-along wash and the card follows it (inside its own box, never the
 * page's scroller; a finger in it holds that off for a few seconds), unless
 * Follow along is off. Plain: a scrolling card.
 * @param {{ song: any, time: number }} props
 */
export function SongLyricsCard({ song, time }) {
  const lyrics = useSongLyrics(song);
  const [follow, setFollow] = React.useState(true);
  const synced = !!(lyrics && lyrics.synced);
  const lines = synced ? lyrics.lines : null;
  const find = React.useMemo(() => (lines ? (/** @type {number} */ t) => lyricLineAt(lines, t) : null), [lines]);
  const now = useLiveIndex(find, time);
  const box = useFollowWords(song ? String(song.id) : '', now, { follow });
  if (!song) return null;
  if (song.dl === 'instrumental') {
    return (
      <div className="song-lyrics-card">
        <div className="song-lyrics-head"><span>Lyrics</span></div>
        <p className="song-lyrics-note">Instrumental</p>
      </div>
    );
  }
  if (!lyrics) return null;   // loading, or none: the card is hidden
  const letter = songLetterOf(song);
  return (
    <div className="song-lyrics-card">
      <div className="song-lyrics-head">
        <span>Lyrics</span>
        {synced ? (
          <button type="button" className={'ui-link song-lyrics-follow' + (follow ? ' is-on' : '')} onClick={() => setFollow(!follow)}>{follow ? 'Follows the song' : 'Follow the song'}</button>
        ) : null}
      </div>
      <div className="song-lyrics-lines" ref={box.ref} tabIndex={0} role="region" aria-label="Lyrics"
        onTouchStart={box.hand} onTouchMove={box.hand} onWheel={box.hand} onKeyDown={box.hand}>
        {lyrics.lines.map((line, i) => (
          <p key={i} dir="auto" className={'song-lyrics-line' + (i === now ? ' is-now' : '')} aria-current={i === now ? 'true' : undefined}>{line.t}</p>
        ))}
      </div>
      <p className="song-lyrics-foot">{songLyricsFoot(isVerbatimSong(song), letter)}</p>
    </div>
  );
}
