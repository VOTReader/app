/* ═══════════════════════════════════════════════════════════════════════
   useWebCamera — the Scripture Web's cameras, view and focus.
   Cluster F (bundle-d since lz1), used by ui/screens/ScriptureWebScreen.jsx.
   ═══════════════════════════════════════════════════════════════════════

   Split out of ScriptureWebScreen (v15-code-health-06): the per-frame state
   the draw loop, the gestures and the tap test all share — the canon camera,
   the Volumes rail's own camera, the view size, the focused thread — and the
   callbacks that read it. Everything here is a REF or an identity-stable
   callback, deliberately NOT React state: gestures move the camera hundreds
   of times a second and a re-render per move would drop frames. The maths
   is in utils/scripture-web/web-frame.js, pure and tested.

   What lives here:
     viewRef        the part of the canvas the web is drawn in (web-frame areaOf): all of it, or what
                    the open panel leaves. THE WEB MAKES ROOM: a panel never lies over the web, so
                    everything that reads the view (the draw, the picker, the labels, the clamp, a
                    fly) is right without knowing a panel exists, and a chosen thread shows both ends
     setCanvas      the canvas's own size (the resize's)
     coverTo        what the panel will take, CSS px: the view eases to what it leaves over COVER_MS
                    (at once for the first word, a resize, or under reduced motion); stepCover is
                    its one step a frame, taken by the draw before it reads the view, and the cameras
                    keep the verses they show all the way (web-frame keepView)
     focusRef       the focus (utils/scripture-web/focus-state.js): what is
                    chosen, hovered and lit; viewFor() hands it to the renderer
     flyTo          the one way code moves the camera to a place (go-to, Follow,
                    a book name, the panel's framing); cancelFly stops one. Its path runs in verses
                    (a middle and a width), so it and the room being made compose
     settledAt      (the navigation stream, A6) the chapter in the lens where the
                    camera last came to rest: state, set once no frame has moved
                    the camera for SETTLE_MS, and only when the chapter changes,
                    so what reads "near here" (Nearby) re-derives on arrival,
                    never per frame. -1 until the first rest. Needs onFrame. */

import { maxSpanOf } from '../../utils/scripture-web/decode.js';
import { maxZoomFor, fitPPV, clampCamera } from '../../utils/scripture-web/geometry.js';
import {
  webFrame, webViewArgs, webYFrame, maxZoomOf, flightCapOf, areaOf, keepView, coverAt, COVER_MS,
} from '../../utils/scripture-web/web-frame.js';
import { focusState } from '../../utils/scripture-web/focus-state.js';
import { flyPath, flyMs, easeInOutCubic } from '../../utils/scripture-web/fly-path.js';
import { prefersReducedMotion } from '../../utils/reduced-motion.js';
import { railFrame, chromeInset } from './rail-renderer.js';
import { NO_PATH } from './use-journey.js';
import { nearbyChapter, viewSpan } from '../../utils/scripture-web/pick.js';

/** How long the camera must go unmoved to count as at rest (A6): past a fling's last frames and a
 * key's repeat, short enough that Nearby has caught up by the time the eye has. */
export const SETTLE_MS = 180;

const NO_COVER = Object.freeze({ right: 0, bottom: 0 });

/**
 * Where flyTo takes the camera: a canon x range to frame across the view (edge to edge; pad it
 * yourself: 10 % margins for a connection, ~70 % for a chapter), or a canon x
 * to centre at a zoom (a multiple of fit; absent keeps the zoom). Canon x is the verse axis:
 * verse v spans [v, v + 1). `y` is the camera height, device px (absent keeps it).
 * @typedef {{ x0: number, x1: number, y?: number } | { x: number, zoom?: number, y?: number }} FlyTarget
 */
