/* ChapterLetters: the way from a chapter's end to the letters that quote it, in the verse's sheet (VerseSheet), its letters
   alone. They are counted while the end is still below the screen, so the row stands there when the reader comes to it,
   and where no letter quotes the chapter there is no row. */
import { ensureVerseCites, lettersOf } from '../../utils/scripture-web/verse-cites.js';
import { countOf } from '../../utils/download-tree.js';
import { usePageActive } from '../pager/page-context.js';
import { ListGroup, ListRow } from './UiParts.jsx';

/** @param {{ bookId: string, chapter: number, label: string }} props  label: "John 3" */
export function ChapterLetters({ bookId, chapter, label }) {
  const active = usePageActive();
  const ref = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const parts = [{ bookId, chapter }];
  const count = (/** @type {any} */ data) => (data ? lettersOf(data, parts).length : null);
  const [n, setN] = React.useState(() => count(/** @type {any} */ (window).VERSE_CITES));   // null: not counted yet
  React.useEffect(() => {
    const el = ref.current;
    if (n !== null || !active || !el || typeof IntersectionObserver !== 'function') return undefined;
    let live = true;
    const io = new IntersectionObserver((seen) => {
      if (!seen.some((e) => e.isIntersecting)) return;
      io.disconnect();
      ensureVerseCites().then((data) => { if (live) setN(count(data)); });
    }, { root: el.closest('.screen-scroll'), rootMargin: '0px 0px 200% 0px' });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, [n, active]);   // eslint-disable-line react-hooks/exhaustive-deps -- one chapter for its life (keyed)
  const title = (bookId.startsWith('matthew') ? 'Letters for ' : 'Letters that quote ') + label;   // many are the Matthew Study Bible's own choice for a verse, and do not quote it
  return (
    <div className="chapter-letters" ref={ref}>
      {n ? (
        <ListGroup ariaLabel="Letters">
          <ListRow noLead title={title} value={n} ariaLabel={title + ', ' + countOf(n, 'letter')}
            onClick={() => window.dispatchEvent(new CustomEvent('vot:verse-sheet', { detail: { tab: 'letters', label, parts, but: '' } }))} />
        </ListGroup>
      ) : null}
    </div>
  );
}
