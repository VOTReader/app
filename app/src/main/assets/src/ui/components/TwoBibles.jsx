// @ts-check
/* Two Bibles side by side (a chapter's three dots, and Settings > Reading), where the page is wide enough for both.
   THE PAGE HOLDS THE WHOLE OF THE FIRST, THEN THE WHOLE OF THE SECOND, and only the grid sets each verse on its row
   (app.css .two-bibles): so words chosen, a copy and a screen reader stay in one Bible.
   The second one's verses have the same keys, for marks, links and copies go by them. Who goes through a page's verses in
   order (auto scroll, what counts as read, the kept place) leaves `.is-beside` out, as BLOCKS does (utils/page-line.js);
   who looks a chosen verse up again by its key is told which of the two it is (renderer/mark-keys.js inSecond).
   Beside a recording's Bible, or a search's, stands the reader's own. */

import { gapsIn, holdTranslation, isTranslationLoaded, loadTranslation, translationLabel, translationName } from '../../data/translations.js';
import { inSecond } from '../../renderer/mark-keys.js';
import { holdReadersLine, keepReadersLine } from '../../utils/keep-line.js';
import { roomForTwo, secondOf } from '../../utils/two-bibles.js';
import { linesBeside, startsOf, useChapterLines, wantLines } from './VerseLines.jsx';
import { useVersePrint } from './VersePrint.jsx';
import { NavMenuContext } from './MoreMenu.jsx';
import { TranslationSheet } from './TranslationSheet.jsx';
import { UiIcon } from './UiIcon.jsx';

/** Had the last page the room? The next one is drawn with both at once then, and not with one first. */
let roomy = false;

/** Is there room for both, asked again when the page's column or its words get another size.
 * @param {{ current: HTMLElement | null }} body @param {boolean} on */
function useRoom(body, on) {
  const [room, setRoom] = React.useState(on && roomy);
  React.useLayoutEffect(() => {
    const el = on ? body.current : null, layout = el && el.closest('.screen-layout'), col = el && el.closest('.screen-scroll');
    if (!el || !col) { setRoom(false); return undefined; }
    let now = roomy = roomForTwo(layout);
    setRoom(now);
    if (typeof ResizeObserver !== 'function') return undefined;
    const size = () => col.clientWidth + ' ' + getComputedStyle(el).fontSize;
    let was = size();
    const watch = new ResizeObserver(() => {
      if (was === size()) return;
      was = size();
      if (roomForTwo(layout) !== now) { now = roomy = !now; keepReadersLine(() => ReactDOM.flushSync(() => setRoom(now))); }
    });
    watch.observe(col);
    watch.observe(el);
    return () => watch.disconnect();
  }, [body, on]);
  return on && room;
}

/** Words that take longer say that they are on their way. */
const SLOW_MS = 800;

/**
 * The second Bible of a chapter, as BibleChapterView draws one: null while it is off or the page too narrow, and without
 * `shown` while its words are on their way (`wait` stands there then).
 * @param {{ on: boolean, saved: string, own: string, first: string, bookId: string, chapter: number, verses: number[], paragraphs: boolean,
 *   kinds: string[], onNote: (note: any) => void, body: { current: HTMLElement | null } }} props
 */
export function useSecondBible({ on, saved, own, first, bookId, chapter, verses, paragraphs, kinds, onNote, body }) {
  const room = useRoom(body, on);
  const code = room ? secondOf(saved, own, first, bookId) : '';
  // It comes, goes or is another one: the verse he is at stays.
  const before = React.useRef(code), putLine = React.useRef(/** @type {(() => void) | null} */ (null));
  if (before.current !== code) { before.current = code; putLine.current = holdReadersLine(); }
  React.useLayoutEffect(() => { const put = putLine.current; putLine.current = null; if (put) put(); }, [code]);
  const [, redraw] = React.useState(0), [late, setLate] = React.useState(/** @type {'' | 'slow' | 'failed'} */ ('')), again = React.useRef(() => {}), drawn = React.useRef('');
  React.useEffect(() => {
    if (!code) return undefined;
    let live = true, slow = 0;
    const letGo = holdTranslation(code);
    const load = again.current = () => {
      if (drawn.current === code) return;   // its words are on the page, and its lines come by themselves (useChapterLines)
      clearTimeout(slow);
      setLate('');
      slow = window.setTimeout(() => setLate('slow'), SLOW_MS);
      wantLines(code);
      loadTranslation(code).then(() => linesBeside(code)).then(() => {
        clearTimeout(slow);
        if (live) keepReadersLine(() => ReactDOM.flushSync(() => { setLate(isTranslationLoaded(code) ? '' : 'failed'); redraw((n) => n + 1); }));
      });
    };
    const online = () => { if (!isTranslationLoaded(code)) load(); };
    load();
    window.addEventListener('online', online);
    return () => { live = false; clearTimeout(slow); letGo(); window.removeEventListener('online', online); };
  }, [code]);
  const shown = drawn.current = code && isTranslationLoaded(code) ? code : '';
  const wait = late === 'slow' ? 'Loading…' : late && <>{translationLabel(code)} didn’t load. <button type="button" className="two-again" onClick={() => again.current()}>Try again</button></>;
  const lines = useChapterLines(shown, bookId, chapter);
  const dress = useVersePrint(shown, bookId, chapter, shown ? kinds : [], !!shown && shown !== 'nkjv', onNote);
  return code ? { code, shown, wait, lines, dress, starts: paragraphs ? startsOf(lines) : null, gaps: shown ? gapsIn(bookId, chapter, verses, shown) : {}, beside: true } : null;
}

/** A press says which of the two he means: a choice stays in it (app.css data-in) and its verses are looked up there. @param {any} e */
export const pressedIn = (e) => e.currentTarget.setAttribute('data-in', inSecond(e.target) ? 'second' : 'first');

/**
 * The name over a column, which picks another. The one that stands beside already changes places with it.
 * @param {{ code: string, value: string, other: string, second?: boolean }} props  code: on the page; value: picked for it; other: the other column's
 */
export function BibleHead({ code, value, other, second = false }) {
  const ctx = React.useContext(NavMenuContext);
  const [open, setOpen] = React.useState(false);
  const close = React.useCallback(() => setOpen(false), []);
  if (!ctx) return null;
  const pick = (/** @type {string} */ v) => {
    if (v === other) { ctx.onSecondBible(second ? other : code); ctx.onTranslation(second ? code : other); } else if (second) ctx.onSecondBible(v); else ctx.onTranslation(v);
  };
  return (
    <div className="two-head">
      <button type="button" className="two-name" aria-haspopup="dialog" aria-expanded={open} aria-label={(second ? 'Second Bible: ' : 'Bible translation: ') + translationName(code) + '. Change'} onClick={() => setOpen(true)}>
        {translationLabel(code)}<UiIcon name="down" size="sm" />
      </button>
      {second && <button type="button" className="two-close" aria-label="One Bible only" title="One Bible only" onClick={() => ctx.onTwoBibles(false)}><UiIcon name="x" size="sm" /></button>}
      <TranslationSheet open={open} onClose={close} portal value={value} onChange={pick} />
    </div>
  );
}
