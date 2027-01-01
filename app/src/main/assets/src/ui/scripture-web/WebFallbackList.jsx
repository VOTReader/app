/* The Scripture Web read as a list, for a device that cannot draw it (no WebGL2, or a GPU reset that never restores): a
   chapter at a time, which passages connect here. Its threads and their ranking are the map's Famous view's
   (chapter-connections.js). */

import { chapterConnections } from '../../utils/scripture-web/chapter-connections.js';
import { ConnectionRow } from './connection-row.jsx';
import { WEB_CREDIT } from '../../utils/scripture-web/describe.js';
import { chapterName } from '../../utils/chapter-name.js';

const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

/* Where to reopen after the list sends the reader away: reading a connected verse makes History's newest chapter that
   one, and Try again remounts the list. Set by those exits, used once by the next mount. A live web that lost its
   context (fromWeb), or a newer door in (start), names a fresher place. */
/** @type {{ ci: number, start: any } | null} */
let resume = null;

/**
 * @param {{ graph: any, initialChapter: number, onOpen: (ref: any) => void,
 *   onRetry: () => void, onBack: () => void, verseText: (ref: any) => string,
 *   onMyWeb?: () => void, fromWeb?: boolean, start?: any }} props
 *   onMyWeb: My web draws in Canvas2D, so it opens without WebGL2
 *   fromWeb: initialChapter is where a live web stood when it lost its context
 *   start: the door the web was opened by, if any (initialChapter is its place)
 */
export function WebFallbackList({ graph, initialChapter, onOpen, onRetry, onBack, verseText, onMyWeb, fromWeb = false, start }) {
  const [ci, setCi] = React.useState(() => {
    const at = resume;
    resume = null;
    return at && !fromWeb && (!start || at.start === start) && graph.chapters[at.ci] ? at.ci : initialChapter;
  });
  const leave = (/** @type {() => void} */ go) => () => { resume = { ci, start }; go(); };
  const data = React.useMemo(() => chapterConnections(graph, ci), [graph, ci]);
  const ch = graph.chapters[ci];
  const book = ch ? graph.books[ch[0]] : null;
  const label = book ? chapterName(book.title, ch[1]) : '';
  const last = graph.chapters.length - 1;
  // the label opens a picker under the stepper
  const [picking, setPicking] = React.useState(false);
  const toggleRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  const closePicker = React.useCallback(() => {
    setPicking(false);
    const el = toggleRef.current;
    if (el) el.focus();
  }, []);
  const go = React.useCallback((/** @type {number} */ at) => { setCi(at); closePicker(); }, [closePicker]);
  // the picker opens on its first control, the book; a step while it is open leaves focus on the step
  React.useEffect(() => {
    const el = picking ? document.getElementById('swf-picker-book') : null;
    if (el) el.focus();
  }, [picking]);
  return (
    <div className="sw-fallback-list" data-chapter={label}>
      <div className="swf-head">
        {/* the list covers the screen's chrome, so the way back sits at the top, not after 500 rows */}
        <button type="button" className="swf-back" onClick={onBack} aria-label="Go back">‹ Back</button>
        <h1 className="swf-title">The Scripture Web</h1>
        <div className="swf-sub">Connections from {label}</div>
      </div>
      <div className="swf-stepper" role="group" aria-label="Chapter">
        <button type="button" className="swf-step" aria-label="Previous chapter" disabled={ci <= 0}
          onClick={() => setCi((c) => Math.max(0, c - 1))}>‹</button>
        <button type="button" ref={toggleRef} className="swf-step-label" aria-live="polite"
          aria-label={label + ', choose a chapter'} aria-expanded={picking} aria-controls="swf-picker"
          onClick={() => (picking ? closePicker() : setPicking(true))}>
          {label}
        </button>
        <button type="button" className="swf-step" aria-label="Next chapter" disabled={ci >= last}
          onClick={() => setCi((c) => Math.min(last, c + 1))}>›</button>
      </div>
      {picking && ch && <ChapterPicker key={ci} graph={graph} ci={ci} onGo={go} onClose={closePicker} />}
      <div className="swf-note">
        <span>The web can’t be drawn here right now. This list holds the same connections.</span>
        <button type="button" className="swf-retry" onClick={leave(onRetry)}>Try again</button>
        {onMyWeb && <button type="button" className="swf-retry" onClick={leave(onMyWeb)}>My Web</button>}
      </div>
      <div className="swf-count-row">
        <h2 className="swf-h2">Connected verses</h2>
        <span className="swf-count">{plural(data.total, 'connection')}</span>
      </div>
      {data.groups.map((grp) => (
        <section key={grp.verse.label} className="swf-card" aria-label={'Verse ' + grp.verse.verse}>
          <div className="swf-card-head">
            <span className="swf-card-verse">Verse {grp.verse.verse}</span>
            <span className="swf-card-count"> · {plural(grp.rows.length, 'connection')}</span>
          </div>
          <ul className="swf-rows">
            {grp.rows.map((row) => (
              <ConnectionRow key={row.index} skin="fallback"
                title={row.other.label}
                text={verseText(row.other)}
                onMain={leave(() => onOpen(row.other))}
                mainLabel={row.other.label} />
            ))}
          </ul>
        </section>
      ))}
      {data.total === 0 && <div className="swf-empty">Nothing connects to {label}.</div>}
      {/* the CC-BY credit, a licence obligation: this list is OpenBible.info's data too */}
      <p className="swf-credit">{graph.attribution || WEB_CREDIT}</p>
    </div>
  );
}

