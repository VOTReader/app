/* A song's vote as a page draws it: the two buttons of its menu (SongMenuSheet, SongPlayer) read it with this. The state is
   utils/song-votes.js; no number is shown anywhere, and a vote made offline looks like any other (the outbox sends it later). */

import { SongVotes } from '../../utils/song-votes.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';

/** The vote on a song, redrawn when it changes. @param {string} id @returns {number} */
export function useSongVote(id) {
  React.useEffect(() => { void SongVotes.load(); }, []);
  useStoreVersion(SongVotes);
  return SongVotes.voteOf(id);
}
