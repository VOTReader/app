/* ═══════════════════════════════════════════════════════════════════════
   goto — the Scripture Web's go-to (search a book, chapter or verse) and
   what a tap on a drawn name does. Cluster F (bundle-d), used by
   ui/screens/ScriptureWebScreen.jsx and ui/scripture-web/use-web-selection.js.
   The navigation stream owns this file (CONTRACTS.md section 10).
   ═══════════════════════════════════════════════════════════════════════

   Two contracts other streams call (CONTRACTS.md sections 4 and 9):

     useGoTo(web)   the go-to's state and its two render nodes. `button` is
                    the header slot: the screen renders it first inside the
                    chrome's control row (the 40 px search button, spec 4.1);
                    `box` is everything the go-to puts over the canvas: the
                    box itself while it is open (spec 4.5), and, with the
                    camera close in, the name of the verse the chosen thread
                    goes to off the frame ("‹ Genesis 22:2"; a tap shows both
                    ends). Null at rest, so the DOM is as it was until the
                    reader asks.
     routeOverlayHit(hit, nav)
                    what a tap on something the overlay drew does: a book
                    name frames the book, a chapter numeral frames the chapter
                    and opens its group, a "+n" pill opens its group; true
                    when it handled the tap, so the tap stops before the line
                    picking.

   The box reads what is typed through the app's own reference parser
   (utils/scripture-web/ref-parse.js over search/ref-parser.js: no parser of
   its own). Enter closes it and the camera eases there (flyTo, 600-900 ms,
   instant under reduced motion): a book fills the canvas area, a chapter
   about 70 % of it with its group open; a verse opens with its threads lit
   on the whole web, where all of them are seen (seekTo). The keys the web's root
   takes for it (use-web-keys.js): / and Ctrl+K open it, Escape closes it
   first, Enter or Space choose the line at the centre (selectCentre), [ and ]
   step through the lines at the chosen verse (step).

   The edge names follow the camera: the frame loop's onFrame reads which end
   is off the frame, and React state changes only when what they name changes.

   start (CONTRACTS.md section 8) is consumed once per mount, as soon as the
   camera exists: the web opens on that place, instantly, over the resume
   point. */

import { goToRows, restRows, frameOf, startPlace, bookPlace, chapterPlace, chapterIndexOf } from '../../utils/scripture-web/ref-parse.js';
import { arcsTouching, nearbyThreads, refOfVerse, xToVerse } from '../../utils/scripture-web/pick.js';
import { connectionFrame } from '../../utils/scripture-web/panel-model.js';

/**
 * @typedef {{ button: any, box: any, isOpen: boolean, open: (query?: string) => void, close: () => void,
 *   selectCentre: () => boolean, step: (dir: number) => boolean, back: () => boolean, forward: () => boolean }} GoTo
 *   button  the header slot's node (null: nothing in the header)
 *   box     what the go-to puts over the canvas (null: nothing)
 *   open    opens the box, optionally with a query typed in; close closes it
 *   selectCentre, step, back, forward (additive, for use-web-keys.js): Enter / Space, [ ], Backspace and Shift+Backspace
 */

/** The hint under the rows (spec 4.5). */
export const GOTO_HINT = 'Type a book, a chapter or a verse';

/** The go-to's mark on a whole chapter or book row (WA5, w-goto): an open book. */
const BOOK_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 6.5C10.3 5.2 7.9 4.8 4 5v13c3.9-.2 6.3.2 8 1.5 1.7-1.3 4.1-1.7 8-1.5V5c-3.9-.2-6.3.2-8 1.5z" /><path d="M12 6.5v13" />
  </svg>
);
/** At most this many rows: PC, and the phone (its keyboard takes the rest). */
export const GOTO_ROWS = 5;
export const GOTO_ROWS_COMPACT = 3;

