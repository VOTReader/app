/* ChapterLetters: the way from a chapter's end to the letters and studies that quote it, in the verse's sheet (VerseSheet), these
   alone. They are counted while the end is still below the screen, so the row stands there when the reader comes to it,
   and where nothing quotes the chapter there is no row. */
import { ensureVerseCites, lettersOf, citedBy } from '../../utils/scripture-web/verse-cites.js';
import { usePageActive } from '../pager/page-context.js';
import { ListGroup, ListRow } from './UiParts.jsx';

/** @param {{ bookId: string, chapter: number, label: string }} props  label: "John 3" */
export function ChapterLetters({ bookId, chapter, label }) {
  const active = usePageActive();
  const ref = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const parts = [{ bookId, chapter }];
  const count = (/** @type {any} */ data) => (data ? citedBy(lettersOf(data, parts)) : null);
  const [by, setBy] = React.useState(() => count(/** @type {any} */ (window).VERSE_CITES));   // null: not counted yet
  React.useEffect(() => {
    const el = ref.current;
    if (by || !active || !el || typeof IntersectionObserver !== 'function') return undefined;
    let live = true;
    const io = new IntersectionObserver((seen) => {
      if (!seen.some((e) => e.isIntersecting)) return;
      io.disconnect();
      ensureVerseCites().then((data) => { if (live) setBy(count(data)); });
    }, { root: el.closest('.screen-scroll'), rootMargin: '0px 0px 200% 0px' });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, [by, active]);   // eslint-disable-line react-hooks/exhaustive-deps -- one chapter for its life (keyed)
  const title = by && by.kinds + (bookId.startsWith('matthew') ? ' for ' : ' that quote ') + label;   // many are the Matthew Study Bible's own choice for a verse, and do not quote it
  return (
    <div className="chapter-letters" ref={ref}>
      {by && by.n ? (
        <ListGroup ariaLabel={by.kinds}>
          <ListRow noLead title={title} value={by.n} ariaLabel={title + ', ' + by.said}
            onClick={() => window.dispatchEvent(new CustomEvent('vot:verse-sheet', { detail: { tab: 'letters', label, parts, but: '' } }))} />
        </ListGroup>
      ) : null}
    </div>
  );
}
