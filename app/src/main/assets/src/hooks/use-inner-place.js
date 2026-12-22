/* use-inner-place — a place for each page a screen has of its own (bundle-d)

   Settings, About and an open notebook are pages inside one screen, and the app keeps one place for a screen
   (use-scroll-memory.js). So a page opened from low on Settings could begin in its middle, and Back put him wherever the
   page he left had stood, not at the row he had tapped (12-22). Here a page opened starts at its top, and Back finds the
   one under it at its row. The places of the pages under the one on show are kept with the tab (utils/tab-view.js), so
   Back finds them after a reload too. The page on show has the screen's own place, as ever.

   It is the scroll-restore writer of THE SCROLLTOP LEASE (use-autoscroll.js): it writes once, as the page changes. */
import { announcePlaced, captureAnchor, placeTarget } from '../utils/scroll-place.js';
import { keepView, underOf, viewOf } from '../utils/tab-view.js';

const column = () => /** @type {any} */ (typeof __scrollEl === 'undefined' ? null : __scrollEl);

/** @param {string} screen @param {string} page  the page on show; '' the screen's first */
export function useInnerPlace(screen, page) {
  const last = React.useRef({ page, rec: /** @type {any} */ (null) });
  // The page is about to change: where it stands is read while it is still drawn.
  if (last.current.page !== page && !last.current.rec) {
    const el = column();
    last.current.rec = el ? { y: el.scrollTop, ...captureAnchor(el) } : { y: 0 };
  }
  React.useLayoutEffect(() => {
    const { page: from, rec } = last.current;
    if (from === page) return;
    last.current = { page, rec: null };
    const under = viewOf(underOf(screen)) || {}, back = under[page];
    // Back drops what stood over the page; the first page has nothing under it.
    if (!page) keepView(underOf(screen), null);
    else if (back) { const { [page]: _here, ...rest } = under; keepView(underOf(screen), rest); }
    else keepView(underOf(screen), { ...under, [from]: rec });
    const el = column();
    if (!el) return;
    el.scrollTop = back ? placeTarget(el, back).y : 0;
    announcePlaced(el);
  }, [screen, page]);
}
