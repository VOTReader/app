/* ═══════════════════════════════════════════════════════════════════════
   NoteCard: what opens when a number or a reference is tapped
   ═══════════════════════════════════════════════════════════════════════
   One card for every note the app has: a letter's and a study's footnotes,
   a Bible reference in a letter, an entry, an Answers topic or the Matthew
   study. (Until 2026-12-22 four sheets drew these, each its own way, over
   a blurred page.) The list at a page's end opens its notes in place, from
   the same parts (NoteParts.jsx).

     3  John 14:15-17  NKJV                      ×
     ¹⁵“If you love Me, keep My commandments. …
     ─────────────────────────────────────────────
       Read chapter      Compare     Scripture Web

   The head says what it is, the words come next in the reading face, and
   what can be done with them is one quiet row that stays at the card's foot
   while long words scroll above it. A cite of several passages lists each
   under its own name, which opens its chapter. A note about a letter names
   the letter, and quotes the passage its link points at.

   The page behind is neither dimmed nor stopped; how the two live together
   (the lit number, the glide, putting it away) is hooks/use-note-place.js.
   It floats on <body>, not in the page: the strip the pages turn on moves
   by transform, and a fixed box inside it would move along.
   ═══════════════════════════════════════════════════════════════════════ */

import { inertAttr } from '../../utils/inert-attr.js';
import { useNotePlace, bringToMiddle, rowOfNote } from '../../hooks/use-note-place.js';
import { FOCUSABLE_SELECTOR, isShown } from '../../utils/focus-return.js';
import { useDragToClose } from './SheetHandle.jsx';
import { useNoteParts, NoteAct, NoteCompare } from './NoteParts.jsx';
import { RefName } from './RefName.jsx';
import { UiIcon } from './UiIcon.jsx';

/** As long as the card takes to slide away (.note-card's transition), its words stay on it. */
const LEAVE_MS = 320;

/**
 * @typedef {{ num?: string | number | null, ref?: string, from?: 'list', site?: { version?: string, siteUrl?: string } | null }} NoteItem
 *   num: a footnote of this page; ref: a Bible reference; from: "In the text", in the list at the page's end;
 *   site: the edition the site's own link opens (Answers)
 */

/**
 * @param {{ cur: NoteItem, fn: any, lookup: (ref: string) => string | null, drag: any, onClose: () => void,
 *   onInAppLink?: ((link: any) => void) | null, onGoToRef?: ((endpoint: any) => void) | null }} props
 */
function NoteContent({ cur, fn, lookup, drag, onClose, onInAppLink, onGoToRef }) {
  // a reference inside a note's words opens here, over the note, with the way back in the number's place
  const [inner, setInner] = React.useState('');
  useModalRegistry({ id: 'note-card-inner', dismiss: () => setInner(''), active: !!inner });
  const bodyRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const note = useNoteParts({ fn, ref: inner || (fn ? '' : cur.ref), lookup, onRef: (ref) => show(ref), onLeave: onClose, onInAppLink, onGoToRef });
  const show = (/** @type {string} */ ref) => {
    setInner(ref); note.closePanel();
    const body = bodyRef.current;
    if (!body) return;
    body.scrollTop = 0;
    /** @type {HTMLElement} */ (body.parentElement).focus({ preventScroll: true });   // what was tapped is gone with the words it stood in
  };
  // what "Compare" opens may start under the fold of a long verse
  const compareRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useEffect(() => {
    const body = bodyRef.current;
    const list = compareRef.current;
    if (note.panel === 'compare' && body && list) body.scrollTo({ top: list.offsetTop - body.offsetTop - 8, behavior: 'smooth' });
  }, [note.panel]);
  // Words longer than the card are a stop of their own, for the arrow keys: Safari's Tab went past them.
  React.useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    if (body.scrollHeight > body.clientHeight + 1) body.tabIndex = 0;
    else body.removeAttribute('tabindex');
  });
  const title = note.count ? note.count + ' passages' : note.title;
  const acts = cur.from === 'list' && !inner
    ? [...note.acts, <NoteAct key="back" icon="to-foot" label="Back to the list" onClick={() => { onClose(); bringToMiddle(rowOfNote(cur.num)); }} />] : note.acts;

  return (
    <>
      <div className="note-card-head" {...drag}>
        {inner ? <button type="button" className="note-card-back" onClick={() => show('')} aria-label={cur.num != null ? 'Back to footnote ' + cur.num : 'Back'}><UiIcon name="back" /></button>
          : cur.num != null ? <span className="note-card-num" aria-hidden="true">{cur.num}</span> : null}
        <div className={title ? 'note-card-title' : 'note-card-title is-plain'} role="heading" aria-level={2}>
          <RefName name={title || 'Footnote'} />{note.tag ? <>{' '}<span className="note-card-tag">{note.tag}</span></> : null}
        </div>
        <button type="button" className="note-card-x" onClick={onClose} aria-label="Close"><UiIcon name="x" /></button>
      </div>
      <div className="note-card-body" ref={bodyRef} {...drag}>
        {note.words}
        {note.extra}
        {cur.site && cur.site.version && cur.site.siteUrl ? (
          <p className="note-card-line"><a className="note-card-link" href={cur.site.siteUrl} target="_blank" rel="noopener noreferrer">{'The website links to the ' + cur.site.version}</a></p>
        ) : null}
        <div ref={compareRef}><NoteCompare note={note} /></div>
      </div>
      {acts.length ? <div className="note-card-foot">{note.picks}<div className="note-acts">{acts}</div></div> : null}
    </>
  );
}

