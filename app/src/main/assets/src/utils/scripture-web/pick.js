/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/pick — Cluster F (bundle-d)

   "Tap any point on any line, whether at the peak of the curve or the
   beginning or ending" — this is that.

   No GPU readback, no ID buffer, no spatial index. Every arc is an analytic
   half-ellipse, so the distance from the finger to each curve is a closed
   form (geometry.arcDistance), and a bounding-box reject kills the vast
   majority before the maths runs. The shipped famous view is ~64k arcs, and
   the visible set is always far smaller than that because the density prefix
   and the bucket loop bound it.

   The one invariant that matters: this must use the SAME laws the vertex
   shader draws with. There are THREE of them, and geometry.js owns all.
   Height (geometry.arcShape, the half-ellipse of a thread's own span, its
   feet at geometry.footX) — or arcs become untappable exactly where they
   look tappable. A fly-over (geometry.arcAnchored + flyOverWidth) only
   thins, its alpha unchanged, so no thread the shader draws is refused a
   tap for it. Nothing is hidden (the structure law, 2026-09-21): every thread crossing
   the frame is drawn and pickable, so there is no third law. Visible equals
   pickable, in both directions: the picker and the label pass
   read the frame's visible set (frame-set.frameSet, E1), the set the
   renderer draws, so a thread whose body never reaches the frame is
   neither drawn nor tapped, labelled or counted.

   One exception, and it is the reader's own choice (A1, w2 digest item 7):
   while a thread or a range is chosen, the rest recede to the tap context
   and step back as targets too (focusedPickFilter). A tap beside the chosen
   line then lands on what reads as empty sky, and empty sky clears the
   choice; once it clears, every thread is a target again.
   ═══════════════════════════════════════════════════════════════════════ */

import {
  arcAnchored, arcDistance, arcShape, arcHeightAt, verseToX, xToVerse, footX, fitPPV, LOCALIZE_START,
} from './geometry.js';
import { bucketDrawCount, fansOf } from './decode.js';
import { walkDrawnRuns } from './chunk-walk.js';
import { prophecySet, frameSet, inFrame } from './frame-set.js';
import { kept, pairKept, filterMasksOf } from './filters.js';
import { strengthOf } from './focus-state.js';
import { chapterName } from '../chapter-name.js';

/** The most threads one pick returns: one past the eight a tap lists, so it can tell eight
 * threads from the nearest eight of more (s27.3). */
const PICK_MOST = 9;

/**
 * The threads nearest a point, the nearest first and at most `limit` of them. `offer` measures one against its curve as
 * the shader draws it (the half-ellipse of its own span, its feet in their verses' cells by rank, geometry.footX); its
 * object is made only once it is among the nearest, so the thousands that are not cost none.
 * @param {{x:number, y?:number, ppv:number, total:number}} cam @param {{width:number, base:number, squash:number}} view
 * @param {number} px @param {number} py @param {number} tol @param {number | undefined} limit
 */
function nearestTo(cam, view, px, py, tol, limit) {
  const { width, squash } = view;
  // The baseline as DRAWN: the camera's y shifts the whole picture down the
  // frame, so the curve the finger meets stands cam.y below the frame's base.
  const base = view.base + (cam.y > 0 ? cam.y : 0);
  const cap = Math.max(1, Math.min(limit || 4, PICK_MOST));
  const best = /** @type {any[]} */ ([]);
  const offer = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ fanA, /** @type {number} */ fanB,
    /** @type {number} */ index, /** @type {number} */ votes, /** @type {number | undefined} */ prophecy) => {
    const x0 = footX(cam, width, from, fanA);
    const x1 = footX(cam, width, to, fanB);
    // Cheap x-range reject before any ellipse maths.
    if (x1 < px - tol || x0 > px + tol) return;
    // Pickable iff painted: a fly-over draws thinner, never fainter
    // (geometry.flyOverWidth), so it is there to be tapped.
    const { A } = arcShape((x1 - x0) * 0.5, squash);
    const distance = arcDistance(px, py, x0, x1, base, A, tol);
    if (distance >= tol || (best.length === cap && distance >= best[best.length - 1].distance)) return;
    let at = best.length;
    while (at > 0 && best[at - 1].distance > distance) at--;
    best.splice(at, 0, { index, prophecy, distance, from, to, votes });
    if (best.length > cap) best.pop();
  };
  return { best, offer };
}

