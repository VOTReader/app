/* ReadingEndRow: the row under a reading's last line, a letter's or an entry's. On the left whether it is read
   (U01.1: "Mark as read", or "✓ Read" and Undo; a reader whose reading the tracker did not count as finished saw 93%
   and "Nothing read yet"), on the right the way on. The two cards at the page's very end (EndNav) stay, but under a
   letter's footnotes, topics and recordings the Next card stood one to five screens below its last line. */
import { UiButton } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';

/** "Undo" comes up where "Mark as read" stood, and the other way about: for this long a tap on it is the second of a double
 *  tap, or one that was on its way to "Mark as read" when the page marked itself read, and changes nothing. */
const DOUBLE_TAP_MS = 700;

/**
 * @param {{ mark?: { read: boolean, onMark: () => void, onUndo?: () => void } | null,
 *   next?: import('../pager/page-ends.js').End | null }} props
 *   mark: null with Mark as read switched off in Settings; next: only where something stands between this row and EndNav
 */
export function ReadingEndRow({ mark = null, next = null }) {
  const changedAt = React.useRef(0);
  const read = !!(mark && mark.read);
  const was = React.useRef(read);
  if (read !== was.current) changedAt.current = Date.now();
  was.current = read;
  const tap = (/** @type {(() => void) | undefined} */ act) => { if (act && Date.now() - changedAt.current > DOUBLE_TAP_MS) act(); };
  if (!mark && !next) return null;
  return (
    <div className="mark-read-row">
      {mark && mark.read ? (
        <span className="mark-read-state">
          <span className="mark-read-done"><span aria-hidden="true">✓ </span>Read</span>
          {mark.onUndo ? <button type="button" className="ui-link mark-read-undo" onClick={() => tap(mark.onUndo)} aria-label="Undo: mark as not read">Undo</button> : null}
        </span>
      ) : mark ? (
        <UiButton small icon="check" className="mark-read-btn" onClick={() => tap(mark.onMark)}>Mark as read</UiButton>
      ) : null}
      {next ? <UiButton small className="read-on-btn" ariaLabel={next.label + ': ' + next.title} onClick={next.onClick}>{next.label}<UiIcon name="chev" size="sm" /></UiButton> : null}
    </div>
  );
}
