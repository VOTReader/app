/* The Scripture Web's height law and camera. The GPU draws a thread along a curve and the CPU finds the thread under a
   finger on the same curve; the two must agree to the pixel, so the law stands here once: the vertex shader takes
   `arcShapeGLSL` word for word, pick.js calls arcShape and arcHeightAt.

   THE STRUCTURE LAW. A thread is the half-ellipse of its own span at every zoom (R = rx, A = rx x squash), and zoom is
   a magnifying glass on the dome. Its height is never bounded: a bounded one makes long threads level, and thousands of
   level runs pile up into a smear that does not move when one pans. Corbin: "I want to be able to see all the lines".
   So a thread wider than the frame leaves through the top, and the further up, the longer the threads. A verse's
   threads leave from points across its own cell, in the order of their far ends (footX).

   THE FLY-OVER LEG. Deep in, a thread with neither foot near the view draws thinner (FLYOVER_LEG_WIDTH, sw-ink.js) and
   never dimmer (arcAnchored, flyOverWidth). Nothing dims as the reader zooms; the chapter under the centre is lifted
   instead (web-frame.centreRange, the shader's uCentre).

   THE SPAN-INK LAW (`spanInkGLSL`). How heavy a thread is depends on its span alone, never on the zoom: short ones up
   to 1 + SHORT_GAIN, so they read first; a long one stays at the overview's hairline, widened only by its votes. */

/** Zoom (× fit) at which the semicircle→ceiling crossover starts and ends. */
export const LOCALIZE_START = 6;
export const LOCALIZE_END = 24;

/**
 * How far the change from the whole dome to its close-up has come: 0 at the overview, 1 well zoomed in.
 * @param {number} zoom — current scale as a multiple of fit-to-width
 * @returns {number} 0..1
 */
