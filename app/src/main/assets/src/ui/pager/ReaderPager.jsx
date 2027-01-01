/* The reader: one strip of real pages and the bar over it. One instance stays from Genesis 1 to the last page. On the
   strip are the page being read and its neighbours, each the whole screen for its place, drawn by the app's own
   routes; the page that slides in is the one he lands on, the same DOM.
   WHO DECIDES WHAT
   which page is before and after utils/reading-list.js (the reading order, or a plan's day)
   where the strip stands page-engine.js, alone
   which pages are mounted, where page-window.js, kept in state here
   which page this is the tab's fields: a turn tells them (engine.turned); when they change by themselves (a link, Back,
                                     a tab) a new strip starts with that page
   A PAGE BESIDE is mounted in an idle moment, the next one first; a tap or finger that comes sooner mounts it at once.
   Its text is
   fetched two pages ahead.
   WHERE IT OPENS: at its top, unless he was on it in this sitting: then where he left it (told by `at` on the place, as
   Chrome drops a page
   that waits in the background). One read to its end opens at its top, but for the page just turned from.
   THE FOCUS goes along if the page left behind held it: to the new page's heading once the strip rests, or to the words
   in sight. Elsewhere (on an arrow in the margin) it stays, and the new page is said by its name.
   Each page has its own scroller, so its place is where it stands; hooks/use-scroll-memory.js writes places down and
   puts back only what the app opened (`votPlaced` on a column: it stands right already). */

import { RouteSlot } from '../../components/RouteSlot.jsx';
import { onIdle } from '../../utils/on-idle.js';
import { paintAnnotations } from '../../utils/paint-annotations.js';
import { prefersReducedMotion } from '../../utils/reduced-motion.js';
import { placeTarget, atTextEnd, announcePlaced } from '../../utils/scroll-place.js';
import { scrollKeyForTab } from '../../utils/tabs.js';
import { placeKey } from '../../utils/reading-order.js';
import { readingHost, readingOf, stepFrom, turnPatch, pageKey, tabNavOf } from '../../utils/reading-list.js';
import { atItsTop, setPageEngine } from '../../utils/page-turn.js';
import { movedInPlace, focusQuietly, routeHeading, placeOnGlass } from '../../hooks/use-route-focus.js';
import { focusPlace } from '../../utils/focus-return.js';
import { AutoScrollControl } from '../components/AutoScrollControl.jsx';
import { PageContext } from './page-context.js';
import { pageEnds } from './page-ends.js';
import { ReaderFrame, createBars, routeOf } from './reader-frame.jsx';
import { besideDeps, needText, textReady } from './beside.js';
import { createPageEngine } from './page-engine.js';
import { openWindow, follow, pageAt, mounted, turned, trimmed, recounted, newId } from './page-window.js';
import { usePageEnd } from './use-page-end.js';

/** @typedef {import('../../utils/reading-list.js').Page} Page */
/** @typedef {import('./page-window.js').Mounted} Mounted */

/** How long after he was last on a page it is still the same sitting. */
const SITTING = 12 * 60 * 60 * 1000;
/** Where a page the reader comes to opens. @param {any} col @param {any} place its saved one */
function opensAt(col, place) {
  const y = place && Date.now() - place.at < SITTING ? placeTarget(col, place).y : 0;
  return atTextEnd(col, y) ? 0 : y;
}
/** Slots walked before the strip counts from here again. */
const FAR = 40;

const COLUMN = ':scope > .screen-scroll, :scope > .page-col > .screen-scroll';
/** The scrolling column of a mounted page. @param {Element | null | undefined} el @returns {any} */
const columnOf = (el) => (el ? el.querySelector(COLUMN) : null);

const selecting = () => { try { return !!String(window.getSelection() || ''); } catch (_e) { return false; } };
/**
 * Zoomed in, or a finger on something that scrolls sideways itself: no page turn. @param {any} t @param {number} dx
 */
function yields(t, dx) {
  const vv = window.visualViewport;
  if (vv && vv.scale > 1.01) return true;
  for (let n = t && t.nodeType === 3 ? t.parentElement : t; n && n.classList && !n.classList.contains('screen-scroll'); n = n.parentElement) {
    if (n.scrollWidth <= n.clientWidth + 1) continue;
    const o = getComputedStyle(n).overflowX;
    if ((o === 'auto' || o === 'scroll') && (dx < 0 ? n.scrollLeft + n.clientWidth < n.scrollWidth - 1 : n.scrollLeft > 0)) return true;
  }
  return false;
}

