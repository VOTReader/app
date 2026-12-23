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
   are for reading and copying. What the reader opened stays open in its tab,
   over a reload too, so coming Back from a passage finds the list, and the
   page's length, as they were left; a place in the list is kept by its note
   (data-place, utils/scroll-place.js). Printed, every note is whole.
   ═══════════════════════════════════════════════════════════════════════ */

import { prefersReducedMotion } from '../../utils/reduced-motion.js';
import { numberInText } from '../../hooks/use-note-place.js';
import { useNoteParts, NoteAct, NoteCompare } from './NoteParts.jsx';
import { viewOf, keepView } from '../../utils/tab-view.js';
import { BgDrawContext } from './bg-draw.js';
import { RefName } from './RefName.jsx';
import { UiIcon } from './UiIcon.jsx';

/** The notes left open on each page, among the tab's views (utils/tab-view.js): { [page]: [number, ...] }, the last pages only. */
const LEFT_OPEN = 'footnotes';
const PAGES = 12;
/** @type {Set<string>} */
const NONE = new Set();
/** @param {Record<string, any> | null | undefined} pages @param {string} page @returns {Set<string>} */
const openOn = (pages, page) => (pages && Array.isArray(pages[page]) ? new Set(pages[page]) : NONE);
/** @param {string} page @param {Set<string>} open */
function keepOpen(page, open) {
  const pages = Object.entries(viewOf(LEFT_OPEN) || {}).filter(([p]) => p !== page).slice(1 - PAGES);
  if (open.size) pages.push([page, [...open]]);
  keepView(LEFT_OPEN, pages.length ? Object.fromEntries(pages) : null);
}
const UNFOLD = { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' };

/**
 * @typedef {{ lookup: (ref: string) => string | null, onRef: (ref: string) => void, onSeeInText: (num: string) => void,
 *   onInAppLink?: ((link: any) => void) | null, onGoToRef?: ((endpoint: any) => void) | null }} Doors
 */

/** A folded note that would hide three lines or more is cut to its first ones; one that is nearly all there stands
 *  whole. Only the page can say which: its width, the reader's font and text size. @param {Element} list */
function cutLong(list) {
  const words = [...list.querySelectorAll('.footnote-list-item:not([data-open]) > .footnote-list-words')];
  words.forEach((w) => w.removeAttribute('data-long'));
  words.filter((w) => w.scrollHeight > w.clientHeight + 1).forEach((w) => w.setAttribute('data-long', ''));
}

/** @param {{ num: string, fn: any, open: boolean, onToggle: (num: string, row: HTMLElement) => void } & Doors} props */
function ListNote({ num, fn, open, onToggle, lookup, onRef, onSeeInText, onInAppLink, onGoToRef }) {
  const note = useNoteParts({ fn, open, lookup, onRef, onInAppLink, onGoToRef });
  const onClick = (/** @type {any} */ e) => {
    const t = /** @type {Element} */ (e.target);
    if (open && !t.closest('.footnote-list-head')) return;
    const s = document.getSelection();   // a mouse that has just selected a verse here is copying it
    if (s && !s.isCollapsed && !t.closest('button')) return;
    onToggle(num, e.currentTarget);
  };

  const acts = open && numberInText(num)
    ? [...note.acts, <NoteAct key="text" icon="to-top" label="In the text" name="See it in the text" onClick={() => onSeeInText(num)} />] : note.acts;
  return (
    <div data-fn-row={num} data-place={'footnote ' + num} data-open={open ? '' : undefined} className={'footnote-list-item' + (note.title ? '' : ' is-plain')} onClick={onClick}>
      <div className="footnote-list-head">
        <span className="footnote-list-num" aria-hidden="true">{num}</span>
        {note.title ? <span className="footnote-list-name" aria-hidden="true"><RefName name={note.title} />{note.tag && note.tag !== 'NKJV' ? <>{' '}<span className="note-card-tag">{note.tag}</span></> : null}</span> : null}
        <button type="button" className="footnote-list-fold" aria-expanded={open} aria-label={'Footnote ' + num + (note.title ? ', ' + note.title : '') + (note.title && note.tag && note.tag !== 'NKJV' ? ', ' + note.tag : '')}><UiIcon name="down" size="sm" /></button>
      </div>
      <div className="footnote-list-words"><div>{note.words}</div></div>
      {open ? <div className="footnote-list-more">{note.extra}<NoteCompare note={note} />{note.picks}{acts.length ? <div className="note-acts">{acts}</div> : null}</div> : null}
    </div>
  );
}

/** @param {{ page: string, footnotes: Record<string, any> } & Doors} props  page: the letter's or study's id */
export function FootnoteListSection({ page, footnotes, ...doors }) {
  const nums = Object.keys(footnotes);
  const drawn = /** @type {any} */ (React.useContext(BgDrawContext));   // another tab's page, drawn for its picture
  const [open, setOpen] = React.useState(() => openOn(drawn ? (drawn.views || {})[LEFT_OPEN] : viewOf(LEFT_OPEN), page));
  const leave = (/** @type {Set<string>} */ next) => { keepOpen(page, next); setOpen(next); };
  const all = nums.every((n) => open.has(n));
  /** The row a tap is changing, and how tall it and its words were. */
  const tappedRef = React.useRef(/** @type {{ row: HTMLElement, words: HTMLElement, from: [number, number] } | null} */ (null));
  const toggle = (/** @type {string} */ num, /** @type {HTMLElement} */ row) => {
    const words = /** @type {HTMLElement} */ (row.querySelector('.footnote-list-words'));
    tappedRef.current = { row, words, from: [row.offsetHeight, words.offsetHeight] };
    const next = new Set(open);
    if (!next.delete(num)) next.add(num);
    leave(next);
  };

  const listRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  /** The motion under way: it holds a row to its own heights, so nothing is measured through it. */
  const movingRef = React.useRef(/** @type {Animation[]} */ ([]));
  React.useLayoutEffect(() => {
    movingRef.current.forEach((a) => a.cancel());
    movingRef.current = [];
    if (listRef.current) cutLong(listRef.current);
    const tapped = tappedRef.current;
    tappedRef.current = null;
    if (!tapped || prefersReducedMotion() || typeof tapped.row.animate !== 'function') return;
    const { row, words, from } = tapped;
    const to = [row.offsetHeight, words.offsetHeight];
    movingRef.current = [
      row.animate([{ height: from[0] + 'px' }, { height: to[0] + 'px' }], UNFOLD),
      words.animate([{ maxHeight: from[1] + 'px' }, { maxHeight: to[1] + 'px' }], UNFOLD),
    ];
  }, [open]);
  React.useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver !== 'function') return undefined;
    // The words inside the cut, which it does not resize: they do when the page turns, the text size or the font changes, or
    // a late font or corpus lands.
    const sized = new ResizeObserver(() => { if (!movingRef.current.some((a) => a.playState === 'running')) cutLong(list); });
    list.querySelectorAll('.footnote-list-words > div').forEach((w) => sized.observe(w));
    return () => sized.disconnect();
  }, []);

  if (!nums.length) return null;
  return (
    <div className="footnote-list" ref={listRef}>
      <div className="footnote-list-top">
        <div className="footnote-list-header" role="heading" aria-level={2}>{nums.length > 1 ? 'Footnotes' : 'Footnote'}</div>
        {nums.length > 1 ? (
          <button type="button" className="ui-link footnote-list-all" aria-label={all ? 'Collapse all footnotes' : 'Expand all footnotes'} onClick={() => leave(all ? NONE : new Set(nums))}>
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
