/* use-page-end — tells a list that the reader has come to the end of one of its pages: once per visit, when the end has been on screen
   (or passed, down among the footnotes) for a second with the app in view, or when he turns on from its last lines. A page that flies past does not count,
   nor one he only looked at the top of, nor one whose text is not there (still loading, or no signal). */

/** @param {any} col */
const endOf = (col) => col.querySelector('.reading-end') || col.querySelector('.bottom-nav');
/** Is he down at its last lines? A chapter ends with its last verse, whatever notes stand under it. @param {any} col */
function atItsEnd(col) {
  const verses = col.querySelectorAll('.verses-block .verse'), end = verses[verses.length - 1] || endOf(col);
  return !end || end.getBoundingClientRect().bottom <= col.getBoundingClientRect().bottom + col.clientHeight / 4;
}

/**
 * @param {{ at: ReturnType<typeof import('../../utils/reading-list.js').readingOf>, id: string, column: { current: any }, still: { current: { id: string, ms: number } } }} p
 *   still: the page that had been at rest when the strip last began to move, and for how long
 * @returns {(from: any, forward: boolean) => void} called as a page is turned away from
 */
export function usePageEnd({ at, id, column, still }) {
  const visit = React.useRef({ id: '', said: false });
  const list = at.inList && at.list.onEnd ? at.list : null;
  const say = () => { if (!visit.current.said && list && at.place) { visit.current.said = true; /** @type {any} */ (list).onEnd(at.place); } };
  const sayRef = React.useRef(say); sayRef.current = say;
  React.useEffect(() => { visit.current = { id, said: false }; }, [id]);
  React.useEffect(() => {
    if (!list || typeof IntersectionObserver !== 'function') return undefined;
    let timer = /** @type {any} */ (0), tries = 0; let there = false;
    const look = () => { clearTimeout(timer); if (there && document.visibilityState === 'visible') timer = setTimeout(() => sayRef.current(), Math.max(1000, leastLook(column.current))); };
    let io = /** @type {IntersectionObserver | null} */ (null);
    // The first page a reader opens may still wait for its text file: its end is looked for until it is there (two minutes at most).
    const watch = () => {
      const col = column.current;
      const end = col ? endOf(col) : null;
      if (!end) { if (tries++ < 30) timer = setTimeout(watch, Math.min(5000, 250 * tries)); return; }
      // On the screen or above it: a reader already down among the footnotes has passed it.
      io = new IntersectionObserver((es) => { there = es[es.length - 1].isIntersecting; look(); }, { root: col, rootMargin: '1000000px 0px 0px 0px' });
      io.observe(end);
      document.addEventListener('visibilitychange', look);
    };
    watch();
    return () => { clearTimeout(timer); if (io) io.disconnect(); document.removeEventListener('visibilitychange', look); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one watch per page of a list
  }, [id, !!list]);
  return (from, forward) => {
    const col = column.current;
    if (!list || still.current.ms < leastLook(col)) return;
    if (col && col.querySelector('.route-fallback')) return;
    if (list && forward && from.id === visit.current.id && still.current.id === from.id && still.current.ms > 400 && (!col || atItsEnd(col))) sayRef.current();
  };
}

/** How long a page has to be looked at before its end counts, in ms. One that stands whole on the screen shows its end as it opens:
    the least its words take, as the read tracker has it (600 a minute). Down at the end of a longer one he has come to it. @param {any} col */
function leastLook(col) {
  let words = 0;
  if (col && col.scrollTop <= 8) for (const el of col.querySelectorAll('[data-hl-key]:not(.is-beside *)')) words += (el.textContent.match(/\S+/g) || []).length;
  return words * 100;
}