/** Does the web draw this thread at a density? @param {any} g @param {number} i @param {import('./decode.js').Density} density */
const drawnAt = (g, i, density) => g.buckets.some((/** @type {any} */ u) => i >= u.off && i < u.off + bucketDrawCount(u, density));

/**
 * Nearest arc to a screen point.
 *
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, y?:number, ppv:number, total:number}} cam
 * @param {{width:number, base:number, ceil:number, squash:number,
 *   localize:number, density:import('./decode.js').Density,
 *   rulerDepth?:number}} view
 * @param {number} px
 * @param {number} py
 * @param {number} tol — hit tolerance, device px
 * @returns {{ index:number, distance:number, from:number, to:number, votes:number }|null}
 */
export function pickArc(g, cam, view, px, py, tol) {
  return pickArcs(g, cam, view, px, py, tol, 1)[0] || null;
}

/** The lit sets already turned into lookups, by the (never mutated) array focus-state hands over. */
const LIT_SETS = new WeakMap();
function litSetOf(lit) {
  if (!lit || !lit.length) return null;
  let set = LIT_SETS.get(lit);
  if (!set) { set = new Set(lit); LIT_SETS.set(lit, set); }
  return set;
}

/**
 * Which threads are targets while something is chosen (A1): the ones the shader keeps lit
 * (web-renderer.js, its focus rule) - the chosen thread; a thread with a foot in the chosen range;
 * and a thread in the lit set (go-to's fan, verse mode). Null when nothing is chosen (no focusArc, no focusProphecy, no focusRange): then every
 * thread is a target. A chosen prophecy pair recedes the rest as an arc does (the shader's
 * `chosen` counts it), so it filters too: its own OpenBible arc, when it is one (`g` names it), is
 * the chosen thread. `index` -1 is a prophecy pair that is no arc (pickProphecy): only the range
 * law can keep it.
 * @param {{ focusArc?: number, focusProphecy?: number, focusRange?: (number[]|null),
 *   lit?: (ArrayLike<number>|null) }} view
 * @param {any} [g]  the decoded graph, for a chosen prophecy pair's arc
 * @returns {((index: number, from: number, to: number) => boolean) | null}
 */
export function focusedPickFilter(view, g) {
  const arc = view.focusArc != null ? view.focusArc : -1;
  const pair = view.focusProphecy != null ? view.focusProphecy : -1;
  const r = view.focusRange && view.focusRange[0] <= view.focusRange[1] ? view.focusRange : null;
  if (arc < 0 && pair < 0 && !r) return null;
  const lit = litSetOf(view.lit);
  const ps = pair >= 0 && g ? prophecySet(g) : null;
  const pairArc = ps && pair < ps.count ? ps.arcOf[pair] : -1;
  return (i, from, to) => {
    if (i >= 0 && (i === arc || i === pairArc)) return true;
    if (i >= 0 && lit && lit.has(i)) return true;
    if (!r) return false;
    return (from >= r[0] && from <= r[1]) || (to >= r[0] && to <= r[1]);
  };
}

/**
 * Nearest arcs to a screen point, retaining a small candidate set so dense
 * crossings can be disambiguated instead of silently choosing one line.
 * While something is chosen only the lit threads are candidates (focusedPickFilter).
 *
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, y?:number, ppv:number, total:number}} cam
 * @param {{width:number, base:number, ceil:number, squash:number,
 *   localize:number, density:import('./decode.js').Density,
 *   focusArc?:number, focusRange?:(number[]|null),
 *   lit?:(ArrayLike<number>|null)}} view
 * @param {number} px
 * @param {number} py
 * @param {number} tol
 * @param {number} [limit]
 * @returns {Array<{ index:number, distance:number, from:number, to:number, votes:number }>}
 */
