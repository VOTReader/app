/* GardenWebLinks: the Garden's videos, which the website lists on its page of the book ("A Return to the Garden Video Playlist"):
   the same group and card as the Holy Days' playlists (HolyDaysWebLinks.jsx). */
import { ListGroup, ListLink } from './UiParts.jsx';
import { GARDEN_VIDEOS } from '../../utils/garden.js';

export function GardenWebLinks() {
  return (
    <div className="garden-web">
      <ListGroup label="On the website" className="rd-web"><ListLink title="Videos on YouTube" href={GARDEN_VIDEOS} /></ListGroup>
    </div>
  );
}
