/* The Canvas2D overlay (#ui) painted over the WebGL threads each frame: the ruler under the baseline, the labels at the
   threads' feet, the top scrim, the altitude ruler and elevator; on My Web the links and the book names.
   Without a context (jsdom) the altitude marks and the elevator's box are still computed. */

import {
  verseToX, xToVerse, arcShape, arcHeightAt, footX, fitPPV, maxCamY, ALTITUDE_MARKS, spanAtHeight, spanT, plateShare,
} from '../../utils/scripture-web/geometry.js';
import { refOfVerse, chapterRange, labelFeed, eachLabelThread } from '../../utils/scripture-web/pick.js';
import { threadEnds } from '../../utils/scripture-web/focus-state.js';
import { filterSerial } from '../../utils/scripture-web/filters.js';
import { fansOf } from '../../utils/scripture-web/decode.js';
import { distanceRampRGB } from '../../utils/scripture-web/palette.js';
import { placeRailLabelsRanked } from '../../utils/scripture-web/rail-labels.js';
import { css, ink, inkWidth, TAP_CONTEXT, LIT_BACK } from '../../utils/scripture-web/sw-ink.js';
import { citationsForVerse } from '../../utils/scripture-web/vot-citations.js';
import {
  canvasFont, fontPx, setFont, measure, boxesMeet, createGrid, placeRanked, ensureWebFont,
} from '../../utils/scripture-web/label-engine.js';
import { drawPersonalWeb, railFrame, segmentSpan } from './rail-renderer.js';
import { chapterName } from '../../utils/chapter-name.js';

/**
 * @typedef {object} CanonFrame
 * @property {any} g             the decoded graph
 * @property {any} cam           the canon camera
 * @property {any} view          the frame's render arguments (viewFor(): base, squash, localize, ...)
 * @property {import('../../utils/scripture-web/web-frame.js').View} v  the view, device px
 * @property {any} chrome        the chrome tokens (readChromeTokens)
 * @property {number} canvasH    the overlay canvas's own height, the clear's
 * @property {number} inset      where the sky starts under the top chrome, device px (0: hidden)
 * @property {any} yFrame        the camera's y frame (yFrameFor), or null
 * @property {import('../../utils/scripture-web/decode.js').Density} density
 * @property {number} focusArc   the chosen OpenBible thread, or -1 (view.focusArc: a chosen prophecy
 *                               pair is view.focusProphecy; the rest of the focus is on view too)
 * @property {import('../../utils/scripture-web/web-frame.js').CentreChapter|null} [centre]
 *                               the centre chapter (web-frame.centreOf, GL-computed): the overlay
 *                               paints its wash and gold numeral at centre.t and dims nothing
 * @property {OverlayBox[]} [hits]  what the last paint made tappable; the draw copies
 *                               paintCanonOverlay's result here so hitOverlay can read it
 */

/**
 * @typedef {{ kind: 'book', book: number }
 *   | { kind: 'chapter', book: number, chapter: number }
 *   | { kind: 'stop', id: number }
 *   | { kind: 'shelf', book?: number, segment?: number }
 *   | { kind: 'thread', index: number }} OverlayHit
 *   book: an index into g.books; chapter: its number (1-based); stop: a numbered stop of the
 *   reader's path (use-journey.js); shelf: a name on one of My Web's shelves, a book or a collection
 */
/** @typedef {{ x0:number, y0:number, x1:number, y1:number, hit: OverlayHit, core?: Box }} OverlayBox
 *   device px: the tap target, at least TAP_MIN CSS px each way; `core` is what is drawn there */
/** @typedef {{ x0:number, y0:number, x1:number, y1:number, ax?:number, ay?:number, ang?:number }} Box  device px (ax, ay, ang: a comb tag's anchor and angle) */

/**
 * What the overlay drew under a CSS-px point, asked before the threads are. A drawn box wins, the last painted on top;
 * else the nearest tap target, as neighbours' targets overlap.
 * @param {CanonFrame|null} fs  the last painted frame (useWebRenderer's overlayFrameRef)
 * @param {number} xCss @param {number} yCss
 * @returns {OverlayHit|null}
 */
export function hitOverlay(fs, xCss, yCss) {
  const hits = fs && fs.hits;
  if (!hits || !hits.length) return null;
  const dpr = (fs.v && fs.v.DPR) || 1;
  const px = xCss * dpr, py = yCss * dpr;
  /** @param {Box} b */
  const inside = (b) => px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1;
  for (let i = hits.length - 1; i >= 0; i--) {
    if (inside(hits[i].core || hits[i])) return hits[i].hit;
  }
  /** @type {OverlayHit|null} */
  let best = null;
  let bestD = Infinity;
  for (let i = hits.length - 1; i >= 0; i--) {
    const b = hits[i];
    if (!inside(b)) continue;
    const c = b.core || b;
    const dx = Math.max(c.x0 - px, 0, px - c.x1), dy = Math.max(c.y0 - py, 0, py - c.y1);
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = b.hit; }
  }
  return best;
}

/** A tap target's least size each way, CSS px: a finger. */
export const TAP_MIN = 44;

/**
 * `area` grown to TAP_MIN each way about its centre, then slid into the ruler band so it never reaches up into the
 * threads. Device px.
 * @param {Box} core @param {Box} area @param {OverlayHit} hit @param {any} L  layoutOf's
 * @returns {OverlayBox}
 */
function tapTarget(core, area, hit, L) {
  const m = TAP_MIN * L.s;
  /** @param {number} a @param {number} b @param {number} lo @param {number} hi @returns {[number, number]} */
  const fit = (a, b, lo, hi) => {
    if (b - a < m) { const c = (a + b) / 2; a = c - m / 2; b = c + m / 2; }
    if (a < lo) { b += lo - a; a = lo; }
    if (b > hi) { a = Math.max(lo, a - (b - hi)); b = hi; }
    return [a, b];
  };
  const [x0, x1] = fit(area.x0, area.x1, 0, L.W);
  const [y0, y1] = fit(area.y0, area.y1, L.base, L.H);
  const c = {
    x0: Math.min(Math.max(core.x0, x0), x1), x1: Math.min(Math.max(core.x1, x0), x1),
    y0: Math.min(Math.max(core.y0, y0), y1), y1: Math.min(Math.max(core.y1, y0), y1),
  };
  return { x0, y0, x1, y1, core: c, hit };
}

/* The numbers are CSS px unless named otherwise. */

/** Source Serif 4's cap (and lining-figure) height, em: rows are laid out by what the eye sees. */
const CAP = 0.67;
/** The overview ruler hands over to the deep band between these zooms (x fit). */
export const DEEP_FROM = 4;
export const DEEP_FULL = 5.5;
/** CSS px a verse: verse ticks fade in from here to twice it. */
const VERSE_TICK_PPV = 2;
/** CSS px a verse: every 5th verse numbered from here, in full ink by _FULL, every verse from _ALL. */
const VERSE_NUM_FIFTH = 4.5;
const VERSE_NUM_FIFTH_FULL = 6;
const VERSE_NUM_ALL = 22;
/** CSS px a verse from which each thread's far end is written beside its leg. */
export const LEG_PPV_CSS = 22;
/** How many heights a far end may try beside its leg. More, on a phone's short sky, is a wall of text. */
const LEG_SLOTS = 5;
const LEG_SLOTS_COMPACT = 3;
/** The clear space a far end keeps from its neighbours on its row, so two never read as one. */
const LEG_CLEAR = 8;
const LEG_CLEAR_COMPACT = 24;
/** While a line is chosen the other labels step back too, two thirds of the threads' way: still readable. */
export const LABEL_RECEDE = 1 - (1 - TAP_CONTEXT) * 0.65;
const FLY_LABELS = 12;
/** The corner buttons keep this much clear around them. */
const ZONE_PAD = 8;
/** The black fade a stuck book name stands on: this wide, solid to this share of it. */
const FADE_SPAN = 160;
const FADE_SOLID = 0.55;
/** The deep band's side gutters, where the stuck book names stand. */
const GUTTER = 16;
/** Chapter-numeral strides: the smallest whose numerals do not collide. */
const STRIDES = [1, 2, 5, 10, 25, 50, 100];
/** Drawn in the brighter weight and placed before their neighbours. */
const MAJOR_BOOKS = ['genesis', 'psalms', 'isaiah', 'matthew', 'john', 'revelation'];
/**
 * Placed after the majors, in this order: six names fit from Matthew to 1 Corinthians at 1600 px, so the last gives
 * way.
 */
const PICTURE_BOOKS = ['exodus', 'leviticus', 'numbers', 'deuteronomy', 'joshua', 'judges', 'mark', 'luke', 'acts', 'romans', '1corinthians'];
const ZONE_SELECTORS = ['.sw-hide-all', '.sw-wbot-end', '.sw-controls', '.sw-wpills'];

/** Type sizes, PC and compact; none under 12. */
const SIZES = {
  pc: { label: 13, num: 28, name: 16, vnum: 13, chip: 14, chosen: 16, leg: 13, every: 160 },
  compact: { label: 12, num: 20, name: 13, vnum: 12, chip: 12.5, chosen: 14, leg: 12, every: 120 },
};

/* The two ruler stacks, CSS px down from the baseline. A phone's names and numerals end above the corner buttons' zone
   (+44), so no button covers one. */
const OV_PC = { rows: [{ k: 'cited', top: 5, h: 5 }, { k: 'bars', top: 16, h: 44, min: 12 }, { k: 'row0', top: 78, h: 13 * CAP }], end: 92 };
const OV_COMPACT = { rows: [{ k: 'cited', top: 3, h: 4 }, { k: 'bars', top: 10, h: 18, min: 8 }, { k: 'row0', top: 35, h: 12 * CAP }], end: 44 };
const DEEP_PC = {
  rows: [
    { k: 'cited', top: 4, h: 5 }, { k: 'nums', top: 36, h: 28 * CAP },
    { k: 'ticks', top: 71.5, h: 12 }, { k: 'vnums', top: 94, h: 13 * CAP, opt: true },
  ],
  end: 123,
};
const DEEP_COMPACT = {
  rows: [
    { k: 'cited', top: 3, h: 4 }, { k: 'nums', top: 25, h: 20 * CAP },
    { k: 'ticks', top: 44, h: 12 }, { k: 'vnums', top: 60, h: 12 * CAP, opt: true },
  ],
  end: 69,
};

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * Lay a stack of rows into `avail` CSS px: the gaps close first, then the flexible rows shrink to `min`; the optional
 * row at the foot may come back `off`, or it would print through the legend.
 * @param {Array<{k:string, top:number, h:number, min?:number, opt?:boolean}>} rows  natural tops, in order
 * @param {number} end  the natural bottom
 * @param {number} avail
 * @returns {Record<string, {top:number, h:number, off?:boolean}> & {end:number}}
 */
export function stackRows(rows, end, avail) {
  let list = rows, e = end;
  /** @type {string[]} */
  const off = [];
  for (;;) {
    let R = 0;
    for (const r of list) R += r.h;
    const G = Math.max(0, e - R);
    const raw = e > avail ? (G > 0 ? (avail - R) / G : 0) : 1;
    const last = list[list.length - 1];
    if (raw < 0.25 && last && last.opt && list.length > 1) {
      off.push(last.k);
      e = last.top;
      list = list.slice(0, -1);
      continue;
    }
    let k = 1, shrink = 0;
    if (e > avail) {
      k = Math.max(0.25, raw);
      const over = R + G * k - avail;
      if (over > 0) {
        let flex = 0;
        for (const r of list) if (r.min != null) flex += r.h - r.min;
        shrink = flex > 0 ? Math.min(1, over / flex) : 0;
      }
    }
    /** @type {any} */
    const out = {};
    let y = 0, prev = 0;
    for (const r of list) {
      y += (r.top - prev) * k;
      const h = r.min != null ? r.h - (r.h - r.min) * shrink : r.h;
      out[r.k] = { top: y, h };
      y += h;
      prev = r.top + r.h;
    }
    out.end = y + (e - prev) * k;
    for (const k2 of off) out[k2] = { top: out.end, h: 0, off: true };
    return out;
  }
}

function toDevice(st, base, s) {
  /** @type {any} */
  const out = {};
  for (const k of Object.keys(st)) {
    if (k === 'end') out.end = base + st.end * s;
    else out[k] = { top: base + st[k].top * s, h: st[k].h * s, off: !!st[k].off };
  }
  return out;
}

/** @type {WeakMap<object, Array<[number, number]>>} */
const SPANS = new WeakMap();
function bookSpans(g) {
  let s = SPANS.get(g);
  if (s) return s;
  s = [];
  for (const c of g.chapters) {
    if (!s[c[0]]) s[c[0]] = [c[2], c[2] + c[3]];
    s[c[0]][1] = c[2] + c[3];
  }
  SPANS.set(g, s);
  return s;
}

/** The cited strip's reference density is read over runs of this many verses (about a PC column at fit). */
const CITED_REF_RUN = 20;
/** A column holding a cited verse keeps at least this share of the cited ink ... */
const CITED_FLOOR = 0.25;
/** ... and reaches the full ink at the reference density along this power (> 1: the clusters stand out). */
const CITED_GAMMA = 2;
/** The strip's inks are quantized to this many steps, one path each. */
const CITED_LEVELS = 12;

/** @type {WeakMap<object, {pre: Int32Array, count: number, ref: number}>} */
const CITED = new WeakMap();
/**
 * Which verses the Volumes cite, as prefix sums, from the panel's own list (citationsForVerse), so strip and panel
 * cannot disagree. `ref`: the 90th percentile of the cited share over the runs that hold any.
 * @param {any} g
 */