export function pickArcs(g, cam, view, px, py, tol, limit) {
  const { density } = view;
  const { best, offer } = nearestTo(cam, view, px, py, tol, limit);
  const { fanA, fanB } = fansOf(g);
  const ppv = cam.ppv;
  const verseAtPoint = xToVerse(cam, view.width, px);
  // a verse of slack for the chunk cull: a foot stands anywhere in its verse's cell (footX)
  const verseTolerance = tol / ppv + 1;
  const chunkSize = g.chunkSize;
  const lo = verseAtPoint - verseTolerance, hi = verseAtPoint + verseTolerance;
  // the frame's visible set (E1): a thread the renderer did not draw is not there to tap
  const set = frameSet(g, cam, view);
  const target = focusedPickFilter(view, g);
  // but a lit one is drawn (frame-set.topSet) whatever the zoom, the strength and the filters leave out
  const lit = litSetOf(view.lit);

  for (const bucket of g.buckets) {
    const drawn = bucket.off + bucketDrawCount(bucket, density);
    walkDrawnRuns(bucket, bucketDrawCount(bucket, lit ? 'famous' : density), chunkSize, lo, hi, (start, end) => {
      for (let i = start; i < end; i++) {
        if (!(lit && lit.has(i)) && (i >= drawn || !inFrame(set, i) || !kept(g, i))) continue;
        if (target && !target(i, g.from[i], g.to[i])) continue;
        offer(g.from[i], g.to[i], fanA[i], fanB[i], i, g.votes[i], undefined);
      }
    });
  }
  return best;
}

/**
 * The prophecy class under a point (GL item 4): every g.prophecy pair is
 * drawn, always, at every density, by the top pass (web-renderer.js) on the
 * feet frame-set.prophecySet gives it, so it is pickable on the same curve.
 * A hit names the pair (`prophecy`, an index into g.prophecy) and the
 * OpenBible arc that joins the same verses (`index`, or -1 when none: 107 of
 * the asset's 132 pairs). Nearest first. While a line is chosen the class
 * recedes with the rest (frame-set.topSet) and steps back as targets too
 * (A1): only the chosen pair, a pair whose arc is a target
 * (focusedPickFilter) and the pairs the chosen range keeps lit are found.
 *
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, y?:number, ppv:number, total:number}} cam
 * @param {{width:number, base:number, squash:number, focusArc?:number, focusProphecy?:number,
 *   focusRange?:(number[]|null), lit?:(ArrayLike<number>|null)}} view
 * @param {number} px @param {number} py
 * @param {number} tol  device px
 * @param {number} [limit]
 * @returns {Array<{ prophecy:number, index:number, distance:number, from:number, to:number, votes:number }>}
 */
export function pickProphecy(g, cam, view, px, py, tol, limit) {
  const ps = prophecySet(g);
  if (!ps.count) return [];
  const { best, offer } = nearestTo(cam, view, px, py, tol, limit);
  const target = focusedPickFilter(view, g);
  const chosen = view.focusProphecy != null ? view.focusProphecy : -1;
  const lit = litSetOf(view.lit);
  for (let k = 0; k < ps.count; k++) {
    if (ps.twin[k] !== k) continue;   // a pair given twice is one thread, found as the first
    // a ghost is not there to tap (filters.js), unless it is lit
    if (!pairKept(g, k) && !(lit && lit.has(ps.arcOf[k] >= 0 ? ps.arcOf[k] : g.count + k))) continue;
    const i = ps.arcOf[k];
    if (target && k !== chosen && !target(i, ps.from[k], ps.to[k])) continue;
    offer(ps.from[k], ps.to[k], ps.fanA[k], ps.fanB[k], i, i >= 0 ? g.votes[i] : 0, k);
  }
  return best;
}

/**
 * The threads under a point, the tap's and the hover's candidate set: the
 * drawn arcs (pickArcs), an arc that is a prophecy pair flagged with it
 * (`prophecy`, its index in g.prophecy; -1 otherwise), and the prophecy pairs
 * the arcs did not bring (no arc, or one outside the density) as threads of
 * their own. Nearest first, at most `limit`; in a crowd (the whole web runs
 * hundreds of threads under a fingertip) a gold line counts a seventh of the
 * tolerance nearer (2 CSS px of a tap's 14), for it is the one line to be
 * seen there.
 *
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, y?:number, ppv:number, total:number}} cam
 * @param {{width:number, base:number, ceil:number, squash:number,
 *   localize:number, density:import('./decode.js').Density}} view
 * @param {number} px @param {number} py
 * @param {number} tol  device px
 * @param {number} [limit]
 * @returns {Array<{ index:number, prophecy:number, distance:number, from:number, to:number, votes:number }>}
 */
