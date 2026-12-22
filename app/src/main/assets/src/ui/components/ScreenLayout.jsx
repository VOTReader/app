/* ═══════════════════════════════════════════════════════════════════════
   ScreenLayout — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { usePagerGesture, paintAnnotations } from '../../hooks/use-pager-gesture.js';
import { PagerPeek } from './pager-preview.jsx';
import { onIdle } from '../../utils/on-idle.js';
import { placeTarget, announcePlaced } from '../../utils/scroll-place.js';
import { ResumeReadingNavBtn } from './ResumeReadingNavBtn.jsx';
import { MoreMenuBtn } from './MoreMenu.jsx';
import { NavGearHost } from './NavButtons.jsx';
import { AutoScrollControl } from './AutoScrollControl.jsx';
import { utilityNav } from './RootNav.jsx';
import { BgDrawContext } from './bg-draw.js';

/** The document's selected text; '' when nothing is selected or it cannot be read. */
function selectionText() {
  try {
    const s = window.getSelection && window.getSelection();
    return s && !s.isCollapsed ? String(s) : '';
  } catch (_e) { return ''; }
}

// Put the inert peek at its page's saved place before it paints, by the SAME rule the live restore uses
// (utils/scroll-place.js placeTarget), so a swipe lands where the turn then restores to. The peek's reading blocks are
// content-visibility: visible, so heights are REAL and the anchor position is right at once.
function applySavedScrollToEl(el, saved) {
  if (!el) return;
  // A peek's box is kept from one neighbour to the next, so no saved place means the top, not "leave it be".
  const y = placeTarget(el, saved).y;
  if (Math.abs(el.scrollTop - y) >= 1) el.scrollTop = y;
  announcePlaced(el);
}

// TABS4: when the swipe neighbours are drawn. 'idle' (the app): after the page they hang from has painted and the
// main thread is idle, or at once when a finger comes down first. 'eager' (the page's own render) and 'off' (none,
// swiping turns no page) exist only to measure first paint: tools/perf-first-paint.mjs sets window.__votPeeks.
const PEEKS_MODE = typeof window !== 'undefined' && (window.__votPeeks === 'off' || window.__votPeeks === 'eager') ? window.__votPeeks : 'idle';
const _descKind = (d) => (d ? d.kind + ':' + (d.kind === 'boundary' ? d.title : '') : '');

/**
 * @param {{ navChildren?: any, children?: any, hideTabsBtn?: boolean, trackScroll?: boolean, pager?: any,
 *   stickyNav?: boolean, inert?: boolean, restoreScroll?: any, scrollKey?: string, placeKey?: string, landmarks?: boolean,
 *   className?: string, root?: boolean, navEnd?: any,
 *   utility?: { title: string, heroTitle?: string, onBack?: () => void, backLabel?: string, actions?: any[], menu?: any, lead?: any, titleId?: string } }} props
 *   className: more classes on .screen-layout (the Answers screens' ans-wide / ans-ts2).
 *   root: one of the three tab roots (Read, Listen, Library; the layout pass 2026-11-10): no resume dot and no ⋯ menu
 *   (its items live in the Library and Settings); `navEnd` is drawn after Tabs instead (the Settings gear, RootNav.jsx).
 *   utility: the utility bar (U rule 11, RootNav.jsx utilityNav): Back, the title, at most two actions, Tabs, and the
 *   screen's own ⋯ (`menu`) only when it has one. No resume dot, no gear slot, no app-wide ⋯ menu. `navChildren` is
 *   ignored in this mode.
 */