export function citedVerses(g) {
  let c = CITED.get(g);
  if (c) return c;
  const total = g && g.total > 0 ? g.total | 0 : 0;
  const pre = new Int32Array(total + 1);
  const edges = g && Array.isArray(g.votEdges) ? g.votEdges : [];
  if (edges.length && total) {
    const reach = new Uint8Array(total);
    for (const e of edges) {
      if (!e || !(e.v >= 0) || e.v >= total) continue;
      let end = e.v;
      if (Array.isArray(e.at)) for (const at of e.at) if (at && at.ve > end) end = at.ve;
      for (let x = e.v; x <= Math.min(end, total - 1); x++) reach[x] = 1;
    }
    for (let x = 0; x < total; x++) pre[x + 1] = pre[x] + (reach[x] && citationsForVerse(g, x, null).length ? 1 : 0);
  }
  const shares = [];
  for (let x = 0; x < total; x += CITED_REF_RUN) {
    const hi = Math.min(total, x + CITED_REF_RUN);
    if (pre[hi] > pre[x]) shares.push((pre[hi] - pre[x]) / (hi - x));
  }
  shares.sort((a, b) => a - b);
  c = { pre, count: pre[total], ref: shares.length ? shares[Math.floor(0.9 * (shares.length - 1))] : 1 };
  CITED.set(g, c);
  return c;
}

/**
 * The share of the cited ink for a column of whose verses `share` are cited; 0 for none.
 * @param {number} share @param {number} ref
 */
export function citedInk(share, ref) {
  if (!(share > 0)) return 0;
  const t = Math.pow(Math.min(1, share / (ref > 0 ? ref : 1)), CITED_GAMMA);
  return Math.max(1, Math.round((CITED_FLOOR + (1 - CITED_FLOOR) * t) * CITED_LEVELS)) / CITED_LEVELS;
}

/**
 * The label pass's memory per graph: last frame's labels (hysteresis), and the last camera's candidates, so a still
 * frame reuses them.
 * @typedef {{ chips: Map<any, number>, legs: Map<any, number>, comb: Map<any, number>,
 * chipCache: {key: string, recs: ChipFoot[]}|null, feedCache: {key: string, feed: any[]}|null }} LabelMemo
 */
/** @type {WeakMap<object, LabelMemo>} */
const MEMO = new WeakMap();
const memoOf = (g) => {
  let m = MEMO.get(g);
  if (!m) { m = { chips: new Map(), legs: new Map(), comb: new Map(), chipCache: null, feedCache: null }; MEMO.set(g, m); }
  return m;
};

const isMajor = (book) => {
  const id = String((book && book.id) || '').toLowerCase();
  return MAJOR_BOOKS.some((m) => id === m || id.startsWith(m + '-'));
};
/** "1Pet" -> "1 Pet". */
const spaced = (abbr) => String(abbr || '').replace(/^(\d)(\D)/, '$1 $2');
function shortRef(g, verse) {
  const r = refOfVerse(g, verse);
  return spaced(r.abbr) + ' ' + r.chapter + ':' + r.verse;
}

function mixInk(a, b, t) {
  const A = ink(a).hex, B = ink(b).hex;
  const ch = (h, i) => parseInt(h.slice(i, i + 2), 16);
  const k = Math.min(1, Math.max(0, t));
  return 'rgb(' + [1, 3, 5].map((i) => Math.round(ch(A, i) + (ch(B, i) - ch(A, i)) * k)).join(',') + ')';
}