export function pickThreads(g, cam, view, px, py, tol, limit) {
  // the ruler band is the ruler's: the renderer scissors every thread pass at
  // the ruler's top (view.base, whatever cam.y), so a line sunk through it by
  // a camera looking up is not drawn there and is not picked there either
  if (py > view.base + tol) return [];
  const cap = Math.max(1, Math.min(limit || 4, PICK_MOST));
  const ps = prophecySet(g);
  const hits = pickArcs(g, cam, view, px, py, tol, cap).map((h) => {
    const k = ps.pairOf.get(h.index);
    return Object.assign(h, { prophecy: k === undefined ? -1 : k });
  });
  const reach = hits.length < cap ? 0 : tol / 7, at = (/** @type {any} */ h) => h.distance - (h.prophecy < 0 ? 0 : reach);
  for (const p of pickProphecy(g, cam, view, px, py, tol, cap)) {
    if (!hits.some((h) => h.prophecy === p.prophecy || (p.index >= 0 && h.index === p.index))) hits.push(p);
  }
  hits.sort((a, b) => at(a) - at(b));
  return hits.slice(0, cap);
}

/**
 * The drawn threads, in draw order: the set a label pass walks (Corbin's
 * brief, 2026-09-11: "when zoomed close, each line shows its source and
 * target beside it"). It IS the frame's visible set (frame-set.frameSet,
 * the renderer's), widest first, so a label is written for a line the
 * reader can see and never for one the shader skipped.
 *
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, y?:number, ppv:number, total:number}} cam
 * @param {{width:number, base:number, squash:number, density:import('./decode.js').Density, dpr?:number}} view
 * @param {number} limit — at most this many, so a dense screen bounds its own pass
 * @returns {number[]} instance indices
 */
export function visibleArcs(g, cam, view, limit) {
  const set = frameSet(g, cam, view);
  const cap = Math.max(0, Math.floor(limit));
  /** @type {number[]} */
  const out = [];
  // a ghost (filters.js) is drawn but not seen: it is not in the list
  for (let k = 0; k < set.count && out.length < cap; k++) if (kept(g, set.list[k])) out.push(set.list[k]);
  return out;
}

/**
 * @typedef {{ i:number, x0:number, x1:number, A:number, fromOn:boolean, toOn:boolean, anchored:boolean }} FeedThread
 *   i: the instance; x0, x1: its feet as drawn (footX), device px; A: its apex
 *   height (arcShape); fromOn / toOn: that foot stands on the frame (0..width);
 *   anchored: the shader's word (arcAnchored, a foot within the margin)
 */

/**
 * The label pass's feed for one frame (digest C2: "a label engine fed from
 * the visible list"): every drawn thread a reader can see on this frame, in
 * draw order, each with its feet and apex so the labeller ranks and places
 * without walking the curve again. Seen means some point of its drawn body
 * is in the sky - x in [0, width], y between the sky's top (view.inset) and
 * the baseline - which the half-ellipse answers in closed form: over the
 * frame's x range the height runs from its lower end to the apex (or the
 * higher end, when the apex is off the frame), and that range must meet
 * [camY, base + camY - inset]. A foot on the frame at camY 0 is always seen.
 *
 * This replaces walking visibleArcs for labels: that list is the CROSSING
 * set in bucket order, cut at a limit, so at the ceiling the label pass
 * stopped among fly-overs whose bodies were in the sky far above the frame
 * and labelled 22 of the 86 threads on screen (digest item 3). Here nothing
 * is cut by order: fly-overs (both feet off the frame) come only when asked
 * for, and only those whose bodies are in the frame.
 *
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, y?:number, ppv:number, total:number}} cam
 * @param {{width:number, base:number, squash:number, density:import('./decode.js').Density, inset?:number}} view
 * @param {{ flyovers?: boolean, limit?: number, only?: Set<number>|null }} [opts]  flyovers: include threads with
 *   neither foot on the frame; limit: a safety cap (default 50,000); only: the lit threads, named whatever the
 *   strength and the filters leave out
 * @returns {FeedThread[]}
 */
export function labelFeed(g, cam, view, opts) {
  /** @type {FeedThread[]} */
  const out = [];
  const width = view.width;
  eachLabelThread(g, cam, view, opts, (i, x0, x1, A, fromOn, toOn) => {
    out.push({ i, x0, x1, A, fromOn, toOn, anchored: arcAnchored(x0, x1, width) === 1 });
  });
  return out;
}