/** The PC box (spec 4.5): its width, its top, its field's height, and the gutter it keeps. */
export const GOTO_BOX_W = 640;
export const GOTO_BOX_TOP = 24;
const GOTO_FIELD_H = 56;
const GOTO_GUTTER = 24;
/** Narrower than this between the title and the control row, the box drops under them. */
export const GOTO_BOX_MIN = 480;
/**
 * Where the PC box sits (spec 4.5, r3-04): 640 px at top 24, centred over the view, and
 * clear of the chrome in its band. It sits in the gap between the title block and the control row,
 * moved along when the view's centre would put it over either; where that gap is under
 * 480 px (1366 and the other laptop widths), it drops under the chrome at the view's
 * width. The review of 2026-10-18 found it centred at every width, over the
 * search button that opens it and half of "Scripture" below about 1900 px. Pure, so the rule is
 * pinned without a layout; CSS px in the chrome's own box, .sw-area (transform-free, so a rotated root too).
 * @param {{ W: number,
 *   chrome: Array<{ l: number, t: number, r: number, b: number } | null> }} m
 *   W the box's width; chrome the title block and the control row
 *   (null or empty: not shown)
 * @returns {{ x: number, w: number, top: number }}  x the box's centre
 */
export function gotoBoxPlace({ W, chrome }) {
  const mid = W / 2;
  let lo = 0, hi = W, under = 0;
  for (const c of chrome || []) {
    if (!c || !(c.r > c.l) || !(c.b > c.t)) continue;
    // only what shares the box's band at the top; the rows below it fall clear of the chrome
    if (c.b <= GOTO_BOX_TOP || c.t >= GOTO_BOX_TOP + GOTO_FIELD_H) continue;
    under = Math.max(under, c.b);
    if ((c.l + c.r) / 2 <= mid) lo = Math.max(lo, c.r);
    else hi = Math.min(hi, c.l);
  }
  const gap = hi - lo - 2 * GOTO_GUTTER;
  if (gap >= GOTO_BOX_MIN) {
    const w = Math.min(GOTO_BOX_W, gap);
    return { x: Math.min(Math.max(mid, lo + GOTO_GUTTER + w / 2), hi - GOTO_GUTTER - w / 2), w, top: GOTO_BOX_TOP };
  }
  return { x: mid, w: Math.max(0, Math.min(GOTO_BOX_W, W - 2 * GOTO_GUTTER)), top: under ? under + 8 : GOTO_BOX_TOP };
}

/** An element's box in its offset parent (.sw-area), or null when it is not laid out. */
function offsetBox(el) {
  if (!el || !el.offsetParent) return null;
  return { l: el.offsetLeft, t: el.offsetTop, r: el.offsetLeft + el.offsetWidth, b: el.offsetTop + el.offsetHeight };
}

/** The lazy Bible corpus's signal (window.__bibleCorpus), typeof-guarded: inert where it is absent. */
const subscribeBible = (cb) => (typeof window.__bibleCorpus !== 'undefined' ? window.__bibleCorpus.subscribe(cb) : () => {});
const bibleCorpusVersion = () => (typeof window.__bibleCorpus !== 'undefined' ? window.__bibleCorpus.getVersion() : 0);

/** "64 connections", "1 connection". */
export function connectionsText(n) {
  return n.toLocaleString() + (n === 1 ? ' connection' : ' connections');
}

const NO_GOTO = Object.freeze({
  button: null, box: null, isOpen: false,
  open() {}, close() {}, selectCentre() { return false; }, step() { return false; }, back() { return false; }, forward() { return false; },
});

/**
 * The go-to. `web` is what it needs from the screen (CONTRACTS.md section 9): the graph, flyTo,
 * seekTo, openPanel, the journey, lightThreads, the live region's setAnnounce and the start prop; and
 * closePanel (a book opens nothing), openRow (the verse mode's own row, for [ and ]), the density and
 * mode, the camera's refs, the frame loop's onFrame and the root.
 * @param {{ graph?: any, flyTo?: Function, seekTo?: Function, openPanel?: Function, journey?: any,
 *   lightThreads?: Function, setAnnounce?: Function, start?: any, closePanel?: Function, openRow?: Function,
 *   density?: any, mode?: string, camRef?: any, viewRef?: any, focusRef?: any,
 *   onFrame?: Function, rootRef?: any }} web
 * @returns {GoTo}
 */