export function localizeFactor(zoom) {
  if (!(zoom > LOCALIZE_START)) return 0;
  const t = (Math.log2(zoom) - Math.log2(LOCALIZE_START)) /
            (Math.log2(LOCALIZE_END) - Math.log2(LOCALIZE_START));
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/**
 * How far an upright screen may stretch the dome above a half circle, or it would sit low with empty space above. Any
 * more, and it is a noodle.
 */
export const MAX_STRETCH = 2.2;

/**
 * The squash by which the widest arc fills the frame.
 * @param {number} ceil — usable height above the baseline, device px
 * @param {number} width — viewport width, device px
 */
export function squashFactor(ceil, width) {
  if (!(width > 0)) return 1;
  return Math.min(MAX_STRETCH, ceil / (width / 2));
}

/**
 * Clear ground on both sides, a share of the width: Genesis 1:1 and Revelation 22:21 keep their foot, dot and tap clear
 * of the glass's rounded edge.
 */
export const END_GUTTER = 0.008;
/** What is left between the gutters: the canon's share of the view at fit (fitPPV). */
export const FIT_SHARE = 1 - 2 * END_GUTTER;

/**
 * THE TAP RULE: from this width on a verse is easy to tap. The laws are measured against it and a flight lands no
 * deeper; the reader's own zoom goes on to VERSE_FILL.
 */
export const PPV_MAX_CSS = 44;

/**
 * The tap rule as a zoom. Past it a verse's threads go on separating, each from its own foot (footX).
 * @param {number} total - verses in the canon
 * @param {number} widthCss - viewport width in CSS px
 * @returns {number} multiple of fit
 */
export function maxZoomFor(total, widthCss) {
  const w = widthCss > 0 ? widthCss : 1;
  const t = total > 0 ? total : 1;
  const z = (PPV_MAX_CSS * t) / (w * FIT_SHARE);
  return z > 1 ? z : 1;
}

/** The share of the frame's width one verse fills at the camera's ceiling (the verse zoom). */
export const VERSE_FILL = 0.8;

/** How much heavier the lines are at the verse zoom than at the tap rule. */
export const VERSE_LIFT = 2.5;
/** CSS px a verse where the lift is whole: two octaves past PPV_MAX_CSS. */
export const VERSE_LIFT_FULL_CSS = PPV_MAX_CSS * 4;
/** CSS px a verse over which the verse's own words ease in under the baseline (overlay-renderer.js
 * drawPlates), and the baseline up to give them their lines (web-frame.js). */
export const PLATE_FROM = 96;
export const PLATE_FULL = 144;
/** @param {number} ppvCss  CSS px a verse @returns {number} how far in the words are, 0..1 */
export function plateShare(ppvCss) { return smoothstep(PLATE_FROM, PLATE_FULL, ppvCss); }

/**
 * Past the tap rule every thread is long against the frame, and the hairline too dim on black: every width eases up to
 * VERSE_LIFT, so the chosen line keeps its lead. 1 below PPV_MAX_CSS.
 * @param {number} ppvCss  CSS px a verse (the camera's ppv over the DPR)
 * @returns {number}
 */
export function verseLift(ppvCss) {
  if (!(ppvCss > PPV_MAX_CSS)) return 1;
  const t = smoothstep(Math.log2(PPV_MAX_CSS), Math.log2(VERSE_LIFT_FULL_CSS), Math.log2(ppvCss));
  return 1 + (VERSE_LIFT - 1) * t;
}

/**
 * THE CAMERA'S CEILING: one verse fills VERSE_FILL of the width. Never under the tap rule.
 * @param {number} total - verses in the canon
 * @param {number} widthCss - viewport width in CSS px
 * @returns {number} multiple of fit-to-width
 */
export function deepZoomFor(total, widthCss) {
  const t = total > 0 ? total : 1;
  const z = (VERSE_FILL * t) / FIT_SHARE;
  const tap = maxZoomFor(total, widthCss);
  return z > tap ? z : tap;
}

/**
 * The deepest a flight may land (go-to, a chosen connection, a name): the tap rule, or the reader's own zoom when that
 * is deeper.
 * @param {number} total @param {number} widthCss
 * @param {number} zoomNow - the camera's zoom now, a multiple of fit
 * @returns {number} multiple of fit-to-width
 */
export function flightCapFor(total, widthCss, zoomNow) {
  const tap = maxZoomFor(total, widthCss), deep = deepZoomFor(total, widthCss);
  const z = zoomNow > tap ? zoomNow : tap;
  return z < deep ? z : deep;
}

/** What every anchored ribbon reaches at the ceiling: 3:1 against black and parchment needs 0.83 and 0.85. */
export const ALPHA_DEEP = 0.90;

/** Anchored arcs per CSS px at which the deep alpha begins to be divided. At the ceiling it is never reached. */
export const DENSITY_K = 0.20;

/**
 * How hard crowding divides the deep alpha: a square root (0.5) left the middle zooms too bright. It cannot move the
 * ceiling, where the clamp wins.
 */
export const DENSITY_EXP = 0.57;

/** Widest stroke, CSS px. At depth votes drive width from 1.4 up to this. */
export const STROKE_DEEP_CSS = 2.4;

/** Narrowest stroke at depth, CSS px - the floor a 0.30-strength arc gets. */
export const STROKE_MIN_CSS = 1.4;

/** The overview's stroke, and the hairline a long thread is held to. */
export const STROKE_FIT_CSS = 0.9;

/**
 * Over so many doublings before the ceiling the crowding divisor eases to 1. There every verse is 44 px wide and its
 * threads fan out, so each is drawn alone whatever the count says; divided, a crowded chapter (Isaiah 53) fell under
 * the contrast floor.
 */
export const CEILING_EASE_OCTAVES = 2;

/**
 * 0 below the last CEILING_EASE_OCTAVES, 1 at PPV_MAX_CSS.
 * @param {number} ppvCss  CSS px a verse (the camera's ppv over the DPR); 0 or missing: 0
 */
export function ceilingEase(ppvCss) {
  if (!(ppvCss > 0)) return 0;
  const top = Math.log2(PPV_MAX_CSS);
  return smoothstep(top - CEILING_EASE_OCTAVES, top, Math.log2(ppvCss));
}

/**
 * The alpha and stroke law, one export for the screen and for what measures it. The ease only lifts. `ppvCss` is
 * required, so that nobody forgets it; 0 where there is no camera.
 * @param {number} zoom - multiple of fit-to-width
 * @param {number} localize - localizeFactor()
 * @param {number} anchoredPerCssPx - anchored arcs per CSS px of viewport width
 * @param {number} ppvCss - CSS px a verse (the camera's ppv over the DPR), for the ceiling's ease
 * @returns {{alpha:number, strokeWidthCss:number, voteMix:number}}
 */
export function ribbonStyle(zoom, localize, anchoredPerCssPx, ppvCss) {
  const l2 = Math.log2(zoom > 0 ? zoom : 1);
  const alpha = Math.min(0.075 + l2 * 0.028, 0.19);
  const strokeWidthCss = Math.min(STROKE_FIT_CSS + l2 * 0.16, STROKE_DEEP_CSS);
  const t = smoothstep(0.55, 1, localize);
  if (!(t > 0)) return { alpha, strokeWidthCss, voteMix: 0 };
  // Crowding decides, not zoom: deep in hardly anything overlaps and each ribbon needs its full alpha, while at 40x the
  // same value would be a neon fog.
  const per = anchoredPerCssPx > 0 ? anchoredPerCssPx : 0;
  const crowded = Math.max(1, Math.pow(per / DENSITY_K, DENSITY_EXP));
  const crowd = crowded + (1 - crowded) * ceilingEase(ppvCss);
  const deep = ALPHA_DEEP / crowd;
  return {
    alpha: alpha + (deep - alpha) * t,
    strokeWidthCss: strokeWidthCss + (STROKE_DEEP_CSS - strokeWidthCss) * t,
    voteMix: t,
  };
}

/** How far outside the viewport a thread's body still counts as in the frame,
 *  device px: the tessellation reaches this far past each side and the top. */
export const CLIP_MARGIN = 32;

/**
 * How far the drawn curve may stray from the true one. The samples are pushed out (arcPush) so that the chords lie on
 * both sides of it, with the fewest segments that stay within this (frameSegments).
 */
export const TESS_TOL_CSS = 0.25;
/** Most segments one thread may take (a safety rail: the frame bounds the
 *  count well under it, ~45 for a 1600 px frame at the overview). */
export const TESS_CAP = 255;
/** How far below the ruler's top a body still counts as in the frame, CSS px:
 *  the scissor's own device px plus the widest ribbon's half and skirt. */
export const FRAME_PAD_LOW_CSS = 3;

/**
 * The heights a thread must reach to touch the frame, device px above its baseline: from the ruler's top to the
 * frame's.
 * @param {number} base - the frame's baseline row, device px
 * @param {number} camY - the camera's height, device px (0 at the baseline)
 * @param {number} dpr
 * @param {number[] | Float64Array} [out] - receives [hLo, hHi] (a fresh array when not given)
 * @returns {number[] | Float64Array} [hLo, hHi]
 */
export function frameHeights(base, camY, dpr, out) {
  const y = camY > 0 ? camY : 0;
  const o = out || [0, 0];
  o[0] = y - FRAME_PAD_LOW_CSS * (dpr > 0 ? dpr : 1);
  o[1] = base + y + CLIP_MARGIN;
  return o;
}

const HALF_PI = Math.PI / 2;

/**
 * THE PIECE OF A THREAD THE FRAME SHOWS: its part [out[0], out[1]] of 0..pi, the ellipse's angle from the left foot;
 * false when none of it is there to see, and then it is not drawn, counted, labelled or picked.
 * The window's edges cut it in x; the heights cut each leg (sin(tc) = hHi / A, sin(td) = hLo / A). A crown above the
 * frame with both legs in it is sampled too, which costs segments and draws nothing wrong.
 * Angles as 2 asin(sqrt(u / 2)): acos(1 - u) loses the small ones near a foot in float32. MUST stay identical to
 * arcFrameTau in arcFrameGLSL below.
 * @param {number} x0 @param {number} x1 - the feet, device px (footX), x0 left
 * @param {number} width - viewport width, device px
 * @param {number} A - apex height (arcShape)
 * @param {number} hLo @param {number} hHi - frameHeights()
 * @param {number[] | Float64Array} out - receives the interval
 * @returns {boolean}
 */
export function arcFrameTau(x0, x1, width, A, hLo, hHi, out) {
  const r = (x1 - x0) * 0.5;
  const m = CLIP_MARGIN;
  if (!(r > 0) || x1 < -m || x0 > width + m || !(A > 0) || hLo > A || hHi < 0) return false;
  // the whole arch in the frame (every overview thread): what the cuts below give, without them
  if (x0 >= -m && x1 <= width + m && A <= hHi && hLo <= 0) { out[0] = 0; out[1] = Math.PI; return true; }
  // A foot inside the window is exactly 0 or pi, and a cut is read from the foot on its own side: a GPU's asin is not
  // exact near 0 and 1, and deep in the legs stood off the baseline.
  const ua = (-m - x0) / (2 * r), ua1 = (x1 + m) / (2 * r);
  const ub = (x1 - width - m) / (2 * r), ub1 = (width + m - x0) / (2 * r);
  const ta = ua <= 0 ? 0 : (ua <= ua1 ? 2 * Math.asin(Math.sqrt(ua)) : Math.PI - 2 * Math.asin(Math.sqrt(ua1)));
  const tb = ub <= 0 ? Math.PI : (ub <= ub1 ? Math.PI - 2 * Math.asin(Math.sqrt(ub)) : 2 * Math.asin(Math.sqrt(ub1)));
  const tc = hHi >= A ? HALF_PI : Math.asin(hHi / A);
  const td = hLo > 0 ? Math.asin(hLo / A) : 0;
  const l0 = ta > td ? ta : td, l1 = tb < tc ? tb : tc;
  const r0 = ta > Math.PI - tc ? ta : Math.PI - tc, r1 = tb < Math.PI - td ? tb : Math.PI - td;
  const left = l1 >= l0, right = r1 >= r0;
  if (!left && !right) return false;
  out[0] = left ? l0 : r0;
  out[1] = right ? r1 : l1;
  return true;
}

/**
 * How many segments a thread's piece takes, from its size on the screen, so that no point strays more than
 * TESS_TOL_CSS. Exact: a step dTau strays by at most tan^2(dTau / 4) max(r, A) once the samples are pushed out, so dTau
 * = 4 atan(sqrt(tol / max(r, A))). depth.test.js measures it.
 * @param {number} t0 @param {number} t1 - arcFrameTau's interval
 * @param {number} r - half the span on screen, device px
 * @param {number} A - apex height, device px
 * @param {number} dpr
 * @returns {number} 1..TESS_CAP
 */
export function frameSegments(t0, t1, r, A, dpr) {
  const m = r > A ? r : A;
  if (!(m > 0)) return 1;
  const tol = TESS_TOL_CSS * (dpr > 0 ? dpr : 1);
  const n = Math.ceil((t1 - t0) / (4 * Math.atan(Math.sqrt(tol / m))));
  return n < 1 ? 1 : (n > TESS_CAP ? TESS_CAP : n);
}

/** The same two laws as GLSL, for web-renderer.js's vertex stage (web-renderer.test.js, structure-law.test.js). */
export const arcFrameGLSL = `
vec2 arcFrameTau(float x0, float x1, float width, float A, float hLo, float hHi){
  float r = (x1 - x0)*.5;
  float m = ${glslFloat(CLIP_MARGIN)};
  if (r <= 0. || x1 < -m || x0 > width + m || A <= 0. || hLo > A || hHi < 0.) return vec2(1., 0.);
  if (x0 >= -m && x1 <= width + m && A <= hHi && hLo <= 0.) return vec2(0., ${glslFloat(Math.PI)});
  float ua = (-m - x0)/(2.*r), ua1 = (x1 + m)/(2.*r);
  float ub = (x1 - width - m)/(2.*r), ub1 = (width + m - x0)/(2.*r);
  float ta = ua <= 0. ? 0. : (ua <= ua1 ? 2.*asin(sqrt(ua)) : ${glslFloat(Math.PI)} - 2.*asin(sqrt(ua1)));
  float tb = ub <= 0. ? ${glslFloat(Math.PI)} : (ub <= ub1 ? ${glslFloat(Math.PI)} - 2.*asin(sqrt(ub)) : 2.*asin(sqrt(ub1)));
  float tc = hHi >= A ? ${glslFloat(HALF_PI)} : asin(hHi/A);
  float td = hLo > 0. ? asin(hLo/A) : 0.;
  float l0 = max(ta, td), l1 = min(tb, tc);
  float r0 = max(ta, ${glslFloat(Math.PI)} - tc), r1 = min(tb, ${glslFloat(Math.PI)} - td);
  bool left = l1 >= l0, right = r1 >= r0;
  if (!left && !right) return vec2(1., 0.);
  return vec2(left ? l0 : r0, right ? r1 : l1);
}
float arcPush(float dTau){
  float t = tan(dTau*.25);
  return t*t;
}`;
/** The top pass's chord tolerance, CSS px: the chosen line is 3 px of gold
 *  under a soft halo, and a 0.5 px chord reads on it as a facet. */
export const TOP_CHORD_TOL_CSS = 0.1;
/** The top pass's longest segment, CSS px, over the parameter's widest step. */
export const TOP_SEGMENT_CSS = 10;
/** The top pass's fewest segments for a thread on screen. */
export const TOP_SEGMENT_MIN = 16;

/**
 * Segments for one thread in the top pass (chosen, hovered, lit, the prophecies), so that no facet shows: the larger of
 * two bounds, then the cap.
 * BEND: a step dTau strays at most max(R, A) dTau^2 / 8 from its chord.
 * LENGTH: no segment longer than TOP_SEGMENT_CSS.
 * Several threads in one draw take the largest. One outside the window gets TOP_SEGMENT_MIN.
 * @param {number} x0 @param {number} x1 - the feet, device px (footX)
 * @param {number} width - viewport width, device px
 * @param {number} squash - squashFactor()
 * @param {number} dpr - device px per CSS px
 * @param {number} cap - most segments
 * @returns {number}
 */
export function topSegmentsFor(x0, x1, width, squash, dpr, cap) {
  const d = dpr > 0 ? dpr : 1;
  const left = Math.min(x0, x1), right = Math.max(x0, x1);
  const rx = (right - left) / 2;
  const top = cap > TOP_SEGMENT_MIN ? cap : TOP_SEGMENT_MIN;
  if (!(rx > 0)) return TOP_SEGMENT_MIN;
  const lo = Math.max(left, -CLIP_MARGIN), hi = Math.min(right, width + CLIP_MARGIN);
  if (!(hi > lo)) return TOP_SEGMENT_MIN;
  // arcShape(rx, squash) inline, so a frame's top pass allocates nothing
  const R = rx, A = rx * (squash > 0 ? squash : 1);
  const span = arcTauOf(hi, left, right) - arcTauOf(lo, left, right);
  const bound = Math.max(R, A, 1);
  const byBend = span * Math.sqrt(bound / (8 * TOP_CHORD_TOL_CSS * d));
  const byLength = (span * bound) / (TOP_SEGMENT_CSS * d);
  const want = Math.ceil(byBend > byLength ? byBend : byLength);
  return want < TOP_SEGMENT_MIN ? TOP_SEGMENT_MIN : (want > top ? top : want);
}

/**
 * The curve of a thread as two radii: R, half its span on the screen, and A = R x squash, at every zoom. MUST stay
 * identical to arcShape in arcShapeGLSL.
 * @param {number} rx - half the arc's on-screen span, device px
 * @param {number} squash - squashFactor(): the frame's own aspect
 * @returns {{R:number, A:number}}
 */
export function arcShape(rx, squash) {
  const r = rx > 0 ? rx : 0;
  const s = squash > 0 ? squash : 1;
  return { R: r, A: r * s };
}

/** The angle (0..pi, from the left foot) at a given x. MUST stay identical to arcTau in arcShapeGLSL. */
export function arcTauOf(x, left, right) {
  const rx = (right - left) / 2;
  if (!(rx > 0)) return 0;
  // acos(1 - 2 s) as 2 asin(sqrt(s)), from the nearer foot: see arcFrameTau.
  const sl = (x - left) / (2 * rx), sr = (right - x) / (2 * rx);
  return sl <= 0 ? 0 : (sr <= 0 ? Math.PI : (sl <= sr ? 2 * Math.asin(Math.sqrt(sl)) : Math.PI - 2 * Math.asin(Math.sqrt(sr))));
}

/**
 * The height of arcShapeGLSL's curve at x, for the finger and the labels.
 * @param {number} x - device px
 * @param {number} left @param {number} right - the feet
 * @param {number} A - apex height from arcShape()
 */
export function arcHeightAt(x, left, right, A) {
  const rx = (right - left) / 2;
  if (!(rx > 0) || !(A > 0)) return 0;
  const u = clamp1((left + rx - x) / rx);
  return A * Math.sqrt(1 - u * u);
}

/** -1..1 */
function clamp1(v) { return v < -1 ? -1 : (v > 1 ? 1 : v); }
/**
 * A JS number as a GLSL literal: every constant in a shader goes through here. GLSL does not take `1` for a float, and
 * String(1.0) is '1'. glsl-float.test.js watches over it.
 */
export function glslFloat(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) {
    throw new Error('glslFloat: not a finite number: ' + String(n));
  }
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

/**
 * The same two laws as GLSL, taken word for word by the vertex shader (web-renderer.test.js). arcTau gives the angle at
 * an x, so that the segments go to the piece on the screen; arcAt is the curve and its tangent.
 */
export const arcShapeGLSL = `
vec2 arcShape(float rx, float squash){
  float r = max(rx, 0.);
  float s = squash > 0. ? squash : 1.;
  return vec2(r, r*s);
}
float arcTau(float x, float left, float right){
  float rx = (right - left)*.5;
  if (rx <= 0.) return 0.;
  float sl = (x - left)/(2.*rx), sr = (right - x)/(2.*rx);
  return sl <= 0. ? 0. : (sr <= 0. ? ${glslFloat(Math.PI)} : (sl <= sr ? 2.*asin(sqrt(sl)) : ${glslFloat(Math.PI)} - 2.*asin(sqrt(sr))));
}
void arcAt(float tau, float left, float right, float A, out float x, out float h, out vec2 tg){
  float r = max((right - left)*.5, 0.);
  x = left + r*(1. - cos(tau));
  h = A*sin(tau);
  tg = vec2(r*sin(tau), -A*cos(tau));
}`;
/**
 * How far outside the viewport a foot may sit and still count as anchoring
 * its arc to the passage on screen. Device px, matching uRes.x's frame.
 */
export const FLYOVER_MARGIN = 24;

/**
 * 1 when a foot is within `margin` of the view, else 0: the shader's step() pair, both edges inside.
 * @param {number} x0 — left foot, device px
 * @param {number} x1 — right foot, device px
 * @param {number} width — viewport width, device px (the shader's uRes.x)
 * @param {number} [margin]
 * @returns {0|1}
 */
export function arcAnchored(x0, x1, width, margin = FLYOVER_MARGIN) {
  const near = (x) => (x >= -margin && x <= width + margin ? 1 : 0);
  return /** @type {0|1} */ (Math.max(near(x0), near(x1)));
}

/** GLSL's smoothstep, for the two laws that must mirror the shader exactly. */
export function smoothstep(e0, e1, x) {
  let t = (x - e0) / (e1 - e0);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

/**
 * The same two functions as GLSL ES 3.00, for the vertex shader to inline.
 * Kept beside their JS twins so the pair can never drift apart unnoticed.
 */
export const flyOverGLSL = `
float arcAnchored(float x0, float x1, float width){
  float m = ${glslFloat(FLYOVER_MARGIN)};
  return max(step(-m, x0)*step(x0, width + m),
             step(-m, x1)*step(x1, width + m));
}
float flyOverWidth(float anchored, float localize, float leg){
  return mix(1., mix(leg, 1., anchored), localize);
}`;

/* ── THE SPAN-INK LAW ──
   Drawn alike, the many long legs out-ink the short arcs they cross. The weight depends on the span and never on the
   zoom, and nothing is hidden or capped in height.
   The ramp's exponent: a span's t is pow(span / total, SPAN_T_EXP), as the shader colors it. */

/** The distance ramp's exponent: a span's t is pow(span / total, SPAN_T_EXP), the shader's colour input. */
export const SPAN_T_EXP = 0.40;
/**
 * The t over which a thread goes from short (1) to long (0): full ink to about 65 verses, none from about 111. Wider
 * lays a violet mesh of middle-sized arcs over the local domes.
 */
export const SHORT_T0 = 0.085;
export const SHORT_T1 = 0.105;
/** The ramp's t over which the centre chapter's lift eases out: about 10
 *  verses to 56, the w4 reach, so a 1-4 chapter arch is inked like any other and not lifted past it. */
export const CENTRE_T0 = 0.04;
export const CENTRE_T1 = 0.08;
/** The shortest spans' extra ink: their alpha times 1 + SHORT_GAIN, clamped to full ink. */
export const SHORT_GAIN = 4;

/**
 * A span's place on the distance ramp, 0..1. MUST stay identical to spanT in spanInkGLSL below.
 * @param {number} span  to - from, verses (either sign)
 * @param {number} total  verses in the canon
 */
export function spanT(span, total) {
  return Math.pow(Math.abs(span) / total, SPAN_T_EXP);
}

/**
 * One whole device px of line: thinner, the shader pays the width in alpha, and a lone leg falls under the contrast
 * floor.
 */
export const HAIRLINE_MIN_HALF = 0.5;

/** The law as GLSL ES 3.00, for the vertex shader to inline. */
export const spanInkGLSL = `
float spanT(float span, float total){
  return pow(abs(span)/total, ${glslFloat(SPAN_T_EXP)});
}
float spanShortness(float t){
  return 1. - smoothstep(${glslFloat(SHORT_T0)}, ${glslFloat(SHORT_T1)}, t);
}
float centreShortness(float t){
  return 1. - smoothstep(${glslFloat(CENTRE_T0)}, ${glslFloat(CENTRE_T1)}, t);
}
float spanGain(float shortness){
  return 1. + ${glslFloat(SHORT_GAIN)}*shortness;
}
float spanFitHalf(float widthFit, float wScale, float voteMix){
  return max(widthFit*.5*wScale/mix(1., ${glslFloat(STROKE_MIN_CSS / STROKE_DEEP_CSS)}, voteMix), ${glslFloat(HAIRLINE_MIN_HALF)});
}
float spanHalfWidth(float halfW, float fitHalf, float shortness){
  return mix(min(halfW, fitHalf), halfW, shortness);
}`;

/**
 * How far a point is from an arc, device px; Infinity outside its box. |F| / |grad F| of the ellipse: exact on the
 * curve and good a few px beside it, where a finger asks.
 * @param {number} px @param {number} py - query point, device px, y down
 * @param {number} x0 @param {number} x1 - the feet on the baseline
 * @param {number} base - baseline y, device px (the camera's y already added)
 * @param {number} A - apex height from arcShape()
 * @param {number} tol - hit tolerance, device px
 */
export function arcDistance(px, py, x0, x1, base, A, tol) {
  const rx = (x1 - x0) * 0.5;
  if (rx <= 0.25) return Infinity;
  const cx = x0 + rx;
  if (px < cx - rx - tol || px > cx + rx + tol) return Infinity;
  const v = base - py;
  if (!(A > 0) || v < -tol || v > A + tol) return Infinity;
  const u = (cx - px) / rx;
  const f = (v / A) * (v / A) + u * u - 1;
  const gx = (-2 * u) / rx;
  const gy = (2 * v) / (A * A);
  const gm = Math.hypot(gx, gy);
  if (gm < 1e-9) return Infinity;
  return Math.abs(f) / gm;
}

/**
 * The camera: verse index to device px along x, and a shift in y. The screen changes `x`, `y` and `ppv` in place during
 * a gesture, without React state.
 * `y`: how far the picture is shifted DOWN, so a positive one looks up into the sky; it scales with the zoom.
 * Only a caller that hands clampCamera and zoomAbout a `yf` has a y at all; else it stays 0, and a rail can never drift
 * off its baseline.
 */
export function createCamera(total) {
  return { x: total / 2, y: 0, ppv: 0, total };
}

/** Pixels-per-verse at which the whole canon fills the viewport between its gutters. */
export function fitPPV(cam, width) { return (width * FIT_SHARE) / cam.total; }

/**
 * @typedef {{base:number, ceil:number, squash:number, maxSpan:number}} YFrame
 * base — the baseline row, device px from the canvas top (the frame's top
 * edge is `base` above the baseline); ceil, squash — the law's frame;
 * maxSpan — the widest thread's span, verses (decode.maxSpanOf).
 */

/**
 * The top of the widest thread, device px above the baseline.
 * @param {{ppv:number, total:number}} cam @param {YFrame} yf
 */
export function apexMaxPx(cam, yf) {
  return arcShape((yf.maxSpan * cam.ppv) / 2, yf.squash).A;
}

/**
 * As the reader rises off the baseline the fly-over law lets go: up there the sky is made of threads without feet, and
 * they keep their full width. Only the leg's width reads this.
 * @param {number} localize - localizeFactor(zoom)
 * @param {number} camY - the camera's height, device px (0 at the baseline)
 * @param {number} ceil - the frame's ceiling, device px
 */
export function skyLocalize(localize, camY, ceil) {
  const rise = camY > 0 && ceil > 0 ? Math.min(1, camY / ceil) : 0;
  return localize * (1 - rise);
}

/**
 * The altitude ruler's marks: the heights the reader can name, in verses of
 * span, each drawn where a thread of that span would crown.
 */
export const ALTITUDE_MARKS = [
  { span: 30, name: 'a chapter' },
  { span: 1000, name: 'a book' },
  { span: 15000, name: 'a testament' },
  { span: 31102, name: 'the canon' },
];

/**
 * The span whose top stands h device px above the baseline; 0 at or below it.
 * @param {number} h @param {number} ppv @param {number} squash
 */
export function spanAtHeight(h, ppv, squash) {
  if (!(h > 0) || !(ppv > 0) || !(squash > 0)) return 0;
  return (2 * h) / (ppv * squash);
}

/**
 * The highest the camera may go: the widest thread's top at the frame's top. 0 at the overview.
 * @param {{ppv:number, total:number}} cam @param {YFrame} yf
 */
export function maxCamY(cam, yf) {
  const top = apexMaxPx(cam, yf) - yf.base;
  return top > 0 ? top : 0;
}

/**
 * Zoom within [fit, maxZoom x fit], the ends END_GUTTER inside the view, y within [0, maxCamY]. In place: it runs at
 * every frame of a gesture.
 * @param {{x:number, y?:number, ppv:number, total:number}} cam
 * @param {number} width — viewport width, device px
 * @param {number} maxZoom — multiple of fit
 * @param {YFrame} [yf] - absent: a 1-D camera
 */
export function clampCamera(cam, width, maxZoom, yf) {
  const min = fitPPV(cam, width);
  const max = min * (maxZoom || 5000);
  if (!(cam.ppv > 0)) cam.ppv = min;
  cam.ppv = Math.min(Math.max(cam.ppv, min), max);
  // half the view less its gutter, in verses: at fit both bounds are the canon's middle
  const half = (width * (0.5 - END_GUTTER)) / cam.ppv;
  const lo = Math.min(half, cam.total / 2);
  const hi = Math.max(cam.total - half, cam.total / 2);
  cam.x = Math.min(Math.max(cam.x, lo), hi);
  const top = yf ? maxCamY(cam, yf) : 0;
  cam.y = !(cam.y > 0) ? 0 : (cam.y > top ? top : cam.y);
  return cam;
}

/** Verse index → device px. */
export function verseToX(cam, width, verse) {
  return (verse - cam.x) * cam.ppv + width / 2;
}

/** Device px → verse index (fractional). */
export function xToVerse(cam, width, x) {
  return (x - width / 2) / cam.ppv + cam.x;
}

/**
 * Where a thread's foot stands in its verse's cell: in the order of its far end, by decode.fansOf's slot (-0.5..0.5, 0
 * for a lone one). The shader computes the same from aFanA / aFanB.
 * @param {{x:number, ppv:number}} cam @param {number} width - device px
 * @param {number} verse @param {number} fan - this foot's rank, -0.5..0.5
 */
export function footX(cam, width, verse, fan) {
  return verseToX(cam, width, verse + 0.5 + (fan || 0));
}

/**
 * A pointer's place in a screen that CSS turned by 90° clockwise: x = clientY, y = physicalWidth − clientX.
 * @param {number} clientX
 * @param {number} clientY
 * @param {number} physicalWidth — window.innerWidth (the portrait width)
 * @returns {{x:number, y:number}}
 */
export function rotatePointer(clientX, clientY, physicalWidth) {
  return { x: clientY, y: physicalWidth - clientX };
}

/**
 * Zoom about a point that stays under the finger. In the sky its height stays too; at rest the baseline does. Without
 * an anchorY the height is kept and clamped again.
 * @param {number} anchorX — device px to hold still
 * @param {number} factor — multiplicative zoom (>1 zooms in)
 * @param {YFrame} [yf] - the y frame, when the camera has one
 * @param {number} [anchorY] - device px from the frame's top to hold still, in the sky
 */
export function zoomAbout(cam, width, anchorX, factor, maxZoom, yf, anchorY) {
  const verse = xToVerse(cam, width, anchorX);
  const min = fitPPV(cam, width);
  const max = min * (maxZoom || 5000);
  const ppv0 = cam.ppv > 0 ? cam.ppv : min;
  const ppv1 = Math.min(Math.max(ppv0 * factor, min), max);
  const y0 = cam.y > 0 ? cam.y : 0;
  cam.ppv = ppv1;
  if (yf && y0 > 0 && typeof anchorY === 'number') {
    cam.y = (ppv1 / ppv0) * (yf.base + y0 - anchorY) + anchorY - yf.base;
  }
  clampCamera(cam, width, maxZoom, yf);
  cam.x = verse - (anchorX - width / 2) / cam.ppv;
  return clampCamera(cam, width, maxZoom, yf);
}
