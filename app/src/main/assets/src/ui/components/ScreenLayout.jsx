/* ═══════════════════════════════════════════════════════════════════════
   ScreenLayout — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The box every screen is drawn in: the top bar, and under it one scrolling column.

   ON A READING PAGE (PageContext, ui/pager/ReaderPager.jsx) it draws the column only. The bar, the arrows and the autoscroll
   belong to the reader and stand still while the pages turn; this page hands its bar over (page.frame) and the reader draws
   the one of the page being read. The column does its own work (the scroll element, the read tracker, the taps) while it is
   the page being read, and none of it while it stands beside.
   DRAWN FOR A TAB'S PICTURE (BgDrawContext, TabStage.jsx; a reading page in ui/pager/reader-frame.jsx's ReaderStill): the same
   boxes, at the tab's saved place, and nothing that listens, counts or writes a scroll place.
   ═══════════════════════════════════════════════════════════════════════ */

import { placeTarget, announcePlaced } from '../../utils/scroll-place.js';
import { PageContext } from '../pager/page-context.js';
import { TopBar } from './TopBar.jsx';
import { BgDrawContext } from './bg-draw.js';

/** The document's selected text; '' when nothing is selected or it cannot be read. */
function selectionText() {
  try {
    const s = window.getSelection && window.getSelection();
    return s && !s.isCollapsed ? String(s) : '';
  } catch (_e) { return ''; }
}

