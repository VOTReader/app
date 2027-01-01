/* The website's Related Topics and Bible Study under a text, and (ContentsLinks) under a collection's contents
   (src/data/contents-links.js). A row that stays in the app ends in a chevron, one that opens the web in the out arrow.
   */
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
    // An answersonlygodcangive.com address opens the topic in the app, at its #fragment; one not known here stays a web
    // link.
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

/**
 * Its study and topics, its recordings and videos; nothing where the website has none.
 * @param {{ volKey: string, label: string, onInAppLink: (link: any, from: any) => void, onNavigateToLink: (endpoint: any, from: any) => void }} props
 */
export function ContentsLinks({ volKey, label, ...go }) {
  const of = typeof CONTENTS_LINKS === 'undefined' ? null : CONTENTS_LINKS[volKey];
  return of ? (
    <div className="related-section">
      <RelatedGroups of={of} id={volKey} from={{ sourceLetterTitle: label, sourceVolumeLabel: null }} {...go} />
      <LetterWebLinks letter={of} />
    </div>
  ) : null;
}