function roundRectPath(ctx, b, r) {
  const rr = Math.max(0, Math.min(r, (b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2));
  ctx.beginPath();
  ctx.moveTo(b.x0 + rr, b.y0);
  ctx.arcTo(b.x1, b.y0, b.x1, b.y1, rr);
  ctx.arcTo(b.x1, b.y1, b.x0, b.y1, rr);
  ctx.arcTo(b.x0, b.y1, b.x0, b.y0, rr);
  ctx.arcTo(b.x0, b.y0, b.x1, b.y0, rr);
  ctx.closePath();
}

/** A linear gradient, or null where the context has none (the tests' recorders). */
function gradient(ctx, x0, y0, x1, y1, stops) {
  const gr = typeof ctx.createLinearGradient === 'function' ? ctx.createLinearGradient(x0, y0, x1, y1) : null;
  if (!gr || typeof gr.addColorStop !== 'function') return null;
  for (const [at, colour] of stops) gr.addColorStop(Math.min(1, Math.max(0, at)), colour);
  return gr;
}

/**
 * What is left of the rect outside the boxes, as rects [x0, y0, x1, y1].
 * @param {number} x @param {number} y @param {number} w @param {number} h @param {Box[]} boxes
 */
function rectsOutside(x, y, w, h, boxes) {
  let parts = [[x, y, x + w, y + h]];
  for (const b of boxes) {
    /** @type {number[][]} */
    const next = [];
    for (const p of parts) {
      const [x0, y0, x1, y1] = p;
      if (b.x1 <= x0 || b.x0 >= x1 || b.y1 <= y0 || b.y0 >= y1) { next.push(p); continue; }
      if (b.y0 > y0) next.push([x0, y0, x1, b.y0]);
      if (b.y1 < y1) next.push([x0, b.y1, x1, y1]);
      const ya = Math.max(y0, b.y0), yb = Math.min(y1, b.y1);
      if (b.x0 > x0) next.push([x0, ya, b.x0, yb]);
      if (b.x1 < x1) next.push([b.x1, ya, x1, yb]);
    }
    parts = next;
  }
  return parts;
}
const meetsAny = (x, y, w, h, boxes) => {
  for (const b of boxes) if (b.x1 > x && b.x0 < x + w && b.y1 > y && b.y0 < y + h) return true;
  return false;
};
function rectOut(ctx, x, y, w, h, boxes) {
  if (!boxes.length || !meetsAny(x, y, w, h, boxes)) { ctx.rect(x, y, w, h); return; }
  for (const [x0, y0, x1, y1] of rectsOutside(x, y, w, h, boxes)) ctx.rect(x0, y0, x1 - x0, y1 - y0);
}
function fillOut(ctx, x, y, w, h, boxes) {
  if (!boxes.length || !meetsAny(x, y, w, h, boxes)) { ctx.fillRect(x, y, w, h); return; }
  for (const [x0, y0, x1, y1] of rectsOutside(x, y, w, h, boxes)) ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
}

const NO_CHROME = { zones: /** @type {Box[]} */ ([]), legendTop: Infinity };
/** @type {WeakMap<object, {key: string, at: number, val: any}>} */
const CHROME = new WeakMap();
const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
/** @type {WeakMap<object, Set<number>>} */
const LIT_SETS = new WeakMap();
/**
 * The lit threads as a set: at a verse or a chapter only its own are named.
 * @param {Int32Array | null} lit
 */
function litSet(lit) {
  if (!lit) return null;
  let set = LIT_SETS.get(lit);
  if (!set) { set = new Set(lit); LIT_SETS.set(lit, set); }
  return set;
}

/**
 * The round buttons' boxes (+ ZONE_PAD) and the legend's top, device px. From the screen's own root, as two can be
 * mounted; layout metrics, so a rotated root measures the same. Read at most every half second, or when the view's size
 * or the root's class changes.
 * @param {any} ctx @param {{W:number, H:number, DPR:number}} v
 */
function chromeBoxes(ctx, v) {
  const canvas = ctx && ctx.canvas;
  const root = canvas && typeof canvas.closest === 'function' ? canvas.closest('.sw-root') : null;
  if (!root) return NO_CHROME;
  const key = v.W + '|' + v.H + '|' + v.DPR + '|' + root.className;
  const cached = CHROME.get(root);
  const t = now();
  if (cached && cached.key === key && t - cached.at < 500) return cached.val;
  const s = v.DPR || 1;
  const at = (el) => {
    let x = 0, y = 0, n = el;
    while (n && n !== root) { x += n.offsetLeft || 0; y += n.offsetTop || 0; n = n.offsetParent; }
    return n === root ? { x, y } : null;
  };
  const c0 = at(canvas) || { x: 0, y: 0 };
  const box = (el, pad) => {
    if (!el || !(el.offsetWidth > 0) || !(el.offsetHeight > 0)) return null;
    const p = at(el);
    if (!p) return null;
    return {
      x0: (p.x - c0.x - pad) * s, y0: (p.y - c0.y - pad) * s,
      x1: (p.x - c0.x + el.offsetWidth + pad) * s, y1: (p.y - c0.y + el.offsetHeight + pad) * s,
    };
  };
  const zones = [];
  for (const sel of ZONE_SELECTORS) {
    const b = box(root.querySelector(sel), ZONE_PAD);
    if (b) zones.push(b);
  }
  const legend = box(root.querySelector('.sw-legend'), 0);
  const val = { zones, legendTop: legend ? legend.y0 : Infinity };
  CHROME.set(root, { key, at: t, val });
  return val;
}

/** The key took another size under the same class and the same view: the next frame reads its place anew. @param {Element | null} el  in the root */
export function chromeMoved(el) {
  const root = el && el.closest('.sw-root');
  if (root) CHROME.delete(root);
}

function layoutOf(ctx, fs) {
  const { v, view, cam } = fs;
  const s = v.DPR || 1, W = v.W, H = v.H;
  const base = view.base;
  const compact = H / s <= 500;
  const zoom = cam.ppv / fitPPV(cam, W);
  const deepT = zoom > 0 ? smooth(Math.log(DEEP_FROM), Math.log(DEEP_FULL), Math.log(zoom)) : 0;
  const chrome = chromeBoxes(ctx, v);
  const zones = chrome.zones.slice();
  // the ruler band ends above the legend (or the frame's foot)
  let bandBottom = H - 4 * s;
  if (chrome.legendTop > base + 24 * s && chrome.legendTop - 4 * s < bandBottom) bandBottom = chrome.legendTop - 4 * s;
  // the overview's name row ends above the corner buttons
  let zoneTop = bandBottom;
  for (const z of chrome.zones) if (z.y0 > base + 12 * s && z.y0 < zoneTop) zoneTop = z.y0;
  const ovSpec = compact ? OV_COMPACT : OV_PC;
  const ov = toDevice(stackRows(ovSpec.rows, ovSpec.end, (zoneTop - base) / s), base, s);
  const dpSpec = compact ? DEEP_COMPACT : DEEP_PC;
  const dp = toDevice(stackRows(dpSpec.rows, dpSpec.end, (bandBottom - base) / s), base, s);
  const inset = fs.inset > 0 ? fs.inset : 0;
  // the band's text and the labels hand over to the verse zoom by CSS px a verse
  const ppvCss = cam.ppv / s;
  const plateT = plateShare(ppvCss), combT = smooth(COMB_FROM, COMB_FULL, ppvCss);
  return {
    plateT, combT, zoneTop, only: view.scene === 'verse' ? litSet(view.lit) : null,
    s, W, H, base, camY: cam.y > 0 ? cam.y : 0, compact, zoom, deepT, zones, bandBottom, ov, dp,
    sz: compact ? SIZES.compact : SIZES.pc, inset, skyTop: inset + 8 * s, gutter: GUTTER * s,
    bg: (fs.chrome && fs.chrome.bg) || '#000000',
  };
}

/**
 * Each label keeps off everything placed before it. The ruler is drawn under hidden chrome too: the owner wants the
 * books at the bottom always there.
 * @param {CanvasRenderingContext2D|null} ctx
 * @param {CanonFrame} fs
 * @returns {{marks:number[], altitudeSpan:number, elevator:any, labels:number, hits:OverlayBox[]}}
 */
export function paintCanonOverlay(ctx, fs) {
  const { g, cam, view, v, chrome, inset } = fs;
  if (ctx) ctx.clearRect(0, 0, v.fullW || v.W, fs.canvasH);
  /** @type {OverlayBox[]} */
  const hits = [];
  const usable = !!(ctx && g && g.total > 0 && g.chapters && g.chapters.length && g.chapterOfVerse);
  const L = usable ? layoutOf(ctx, fs) : null;
  const grid = createGrid();
  // known before the ruler, which leaves their ground clear; with no line chosen, the verse the reader stands on
  const line = L ? chosenOf(ctx, g, cam, L, fs) : null;
  const ch = line || (L ? standOf(ctx, g, cam, L, view) : null);
  if (L) {
    ensureWebFont();   // the screen repaints when it loads (onWebFontReady)
    for (const z of L.zones) grid.add(z);
    const holes = footHoles(ch, L.s);
    drawScrim(ctx, L);
    drawBaseline(ctx, L);
    drawCited(ctx, g, cam, L, holes);
    drawOverview(ctx, g, cam, L, 1 - L.deepT, hits, holes);
    drawDeep(ctx, g, cam, L, L.deepT * (1 - L.plateT), fs.centre, grid, hits);
    if (L.plateT > 0.01) drawPlates(ctx, g, cam, L, fs, grid);
    // over the stuck names' fades (no dark box in the gold), its top edge over the baseline
    drawCentreWash(ctx, cam, L, fs.centre);
  }
  // both reserve their boxes, so the labels keep off
  /** @type {Box[]} */
  const reserved = [];
  const altitude = { span: 0 };
  const marks = drawAltitude(ctx, g, cam, Object.assign({}, view, { inset, reserved }), v, chrome, altitude);
  const elevator = drawElevator(ctx, cam, Object.assign({}, view, { inset, reserved, total: g ? g.total : 0 }), v, chrome, fs.yFrame);
  if (!L) return { marks, altitudeSpan: altitude.span, elevator, labels: 0, hits };
  for (const b of reserved) grid.add(b);
  /** threads labelled this frame: OpenBible ids, and 'p<n>' for a prophecy pair */
  const labelled = new Set();
  drawLitFeet(ctx, g, cam, L, view, !!line);
  const chosen = drawChosen(ctx, g, cam, L, fs, grid, labelled, line);
  drawStops(ctx, g, cam, L, view, grid, hits);
  if (!line && ch) drawStand(ctx, L, grid, ch);
  // no other thread is named: the picture is the path's
  if (view.scene === 'path') {
    return { marks, altitudeSpan: altitude.span, elevator, labels: labelled.size, hits };
  }
  if (g.count > 0 && L.deepT >= 0.5) {
    const memo = memoOf(g);
    const quiet = chosen ? LABEL_RECEDE : 1;
    // The chips and leg columns cross-fade to the comb. The side with the stronger ink places first and owns the room
    // and the taps, or a tag too faint to see would take a chip's place and its tap.
    const lead = L.combT >= COMB_LEAD;
    const comb = () => drawComb(ctx, g, L, fs, legFeed(g, cam, L, fs, memo), grid, memo.comb, labelled, hits, quiet * L.combT, lead);
    if (lead) memo.comb = comb();
    if (L.combT < 0.99) {
      memo.chips = drawChips(ctx, g, cam, L, fs, grid, memo, labelled, quiet * (1 - L.combT));
      if (cam.ppv / L.s >= LEG_PPV_CSS) memo.legs = drawLegs(ctx, g, L, fs, legFeed(g, cam, L, fs, memo), grid, memo.legs, labelled, quiet * (1 - L.combT));
    }
    if (!lead && L.combT > 0.01) memo.comb = comb();
  }
  return { marks, altitudeSpan: altitude.span, elevator, labels: labelled.size, hits };
}

/**
 * The scripture rail stays under hidden chrome: it is the web's legend, not a control.
 * @param {CanvasRenderingContext2D|null} ctx
 * @param {{personal:any, rail:any, g:any, cam:any, view:any, v:{W:number, H:number, DPR:number, fullW?:number, fullH?:number}, chrome:any}} fs
 * @returns {OverlayBox[]} the shelves' names as drawn, for hitOverlay
 */
export function paintMyWebOverlay(ctx, fs) {
  /** @type {OverlayBox[]} */
  const hits = [];
  if (!ctx) return hits;
  const { personal: p, v } = fs;
  ctx.clearRect(0, 0, v.fullW || v.W, v.fullH || v.H);
  ensureWebFont();
  drawPersonalWeb(ctx, p && p.graph, p && p.underlay, Object.assign(fs.rail, { hits }));
  drawRulerOnly(ctx, fs.g, fs.cam, fs.view, v, hits);
  return hits;
}

function drawScrim(ctx, L) {
  if (!(L.inset > 0)) return;
  // On a phone the dark end holds to the header's foot (L.inset) before it fades, or a lit gold bundle reads through
  // the connections count.
  const h = L.compact ? Math.max(64 * L.s, L.inset + 24 * L.s) : Math.max(104 * L.s, L.inset + 16 * L.s);
  const hold = L.compact ? Math.min(0.85, L.inset / h) : 0.55;
  const gr = gradient(ctx, 0, 0, 0, h, [[0, css('scrim')], [hold, css('scrim', L.compact ? 0.9 : 0.6)], [1, css('scrim', 0)]]);
  if (!gr) return;
  ctx.fillStyle = gr;
  ctx.beginPath(); ctx.rect(0, 0, L.W, h); ctx.fill();
}

/** The centre chapter: a gold wash under its span with a gold top edge and soft sides. Nothing else dims. */
function drawCentreWash(ctx, cam, L, centre) {
  if (!centre || !(centre.t > 0)) return;
  const { s, W } = L;
  const x0 = verseToX(cam, W, centre.x0), x1 = verseToX(cam, W, centre.x1);
  if (!(x1 > 0) || x0 >= W) return;
  const a = Math.max(x0, -2 * s), b = Math.min(x1, W + 2 * s);
  const y0 = L.base, y1 = Math.max(L.base + 4 * s, Math.min(L.bandBottom, L.dp.end));
  const wash = css('centreWash', centre.t), clear = css('centreWash', 0);
  const soft = Math.min(8 * s, (x1 - x0) / 4);
  const fIn = x0 > a ? 0 : soft / (b - a), fOut = x1 < b ? 1 : 1 - soft / (b - a);
  const gr = gradient(ctx, a, 0, b, 0, x0 >= a && x1 <= b
    ? [[0, clear], [soft / (b - a), wash], [1 - soft / (b - a), wash], [1, clear]]
    : [[0, x0 >= a ? clear : wash], [fIn, wash], [fOut, wash], [1, x1 <= b ? clear : wash]]);
  ctx.fillStyle = gr || wash;
  ctx.beginPath(); ctx.rect(a, y0, b - a, y1 - y0); ctx.fill();
  ctx.fillStyle = css('centreEdge', centre.t);
  ctx.beginPath(); ctx.rect(Math.max(x0, 0), y0, Math.min(x1, W) - Math.max(x0, 0), inkWidth('centreEdge') * s); ctx.fill();
}

function drawBaseline(ctx, L) {
  ctx.fillStyle = css('baseline');
  ctx.fillRect(0, L.base, L.W, 1 * L.s);
}

/**
 * Under 2 device px a verse, a tick on each pixel column holding a cited verse, its ink by how much of the column is
 * cited (at full ink the New Testament is one solid rule); past that, one tick a cited verse.
 */
function drawCited(ctx, g, cam, L, holes) {
  const cited = citedVerses(g);
  if (!cited.count) return;
  const { s, W } = L;
  const row = L.deepT < 0.5 ? L.ov.cited : L.dp.cited;
  const cut = (holes || []).concat(L.zones);
  const pre = cited.pre, total = g.total;
  if (cam.ppv < 2 * s) {
    /** @type {number[][]} runs [x, w, ...] by ink level */
    const runs = [];
    let level = 0, from = 0;
    for (let c = 0; c <= W; c++) {
      let l = 0;
      if (c < W) {
        const lo = Math.max(0, Math.floor(xToVerse(cam, W, c)));
        const hi = Math.min(total, Math.ceil(xToVerse(cam, W, c + 1)));
        if (hi > lo && pre[hi] > pre[lo]) l = Math.round(citedInk((pre[hi] - pre[lo]) / (hi - lo), cited.ref) * CITED_LEVELS);
      }
      if (l === level) continue;
      if (level > 0) (runs[level] || (runs[level] = [])).push(from, c - from);
      level = l;
      from = c;
    }
    for (let l = 1; l < runs.length; l++) {
      const r = runs[l];
      if (!r) continue;
      ctx.fillStyle = css('cited', l / CITED_LEVELS);
      ctx.beginPath();
      for (let k = 0; k < r.length; k += 2) rectOut(ctx, r[k], row.top, r[k + 1], row.h, cut);
      ctx.fill();
    }
    return;
  }
  ctx.fillStyle = css('cited');
  ctx.beginPath();
  const v0 = Math.max(0, Math.floor(xToVerse(cam, W, 0))), v1 = Math.min(total - 1, Math.ceil(xToVerse(cam, W, W)));
  const w = Math.max(1, Math.min(cam.ppv * 0.5, 2 * s));
  for (let x = v0; x <= v1; x++) if (pre[x + 1] > pre[x]) rectOut(ctx, verseToX(cam, W, x + 0.5) - w / 2, row.top, w, row.h, cut);
  ctx.fill();
}

/** The chapter-length bars stand at least this far apart, CSS px. */
const BAR_PITCH = 3;
/** A bar's length is its chapter's against the longest (Psalm 119) on this power: short chapters still read. */
const BAR_GAMMA = 0.4;
/** @type {WeakMap<object, number>} */
const LONGEST = new WeakMap();
function longestChapter(g) {
  let m = LONGEST.get(g);
  if (m) return m;
  m = 1;
  for (const c of g.chapters) if (c[3] > m) m = c[3];
  LONGEST.set(g, m);
  return m;
}

/**
 * The chapter-length bars, then the book names. Chapters closer than BAR_PITCH share a bar, their mean length by verse,
 * in runs of a power of two verses from the canon's start, so a pan never regroups them.
 * @param {Box[]} holes  the chosen feet's references' ground (chosenOf), kept clear
 */
function drawOverview(ctx, g, cam, L, t, hits, holes) {
  if (!(t > 0.01)) return;
  const { s, W } = L;
  ctx.save();
  ctx.globalAlpha = t;
  const top = L.ov.bars.top, maxH = L.ov.bars.h;
  const shade = [css('chapterBar'), css('chapterBar', 0.5625)];
  const cut = (holes || []).concat(L.zones);
  const run = Math.pow(2, Math.ceil(Math.log2(Math.max(1e-6, (BAR_PITCH * s) / cam.ppv))));
  const bw = Math.max(1, Math.min(Math.round(1.5 * s), Math.round(0.3 * run * cam.ppv)));
  const vLo = xToVerse(cam, W, -4 * s), vHi = xToVerse(cam, W, W + 4 * s);
  const longest = longestChapter(g);
  let fill = -1;
  const bar = (start, book, len) => {
    if (start < vLo || start > vHi) return;
    const f = book % 2;
    if (f !== fill) { ctx.fillStyle = shade[f]; fill = f; }
    const h = Math.max(1.5 * s, maxH * Math.pow(Math.min(1, len / longest), BAR_GAMMA));
    fillOut(ctx, Math.round(verseToX(cam, W, start)), top, bw, h, cut);
  };
  // Whole device pixels, by the zoom alone: the rounded x's difference would change with a sub-pixel pan and regroup
  // the bars.
  const minGap = Math.ceil(0.84 * BAR_PITCH * s);
  let from = -1, book = -1, sum = 0, n = 0;
  for (let i = 0; i < g.chapters.length; i++) {
    const c = g.chapters[i];
    const d = c[2] - from;
    if (from < 0 || d >= run || (c[0] !== book && d * cam.ppv >= minGap)) {
      if (from >= 0) bar(from, book, sum / n);
      from = c[2]; book = c[0]; sum = 0; n = 0;
      if (from > vHi) { from = -1; break; }
    }
    sum += c[3] * c[3]; n += c[3];
  }
  if (from >= 0) bar(from, book, sum / n);
  // one set of names is out by the middle and the other comes in from it: they never print over each other
  const tt = Math.min(1, Math.max(0, 2 * t - 1));
  if (tt > 0.01) {
    ctx.globalAlpha = tt;
    drawBookLabels(ctx, g, cam, L, [L.ov.row0], L.sz.label, tt > 0.25 ? hits : null, 'canon');
  }
  ctx.restore();
}

/** Two book names on a row keep this much clear, CSS px, so they never read as one. */
const NAME_GAP = 14;
/**
 * The gap a name that slides along its book looks for first; it takes NAME_GAP only where its book has no more room.
 */
const NAME_ROOM = 22;
/** The form the names take, per graph and rail: 'abbr' or 'full', kept between frames. */
/** @type {WeakMap<object, Map<string, string>>} */
const FORMS = new WeakMap();
/**
 * One form for every name on the frame: titles once the books they fit inside hold most of the rail, else
 * abbreviations. Two thresholds, so a pan never flickers it.
 * @param {any} g @param {string} tag @param {number} share  of the rail's width
 */
function nameForm(g, tag, share) {
  let m = FORMS.get(g);
  if (!m) { m = new Map(); FORMS.set(g, m); }
  const was = m.get(tag) || 'abbr';
  const form = share >= 0.55 ? 'full' : share <= 0.45 ? 'abbr' : was;
  m.set(tag, form);
  return form;
}

/**
 * Each name is wholly on the frame, and there only while under twice its book's span (three times for a major book),
 * save the canon's first and last books at the frame's edge. A name that meets a neighbour slides along its own book,
 * then its neighbours give way, and only then does it go (rail-labels.js).
 * @param {string} tag  whose rail ('canon', 'rail'): each keeps its own form
 */
function drawBookLabels(ctx, g, cam, L, rows, size, hits, tag) {
  const { s, W } = L;
  const spans = bookSpans(g);
  const fpx = fontPx(size, s), sp = 0.10 * fpx, capH = fpx * CAP;
  const fontN = canvasFont(size, s), fontM = canvasFont(size, s, 600);
  const edge = 8 * s, gap = NAME_GAP * s, roomy = NAME_ROOM * s;
  const books = [];
  let roomAll = 0, roomFull = 0;
  for (let bi = 0; bi < spans.length; bi++) {
    const span = spans[bi], book = g.books[bi];
    if (!span || !book) continue;
    const x0 = verseToX(cam, W, span[0]), x1 = verseToX(cam, W, span[1]);
    if (x1 <= 0 || x0 >= W) continue;
    const major = isMajor(book);
    const pictured = !L.compact && PICTURE_BOOKS.includes(String(book.id || '').toLowerCase());
    const font = major ? fontM : fontN;
    const vis0 = Math.max(x0, 0), vis1 = Math.min(x1, W), room = vis1 - vis0;
    const full = String(book.title || book.abbr || '').toUpperCase(), abbr = String(book.abbr || book.title || '').toUpperCase();
    const wF = full ? measure.width(ctx, font, full, sp) : Infinity;
    roomAll += room;
    if (wF <= room - gap) roomFull += room;
    // the canon's first or last book wholly on the frame, its outer end on the frame's edge
    const atEnd = (bi === 0 && x0 >= -0.5 && x1 <= W) || (bi === spans.length - 1 && x0 >= 0 && x1 <= W + 0.5);
    books.push({ bi, major, pictured, font, x0, vis0, vis1, room, full, abbr, wF, atEnd, verses: span[1] - span[0] });
  }
  const form = nameForm(g, tag || 'canon', roomAll > 0 ? roomFull / roomAll : 0);
  const names = [];
  for (const b of books) {
    const label = form === 'full' ? b.full : b.abbr;
    if (!label) continue;
    const w = form === 'full' ? b.wF : measure.width(ctx, b.font, label, sp);
    if (!(w <= b.room * (b.major ? 3 : 2)) && !(b.atEnd && w <= W - 2 * edge)) continue;
    const cx = Math.min(Math.max((b.vis0 + b.vis1) / 2, edge + w / 2), W - edge - w / 2);
    if (cx - w / 2 >= b.vis1 || cx + w / 2 <= b.vis0) continue;   // it would name none of its own book
    const lo = Math.max(edge, b.vis0 - w / 2), hi = Math.min(W - edge - w, b.vis1 - w / 2);
    const left = cx - w / 2;
    names.push({ bi: b.bi, label, font: b.font, major: b.major, x0: b.x0, verses: b.verses, rank: b.major ? -1e9 : b.pictured ? -1e8 + b.bi : -b.verses,
      squeeze: b.pictured, left, right: left + w, lo: lo <= hi ? lo : left, hi: lo <= hi ? hi : left });
  }
  const boxAt = (n, r) => ({ x0: n.left, x1: n.right, y0: rows[r].top, y1: rows[r].top + capH });
  const zones = L.zones || [];
  /** @type {number[]} */
  const at = [];
  const placed = placeRailLabelsRanked(names, gap, rows.length, names.map((n) => n.rank),
    (i, r, x) => zones.some((z) => boxesMeet(boxAt({ left: x, right: x + names[i].right - names[i].left }, r), z)), at, roomy);
  names.forEach((n, i) => { if (placed[i] >= 0 && at[i] !== n.left) { n.right += at[i] - n.left; n.left = at[i]; } });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const rule = css('chapterTick');
  const rw = Math.max(1, Math.round(0.6 * s));
  ctx.fillStyle = rule;
  for (let r = 0; r < rows.length; r++) {
    const row = names.filter((_n, j) => placed[j] === r).sort((p, q) => p.left - q.left);
    for (let k = 1; k < row.length; k++) {
      const a = row[k - 1], b = row[k];
      const x = b.x0 > a.right + 7 * s && b.x0 < b.left - 7 * s ? b.x0 : (a.right + b.left) / 2;
      fillOut(ctx, Math.round(x), rows[r].top - 4 * s, rw, capH + 8 * s, zones);
    }
  }
  names.forEach((n, i) => {
    const r = placed[i];
    if (r < 0) return;
    const b = boxAt(n, r);
    setFont(ctx, n.font, sp);
    ctx.fillStyle = css(n.major ? 'bookLabelMajor' : 'bookLabel');
    ctx.fillText(n.label, n.left, b.y1);
    if (hits) hits.push(tapTarget(b, { x0: b.x0 - 3 * s, y0: b.y0 - 5 * s, x1: b.x1 + 3 * s, y1: b.y1 + 5 * s }, { kind: tag === 'rail' ? 'shelf' : 'book', book: n.bi }, L));
  });
  setFont(ctx, fontN, 0);
}

function drawDeep(ctx, g, cam, L, t, centre, grid, hits) {
  if (!(t > 0.01)) return;
  const { s, W, dp, sz } = L;
  const X = (x) => verseToX(cam, W, x);
  const ppvCss = cam.ppv / s;
  const v0 = Math.max(0, Math.floor(xToVerse(cam, W, 0)));
  const v1 = Math.min(g.total - 1, Math.ceil(xToVerse(cam, W, W)));
  if (v1 < v0) return;
  const ci0 = g.chapterOfVerse[v0], ci1 = g.chapterOfVerse[v1];
  const ticksBottom = dp.ticks.top + dp.ticks.h;
  // the text comes in over the second half of the hand-over, the ticks over all of it
  const tt = Math.min(1, Math.max(0, 2 * t - 1));
  const takeHits = tt > 0.25;
  ctx.save();
  ctx.globalAlpha = t;
  // these boxes have ZONE_PAD in them already: no second pad, or the right end's numerals go
  const zones = L.zones;
  const isZone = (b) => zones.includes(b);
  const inZone = (b) => zones.some((z) => boxesMeet(b, z));

  // the book names first: they outrank the numerals for the row
  const names = tt > 0.01 ? deepNames(ctx, g, cam, L, v0, v1, grid) : null;

  // every 5th taller
  const tickA = smooth(VERSE_TICK_PPV, VERSE_TICK_PPV * 2, ppvCss);
  if (tickA > 0) {
    ctx.globalAlpha = t * tickA;
    ctx.fillStyle = css('verseTick');
    ctx.beginPath();
    const tw = Math.max(1, Math.round(s));
    for (let x = v0; x <= v1; x++) {
      const n = x - g.chapters[g.chapterOfVerse[x]][2] + 1;
      rectOut(ctx, Math.round(X(x + 0.5) - tw / 2), dp.ticks.top, tw, n % 5 === 0 ? dp.ticks.h : dp.ticks.h / 2, zones);
    }
    ctx.fill();
  }
  ctx.globalAlpha = t;

  // a stride so the numerals never collide
  const numFont = canvasFont(sz.num, s);
  const need = measure.width(ctx, numFont, '888') + 16 * s;
  const avg = (cam.ppv * (v1 - v0 + 1)) / (ci1 - ci0 + 1);
  let stride = STRIDES[STRIDES.length - 1];
  for (const st of STRIDES) if (st * avg >= need) { stride = st; break; }
  // The centre chapter is always numbered, and placed first. Under a stride a book's chapter 1 is not: a bare "1" where
  // the name has no room names nothing.
  const centreCi = centre && centre.chapterIndex >= ci0 && centre.chapterIndex <= ci1 ? centre.chapterIndex : -1;
  const numbered = (c, ci) => stride === 1 || ci === centreCi || (c[1] !== 1 && c[1] % stride === 0);
  setFont(ctx, numFont, 0);
  const plain = css('chapterNumeral');
  /** @type {OverlayBox[]} */
  const chapterHits = [];
  const order = [];
  if (centreCi >= 0) order.push(centreCi);
  for (let ci = ci0; ci <= ci1; ci++) if (ci !== centreCi) order.push(ci);
  // Placed before any rule is drawn: a tall rule stands only for a placed numeral or a book's start, and never through
  // a numeral or a name.
  const nums = [];
  const placedCi = new Set();
  for (const ci of tt > 0.01 ? order : []) {
    const c = g.chapters[ci];
    if (!numbered(c, ci)) continue;
    const x0 = X(c[2]), x1 = X(c[2] + c[3]);
    const text = String(c[1]);
    const w = measure.width(ctx, numFont, text);
    const a = Math.max(x0, 0), b = Math.min(x1, W);
    let lx, lo, hi;
    if (b - a >= w + 8 * s && (stride === 1 || ci === centreCi)) {
      lx = Math.min(Math.max((a + b) / 2 - w / 2, a + 4 * s), b - 4 * s - w);
      lo = a + 4 * s; hi = b - 4 * s;
    } else if (stride === 1) {
      continue;
    } else {
      lx = x0 + 5 * s;
      lo = lx; hi = Math.max(lx + w, Math.min(x1, W));   // a strided numeral may run past its chapter
    }
    // wholly on the frame or not at all; beside a corner button that takes its place, inside its own chapter
    const y0n = dp.nums.top, y1n = dp.nums.top + dp.nums.h;
    const tries = [lx];
    for (const z of zones) if (z.y0 < y1n && z.y1 > y0n && z.x0 < lx + w && z.x1 > lx) tries.push(z.x0 - w, z.x1);
    let box = null;
    for (const x of tries) {
      if (x < lo - 1e-6 || x + w > hi + 1e-6) continue;
      const bx = { x0: x, x1: x + w, y0: y0n, y1: y1n };
      if (bx.x0 < 0 || bx.x1 > W || inZone(bx) || grid.hits(bx, 8 * s, isZone)) continue;
      box = bx;
      break;
    }
    if (!box) continue;
    lx = box.x0;
    grid.add(box);
    nums.push({ ci, text, lx, box });
    placedCi.add(ci);
    if (takeHits) {
      const hit = { kind: /** @type {'chapter'} */ ('chapter'), book: c[0], chapter: c[1] };
      chapterHits.push(tapTarget(box, stride === 1
        ? { x0: Math.max(x0, 0), x1: Math.min(x1, W), y0: box.y0 - 6 * s, y1: box.y1 + 6 * s }
        : { x0: box.x0 - 6 * s, x1: box.x1 + 6 * s, y0: box.y0 - 6 * s, y1: box.y1 + 6 * s }, hit, L));
    }
  }
  // a tall rule that would cut a numeral or a name stops under it
  const texts = nums.map((n) => n.box).concat(names ? names.list.map((n) => n.box) : []);
  const underText = (x) => texts.some((b) => x >= b.x0 - 1.5 * s && x <= b.x1 + 1.5 * s);
  ctx.globalAlpha = t;
  ctx.fillStyle = css('chapterTick');
  const tw = Math.max(1, Math.round(s));
  for (let ci = ci0; ci <= ci1; ci++) {
    const c = g.chapters[ci];
    const x0 = X(c[2]);
    if (x0 < 0 || x0 > W) continue;
    const xr = Math.round(x0);
    const tall = (c[1] === 1 || placedCi.has(ci)) && !underText(xr);
    if (tall && c[1] === 1) fillOut(ctx, xr, dp.nums.top - 8 * s, tw, ticksBottom + 4 * s - (dp.nums.top - 8 * s), zones);
    else if (tall) fillOut(ctx, xr, dp.nums.top - 2 * s, tw, ticksBottom - dp.nums.top + 2 * s, zones);
    else if (c[1] === 1 || X(c[2] + c[3]) - x0 >= 3 * s) fillOut(ctx, xr, dp.ticks.top, tw, dp.ticks.h, zones);
  }
  ctx.globalAlpha = tt;
  paintDeepFades(ctx, L, names);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  setFont(ctx, numFont, 0);
  ctx.globalAlpha = tt;
  for (const n of nums) {
    const isCentre = !!centre && n.ci === centre.chapterIndex;
    ctx.fillStyle = isCentre ? mixInk('chapterNumeral', 'centreNumeral', centre.t) : plain;
    ctx.fillText(n.text, n.lx, n.box.y1);
  }

  const every = dp.vnums.off || !(tt > 0.01) ? 0 : ppvCss >= VERSE_NUM_ALL ? 1 : ppvCss >= VERSE_NUM_FIFTH ? 5 : 0;
  if (every) {
    const vf = canvasFont(sz.vnum, s);
    setFont(ctx, vf, 0);
    ctx.textAlign = 'center';
    ctx.fillStyle = css('verseNumeral');
    ctx.globalAlpha = tt * (every === 5 ? smooth(VERSE_NUM_FIFTH, VERSE_NUM_FIFTH_FULL, ppvCss) : 1);
    const y0 = dp.vnums.top, y1 = dp.vnums.top + dp.vnums.h;
    for (let x = v0; x <= v1; x++) {
      const n = x - g.chapters[g.chapterOfVerse[x]][2] + 1;
      if (every === 5 && n % 5) continue;
      const text = String(n);
      const cx = X(x + 0.5), w = measure.width(ctx, vf, text);
      const box = { x0: cx - w / 2, x1: cx + w / 2, y0, y1 };
      if (box.x1 < 0 || box.x0 > W || L.zones.some((z) => boxesMeet(box, z))) continue;
      if (names && (box.x0 < names.fade.left || box.x1 > names.fade.right)) continue;   // under a fade's solid part
      ctx.fillText(text, cx, y1);
    }
  }

  ctx.globalAlpha = tt;
  if (names) paintDeepNames(ctx, L, names);
  ctx.restore();
  if (takeHits && names) {
    for (const h of chapterHits) hits.push(h);
    for (const n of names.list) {
      hits.push(tapTarget(n.box, { x0: n.box.x0 - 4 * s, y0: n.box.y0 - 8 * s, x1: n.box.x1 + 4 * s, y1: n.box.y1 + 8 * s }, { kind: 'book', book: n.bi }, L));
    }
  }
}

/**
 * Each book's name at its start; the book under the left edge stuck to the left gutter ("‹ ISAIAH"), the next one to
 * the right when it starts within a frame's width ("MATTHEW ›"). A stuck name also reserves the solid part of its fade.
 */
function deepNames(ctx, g, cam, L, v0, v1, grid) {
  const { s, W, dp, sz, gutter } = L;
  const spans = bookSpans(g);
  const fpx = fontPx(sz.name, s), sp = 0.12 * fpx, capH = fpx * CAP;
  const font = canvasFont(sz.name, s, 500);
  const y0 = dp.nums.top + (dp.nums.h - capH) / 2, y1 = y0 + capH;
  const gap = 6 * s;
  const wArrow = measure.width(ctx, font, '‹');
  const bookOf = (x) => g.chapters[g.chapterOfVerse[Math.max(0, Math.min(g.total - 1, x))]][0];
  const left = bookOf(Math.floor(xToVerse(cam, W, gutter)));
  const last = bookOf(v1 - 1);   // v1 is the first verse past the edge
  const list = [];
  const zones = L.zones;
  const isZone = (b) => zones.includes(b);
  const free = (box, pad) => !zones.some((z) => boxesMeet(box, z)) && !grid.hits(box, pad, isZone);
  const dodge = (box) => {
    for (const z of zones) {
      if (boxesMeet(box, z)) { const dx = box.x1 - (z.x0 - 4 * s); box.x0 -= dx; box.x1 -= dx; }
    }
    return box;
  };
  // at the gutter, else just right of a corner button over the row (an open panel on a phone parks some there)
  const stickyAt = [gutter];
  for (const z of zones) if (z.y0 < y1 && z.y1 > y0 && z.x1 > gutter && z.x0 < W / 2) stickyAt.push(z.x1 + 4 * s);
  stickyAt.sort((p, q) => p - q);
  let stuck = false, after = false;
  for (let bi = left; bi <= last && bi < spans.length; bi++) {
    const span = spans[bi], book = g.books[bi];
    if (!span || !book) continue;
    const startX = verseToX(cam, W, span[0]), endX = verseToX(cam, W, span[1]);
    const full = String(book.title || '').toUpperCase();
    if (bi === left && startX + gap < gutter) {
      // pushed along by the next book's name: the title, then the abbreviation, then nothing; never clipped
      const nextX = bi + 1 < spans.length && spans[bi + 1] ? verseToX(cam, W, spans[bi + 1][0]) : Infinity;
      const abbr = String(book.abbr || '').toUpperCase();
      for (const text of abbr && abbr !== full ? [full, abbr] : [full]) {
        const w = measure.width(ctx, font, text, sp);
        const total = wArrow + gap + w;
        let box = null;
        for (const at of stickyAt) {
          const x = Math.min(at, nextX - 2 * gap - total);
          const bx = { x0: x, x1: x + total, y0, y1 };
          if (x < 0 || !free(bx, 0)) continue;
          box = bx;
          break;
        }
        if (!box) continue;
        grid.add(box);
        list.push({ bi, text, w, box, arrow: startX < 0 ? 'left' : null });
        stuck = true;
        break;
      }
      continue;
    }
    if (startX >= W) break;
    const abbr = String(book.abbr || '').toUpperCase();
    for (const text of abbr && abbr !== full ? [full, abbr] : [full]) {
      const w = measure.width(ctx, font, text, sp);
      if (startX + gap + w > Math.min(endX, W) - gap) continue;
      const box = dodge({ x0: startX + gap, x1: startX + gap + w, y0, y1 });
      if (box.x0 < startX || !free(box, 10 * s)) continue;
      grid.add(box);
      list.push({ bi, text, w, box, arrow: null });
      break;
    }
  }
  const next = last + 1;
  if (next < spans.length && spans[next] && g.books[next]) {
    const edgeV = xToVerse(cam, W, W);
    const startV = spans[next][0];
    if (startV > edgeV && (startV - edgeV) * cam.ppv <= W) {
      const text = String(g.books[next].title || '').toUpperCase();
      const w = measure.width(ctx, font, text, sp);
      const total = w + gap + wArrow;
      const box = dodge({ x0: W - gutter - total, x1: W - gutter, y0, y1 });
      if (box.x0 > 0 && free(box, 10 * s)) {
        grid.add(box);
        list.push({ bi: next, text, w, box, arrow: 'right' });
        after = true;
      }
    }
  }
  // the solid part of the fades (paintDeepFades) is reserved, so no numeral is placed under it
  const top = Math.max(dp.nums.top - 10 * s, dp.cited.top + dp.cited.h + 4 * s);
  const bottom = Math.max(top + 1, Math.min(L.bandBottom, dp.end));
  const solid = FADE_SOLID * FADE_SPAN * s;
  // a name stepped off a corner button carries its solid part with it
  const lName = list.find((n) => n.arrow === 'left'), rName = list.find((n) => n.arrow === 'right');
  const fade = {
    top, bottom,
    left: stuck ? solid + (lName ? Math.max(0, lName.box.x0 - gutter) : 0) : 0,
    right: after ? W - solid - (rName ? Math.max(0, W - gutter - rName.box.x1) : 0) : W,
  };
  if (stuck) grid.add({ x0: 0, x1: fade.left, y0: top, y1: bottom });
  if (after) grid.add({ x0: fade.right, x1: W, y0: top, y1: bottom });
  return { list, font, sp, stuck, after, y1, wArrow, gap, fade };
}

/**
 * The black fades the stuck names stand on. Painted before the numerals and the centre chapter's wash, so neither is
 * ghosted.
 */
function paintDeepFades(ctx, L, names) {
  if (!names || !names.list.length) return;
  const { s, W } = L;
  const { top, bottom } = names.fade;
  const clearSpan = (1 - FADE_SOLID) * FADE_SPAN * s;
  const stops = (k) => [[0, 'rgba(0,0,0,1)'], [k, 'rgba(0,0,0,0.75)'], [1, 'rgba(0,0,0,0)']];
  if (names.stuck) {
    const span = names.fade.left + clearSpan;
    const gr = gradient(ctx, 0, 0, span, 0, stops(names.fade.left / span));
    if (gr) { ctx.fillStyle = gr; ctx.beginPath(); ctx.rect(0, top, span, bottom - top); ctx.fill(); }
  }
  if (names.after) {
    const span = W - names.fade.right + clearSpan;
    const gr = gradient(ctx, W, 0, W - span, 0, stops((W - names.fade.right) / span));
    if (gr) { ctx.fillStyle = gr; ctx.beginPath(); ctx.rect(W - span, top, span, bottom - top); ctx.fill(); }
  }
}

function paintDeepNames(ctx, L, names) {
  if (!names.list.length) return;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = css('stickyBook');
  for (const n of names.list) {
    if (n.arrow === 'left') {
      setFont(ctx, names.font, 0);
      ctx.fillText('‹', n.box.x0, names.y1);
      setFont(ctx, names.font, names.sp);
      ctx.fillText(n.text, n.box.x0 + names.wArrow + names.gap, names.y1);
    } else if (n.arrow === 'right') {
      setFont(ctx, names.font, names.sp);
      ctx.fillText(n.text, n.box.x0, names.y1);
      setFont(ctx, names.font, 0);
      ctx.fillText('›', n.box.x1 - names.wArrow, names.y1);
    } else {
      setFont(ctx, names.font, names.sp);
      ctx.fillText(n.text, n.box.x0, names.y1);
    }
  }
  setFont(ctx, names.font, 0);
}


/* The verse zoom, past 44 CSS px a verse: each verse's text stands in its cell under the baseline (the plate), and each
   thread's far end is written along its own leg (the comb). */

/** CSS px a verse over which the comb eases in and the chips and leg columns out. */
export const COMB_FROM = 72;
export const COMB_FULL = 112;
/** The comb's share of the cross-fade from which its tags take the room and the taps first. */
export const COMB_LEAD = 0.5;
/** The plate's type, CSS px: the largest that holds the verse, down to the floor, then cut with "…". */
const PLATE_TYPE = { pc: { min: 13, max: 26, head: 13 }, compact: { min: 12, max: 17, head: 12 } };
/** The plate's padding inside a verse's cell, CSS px, and its line height, em. */
const PLATE_PAD = 12;
const PLATE_LEAD = 1.3;
/** A cell narrower than this (CSS px) carries its divider only. */
const PLATE_MIN_CSS = 40;
/**
 * A cell with this share of the canvas or more is the one the frame holds: it has the running head, the rest are
 * dimmed.
 */
const PLATE_HOLD = 0.45;
/** A tag starts this high over the baseline (CSS px), this far beside its leg, in up to this many tiers. */
const COMB_H0 = 12;
const COMB_GAP = 3;
const COMB_TIERS = 3;
/** CSS px radius. */
const FOOT_DOT = 2.5;

/** @type {WeakMap<object, {fn: any, map: Map<number, string>}>} the verses' text, per graph and per reader's Bible */
const TEXTS = new WeakMap();
/** In the reader's own translation; '' until the corpus lands. */
function plateText(g, fs, v) {
  const fn = fs && fs.textOf;
  if (typeof fn !== 'function') return '';
  let c = TEXTS.get(g);
  if (!c || c.fn !== fn) { c = { fn, map: new Map() }; TEXTS.set(g, c); }
  let t = c.map.get(v);
  if (t === undefined) {
    t = String(fn(v) || '').replace(/\s+/g, ' ').trim();
    if (t) c.map.set(v, t);
  }
  return t;
}

/**
 * At most `rows` lines no wider than `width` (device px), the first after `indent`. With more words the last line is
 * cut with "…" when `cut`, else null.
 */
function wrapWords(ctx, font, words, width, indent, rows, cut) {
  const lines = [];
  let line = '', avail = width - indent;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const t = line ? line + ' ' + w : w;
    if (!line || measure.width(ctx, font, t) <= avail) { line = t; continue; }
    lines.push(line);
    if (lines.length >= rows) {
      if (!cut) return null;
      let last = lines[rows - 1];
      const room = rows === 1 ? width - indent : width;
      while (last.indexOf(' ') > 0 && measure.width(ctx, font, last + ' …') > room) last = last.replace(/\s*\S+$/, '');
      lines[rows - 1] = last + ' …';
      return lines;
    }
    line = w; avail = width;
  }
  if (line) lines.push(line);
  return lines.length > rows ? null : lines;
}

