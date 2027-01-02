/* The Scripture Web's graph, its canvas colours, its WebGL renderer and the frame's draw. The draw reads refs, never
   React state per frame; drawRef always holds the latest draw.
   The frame's visible set (frame-set.js) is asked for once, so the renderer, the picker and the labels find the same
   one. Nothing is copied per frame: arguments are kept objects, attributes are written only when they change. */

import { decodeGraph } from '../../utils/scripture-web/decode.js';
import { createCamera, clampCamera, fitPPV, ribbonStyle } from '../../utils/scripture-web/geometry.js';
import { frameSet } from '../../utils/scripture-web/frame-set.js';
import { maxZoomOf, centreOf, centreRange, tapFadeStep, TAP_FADE_MS } from '../../utils/scripture-web/web-frame.js';
import { focusState } from '../../utils/scripture-web/focus-state.js';
import { readChromeTokens } from '../../utils/scripture-web/palette.js';
import { ensureScriptureWebData } from '../../utils/scripture-web/web-data.js';
import { createRenderer, backingScale, backingSize, loseContext } from './web-renderer.js';
import { paintCanonOverlay, paintMyWebOverlay, publishRails } from './overlay-renderer.js';
import { railFrame } from './rail-renderer.js';
import { onWebFontReady } from '../../utils/scripture-web/label-engine.js';

/** How long after the camera's last move a frame still counts as in a gesture, ms. */
export const GESTURE_HOLD_MS = 150;

/** How far a device-pixel box may sit from the CSS box times the dpr (pixel snapping), device px. */
export const BOX_SNAP_PX = 2;

/**
 * Whether a browser walk is reading the frame (__swWalk, or a driven browser): the rails' JSON is published only then.
 */
export function walkOn() {
  return typeof globalThis.__swWalk !== 'undefined'
    || (typeof navigator !== 'undefined' && navigator.webdriver === true);
}

/**
 * Write an attribute (or, for a name starting --, a style property) only when its value changed since the last write
 * through the same cache.
 * @param {HTMLElement} el
 * @param {{ el: HTMLElement | null, vals: Record<string, string> }} cache
 * @param {string} name @param {string} value
 */
export function putAttr(el, cache, name, value) {
  if (cache.el !== el) { cache.el = el; cache.vals = Object.create(null); }
  if (cache.vals[name] === value) return;
  cache.vals[name] = value;
  if (name.charCodeAt(0) === 45 && name.charCodeAt(1) === 45) el.style.setProperty(name, value);
  else el.setAttribute(name, value);
}
const put = putAttr;

/**
 * One frame's step of the camera's motion: records the camera and returns whether it moved within GESTURE_HOLD_MS. The
 * first frame is at rest.
 * @param {{ seen: boolean, x: number, y: number, ppv: number, movedAt: number }} motion
 * @param {{ x: number, y?: number, ppv: number }} cam
 * @param {number} now  ms
 * @returns {boolean}
 */
export function gestureStep(motion, cam, now) {
  if (!motion.seen || cam.x !== motion.x || cam.y !== motion.y || cam.ppv !== motion.ppv) {
    if (motion.seen) motion.movedAt = now;
    motion.seen = true; motion.x = cam.x; motion.y = cam.y; motion.ppv = cam.ppv;
  }
  return now - motion.movedAt < GESTURE_HOLD_MS;
}

/**
 * The GL backing for a resize, device px: the ResizeObserver entry's device-pixel box where the browser gives one and
 * it is the CSS box at the dpr within BOX_SNAP_PX (headless Chrome's device emulation reports CSS px there); else the
 * CSS box times the dpr, rounded.
 * @param {ResizeObserverEntry | null} entry
 * @param {number} raw - window.devicePixelRatio
 * @param {number} dpr - the frame's dpr (raw, at most 3)
 * @param {number} cssW @param {number} cssH - the canvas's CSS box
 * @returns {{ W: number, H: number }}
 */