/**
 * labelFeed's walk without the list: `visit(i, x0, x1, A, fromOn, toOn)` for
 * every thread labelFeed would hold, in the same order, with nothing made
 * per thread. The overlay's chip pass ranks every foot on the frame this way
 * (some 17,000 threads at 6x) and keeps the few dozen that can win, so the
 * thousands that cannot cost no object. Returns how many it visited.
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, y?:number, ppv:number, total:number}} cam
 * @param {{width:number, base:number, squash:number, density:import('./decode.js').Density, inset?:number}} view
 * @param {{ flyovers?: boolean, limit?: number, only?: Set<number>|null }|null|undefined} opts  as labelFeed's
 * @param {(i:number, x0:number, x1:number, A:number, fromOn:boolean, toOn:boolean) => void} visit
 * @returns {number}
 */
export function eachLabelThread(g, cam, view, opts, visit) {
  const { width, squash, density } = view;
  if (!g || !g.count || !(width > 0)) return 0;
  const inset = view.inset > 0 ? view.inset : 0;
  const camY = cam.y > 0 ? cam.y : 0;
  // the sky, as heights above the DRAWN baseline (base + camY)
  const hLow = camY, hHigh = view.base + camY - inset;
  if (!(hHigh > hLow)) return 0;
  const flyovers = !!(opts && opts.flyovers);
  const limit = opts && opts.limit > 0 ? opts.limit : 50000;
  const only = (opts && opts.only) || null;
  const { fanA, fanB } = fansOf(g);
  const lo = xToVerse(cam, width, 0) - 1, hi = xToVerse(cam, width, width) + 1;
  const chunkSize = g.chunkSize;
  let n = 0;
  for (const bucket of g.buckets) {
    const full = walkDrawnRuns(bucket, bucketDrawCount(bucket, only ? 'famous' : density), chunkSize, lo, hi, (start, end) => {
      for (let i = start; i < end; i++) {
        if (only ? !only.has(i) : !kept(g, i)) continue;   // a ghost is not labelled (filters.js)
        const x0 = footX(cam, width, g.from[i], fanA[i]);
        const x1 = footX(cam, width, g.to[i], fanB[i]);
        if (x1 < 0 || x0 > width) continue;
        const fromOn = x0 >= 0 && x0 <= width, toOn = x1 >= 0 && x1 <= width;
        if (!fromOn && !toOn && !flyovers) continue;
        const { A } = arcShape((x1 - x0) * 0.5, squash);
        // a foot on the frame with the camera on the baseline is always seen (height 0 there,
        // the sky's floor); every other thread asks the curve
        if (!((fromOn || toOn) && hLow <= 0)) {
          const xa = x0 > 0 ? x0 : 0, xb = x1 < width ? x1 : width;
          const ha = arcHeightAt(xa, x0, x1, A), hb = arcHeightAt(xb, x0, x1, A);
          const cx = (x0 + x1) * 0.5;
          const hMax = cx >= xa && cx <= xb ? A : (ha > hb ? ha : hb);
          const hMin = ha < hb ? ha : hb;
          if (hMax < hLow || hMin > hHigh) continue;
        }
        visit(i, x0, x1, A, fromOn, toOn);
        if (++n >= limit) return true;
      }
      return false;
    });
    if (full) break;
  }
  return n;
}

/**
 * How many DRAWN arcs are anchored to the passage on screen.
 *
 * Not `stats.instances`, which counts what was submitted to the GPU: chunk
 * extents overlapping the viewport, 18,944 on desktop at the ceiling against
 * the 336 that actually paint — 50x off the population the eye sees. This
 * applies the shader's own arcAnchored law to the same instances the shader
 * draws, so the style law is fed the number a reader is looking at.
 *
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, ppv:number, total:number}} cam
 * @param {number} width — viewport width, device px
 * @param {import('./decode.js').Density} density
 * @returns {number}
 */
export function countAnchored(g, cam, width, density) {
  let n = 0;
  const { fanA, fanB } = fansOf(g);
  for (const bucket of g.buckets) {
    const end = bucket.off + bucketDrawCount(bucket, density);
    for (let i = bucket.off; i < end; i++) {
      // the feet as drawn (geometry.footX), so the count is the shader's
      if (arcAnchored(footX(cam, width, g.from[i], fanA[i]), footX(cam, width, g.to[i], fanB[i]), width)) n++;
    }
  }
  return n;
}

