/* The Scripture Web's frame and what its renderer is told: view, camera and mode in, plain objects out
   (web-frame.test.js). In bundle-d, for use-web-camera.js. */

import {
  fitPPV, localizeFactor, squashFactor, MAX_STRETCH, deepZoomFor, flightCapFor, LOCALIZE_START, plateShare, smoothstep,
} from './geometry.js';
import { restOf } from './focus-state.js';

/**
 * The part of the canvas the web is drawn in, in device px, with the pixel ratio: all of it, or what an open panel
 * leaves (areaOf), so that nothing chosen lies under the panel. fullW: the canvas's own width, by which the controls
 * are laid out. Cover: the CSS px an open panel takes at the right and at the bottom.
 * @typedef {{ W: number, H: number, DPR: number, fullW?: number, fullH?: number }} View
 */
/** @typedef {{ right: number, bottom: number }} Cover  CSS px an open panel takes at the right, or at the foot */
/** @typedef {{ base: number, ceil: number, ruler: number }} Frame  device px */

/** Height reserved below the baseline for the ruler + book names, CSS px. */
export const RULER_H = 74;
/**
 * The ruler's depth on a PC, CSS px: with this the band ends right over the legend. What the deep zoom adds fits in by
 * closer gaps (stackRows). Phones and My Web have RULER_H.
 */
export const RULER_PC = 180;
/**
 * How far the baseline rises for the verses' words under it, CSS px: on a phone on its side they would be cut by the
 * buttons. On a phone it rises as the ticks and numbers come in (RISE_FROM to RISE_FULL, CSS px a verse).
 */
export const PLATE_RISE = 36;
const RISE_FROM = 2, RISE_FULL = 4.5;

/**
 * As deep as one verse at VERSE_FILL of the frame (geometry.deepZoomFor): a verse's links stand apart in its cell. 4000
 * until the graph is there.
 * @param {{ total: number } | null | undefined} graph
 * @param {View} v
 * @returns {number}
 */
export function maxZoomOf(graph, v) {
  return graph ? deepZoomFor(graph.total, (v.W || 1) / (v.DPR || 1)) : 4000;
}

/**
 * How deep a flight goes (geometry.flightCapFor): 44 CSS px a verse, or where the reader is when that is deeper. 4000
 * until the graph is there.
 * @param {{ total: number } | null | undefined} graph
 * @param {View} v
 * @param {{ ppv: number, total: number } | null | undefined} cam
 * @returns {number}
 */
export function flightCapOf(graph, v, cam) {
  if (!graph) return 4000;
  const w = v.W || 1;
  const zoom = cam && cam.ppv > 0 ? cam.ppv / fitPPV({ total: graph.total }, w) : 1;
  return flightCapFor(graph.total, w / (v.DPR || 1), zoom);
}

/** How long the web takes to make room for the panel, and to take it back, ms: the panel's own slide. */
export const COVER_MS = 260;

/**
 * In whole device px, never less than one.
 * @param {{ W: number, H: number, DPR: number }} full  the canvas
 * @param {Cover} cover
 * @returns {View}
 */
export function areaOf(full, cover) {
  const s = full.DPR || 1;
  return {
    W: full.W > 0 ? Math.max(1, Math.round(full.W - cover.right * s)) : 0,
    H: full.H > 0 ? Math.max(1, Math.round(full.H - cover.bottom * s)) : 0,
    DPR: full.DPR, fullW: full.W, fullH: full.H,
  };
}

/**
 * When the view changes its size: the same multiple of fit about the same middle, and the height goes with the arcs'.
 * @param {{ ppv: number, y?: number, total: number } | null} cam
 * @param {View} was @param {View} now
 * @param {boolean} personal
 */
export function keepView(cam, was, now, personal) {
  if (!cam || !(cam.ppv > 0) || !(was.W > 0) || !(now.W > 0)) return;
  const k = now.W / was.W;
  cam.ppv *= k;
  if (cam.y > 0) {
    const a = squashFactor(webFrame(was, personal).ceil, was.W), b = squashFactor(webFrame(now, personal).ceil, now.W);
    cam.y *= a > 0 ? (k * b) / a : k;
  }
}

/**
 * `k` of the way (0..1), eased out: the panel and the web move by the one number.
 * @param {Cover} from @param {Cover} to @param {number} k
 * @returns {Cover}
 */
export function coverAt(from, to, k) {
  if (!(k < 1)) return to;
  const e = 1 - Math.pow(1 - (k > 0 ? k : 0), 3);
  return { right: from.right + (to.right - from.right) * e, bottom: from.bottom + (to.bottom - from.bottom) * e };
}

