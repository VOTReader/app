/* result-keys — Up and Down walk a page of results from the search box (a keyboard; ov-wide, 2026-12-22).
   The box had the arrows for its suggestions only: past them a reader pressed Tab through the tabs, the order button and the
   links to reach the first result. Down now steps from the box to the first result and on, Up back again to the box. */

/** What is on the way but is no result: a choice about the list, a link inside a sentence, a second button in a card. */
const NOT_ROWS = '[role="tab"], [role="option"], .srch-more-link, .srch-corrected-link, .srch-corrected button, .srch-did-you-mean button,'
  + ' .srch-sort-btn, .srch-scope-chip, .srch-quick-chip, .srch-clear-all, .srch-chip-remove, .srch-direct-listen';

/** @param {HTMLElement | null} root @returns {HTMLButtonElement[]} */
const rowsOf = (root) => (root ? /** @type {HTMLButtonElement[]} */ (Array.from(root.querySelectorAll('button:not([disabled])'))).filter((b) => !b.matches(NOT_ROWS)) : []);

/**
 * Moves the focus one result for an arrow key. From the box, Down is the first result; from the first, Up is the box.
 * @param {{ key: string, target: EventTarget | null, ctrlKey?: boolean, altKey?: boolean, metaKey?: boolean, shiftKey?: boolean }} e
 * @param {HTMLElement | null} root  the results
 * @param {HTMLElement | null} box  the search box
 * @returns {boolean}  the key was used
 */
export function stepResult(e, root, box) {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return false;
  const rows = rowsOf(root), down = e.key === 'ArrowDown';
  const at = e.target === box ? -1 : rows.indexOf(/** @type {any} */ (e.target));
  if (at < 0 && (e.target !== box || !down)) return false;
  const to = down ? rows[at + 1] : at === 0 ? box : rows[at - 1];
  if (!to) return at >= 0;   // past the last one: stay, rather than let the page slide away from it
  to.focus();
  return true;
}