export function backingOf(entry, raw, dpr, cssW, cssH) {
  const box = entry && raw <= 3 && entry.devicePixelContentBoxSize && entry.devicePixelContentBoxSize[0];
  const w = cssW * dpr, h = cssH * dpr;
  const exact = !!box && box.inlineSize > 0 && box.blockSize > 0
    && Math.abs(box.inlineSize - w) <= BOX_SNAP_PX && Math.abs(box.blockSize - h) <= BOX_SNAP_PX;
  return { W: exact ? box.inlineSize : Math.round(w), H: exact ? box.blockSize : Math.round(h) };
}

/**
 * My Web's per-frame clamp: each rail's camera inside its own world. A rail has no height, so one carried over from the
 * canon web is dropped.
 * @param {any} cam  the Bible rail's camera
 * @param {any} camV  the Volumes rail's, or null
 * @param {number} W  the view's width, device px
 * @param {(c: any) => number} capFor  each camera's zoom ceiling
 */
export function clampRails(cam, camV, W, capFor) {
  if (cam) clampCamera(cam, W, capFor(cam));
  if (camV) clampCamera(camV, W, capFor(camV));
}

/**
 * The graph asset: null until it is decoded; loadError when it cannot be, or when the renderer throws (setLoadError).
 * retryLoad is the error panel's Try again.
 */
export function useWebGraph() {
  const [graph, setGraph] = React.useState(null);
  const [loadError, setLoadError] = React.useState(null);
  const [dataRetry, setDataRetry] = React.useState(0);

  // dataRetry is a dep so that Try again's refetch happens inside the effect that owns the subscription: otherwise
  // nobody holds its promise and the screen hangs on the loading line.
  React.useEffect(() => {
    let alive = true;
    ensureScriptureWebData(dataRetry > 0)
      .then((data) => {
        if (!alive) return;
        setGraph(decodeGraph(data));
      })
      .catch((e) => { if (alive) setLoadError(e && e.message ? e.message : String(e)); });
    return () => { alive = false; };
  }, [dataRetry]);

  const retryLoad = React.useCallback(() => { setLoadError(null); setDataRetry((n) => n + 1); }, []);
  return { graph, loadError, setLoadError, retryLoad };
}

/**
 * The chrome tokens the canvases paint with, in a ref the draw reads per frame.
 * @param {string|undefined} theme  settings.theme, so the in-app toggle re-reads
 * @param {() => void} schedule
 */