/** One page on the strip. Its nodes are its own from the day it is mounted beside the reader to the day it is two pages gone. */
const PageFrame = React.memo(function PageFrame(/** @type {any} */ { m, active, route, ends, bars, barEl, els, saved }) {
  const ref = React.useRef(/** @type {any} */ (null));
  const ctx = React.useMemo(() => ({ active, id: m.id, ends, frame: (/** @type {any} */ p) => bars.set(m.id, p), bar: barEl }), [active, m.id, ends, bars, barEl]);
  React.useLayoutEffect(() => { els.set(m.id, ref.current); return () => { els.delete(m.id); bars.drop(m.id); }; }, [els, bars, m.id]);
  // React 18 does not forward `inert`: set on the node.
  React.useLayoutEffect(() => { const el = ref.current; if (active) el.removeAttribute('inert'); else el.setAttribute('inert', ''); }, [active]);
  // A page beside is put at its place before it can be seen, and again when its height changes.
  const was = React.useRef(false);
  const savedRef = React.useRef(saved); savedRef.current = saved;
  React.useLayoutEffect(() => {
    if (active) { was.current = true; return undefined; }
    const col = columnOf(ref.current);
    if (!col) return undefined;
    const put = () => { const y = was.current ? placeTarget(col, savedRef.current()).y : opensAt(col, savedRef.current()); if (Math.abs(col.scrollTop - y) >= 1) col.scrollTop = y; announcePlaced(col); };
    if (!was.current) { paintAnnotations(); put(); }
    col.votPlaced = true;
    let h = col.scrollHeight;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (col.scrollHeight !== h) { h = col.scrollHeight; put(); } }) : null;
    if (ro) for (const c of col.children) ro.observe(c);
    return () => { if (ro) ro.disconnect(); };
  }, [active, m.id]);
  return (
    <div className={'pager-page' + (active ? ' is-active' : '')} ref={ref} aria-hidden={active ? undefined : true} data-page={m.key}
      style={{ transform: 'translate3d(' + m.slot * 100 + '%,0,0)' }}>
      <PageContext.Provider value={ctx}>
        <ErrorBoundary resetKey={m.id}><RouteSlot route={route} /></ErrorBoundary>
      </PageContext.Provider>
    </div>
  );
});

/**
 * @param {{ tab: any, epoch: string, deps: any, routes: Record<string, () => any>, build: (deps: any) => Record<string, () => any> }} props
 *   tab: the tab on screen; epoch: which tab that is (a switch starts a new strip even onto the same page); deps, routes, build: the app's
 *   route deps, the routes built from them, and buildScreenRoutes, which draws the pages beside from deps turned to their place
 */
