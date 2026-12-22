/* ═══════════════════════════════════════════════════════════════════════
   FootnoteListSection: the footnotes, at the end of the page
   ═══════════════════════════════════════════════════════════════════════

     FOOTNOTES                                  ⌄ Expand all

     1   Isaiah 13:11                                      ⌄
         “I will punish the world for its evil, and the
         wicked for their iniquity; I will halt the …

   Folded, a note is its number, its name and its first lines. A tap opens
   it where it stands: the whole of its words, what can be done with them
   (the same row as on the card a number opens, NoteParts.jsx) and the way
   to its number in the text. A tap on its name folds it again; its words
   are for reading and copying. What the reader opened stays open while the
   app runs, so coming Back from a passage finds the list, and the page's
   length, as they were left. Printed, every note is whole.
   ═══════════════════════════════════════════════════════════════════════ */

import { prefersReducedMotion } from '../../utils/reduced-motion.js';
import { numberInText } from '../../hooks/use-note-place.js';
import { useNoteParts, NoteAct, NoteCompare } from './NoteParts.jsx';
import { RefName } from './RefName.jsx';
import { UiIcon } from './UiIcon.jsx';

/** The notes left open on each page. @type {Map<string, Set<string>>} */
const LEFT_OPEN = new Map();
/** @type {Set<string>} */
const NONE = new Set();
const UNFOLD = { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' };

/**
 * @typedef {{ lookup: (ref: string) => string | null, onRef: (ref: string) => void, onSeeInText: (num: string) => void,
 *   onInAppLink?: ((link: any) => void) | null, onGoToRef?: ((endpoint: any) => void) | null }} Doors
 */

/** A folded note that would hide three lines or more is cut to its first ones; one that is nearly all there stands whole.
 *  Only the page can say which: its width, the reader's font and text size. @param {Element[]} words */
function cutLong(words) {
  words.forEach((w) => w.removeAttribute('data-long'));
  words.filter((w) => w.scrollHeight > w.clientHeight + 1).forEach((w) => w.setAttribute('data-long', ''));
}

/** @param {{ num: string, fn: any, open: boolean, onToggle: (num: string) => void } & Doors} props */
function ListNote({ num, fn, open, onToggle, lookup, onRef, onSeeInText, onInAppLink, onGoToRef }) {
  const note = useNoteParts({ fn, open, lookup, onRef, onInAppLink, onGoToRef });
  const rowRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const wordsRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  /** How tall the row and its words were under the tap that is changing them. */
  const fromRef = React.useRef(/** @type {[number, number] | null} */ (null));

  const onClick = (/** @type {any} */ e) => {
    const t = /** @type {Element} */ (e.target);
    if (open && !t.closest('.footnote-list-head')) return;
    const s = document.getSelection();   // a mouse that has just selected a verse here is copying it
    if (s && !s.isCollapsed && !t.closest('button')) return;
    if (rowRef.current && wordsRef.current) fromRef.current = [rowRef.current.offsetHeight, wordsRef.current.offsetHeight];
    onToggle(num);
  };
  React.useLayoutEffect(() => {
    const row = rowRef.current;
    const words = wordsRef.current;
    const from = fromRef.current;
    fromRef.current = null;
    if (words && from && !open) cutLong([words]);
    if (!row || !words || !from || prefersReducedMotion() || typeof row.animate !== 'function') return;
    row.animate([{ height: from[0] + 'px' }, { height: row.offsetHeight + 'px' }], UNFOLD);
    words.animate([{ maxHeight: from[1] + 'px' }, { maxHeight: words.offsetHeight + 'px' }], UNFOLD);
  }, [open]);

  const acts = open && numberInText(num)
    ? [...note.acts, <NoteAct key="text" icon="to-top" label="In the text" name="See it in the text" onClick={() => onSeeInText(num)} />] : note.acts;
  return (
    <div ref={rowRef} data-fn-row={num} data-open={open ? '' : undefined} className={'footnote-list-item' + (note.title ? '' : ' is-plain')} onClick={onClick}>
      <div className="footnote-list-head">
        <span className="footnote-list-num" aria-hidden="true">{num}</span>
        {note.title ? <span className="footnote-list-name"><RefName name={note.title} />{note.tag && note.tag !== 'NKJV' ? <>{' '}<span className="note-card-tag">{note.tag}</span></> : null}</span> : null}
        <button type="button" className="footnote-list-fold" aria-expanded={open} aria-label={'Footnote ' + num + (note.title ? ', ' + note.title : '')}><UiIcon name="down" size="sm" /></button>
      </div>
      <div ref={wordsRef} className="footnote-list-words">{note.words}</div>
      {open ? <div className="footnote-list-more">{note.extra}<NoteCompare note={note} />{note.picks}{acts.length ? <div className="note-acts">{acts}</div> : null}</div> : null}
    </div>
  );
}

/** @param {{ page: string, footnotes: Record<string, any> } & Doors} props  page: the letter's or study's id */
export function FootnoteListSection({ page, footnotes, ...doors }) {
  const nums = Object.keys(footnotes);
  const [open, setOpen] = React.useState(() => LEFT_OPEN.get(page) || NONE);
  const leave = (/** @type {Set<string>} */ next) => { LEFT_OPEN.set(page, next); setOpen(next); };
  const toggle = (/** @type {string} */ num) => { const next = new Set(open); if (!next.delete(num)) next.add(num); leave(next); };
  const all = nums.every((n) => open.has(n));

  const listRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver !== 'function') return undefined;
    const measure = () => cutLong([...list.querySelectorAll('.footnote-list-item:not([data-open]) > .footnote-list-words')]);
    measure();   // before it is painted
    const wide = new ResizeObserver(measure);
    wide.observe(/** @type {Element} */ (list.firstElementChild));   // the heading: as wide as the list, and none of this changes its height
    return () => wide.disconnect();
  }, [open]);

  if (!nums.length) return null;
  return (
    <div className="footnote-list" ref={listRef}>
      <div className="footnote-list-top">
        <div className="footnote-list-header" role="heading" aria-level={2}>{nums.length > 1 ? 'Footnotes' : 'Footnote'}</div>
        {nums.length > 1 ? (
          <button type="button" className="footnote-list-all" aria-label={all ? 'Collapse all footnotes' : 'Expand all footnotes'} onClick={() => leave(all ? NONE : new Set(nums))}>
            <UiIcon name={all ? 'up' : 'down'} size="sm" />{all ? 'Collapse all' : 'Expand all'}
          </button>
        ) : null}
      </div>
      <div className="footnote-list-card">
        {nums.map((num) => <ListNote key={num} num={num} fn={footnotes[num]} open={open.has(num)} onToggle={toggle} {...doors} />)}
      </div>
    </div>
  );
}