/** @type {WeakMap<object, Map<string, any>>} the plates' layouts, per graph: a verse at a cell width, rows and type */
const PLATES = new WeakMap();

/** Each verse's text is laid out on its whole cell, so it never reflows as the reader pans. */
function drawPlates(ctx, g, cam, L, fs, grid) {
  const { s, W, dp, compact } = L;
  const t = L.plateT;
  const type = compact ? PLATE_TYPE.compact : PLATE_TYPE.pc;
  const top = dp.cited.top + dp.cited.h + 6 * s;
  const bottom = Math.min(L.zoneTop, L.bandBottom) - 3 * s;
  if (!(bottom - top > 10 * s)) return;
  const v0 = Math.max(0, Math.floor(xToVerse(cam, W, 0)));
  const v1 = Math.min(g.total - 1, Math.ceil(xToVerse(cam, W, W)));
  const pad = PLATE_PAD * s;
  let layouts = PLATES.get(g);
  if (!layouts) { layouts = new Map(); PLATES.set(g, layouts); }
  if (layouts.size > 400) layouts.clear();
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top - 2 * s, W, bottom - top + 4 * s);
  ctx.clip();
  ctx.globalAlpha = t;
  ctx.fillStyle = css('verseTick');
  const tw = Math.max(1, Math.round(s));
  for (let v = v0; v <= v1 + 1; v++) {
    const x = Math.round(verseToX(cam, W, v));
    if (x >= 0 && x <= W) ctx.fillRect(x, top, tw, bottom - top);
  }
  const cells = [];
  for (let v = v0; v <= v1; v++) {
    const x0 = verseToX(cam, W, v), x1 = verseToX(cam, W, v + 1);
    if (x1 - x0 < PLATE_MIN_CSS * s || x1 < 0 || x0 > W) continue;
    cells.push({ v, x0, x1 });
  }
  const hold = cells.find((c) => c.x1 - c.x0 >= PLATE_HOLD * W && (c.x0 + c.x1) / 2 > 0 && (c.x0 + c.x1) / 2 < W) || null;
  for (const c of cells) {
    const r = refOfVerse(g, c.v);
    const body = plateText(g, fs, c.v);
    const isHold = c === hold;
    // "23", or "140:1" where a chapter starts; the held verse names its chapter in a running head, or on a phone's
    // short band here
    const num = r.verse === 1 ? r.chapter + ':1' : String(r.verse);
    const head = isHold && !compact ? chapterName(r.bookTitle, r.chapter).toUpperCase() : '';
    const prefix = isHold && compact ? spaced(r.abbr) + ' ' + r.chapter + ':' + r.verse : num;
    const width = c.x1 - c.x0 - 2 * pad;
    // keyed on the words themselves: by their length, another translation would draw this one's lines
    const key = [c.v, Math.round(width), Math.round(bottom - top), compact ? 1 : 0, head ? 1 : 0, prefix, body].join('|');
    let lay = layouts.get(key);
    if (!lay) {
      const words = body ? body.split(' ') : [];
      const headH = head ? fontPx(type.head, s) * 1.7 : 0;
      for (let size = type.max; size >= type.min; size--) {
        const font = canvasFont(size, s), numFont = canvasFont(size, s, 600);
        const lh = fontPx(size, s) * PLATE_LEAD;
        const rows = Math.max(1, Math.floor((bottom - top - headH) / lh));
        const indent = measure.width(ctx, numFont, prefix) + fontPx(size, s) * 0.45;
        const lines = wrapWords(ctx, font, words, width, indent, rows, size === type.min);
        if (lines) { lay = { size, font, numFont, lh, indent, lines, headH }; break; }
      }
      layouts.set(key, lay);
    }
    if (!lay) continue;
    ctx.globalAlpha = t * (hold && !isHold ? 0.5 : 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const lx = c.x0 + pad;
    let y = top;
    if (head) {
      const hf = canvasFont(type.head, s, 500);
      setFont(ctx, hf, 0.12 * fontPx(type.head, s));
      ctx.fillStyle = css('centreNumeral');
      ctx.fillText(head, Math.max(lx, L.gutter), y + fontPx(type.head, s) * CAP + 2 * s);
      setFont(ctx, hf, 0);
      y += lay.headH;
    }
    const capY = fontPx(lay.size, s) * 0.95;
    setFont(ctx, lay.numFont, 0);
    ctx.fillStyle = css('centreNumeral');
    ctx.fillText(prefix, lx, y + capY);
    setFont(ctx, lay.font, 0);
    ctx.fillStyle = css('textBody', 0.92);
    for (let k = 0; k < lay.lines.length; k++) {
      ctx.fillText(lay.lines[k], lx + (k === 0 ? lay.indent : 0), y + capY + k * lay.lh);
    }
  }
  ctx.restore();
  grid.add({ x0: 0, x1: W, y0: top, y1: bottom });
}

