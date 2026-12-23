/* HolyDaysWebLinks: the Holy Days' two playlists, under the contents as a letter's recordings stand under the letter
   (LetterSongs.jsx LetterWebLinks): the same group, the same cards. Nothing without HOLY_DAYS_META's addresses. */
import { ListGroup, ListLink } from './UiParts.jsx';

export function HolyDaysWebLinks() {
  const at = typeof HOLY_DAYS_META === 'undefined' ? null : HOLY_DAYS_META;
  if (!at || (!at.audioPlaylist && !at.videoPlaylist)) return null;
  return (
    <ListGroup label="On the website" className="rd-web">
      {at.audioPlaylist ? <ListLink title="Audio on Bandcamp" href={at.audioPlaylist} /> : null}
      {at.videoPlaylist ? <ListLink title="Videos on YouTube" href={at.videoPlaylist} /> : null}
    </ListGroup>
  );
}