/**
 * On a wide screen the dome fills the height; on a tall one dome and ruler stand together in what is left over, not at
 * the bottom edge.
 * @param {View} v
 * @param {boolean} personal  My Web: two rails and no dome
 * @param {number} [ppv]  the canon camera's, device px a verse: zoomed in, the baseline rises
 * (PLATE_RISE); absent, the frame at rest
 * @returns {Frame}
 */
export function webFrame(v, personal, ppv) {
  // There the controls are at the BOTTOM, and the ruler must end above them.
  const narrow = ((v.fullW || v.W) / (v.DPR || 1)) <= 560;
  // Wide screens reserve the legend/credit line too, or the staggered book
  // labels print straight through it (the "legends colliding" report).
  const tall = (v.H / (v.DPR || 1)) > 500;
  const ruler = (narrow ? RULER_H + 104 : !personal && tall ? RULER_PC : RULER_H + 26) * v.DPR;
  const avail = v.H - ruler;
  if (personal) {
    // No dome to centre — the rails want the whole frame, less the strip the
    // legend and credit occupy along the bottom.
    const base = avail - 20 * v.DPR;
    return { base, ceil: base * 0.985, ruler };
  }
  const domeH = Math.min(avail, (v.W / 2) * MAX_STRETCH);
  // More of the free room above (0.72) than below, or there is a dead band over the controls.
  const base = Math.min(avail, domeH + Math.max(0, avail - domeH) * 0.72);
  const ppvCss = ppv ? ppv / (v.DPR || 1) : 0;
  const rise = PLATE_RISE * v.DPR * (tall ? plateShare(ppvCss) : smoothstep(RISE_FROM, RISE_FULL, ppvCss));
  return { base: base - rise, ceil: domeH * 0.985, ruler: ruler + rise };
}

/**
 * What the renderer is told for one frame, from focus-state.js:
 * focusArc the chosen arc, -1 for none or when a prophecy pair is chosen
 * focusProphecy the chosen pair's index in g.prophecy, or -1
 * focusRange the lit verses, [lo, hi] or null
 * hoverArc, hoverProphecy under a resting pointer, or -1; dims nothing
 * lit, bright, litKey the lit arcs (Int32Array or null), those in full gold (null: all), and their key: a renderer
 * uploads them when it changes
 * scene, rest what the picture is about, and how much of its ink the rest keeps (restOf)
 * path, side, pathKey the reader's path (use-journey.js pathPicture): the way to here, the ways off it, and their key
 * stops the path's stops, or null
 * dpr v.DPR
 * The overlay reads the same object (paintCanonOverlay's fs.view).
 * @param {View} v
 * @param {{ ppv: number, y: number, total: number, x: number }} cam
 * @param {Frame} f  webFrame(v, …)
 * @param {import('./decode.js').Density} density
 * @param {Partial<import('./focus-state.js').Focus>} focus  focusRef.current
 * @param {{ ids: ArrayLike<number> | null, side?: ArrayLike<number> | null, key: string, stops?: any[] | null } | null} [path]
 * the camera hook's pathRef.current
 */
export function webViewArgs(v, cam, f, density, focus, path) {
  const prophecy = !!focus.prophecy && focus.arc >= 0;
  const way = path && path.ids && path.ids.length ? path.ids : null;
  const side = path && path.side && path.side.length ? path.side : null;
  return {
    width: v.W, height: v.H, base: f.base, ceil: f.ceil,
    squash: squashFactor(f.ceil, v.W),
    localize: localizeFactor(cam.ppv / fitPPV(cam, v.W)),
    // the camera's height, device px: the shader draws the baseline camY
    // below base and the picker reads the same off the camera
    camY: cam.y > 0 ? cam.y : 0,
    // device px per CSS px: the renderer, the picker and the overlay ask the
    // frame's visible set (frame-set.frameSet) with the same numbers (E1)
    dpr: v.DPR,
    density, rulerDepth: f.ruler,
    focusArc: prophecy ? -1 : focus.arc, focusRange: focus.range,
    focusProphecy: prophecy ? focus.arc : -1,
    hoverArc: focus.hover == null ? -1 : focus.hover,
    hoverProphecy: focus.hoverProphecy == null ? -1 : focus.hoverProphecy,
    lit: focus.lit || null, bright: focus.bright || null, litKey: focus.lit ? focus.litKey || '' : '',
    scene: focus.scene || '', rest: restOf(focus),
    path: way, side, pathKey: path && (way || side) ? path.key : '', stops: (path && path.stops) || null,
  };
}

/**
 * @typedef {{ chapterIndex: number, book: number, chapter: number, x0: number, x1: number, t: number }} CentreChapter
 * chapterIndex  into g.chapters; book: into g.books; chapter: its number (1-based)
 * x0, x1        its canon x range, half-open: verse v spans [v, v + 1), so x0 is
 * its first verse id and x1 one past its last (verseToX maps both)
 * t             the emphasis ease, 0..1: the GL draws the chapter's own arcs
 * wider and brighter by it (web-renderer.js, uCentreT), the overlay the wash
 */