export function ReaderPager({ tab, epoch, deps, routes, build }) {
  const at = readingOf(tab);
  const page = /** @type {Page} */ (at.page);
  const key = pageKey(page);
  const [win, setWin] = React.useState(() => openWindow(page, key, epoch));
  let w = win;
  if (w.nav !== key || w.epoch !== epoch) { w = follow(w, page, key, epoch); setWin(w); }
  // The page the app shows. In a quick run of taps the strip is already on its way further (w.at).
  const live = w.pages.reduce((/** @type {Mounted | null} */ b, p) => (p.key === key && (!b || Math.abs(p.slot - w.at) < Math.abs(b.slot - w.at)) ? p : b), null) || w.pages[0];

  const [bars] = React.useState(createBars);
  const [els] = React.useState(() => new Map());
  const strip = React.useRef(/** @type {any} */ (null));
  const view = React.useRef(/** @type {any} */ (null));
  const nav = React.useRef(/** @type {any} */ (null));
  const barEl = React.useCallback(() => nav.current, []);
  /** What is on screen, from the last committed render: the engine reads it between renders. */
  const now = React.useRef({ w, tab, deps, live });
  const liveColumn = React.useMemo(() => ({ get current() { return columnOf(els.get(now.current.live.id)); } }), [els]);

  const savedOf = (/** @type {Page} */ p) => () => {
    const t = now.current.tab;
    const places = t.scrollPositions || {};
    // A page that is not the list's own is a side trip's while one is on (reading-list.js placesUnder).
    return places[scrollKeyForTab({ ...t, ...tabNavOf(p.place), ...(p.list ? { listId: p.list, listAt: placeKey(p.place) } : null) })] || null;
  };
  /** What held the focus on the page a turn left, until the strip is at rest. */
  const held = React.useRef(/** @type {any} */ (null));
  /** Names the page a turn came to, for a voice the focus does not take there. */
  const told = React.useRef(/** @type {any} */ (null));
  const tell = (/** @type {any} */ el, /** @type {boolean} */ aloud) => {
    const h = el && el.querySelector('h1');
    told.current.setAttribute('aria-live', aloud ? 'polite' : 'off');
    told.current.textContent = h ? h.textContent : '';
  };
  const leaving = React.useRef(/** @type {(m: Mounted, forward: boolean) => void} */ (() => {}));
  /** Since when nothing has moved; once something does, which page had been at rest, and for how long. */
  const still = React.useRef({ since: Date.now(), id: '', ms: 0 });

  const [engine] = React.useState(() => {
    const add = (/** @type {number} */ slot, /** @type {Page} */ p, /** @type {boolean} */ atOnce) => {
      const m = { id: newId(), key: pageKey(p), slot, page: p };
      if (atOnce) ReactDOM.flushSync(() => setWin((x) => mounted(x, m))); else React.startTransition(() => setWin((x) => mounted(x, m)));
    };
    /** @type {any} */ let eng = null;
    /** The focus the page left behind held: onto the new page (THE FOCUS, above), or back where it was when the reader came back. */
    const refocus = () => {
      const was = held.current;
      if (!was || !still.current.since || now.current.live.slot !== eng.at()) return;   // still on its way, or the app has not drawn the turn yet
      held.current = null;
      const el = els.get(now.current.live.id), stayed = was === document.body;
      tell(el, stayed);
      const a = document.activeElement; if (stayed || (a && a !== document.body && a.isConnected)) return;   // it has gone elsewhere since
      const at = el && !el.contains(was) && placeOnGlass(el);
      if (at) { focusPlace(at, true); return; }
      const to = el && (el.contains(was) ? was : routeHeading(el));
      if (to && to !== was) to.setAttribute('data-turned', '');   // no ring round the title at every turn (app.css); the next Tab shows its own
      if (to) focusQuietly(to);
    };
    const io = {
      strip: () => strip.current,
      width: () => (strip.current ? strip.current.getBoundingClientRect().width : window.innerWidth),   // the box inside a plan's frame, to the fraction
      instant: prefersReducedMotion, selecting, yields,
      mount(/** @type {number} */ slot) {
        if (pageAt(now.current.w, slot)) return true;
        const from = pageAt(now.current.w, eng.at());
        const to = from ? stepFrom(from.page, slot > eng.at() ? 'next' : 'prev') : null;
        if (!to) return false;
        add(slot, to, true);
        return !!pageAt(now.current.w, slot);
      },
      turned(/** @type {number} */ slot, /** @type {boolean} */ carry) {
        const to = pageAt(now.current.w, slot); const host = readingHost(); const from = now.current.live;
        if (!to || !host) return;
        leaving.current(from, slot > from.slot);
        // The page left goes inert: the focus lets go of it first, and lands on the new page at rest.
        const el = els.get(from.id); const f = /** @type {any} */ (document.activeElement);
        if (el && f && el.contains(f)) { held.current = f; f.blur(); } else if (!held.current) held.current = document.body;
        // The reader moves on in place: no entry for the browser's Back, no page opened for the focus.
        if (typeof suppressNextHistoryPush === 'function') suppressNextHistoryPush();
        movedInPlace();
        setWin((x) => turned(x, slot, to.key));
        host.patch((/** @type {any} */ t) => {
          const p = turnPatch(t, to.page, carry);
          const col = columnOf(els.get(to.id));
          return col && col.scrollTop > 0 ? p : atItsTop(t, p);
        });
      },
      rested(/** @type {number} */ slot) {
        if (Math.abs(slot) >= FAR) ReactDOM.flushSync(() => setWin((x) => recounted(trimmed(x))));
        else React.startTransition(() => setWin(trimmed));
      },
      moving(/** @type {boolean} */ on) {
        const s = still.current;
        if (on && s.since) still.current = { since: 0, id: now.current.live.id, ms: Date.now() - s.since };
        else if (!on) still.current = { since: Date.now(), id: '', ms: 0 };
        if (view.current) view.current.classList.toggle('is-moving', on);
        if (!on) refocus();
      },
    };
    eng = createPageEngine(io);
    return Object.assign(eng, { add, refocus });
  });

  // A new strip (or a new count) stands at 0 in the frame it is drawn.
  const strips = React.useRef(w);
  React.useLayoutEffect(() => {
    now.current = { w, tab, deps, live };
    const was = strips.current; strips.current = w;
    if (was.open !== w.open) { engine.reset(); tell(null, false); } else if (was.count !== w.count) engine.recount();
    engine.refocus();
  });
  // What a render sets of its own state is forgotten once a transition that waited through it is drawn. So the page the
  // app went to is said
  // again here; with nothing waiting this does nothing.
  const went = React.useRef(w);
  React.useLayoutEffect(() => {
    const was = went.current; went.current = w;
    if (was.open !== w.open) setWin(w); else if (was.nav !== w.nav) setWin((x) => (x.open !== w.open || x.nav === key ? x : follow(x, page, key, epoch)));
  }, [w, page, key, epoch]);

  React.useLayoutEffect(() => {
    const v = view.current; const o = { passive: true };
    setPageEngine(engine);
    v.addEventListener('touchstart', engine.start, o);
    v.addEventListener('touchmove', engine.move, { passive: false });
    // The end at the document's capture phase, which nothing on the way can swallow (e4d0be8).
    document.addEventListener('touchend', engine.end, { passive: true, capture: true });
    document.addEventListener('touchcancel', engine.cancel, { passive: true, capture: true });
    let width = v.getBoundingClientRect().width;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { const x = v.getBoundingClientRect().width; if (x !== width) { width = x; engine.resized(); } }) : null;
    if (ro) ro.observe(v);
    return () => {
      setPageEngine(null);
      v.removeEventListener('touchstart', engine.start); v.removeEventListener('touchmove', engine.move);
      document.removeEventListener('touchend', engine.end, { capture: true }); document.removeEventListener('touchcancel', engine.cancel, { capture: true });
      if (ro) ro.disconnect();
      engine.dispose();
    };
  }, [engine]);

  // The pages beside, one at a time while nothing moves; their text two pages ahead.
  React.useEffect(() => {
    const here = pageAt(w, w.at) || live;
    const next = stepFrom(here.page, 'next'), prev = stepFrom(here.page, 'prev');
    const after = next && stepFrom(next, 'next');
    for (const p of [next, after, prev]) if (p) needText(p.place, deps);
    const missing = /** @type {[number, Page | null][]} */ ([[w.at + 1, next], [w.at - 1, prev]]).find(([slot, p]) => p && textReady(p.place) && (pageAt(w, slot) || { key: '' }).key !== pageKey(p));
    if (!missing) return undefined;
    return onIdle(() => { engine.add(missing[0], /** @type {Page} */ (missing[1]), false); }, { timeout: 1200, fallbackDelay: 0 });
  }, [w, deps, engine, live]);

  // They are drawn from the app as it stood at the last quiet moment: a render of the page being read never waits for them.
  const [fresh, setFresh] = React.useState({ deps, tab });
  const waiting = React.useRef(false);
  React.useEffect(() => {
    if (fresh.deps === deps || waiting.current) return;
    waiting.current = true;
    onIdle(() => { waiting.current = false; React.startTransition(() => setFresh({ deps: now.current.deps, tab: now.current.tab })); }, { timeout: 1500, fallbackDelay: 0 });
  }, [deps, fresh]);
  const beside = React.useMemo(() => {
    const made = new Map();
    return (/** @type {Page} */ p) => {
      const k = pageKey(p);
      // What it does: nothing beside the reader, the app's own once it is the page being read (beside.js).
      const act = (/** @type {string} */ name) => (/** @type {any[]} */ ...args) => (now.current.live.key === k ? now.current.deps[name](...args) : undefined);
      if (!made.has(k)) made.set(k, { route: routeOf(p, false, () => build(besideDeps(fresh.deps, fresh.tab, p, act))), ends: pageEnds(p), saved: savedOf(p) });
      return made.get(k);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- build is a module function; savedOf and act read refs
  }, [fresh]);

  // Left behind, a page keeps its look until the neighbours are next drawn: it is still on the glass.
  const left = React.useRef(new Map());
  const ends = pageEnds(live.page);
  const reading = { route: routeOf(live.page, true, () => routes), ends, saved: savedOf(live.page) };
  React.useLayoutEffect(() => { left.current.set(live.id, { fresh, look: reading }); for (const id of left.current.keys()) if (!w.pages.some((p) => p.id === id)) left.current.delete(id); });
  const lookOf = (/** @type {Mounted} */ m) => { const l = left.current.get(m.id); return l && l.fresh === fresh ? l.look : beside(m.page); };

  leaving.current = usePageEnd({ at, id: live.id, column: liveColumn, still });
  return (
    <ReaderFrame bars={bars} id={live.id} at={at} tab={tab} ends={ends} navRef={nav}>
      <div className="pager-viewport" ref={view}>
        <div className="pager-strip" ref={strip}>
          {w.pages.map((m) => <PageFrame key={m.id} m={m} active={m.id === live.id} {...(m.id === live.id ? reading : lookOf(m))} bars={bars} barEl={barEl} els={els} />)}
        </div>
      </div>
      {/* A plan's day ends there, as it does for the voice (use-audio-follow.js): "Keep reading" is the reader's to press. */}
      <AutoScrollControl scrollRef={liveColumn} viewRef={view} canTurn={!!ends.next && live.page.place.kind !== 'plan-end'} placeKey={live.key} />
      <span ref={told} className="sr-only" role="status" />
    </ReaderFrame>
  );
}
