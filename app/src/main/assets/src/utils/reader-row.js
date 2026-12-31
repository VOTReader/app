import { scrollBehavior } from './reduced-motion.js';
import { keepView, viewOf } from './tab-view.js';

/* A contents list opens on the reader's own row. The row comes to the middle of the screen on the way in, unless it
   already stands there whole: then the page keeps still, title and all. (Volume One opened 15 px down, its first line cut
   by the bar, to centre a row that was in plain sight; 2026-12-22.)
   It comes while it is news: in a list the tab did not show last, or that he has gone up from since (tab-view.js, viewsOver), and in one he
   has read on in since. A list he comes back to stands where he left it (use-scroll-memory.js): the row came every time, and
   Search and Back from among the last chapters of Genesis landed on chapter 3 (2026-12-27). There a part of the row on the
   screen is enough: tapped half under the bar, it came to the middle, and the list with it. */

/** @param {Element} row @param {Element} scroller @param {boolean} [part] whether a part of it will do */
export function stands(row, scroller, part) {
  const r = row.getBoundingClientRect();
  const s = scroller.getBoundingClientRect();
  // the padding at the foot is the room the tab bar and the mini player lie over
  const foot = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
  return r.height > 0 && (part ? r.bottom : r.top) >= s.top && (part ? r.top : r.bottom) <= s.bottom - foot;
}

/**
 * @param {Element | null | undefined} page the contents page
 * @param {ScrollBehavior} [behavior]
 * @param {boolean} [part] a part of the row on the screen is enough
 */
export function showReadersRow(page, behavior = scrollBehavior(), part = false) {
  const row = page && page.querySelector('.sty-row[aria-current="true"]');
  if (!row || !row.scrollIntoView) return;
  const scroller = row.closest('.screen-scroll');
  if (scroller && stands(row, scroller, part)) return;
  row.scrollIntoView({ block: 'center', behavior });
}

/**
 * @param {{ current: Element | null }} page the contents page
 * @param {string} list whose contents @param {any} row the item the reader is in
 * @param {{ glide?: boolean, drawn?: boolean }} [how] glide: he sees the page go there; else it opens there;
 *   drawn: off screen, for its tab's card
 */
export function useReadersRow(page, list, row, { glide = false, drawn = false } = {}) {
  React.useEffect(() => {
    const last = viewOf('contents'), back = !!last && last.list === list;
    if (drawn || (back && last.row === row)) return undefined;
    const show = (/** @type {ScrollBehavior} */ behavior) => { showReadersRow(page.current, behavior, back); keepView('contents', { list, row }); };
    /** @type {any} */ let timer = 0;
    // Not while the place he left the list at is being put back: one of the two undid the other, by the browser.
    const open = () => { if (document.body.classList.contains('scroll-restoring')) timer = setTimeout(open, 40); else show('instant'); };
    if (glide) timer = setTimeout(show, 120); else open();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on the way in only
  }, []);
}
