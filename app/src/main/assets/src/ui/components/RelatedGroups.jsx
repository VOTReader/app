/* RelatedGroups: the website's Related Topics and Bible Study under a text, for a letter, an entry of Words To Live By and
   a contents page alike; ContentsLinks: what the website has under a collection's contents (src/data/contents-links.js).
   vot-ui 11-15: kit list groups. A row that stays in the app ends on a chevron, one that opens the website on the out
   arrow; which one follows the row's real target. */
import { answersEndpointForUrl } from '../../utils/answers-links.js';
import { footnoteInAppLink } from '../../utils/note-links.js';
import { useListView } from './LibraryList.jsx';
import { LetterWebLinks } from './LetterSongs.jsx';
import { ListGroup, ListLink } from './UiParts.jsx';

/** Related Topics rows a long list shows before 'Show all N topics'. */
const RELATED_SHOWN = 6;
/** A list caps only past this many rows: hiding one to four rows behind a tap costs more than drawing them. */
const RELATED_CAP_OVER = 10;

/**
 * @param {{ of: { relatedTopics?: any[], bibleStudies?: any[] }, id: string, from: { sourceLetterTitle: string, sourceVolumeLabel: string | null },
 *   onInAppLink?: ((link: any, from: any) => void) | null, onNavigateToLink?: ((endpoint: any, from: any) => void) | null }} props
 *   id: the page, which keeps its list open; from: the page, as the way back names it
 */
export function RelatedGroups({ of, id, from, onInAppLink, onNavigateToLink }) {
  // A long list waits behind 'Show all N topics' (3 letters of the corpus: 11, 12 and 23 rows); the opened state belongs to
  // one page, so the next starts capped again.
  const [{ all }, setTopics] = useListView('topics', { all: '' });
  const row = (/** @type {any} */ t, /** @type {number} */ i) => {
    // An answersonlygodcangive.com row opens the vendored topic in the app at once (the answers-entry route shows Loading…
    // while the corpus arrives), at the section its #fragment names (aogcg 1b); one the index cannot place stays a web link.
    const at = t.link ? null : answersEndpointForUrl(t.url);
    const go = at && onNavigateToLink ? () => onNavigateToLink(at, from)
      : t.link && onInAppLink ? () => onInAppLink(footnoteInAppLink(t), from) : undefined;   // with the part its address names
    return <ListLink key={i} title={t.label} className="related-link" onClick={go} href={t.url} />;
  };
  const topics = of.relatedTopics || [], capped = topics.length > RELATED_CAP_OVER && all !== id;
  return (
    <>
      {topics.length ? (
        <ListGroup label="Related Topics">
          {(capped ? topics.slice(0, RELATED_SHOWN) : topics).map(row)}
          {capped ? <button type="button" className="ui-link related-more" onClick={() => setTopics({ all: id })}>{'Show all ' + topics.length + ' topics'}</button> : null}
        </ListGroup>
      ) : null}
      {of.bibleStudies?.length ? <ListGroup label="Bible Study">{of.bibleStudies.map(row)}</ListGroup> : null}
    </>
  );
}

/** Under a collection's contents: its study and topics, its recordings and videos; nothing for one the website has none for.
 * @param {{ volKey: string, label: string, onInAppLink: (link: any, from: any) => void, onNavigateToLink: (endpoint: any, from: any) => void }} props */
export function ContentsLinks({ volKey, label, ...go }) {
  const of = typeof CONTENTS_LINKS === 'undefined' ? null : CONTENTS_LINKS[volKey];
  return of ? (
    <div className="related-section">
      <RelatedGroups of={of} id={volKey} from={{ sourceLetterTitle: label, sourceVolumeLabel: null }} {...go} />
      <LetterWebLinks letter={of} />
    </div>
  ) : null;
}