/**
 * ms: the ease's length (450 for a connection, 600-900 for a go-to). reduceMotion: jump, no ease
 * (default: the reader's prefers-reduced-motion). anchor: a view x, CSS px, to zoom about on the way
 * - the verse under it stays under it, as a double-tap's zoom does - instead of the
 * zoom-out-then-in path. framed: the web chose this zoom to show a line, not the reader (seekTo).
 * @typedef {{ ms?: number, reduceMotion?: boolean, anchor?: number, framed?: boolean }} FlyOpts
 */

/**
 * @param {object} args
 * @param {any} args.graph  the decoded graph, or null while it loads
 * @param {import('../../utils/scripture-web/decode.js').Density} args.density  the density setting the shader draws
 * @param {{ current: string }} args.modeRef  'canonical' | 'personal', read per frame
 * @param {() => void} [args.schedule]  the frame loop's (use-frame-scheduler.js): flyTo draws through it
 * @param {{ current: any }} [args.topbarRef]  the top chrome, whose bottom edge the Volumes rail clears
 *   (camFor splits the rails where the draw places them)
 * @param {(step: (ms: number) => (boolean | void), onEnd?: (arrived: boolean) => void) => () => void} [args.animate]
 *   the frame loop's one motion (use-frame-scheduler.js): flyTo eases through it; without it a fly is instant
 * @param {(fn: () => void) => () => void} [args.onFrame]  the frame loop's after-draw listeners
 *   (use-frame-scheduler.js): settledAt watches the camera through it; without it settledAt stays -1
 * @param {(now: import('../../utils/scripture-web/web-frame.js').Cover, to: import('../../utils/scripture-web/web-frame.js').Cover) => void} [args.onCover]
 *   told the cover each time it moves, and where it is going: the page's own chrome keeps to the view
 *   and the panel slides by the same number (use-panel-layout.js paintCover)
 */
