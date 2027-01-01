/* The box every screen is drawn in: the top bar, and under it one scrolling column.
   ON A READING PAGE (PageContext, ui/pager/ReaderPager.jsx) it draws the column only: bar, arrows and auto-scroll
   belong to the reader and stand still while pages turn. This page hands its bar over (page.frame). The column listens
   and counts only while it is the page being read.
   DRAWN FOR A TAB'S PICTURE (BgDrawContext, TabStage.jsx): the same boxes at the tab's saved place, and nothing that
   listens, counts or writes a place. */

import { placeTarget, announcePlaced } from '../../utils/scroll-place.js';
import { PageContext } from '../pager/page-context.js';
import { TopBar } from './TopBar.jsx';
import { BgDrawContext } from './bg-draw.js';
import { touring } from '../../hooks/use-tour.js';

/** The document's selected text; '' when nothing is selected or it cannot be read. */
function selectionText() {
  try {
    const s = window.getSelection && window.getSelection();
    return s && !s.isCollapsed ? String(s) : '';
  } catch (_e) { return ''; }
}

/**
 * @param {{ navChildren?: any, children?: any, hideTabsBtn?: boolean, placeKey?: string,
 *   className?: string, root?: boolean, navEnd?: any,
 *   utility?: { title: string, heroTitle?: string, onBack?: () => void, backLabel?: string, actions?: any[], menu?: any, lead?: any, field?: any, titleId?: string } }} props
 *   className: more classes on .screen-layout (the Answers screens' ans-wide / ans-ts2).
 *   placeKey: what is on this page, for the read tracker: a change starts its count over.
 *   root: one of the three tab roots (Read, Listen, Library; the layout pass 2026-11-10): no resume dot and no ⋯ menu
 *   (its items live in the Library and Settings); `navEnd` is drawn after Tabs instead (the Settings gear, RootNav.jsx).
 *   utility: the utility bar (U rule 11, RootNav.jsx utilityNav): Back, the title, at most two actions, Tabs, and the
 *   screen's own ⋯ (`menu`) only when it has one. No resume dot, no gear slot, no app-wide ⋯ menu. `navChildren` is
 *   ignored in this mode.
 */