/**
 * Every arc touching a verse range — the focus set behind "show me this
 * chapter's whole web". Returns indices in draw order.
 *
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {number} lo
 * @param {number} hi
 * @param {import('./decode.js').Density} density
 * @param {number} [limit] stop after this many (0/undefined = no cap)
 */
export function arcsTouching(g, lo, hi, density, limit) {
  const out = [];
  for (const bucket of g.buckets) {
    const end = bucket.off + bucketDrawCount(bucket, density);
    for (let i = bucket.off; i < end; i++) {
      const a = g.from[i], b = g.to[i];
      if ((a >= lo && a <= hi) || (b >= lo && b <= hi)) {
        out.push(i);
        if (limit && out.length >= limit) return out;
      }
    }
  }
  return out;
}

/**
 * The prophecies fulfilled that touch a verse range and arcsTouching does not give, as thread ids
 * (focus-state.threadEnds): the pairs that are no arc, and those whose arc this density leaves out.
 * Their gold line is drawn at every density.
 * @param {any} g @param {number} lo @param {number} hi @param {import('./decode.js').Density} density
 * @returns {number[]}
 */
export function pairsTouching(g, lo, hi, density) {
  const ps = prophecySet(g);
  const out = [];
  for (let k = 0; k < ps.count; k++) {
    const a = ps.from[k], b = ps.to[k], i = ps.arcOf[k];
    if (ps.twin[k] !== k || !((a >= lo && a <= hi) || (b >= lo && b <= hi))) continue;
    if (i < 0) out.push(g.count + k);
    else if (!drawnAt(g, i, density)) out.push(i);
  }
  return out;
}

/** Every thread at a verse range: its arcs and its prophecies. @param {any} g @param {number} lo
 * @param {number} hi @param {import('./decode.js').Density} density @returns {number[]} */
export function threadsTouching(g, lo, hi, density) {
  return Array.from(arcsTouching(g, lo, hi, density, 0)).concat(pairsTouching(g, lo, hi, density));
}

/**
 * Of some threads (threadsTouching's), those the Filters sheet leaves on the web: its filters and its
 * Strength. One that is a prophecy too stays while either its thread or its prophecy does.
 * @param {any} g @param {number[]} ids @param {import('./decode.js').Density} density
 * @param {import('./filters.js').FilterMasks | null} [masks]  the ones in force on the graph, unless given
 * @returns {number[]} `ids` itself where nothing is left out
 */
export function threadsKept(g, ids, density, masks = filterMasksOf(g)) {
  if (!masks && density !== 'essential') return ids;
  const { pairOf } = prophecySet(g);
  const out = ids.filter((i) => {
    const k = i < g.count ? pairOf.get(i) : i - g.count;
    if (k !== undefined && (!masks || masks.pairs[k] === 1)) return true;
    return i < g.count && (!masks || masks.threads[i] === 1) && drawnAt(g, i, density);
  });
  return out.length < ids.length ? out : ids;
}

/**
 * The chapter under a point in the ruler strip below the baseline.
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, ppv:number, total:number}} cam
 * @param {{width:number, base:number, rulerDepth?:number}} view
 * @param {number} px
 * @param {number} py
 * @returns {number} chapter index, or -1
 */
export function pickChapter(g, cam, view, px, py) {
  const { width, base, rulerDepth } = view;
  if (py < base - 2 || py > base + (rulerDepth || 40)) return -1;
  const v = Math.floor(xToVerse(cam, width, px));
  if (!(v >= 0 && v < g.total)) return -1;
  return g.chapterOfVerse[v];
}

/**
 * The verse under a point, once zoomed far enough that verses are addressable.
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, ppv:number, total:number}} cam
 * @param {{width:number, base:number, rulerDepth?:number}} view
 * @param {number} px
 * @param {number} py
 * @returns {number} verse id, or -1
 */
export function pickVerse(g, cam, view, px, py) {
  const { width, base, rulerDepth } = view;
  if (py < base - 2 || py > base + (rulerDepth || 40)) return -1;
  const v = Math.floor(xToVerse(cam, width, px));
  if (!(v >= 0 && v < g.total)) return -1;
  return v;
}

/**
 * Resolve a verse id to a human reference.
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {number} verseId
 * @returns {{ bookId:string, bookTitle:string, abbr:string, chapter:number,
 *   verse:number, chapterIndex:number, label:string }}
 */