export function ScreenLayout({ navChildren, children, hideTabsBtn, trackScroll = true, pager, stickyNav, inert: inertProp = false, restoreScroll: restoreProp = null, scrollKey = '', placeKey = '', landmarks = true, className = '', root = false, navEnd = null, utility = null }) {
  // A tab drawn off screen for its card (TabStage.jsx) is inert like a swipe neighbour, at its saved place.
  const bgDraw = React.useContext(BgDrawContext);
  const inert = inertProp || !!bgDraw;
  const restoreScroll = restoreProp || (bgDraw ? bgDraw.restore : null);
  const scrollRef = React.useRef(null);
  const navRef = React.useRef(/** @type {any} */ (null));
  // The slot after Tabs where NavButtons draws the Settings gear (NavGearHost, NavButtons.jsx).
  const [gearHost, setGearHost] = React.useState(null);
  const gearCtx = React.useMemo(() => ({ host: gearHost }), [gearHost]);
  // `inert`: this ScreenLayout is a THROWAWAY visual clone of a neighbor screen,
  // mounted by the pager (PagerPeek) UNDER the live screen so the finger-follow
  // swipe drags the REAL next/prev page (identical UI, width, wrapping, inline
  // annotation icons) instead of a separate spoof. An inert clone must claim
  // NONE of the app-wide singletons the live screen owns — the global scroll
  // element, the swipe gesture, the reading-progress / scroll-notch effects, the
  // tap-suppressor — or it would fight the live screen for them. Every such path
  // below is gated on !inert; the live screen keeps sole ownership. Visual
  // rendering (incl. the document-wide annotation paint, which keys per-element
  // by data-hl-key so it isolates the two panes) is NOT suppressed — that's what
  // makes the peek arrive already painted, before release.
  const activePager = inert ? null : pager;
  // Neighbor peeks; never when inert (a clone must not build grand-neighbor peeks). TABS4: never in the page's own
  // render. A peek is a whole second screen, and drawing two of them with the page held its first paint up (+26% at
  // 4x CPU, R/build/TABS4.handover.md). Their descriptors are kept in state, built for one page (`at`, its placeKey)
  // from one pager object (`src`): after the page has painted and the thread is idle (a transition, so a page update
  // interrupts it), or at once when a finger comes down first (ensurePeeks). A page re-render hands PagerPeek the same
  // elements, so React skips them; a new pager object (the screen re-rendered) is refreshed at the next idle moment.
  const [peeks, setPeeks] = React.useState({ src: /** @type {any} */ (null), at: /** @type {string|null} */ (null), n: 0, prev: /** @type {any} */ (null), next: /** @type {any} */ (null) });
  const canPeek = !!activePager && typeof activePager.peek === 'function' && PEEKS_MODE !== 'off';
  const eager = canPeek && PEEKS_MODE === 'eager';
  const prevDesc = eager ? activePager.peek('prev') : canPeek && peeks.at === placeKey ? peeks.prev : null;
  const nextDesc = eager ? activePager.peek('next') : canPeek && peeks.at === placeKey ? peeks.next : null;
  // What is on screen, from the last COMMITTED render (a layout effect: the idle draw is a transition, and a render
  // that has not committed must not tell a finger the neighbours are there).
  const live = React.useRef({ key: placeKey, pager: activePager, peeks });
  React.useLayoutEffect(() => { live.current = { key: placeKey, pager: activePager, peeks }; });
  // A finger came down (the pager's touchstart, before any move): the neighbours must be in the DOM and be the ones
  // the drag will ask for (built from this page's pager, and resolved as the pager resolves them now). Drawn in this
  // task, they are there before the first drag frame.
  const ensurePeeks = React.useCallback(() => {
    const c = live.current; const p = c.pager; const pk = c.peeks;
    if (PEEKS_MODE !== 'idle' || !p || typeof p.peek !== 'function') return;
    // Not `pk.src === p`: every reader hands a new pager object on each render, so that test redrew two whole screens
    // inside the touch after any re-render (a recording's tick, a highlight). Neighbours drawn for this page, of the
    // kinds the pager names now, are the ones the drag needs; the idle refresh below brings in what a re-render changed.
    if (pk.at === c.key && pk.src && _descKind(p.peek('prev')) + '|' + _descKind(p.peek('next')) === _descKind(pk.prev) + '|' + _descKind(pk.next)) return;
    const draw = () => setPeeks((s) => ({ src: p, at: c.key, n: s.n + 1, prev: p.peek('prev'), next: p.peek('next') }));
    const RD = /** @type {any} */ (globalThis).ReactDOM;
    if (RD && typeof RD.flushSync === 'function') RD.flushSync(draw); else draw();
  }, []);
  // Finger-follow page swipe. No-op when `pager` is absent (every non-reading
  // screen) or when inert (a clone never nests its own gesture/peeks). The
  // neighbor peeks are parked at their CSS ±100% defaults; usePagerGesture hands
  // their refs to the controller which drives them imperatively — no React state
  // fires during the swipe.
  const { trackRef, peekPrevRef, peekNextRef } = usePagerGesture(scrollRef, activePager, ensurePeeks);
  const stale = canPeek && !eager && (peeks.at !== placeKey || peeks.src !== activePager);
  // One refresh waits at a time and is not cancelled by a re-render (a screen that re-renders often, as while a
  // recording plays, must not starve it); it reads the page as it stands when it runs.
  const pendingDraw = React.useRef(/** @type {null | (() => void)} */ (null));
  React.useEffect(() => {
    if (!stale || pendingDraw.current) return;
    let cancelIdle = null;
    const draw = () => {
      pendingDraw.current = null;
      React.startTransition(() => setPeeks((s) => {
        const c = live.current; const p = c.pager;
        if (!p || typeof p.peek !== 'function' || (s.at === c.key && s.src === p)) return s;
        return { src: p, at: c.key, n: s.n + 1, prev: p.peek('prev'), next: p.peek('next') };
      }));
    };
    const raf = requestAnimationFrame(() => { cancelIdle = onIdle(draw, { timeout: 1200, fallbackDelay: 0 }); });
    pendingDraw.current = () => { cancelAnimationFrame(raf); if (cancelIdle) cancelIdle(); };
  });
  React.useEffect(() => () => { if (pendingDraw.current) pendingDraw.current(); pendingDraw.current = null; }, []);
  // The annotation pass is document-wide and ran with the page; neighbours drawn after it get it here.
  React.useLayoutEffect(() => {
    if (PEEKS_MODE === 'idle' && peeks.n > 0) paintAnnotations();
  }, [peeks.n]);
  const ref = React.useCallback((el) => {
    // __scrollEl is a mutable `let` GLOBAL declared in index.html (line ~515),
    // read by use-scroll-memory. It is a lexical global, NOT a
    // window property, so it must be assigned by bare name (window.__scrollEl
    // would be a different binding the readers never see). The auto-generated
    // globals.d.ts declares every global `const`, so this legitimate
    // reassignment trips a false TS2588 — suppress just this line.
    //
    // trackScroll gates this: ONLY the primary screen container (the one in the
    // ROUTES slot) is the scroll-memory target. An OVERLAY that reuses
    // ScreenLayout for its chrome while a real screen is still mounted
    // underneath passes trackScroll={false} — otherwise it
    // hijacks __scrollEl on open and, worse, NULLS it on unmount (the screen
    // underneath never re-registers its ref), silently killing scroll recording
    // on that screen until the next navigation. Default true: every real screen.
    if (trackScroll && !inert) {
      // @ts-expect-error -- generated-globals const-vs-let mismatch (see above)
      __scrollEl = el;
    }
    scrollRef.current = el;
  }, [trackScroll, inert]);

  const notchRef = React.useRef(null);
  // The inert peek's scroll container (only used when inert). A layout effect
  // restores the neighbor's saved scroll onto it BEFORE paint, so the peek is
  // already at the right offset while it slides in.
  const inertScrollRef = React.useRef(null);
  React.useLayoutEffect(() => {
    if (!inert) return;
    applySavedScrollToEl(inertScrollRef.current, restoreScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- depend on the saved record's primitive fields (not its object identity, which is rebuilt each render) so this re-applies only when the target offset actually changes.
  }, [inert, scrollKey, restoreScroll && restoreScroll.anchorKey, restoreScroll && restoreScroll.anchorOff, restoreScroll && restoreScroll.y]);

  /* Mark-as-read detection (2026-08-03): the old trigger here fired
     __onReadingComplete at scroll ≥90% toward the sentinel — no time
     vector (a flick marked a letter read), no coverage for content that
     fits the viewport (no scroll event ever fired), and it was
     accidentally gated on showProgress. Replaced by useReadTracker
     (hooks/use-read-tracker.js): segment coverage + visibility-honest
     dwell + content-scaled required time, independent of the progress
     bar. The hook self-arms only while a reading view holds the
     __onReadingComplete bridge, so it is a per-500ms property check on
     every other screen. */
  useReadTracker(scrollRef, inert, placeKey);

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
    if (inert || typeof MutationObserver === 'undefined' || !document.body) return undefined;
    const read = () => setNotchOn(document.body.classList.contains('scroll-notch'));
    read();   // the class may have been set between mount and effect
    const mo = new MutationObserver(read);
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, [inert]);

  React.useEffect(() => {
    if (inert) return;
    const marker = notchRef.current;
    if (!marker) return;
    if (!notchOn) { marker.style.opacity = '0'; return; }
    const update = () => {
      const el = __scrollEl;
      if (!el) {
        marker.style.opacity = '0';
        return;
      }
      const sentinel = el.querySelector('.reading-end');
      if (!sentinel || el.scrollHeight <= el.clientHeight) {
        marker.style.opacity = '0';
        return;
      }
      const scrollRect = el.getBoundingClientRect();
      const sentinelOffset = sentinel.getBoundingClientRect().top - scrollRect.top + el.scrollTop;
      const pct = sentinelOffset / el.scrollHeight;
      marker.style.top = (scrollRect.top + pct * scrollRect.height) + 'px';
      marker.style.opacity = '0.5';
    };
    update();
    const ro = new ResizeObserver(update);
    if (__scrollEl) ro.observe(__scrollEl);
    const poll = setInterval(() => {
      if (__scrollEl) { ro.observe(__scrollEl); update(); }
    }, 500);
    return () => { ro.disconnect(); clearInterval(poll); };
  }, [inert, notchOn]);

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
    if (inert) return;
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
  }, [inert]);

  // The top bar's hairline (the UI pass, U §3): none at rest, one once the page has scrolled. A passive listener that
  // touches the class only when the state flips, so a scroll costs one property read per event.
  React.useEffect(() => {
    if (inert) return undefined;
    const el = scrollRef.current;
    const nav = navRef.current;
    if (!el || !nav) return undefined;
    let on = false;
    const sync = () => {
      const next = el.scrollTop > 2;
      if (next !== on) { on = next; nav.classList.toggle('is-scrolled', on); }
    };
    // TABS3: a page put at its place (a page turn, a restore) has the line it will have in that frame, with no fade;
    // the fade is for the reader's own scrolling. The restorers announce `vot:placed` right after their scrollTop write.
    const placed = () => {
      if ((el.scrollTop > 2) === on) return;
      nav.style.transition = 'none';
      sync();
      void nav.offsetWidth;
      nav.style.transition = '';
    };
    placed();
    el.addEventListener('scroll', sync, { passive: true });
    el.addEventListener('vot:placed', placed);
    return () => { el.removeEventListener('scroll', sync); el.removeEventListener('vot:placed', placed); };
  }, [inert]);

  // Inert clone (a pager peek): render ONLY the scrollable content, in a
  // container whose box model is byte-identical to the live `.screen-scroll`
  // (same overflow/scrollbar-gutter → same content width → same text wrapping).
  // No top-nav (the live nav stays fixed and identical), no sticky nav, no
  // pager-viewport (a clone never nests its own peeks), no scroll-notch marker.
  // The `.pager-peek` parent (PagerPeek) is position:absolute with a fixed
  // height, so height:100% sizes this without a flex parent.
  if (inert && !bgDraw) {
    // data-scroll-key: the pager re-places the peek from it as a drag begins (pager-preview placePeek).
    return <div className="screen-scroll" style={{ height: '100%' }} ref={inertScrollRef} data-scroll-key={scrollKey || undefined}>{children}</div>;
  }

  // THE ONE LANDMARK. This live `.screen-scroll` is the document's single
  // <main>: it wraps every screen's content, so no screen has to remember one
  // (before this, only LetterView and WtlbEntryView carried a <main> and a
  // fresh install's first paint — the About screen — had none at all, which is
  // what Lighthouse's landmark-one-main was reporting). The inert peek branch
  // above stays a <div>: a swipe preview is aria-hidden + inert, and a second
  // main element is exactly the duplicate the audit fails on next.
  //
  // `landmarks={false}`: a layout drawn OVER the live screen inside a dialog keeps the same boxes and classes but no <nav>/<main> — the
  // live screen's are the document's, and a second pair is axe's
  // landmark-no-duplicate-main / landmark-unique. No CSS selects the elements.
  const Nav = landmarks ? 'nav' : 'div';
  const Main = landmarks ? 'main' : 'div';
  const bar = (
      <NavGearHost.Provider value={root || utility ? null : gearCtx}>
        {utility ? (
          <Nav className="top-nav top-nav-utility" ref={navRef}>
            {utilityNav(utility)}
            {hideTabsBtn ? null : <TabsNavBtn />}
            {utility.menu || null}
          </Nav>
        ) : (
          <Nav className={root ? 'top-nav top-nav-root' : 'top-nav'} ref={navRef}>
            {navChildren}
            {root ? null : <ResumeReadingNavBtn />}
            {hideTabsBtn ? null : <TabsNavBtn />}
            {root ? navEnd : <span className="nav-gear-slot" ref={setGearHost} />}
            {root ? null : <MoreMenuBtn />}
          </Nav>
        )}
      </NavGearHost.Provider>
  );
  // Drawn off screen for a tab's card (TabStage.jsx): the whole frame in the live screen's own boxes, bar and footer
  // included, and the one page. Every listener, timer and singleton above is off (`inert`).
  if (bgDraw) {
    const col = <main className="screen-scroll" ref={inertScrollRef}>{bgDraw.pager ? <div className="pager-track">{children}</div> : children}</main>;
    return <div className={className ? 'screen-layout ' + className : 'screen-layout'}>{bar}{bgDraw.pager ? <div className="pager-viewport">{col}</div> : col}{stickyNav}</div>;
  }
  return (
    <div className={className ? 'screen-layout ' + className : 'screen-layout'}>
      {bar}
      {pager ? (
        <div className="pager-viewport">
          <Main className="screen-scroll" ref={ref}>
            <div className="pager-track" ref={trackRef}>{children}</div>
          </Main>
          {prevDesc && <PagerPeek side="prev" desc={prevDesc} peekRef={peekPrevRef} />}
          {nextDesc && <PagerPeek side="next" desc={nextDesc} peekRef={peekNextRef} />}
        </div>
      ) : (
        <Main className="screen-scroll" ref={ref}>
          {children}
        </Main>
      )}
      {stickyNav}
      {/* The first-run tip "Hold your finger on any line" no longer floats over the text (W2d, mock v2
          r-letter: nothing floats over a reader): it is a row of the reader's More menu (MoreMenu.jsx). */}
      {/* Hands-free reading transport — reading screens only, and never in
          an inert peek (the inert branch returns above). Portals itself to
          <body>, so a swipe-settle transform on .pager-track can't displace
          it; renders null unless the reader enabled it in Settings. */}
      {pager ? <AutoScrollControl scrollRef={scrollRef} pager={pager} placeKey={placeKey} /> : null}
      <div className="scroll-notch-marker" ref={notchRef} />
    </div>
  );
}