/**
 * @param {{ id: string, item: NoteItem | null, footnotes?: Record<string, any> | null, lookup: (ref: string) => string | null, onClose: () => void,
 *   onInAppLink?: ((link: any) => void) | null, onGoToRef?: ((endpoint: any) => void) | null }} props
 *   id: its name in the modal registry (Escape, Android Back); item: what to show, null when shut
 */
export function NoteCard({ id, item, footnotes = null, lookup, onClose, onInAppLink = null, onGoToRef = null }) {
  /** @param {NoteItem | null} i */
  const noteOf = (i) => (i && i.num != null && footnotes ? footnotes[i.num] || null : null);
  const open = !!item && !!(noteOf(item) || item.ref);   // a number whose note is missing opens nothing
  const rail = useRailMode();
  const cardRef = useFocusTrap(open, { modal: false });   // the page stays live: focus only comes back from it
  useModalRegistry({ id, dismiss: onClose, active: open });
  useNotePlace({ item, cardRef, rail, onClose });
  /** What had focus when the card opened: the number. The card stands after the page, at the end of the document, so Tab
   *  past its last button left the app and Shift+Tab before its first went to the page's end; both go to the number. */
  const fromRef = React.useRef(/** @type {HTMLElement | null} */ (null));
  const stopsOf = (/** @type {HTMLElement} */ card) => /** @type {HTMLElement[]} */ ([...card.querySelectorAll(FOCUSABLE_SELECTOR)]).filter((el) => isShown(el, card));
  const onTab = (/** @type {any} */ e) => {
    const card = cardRef.current;
    const from = fromRef.current;
    if (e.key !== 'Tab' || !card || !from || !from.isConnected) return;
    const stops = stopsOf(card);
    const on = document.activeElement;
    if (e.shiftKey ? on !== stops[0] && on !== card : on !== stops[stops.length - 1]) return;
    if (e.shiftKey) e.preventDefault();   // back on the number itself; Tab goes on from it, to what follows it in the text
    from.focus({ preventScroll: !e.shiftKey });
  };
  // Beside the page it is not entered as it opens: Tab from the number goes in.
  React.useEffect(() => {
    if (!open || !rail) return undefined;
    const into = (/** @type {KeyboardEvent} */ e) => {
      const first = e.key === 'Tab' && !e.shiftKey && e.target === fromRef.current && cardRef.current && stopsOf(cardRef.current)[0];
      if (first) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', into);
    return () => document.removeEventListener('keydown', into);
  }, [open, rail, cardRef]);
  const [shown, setShown] = React.useState(item);
  const seq = React.useRef(0);
  if (item && item !== shown) { seq.current += 1; setShown(item); }
  React.useEffect(() => {
    // beside the page the reader's keys stay with the page; the card is announced (aria-live), not entered
    if (item) {
      const on = document.activeElement;
      if (on instanceof HTMLElement && on !== document.body && !(cardRef.current && cardRef.current.contains(on))) fromRef.current = on;
      if (cardRef.current && !rail) cardRef.current.focus({ preventScroll: true });
      return undefined;
    }
    const t = setTimeout(() => setShown(null), LEAVE_MS);
    return () => clearTimeout(t);
  }, [item, rail, cardRef]);

  // Drawn down by its head, or by its words where they do not scroll, it goes.
  const { onPointerDown, onPointerMove, onPointerUp, onPointerCancel } = useDragToClose(onClose, () => cardRef.current);
  const drag = rail ? {} : {
    onPointerDown: (/** @type {any} */ e) => {
      const on = e.currentTarget;
      if (e.target.closest('button, a, [role="link"]')) return;
      if (on.className === 'note-card-body' && (e.pointerType === 'mouse' || on.scrollHeight > on.clientHeight + 1)) return;
      onPointerDown(e);
    },
    onPointerMove, onPointerUp, onPointerCancel,
  };

  const cur = item || shown;
  const fn = noteOf(cur);
  const words = cur && (fn || cur.ref) ? cur : null;
  if (!words && !rail) return null;   // the rail's box stays: a live region has to be there before its words are
  return ReactDOM.createPortal(
    <div className={`note-card${open ? ' open' : ''}${rail ? ' rail' : ''}`} ref={cardRef} tabIndex={-1} onKeyDown={onTab} role={rail ? 'complementary' : 'dialog'} aria-live={rail ? 'polite' : undefined}
      aria-hidden={!open} {...inertAttr(!open)} aria-label={!words ? 'Footnote' : words.num != null ? 'Footnote ' + words.num : words.ref}>
      {words ? <NoteContent key={seq.current} cur={words} fn={fn} lookup={lookup} drag={drag} onClose={onClose} onInAppLink={onInAppLink} onGoToRef={onGoToRef} /> : null}
    </div>,
    document.body
  );
}
