import { scrollBehavior } from './reduced-motion.js';

/* A contents list opens on the reader's own row. The row comes to the middle of the screen on the way in, unless it
   already stands there whole: then the page keeps still, title and all. (Volume One opened 15 px down, its first line cut
   by the bar, to centre a row that was in plain sight; 2026-12-22.) */

/** @param {Element} row @param {Element} scroller */
export function standsWhole(row, scroller) {
  const r = row.getBoundingClientRect();
  const s = scroller.getBoundingClientRect();
  // the padding at the foot is the room the tab bar and the mini player lie over
  const foot = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
  return r.height > 0 && r.top >= s.top && r.bottom <= s.bottom - foot;
}

/**
 * @param {Element | null | undefined} page the contents page
 * @param {ScrollBehavior} [behavior]
 */
export function showReadersRow(page, behavior = scrollBehavior()) {
  const row = page && page.querySelector('.sty-row[aria-current="true"]');
  if (!row || !row.scrollIntoView) return;
  const scroller = row.closest('.screen-scroll');
  if (scroller && standsWhole(row, scroller)) return;
  row.scrollIntoView({ block: 'center', behavior });
}
