/* ═══════════════════════════════════════════════════════════════════════
   page-menu — a screen's own items at the top of the ⋯ menu (id-datasafe 122)
   ═══════════════════════════════════════════════════════════════════════

   The journal viewer carried its own ⋮ (Edit / Pin / Delete) beside the top
   bar's ⋯: two overflow glyphs side by side. Its bar shows Edit, and the
   rest goes to the ⋯ menu through here. MoreMenu reads the
   list as it opens (as it reads the page's website link), so a screen only
   says what it offers while it is mounted.

   More than one part of a screen can offer at once (WA6: an Answers topic
   opened from Search has "Find in this topic" and its own "Share as a card"),
   so the slot holds a list of lists, one per offerer, and the menu shows them
   all, always in the same order (FIRST), whichever part of a page mounted
   first.

   The lists live on globalThis: MoreMenu is in bundle-d and the screens in
   other bundles, and each bundle carries its own copy of this file. *   icon: 'find', or a UiIcon name
 */

/**
 * @typedef {{ key: string, label: string, sub?: string, icon?: string, danger?: boolean, dialog?: boolean, onSelect: () => void }} PageMenuItem
 *   sub: what it is set to now, small under the label · dialog: it opens a sheet
 */

/** What stands first on every page, and what stands last; the rest between them, as they mounted. */
const FIRST = ['find-in-unit', 'journal'], LAST = ['answers-card'];
const rank = (/** @type {PageMenuItem} */ it) => (FIRST.includes(it.key) ? FIRST.indexOf(it.key) - FIRST.length : LAST.includes(it.key) ? 1 : 0);

/** The items the screen on view offers, or null. @returns {PageMenuItem[] | null} */
export function pageMenu() {
  const lists = /** @type {any} */ (globalThis).__votPageMenu;
  if (!Array.isArray(lists)) return null;
  const items = /** @type {PageMenuItem[]} */ ([].concat(...lists.filter(Array.isArray))).sort((a, b) => rank(a) - rank(b));
  return items.length ? items : null;
}

/** Offer `items` in the ⋯ menu while the caller is mounted (null offers nothing).
 *  @param {PageMenuItem[] | null} items */
export function usePageMenu(items) {
  // One list from mount to unmount: a row whose words change ("Bookmark" to "Bookmark options") stays where it stood.
  const mine = React.useRef(/** @type {PageMenuItem[]} */ ([]));
  React.useEffect(() => { mine.current.splice(0, mine.current.length, ...(items || [])); }, [items]);
  React.useEffect(() => {
    const g = /** @type {any} */ (globalThis), list = mine.current;
    if (!Array.isArray(g.__votPageMenu)) g.__votPageMenu = [];
    const lists = g.__votPageMenu;
    lists.push(list);
    return () => { const i = lists.indexOf(list); if (i >= 0) lists.splice(i, 1); };
  }, []);
}