export function useWebCamera({ graph, density, modeRef, schedule, topbarRef, animate, onFrame, onCover }) {
  const camRef = React.useRef(null);
  /* r2: the Volumes rail has a camera of its own, so the top and bottom halves
     zoom and pan independently (Corbin: "zoom into Rebuke [top] and on the
     bottom half zoom into Isaiah, both at once"). Seeded when the personal
     graph is built; clamped on every personal frame. */
  const camVRef = React.useRef(null);
  const lastRailRef = React.useRef('bottom');
  const viewRef = React.useRef(/** @type {import('../../utils/scripture-web/web-frame.js').View} */ ({ W: 0, H: 0, DPR: 1 }));
  // the canvas, device px, and what the open panel takes of it: now, and on the way (coverTo)
  const canvasRef = React.useRef({ W: 0, H: 0, DPR: 1 });
  const coverRef = React.useRef({ now: /** @type {any} */ (NO_COVER), from: /** @type {any} */ (NO_COVER), to: /** @type {any} */ (NO_COVER), t0: 0, running: false, told: false });
  // The focus (focus-state.js has the shape and who writes what): replaced
  // whole through focusState()/withLit(), except hover, hoverProphecy and
  // hoverUnderlay, which the hover rAF writes in place.
  const focusRef = React.useRef(/** @type {import('../../utils/scripture-web/focus-state.js').Focus} */ (focusState()));
  // the reader's path on the web (use-journey.js pathPicture), while they look at it: written by the
  // screen, its threads drawn by the top pass (frame-set topSet) and its stops by the overlay
  const pathRef = React.useRef(/** @type {import('./use-journey.js').PathPicture} */ (NO_PATH));
  /** The vertical frame (web-frame.webFrame) for the current view, mode and zoom. */
  const frame = React.useCallback(
    () => webFrame(viewRef.current, modeRef.current === 'personal', camRef.current ? camRef.current.ppv : 0), [modeRef]);

  /** What the web renderer is told for this frame. */
  const viewFor = React.useCallback(
    () => webViewArgs(viewRef.current, camRef.current, frame(), density, focusRef.current, pathRef.current),
    [density, frame],
  );

  /** The ceiling for whichever camera is asked about: the canon web's is the verse zoom (one verse
   * 0.8 of the frame, web-frame maxZoomOf); My Web's rails keep the tap rule (44 CSS px a verse, a
   * Volumes collection on its own rail), where a deeper rail shows nothing more. */
  const zoomCapFor = React.useCallback((c) => {
    const v = viewRef.current;
    if (c && c === camVRef.current) return maxZoomFor(c.total, (v.W || 1) / (v.DPR || 1));
    if (modeRef.current === 'personal' && graph) return maxZoomFor(graph.total, (v.W || 1) / (v.DPR || 1));
    return maxZoomOf(graph, v);
  }, [graph, modeRef]);

  /** The widest thread's span, verses: the y camera's ceiling reads the law
   * at it. Once per graph. */
  const maxSpan = React.useMemo(() => (graph ? maxSpanOf(graph) : 0), [graph]);

  /** The frame the canon camera moves its y inside (geometry.YFrame); null
   * for a My Web rail, whose world is exactly the frame. Absence is the
   * signal: clampCamera without a frame holds y at 0. */
  const yFrameFor = React.useCallback((c) => {
    if (modeRef.current === 'personal' || !c || c !== camRef.current) return null;
    return webYFrame(viewRef.current, frame(), maxSpan);
  }, [frame, maxSpan, modeRef]);

  /** The camera under a device-px y: above the gap's midline the Volumes
   * rail, below it the Bible rail; the canon web has one camera for all. */
  const camFor = React.useCallback((yDevice) => {
    const cv = camVRef.current;
    if (modeRef.current !== 'personal' || !cv) return camRef.current;
    const v = viewRef.current;
    // the rails as the draw places them, the top chrome's inset included (fix-review #7)
    const rails = railFrame({ H: v.H, DPR: v.DPR, inset: chromeInset(topbarRef && topbarRef.current, v.DPR) }, frame().base);
    const top = yDevice < (rails.topY + rails.bottomY) / 2;
    lastRailRef.current = top ? 'top' : 'bottom';
    return top ? cv : camRef.current;
  }, [frame, modeRef, topbarRef]);

  /** The view read again off the canvas and the cover, with every camera kept on the verses it shows. */
  const applyView = React.useCallback(() => {
    const was = viewRef.current, v = areaOf(canvasRef.current, coverRef.current.now);
    if (!(v.W > 0) || !(v.H > 0)) return;
    if (v.W === was.W && v.H === was.H && v.DPR === was.DPR && v.fullW === was.fullW && v.fullH === was.fullH) return;
    viewRef.current = v;
    const personal = modeRef.current === 'personal';
    for (const c of [camRef.current, camVRef.current]) {
      if (!c) continue;
      // a camera put back from another visit carries the view it was left in, which need not be this one
      const left = c.view || was;
      delete c.view;
      keepView(c, left, v, personal);
      clampCamera(c, v.W, zoomCapFor(c), yFrameFor(c) || undefined);
    }
  }, [modeRef, zoomCapFor, yFrameFor]);

  /** The canvas's own size, device px (the resize's; use-web-renderer.js). */
  const setCanvas = React.useCallback((/** @type {{ W: number, H: number, DPR: number }} */ canvas) => {
    canvasRef.current = canvas;
    applyView();
  }, [applyView]);

  const onCoverRef = React.useRef(onCover);
  onCoverRef.current = onCover;
  /**
   * What the panel takes from now on, CSS px. The view eases there from where it is; the first word
   * (the screen opens on a panel) and `jump` (the root changed size under an open panel) are at once.
   */
  const coverTo = React.useCallback((/** @type {import('../../utils/scripture-web/web-frame.js').Cover} */ to, jump = false) => {
    const c = coverRef.current;
    if (c.told && c.to.right === to.right && c.to.bottom === to.bottom) { if (onCoverRef.current) onCoverRef.current(c.now, c.to); return; }
    const still = jump || !c.told || prefersReducedMotion() || !schedule;
    c.told = true;
    c.to = to;
    if (still) { c.now = to; c.running = false; applyView(); } else { c.from = c.now; c.t0 = 0; c.running = true; }
    if (onCoverRef.current) onCoverRef.current(c.now, c.to);
    if (schedule) schedule();
  }, [applyView, schedule]);

  /** One frame of the room being made, before the draw reads the view; true while there is more. */
  const stepCover = React.useCallback((/** @type {number} */ now) => {
    const c = coverRef.current;
    if (!c.running) return false;
    if (!c.t0) c.t0 = now - 16;
    const k = (now - c.t0) / COVER_MS;
    c.now = coverAt(c.from, c.to, k);
    c.running = k < 1;
    applyView();
    if (onCoverRef.current) onCoverRef.current(c.now, c.to);
    return c.running;
  }, [applyView]);

  /** Where a target puts the camera, read against the view now: its middle, and the zoom clamped to
   * [fit, fit x cap]. Null for a target that names no place. */
  const destination = React.useCallback((cam, target) => {
    const v = viewRef.current;
    const fit = fitPPV(cam, v.W);
    const cap = zoomCapFor(cam);
    let ppv = cam.ppv, cx, top = cap;
    if ('x0' in target && target.x1 > target.x0) {
      // a span as wide as the canon is the rest view, its gutters with it
      ppv = target.x1 - target.x0 >= cam.total ? fit : v.W / (target.x1 - target.x0);
      cx = (target.x0 + target.x1) / 2;
      // a framed place (a go-to, a chosen connection, a chapter) lands no deeper than the tap rule,
      // or than the reader already is (the verse zoom is the reader's own, web-frame flightCapOf)
      top = Math.min(cap, flightCapOf(graph, v, cam));
    } else if ('x' in target && Number.isFinite(target.x)) {
      if (target.zoom > 0) ppv = fit * target.zoom;
      cx = target.x;
    } else {
      return null;
    }
    ppv = Math.min(Math.max(ppv, fit), fit * top);
    return { cx, ppv, w: v.W / ppv, cap };
  }, [zoomCapFor, graph]);

  /** Put the camera at a destination: the arrival every fly ends on, exactly. */
  const land = React.useCallback((cam, d, target) => {
    cam.ppv = d.ppv;
    cam.x = d.cx;
    if (typeof target.y === 'number') cam.y = target.y;
    clampCamera(cam, viewRef.current.W, d.cap, yFrameFor(cam) || undefined);
  }, [yFrameFor]);

  // true while the camera flies and where it landed, until a gesture takes it (cancelFly): the reader
  // chose the place, so the chapter it is in lights up, not the one the way there last crossed
  // (centreRange's hold is for a pan)
  const flownRef = React.useRef(false);
  // the zoom, over fit, the web itself chose to frame a tapped line (0: none since the last fly)
  const framedRef = React.useRef(0);
  // the running fly's stop (the frame loop's motion), so cancelFly and a newer fly can end it
  const flyStopRef = React.useRef(/** @type {null | (() => void)} */ (null));

  /**
   * Move the canon camera to a place (CONTRACTS.md §3). Resolves true on arrival, false when
   * there was nowhere to go or a newer fly or a gesture (cancelFly) took over. In My Web it moves
   * the Bible rail's camera, the one camRef holds.
   *
   * A3 (the navigation stream): it EASES, through the frame loop's one motion (animate): along
   * van Wijk and Nuij's path (fly-path.js), so a long hop zooms out then in, for opts.ms or
   * 600-900 ms by the hop's length. The path is a middle and a width in VERSES, and where it ends is
   * read again each frame, so a panel that opens while the camera flies narrows the picture without
   * bending the path, and the arrival never jumps. Under reduced motion (the reader's setting, or
   * opts.reduceMotion), or with no frame loop, it jumps there at once.
   * @param {FlyTarget} target
   * @param {FlyOpts} [opts]
   * @returns {Promise<boolean>}
   */
  const flyTo = React.useCallback((target, opts = {}) => {
    const cam = camRef.current, v = viewRef.current;
    if (!cam || !target || !v.W) return Promise.resolve(false);
    const o = /** @type {FlyOpts} */ (opts || {});
    const d0 = destination(cam, target);
    if (!d0) return Promise.resolve(false);
    flownRef.current = true;
    framedRef.current = o.framed ? d0.ppv / fitPPV(cam, v.W) : 0;
    // a newer fly takes over from one running
    if (flyStopRef.current) flyStopRef.current();
    const reduce = o.reduceMotion != null ? o.reduceMotion : prefersReducedMotion();
    const path = flyPath(cam.x, v.W / cam.ppv, d0.cx, d0.w);
    if (!animate || reduce || !(Math.abs(path.S) > 1e-3)) {
      // a jump still ends whatever motion was running (a fling must not carry on from here)
      if (animate) animate(() => false);
      land(cam, d0, target);
      if (schedule) schedule();
      return Promise.resolve(true);
    }
    const ms = o.ms > 0 ? o.ms : flyMs(path.S);
    const y0 = cam.y > 0 ? cam.y : 0;
    // a zoom about a point: the zoom eases in log space with the anchor's verse held under it,
    // and what the clamp moves at the end is spread along the way, so the arrival never jumps. The
    // zoom is kept as a multiple of fit and the point as a share of the view, which the room being
    // made for a panel leaves alone
    const z0 = cam.ppv / fitPPV(cam, v.W), z1 = d0.ppv / fitPPV(cam, v.W);
    const ax = typeof o.anchor === 'number' ? (o.anchor * (v.DPR || 1)) / v.W - 0.5 : null;
    const aVerse = ax == null ? 0 : cam.x + (ax * v.W) / cam.ppv;
    const xDrift = ax == null ? 0 : d0.cx - (aVerse - (ax * v.W) / d0.ppv);
    let t = 0, lost = false;
    return new Promise((resolve) => {
      const stop = animate((dt) => {
        // the camera was replaced under the fly (a rebuild, a mode switch): it has nowhere to land
        if (camRef.current !== cam) { lost = true; return false; }
        t = Math.min(1, t + dt / ms);
        const vNow = viewRef.current;
        const fit = fitPPV(cam, vNow.W), cap = zoomCapFor(cam);
        // where it ends, read against the view now, at the zoom a zoomless target kept when the fly
        // began, not the one the fly passes through
        const d = destination({ x: cam.x, ppv: fit * z0, total: cam.total }, target) || d0;
        if (t >= 1) { land(cam, d, target); return false; }
        const e = easeInOutCubic(t);
        if (ax != null) {
          cam.ppv = Math.min(Math.max(fit * z0 * Math.pow(z1 / z0, e), fit), fit * cap);
          cam.x = aVerse - (ax * vNow.W) / cam.ppv + xDrift * e;
        } else {
          const [c, w] = path.at(e);
          // a cap read in CSS px (the tap rule) moves with the view's width: the way there bends to it
          cam.ppv = Math.min(Math.max(vNow.W / (w * Math.pow(d.w / d0.w, e)), fit), fit * cap);
          cam.x = c + (d.cx - d0.cx) * e;
        }
        if (typeof target.y === 'number') cam.y = y0 + (target.y - y0) * e;
        clampCamera(cam, vNow.W, cap, yFrameFor(cam) || undefined);
        return true;
      }, (arrived) => {
        if (flyStopRef.current === stop) flyStopRef.current = null;
        resolve(arrived && !lost);
      });
      flyStopRef.current = stop;
    });
  }, [destination, land, animate, schedule, zoomCapFor, yFrameFor]);

  /** Whether the zoom is one the web made to show a line (FlyOpts.framed) and the reader has left alone. */
  const isFramed = React.useCallback(() => {
    const cam = camRef.current, v = viewRef.current;
    return !!(framedRef.current && cam && v.W && Math.abs(cam.ppv / fitPPV(cam, v.W) / framedRef.current - 1) < 0.02);
  }, []);

  /**
   * Show the reader the verse they have come to, and where from (`from`, -1 for a jump). The whole web
   * is where a verse is seen with everything it is tied to, so that is where the camera goes and stays;
   * a zoom the reader made is kept, moved only as far as both verses need, and let out only when it
   * cannot hold the two. A zoom the web made to frame a line goes with the line.
   * @param {number} verse @param {number} [from] @param {FlyOpts} [opts]
   * @returns {Promise<boolean>}
   */
  const seekTo = React.useCallback((verse, from = -1, opts = {}) => {
    const cam = camRef.current, v = viewRef.current;
    if (!cam || !v.W) return Promise.resolve(false);
    const zoom = cam.ppv / fitPPV(cam, v.W);
    const whole = { x0: 0, x1: cam.total, y: 0 };
    if (zoom <= 1.02) return cam.y > 1 ? flyTo(whole, opts) : Promise.resolve(true);
    if (isFramed()) return flyTo(whole, opts);
    const w = v.W / cam.ppv, a = verse + 0.5, b = from >= 0 ? from + 0.5 : a;
    const lo = Math.min(a, b), hi = Math.max(a, b), edge = 0.06 * w;
    if (lo >= cam.x - w / 2 + edge && hi <= cam.x + w / 2 - edge) return Promise.resolve(true);
    if (from < 0) return flyTo(whole, opts);
    const need = (hi - lo) / 0.86;
    if (need > w) return flyTo({ x0: (lo + hi) / 2 - need / 2, x1: (lo + hi) / 2 + need / 2 }, opts);
    return flyTo({ x: Math.min(Math.max(cam.x, hi - w / 2 + edge), lo + w / 2 - edge) }, opts);
  }, [flyTo, isFramed]);

  /** Stop a running fly where it is (a drag, pinch, wheel or key pan takes the camera); its
   * promise resolves false. Safe with nothing running. */
  const cancelFly = React.useCallback(() => {
    flownRef.current = false;
    if (flyStopRef.current) flyStopRef.current();
  }, []);

  /** The web as it stands, to put back at once: a double-tap's first tap framed a line and made room for its card. */
  const hold = React.useCallback(() => {
    const cam = camRef.current, was = Object.assign({}, cam), room = coverRef.current.to, framed = framedRef.current;
    return () => {
      cancelFly();
      coverTo(room, true);
      if (cam && cam === camRef.current) Object.assign(cam, was);
      framedRef.current = framed;
    };
  }, [cancelFly, coverTo]);

  // A6: where the camera came to rest. Each drawn frame compares the camera with the last one;
  // a move restarts the wait, and SETTLE_MS without one reads the chapter in the lens.
  const [settledAt, setSettledAt] = React.useState(/** @type {number | string} */ (-1));
  React.useEffect(() => {
    if (typeof onFrame !== 'function' || !graph) return undefined;
    let timer = 0, seen = '';
    const rest = () => {
      timer = 0;
      const c = camRef.current, v = viewRef.current;
      if (!c || !v.W) return;
      // at the overview the list reads the view's own edges (pick.js viewSpan), by chapter
      const span = viewSpan(graph, c, v.W);
      const at = span ? graph.chapterOfVerse[span[0]] + '-' + graph.chapterOfVerse[span[1]] : nearbyChapter(graph, c, v.W);
      setSettledAt((was) => (was === at ? was : at));
    };
    const off = onFrame(() => {
      const c = camRef.current;
      if (!c) return;
      const now = c.x + ',' + c.ppv + ',' + viewRef.current.W;
      if (now === seen) return;
      seen = now;
      if (timer) clearTimeout(timer);
      timer = setTimeout(rest, SETTLE_MS);
    });
    return () => { off(); if (timer) clearTimeout(timer); };
  }, [onFrame, graph]);

  return {
    camRef, camVRef, lastRailRef, viewRef, focusRef, pathRef,
    frame, viewFor, zoomCapFor, yFrameFor, camFor, flyTo, seekTo, isFramed, cancelFly, hold, flownRef, settledAt, setCanvas, coverTo, stepCover,
  };
}