export function useChromeTokens(theme, schedule) {
  // read once: useRef(readChromeTokens()) would run getComputedStyle on every render
  const chromeRef = React.useRef(/** @type {ReturnType<typeof readChromeTokens>} */ (/** @type {any} */ (null)));
  if (chromeRef.current === null) chromeRef.current = readChromeTokens();
  // Watch the class on <body> as well as the settings prop: a theme change from anywhere else would leave the canvas in
  // the old colours.
  React.useEffect(() => {
    const reread = () => { chromeRef.current = readChromeTokens(); schedule(); };
    reread();
    if (typeof MutationObserver === 'undefined' || !document.body) return undefined;
    const mo = new MutationObserver(reread);
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, [theme, schedule]);
  return chromeRef;
}

/**
 * The renderer and the frame's draw. Everything it reads per frame comes in as refs and identity-stable callbacks. It
 * returns the no-WebGL state and its Try again, the rail-zoom pills' state, and the boxes the tap test reads.
 * The canvases stay the root's own size: the web is drawn in the view at their top left, which an open panel narrows,
 * so no canvas is resized while it moves.
 * @param {any} p
 */
export function useWebRenderer({
  graph, mode, density, setLoadError, resumeRef, glRef, uiRef, wrapRef, topbarRef,
  camRef, camVRef, viewRef, focusRef, viewFor, zoomCapFor, yFrameFor, setCanvas, stepCover, flownRef,
  chromeRef, personalRef, railOpts, drawRef, schedule, capFractionNow, textOfRef,
}) {
  const [noWebGL, setNoWebGL] = React.useState(false);
  // a live web's context lost for good, as against a device with no WebGL2 at all: the list then opens where the reader
  // was in the web
  const [glLost, setGlLost] = React.useState(false);
  // without WebGL2 the canon web is shown as a list; My Web stays drawn
  const listShown = noWebGL && mode !== 'personal';
  const [glRetry, setGlRetry] = React.useState(0);
  // `whole`: the canon zoomed in past its fit (the bottom bar's Whole web)
  const [railZoom, setRailZoom] = React.useState(/** @type {{ top: boolean, bottom: boolean, whole?: boolean }} */ ({ top: false, bottom: false }));
  const railZoomRef = React.useRef(railZoom);
  const rendererRef = React.useRef(null);
  // the renderer's arguments and the overlay's frame, filled in place every frame; the data-* attributes' last values
  const argsRef = React.useRef(/** @type {any} */ ({}));
  const overlayFsRef = React.useRef(/** @type {any} */ ({ hits: [] }));
  const attrRef = React.useRef({ el: /** @type {HTMLElement | null} */ (null), vals: Object.create(null) });
  // the camera as last drawn, when it last moved, and the settle frame's timer
  const motionRef = React.useRef({ seen: false, x: 0, y: 0, ppv: 0, movedAt: -1e9, timer: 0 });
  // the elevator's track (device px box and the height its top stands for), null when there is no sky to climb
  const elevatorRef = React.useRef(null);
  // the canon overlay's last painted frame, with the boxes it made tappable (fs.hits) for hitOverlay; null on My Web
  const overlayFrameRef = React.useRef(null);
  // The centre chapter's range last frame (web-frame.centreRange holds it while the centre stays near it); null on My
  // Web and at the overview.
  const centreRangeRef = React.useRef(null);
  // The tap's fade (web-frame.tapFadeStep): how far the rest of the web has receded while a line is chosen; null until
  // the first canon frame.
  const tapFadeRef = React.useRef(/** @type {import('../../utils/scripture-web/web-frame.js').TapFade | null} */ (null));
  const restFadeRef = React.useRef(/** @type {import('../../utils/scripture-web/web-frame.js').TapFade | null} */ (null));
  const reduceMotionRef = React.useRef(/** @type {MediaQueryList | null | undefined} */ (undefined));

  // one frame at the full backing once the camera has been still for GESTURE_HOLD_MS
  const settleLater = React.useCallback(() => {
    const m = motionRef.current;
    if (m.timer) return;
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const wait = () => {
      const left = m.movedAt + GESTURE_HOLD_MS - now();
      if (left > 0) { m.timer = window.setTimeout(wait, left + 1); return; }
      m.timer = 0;
      schedule();
    };
    m.timer = window.setTimeout(wait, GESTURE_HOLD_MS + 1);
  }, [schedule]);

  const draw = React.useCallback(() => {
    const g = graph, cam = camRef.current, r = rendererRef.current;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // a step of the room being made for a panel, before anything reads the view
    if (stepCover && stepCover(now)) schedule();
    const v = viewRef.current;
    // My Web draws in Canvas2D and needs no GL renderer
    if (!g || !cam || !v.W || (!r && mode !== 'personal')) return;
    const wrap = wrapRef.current;
    const attrs = attrRef.current;
    const zoom = cam.ppv / fitPPV(cam, v.W);
    /* The zoom's own input, for the browser walks: one that reads pixels after zoom steps must first know that the
       steps took. */
    // My Web has no height, so one carried over from the canon web is dropped here, before the attribute below: the
    // published height is the drawn one.
    const camV = mode === 'personal' ? camVRef.current : null;
    if (mode === 'personal') clampRails(cam, camV, v.W, zoomCapFor);
    // The centre chapter: past the overview, the one under the view's centre, held while a pan stays near it. Computed
    // once a frame, so the renderer and the overlay get the same one; My Web has none.
    const lens = mode === 'personal' ? null : centreRange(g, cam, v.W, flownRef && flownRef.current ? null : centreRangeRef.current);
    centreRangeRef.current = lens;
    if (wrap) {
      put(wrap, attrs, 'data-ppv-css', (cam.ppv / v.DPR).toPrecision(4));
      // the camera's height, device px, for the walks (0 at the baseline)
      put(wrap, attrs, 'data-cam-y', (cam.y > 0 ? cam.y : 0).toFixed(1));
      // the centre chapter's verse range, for the walks
      put(wrap, attrs, 'data-lens', lens ? lens[0] + '-' + lens[1] : '');
    }
    if (wrap && camV) put(wrap, attrs, 'data-ppv-vot', (camV.ppv / v.DPR).toPrecision(4));
    const chrome = chromeRef.current;
    const base = viewFor();
    const glc = glRef.current;
    if (mode === 'personal') {
      // My Web has no elevator: a track kept from the canon would take every tap and drag at the rails' right edge
      elevatorRef.current = null;
      overlayFrameRef.current = null;
      if (wrap) { put(wrap, attrs, 'data-elevator', ''); put(wrap, attrs, 'data-altitude', ''); put(wrap, attrs, 'data-altitude-span', ''); }
      // My Web is Canvas2D over the GL surface, cleared once to the ground colour at the full backing.
      if (r) {
        const fw = v.fullW || v.W, fh = v.fullH || v.H;
        if (glc && (glc.width !== fw || glc.height !== fh)) { glc.width = fw; glc.height = fh; }
        r.clear(chrome.bg);
      } else if (glRef.current) {
        // no WebGL2: the ground is the GL canvas's own CSS background
        glRef.current.style.background = chrome.bg;
      }
      const uic = uiRef.current;
      const ctx = uic && uic.getContext('2d');
      if (ctx) {
        const p = personalRef.current;
        const ro = railOpts();
        ro.hoverIndex = focusRef.current.hover;
        ro.focusIndex = focusRef.current.arc;
        // which list each indexes: the reader's links, or Timothy's notes
        ro.hoverUnderlay = focusRef.current.hoverUnderlay;
        ro.focusUnderlay = focusRef.current.underlay;
        ro.shelf = focusRef.current.shelf;
        ro.capFraction = capFractionNow();
        // the walk's knob (e2e-myweb-colour): a number here overrides the context's alpha ceiling; unset in the app
        ro.contextCeiling = typeof globalThis.__swContextCeiling === 'number' ? globalThis.__swContextCeiling : undefined;
        // the walk's knob (e2e-myweb --glow): false draws no glow; unset in the app
        ro.contextGlow = globalThis.__swContextGlow === false ? false : undefined;
        overlayFrameRef.current = /** @type {any} */ ({ v, hits: paintMyWebOverlay(ctx, { personal: p, g, cam, view: base, v, chrome, rail: ro }) });
        if (wrap) put(wrap, attrs, 'data-cap-fraction', String(ro.capFraction));
        // the rails' JSON is for the walks; the CSS the rails' chrome sits by is always set
        if (walkOn()) publishRails(ro, p, g, cam, camV, v, wrap);
        else if (wrap && ro && ro.width) {
          const rails = railFrame(v, ro.base);
          put(wrap, attrs, '--sw-rail-top', (rails.topY / v.DPR).toFixed(0) + 'px');
          put(wrap, attrs, '--sw-rail-bottom', (rails.bottomY / v.DPR).toFixed(0) + 'px');
        }
        // per frame: set only when the answer changes
        const rz = { top: !!camV && camV.ppv > fitPPV(camV, v.W) * 1.02, bottom: cam.ppv > fitPPV(cam, v.W) * 1.02 };
        if (rz.top !== railZoomRef.current.top || rz.bottom !== railZoomRef.current.bottom) { railZoomRef.current = rz; setRailZoom(rz); }
      }
      return;
    }
    // The frame's visible set, asked once: the renderer draws it, and the picker and the labels find the same one. Its
    // anchored count is the crowding law's.
    const set = frameSet(g, cam, base);
    // set only when the answer changes
    const whole = zoom > 1.02;
    if (whole !== !!railZoomRef.current.whole) { railZoomRef.current = { ...railZoomRef.current, whole }; setRailZoom(railZoomRef.current); }
    const perCssPx = base.localize > 0 ? set.anchored / ((v.W || 1) / (v.DPR || 1)) : 0;
    // the crowd's ease reads the CSS px a verse
    const style = ribbonStyle(zoom, base.localize, perCssPx, cam.ppv / (v.DPR || 1));
    const centre = centreOf(g, lens, zoom);
    // a tap makes the rest recede to TAP_CONTEXT, eased; never a hover
    const tapTarget = base.focusArc >= 0 || base.focusProphecy >= 0 || !!base.focusRange || base.scene === 'path' ? 1 : 0;
    if (reduceMotionRef.current === undefined) {
      reduceMotionRef.current = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    }
    const still = !!(reduceMotionRef.current && reduceMotionRef.current.matches);
    const tap = tapFadeStep(tapFadeRef.current, tapTarget, now, still ? 0 : TAP_FADE_MS);
    tapFadeRef.current = tap;
    // and the share it keeps there, from one scene to the next: held while the web comes back, and taken at once when
    // nothing had receded yet
    const share = tapTarget ? tapFadeStep(tap.value > 0 && restFadeRef.current ? restFadeRef.current : null, base.rest, now, still ? 0 : TAP_FADE_MS)
      : restFadeRef.current;
    restFadeRef.current = share;
    if (tap.running || (share && share.running)) schedule();
    // while the camera moves, a dense screen's GL backing keeps GESTURE_DPR device px per CSS px; the frame after it
    // settles is whole
    const moving = gestureStep(motionRef.current, cam, now);
    const scale = backingScale(v.DPR, moving);
    if (scale < 1) settleLater();
    const bw = backingSize(v.fullW || v.W, scale), bh = backingSize(v.fullH || v.H, scale);
    if (glc && (glc.width !== bw || glc.height !== bh)) { glc.width = bw; glc.height = bh; }
    // filled in place: the view (the focus, hover and lit set with it), then the frame's own
    const args = argsRef.current;
    for (const k in base) args[k] = base[k];
    args.centre = centre; args.tapFade = tap.value; args.rest = share ? share.value : base.rest;
    args.camX = cam.x; args.ppv = cam.ppv;
    args.strokeWidth = style.strokeWidthCss * v.DPR;
    args.alpha = style.alpha;
    args.voteMix = style.voteMix;
    args.dpr = v.DPR;
    args.density = density; args.bg = chrome.bg;
    args.scale = scale;
    r.draw(args);
    // the labels' sky starts under the top chrome (layout metrics, so the rotated portrait root measures the same; 0
    // when the chrome is hidden)
    const tb = topbarRef.current;
    const inset = tb && tb.offsetHeight ? (tb.offsetTop + tb.offsetHeight) * v.DPR : 0;
    const uic = uiRef.current;
    // filled in place; hitOverlay reads the last one
    const fs = overlayFsRef.current;
    fs.g = g; fs.cam = cam; fs.view = base; fs.v = v; fs.chrome = chrome;
    fs.canvasH = uic ? uic.height : 0; fs.inset = inset; fs.yFrame = yFrameFor(cam);
    fs.density = density; fs.focusArc = base.focusArc;
    fs.centre = centre;
    // a verse's text for the verse zoom's plates, or none
    fs.textOf = (textOfRef && textOfRef.current) || null;
    const painted = paintCanonOverlay(uic ? uic.getContext('2d') : null, fs);
    fs.hits = painted.hits;
    overlayFrameRef.current = fs;
    elevatorRef.current = painted.elevator;
    if (wrap) {
      put(wrap, attrs, 'data-altitude', painted.marks.join(','));
      put(wrap, attrs, 'data-altitude-span', painted.altitudeSpan > 0 ? String(painted.altitudeSpan) : '');
      put(wrap, attrs, 'data-elevator', painted.elevator ? painted.elevator.at.toFixed(4) : '');
      put(wrap, attrs, 'data-thread-labels', String(painted.labels));
    }
  }, [graph, camRef, viewRef, mode, zoomCapFor, camVRef, viewFor, density, focusRef, yFrameFor, railOpts, capFractionNow,
    chromeRef, personalRef, topbarRef, uiRef, wrapRef, glRef, textOfRef, schedule, settleLater, stepCover, flownRef]);

  React.useEffect(() => { drawRef.current = draw; schedule(); }, [draw, schedule, drawRef]);
  // the settle timer goes with the screen
  React.useEffect(() => () => {
    const m = motionRef.current;
    if (m.timer) { clearTimeout(m.timer); m.timer = 0; }
  }, []);
  // the canvas's face arriving changes every width: one more frame
  React.useEffect(() => onWebFontReady(schedule), [schedule]);

  // listShown is a dep: the list unmounts the canvases, so the renderer that drew on them is disposed with them, and
  // the effect waits for Try again (glRetry). My Web without WebGL2 keeps its canvases: the camera and the size are set
  // up with no renderer.
  React.useEffect(() => {
    if (!graph || listShown) return;
    const glc = glRef.current, uic = uiRef.current;
    if (!glc || !uic) return;
    let renderer = null;
    let disposed = false;
    let lossTimer = 0;
    // A context lost and not yet restored. The 3 s below run only while the page is in view: in the background Android
    // gives no context back and the WebView's timers run on, so the reader would come back to the list.
    let lossPending = false;
    const waitForRestore = () => {
      if (lossTimer) { window.clearTimeout(lossTimer); lossTimer = 0; }
      if (!lossPending || disposed || document.visibilityState === 'hidden') return;
      lossTimer = window.setTimeout(() => {
        lossTimer = 0;
        if (!disposed && lossPending) { lossPending = false; setGlLost(true); setNoWebGL(true); }
      }, 3000);
    };
    const build = () => createRenderer(glc, graph, {
      // After a GPU reset every GL object is dead: rebuild the renderer on the same (restored) context. A rebuild that
      // throws or gets no context lands the reader on the list, never on a dead canvas.
      onContextRestored: () => {
        lossPending = false;
        if (lossTimer) { window.clearTimeout(lossTimer); lossTimer = 0; }
        if (disposed) return;
        const dead = renderer;
        renderer = null;
        rendererRef.current = null;
        try { if (dead) dead.dispose(); } catch (_e) { /* already dead */ }
        let next = null;
        try { next = build(); } catch (_e) { next = null; }
        if (!next) { setGlLost(true); setNoWebGL(true); return; }
        renderer = next;
        rendererRef.current = next;
        schedule();
      },
      // Chrome never restores a context after repeated resets, and draw() would return silently forever: 3 s in view,
      // then the list, whose Try again rebuilds.
      onContextLost: () => {
        if (disposed) return;
        lossPending = true;
        waitForRestore();
      },
    });
    try {
      renderer = build();
    } catch (e) {
      setLoadError(e && e.message ? e.message : String(e));
      return;
    }
    // No WebGL2: the canon web is read as a list, but My Web is Canvas2D, so the camera and the canvas size are set up
    // all the same.
    if (!renderer) setNoWebGL(true);
    rendererRef.current = renderer;
    // the canvas's one WebGL2 context (a restore rebuilds on this same object), released below when the canvas leaves
    // for good
    const ctx = renderer && renderer.gl;
    if (!camRef.current) {
      const back = resumeRef.current;
      if (back && back.cam && back.cam.total === graph.total) {
        camRef.current = Object.assign({}, back.cam);
        // the place comes back, the pointer's hover does not
        focusRef.current = focusState(Object.assign({}, back.focus, { hover: -1, hoverProphecy: -1, hoverUnderlay: false }));
      } else {
        camRef.current = createCamera(graph.total);
      }
    }

    /** @param {ResizeObserverEntry[]} [entries] */
    const resize = (entries) => {
      const raw = window.devicePixelRatio || 1;
      const dpr = Math.min(raw, 3);
      // the device-pixel box when the browser gives it: no rounding of a fractional CSS size
      const entry = entries && entries.length ? entries[entries.length - 1] : null;
      const { W, H } = backingOf(entry, raw, dpr, glc.clientWidth, glc.clientHeight);
      if (!W || !H) return;
      // The layout class from the root's own width: a rotated portrait phone is a wide screen, though every media query
      // still reports the narrow one.
      const wrap = wrapRef.current;
      if (wrap) wrap.classList.toggle('sw-narrow', glc.clientWidth <= 560);
      glc.width = uic.width = W;
      glc.height = uic.height = H;
      const cam = camRef.current;
      // the view is the canvas less an open panel: the cameras keep the verses they show, at the same multiple of fit
      setCanvas({ W, H, DPR: dpr });
      const v = viewRef.current;
      clampCamera(cam, v.W, maxZoomOf(graph, v), yFrameFor(cam));
      // a resize is not a gesture: the camera it leaves is the one last drawn
      const m = motionRef.current;
      m.x = cam.x; m.y = cam.y; m.ppv = cam.ppv;
      // the new size has just cleared the canvas: draw in this callback, or the frame shows blank between layout and
      // paint
      if (entries) drawRef.current(); else schedule();
    };
    resize();
    /** @type {MediaQueryList|null} */ let sharpness = null;
    const sharper = () => {
      if (sharpness) sharpness.removeEventListener('change', sharper);
      sharpness = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      sharpness.addEventListener('change', sharper);
      resize([]);
    };
    const ro = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(resize) : null;
    if (ro) {
      // a dpr change resizes the backing too; Safari has no such box, and a window moved to a sharper screen keeps its size there
      try { ro.observe(glc, { box: 'device-pixel-content-box' }); } catch (_e) { ro.observe(glc); sharper(); }
    }
    // without an observer the window's resize event stands in (an Event, not entries: schedule the frame)
    const onWindowResize = () => resize();
    if (!ro) window.addEventListener('resize', onWindowResize);
    const onRestored = () => schedule();
    glc.addEventListener('webglcontextrestored', onRestored);
    document.addEventListener('visibilitychange', waitForRestore);

    return () => {
      disposed = true;
      if (lossTimer) window.clearTimeout(lossTimer);
      if (ro) ro.disconnect(); else window.removeEventListener('resize', onWindowResize);
      if (sharpness) sharpness.removeEventListener('change', sharper);
      glc.removeEventListener('webglcontextrestored', onRestored);
      document.removeEventListener('visibilitychange', waitForRestore);
      // null after a restore that could not rebuild
      if (renderer) renderer.dispose();
      renderer = null;
      rendererRef.current = null;
      // The canvas left the document: its context goes now, as only GC frees it and Chrome force-loses the oldest past
      // some 16. A rebuild on the same, still connected canvas keeps its context: the next renderer draws on it.
      if (ctx && !glc.isConnected) loseContext(ctx);
    };
  }, [graph, listShown, schedule, glRetry, yFrameFor, camRef, camVRef, viewRef, focusRef, glRef, resumeRef, setLoadError, uiRef,
    wrapRef, drawRef, setCanvas]);

  // a fresh renderer on a fresh root
  const retryGL = React.useCallback(() => { setNoWebGL(false); setGlLost(false); setGlRetry((n) => n + 1); }, []);
  return { noWebGL, glLost, glRetry, retryGL, railZoom, elevatorRef, overlayFrameRef };
}
