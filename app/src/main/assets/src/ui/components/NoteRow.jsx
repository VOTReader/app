/* ═══════════════════════════════════════════════════════════════════════
   NoteRow — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { relativeDate } from '../../utils/dates.js';
import { nearFound } from '../../utils/list-find.js';
import { noteWritten } from '../../utils/note-draft.js';
import { ExpandableText } from '../../components/ExpandableText.jsx';
import { IconFrame, UiIcon } from './UiIcon.jsx';
import { Found } from './LibraryList.jsx';
import { quotesKept } from './VerseLines.jsx';

/** Up to this many letters a note, or the words it is on, stands whole on its row. */
const SHORT = 160;
/** A note's words on its row: whole, or cut behind Show more; in a search the piece the found words are in, marked.
 * @param {{ text: string, typed: string | string[], className: string, more: string }} props more: the class it has where it opens */
function NoteWords({ text, typed, className, more }) {
  const [whole, setWhole] = React.useState(false);
  const near = typed ? nearFound(text, typed, SHORT) : '';
  if (near) {
    return (
      <span className={className}>
        <Found text={whole ? text : near} typed={typed} />
        {whole || near === text ? null : <>{' '}<button type="button" className="jrn-expand-toggle" aria-expanded="false" onClick={(e) => { e.stopPropagation(); setWhole(true); }}>Show more</button></>}
      </span>
    );
  }
  return text.length > SHORT ? <ExpandableText text={text} threshold={SHORT} className={className + ' ' + more} draw={quotesKept} /> : <span className={className}>{quotesKept(text)}</span>;
}

/** The marks' colors as hex (HL_COLORS names; 'cyan' is an old name of teal that saved marks still carry). @type {Record<string, string>} */
export const _HL_COLOR_HEX = {
  yellow: '#ffd700', green: '#76ff03', pink: '#ff4081', red: '#f44336',
  orange: '#ff9100', blue: '#2196f3', purple: '#ba68c8', teal: '#00bcd4',
  brown: '#8d6e63', gray: '#9e9e9e', cyan: '#00bcd4'
};
export const _hlColorHex = (/** @type {string} */ c) => _HL_COLOR_HEX[c] || '#ffd700';

/** The color a note's words are marked in, null for one saved with "No color" (stored as 'blank'). @param {any} note */
export const noteColor = (note) => (note.color === 'blank' ? null : _hlColorHex(note.color));

/** The dot in that color, an empty ring for none. @param {{ color: string | null }} props */
export const NoteDot = ({ color }) => <span className={'note-row-swatch' + (color ? '' : ' is-blank')} style={color ? { background: color } : undefined} />;

/**
 * One note as a card (UI pass, mock v2 library.html l-notes): the colour dot, the place in gold and when, the row's
 * ONE menu (rule 12), then the note itself and the words it is anchored to.
 * @param {{ note: any, onTap: any, onTapSegment?: any, hideNotebookId?: any, menu?: { label: string, onClick: () => void } | null,
 *   typed?: string | string[] }} props typed: the search the row was found by (useMadeList's marks)
 */
export function NoteRow({ note, onTap, onTapSegment, hideNotebookId, menu = null, typed = '' }) {
  const sourceLabel = noteSourceLabel(note);
  // A multi-chapter note ("John 3:16 · John 4:1-2") used to be one inert string
  // over a row that always navigated to keys[0] — every segment past the first
  // was dead text. Each segment is now its own tap target with its own endpoint.
  // The row itself keeps its whole-note behavior; segment taps stopPropagation
  // so they don't fire it too (the ExpandableText precedent).
  const segments = (typeof noteSourceSegments === 'function' && onTapSegment)
    ? noteSourceSegments(note) : [];
  const tapSegment = (e, nav) => {
    e.stopPropagation();
    e.preventDefault();
    onTapSegment(note, nav);
  };
  const date = relativeDate(note.updated || note.created);
  // Inside a drilled notebook every row belongs to that notebook, so its chip
  // is pure noise — the host passes hideNotebookId to suppress just that one.
  const noteNbs = (note.notebookIds || [])
    .filter(id => id !== hideNotebookId)
    .map(id => NotebookStore.get(id)).filter(Boolean);
  const swatchBg = noteColor(note);
  const bodyText = noteWritten(note);
  const anchorText = normalizeExcerptDisplay(note.fullText);
  // intuit-fix #72: the bar beside the quoted words wears the colour they are marked in (none for No color), set on
  // the row as --note-mark so the long-quote ExpandableText (no style prop) wears it too
  /** @type {any} */
  const rowStyle = swatchBg && anchorText ? { '--note-mark': swatchBg } : undefined;
  // The row was role=button around its segment buttons (a nested control, sweep mw10). Now the row only
  // keeps the pointer tap, and .note-row-open, a full-row button laid behind the segment and Show more
  // buttons, is the keyboard / screen-reader control; its click bubbles to the row's onClick.
  return (
    <div
      className="note-row"
      data-place={note.groupId}
      style={rowStyle}
      onClick={() => onTap(note)}
    >
      <button type="button" className="note-row-open"
        aria-label={'Open note: ' + (segments.length > 0 ? segments.map((seg) => seg.label).join(' · ') : sourceLabel)} />
      <span className="note-row-body">
        <span className="note-row-source-line">
          {/* intuit-fix #72: the colour draws the bar by the marked words below; the dot stays only with no words quoted */}
          {anchorText ? null : <NoteDot color={swatchBg} />}
          {segments.length > 0 ? (
            <span className="note-row-source">
              {segments.map((seg, i) => (
                <React.Fragment key={i}>
                  {i > 0 && " · "}
                  <button
                    type="button"
                    className="note-row-source-seg"
                    title={"Go to " + seg.label}
                    onClick={(e) => tapSegment(e, seg.nav)}
                  >{seg.label}</button>
                </React.Fragment>
              ))}
            </span>
          ) : (
            <span className="note-row-source">{sourceLabel}</span>
          )}
          {date && <span className="note-row-date">{date}</span>}
          {menu ? (
            <button type="button" className="note-row-menu" aria-label={menu.label} title={menu.label} aria-haspopup="dialog"
              onClick={(e) => { e.stopPropagation(); menu.onClick(); }}><UiIcon name="more" size="sm" /></button>
          ) : null}
        </span>
        {bodyText && <NoteWords text={bodyText} typed={typed} className="note-row-preview" more="note-row-preview-expandable" />}
        {anchorText && <NoteWords text={anchorText} typed={typed} className={'note-row-anchor' + (swatchBg ? ' is-marked' : '')} more="note-row-anchor-expandable" />}
        {noteNbs.length > 0 && (
          <span className="note-row-tags">
            {noteNbs.slice(0, 2).map(nb => (
              <span key={nb.id} className="note-row-nb">
                {/* [11] the chip's folder icon carries the notebook's color
                    tag; no color set = the default (inherited gold). */}
                <IconFrame className="note-row-nb-icon" style={nb.color ? { color: 'var(--nb-' + nb.color + ', var(--hl-' + nb.color + '))' } : undefined}>
                  <path d="M4 4h11l5 5v11a1 1 0 0 1-1 1H4z" />
                  <polyline points="15 4 15 9 20 9" />
                </IconFrame>
                {nb.name}
              </span>
            ))}
            {noteNbs.length > 2 && <span className="note-row-nb">{"+"}{noteNbs.length - 2}</span>}
          </span>
        )}
      </span>
    </div>
  );
}