/**
 * The slots for one foot's tag, up its leg in tiers: rotated boxes along the leg's chord ({x0..y1}: its bounds; ax, ay,
 * ang: how it is drawn).
 */
function combSlots(f, side, w, thick, L) {
  const { s, W, base, camY } = L;
  const yb = base + camY;
  const R = (f.x1 - f.x0) / 2, cx = (f.x0 + f.x1) / 2, A = f.A;
  const legX = (h) => {
    const u = Math.sqrt(Math.max(0, 1 - (h / A) * (h / A)));
    return side ? cx + R * u : cx - R * u;
  };
  const out = [];
  for (let k = 0; k < COMB_TIERS; k++) {
    const h = COMB_H0 * s + k * (w + 14 * s);
    if (!(h + w < A * 0.97)) break;
    const xa = legX(h), xb = legX(h + w);
    let dx = xb - xa, dy = -w;
    const len = Math.hypot(dx, dy);
    dx /= len; dy /= len;
    // a leg leaning past about 25 degrees is a dome's shoulder: no tag along it
    if (Math.abs(dx) > 0.42) break;
    const nx = -dy, ny = dx;    // the leg's right-hand normal: the side the glyphs stand on
    const ax = xa + nx * COMB_GAP * s, ay = yb - h + ny * COMB_GAP * s;
    const xs = [ax, ax + dx * w, ax + nx * thick, ax + dx * w + nx * thick];
    const ys = [ay, ay + dy * w, ay + ny * thick, ay + dy * w + ny * thick];
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), ax, ay, ang: Math.atan2(dy, dx) };
    out.push(box.x0 < 2 * s || box.x1 > W - 2 * s || box.y0 < L.skyTop || box.y1 > yb ? null : box);
  }
  return out;
}