export function useGoTo(web) {
  const {
    graph, flyTo, seekTo, openPanel, journey, lightThreads, setAnnounce, start, closePanel, openRow,
    density, mode, camRef, viewRef, focusRef, onFrame, rootRef,
  } = web || {};
  const live = !!(camRef && viewRef && focusRef && flyTo && openPanel);
  const [isOpen, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [sel, setSel] = React.useState(0);
  // WEB3 (w-goto): the first row is Enter's pick from the start, but it is filled only once the
  // arrows or the pointer have chosen (the mock's rows are plain while the reader types)
  const [moved, setMoved] = React.useState(false);
  const [edges, setEdges] = React.useState(/** @type {{ left: any, right: any }} */ ({ left: null, right: null }));
  const inputRef = React.useRef(null);
  // the names passages go by ("love chapter") are search's words, read when a box first needs them
  React.useEffect(() => { const E = /** @type {any} */ (window).VotSearchMini; if (isOpen && E && E.readerWords) void E.readerWords(); }, [isOpen]);
  // the box is a dialog: Tab stays in it, and focus goes home when it closes (useFocusTrap,
  // the app's free-global hook; dialog-focus-contract.test.js). Home is where homeRef says: the
  // web once a place is chosen (choose), the opener on Escape (close); else the trap's own, the
  // element that had focus when the box opened. Left to the trap alone, a place chosen from the
  // search button sent the keyboard back to the button after choose had sent it to the web, and
  // a panel opening in the same commit took the button as where its own close goes (review
  // 2026-10-18): the arrows, Enter and Backspace then went to the button
  const homeRef = React.useRef(/** @type {HTMLElement | null} */ (null));
  const boxRef = useFocusTrap(isOpen, { returnFocus: () => homeRef.current });
  const buttonRef = React.useRef(null);
  const openerRef = React.useRef(null);
  const edgeKeyRef = React.useRef('|');
  const stepRef = React.useRef({ verse: -1, density: '', list: /** @type {number[]} */ ([]) });
  const startedRef = React.useRef(false);

  const say = React.useCallback((s) => { if (typeof setAnnounce === 'function') setAnnounce(s); }, [setAnnounce]);

  /** The verse at the view's centre. */
  const centreVerse = React.useCallback(() => {
    const cam = camRef.current, v = viewRef.current;
    const c = Math.floor(xToVerse(cam, v.W, v.W / 2));
    return Math.max(0, Math.min(graph.total - 1, c));
  }, [camRef, viewRef, graph]);

  // the journey reopens a stop through the panel API
  React.useEffect(() => {
    if (journey && typeof journey.connect === 'function') journey.connect({ openPanel, closePanel, lightThreads });
  }, [journey, openPanel, closePanel, lightThreads]);

  const close = React.useCallback(() => {
    setOpen(false);
    const back = openerRef.current;
    openerRef.current = null;
    const root = rootRef && rootRef.current;
    const to = back && back.isConnected && back !== document.body ? back : root;
    homeRef.current = to || null;
    if (to && typeof to.focus === 'function') to.focus();
  }, [rootRef]);

  const open = React.useCallback((q = '') => {
    if (!live || mode === 'personal') return;
    if (!isOpen) {
      // opened from nowhere (no focus on the page): the web itself is where focus goes home to
      const root = rootRef && rootRef.current;
      const a = document.activeElement;
      if ((!a || a === document.body) && root && typeof root.focus === 'function') root.focus({ preventScroll: true });
      openerRef.current = document.activeElement;
      homeRef.current = null;
    }
    setQuery(typeof q === 'string' ? q : '');
    setSel(0);
    setMoved(false);
    setOpen(true);
  }, [live, mode, isOpen, rootRef]);

  // the box takes the keyboard when it opens
  React.useEffect(() => {
    if (isOpen && inputRef.current) inputRef.current.focus();
  }, [isOpen]);

  // where the PC box sits (gotoBoxPlace), measured before it paints and again when its box
  // resizes (the window, or a panel making room), so it keeps clear of the title and the control row; compact mode's place is the CSS
  // rule's (spec 4.5: 64 px in from each side at top 8). Unmeasured (no layout): the CSS default.
  const [place, setPlace] = React.useState(/** @type {null | { x: number, w: number, top: number }} */ (null));
  const measure = React.useCallback(() => {
    const root = rootRef && rootRef.current;
    const area = root ? root.querySelector('.sw-area') || root : null;
    const W = area ? area.clientWidth : 0;
    const v = viewRef && viewRef.current;
    const compact = !!(v && v.H && v.H / (v.DPR || 1) <= 500);
    const next = W > 0 && !compact ? gotoBoxPlace({
      W,
      chrome: [offsetBox(root.querySelector('.sw-topbar')), offsetBox(root.querySelector('.sw-controls'))],
    }) : null;
    setPlace((was) => (was && next && was.x === next.x && was.w === next.w && was.top === next.top ? was : next));
  }, [rootRef, viewRef]);
  React.useLayoutEffect(() => {
    if (!isOpen) return undefined;
    measure();
    const area = rootRef && rootRef.current ? rootRef.current.querySelector('.sw-area') : null;
    const ro = area && typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(area);
    window.addEventListener('resize', measure);
    return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [isOpen, measure, rootRef]);

  // a press anywhere outside the box (and its button) closes it; Back (data-sw-goto-back) is the
  // box's own way out on the phone, and its click closes it (w4: the press closed the box and the
  // click then left the web)
  React.useEffect(() => {
    if (!isOpen) return undefined;
    const onDown = (e) => {
      const t = e.target;
      if (boxRef.current && boxRef.current.contains(t)) return;
      if (buttonRef.current && buttonRef.current.contains(t)) return;
      if (t && typeof t.closest === 'function' && t.closest('[data-sw-goto-back]')) return;
      setOpen(false);
      openerRef.current = null;
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [isOpen, boxRef]);

  /**
   * Take the reader to a place: the panel first (so it slides in while the camera flies and the fly
   * lands beside it), then the camera. A verse is a stop of the path as it opens (use-web-selection.js),
   * and is shown on the whole web; a book or a chapter fills the view.
   * @param {any} place  ref-parse's Place, or { kind: 'letter', letterKey }
   * @param {{ instant?: boolean }} [how]
   */
  const go = React.useCallback((place, how = /** @type {{ instant?: boolean }} */ ({})) => {
    // a place is the canon's: My Web's rails hold no verse panel or lit set
    if (!graph || !place || !live || mode === 'personal') return false;
    if (place.kind === 'letter') return !!openPanel({ mode: 'letter', letterKey: place.letterKey });
    if (!camRef.current || !viewRef.current.W) return false;
    const fly = how && how.instant ? { reduceMotion: true } : {};
    if (place.kind === 'verse' || place.kind === 'range') {
      openPanel(place.hi > place.lo ? { mode: 'verse', verse: place.lo, verseEnd: place.hi } : { mode: 'verse', verse: place.lo }, { frame: false });
      const n = arcsTouching(graph, place.lo, place.hi, density, 0).length;
      if (typeof seekTo === 'function') seekTo(place.lo, -1, fly);
      say(place.label + ', ' + connectionsText(n));
      return true;
    }
    // a book opens nothing, so what was open closes, its lit set with it (w4: John 3:16's panel
    // stayed docked over Romans)
    if (place.kind === 'chapter') openPanel({ mode: 'group', chapter: place.chapterIndex });
    else if (typeof closePanel === 'function') closePanel();
    flyTo(frameOf(graph, place), fly);
    say(place.label);
    return true;
  }, [graph, live, mode, openPanel, closePanel, camRef, viewRef, density, flyTo, seekTo, say]);

  // a verse row's text is the Bible corpus's, which loads lazily: a box open before it lands takes
  // the text when it does (review 2026-10-18; the signal hooks/use-lazy-bundles.js reads). The
  // version is a dependency the memo's body never names: verseTextFor reads the corpus itself
  const bibleVersion = React.useSyncExternalStore(subscribeBible, bibleCorpusVersion);
  const rows = React.useMemo(() => {
    if (!isOpen || !graph) return [];
    const v = viewRef && viewRef.current;
    const compact = !!(v && v.H && v.H / (v.DPR || 1) <= 500);
    const limit = compact ? GOTO_ROWS_COMPACT : GOTO_ROWS;
    if (query.trim()) return goToRows(graph, query, { density, limit });
    const been = journey && journey.trail ? journey.trail.stops.map((s) => s.label).reverse() : [];
    return restRows(graph, { been, density, limit: compact ? limit : limit - 1 });
  }, [isOpen, graph, query, density, viewRef, journey, bibleVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  // with nothing typed the rows are offers: none is chosen until the arrows or the pointer choose it
  const selAt = rows.length && (moved || query.trim()) ? Math.min(sel, rows.length - 1) : -1;
  // the chosen row stays in view: a keyboard that leaves less than three rows scrolls the list
  React.useLayoutEffect(() => {
    if (!isOpen || selAt < 0 || !boxRef.current) return;
    const el = boxRef.current.querySelector('#sw-goto-opt-' + selAt);
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }, [isOpen, selAt, rows, boxRef]);

  const choose = React.useCallback((row) => {
    if (!row) return;
    setOpen(false);
    openerRef.current = null;
    const root = rootRef && rootRef.current;
    // the web has the keyboard after a go-to, and keeps it when the box's trap lets go (homeRef)
    homeRef.current = root || null;
    if (root && typeof root.focus === 'function') root.focus();
    go(row.place);
  }, [go, rootRef]);

  const onInputKey = React.useCallback((e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const down = e.key === 'ArrowDown';
      if (rows.length) { setSel(selAt < 0 ? (down ? 0 : rows.length - 1) : (selAt + (down ? 1 : rows.length - 1)) % rows.length); setMoved(true); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selAt >= 0) choose(rows[selAt]);
      else if (query.trim()) say('No book, chapter or verse called ' + query.trim());
    } else if (e.key === 'Escape') {
      // the box is the top layer: Escape closes it and goes no further (not the panel, not the web)
      e.preventDefault(); e.stopPropagation();
      close();
    }
  }, [rows, selAt, choose, query, say, close]);

  /** Enter / Space: the line at the centre - the drawn thread with a foot nearest the view's
   * centre, the strongest among the nearest. */
  const selectCentre = React.useCallback(() => {
    if (!graph || !live || !camRef.current || !viewRef.current.W || mode === 'personal') return false;
    const cam = camRef.current, v = viewRef.current;
    const c = centreVerse() + 0.5;
    const lo = Math.max(0, Math.floor(xToVerse(cam, v.W, 0))), hi = Math.min(graph.total - 1, Math.ceil(xToVerse(cam, v.W, v.W)));
    let best = -1, bestD = Infinity, bestW = -Infinity;
    for (const i of arcsTouching(graph, lo, hi, density, 0)) {
      const d = Math.min(Math.abs(graph.from[i] + 0.5 - c), Math.abs(graph.to[i] + 0.5 - c));
      if (d < bestD || (d === bestD && graph.votes[i] > bestW)) { best = i; bestD = d; bestW = graph.votes[i]; }
    }
    if (best < 0) { say('No thread in view'); return false; }
    return !!openPanel({ mode: 'connection', arc: best });
  }, [graph, live, camRef, viewRef, mode, centreVerse, density, say, openPanel]);

  /** [ and ]: the next or the previous line at the chosen verse (a verse open, or the end of the
   * chosen line nearer the centre, or else the centre verse), the strongest first. */
  const step = React.useCallback((dir) => {
    if (!graph || !live || !camRef.current || !viewRef.current.W || mode === 'personal') return false;
    const f = focusRef.current;
    const s = stepRef.current;
    let verse;
    // the list is the verse's at a density: a density change lists the verse again (s24.5: [ and ]
    // walked the density it was first pressed at, through lines no longer drawn)
    const kept = s.density === density;
    if (kept && f.arc >= 0 && s.verse >= 0 && s.list.indexOf(f.arc) >= 0) verse = s.verse;
    else if (f.arc >= 0 && f.arc < graph.count) {
      const c = centreVerse(), a = graph.from[f.arc], b = graph.to[f.arc];
      verse = Math.abs(a - c) <= Math.abs(b - c) ? a : b;
    } else if (f.range && f.range[0] === f.range[1]) verse = f.range[0];
    else verse = centreVerse();
    const list = kept && s.verse === verse && s.list.length ? s.list : nearbyThreads(graph, verse, verse, density, 0);
    const stands = f.scene === 'verse' && typeof openRow === 'function';
    stepRef.current = { verse, density, list };
    if (!list.length) { say('No threads at ' + refOfVerse(graph, verse).label); return false; }
    const at = list.indexOf(f.arc);
    const next = at < 0 ? (dir > 0 ? 0 : list.length - 1) : (at + (dir > 0 ? 1 : list.length - 1)) % list.length;
    // at the verse the reader stands on, its row opens: they stay there
    if (stands) {
      const i = list[next];
      openRow(i);
      say(refOfVerse(graph, graph.from[i] === verse ? graph.to[i] : graph.from[i]).label);
      return true;
    }
    return !!openPanel({ mode: 'connection', arc: list[next] });
  }, [graph, live, camRef, viewRef, mode, focusRef, centreVerse, density, say, openPanel, openRow]);

  /** An edge name's tap: the camera lets out until both ends of that thread are in view. */
  const showBoth = React.useCallback((side) => {
    const e = edges[side];
    if (!e || !graph || !live) return;
    // the name goes once that end is in view, and the keyboard with it to the body (review
    // 2026-10-18): it goes home to the web first, which does not scroll the page
    const root = rootRef && rootRef.current;
    if (root && typeof root.focus === 'function') root.focus({ preventScroll: true });
    flyTo(connectionFrame(graph.from[e.arc], graph.to[e.arc]));
  }, [edges, graph, live, flyTo, rootRef]);

  /** Backspace on the web: one step back along the trail (journey.back: the stop before, or the
   * stop the reader is at when the panel has moved on from it, its panel opened again there),
   * named for the screen reader. */
  const back = React.useCallback(() => {
    if (!journey || !live || mode === 'personal') return false;
    const to = journey.back();
    say(to ? 'Back to ' + to.label : 'Nothing to go back to');
    return !!to;
  }, [journey, live, mode, say]);

  /** Shift+Backspace: on along the trail again, the way the reader went last from here. */
  const forward = React.useCallback(() => {
    if (!journey || !live || mode === 'personal' || typeof journey.forward !== 'function') return false;
    const to = journey.forward();
    say(to ? 'Forward to ' + to.label : 'Nothing ahead');
    return !!to;
  }, [journey, live, mode, say]);

  /** One frame's reading: which end of the chosen thread is off the frame, and at which side. */
  const nameEdges = React.useCallback(() => {
    const cam = camRef && camRef.current, v = viewRef && viewRef.current;
    if (!graph || !cam || !v || !v.W || !focusRef) return;
    const f = focusRef.current;
    let left = null, right = null;
    const i = f.prophecy ? -1 : f.arc;
    if (i >= 0 && i < graph.count) {
      const vl = xToVerse(cam, v.W, 0), vr = xToVerse(cam, v.W, v.W);
      const a = graph.from[i], b = graph.to[i];
      const aIn = a + 0.5 >= vl && a + 0.5 <= vr, bIn = b + 0.5 >= vl && b + 0.5 <= vr;
      if (aIn !== bIn) {
        const out = aIn ? b : a;
        if (out + 0.5 < vl) left = { arc: i, verse: out }; else right = { arc: i, verse: out };
      }
    }
    const key = (left ? left.arc + ':' + left.verse : '') + '|' + (right ? right.arc + ':' + right.verse : '');
    if (key === edgeKeyRef.current) return;
    edgeKeyRef.current = key;
    const named = (e) => (e ? { arc: e.arc, verse: e.verse, label: refOfVerse(graph, e.verse).label } : null);
    setEdges({ left: named(left), right: named(right) });
  }, [graph, camRef, viewRef, focusRef]);

  /** The start prop, once: as soon as the camera exists. */
  const tryStart = React.useCallback(() => {
    if (startedRef.current || !start || !graph || !live || !camRef.current || !viewRef.current.W) return;
    startedRef.current = true;
    const p = startPlace(graph, start);
    if (p) go(p, { instant: true });
  }, [start, graph, live, camRef, viewRef, go]);
  React.useEffect(() => { tryStart(); }, [tryStart]);

  const latest = React.useRef({ nameEdges, tryStart });
  latest.current = { nameEdges, tryStart };
  React.useEffect(() => {
    if (typeof onFrame !== 'function') return undefined;
    return onFrame(() => { latest.current.tryStart(); latest.current.nameEdges(); });
  }, [onFrame]);

  if (!live) return NO_GOTO;

  const button = mode === 'personal' ? null : (
    <button type="button" ref={buttonRef} className="sw-btn sw-goto-btn"
      aria-label="Go to a book, chapter or verse" title="Go to ( / )" aria-haspopup="dialog" aria-expanded={isOpen}
      onClick={() => (isOpen ? close() : open())}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L20.5 20.5" />
      </svg>
      Go to
    </button>
  );

  const v = viewRef.current;
  const compact = !!(v && v.H && v.H / (v.DPR || 1) <= 500);
  const optId = (k) => 'sw-goto-opt-' + k;
  const boxStyle = /** @type {any} */ ({});
  if (place && !compact) {
    boxStyle['--sw-goto-x'] = place.x + 'px';
    boxStyle['--sw-goto-w'] = place.w + 'px';
    boxStyle['--sw-goto-top'] = place.top + 'px';
  }
  const theBox = isOpen ? (
    <div className={'sw-goto' + (compact ? ' is-compact' : '')} ref={boxRef} role="dialog" aria-modal="true" aria-label="Go to"
      style={boxStyle}>
      <div className="sw-goto-field">
        <svg className="sw-goto-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L20.5 20.5" />
        </svg>
        <input ref={inputRef} className="sw-goto-input" type="text" value={query}
          placeholder="Book, chapter or verse" aria-label="Go to a book, chapter or verse"
          role="combobox" aria-expanded={rows.length > 0} aria-controls="sw-goto-list" aria-autocomplete="list"
          aria-activedescendant={selAt >= 0 ? optId(selAt) : undefined}
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go"
          onChange={(e) => { setQuery(e.target.value); setSel(0); setMoved(false); }} onKeyDown={onInputKey} />
        {/* WA5 (w-goto): the field's clear, as the app's other search fields have */}
        {query ? (
          <button type="button" className="sw-goto-clear" aria-label="Clear" onMouseDown={(e) => e.preventDefault()}
            onClick={() => { setQuery(''); setSel(0); if (inputRef.current) inputRef.current.focus(); }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M17 7L7 17M7 7l10 10" /></svg>
          </button>
        ) : null}
      </div>
      <div className="sw-goto-scroll">
      {rows.length ? (
        <ul id="sw-goto-list" className={'sw-goto-list' + (moved ? ' is-moved' : '')} role="listbox" aria-label="Places">
          {rows.map((row, k) => [
            row.head ? <li key={row.head} role="presentation" className="sw-goto-head">{row.head}</li> : null,
            // WA5 (w-goto): two lines, a book mark on a whole chapter or book, the verse's words in
            // italics under its reference, a chevron; the option's name keeps the words apart
            <li key={row.key} id={optId(k)} role="option" aria-selected={k === selAt}
              aria-label={row.label + (row.sub ? ', ' + row.sub : '') + (row.text ? ', ' + row.text : '')}
              className={'sw-goto-row' + (k === selAt ? ' is-sel' : '') + (row.sub ? ' is-whole' : '')}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => { setSel(k); setMoved(true); }} onClick={() => choose(row)}>
              <span className="sw-goto-mark" aria-hidden="true">{row.sub ? BOOK_ICON : null}</span>
              <span className="sw-goto-lines">
                <span className="sw-goto-ref">{row.label}</span>
                {row.sub ? <span className="sw-goto-sub">{row.sub.charAt(0).toUpperCase() + row.sub.slice(1)}</span> : null}
                {row.text ? <span className="sw-goto-text">{row.text}</span> : null}
              </span>
              <svg className="sw-goto-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
                strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </li>,
          ])}
        </ul>
      ) : null}
      {/* nothing by that name: said, with what to type (the placeholder says it until then) */}
      {rows.length ? null : <div className="sw-goto-hint" role="status">{query.trim() ? 'No place by that name. ' + GOTO_HINT + '.' : GOTO_HINT}</div>}
      </div>
    </div>
  ) : null;

  const edgeChip = (side) => {
    const e = edges[side];
    if (!e) return null;
    return (
      <button type="button" className={'sw-goto-edge sw-goto-edge-' + side + (compact ? ' is-compact' : '')} onClick={() => showBoth(side)}
        aria-label={e.label + ', show both ends of this thread'}>
        {side === 'left' ? '‹ ' + e.label : e.label + ' ›'}
      </button>
    );
  };
  const box = theBox || edges.left || edges.right
    ? <>{theBox}{edgeChip('left')}{edgeChip('right')}</> : null;

  return { button, box, isOpen, open, close, selectCentre, step, back, forward };
}

/**
 * Route a tap on an overlay target (CONTRACTS.md section 4): a book name frames the book, a
 * chapter numeral frames the chapter (about 70 % of the view) and opens its group, a pill
 * with a column opens "Where its lines go" (the panel's exits mode: every line it counts, by the
 * book it goes to; the web makes room beside the panel), a pill with none its
 * group, and a chip of a pill's fan opens the lines it counts in exits mode, moving no camera
 * (exits.js). None of them is a stop of the path: that holds the verses the reader stood on.
 * @param {import('./overlay-renderer.js').OverlayHit | null} hit
 * @param {{ graph: any, flyTo: Function, openPanel: Function, closePanel?: Function }} nav
 *   closePanel: a book opens nothing, so what was open closes, as the go-to's book does (s24.4)
 * @returns {boolean} whether the tap was handled
 */
export function routeOverlayHit(hit, nav) {
  if (!hit || !nav || !nav.graph) return false;
  const g = nav.graph;
  if (hit.kind === 'book' || hit.kind === 'chapter') {
    const ci = hit.kind === 'chapter' ? chapterIndexOf(g, hit.book, hit.chapter) : -1;
    if (hit.kind === 'chapter' && ci < 0) return false;
    const place = hit.kind === 'book' ? bookPlace(g, hit.book) : chapterPlace(g, ci);
    if (!place) return false;
    const frame = frameOf(g, place);
    // a book's name opens nothing, so what was open closes and the book has the whole canvas, as the
    // go-to's book does (s24.4: John 3:16's panel stayed docked over the book)
    if (hit.kind === 'book') { if (typeof nav.closePanel === 'function') nav.closePanel(); }
    else if (typeof nav.openPanel === 'function') nav.openPanel({ mode: 'group', chapter: ci });
    if (typeof nav.flyTo === 'function') nav.flyTo(frame);
    return true;
  }
  if (hit.kind === 'pill') {
    if (typeof nav.openPanel !== 'function') return false;
    // a pill that names no cell has no column: its group, as before
    if (!hit.cell) return !!nav.openPanel({ mode: 'group', ids: hit.ids, label: hit.label });
    // its column (the curtain round's held pill tap, built 2026-10-29): every line it counts, by
    // where it goes; its fan stays up while the card is open (the ask's key is the cell's)
    return !!nav.openPanel({
      mode: 'exits', ids: hit.ids, label: hit.label, key: 'cell:' + hit.cell.lo + '-' + hit.cell.hi,
      cell: { lo: hit.cell.lo, hi: hit.cell.hi }, side: null, books: null,
      area: { label: hit.label, lo: hit.cell.lo, hi: hit.cell.hi },
    });
  }
  if (hit.kind === 'exit') {
    return typeof nav.openPanel === 'function' && !!nav.openPanel({
      mode: 'exits', ids: hit.ids, label: hit.label, key: hit.key, side: hit.side, books: [hit.lo, hit.hi],
      cell: hit.cell || null, area: hit.area || null,
    });
  }
  return false;
}