export function ScreenLayout({ navChildren, children, hideTabsBtn, placeKey = '', className = '', root = false, navEnd = null, utility = null }) {
  const page = React.useContext(PageContext);
  const bgDraw = React.useContext(BgDrawContext);
  /** Not what the reader is looking at: a page beside the one being read, or a tab being drawn for its picture. */
  const idle = page ? !page.active : !!bgDraw;
  const scrollRef = React.useRef(/** @type {any} */ (null));
  const navRef = React.useRef(/** @type {any} */ (null));

  // __scrollEl is a `let` of index.html, NOT a property of window: assigned by its bare name. In a layout effect, not
  // by the ref: on a turn the same column becomes the one being read, and App's scroll memory must find it named
  // already.
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    if (idle || !el) return undefined;
    // @ts-expect-error -- generated-globals const-vs-let mismatch
    __scrollEl = el;
    // @ts-expect-error -- the same binding
    return () => { if (__scrollEl === el) __scrollEl = null; };
  }, [idle]);

  // For a tab's picture: the tab's saved place, by the live restore's own rule (utils/scroll-place.js).
  const restore = bgDraw ? bgDraw.restore : null;
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!bgDraw || !el) return;
    const y = placeTarget(el, restore).y;
    if (Math.abs(el.scrollTop - y) >= 1) el.scrollTop = y;
    announcePlaced(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the saved record is rebuilt each render; its fields decide
  }, [!!bgDraw, restore && restore.anchorKey, restore && restore.anchorOff, restore && restore.y]);

  /* Works only while a reading page holds __onReadingComplete. A letter the tour shows isn't being read. */
  useReadTracker(scrollRef, idle || touring(), placeKey);

  const notchRef = React.useRef(/** @type {any} */ (null));
  /* The mark at the side that shows how far down the page is, which he can turn off. The body's class (use-settings) is
     watched, so its observer and its 500 ms timer exist only while it is on, and this screen needs no settings prop.
     */
  const [notchOn, setNotchOn] = React.useState(
    () => typeof document !== 'undefined' && !!document.body && document.body.classList.contains('scroll-notch')
  );
  React.useEffect(() => {
    if (typeof MutationObserver === 'undefined' || !document.body) return undefined;
    const read = () => setNotchOn(document.body.classList.contains('scroll-notch'));
    read();   // the class may have been set between mount and effect
    const mo = new MutationObserver(read);
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  // On a reading page the mark is there before the page slides in, and moves only when its height does.
  React.useLayoutEffect(() => {
    const marker = notchRef.current, el = scrollRef.current;
    if (!marker || !el) return undefined;
    const update = () => {
      const end = notchOn && el.scrollHeight > el.clientHeight ? el.querySelector('.reading-end') : null;
      if (!end) { marker.style.opacity = '0'; return; }
      const box = el.getBoundingClientRect(), from = page ? box.top : 0;
      const at = (end.getBoundingClientRect().top - box.top + el.scrollTop) / el.scrollHeight;
      marker.style.top = (box.top - from + at * box.height) + 'px';
      marker.style.opacity = '0.5';
    };
    update();
    if (!notchOn || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a layout is a reading page or it is not, for life; placeKey says its words changed
  }, [notchOn, placeKey]);

  // A finger that ends a scroll on a footnote or a mark must not open it. More than 8 px, and more down than sideways,
  // is a scroll. The page's own touchend listeners sit on the elements and run before any bubbling one, so this listens
  // in the capture phase: it stops the touchend, and then the one click Android still sends.
  React.useEffect(() => {
    if (idle) return;
    const el = scrollRef.current;
    if (!el) return;
    let startX = 0, startY = 0, startScrollTop = 0, startTime = 0, didScroll = false, didSwipeX = false;
    let startSel = '';
    let suppressFn = null, suppressTid = null;

    const cleanupSuppress = () => {
      if (suppressFn) { document.removeEventListener('click', suppressFn, true); suppressFn = null; }
      if (suppressTid !== null) { clearTimeout(suppressTid); suppressTid = null; }
      window.__scrollLiftPending = false;
    };

    const INTERACTIVE_SEL = 'button, a, .fn-ref, .inline-scrip-ref, .letter-link-ref, '
      + '.tap-ref, .verse-link-icon, .inline-link-icon, .hl-note-icon';

    const onStart = (e) => {
      if (!e.touches || !e.touches[0]) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startScrollTop = el.scrollTop;
      startTime = performance.now();
      startSel = selectionText();
      didScroll = false;
      didSwipeX = false;
      cleanupSuppress();
    };
    const onMove = (e) => {
      if (didScroll || didSwipeX || !e.touches || !e.touches[0]) return;
      const dy = Math.abs(e.touches[0].clientY - startY);
      const dx = Math.abs(e.touches[0].clientX - startX);
      // The first direction counts (as the pager's decideAxis: sideways must lead by 1.3). Sideways is the pager's:
      // stopping that touchend would freeze the page in the middle of a turn.
      if (dy > 8 && dy > dx) didScroll = true;
      else if (dx > 8 && dx > dy * 1.3) didSwipeX = true;
    };
    const onEndCapture = (e) => {
      // No tap: the finger moved, the column scrolled, or a long press selected words. A slow, still press that
      // selected nothing IS one:
      // older hands press slowly.
      const scrolled = didScroll || el.scrollTop !== startScrollTop;
      const selNow = (performance.now() - startTime) > 300 ? selectionText() : '';
      const heldToSelect = !!selNow && selNow !== startSel;
      if (!scrolled && !heldToSelect) { didScroll = false; didSwipeX = false; return; }
      const wasSwipeX = didSwipeX;   // a horizontal pager swipe owns this lift
      didScroll = false;
      didSwipeX = false;
      cleanupSuppress();
      // Signal __nativeTapAnnotation (highlight marks on Android) to skip this lift.
      window.__scrollLiftPending = true;
      // Never for a sideways swipe: stopped here, the pager's own end() on this element wouldn't run.
      if (!wasSwipeX && e.target && e.target.closest && e.target.closest(INTERACTIVE_SEL)) {
        e.stopPropagation();
      }
      // Only a click INSIDE this column is eaten. The listener is on the document, so without this it swallowed the
      // next tap on the bar after a scroll.
      suppressFn = (ev) => {
        if (el.contains(ev.target)) { ev.stopPropagation(); ev.preventDefault(); }
        cleanupSuppress();
      };
      document.addEventListener('click', suppressFn, true);
      suppressTid = setTimeout(cleanupSuppress, 300);
    };

    el.addEventListener('touchstart', onStart, { capture: true, passive: true });
    el.addEventListener('touchmove', onMove, { capture: true, passive: true });
    el.addEventListener('touchend', onEndCapture, { capture: true });
    return () => {
      el.removeEventListener('touchstart', onStart, true);
      el.removeEventListener('touchmove', onMove, true);
      el.removeEventListener('touchend', onEndCapture, true);
      cleanupSuppress();
    };
  }, [idle]);


  // The line under the bar once the column has scrolled: on a reading page the page's own, which slides with it, else
  // the bar's. Its class also brings in an Answers topic's title.
  const edgeRef = React.useRef(/** @type {any} */ (null));
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || bgDraw) return undefined;
    const targets = () => [edgeRef.current, idle ? null : page ? page.bar() : navRef.current].filter(Boolean);
    const sync = () => { const on = el.scrollTop > 2; for (const t of targets()) t.classList.toggle('is-scrolled', on); };
    // Put at its place, a page has its line at once; the fade is for the reader's own scrolling. `vot:placed` comes
    // right after the write.
    const placed = () => { for (const t of targets()) t.style.transition = 'none'; sync(); for (const t of targets()) { void t.offsetWidth; t.style.transition = ''; } };
    placed();
    el.addEventListener('scroll', sync, { passive: true });
    el.addEventListener('vot:placed', placed);
    return () => { el.removeEventListener('scroll', sync); el.removeEventListener('vot:placed', placed); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- page is read through its stable bar()
  }, [idle, !!page, !!bgDraw]);

  // A reading page's bar is drawn by the reader around the pages.
  const bar = { navChildren, utility, root, hideTabsBtn, navEnd, className };
  React.useLayoutEffect(() => { if (page) page.frame(bar); });

  if (page) {
    const col = (
      <>
        <div className="screen-scroll" ref={scrollRef} role={idle ? undefined : 'main'}>{children}</div>
        <div className="page-edge" ref={edgeRef} />
        <div className="scroll-notch-marker" ref={notchRef} />
      </>
    );
    return className ? <div className={'page-col ' + className}>{col}</div> : col;
  }

  // The document's single <main>.
  const col = <main className="screen-scroll" ref={scrollRef}>{children}</main>;
  return (
    <div className={className ? 'screen-layout ' + className : 'screen-layout'}>
      <TopBar {...bar} navRef={navRef} />
      {col}
      <div className="scroll-notch-marker" ref={notchRef} />
    </div>
  );
}