/**
 * A chapter stays the centre while the view's centre is within it widened by this share, so that a pan along its edge
 * does not flicker. Of its width or the frame's, the narrower.
 */
export const CENTRE_HOLD = 0.15;

/**
 * The chapter under the view's centre, as verses, from LOCALIZE_START on; null at the overview. `prev` is kept by
 * CENTRE_HOLD.
 * @param {any} g  the decoded graph
 * @param {{ x: number, ppv: number, total: number }} cam
 * @param {number} width  the view, device px
 * @param {[number, number] | null} prev  last frame's centreRange, or null
 * @returns {[number, number] | null}
 */
export function centreRange(g, cam, width, prev) {
  if (!g || !g.chapters || !g.chapters.length || !g.chapterOfVerse || !(g.total > 0)) return null;
  if (!(width > 0) || !(cam && cam.ppv > 0)) return null;
  if (!(cam.ppv / fitPPV(cam, width) >= LOCALIZE_START)) return null;
  const cx = cam.x;
  if (prev && prev[0] <= prev[1]) {
    const hold = CENTRE_HOLD * Math.min(prev[1] + 1 - prev[0], width / cam.ppv);
    if (cx >= prev[0] - hold && cx < prev[1] + 1 + hold) return prev;
  }
  const v = Math.floor(cx);
  if (!(v >= 0) || v >= g.total) return null;
  const ci = g.chapterOfVerse[v];
  const ch = g.chapters[ci];
  if (!ch) return null;
  return [ch[2], ch[2] + ch[3] - 1];
}

/**
 * The centre chapter for one frame, or null where it does not apply. `lens`: its verses, from centreRange() or
 * pick.lensRange(). t eases in from 6x to 24x: its arcs are drawn wider and brighter, and nothing dims.
 * @param {any} g  the decoded graph
 * @param {[number, number] | null} lens  the chapter's inclusive verse range
 * @param {number} zoom  as a multiple of fit
 * @returns {CentreChapter | null}
 */
export function centreOf(g, lens, zoom) {
  if (!g || !g.chapters || !g.chapterOfVerse || !lens || !(lens[0] <= lens[1])) return null;
  const chapterIndex = g.chapterOfVerse[lens[0]];
  const ch = g.chapters[chapterIndex];
  if (!ch) return null;
  return { chapterIndex, book: ch[0], chapter: ch[1], x0: ch[2], x1: ch[2] + ch[3], t: localizeFactor(zoom) };
}

/**
 * The frame the canon camera moves its y inside (geometry.YFrame).
 * @param {View} v
 * @param {Frame} f
 * @param {number} maxSpan  the widest thread's span, verses (decode.maxSpanOf)
 */
export function webYFrame(v, f, maxSpan) {
  return { base: f.base, ceil: f.ceil, squash: squashFactor(f.ceil, v.W), maxSpan };
}

/** How long the rest of the web takes to recede to TAP_CONTEXT when a line is tapped, and to
 * come back when it is let go, ms (GL item 5). */
export const TAP_FADE_MS = 180;

/**
 * @typedef {{ value: number, from: number, target: number, t0: number, running: boolean }} TapFade
 * value   how far the rest of the web has receded, 0 (all of it at full ink) .. 1 (at TAP_CONTEXT)
 */

/**
 * The rest of the web recedes while something is chosen and comes back after, over `ms` (0 with reduced motion). A
 * change on the way goes on from where the fade is. Returns the next state.
 * @param {TapFade | null} prev  last frame's, or null for the first
 * @param {number} target  1 while something is chosen, else 0; or any share between
 * @param {number} now  ms (performance.now)
 * @param {number} [ms]  the fade's length, TAP_FADE_MS by default
 * @returns {TapFade}
 */
export function tapFadeStep(prev, target, now, ms) {
  const goal = target > 0 ? Math.min(1, target) : 0;
  const len = ms == null ? TAP_FADE_MS : ms;
  // the first frame starts where it should be: a web that opens with a choice is already receded
  if (!prev) return { value: goal, from: goal, target: goal, t0: now, running: false };
  let s = prev;
  if (goal !== prev.target) s = { value: prev.value, from: prev.value, target: goal, t0: now, running: true };
  if (!s.running) return s;
  const k = len > 0 ? Math.min(1, Math.max(0, (now - s.t0) / len)) : 1;
  const e = k * k * (3 - 2 * k);
  const value = s.from + (s.target - s.from) * e;
  return { value: k >= 1 ? s.target : value, from: s.from, target: s.target, t0: s.t0, running: k < 1 };
}