/** The canon's first 39 books are the Old Testament (the graph keeps canonical order). */
const OT_BOOKS = 39;

/**
 * The chapter picker: one select for the book (grouped Old/New Testament when the graph holds the 66), then its
 * chapters as a grid. Choosing a book alone goes nowhere. Escape closes it.
 * @param {{ graph: any, ci: number, onGo: (ci: number) => void, onClose: () => void, key?: number }} props
 */
function ChapterPicker({ graph, ci, onGo, onClose }) {
  const [bi, setBi] = React.useState(() => graph.chapters[ci][0]);
  const books = graph.books;
  /** @type {number[]} chapter indexes of the chosen book, in order */
  const own = React.useMemo(() => {
    const out = [];
    for (let i = 0; i < graph.chapters.length; i++) if (graph.chapters[i][0] === bi) out.push(i);
    return out;
  }, [graph, bi]);
  const title = books[bi] ? books[bi].title : '';
  // Psalms 119 sits far down a 150-chapter grid: open with the current chapter in view.
  const gridRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useLayoutEffect(() => {
    const grid = gridRef.current;
    const cur = grid && /** @type {HTMLElement | null} */ (grid.querySelector('[aria-current]'));
    if (grid && cur) grid.scrollTop = Math.max(0, cur.offsetTop - grid.offsetTop - (grid.clientHeight - cur.offsetHeight) / 2);
  }, []);
  /** @param {number} from @param {number} to */
  const options = (from, to) => books.slice(from, to).map((/** @type {any} */ b, /** @type {number} */ k) => (
    <option key={b.id} value={String(from + k)}>{b.title}</option>
  ));
  return (
    <div className="swf-picker" id="swf-picker" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <label className="swf-picker-cap" htmlFor="swf-picker-book">Book</label>
      <select id="swf-picker-book" className="swf-picker-book" value={String(bi)} onChange={(e) => setBi(Number(e.target.value))}>
        {books.length === 66
          ? [<optgroup key="ot" label="Old Testament">{options(0, OT_BOOKS)}</optgroup>,
            <optgroup key="nt" label="New Testament">{options(OT_BOOKS, 66)}</optgroup>]
          : options(0, books.length)}
      </select>
      <div className="swf-picker-cap" aria-hidden="true">Chapter</div>
      <div ref={gridRef} className="swf-picker-grid" role="group" aria-label={'Chapters of ' + title}>
        {own.map((i) => (
          <button key={i} type="button" className="swf-picker-ch" aria-label={chapterName(title, graph.chapters[i][1])}
            aria-current={i === ci ? 'true' : undefined} onClick={() => onGo(i)}>{graph.chapters[i][1]}</button>
        ))}
      </div>
    </div>
  );
}