export function refOfVerse(g, verseId) {
  const ci = g.chapterOfVerse[verseId];
  const ch = g.chapters[ci];
  const book = g.books[ch[0]];
  const verse = verseId - ch[2] + 1;
  return {
    bookId: book.id,
    bookTitle: book.title,
    abbr: book.abbr,
    chapter: ch[1],
    verse,
    chapterIndex: ci,
    label: chapterName(book.title, ch[1] + ':' + verse),
  };
}

/**
 * The chapter under the frame's centre, as a verse range, once the reader is
 * past the overview (LOCALIZE_START x fit); null at the overview, where the
 * dome is the picture. It dims nothing: the lens that kept the rest at 0.35
 * is retired (Q2). The Nearby list and the screen's list eyebrow read it;
 * the emphasised centre chapter is web-frame.centreRange (the canvas area's
 * centre, with a hold), which agrees with this whenever no panel is open
 * and the camera is not inside a hold.
 *
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, ppv:number, total:number}} cam
 * @param {number} width - device px
 * @returns {[number, number]|null}
 */
export function lensRange(g, cam, width) {
  if (!g || !g.chapters || !g.chapters.length || !g.chapterOfVerse || !(width > 0) || !(cam.ppv > 0)) return null;
  const zoom = cam.ppv / fitPPV(cam, width);
  if (!(zoom >= LOCALIZE_START)) return null;
  const v = Math.floor(xToVerse(cam, width, width / 2));
  if (!(v >= 0) || v >= g.total) return null;
  const ci = g.chapterOfVerse[v];
  if (!(ci >= 0) || ci >= g.chapters.length) return null;
  return chapterRange(g, ci);
}

/**
 * The chapter the Nearby list reads (landing 15): lensRange's chapter once
 * the reader is past the overview, else the chapter under the frame's
 * centre - the same verse either way (cam.x IS the centre). -1 for an
 * empty graph.
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, ppv:number, total:number}} cam
 * @param {number} width - device px
 */
export function nearbyChapter(g, cam, width) {
  if (!g || !g.chapters || !g.chapters.length || !g.chapterOfVerse || !(g.total > 0)) return -1;
  const lens = lensRange(g, cam, width);
  const v = lens ? lens[0] : Math.max(0, Math.min(g.total - 1, Math.round(cam.x)));
  const ci = g.chapterOfVerse[v];
  return ci >= 0 && ci < g.chapters.length ? ci : -1;
}

/**
 * The verses in view at the overview, where no one chapter leads (lensRange null): what the List
 * reads there, first and last inclusive. Null past it, where the List reads the chapter.
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {{x:number, ppv:number, total:number}} cam
 * @param {number} width - device px
 * @returns {[number, number] | null}
 */
export function viewSpan(g, cam, width) {
  if (!g || !(g.total > 0) || !(width > 0) || lensRange(g, cam, width)) return null;
  const at = (/** @type {number} */ px) => Math.max(0, Math.min(g.total - 1, Math.floor(xToVerse(cam, width, px))));
  return [at(0), at(width)];
}

/**
 * The threads of a verse range for a list a reader walks: what its card counts (threadsKept), the
 * strongest first, the shorter first among equals; prophecies that are no arc keep their studies' order.
 * @param {any} g @param {number} lo @param {number} hi
 * @param {import('./decode.js').Density} density
 * @param {import('./filters.js').FilterMasks | null} [masks]
 * @returns {number[]} thread ids (focus-state.threadEnds)
 */
export function nearbyThreads(g, lo, hi, density, masks) {
  const span = (/** @type {number} */ i) => (i < g.count ? Math.abs(g.to[i] - g.from[i]) : 0);
  return threadsKept(g, threadsTouching(g, lo, hi, density), density, masks)
    .sort((i, j) => strengthOf(g, j) - strengthOf(g, i) || span(i) - span(j) || i - j);
}

/**
 * First and last verse ids of a chapter, inclusive.
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {number} chapterIndex
 * @returns {[number, number]}
 */
export function chapterRange(g, chapterIndex) {
  const ch = g.chapters[chapterIndex];
  return [ch[2], ch[2] + ch[3] - 1];
}

/** Screen x of a verse — re-exported so callers need only this module. */
export { verseToX, xToVerse };
