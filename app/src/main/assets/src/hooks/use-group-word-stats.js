/* useGroupWordStats — words read / words total per progress section, counted when the page is idle.
   Moved out of MyProgressScreen (product-5, audit 11-23) so Settings' Reading progress table fills its bars by
   the same rule (fillPct in utils/progress-stats.js). The first pass tokenizes the whole library, so it waits for
   idle and the bars upgrade in place; until then it returns null and fillPct falls back to items.

   groupWordStats and onIdle are free globals (bundle-d fills the window slots), as in the screens that call this;
   with either missing the hook returns null for good.

   @param {Array<{ id: string, genres: Array<{ books: Array<{ id: string, total: number }> }> }>} groups
   @param {Record<string, any> | null | undefined} readItems
   @returns {Record<string, { wordsRead: number, wordsTotal: number }> | null} */
export function useGroupWordStats(groups, readItems) {
  const [wordStats, setWordStats] = React.useState(/** @type {any} */ (null));
  // `groups` is rebuilt every render on Progress, so its identity would re-tokenize every time: key on its shape
  // (which books, how many items each), which changes only when a lazy corpus adds sources or items.
  const shape = groups
    .flatMap((g) => g.genres.flatMap((genre) => genre.books.map((b) => `${b.id}:${b.total}`)))
    .join('|');
  const groupsRef = React.useRef(groups);
  groupsRef.current = groups;
  React.useEffect(() => {
    const gs = groupsRef.current;
    if (gs.length === 0 || typeof groupWordStats !== 'function' || typeof onIdle !== 'function') return undefined;
    let cancelled = false;
    const compute = () => {
      /** @type {Record<string, { wordsRead: number, wordsTotal: number }>} */
      const out = {};
      for (const g of gs) { out[g.id] = groupWordStats(readItems, g); }
      if (!cancelled) setWordStats(out);
    };
    // onIdle, not a bare requestIdleCallback: WebKit has never shipped that API, so every iOS reader takes the
    // timer path. onIdle closes over which branch it took, so its stop always cancels the right one.
    const stop = onIdle(compute, { timeout: 3000, fallbackDelay: 50 });
    return () => {
      cancelled = true;
      stop();
    };
    // readItems identity changes on every mark; shape changes when a lazy corpus lands.
  }, [shape, readItems]);
  return wordStats;
}