/**
 * @param {{ navChildren?: any, children?: any, hideTabsBtn?: boolean, trackScroll?: boolean, placeKey?: string, landmarks?: boolean,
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
export function ScreenLayout({ navChildren, children, hideTabsBtn, trackScroll = true, placeKey = '', landmarks = true, className = '', root = false, navEnd = null, utility = null }) {
  const page = React.useContext(PageContext);
  const bgDraw = React.useContext(BgDrawContext);
  /** Not what the reader is looking at: a page beside the one being read, or a tab being drawn for its picture. */
  const idle = page ? !page.active : !!bgDraw;
  const scrollRef = React.useRef(/** @type {any} */ (null));
  const navRef = React.useRef(/** @type {any} */ (null));

  // __scrollEl is a mutable `let` GLOBAL declared in index.html, read by use-scroll-memory: the column of
  // the screen on show. It is a lexical global, NOT a window property, so it must be assigned by bare name. trackScroll
  // gates it: an OVERLAY that reuses ScreenLayout while a real screen is still mounted underneath passes
  // false, or it would take __scrollEl on open and null it as it closes. A layout effect, not the ref: on a page turn the same
  // column becomes the one being read, and App's scroll memory (a parent's layout effect) must find it already named.
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!trackScroll || idle || !el) return undefined;
    // @ts-expect-error -- generated-globals const-vs-let mismatch
    __scrollEl = el;
    // @ts-expect-error -- the same binding
    return () => { if (__scrollEl === el) __scrollEl = null; };
  }, [trackScroll, idle]);

  // A tab drawn for its picture stands at the tab's saved place, by the rule the live restore uses (utils/scroll-place.js).
  const restore = bgDraw ? bgDraw.restore : null;
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!bgDraw || !el) return;
    const y = placeTarget(el, restore).y;
    if (Math.abs(el.scrollTop - y) >= 1) el.scrollTop = y;
    announcePlaced(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the saved record is rebuilt each render; its fields decide
  }, [!!bgDraw, restore && restore.anchorKey, restore && restore.anchorOff, restore && restore.y]);

  /* Mark-as-read detection (hooks/use-read-tracker.js): it arms itself only while a reading view holds the
     __onReadingComplete bridge, so it is a per-500ms property check on every other screen. */
  useReadTracker(scrollRef, idle, placeKey);

  const notchRef = React.useRef(/** @type {any} */ (null));
  /* C2-C [C4]: the scroll-notch marker is an OPT-IN reading aid
     (Settings → Reading, mirrored onto `body.scroll-notch` by use-settings).
     Its machinery below — a ResizeObserver plus a 500 ms re-attach interval —
     used to be built unconditionally on every screen for every reader: the
     interval fired twice a second forever and update() bailed on the body
     class at its first line, so a reader with the notch OFF (the default) paid
     a 2 Hz timer to do nothing, on every screen, for the life of the app.

     The class is now WATCHED instead of polled. A MutationObserver on <body>'s
     class attribute is event-driven — zero cost while idle, one callback when
     use-settings toggles its dozen classes — and gates the effect below so the
     interval only exists while the notch is actually on. Watching the class
     rather than taking a settings prop keeps ScreenLayout free of the settings
     object it has never needed (it is rendered by all 59 screens). */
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
  // On a reading page the mark is the page's own and there before it slides in; it moves only when the page's height does.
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

  // Suppress accidental taps that fire when a scrolling finger lifts on an
  // interactive element (footnote marker, highlight, icon, etc.). When the
  // finger moves >8 px vertically (and more vertically than horizontally, so
  // horizontal swipes aren't mistaken) we know it was a scroll, not a tap.
  // The renderer attaches native `touchend` listeners directly on elements
  // (dom-bookmarks, dom-links, annotation-engine) — those fire BEFORE any
  // bubble-phase listener on this container. So we use capture-phase on all
  // three events: capture fires top-down, reaching us BEFORE the element's
  // own handlers. On a scroll-end over an interactive element we stopPropagation
  // to block the native touchend handlers, then add a one-shot capture-phase
  // click suppressor to eat the synthesised click Android WebView also fires.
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
      + '.tap-ref, .inline-bookmark-icon, .verse-link-icon, .inline-link-icon, .hl-note-icon';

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
      // Lock the first axis intent (mirrors the pager's decideAxis: horizontal
      // must dominate ×1.3). A horizontal lock means the pager owns this gesture,
      // so onEndCapture must NOT stopPropagation the touchend — that would kill
      // the pager's same-element bubble end() and freeze the page mid-swipe with
      // no snap (the Matthew "holds part-way" bug, where dense study-note buttons
      // make almost every swipe start on an interactive target).
      if (dy > 8 && dy > dx) didScroll = true;
      else if (dx > 8 && dx > dy * 1.3) didSwipeX = true;
    };
    const onEndCapture = (e) => {
      // Suppress scroll-lifts (finger moved) and holds that selected words (a
      // long-press began a selection). Either means the gesture was not a tap —
      // clicking whatever you landed on would be accidental. Small WebView scrolls
      // below the 8px touchmove delta are caught by the scrollTop change check.
      // A slow, still press that selected nothing IS a tap: a bare 300 ms cap ate
      // every such press on every control inside a screen, and older hands press
      // slowly (v08-01). A selection already there when the finger went down
      // does not count.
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
      // Block the renderer's own touchend handler on the interactive target the
      // finger lifted over (an accidental ref/note open after a non-tap lift) —
      // but NEVER for a horizontal pager swipe: this is a capture-phase listener
      // on .screen-scroll, so stopPropagation here also cancels the pager's
      // same-element bubble end(), freezing the page mid-swipe. The pager cancels
      // its own accidental tap (preventDefault on the horizontal touchmove), and
      // the document-level click suppressor below still eats any synthesised click.
      if (!wasSwipeX && e.target && e.target.closest && e.target.closest(INTERACTIVE_SEL)) {
        e.stopPropagation();
      }
      // Only eat the ACCIDENTAL click on the reading content the finger lifted
      // over — i.e. a click whose target is inside this scroll container. A
      // deliberate tap on chrome OUTSIDE the scroll area (the Tabs button and
      // every other .top-nav control, FABs, the selection toolbar) must pass
      // through, even when it lands within 300 ms of a scroll. The suppressor
      // is document-wide on purpose (it must out-race the renderer's own
      // element-level touchend handlers, which run before any bubble listener),
      // so without this target scope it silently swallowed the next tap on ANY
      // nav button after a scroll — the "Tabs button lights up but does
      // nothing" bug. We still clean up unconditionally so the one-shot window
      // closes whether or not this particular click was suppressed.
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


  // The line under the top bar once the column has scrolled (the UI pass, U §3). On a reading page it is the page's own and
  // slides with it; on any other screen it is the bar's. The class on the bar also brings in an Answers topic's title.
  const edgeRef = React.useRef(/** @type {any} */ (null));
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || bgDraw) return undefined;
    const targets = () => [edgeRef.current, idle ? null : page ? page.bar() : navRef.current].filter(Boolean);
    const sync = () => { const on = el.scrollTop > 2; for (const t of targets()) t.classList.toggle('is-scrolled', on); };
    // A page put at its place (a restore) has the line it will have in that frame, with no fade; the fade is for the
    // reader's own scrolling. The restorers announce `vot:placed` right after their scrollTop write.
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

  // THE ONE LANDMARK. This `.screen-scroll` is the document's single <main>: it wraps every screen's content, so no screen
  // has to remember one. `landmarks={false}`: a layout drawn OVER the live screen inside a dialog keeps
  // the same boxes and classes but no <nav>/<main>: the live screen's are the document's.
  const Main = landmarks ? 'main' : 'div';
  const col = <Main className="screen-scroll" ref={scrollRef}>{children}</Main>;
  return (
    <div className={className ? 'screen-layout ' + className : 'screen-layout'}>
      <TopBar {...bar} landmarks={landmarks} navRef={navRef} />
      {col}
      <div className="scroll-notch-marker" ref={notchRef} />
    </div>
  );
}