/**
 * Each foot on the frame gets a dot in its thread's colour and its far end along its leg, ranked as the chips are.
 * Returns the memory.
 */
function drawComb(ctx, g, L, fs, feed, grid, memo, labelled, hits, alpha, lead = true) {
  const { s, W, base, camY, sz } = L;
  const yb = base + camY;
  const font = canvasFont(sz.leg, s), fpx = fontPx(sz.leg, s);
  const thick = fpx * 1.05;
  const centre = fs.centre;
  const cands = [];
  ctx.save();
  ctx.globalAlpha = alpha;
  for (const f of feed) {
    const rgb = distanceRampRGB(spanT(g.to[f.i] - g.from[f.i], g.total));
    for (const side of [0, 1]) {
      if (!(side ? f.toOn : f.fromOn)) continue;
      const fx = side ? f.x1 : f.x0;
      if (fx < 0 || fx > W) continue;
      ctx.fillStyle = 'rgb(' + rgb.join(',') + ')';
      ctx.beginPath(); ctx.arc(fx, yb, FOOT_DOT * s, 0, Math.PI * 2); ctx.fill();
      const near = side ? g.to[f.i] : g.from[f.i], far = side ? g.from[f.i] : g.to[f.i];
      const inCentre = !!centre && near >= centre.x0 && near < centre.x1;
      /** @type {any} */
      const c = { key: f.i * 2 + side, i: f.i, tier: inCentre ? 1 : 2, score: g.votes ? g.votes[f.i] : 0, text: '', slots: null };
      c.slots = () => {
        c.text = shortRef(g, far);
        return combSlots(f, side, measure.width(ctx, font, c.text), thick, L);
      };
      cands.push(c);
    }
  }
  // leading, a tag owns its room; else it keeps off what was drawn before, reserves nothing and takes no tap
  const own = lead ? grid : createGrid();
  const res = placeRanked(cands, memo,
    (b, c) => (lead || !labelled.has(c.i)) && !grid.hits(b, 1.5 * s) && (lead || !own.hits(b, 1.5 * s)),
    (b, c) => { own.add(b); if (lead) labelled.add(c.i); });
  setFont(ctx, font, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const fill = css('textBody', 0.88);
  for (const p of res.placed) {
    const b = /** @type {{ x0:number, y0:number, x1:number, y1:number, ax:number, ay:number, ang:number }} */ (p.box);
    ctx.save();
    ctx.translate(b.ax, b.ay);
    ctx.rotate(b.ang);
    haloText(ctx, p.cand.text, 0, -fpx * 0.08, fill, L);
    ctx.restore();
    if (!lead) continue;
    // TAP_MIN about the tag's centre; the core still wins where two targets overlap (hitOverlay)
    const cx = (b.x0 + b.x1) / 2, half = Math.max((b.x1 - b.x0) / 2, (TAP_MIN * s) / 2);
    const cy = (b.y0 + b.y1) / 2, halfY = Math.max((b.y1 - b.y0) / 2 + 4 * s, (TAP_MIN * s) / 2);
    hits.push({ x0: cx - half, x1: cx + half, y0: cy - halfY, y1: cy + halfY, core: { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1 },
      hit: { kind: 'thread', index: p.cand.i } });
  }
  ctx.restore();
  return res.memory;
}

function legBoxes(x0, x1, A, side, w, half, step, h0, L) {
  const { s, W, base, camY } = L;
  const R = (x1 - x0) / 2, cx = (x0 + x1) / 2, yb = base + camY;
  /** @type {Array<Box|null>} */
  const out = [];
  const slots = L.compact ? LEG_SLOTS_COMPACT : LEG_SLOTS;
  for (let k = 0; k < slots; k++) {
    const h = h0 + k * step;
    if (!(h < A * 0.97)) break;
    const y = yb - h;
    if (y - half < L.skyTop) break;
    const u = Math.sqrt(Math.max(0, 1 - (h / A) * (h / A)));
    const lx = side ? cx + R * u : cx - R * u;
    if (lx < 0 || lx > W) break;
    const box = side
      ? { x0: lx - 5 * s - w, x1: lx - 5 * s, y0: y - half, y1: y + half }
      : { x0: lx + 5 * s, x1: lx + 5 * s + w, y0: y - half, y1: y + half };
    out.push(box.x0 < 2 * s || box.x1 > W - 2 * s || box.y1 > base - 2 * s ? null : box);
  }
  return out;
}

/** The point of a body nearest the middle of what the frame holds of it, in the sky. */
function bodyPoint(x0, x1, A, L, margin) {
  const xa = Math.max(0, x0), xb = Math.min(L.W, x1);
  if (!(xb > xa)) return null;
  const yb = L.base + L.camY, mid = (xa + xb) / 2;
  for (let k = 0; k <= 16; k++) {
    for (const dir of k === 0 ? [1] : [1, -1]) {
      const x = mid + (dir * (xb - xa) * k) / 32;
      const y = yb - arcHeightAt(x, x0, x1, A);
      if (y >= L.skyTop + margin && y <= L.base - margin) return { x, y };
    }
  }
  return null;
}

function haloText(ctx, text, x, y, fill, L) {
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3 * L.s;
  ctx.strokeStyle = L.bg;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** The least room between the two names under a chosen line, CSS px. */
const FEET_GAP = 12;

/**
 * The chosen line and where its feet's references go, known before the ruler is painted, so the bars leave the ground
 * under them clear. Null when no line is chosen.
 * @returns {null|{a:number, b:number, x0:number, x1:number, on0:boolean, on1:boolean, key:any,
 * font:string, fpx:number, feet:Array<{text:string, box:Box}>}}
 */
function chosenOf(ctx, g, cam, L, fs) {
  const view = fs.view || {};
  let a = -1, b = -1, fa = 0, fb = 0, key = null;
  if (view.focusProphecy >= 0 && g.prophecy && g.prophecy[view.focusProphecy]) {
    const p = g.prophecy[view.focusProphecy];
    a = Math.min(p.a, p.b); b = Math.max(p.a, p.b); key = 'p' + view.focusProphecy;
  } else if (fs.focusArc >= 0 && fs.focusArc < g.count) {
    const i = fs.focusArc, fan = fansOf(g);
    a = g.from[i]; b = g.to[i]; fa = fan.fanA[i]; fb = fan.fanB[i]; key = i;
  }
  if (key === null) return null;
  const { s, W, base, camY, sz } = L;
  const x0 = footX(cam, W, a, fa), x1 = footX(cam, W, b, fb);
  // a foot under the open panel is off the frame the reader sees
  const on0 = x0 >= 0 && x0 <= W, on1 = x1 >= 0 && x1 <= W;
  const font = canvasFont(sz.chosen, s, 600), fpx = fontPx(sz.chosen, s);
  const strip = L.deepT < 0.5 ? L.ov.cited : L.dp.cited;
  const y0 = base + camY + (strip.top + strip.h - base) + 2 * s;
  const feet = [];
  // a foot with one of the path's numbers on it has its name beside that number in the list
  const numbered = (/** @type {number} */ verse) => !!view.stops && view.stops.some((/** @type {any} */ p) => p.n > 0 && p.verse === verse);
  for (const [on, x, verse] of /** @type {Array<[boolean, number, number]>} */ ([[on0, x0, a], [on1, x1, b]])) {
    if (!on || numbered(verse)) continue;
    const text = shortRef(g, verse);
    const w = measure.width(ctx, font, text);
    const lx = Math.min(Math.max(x - w / 2, 2 * s), W - 2 * s - w);
    feet.push({ text, box: { x0: lx, x1: lx + w, y0, y1: y0 + fpx * CAP } });
  }
  // two feet close together: their names stand side by side, not run into one
  if (feet.length === 2) {
    const p = feet[0].box, q = feet[1].box;
    const short = FEET_GAP * s - (q.x0 - p.x1);
    if (short > 0) {
      const roomR = W - 2 * s - q.x1, roomL = p.x0 - 2 * s;
      let r = Math.min(short / 2, roomR);
      const l = Math.min(short - r, roomL);
      r = Math.min(short - l, roomR);
      p.x0 -= l; p.x1 -= l; q.x0 += r; q.x1 += r;
    }
  }
  const clear = feet.filter(({ box }) => box.y1 <= L.H && !L.zones.some((z) => boxesMeet(box, z)));
  return { a, b, x0, x1, on0, on1, key, font, fpx, feet: clear };
}

const footHoles = (ch, s) => (ch ? ch.feet.map((f) => ({ x0: f.box.x0 - 4 * s, x1: f.box.x1 + 4 * s, y0: f.box.y0 - 3 * s, y1: f.box.y1 + 3 * s })) : []);

/**
 * The verse the reader stands on with none of its lines open, or the one open in a letter's list, as chosenOf's one
 * foot. Null with neither, or with its foot off the frame.
 */
function standOf(ctx, g, cam, L, view) {
  const r = view && view.scene ? view.focusRange : null;
  if (!r || !(r[0] >= 0) || !(r[1] < g.total)) return null;
  // a whole chapter has its gold number: a dot at its middle would name a verse nobody chose
  const [lo, hi] = chapterRange(g, g.chapterOfVerse[r[0]]);
  if (view.scene === 'verse' && r[0] === lo && r[1] === hi && hi > lo) return null;
  const { s, W, base, camY, sz } = L;
  const x = verseToX(cam, W, (r[0] + r[1] + 1) / 2);
  if (!(x >= 0 && x <= W)) return null;
  const font = canvasFont(sz.chosen, s, 600), fpx = fontPx(sz.chosen, s);
  const strip = L.deepT < 0.5 ? L.ov.cited : L.dp.cited;
  const y0 = base + camY + (strip.top + strip.h - base) + 2 * s;
  const last = refOfVerse(g, r[1]);
  const text = shortRef(g, r[0]) + (r[1] > r[0] && last.chapterIndex === refOfVerse(g, r[0]).chapterIndex ? '-' + last.verse : '');
  const w = measure.width(ctx, font, text);
  const lx = Math.min(Math.max(x - w / 2, 2 * s), W - 2 * s - w);
  const box = { x0: lx, x1: lx + w, y0, y1: y0 + fpx * CAP };
  const clear = box.y1 <= L.H && !L.zones.some((z) => boxesMeet(box, z));
  return { x, font, feet: clear ? [{ text, box }] : [] };
}

function footDot(ctx, x, y, r, s, fill) {
  ctx.fillStyle = css('chosenFootRing');
  ctx.beginPath(); ctx.arc(x, y, r + inkWidth('chosenFootRing') * s * (r > 3 * s ? 1 : 0.6), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

function drawStand(ctx, L, grid, stand) {
  footDot(ctx, stand.x, L.base + L.camY, 4 * L.s, L.s, css('chosenFoot'));
  setFont(ctx, stand.font, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (const f of stand.feet) {
    grid.add(f.box);
    haloText(ctx, f.text, f.box.x0, f.box.y1, css('chosenLabel'), L);
  }
}

/**
 * A small bead where each line of the verse the reader stands on comes down. They step back with their lines while one
 * is open (`one`).
 */
function drawLitFeet(ctx, g, cam, L, view, one) {
  const r = view && view.scene === 'verse' ? view.focusRange : null;
  const ids = r && view.lit;
  if (!ids || !ids.length) return;
  const { s, W } = L;
  const yb = L.base + L.camY;
  const fan = fansOf(g);
  const back = one ? LIT_BACK : 1;
  const bright = view.bright && view.bright.length ? new Set(Array.from(view.bright)) : null;
  /** each far end once, the bright lines' over the faint ones' @type {Map<number, { x: number, bright: boolean }>} */
  const beads = new Map();
  for (let k = 0; k < ids.length; k++) {
    const i = ids[k];
    const [a, b] = threadEnds(g, i);
    const near = a >= r[0] && a <= r[1];
    const verse = near ? b : a;
    const gold = !bright || bright.has(i);
    if (beads.has(verse) && !gold) continue;
    const x = footX(cam, W, verse, (near ? fan.fanB[i] : fan.fanA[i]) || 0);
    if (x >= 0 && x <= W) beads.set(verse, { x, bright: gold });
  }
  for (const b of beads.values()) if (!b.bright) footDot(ctx, b.x, yb, 1.4 * s, s, css('lit', 0.5 * back));
  for (const b of beads.values()) if (b.bright) footDot(ctx, b.x, yb, 2 * s, s, css('lit', back));
}

/** A number's disc on the path, CSS px across, and how many numbers one place shows before "+n". */
const STOP_D = 20;
const STOP_D_PC = 22;
const STOPS_MOST = 4;

/**
 * The path's stops at the baseline, numbered as in the panel's list, the one the reader is at filled with gold; stops
 * too close share a long ring. A stop on a way off the path is a gray bead, as the list gives it no number; a letter's
 * cited verses ('cite') are gold beads.
 * @param {CanvasRenderingContext2D} ctx @param {any} g @param {any} cam @param {any} L
 * @param {{ stops?: import('./use-journey.js').PathPicture['stops'] }} view
 * @param {any} grid @param {OverlayBox[]} hits
 */
function drawStops(ctx, g, cam, L, view, grid, hits) {
  const stops = view && view.stops;
  if (!stops || !stops.length) return;
  const { s, W } = L;
  const yb = L.base + L.camY;
  const at = (/** @type {{ verse: number, verseEnd?: number }} */ p) => verseToX(cam, W, (p.verse + (p.verseEnd || p.verse) + 1) / 2);
  const bare = { side: true, cite: true };
  for (const p of stops) {
    const x = at(p);
    if (!bare[p.kind] || !(x >= 0 && x <= W)) continue;
    const cite = p.kind === 'cite', r = (cite ? 3 : 2.5) * s;
    footDot(ctx, x, yb, r, s, css(cite ? 'chosenFoot' : 'stopSideText'));
    const t = TAP_MIN * s / 2;
    if (cite) hits.push({ x0: x - t, x1: x + t, y0: yb - t, y1: yb + t, hit: { kind: 'stop', id: p.id }, core: { x0: x - r, x1: x + r, y0: yb - r, y1: yb + r } });
  }
  const d = (L.compact ? STOP_D : STOP_D_PC) * s, font = canvasFont(L.compact ? 12 : 13, s, 600);
  /** One verse gone to twice is one place: its numbers share a ring from the start. */
  let spots = stops.filter((p) => !bare[p.kind]).map((p) => ({ x: at(p), n: 1, stops: [p] }))
    .filter((p) => p.x >= 0 && p.x <= W).sort((a, b) => a.x - b.x || a.stops[0].n - b.stops[0].n);
  const cells = (/** @type {{ stops: any[] }} */ p) => Math.min(p.stops.length, STOPS_MOST + 1);
  const wide = (/** @type {{ stops: any[] }} */ p) => d + (cells(p) - 1) * d * 0.86;
  // where a ring stands once it is kept on the frame: that is where two of them meet
  const mid = (/** @type {{ x: number, stops: any[] }} */ p) => Math.min(Math.max(p.x, 2 * s + wide(p) / 2), W - 2 * s - wide(p) / 2);
  for (let again = true; again;) {
    again = false;
    /** @type {typeof spots} */
    const next = [];
    for (const p of spots) {
      const q = next[next.length - 1];
      if (q && mid(p) - mid(q) < (wide(p) + wide(q)) / 2 + 3 * s) {
        q.x = (q.x * q.n + p.x * p.n) / (q.n + p.n); q.n += p.n; q.stops = q.stops.concat(p.stops);
        again = true;
      } else next.push(p);
    }
    spots = next;
  }
  setFont(ctx, font, 0);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (const p of spots) {
    p.stops.sort((a, b) => a.n - b.n);
    const w = wide(p), h = d;
    const x0 = mid(p) - w / 2;
    const box = { x0, x1: x0 + w, y0: yb - h / 2, y1: yb + h / 2 };
    const here = p.stops.find((q) => q.kind === 'here');
    const way = p.stops.some((q) => q.kind !== 'ahead');
    roundRectPath(ctx, { x0: x0 - 2 * s, x1: x0 + w + 2 * s, y0: box.y0 - 2 * s, y1: box.y1 + 2 * s }, h / 2 + 2 * s);
    ctx.fillStyle = css('stopFill'); ctx.fill();
    roundRectPath(ctx, box, h / 2);
    ctx.lineWidth = inkWidth(way ? 'stopRing' : 'stopSide') * s;
    ctx.strokeStyle = css(way ? 'stopRing' : 'stopSide'); ctx.stroke();
    // more than a ring shows: the one the reader is at always, the rest counted
    let shown = p.stops;
    if (shown.length > STOPS_MOST + 1) {
      shown = shown.slice(0, STOPS_MOST);
      if (here && !shown.includes(here)) shown[STOPS_MOST - 1] = here;
    }
    const step = d * 0.86;
    shown.forEach((q, k) => {
      const cx = x0 + d / 2 + k * step;
      if (q === here) {
        ctx.fillStyle = css('stopHere');
        ctx.beginPath(); ctx.arc(cx, yb, d / 2 - 2 * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = css(q === here ? 'stopHereText' : q.kind === 'ahead' ? 'stopSideText' : 'stopText');
      ctx.fillText(String(q.n), cx, yb + 0.5 * s);
      const core = { x0: cx - step / 2, x1: cx + step / 2, y0: box.y0, y1: box.y1 };
      hits.push({ x0: core.x0, x1: core.x1, y0: yb - TAP_MIN * s / 2, y1: yb + TAP_MIN * s / 2, hit: { kind: 'stop', id: q.id }, core });
    });
    if (shown.length < p.stops.length) {
      ctx.fillStyle = css('stopSideText');
      ctx.fillText('+' + (p.stops.length - shown.length), x0 + d / 2 + shown.length * step, yb + 0.5 * s);
    }
    grid.add({ x0: box.x0 - 3 * s, x1: box.x1 + 3 * s, y0: box.y0, y1: box.y1 });
  }
  ctx.textAlign = 'left';
}

/**
 * A gold dot and the reference at each foot; an end off the frame is written beside its leg, or at the body's middle
 * when neither foot is on it. Only the chrome's zones refuse it. Returns whether a line is chosen.
 */
function drawChosen(ctx, g, cam, L, fs, grid, labelled, ch) {
  if (!ch) return false;
  const view = fs.view || {};
  const { a, b, x0, x1, on0, on1, key, font, fpx } = ch;
  const { s, camY, base } = L;
  const yb = base + camY;
  for (const [on, x] of [[on0, x0], [on1, x1]]) {
    if (!on) continue;
    ctx.fillStyle = css('chosenFootRing');
    ctx.beginPath(); ctx.arc(x, yb, 4 * s + inkWidth('chosenFootRing') * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = css('chosenFoot');
    ctx.beginPath(); ctx.arc(x, yb, 4 * s, 0, Math.PI * 2); ctx.fill();
  }
  setFont(ctx, font, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const gold = css('chosenLabel');
  let any = false;
  const outOfZones = (box) => !L.zones.some((z) => boxesMeet(box, z));
  for (const f of ch.feet) {
    grid.add(f.box);
    haloText(ctx, f.text, f.box.x0, f.box.y1, gold, L);
    any = true;
  }
  const A = arcShape((x1 - x0) * 0.5, view.squash).A;
  ctx.textBaseline = 'middle';
  if (on0 !== on1) {
    const side = on0 ? 0 : 1;
    const text = side ? '← ' + shortRef(g, a) : shortRef(g, b) + ' →';
    const w = measure.width(ctx, font, text);
    const slots = legBoxes(x0, x1, A, side, w, fpx * 0.55, fpx * 1.4, camY + 24 * s, L);
    const box = slots.find((q) => q && outOfZones(q));
    if (box) { grid.add(box); haloText(ctx, text, box.x0, (box.y0 + box.y1) / 2, gold, L); any = true; }
  } else if (!on0 && !on1) {
    const pt = bodyPoint(x0, x1, A, L, fpx);
    if (pt) {
      const text = shortRef(g, a) + ' · ' + shortRef(g, b);
      const w = measure.width(ctx, font, text);
      const x = Math.max(8 * s, Math.min(pt.x - w / 2, L.W - 8 * s - w));
      const box = { x0: x, x1: x + w, y0: pt.y - fpx * 0.55, y1: pt.y + fpx * 0.55 };
      if (outOfZones(box)) { grid.add(box); haloText(ctx, text, box.x0, pt.y, gold, L); any = true; }
    }
  }
  if (any) labelled.add(key);
  return true;
}

/**
 * A foot that may carry a chip: key = thread * 2 + side (0 the from-foot, 1 the to-foot); tier 1 in the centre chapter,
 * else 2; score its thread's votes; fx its x, device px.
 * @typedef {{ key:number, i:number, side:number, tier:number, score:number, fx:number, text?:string }} ChipFoot
 */

/** @type {WeakMap<object, Uint8Array>} the feet placed last frame, marked by key (set and cleared per pass) */
const MARKS = new WeakMap();

/**
 * The chips' candidates: in each `bucketW` of foot x, the best `keep` feet by tier, then placed last frame, then votes,
 * then key; and every foot placed last frame (hysteresis). One pass with no sort: at 6x the frame holds some 17,000
 * threads, and sorting each bucket takes 8 ms a frame.
 * @param {any} g @param {any} cam
 * @param {{width:number, base:number, squash:number, density:any, inset?:number}} view  labelFeed's
 * @param {{ left:number, right:number, bucketW:number, keep:number,
 * centre?: {x0:number, x1:number}|null, memory?: Map<any, number>|null, only?: Set<number>|null }} o
 * @returns {ChipFoot[]}
 */
export function chipKeepers(g, cam, view, o) {
  if (!g || !(g.count > 0) || !(o.bucketW > 0) || !(o.keep > 0)) return [];
  const { left, right, bucketW, keep } = o;
  const c0 = o.centre ? o.centre.x0 : 0, c1 = o.centre ? o.centre.x1 : 0;
  let mark = MARKS.get(g);
  if (!mark || mark.length !== 2 * g.count) { mark = new Uint8Array(2 * g.count); MARKS.set(g, mark); }
  const memory = o.memory || null;
  if (memory) for (const k of memory.keys()) if (k >= 0 && k < mark.length) mark[k] = 1;
  const nb = Math.max(1, Math.floor(Math.max(0, right) / bucketW) + 1), size = nb * keep;
  const bKey = new Int32Array(size).fill(-1), bTier = new Uint8Array(size), bWas = new Uint8Array(size);
  const bScore = new Float64Array(size), bFx = new Float64Array(size);
  const votes = g.votes, from = g.from, to = g.to;
  /** @type {ChipFoot[]} */
  const recs = [];
  const take = (key, i, fx, near) => {
    const tier = near >= c0 && near < c1 ? 1 : 2, was = mark[key] ? 0 : 1, score = votes ? votes[i] : 0;
    if (!was) recs.push({ key, i, side: key & 1, tier, score, fx });
    const b0 = Math.floor(fx / bucketW) * keep;
    // > 0: this foot ranks under the one in slot q (an empty slot ranks under everything)
    const under = (q) => bKey[q] >= 0 && ((tier - bTier[q]) || (was - bWas[q]) || (bScore[q] - score) || (key - bKey[q])) > 0;
    if (under(b0 + keep - 1)) return;
    let j = 0;
    while (j < keep && under(b0 + j)) j++;
    for (let q = b0 + keep - 1; q > b0 + j; q--) {
      bKey[q] = bKey[q - 1]; bTier[q] = bTier[q - 1]; bWas[q] = bWas[q - 1]; bScore[q] = bScore[q - 1]; bFx[q] = bFx[q - 1];
    }
    const q = b0 + j;
    bKey[q] = key; bTier[q] = tier; bWas[q] = was; bScore[q] = score; bFx[q] = fx;
  };
  eachLabelThread(g, cam, view, o, (i, x0, x1, _A, fromOn, toOn) => {
    if (fromOn && x0 >= left && x0 <= right) take(i * 2, i, x0, from[i]);
    if (toOn && x1 >= left && x1 <= right) take(i * 2 + 1, i, x1, to[i]);
  });
  if (memory) for (const k of memory.keys()) if (k >= 0 && k < mark.length) mark[k] = 0;
  for (let q = 0; q < size; q++) {
    const key = bKey[q];
    if (key >= 0 && bWas[q]) recs.push({ key, i: key >> 1, side: key & 1, tier: bTier[q], score: bScore[q], fx: bFx[q] });
  }
  return recs;
}

/**
 * The chips at the feet, "Isa 53:5 · 1 Pet 2:24", the near foot first, one per thread. A chip takes its foot's centre,
 * else steps right or left of it. Returns the memory for the next frame.
 */
function drawChips(ctx, g, cam, L, fs, grid, m, labelled, quiet) {
  const memo = m.chips;
  const { s, W, base, camY, sz, gutter, inset } = L;
  const font = canvasFont(sz.chip, s), fpx = fontPx(sz.chip, s);
  const h = fpx + 8 * s;
  const y1 = base + camY - 12 * s, y0 = y1 - h;
  if (y0 < L.skyTop || y1 > base) return memo;
  const every = sz.every * s;
  const centre = fs.centre || null;
  const view = fs.view;
  // the same camera and layout keep last frame's keepers
  const key = [cam.x, cam.ppv, camY, fs.density, W, gutter, every, view.base, view.squash, inset,
    centre ? centre.x0 : -1, centre ? centre.x1 : -1, filterSerial(g), L.only ? view.litKey : ''].join('|');
  if (!m.chipCache || m.chipCache.key !== key) {
    m.chipCache = {
      key,
      recs: chipKeepers(g, cam, { width: W, base: view.base, squash: view.squash, density: fs.density, inset },
        { left: gutter, right: W - gutter, bucketW: every / 4, keep: 3, centre, memory: memo, only: L.only }),
    };
  }
  /** @type {any[]} */
  const cands = m.chipCache.recs.map((r) => {
    /** @type {any} */
    const c = { key: r.key, i: r.i, tier: r.tier, score: r.score, text: '', slots: null };
    c.slots = () => {
      if (!r.text) {
        const near = r.side ? g.to[r.i] : g.from[r.i], far = r.side ? g.from[r.i] : g.to[r.i];
        r.text = shortRef(g, near) + ' · ' + shortRef(g, far);
      }
      c.text = r.text;
      const w = measure.width(ctx, font, c.text) + 20 * s;
      return [r.fx - w / 2, r.fx - 12 * s, r.fx + 12 * s - w].map((x0) => ({ x0, x1: x0 + w, y0, y1 }));
    };
    return c;
  });
  const spacing = createGrid(256 * s);
  const room = (b) => { const cx = (b.x0 + b.x1) / 2; return { x0: cx - every / 2, x1: cx + every / 2, y0, y1 }; };
  const res = placeRanked(cands, memo,
    (b, c) => !labelled.has(c.i) && b.x0 >= 2 * s && b.x1 <= W - 2 * s && !grid.hits(b, 6 * s) && !spacing.hits(room(b)),
    (b, c) => { grid.add(b); spacing.add(room(b)); labelled.add(c.i); });
  ctx.save();
  ctx.globalAlpha = L.deepT * quiet;
  setFont(ctx, font, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = inkWidth('chipBorder') * s;
  for (const p of res.placed) {
    roundRectPath(ctx, p.box, 6 * s);
    ctx.fillStyle = css('chipFill');
    ctx.fill();
    ctx.strokeStyle = css('chipBorder');
    ctx.stroke();
    ctx.fillStyle = css('chipText');
    ctx.fillText(p.cand.text, (p.box.x0 + p.box.x1) / 2, (p.box.y0 + p.box.y1) / 2 + 0.06 * fpx);
  }
  ctx.restore();
  return res.memory;
}

/** The leg labels' feed (labelFeed with the fly-overs), kept while the camera and the frame stand still. */
function legFeed(g, cam, L, fs, m) {
  const view = fs.view;
  const key = [cam.x, cam.ppv, L.camY, fs.density, L.W, view.base, view.squash, L.inset, filterSerial(g), L.only ? view.litKey : ''].join('|');
  if (!m.feedCache || m.feedCache.key !== key) {
    m.feedCache = {
      key,
      feed: labelFeed(g, cam, { width: L.W, base: view.base, squash: view.squash, density: fs.density, inset: L.inset }, { flyovers: true, only: L.only }),
    };
  }
  return m.feedCache.feed;
}

/**
 * The far end of each thread with one foot on the frame, beside its near leg at the lowest height where it meets
 * nothing ("Matt 8:17 →", "← Gen 22:2"). A thread with only its body in the sky is named "a · b" at the body's middle,
 * after every leg.
 */
function drawLegs(ctx, g, L, fs, feed, grid, memo, labelled, quiet) {
  const { s, W, camY, sz } = L;
  const font = canvasFont(sz.leg, s), fpx = fontPx(sz.leg, s);
  // over the chips' band, so a name never waits on a chip for its slot
  const half = fpx * 0.55, step = fpx * 1.4, h0 = camY + (12 + 8 + 6) * s + fontPx(sz.chip, s) + half;
  const centre = fs.centre;
  const cands = [];
  let flies = 0, placedFly = 0;
  for (const f of feed) {
    if (f.fromOn !== f.toOn) {
      const side = f.fromOn ? 0 : 1;
      const fx = side ? f.x1 : f.x0;
      if (fx < 0 || fx > W) continue;
      const near = side ? g.to[f.i] : g.from[f.i], far = side ? g.from[f.i] : g.to[f.i];
      const inCentre = !!centre && near >= centre.x0 && near < centre.x1;
      const c = { key: f.i, i: f.i, tier: inCentre ? 1 : 2, score: g.votes ? g.votes[f.i] : 0, text: '', slots: null };
      c.slots = () => {
        c.text = side ? '← ' + shortRef(g, far) : shortRef(g, far) + ' →';
        return legBoxes(f.x0, f.x1, f.A, side, measure.width(ctx, font, c.text), half, step, h0, L);
      };
      cands.push(c);
    } else if (!f.fromOn && camY > 0 && flies < 200) {
      // bodies are named only up in the sky: at the baseline the feet carry the names
      flies++;
      const c = { key: f.i, i: f.i, tier: 3, score: g.votes ? g.votes[f.i] : 0, text: '', slots: null };
      c.slots = () => {
        const pt = bodyPoint(f.x0, f.x1, f.A, L, half + 2 * s);
        if (!pt) return [];
        c.text = shortRef(g, g.from[f.i]) + ' · ' + shortRef(g, g.to[f.i]);
        const w = measure.width(ctx, font, c.text);
        return [0, -1.6, 1.6].map((k) => ({ x0: pt.x - w / 2, x1: pt.x + w / 2, y0: pt.y + k * step - half, y1: pt.y + k * step + half }))
          .map((b) => (b.x0 < 2 * s || b.x1 > W - 2 * s || b.y0 < L.skyTop || b.y1 > L.base - 2 * s ? null : b));
      };
      cands.push(c);
    }
  }
  const clear = (L.compact ? LEG_CLEAR_COMPACT : LEG_CLEAR) * s;
  const res = placeRanked(cands, memo,
    (b, c) => !labelled.has(c.i) && !grid.hits({ x0: b.x0 - clear, x1: b.x1 + clear, y0: b.y0, y1: b.y1 }, 2 * s)
      && (c.tier < 3 || placedFly++ < FLY_LABELS),
    (b, c) => { grid.add(b); labelled.add(c.i); });
  ctx.save();
  ctx.globalAlpha = quiet;
  setFont(ctx, font, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const fill = css('textBody', 0.85);
  for (const p of res.placed) haloText(ctx, p.cand.text, p.box.x0, (p.box.y0 + p.box.y1) / 2, fill, L);
  ctx.restore();
  return res.memory;
}

/**
 * The altitude ruler, only above the baseline: each mark stands where a thread of that span would crown. Most heights
 * have none in view, so the frame's middle row always reads out its own span. The marks are returned with or without a
 * 2D context.
 * @returns {number[]} the marks' spans in view, bottom to top
 */
function drawAltitude(ctx, g, cam, view, v, chrome, out) {
  const shown = [];
  const camY = cam.y > 0 ? cam.y : 0;
  if (out) out.span = 0;
  if (!(camY > 0) || !g || !(g.total > 0)) return shown;
  const DPR = v.DPR, base = view.base, top = view.inset > 0 ? view.inset : 0;
  const size = Math.max(12, (chrome && chrome.fsRuler) || 12);
  const fs = fontPx(size, DPR);
  const bg = (chrome && chrome.bg) || '#000000';
  if (ctx) {
    ctx.save();
    setFont(ctx, canvasFont(size, DPR), 0);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineWidth = DPR;
  }
  const marksY = [];
  for (const m of ALTITUDE_MARKS) {
    const y = base + camY - arcShape((m.span * cam.ppv) / 2, view.squash).A;
    if (y < top + fs || y > base - fs) continue;
    shown.push(m.span);
    if (!ctx) continue;
    const rgb = distanceRampRGB(Math.pow(m.span / g.total, 0.40)).join(',');
    const text = m.span.toLocaleString('en-US') + ' · ' + m.name;
    ctx.strokeStyle = 'rgba(' + rgb + ',0.85)';
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(14 * DPR, y); ctx.stroke();
    const w = ctx.measureText(text).width;
    const box = { x0: 18 * DPR, x1: 18 * DPR + w, y0: y - fs * 0.7, y1: y + fs * 0.7 };
    ctx.lineWidth = 3 * DPR;
    ctx.strokeStyle = bg;
    ctx.strokeText(text, box.x0, y);
    ctx.lineWidth = DPR;
    ctx.fillStyle = 'rgba(' + rgb + ',0.95)';
    ctx.fillText(text, box.x0, y);
    if (view.reserved) view.reserved.push(box);
    marksY.push(y);
  }
  const yMid = (top + base) / 2;
  const span = spanAtHeight(base + camY - yMid, cam.ppv, view.squash);
  if (span >= 1 && out) out.span = Math.round(span);
  if (ctx && span >= 1 && !marksY.some((y) => Math.abs(y - yMid) < fs * 1.6)) {
    const rgb = distanceRampRGB(Math.pow(Math.min(span, g.total) / g.total, 0.40)).join(',');
    const text = '~' + Math.round(span).toLocaleString('en-US') + ' verses';
    ctx.strokeStyle = 'rgba(' + rgb + ',0.6)';
    ctx.beginPath(); ctx.moveTo(0, yMid); ctx.lineTo(8 * DPR, yMid); ctx.stroke();
    const w = ctx.measureText(text).width;
    const box = { x0: 12 * DPR, x1: 12 * DPR + w, y0: yMid - fs * 0.7, y1: yMid + fs * 0.7 };
    ctx.lineWidth = 3 * DPR;
    ctx.strokeStyle = bg;
    ctx.strokeText(text, box.x0, yMid);
    ctx.lineWidth = DPR;
    // in the chrome's ink: in the ramp's colour it blended into the threads of that span behind it
    ctx.fillStyle = css('textBody', 0.92);
    ctx.fillText(text, box.x0, yMid);
    if (view.reserved) view.reserved.push(box);
  }
  if (ctx) ctx.restore();
  return shown;
}

/** The elevator's own strip, CSS px in from the right edge: the names keep clear of it. */
const ELEVATOR_ZONE_CSS = 24;
/**
 * How far in a finger finds it. The strip past the drawn one yields to a name or a number there (use-web-selection.js
 * liftAt).
 */
const ELEVATOR_REACH_CSS = 44;

/**
 * A thin track down the right edge, its thumb at camY / maxCamY, only once there is a sky to climb. Returns the track's
 * box (`reach`: the x a finger finds it from), the height its top stands for and the thumb's fraction, or null.
 * @returns {{x0:number, x1:number, y0:number, y1:number, maxY:number, at:number, reach:number}|null}
 */
function drawElevator(ctx, cam, view, v, chrome, yf) {
  if (!yf) return null;
  const maxY = maxCamY(cam, yf);
  if (!(maxY > 0)) return null;
  const DPR = v.DPR, W = v.W, base = view.base, top = view.inset > 0 ? view.inset : 0;
  const y0 = top + 8 * DPR, y1 = base - 8 * DPR;
  if (!(y1 > y0)) return null;
  const camY = cam.y > 0 ? cam.y : 0;
  const at = Math.min(1, camY / maxY);
  const box = { x0: W - ELEVATOR_ZONE_CSS * DPR, x1: W, y0, y1, maxY, at, reach: W - ELEVATOR_REACH_CSS * DPR };
  if (view.reserved) view.reserved.push({ x0: box.x0, x1: box.x1, y0, y1 });
  if (!ctx) return box;
  const x = W - 10 * DPR;
  ctx.save();
  ctx.lineWidth = 1.5 * DPR;
  ctx.strokeStyle = css('textBody', 0.28);
  ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
  // where a chapter, a book, a testament and the canon crown, in the ramp's colour (g.total for its scale)
  if (view.total > 0) {
    for (const m of ALTITUDE_MARKS) {
      const f = arcShape((m.span * cam.ppv) / 2, view.squash).A / maxY;
      if (!(f > 0.005) || f > 1) continue;
      const my = y1 - f * (y1 - y0);
      ctx.strokeStyle = 'rgba(' + distanceRampRGB(Math.pow(m.span / view.total, 0.40)).join(',') + ',0.9)';
      ctx.beginPath(); ctx.moveTo(x - 5 * DPR, my); ctx.lineTo(x + 5 * DPR, my); ctx.stroke();
    }
  }
  // gold once the reader has left the baseline
  const th = 18 * DPR, tw = 6 * DPR, cy = y1 - at * (y1 - y0);
  const ty0 = Math.max(y0, Math.min(y1 - th, cy - th / 2)), r = tw / 2;
  ctx.beginPath();
  ctx.moveTo(x - r, ty0 + r); ctx.arc(x, ty0 + r, r, Math.PI, 0);
  ctx.lineTo(x + r, ty0 + th - r); ctx.arc(x, ty0 + th - r, r, 0, Math.PI); ctx.closePath();
  ctx.fillStyle = camY > 0 ? css('gold', 0.95) : css('textBody', 0.6);
  ctx.fill();
  ctx.restore();
  return box;
}

/**
 * What the rails show, CSS px, for the browser walk (data-rails). Written to the screen's own root: a document query
 * finds the first one mounted.
 * @param {any} ro @param {any} p @param {any} g @param {any} cam @param {any} camV
 * @param {{W:number, H:number, DPR:number}} v
 * @param {HTMLElement|null} [root]  the screen's .sw-root (useWebRenderer's wrapRef)
 */
export function publishRails(ro, p, g, cam, camV, v, root) {
  const el = ro && ro.width && root && typeof root.setAttribute === 'function' ? root : null;
  if (!el || !g) return;
  const rails = railFrame({ H: v.H, DPR: v.DPR, inset: ro.inset }, ro.base);
  const top = [];
  if (p && p.votRail && p.votRail.segments) {
    for (const seg of p.votRail.segments) {
      if (!seg.count) continue;
      const span = segmentSpan(seg, ro);
      if (span) top.push({ label: (seg.short || seg.label), x0: +(span.x0 / v.DPR).toFixed(1), x1: +(span.x1 / v.DPR).toFixed(1) });
    }
  }
  const bottom = [];
  const span = bookSpans(g);
  for (let bi = 0; bi < span.length; bi++) {
    if (!span[bi]) continue;
    const x0 = verseToX(cam, v.W, span[bi][0]), x1 = verseToX(cam, v.W, span[bi][1]);
    if (x1 < 0 || x0 > v.W) continue;
    bottom.push({ label: g.books[bi].title, x0: +(x0 / v.DPR).toFixed(1), x1: +(x1 / v.DPR).toFixed(1) });
  }
  el.setAttribute('data-rails', JSON.stringify({
    topY: +(rails.topY / v.DPR).toFixed(1), bottomY: +(rails.bottomY / v.DPR).toFixed(1),
    top, bottom, camV: camV ? { x: camV.x, ppv: camV.ppv, total: camV.total } : null, cam: { x: cam.x, ppv: cam.ppv, total: cam.total },
  }));
  el.style.setProperty('--sw-rail-top', (rails.topY / v.DPR).toFixed(0) + 'px');
  el.style.setProperty('--sw-rail-bottom', (rails.bottomY / v.DPR).toFixed(0) + 'px');
}

/**
 * The scripture rail under My Web, by the canon overview's law for names, on one row.
 * @param {any} ctx @param {any} g @param {any} cam @param {any} view
 * @param {{W:number, H:number, DPR:number}} v
 */
function drawRulerOnly(ctx, g, cam, view, v, hits) {
  if (!g || !g.chapters || !g.chapters.length) return;
  const s = v.DPR || 1;
  const L = { s, W: v.W, H: v.H, base: view.base, zones: chromeBoxes(ctx, v).zones.slice() };
  const capH = fontPx(12, s) * CAP;
  const rows = [{ top: view.base + 36 * s, h: capH }];
  drawBookLabels(ctx, g, cam, L, rows, 12, hits, 'rail');
}
