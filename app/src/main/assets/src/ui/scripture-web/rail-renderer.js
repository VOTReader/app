/* My Web: the reader's links and Timothy's notes between two rails, scripture along the bottom on the canon's axis and
   the Volumes along the top. A line is one smooth curve at every zoom, exact at a foot on screen.
   Canvas2D on purpose: links number in the hundreds, and it gives crisper thin curves, dashes and text. */

import { MY_WEB_SOURCES, CONTEXT_BINS, myWebLinkColor, MY_WEB_LINK_KINDS } from '../../utils/scripture-web/palette.js';
import { placeRailLabelsSliding, placeRailLabelsRow } from '../../utils/scripture-web/rail-labels.js';
import { railUnit, railSpan } from '../../utils/scripture-web/personal-graph.js';
import { letterKeys, linkOnShelf, onShelf, shelfNotes } from '../../utils/scripture-web/shelves.js';
import { css as inkCss, MYWEB_TAP_CONTEXT, FLYOVER_LEG_WIDTH, INK } from '../../utils/scripture-web/sw-ink.js';
import { WEB_FONT_FAMILY } from '../../utils/scripture-web/label-engine.js';

/** The Volumes rail's height from the top, CSS px, on a PC and on a phone. */
const TOP_RAIL_PC = 150;
/** Room for two rows of names, both clear of a reader's pin. */
const TOP_RAIL_COMPACT = 78;
/** The band the names (and the PC's overline) need above the rail, CSS px. */
const NAME_BAND_PC = 58;
const NAME_BAND_COMPACT = 32;
/** The rows' baselines over the rail, CSS px. The phone's lower one is 8 up, so a reader's pin stays under it. */
const NAME_ROWS_PC = [14, 30];
const NAME_ROWS_COMPACT = [8, 20];
/**
 * A frame narrower than this (CSS px) and taller than COMPACT_H, a portrait phone, names the rail in the phone's type
 * on three rows.
 */
const NARROW_W = 760;
const NAME_ROWS_NARROW = [8, 20, 32];
/** The overline's baseline over the rail, CSS px (PC and narrow frames). */
const OVERLINE_Y = 46;
/** A frame this short (CSS px) is the phone's: the compact rail, type and rows. */
const COMPACT_H = 500;
/** How far an S-curve's control points push out, as a share of the gap. */
const RIBBON_BOW = 0.42;
/** A short rail-local arc is this share of the gap tall. */
const LOCAL_ARC_GAP = 0.12;
/**
 * A longer one keeps this width / height, up to LOCAL_ARC_MAX of the gap: at a fixed height it is a flat line along its
 * rail.
 */
const LOCAL_ARC_ASPECT = 5.5;
const LOCAL_ARC_MAX = 0.72;
/** An endpoint this far past the screen edge still counts as on screen (device px). */
const EDGE_MARGIN = 24;
/**
 * An off-screen foot is drawn at edge + k ln(1 + d / k), k this share of the width: an S-curve's leg still climbs over
 * a third of the gap 400 screens out. An arc's share is tighter, as it has no climb to keep.
 */
export const FAR_FOOT = 0.12;
export const LOCAL_FAR_FOOT = 0.03;
/** A foot's hold on its line's ink fades out over this share of the width past the screen edge. */
const PRESENCE_FADE = 0.5;
/**
 * The glow under Timothy's threads follows the foot further gone in this many steps: at full, a corridor of half-seen
 * legs fuses into a slab.
 */
export const GLOW_LEVELS = 3;
/** At most this many rungs of zoom for the context's ink in a frame: each rung costs a set of strokes. */
export const INK_RUNGS = 8;
/** How much the samples of a line with both feet in view crowd toward its feet (0 even, 1 at most). */
const FOOT_EASE = 0.5;
/**
 * How far a drawn line may stray from its curve, CSS px: Timothy's threads (faint, thousands), then the reader's links.
 */
const EPS_CONTEXT = 2.5;
const EPS_LINK = 0.5;
/**
 * n = CHORD sqrt(turning * length / eps), calibrated up from the uniform-curvature law (0.354). A rail-local arc's
 * samples crowd to its feet, so it takes CHORD_ARC.
 */
const CHORD = 0.45;
const CHORD_ARC = 0.5;
/** The least gap between two Volumes names on a row, em: closer, it reads as the word space inside one name. */
export const NAME_GAP_EM = 1;
/** The cut each Volumes name makes in what lies under it, CSS px either side of its strokes. */
const KNOCKOUT = 1.5;
/** Letter ticks show once letters are this far apart, CSS px. */
const LETTER_TICK_MIN = 1.8;
/**
 * Layers per colour bin while a gesture is live (opts.capFraction 0): about 250 strokes a frame instead of a thousand,
 * so a pinch on a phone keeps its frames.
 */
export const LIVE_CAP = 16;

/**
 * Where the two rails sit: scripture on the canon's baseline, the Volumes at TOP_RAIL, or lower when the top chrome
 * ends below it (v.inset, device px; 0 or absent when hidden), never lower than 0.4 of the baseline.
 * @param {{H:number, DPR:number, inset?:number}} v
 * @param {number} base — the scripture baseline (shared with the canonical view)
 */
export function railFrame(v, base) {
  const dpr = v.DPR || 1;
  const compact = isCompact(v);
  const spec = (compact ? TOP_RAIL_COMPACT : TOP_RAIL_PC) * dpr;
  const clear = v.inset > 0 ? v.inset + (compact ? NAME_BAND_COMPACT : NAME_BAND_PC) * dpr : 0;
  return { bottomY: base, topY: Math.min(Math.max(spec, clear), base * 0.4) };
}

/**
 * The top chrome's bottom edge in device px, for railFrame; 0 without the element or before it has laid out. Every
 * reader of the rails measures it this way, or they disagree.
 * @param {{offsetTop:number, offsetHeight:number}|null|undefined} el the top bar
 * @param {number} dpr
 */
export function chromeInset(el, dpr) {
  return el && el.offsetHeight ? (el.offsetTop + el.offsetHeight) * (dpr || 1) : 0;
}

function isCompact(v) {
  return v.H / (v.DPR || 1) <= COMPACT_H;
}

/**
 * How the names are set on this frame. The rail's place goes by height, the type by width as well.
 * @param {{width:number, height:number, DPR:number}} opts
 * @returns {{size:number, rows:number[], overline:boolean, low:boolean}}
 */
function nameFrame(opts) {
  const dpr = opts.DPR || 1;
  if (isCompact({ H: opts.height, DPR: dpr })) return { size: 11, rows: NAME_ROWS_COMPACT, overline: false, low: true };
  if (opts.width / dpr < NARROW_W) return { size: 11, rows: NAME_ROWS_NARROW, overline: true, low: true };
  return { size: 13, rows: NAME_ROWS_PC, overline: true, low: false };
}

/**
 * A band as the names' placement sees it: its forms longest first, the family it steps with, and the one name that
 * family may take over all its bands (personal-build.js LESS), upper-cased.
 * @typedef {{x0:number, x1:number, labelX:number, room:number}} BandSpan
 * @typedef {{seg:any, span:BandSpan, forms:string[], group:string, join:string, family:boolean, at:number, joined?:boolean}} RailBand
 */
function railBand(seg, span, at) {
  const up = (t) => (t ? String(t).toUpperCase() : '');
  return /** @type {RailBand} */ ({
    seg, span, at, forms: [seg.short || seg.label, ...(seg.less || [])].map(up).filter(Boolean),
    group: seg.group || seg.volKey, join: up(seg.join), family: !!seg.group && seg.group !== seg.volKey,
  });
}

/**
 * The Volumes rail's names, on the fewest rows that name every whole band. A name with no room steps its whole family
 * down to a shorter form. Only bands wholly in view decide it: a sliver at the edge would flip every name as the reader
 * pans. Where nothing fits, the tick stays and a tap or a zoom names it.
 * @param {CanvasRenderingContext2D} ctx  its font and tracking set
 * @param {RailBand[]} bands
 * @param {{width:number, pad:number, inset:number, rows:number}} o
 * @returns {Array<{label:string, x:number, w:number, row:number, b:RailBand}>}
 */
function placeRailNames(ctx, bands, o) {
  const most = Math.max(1, o.rows | 0);
  let got = { out: /** @type {Array<{label:string, x:number, w:number, row:number, b:RailBand}>} */ ([]), named: false };
  for (let rows = 1; rows <= most; rows++) {
    got = placeRailNamesOn(ctx, bands, Object.assign({}, o, { rows }));
    if (got.named) break;
  }
  return got.out;
}

/** A family's bands as the one its joined name stands over: all of them the view holds. */
function joinedBand(family) {
  const x0 = family[0].span.x0, x1 = family[family.length - 1].span.x1;
  const l = Math.min(...family.map((b) => b.span.labelX - b.span.room / 2)), r = Math.max(...family.map((b) => b.span.labelX + b.span.room / 2));
  return /** @type {RailBand} */ (Object.assign({}, family[0], { span: { x0, x1, labelX: (l + r) / 2, room: r - l }, forms: [family[0].join], join: '', joined: true }));
}

/**
 * placeRailNames on a given number of rows: the names, and whether every whole band is named.
 * @param {CanvasRenderingContext2D} ctx
 * @param {RailBand[]} bands
 * @param {{width:number, pad:number, inset:number, rows:number}} o
 * @returns {{out: Array<{label:string, x:number, w:number, row:number, b:RailBand}>, named: boolean}}
 */
function placeRailNamesOn(ctx, bands, o) {
  const step = new Map();
  const widths = new Map();
  const measure = (t) => {
    let w = widths.get(t);
    if (w == null) { w = ctx.measureText(t).width; widths.set(t, w); }
    return w;
  };
  /** At its numerals, the last of its own words, a family's first band keeps the form before: "VOL I, II, III". */
  const atNumerals = (b) => b.family && b.forms.length > 1 && (step.get(b.group) || 0) === b.forms.length - 1;
  /**
   * The band's name at its family's form, `lead` for the numerals' first; `fits` is false when the band has no room for
   * it.
   */
  const nameOf = (b, lead) => {
    const { forms, at } = b;
    const t = Math.min(step.get(b.group) || 0, forms.length - 1);
    const label = lead && atNumerals(b) ? forms[t - 1] : forms[t], w = measure(label);
    const last = t === forms.length - 1 && !b.join;
    const lo = w / 2 + o.inset, hi = o.width - w / 2 - o.inset;
    const x = lo > hi ? o.width / 2 : Math.min(hi, Math.max(lo, b.span.labelX));
    return {
      // on one row a name may slide past its band, and its neighbours over theirs: the placement decides
      fits: w <= b.span.room * Math.max(2, o.rows), last,
      item: { label, x, w, min: Math.max(lo, b.span.labelX - b.span.room / 2), max: Math.min(hi, b.span.labelX + b.span.room / 2), b, at },
    };
  };
  // on one row a crowded name moves its neighbours either way over their bands; on more rows it only slides right
  const place = (list) => (o.rows === 1 ? placeRailLabelsRow(list, o.pad) : placeRailLabelsSliding(list, o.pad, o.rows));
  // Half a device px of slack: a fit camera's ends land on 0 and the width, give or take rounding.
  const isWhole = (b) => (b.joined ? b.span.room >= measure(b.forms[0]) : b.span.x0 >= -0.5 && b.span.x1 <= o.width + 0.5);
  const named = bands.filter((b) => b.forms.length);
  /** A family past its own forms is one band under its joined name. */
  const asNamed = () => {
    const out = [], done = new Set();
    for (const b of named) {
      if (!b.join || (step.get(b.group) || 0) < b.forms.length) { out.push(b); continue; }
      if (!done.has(b.group)) { done.add(b.group); out.push(joinedBand(named.filter((x) => x.group === b.group))); }
    }
    return out;
  };
  // 1. the bands wholly in the view settle their families' forms
  let list = [], at = [], wholes = [], cuts = [], tight = [];
  /** The first band of each family in the view: at the numerals it keeps the word. */
  let leads = new Set();
  for (let pass = 0; ; pass++) {
    list = []; tight = [];
    const down = new Set(), all = asNamed();
    wholes = all.filter(isWhole); cuts = all.filter((b) => !isWhole(b));
    const met = new Set();
    leads = new Set(wholes.filter((b) => b.family && !b.joined && !met.has(b.group) && met.add(b.group)));
    for (const b of wholes) {
      const n = nameOf(b, leads.has(b));
      if (!n.fits) { if (n.last) tight.push(n.item); else down.add(b.group); continue; }
      list.push(Object.assign(n.item, { last: n.last }));
    }
    at = place(list);
    at.forEach((p, i) => {
      if (p.row >= 0) return;
      if (!list[i].last) { down.add(list[i].b.group); return; }
      // a name already at its shortest makes room by its nearest neighbour that can still step down, the left one first
      if (o.rows !== 1) return;
      for (let d = 1; d < list.length; d++) {
        const j = [i - d, i + d].find((k) => k >= 0 && k < list.length && !list[k].last && at[k].row >= 0);
        if (j != null) { down.add(list[j].b.group); return; }
      }
    });
    if (!down.size || pass >= 12) break;
    for (const g of down) step.set(g, (step.get(g) || 0) + 1);
  }
  // 2. A cut band joins at its family's form, and a whole one too narrow for its shortest name where its neighbours
  // leave room: each only if every name so far keeps its row.
  const extra = [];
  for (const b of cuts) {
    const n = nameOf(b, false);
    // at the numerals a band cut at the left would stand before the word its family leads with
    const before = atNumerals(b) && [...leads].some((x) => x.group === b.group && x.at > b.at);
    if (n.fits && !before) extra.push(n.item);
  }
  const kept = new Set(list.filter((_, i) => at[i].row >= 0));
  for (const nm of extra.concat(tight)) {
    const all = list.concat(nm).sort((p, q) => p.at - q.at), got = place(all);
    if (all.some((x, i) => got[i].row < 0 && (x === nm || kept.has(x)))) continue;
    kept.add(nm); list = all; at = got;
  }
  // a numeral says nothing without the word its family leads with
  const led = (b) => !atNumerals(b) || leads.has(b) || ![...leads].some((x) => x.group === b.group && !list.some((nm) => nm.b === x && kept.has(nm)));
  const out = list.map((nm, i) => ({ label: nm.label, x: at[i].x, w: nm.w, row: at[i].row, b: nm.b })).filter((nm) => nm.row >= 0 && led(nm.b));
  return { out, named: wholes.every((b) => out.some((nm) => nm.b === b)) };
}

/**
 * A letter's index as device px on the Volumes rail: the only place one becomes an x, or the ticks, names and feet
 * would disagree. Letters are spread over the verse span the bottom rail uses, not over the viewport, so both halves
 * move together.
 * @param {number} pos — rail position, 0..votRail.total (a letter's middle is i + 0.5)
 * @param {{verseX:(v:number)=>number, votX?:(u:number)=>number, votRail:{total:number, span?:number}, verseTotal:number}} opts
 * votX: a rail UNIT (0..votRail.span) to device px, the Volumes camera's map
 * @returns {number}
 */
export function votRailX(pos, opts) {
  const total = opts.verseTotal;
  // without it every top-rail x is NaN: an invisible rail and a dead hit test
  if (!(total > 0)) {
    throw new TypeError('rail-renderer: opts.verseTotal (the camera verse count) is required');
  }
  // The rail's own camera, when the screen gives one: the two rails then zoom and pan apart.
  const rail = opts.votRail;
  const u = railUnit(rail, pos);
  if (opts.votX) return opts.votX(u);
  return opts.verseX((u / Math.max(railSpan(rail), 1)) * total);
}

/**
 * Where one collection's band sits on screen and the room its name has; null when it is wholly off the frame.
 * @param {{start:number, count:number}} seg
 * @param {{verseX:(v:number)=>number, votRail:{total:number}, verseTotal:number,
 * width:number}} opts
 * @returns {{x0:number, x1:number, labelX:number, room:number}|null}
 */
export function segmentSpan(seg, opts) {
  const x0 = votRailX(seg.start, opts);
  const x1 = votRailX(seg.start + seg.count, opts);
  if (x1 < 0 || x0 > opts.width) return null;
  const l = Math.max(x0, 0), r = Math.min(x1, opts.width);
  return { x0, x1, labelX: (l + r) / 2, room: r - l };
}

/**
 * The on-screen point of one endpoint.
 * @param {{rail:number, pos:number}} side
 * @param {{verseX:(v:number)=>number, votRail:{total:number}, verseTotal:number,
 * width:number}} opts
 * @param {{bottomY:number, topY:number}} rails
 * @returns {[number, number]}
 */
export function endpointPoint(side, opts, rails) {
  if (side.rail === 1) return [votRailX(side.pos + 0.5, opts), rails.topY];
  return [opts.verseX(side.pos), rails.bottomY];
}

/**
 * Where an off-screen foot is drawn: past EDGE_MARGIN, k ln(1 + d / k), k = scale * width. Same slope at the margin and
 * never back on screen, so a foot crossing the edge moves its line smoothly.
 * @param {number} x the true x, device px
 * @param {number} width
 * @param {number} scale FAR_FOOT or LOCAL_FAR_FOOT
 */
export function drawnFootX(x, width, scale) {
  const lo = -EDGE_MARGIN, hi = width + EDGE_MARGIN, k = Math.max(1, scale * width);
  if (x > hi) return hi + k * Math.log1p((x - hi) / k);
  if (x < lo) return lo - k * Math.log1p((lo - x) / k);
  return x;
}

/** smoothstep: the S-curve's x runs a -> b along it, as its control points sit over the feet */
const smooth = (t) => t * t * (3 - 2 * t);
/** The inverse of smoothstep on [0, 1]: the t at which the S-curve has run share s of its width. */
const unsmooth = (s) => 0.5 - Math.sin(Math.asin(1 - 2 * s) / 3);

/**
 * One smooth curve at every zoom, sampled only over the part on screen: across the rails a cubic, along one rail a
 * half-ellipse into the gap. Null when it never crosses the screen. The points carry `cls`: 'anchored' (both feet on
 * screen), 'leg' (one) or 'fly' (none).
 * @param {[number, number]} a
 * @param {[number, number]} b
 * @param {boolean} crossRail
 * @param {{width:number, gap:number, up?:boolean, maxRy?:number, n?:number, eps?:number}} o
 * @returns {Array<[number, number]>|null}
 */
export function threadPath(a, b, crossRail, o) {
  const W = o.width, nMax = o.n || 24;
  const gap = o.gap || W;
  // o.eps (device px): as many samples as keep the line within eps of its curve, 4 to nMax; without it, nMax
  const count = (turn, len, k) => (o.eps > 0 ? Math.max(4, Math.min(nMax, Math.ceil(k * Math.sqrt((turn * len) / o.eps)))) : nMax);
  const lo = -EDGE_MARGIN, hi = W + EDGE_MARGIN;
  const onA = a[0] >= lo && a[0] <= hi, onB = b[0] >= lo && b[0] <= hi;
  // the projection is monotone: a line crosses the screen exactly when its true feet's span does
  const far = crossRail ? FAR_FOOT : LOCAL_FAR_FOOT;
  if (!onA) a = [drawnFootX(a[0], W, far), a[1]];
  if (!onB) b = [drawnFootX(b[0], W, far), b[1]];
  /** @type {any} */
  let pts;
  if (crossRail) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    let s0 = 0, s1 = 1;
    if (Math.abs(dx) > 1e-9) {
      const u = (lo - a[0]) / dx, v = (hi - a[0]) / dx;
      s0 = Math.max(0, Math.min(u, v)); s1 = Math.min(1, Math.max(u, v));
      if (s0 > s1) return null;
    } else if (!onA) return null;
    const t0 = s0 <= 0 ? 0 : unsmooth(s0), t1 = s1 >= 1 ? 1 : unsmooth(s1);
    const c1y = a[1] + dy * RIBBON_BOW, c2y = b[1] - dy * RIBBON_BOW;
    const yAt = (t) => { const u = 1 - t; return u * u * u * a[1] + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * b[1]; };
    // the heading turns monotonically to the middle (t = 0.5) and back, so three headings give the exact turning
    const head = (t) => { const u = 1 - t; return Math.atan2(Math.abs(3 * ((c1y - a[1]) * u * u + 2 * (c2y - c1y) * u * t + (b[1] - c2y) * t * t)), Math.abs(6 * dx * t * u)); };
    const tm = Math.min(t1, Math.max(t0, 0.5));
    const turn = Math.abs(head(t0) - head(tm)) + Math.abs(head(tm) - head(t1));
    const n = count(turn, Math.abs(dx) * (s1 - s0) + Math.abs(yAt(t1) - yAt(t0)), CHORD);
    pts = [];
    for (let i = 0; i <= n; i++) {
      const t = t0 + (t1 - t0) * spacing(i / n, onA, onB);
      pts.push([a[0] + dx * smooth(t), yAt(t)]);
    }
  } else {
    const rx = Math.abs(b[0] - a[0]) / 2, cx = (a[0] + b[0]) / 2;
    const dir = o.up === false ? 1 : -1;
    const ry = Math.min(rx, o.maxRy > 0 ? o.maxRy : localArcHeight(2 * rx, gap));
    // the angle runs from pi (the left foot) to 0 (the right foot)
    let th0 = Math.PI, th1 = 0;
    if (rx > 1e-9) {
      const cl = (lo - cx) / rx, ch = (hi - cx) / rx;
      if (cl > 1 || ch < -1) return null;
      th0 = Math.acos(Math.max(-1, Math.min(1, cl)));
      th1 = Math.acos(Math.max(-1, Math.min(1, ch)));
    } else if (!onA) return null;
    // a lone visible foot is the left one when the path runs left to right
    const left = a[0] <= b[0] ? onA : onB, right = a[0] <= b[0] ? onB : onA;
    // straight up (or down) at the left foot, level at the top, straight down at the right: monotone in the angle
    const head = (th) => Math.atan2(ry * Math.cos(th), rx * Math.sin(th));
    const rise = th0 > Math.PI / 2 && th1 < Math.PI / 2 ? 2 - Math.sin(th0) - Math.sin(th1) : Math.abs(Math.sin(th0) - Math.sin(th1));
    const n = count(Math.abs(head(th1) - head(th0)), rx * Math.abs(Math.cos(th1) - Math.cos(th0)) + ry * rise, CHORD_ARC);
    pts = [];
    for (let i = 0; i <= n; i++) {
      const th = th0 + (th1 - th0) * spacing(i / n, left, right);
      pts.push([cx + rx * Math.cos(th), a[1] + dir * ry * Math.sin(th)]);
    }
    if (a[0] > b[0]) pts.reverse();      // sampled left to right; the path runs a -> b
  }
  if (onA) pts[0] = [a[0], a[1]];
  if (onB) pts[pts.length - 1] = [b[0], b[1]];
  pts.cls = onA && onB ? 'anchored' : (onA || onB) ? 'leg' : 'fly';
  return pts;
}

/**
 * A rail-local arc's height for its drawn span; never past LOCAL_ARC_MAX, so it never reaches the far rail.
 * @param {number} span device px
 * @param {number} gap device px
 */
function localArcHeight(span, gap) {
  return Math.min(LOCAL_ARC_MAX * gap, Math.max(LOCAL_ARC_GAP * gap, span / LOCAL_ARC_ASPECT));
}

/**
 * Where sample f (0..1) of a visible range falls. A line turns fastest at its feet, so the samples crowd toward each
 * visible one, or the drawn line has a corner there.
 * @param {number} f
 * @param {boolean} first the range's first end is a visible foot
 * @param {boolean} last the range's last end is a visible foot
 */
function spacing(f, first, last) {
  if (first && last) return f - (FOOT_EASE * Math.sin(2 * Math.PI * f)) / (2 * Math.PI);
  if (first) return f * f;
  if (last) return 1 - (1 - f) * (1 - f);
  return f;
}

/**
 * How much a foot at x holds its line's ink to its rail's zoom: 1 on screen, easing to 0 over PRESENCE_FADE of the
 * width past the edge.
 * @param {number} x device px
 * @param {number} W
 */
function presence(x, W) {
  const d = x < 0 ? -x : x > W ? x - W : 0;
  if (d <= 0) return 1;
  const u = Math.min(1, d / (W * PRESENCE_FADE));
  return 1 - u * u * (3 - 2 * u);
}

/**
 * The zoom a line's ink follows: each rail's zoom, held by its foot's presence on screen, so panning never pops a
 * line's ink. A fly-over does not take the view's depth: a corridor of them would fuse into a solid sky.
 * @param {number} zA the zoom of foot a's rail
 * @param {number} pA foot a's presence
 * @param {number} zB the zoom of foot b's rail
 * @param {number} pB foot b's presence
 */
function lineZoom(zA, pA, zB, pB) {
  return Math.max(Math.pow(Math.max(1, zA), pA), Math.pow(Math.max(1, zB), pB));
}

/**
 * INK_RUNGS zooms, log-spaced from the shallower rail's to the deeper's, both ends exact; one rung when the rails share
 * a zoom.
 * @param {number} zB
 * @param {number} zV
 */
function inkRungs(zB, zV) {
  const lo = Math.max(1, Math.min(zB, zV)), span = Math.log(Math.max(1, zB, zV) / lo);
  const top = span > 1e-9 ? INK_RUNGS - 1 : 0;
  return {
    /** @param {number} z */
    of: (z) => (top ? Math.min(top, Math.max(0, Math.round((top * Math.log(Math.max(lo, z) / lo)) / span))) : 0),
    /** @param {number} r */
    zoom: (r) => (top ? lo * Math.exp((span * r) / top) : lo),
  };
}

/**
 * Layers a corridor keeps at this alpha: past the full count one more thread moves a pixel by under 1/255. Between that
 * and LIVE_CAP its coverage eases, not the layer count: coverage is what the eye sees.
 * @param {number} alpha
 * @param {number} f 0 live .. 1 full
 */
export function layerCap(alpha, f) {
  const a = Math.min(0.99, Math.max(0.001, alpha));
  const full = Math.max(1, Math.ceil(Math.log(1 / 255) / Math.log(1 - a)));
  const live = Math.min(full, LIVE_CAP);
  const u = Math.min(1, Math.max(0, f));
  if (u >= 1) return full;
  if (u <= 0) return live;
  const s = u * u * (3 - 2 * u);
  const cLive = 1 - Math.pow(1 - a, live), cFull = 1 - Math.pow(1 - a, full);
  const c = cLive + (cFull - cLive) * s;
  return Math.min(full, Math.max(live, Math.ceil(Math.log(1 - c) / Math.log(1 - a))));
}

/**
 * The context's stroke batches. Overlapping segments of one path are painted once, so threads that run along each other
 * may not share a path, or they would not darken. Each takes the lowest layer that no neighbour holds; a stroke per
 * thread would double the frame's time.
 */
class ContextBatches {
  constructor() {
    /** @type {Array<{bin:number, bx:number, tx:number, layer:number, glow:number, pts:Array<[number, number]>}>} */
    this.threads = [];
  }
  /**
   * @param {number} bin the source bin (MY_WEB_SOURCES index)
   * @param {number} bx the Bible end's x (device px)
   * @param {number} tx the Volumes end's x (device px)
   * @param {Array<[number, number]>} pts
   * @param {number} [glow] its glow's step, 0 (none) .. GLOW_LEVELS (full; the default)
   */
  add(bin, bx, tx, pts, glow = GLOW_LEVELS) {
    this.threads.push({ bin: Math.min(CONTEXT_BINS - 1, Math.max(0, bin | 0)), bx, tx, layer: 0, glow, pts });
  }
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   * @param {number} near device px within which two ends count as one line
   * @param {number} [capFraction] 0 = live cap, 1 = full (default)
   * @param {{alpha:number, width:number}|null} [glow] a soft glow under the cores: each bin's
   *   threads once more as ONE path a glow step (so the glow does not pile up where they do),
   *   this wide (device px) at this alpha times the step's share; the cores' width is the
   *   context's lineWidth as it was
   * @returns {number} strokes made
   */
  stroke(ctx, alpha, near, capFraction, glow) {
    const th = this.threads;
    th.sort((p, q) => p.bin - q.bin || p.bx - q.bx);
    /** @type {Map<number, Array<Array<[number, number]>>>} */
    const paths = new Map();
    // past this many layers one more shows nothing: the rest share
    const cap = layerCap(alpha, capFraction == null ? 1 : capFraction);
    const held = new Int32Array(cap + 1);   // stamp = i + 1 when a neighbour holds that layer
    let binStart = 0;
    for (let i = 0; i < th.length; i++) {
      const e = th[i];
      if (i > 0 && th[i - 1].bin !== e.bin) binStart = i;
      // neighbours by the Bible end are adjacent in the sort; by the Volumes end they can be anywhere in the bin
      for (let j = i - 1; j >= binStart; j--) {
        if (e.bx - th[j].bx <= near || Math.abs(th[j].tx - e.tx) <= near) held[th[j].layer] = i + 1;
      }
      let layer = 0;
      while (layer < cap && held[layer] === i + 1) layer++;
      e.layer = layer;
      const key = e.bin * 4096 + Math.min(layer, 4095);
      let list = paths.get(key);
      if (!list) { list = []; paths.set(key, list); }
      list.push(e.pts);
    }
    let n = 0;
    // by bin, then layer: paths in a row share a style, and setting strokeStyle parses a colour each time
    const keys = [...paths.keys()].sort((p, q) => p - q);
    if (glow && glow.alpha > 0 && glow.width > 0 && th.length) {
      const core = ctx.lineWidth;
      ctx.lineWidth = glow.width;
      for (let i = 0; i < th.length;) {
        const bin = th[i].bin;
        let end = i;
        while (end < th.length && th[end].bin === bin) end++;
        for (let lv = GLOW_LEVELS; lv >= 1; lv--) {
          let drawn = false;
          for (let j = i; j < end; j++) {
            if (th[j].glow !== lv) continue;
            if (!drawn) {
              ctx.strokeStyle = 'rgba(' + MY_WEB_SOURCES[bin].rgb + ',' + (glow.alpha * lv) / GLOW_LEVELS + ')';
              ctx.beginPath();
              drawn = true;
            }
            const pts = th[j].pts;
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
          }
          if (drawn) { ctx.stroke(); n++; }
        }
        i = end;
      }
      ctx.lineWidth = core;
    }
    let last = '';
    for (const key of keys) {
      const bin = Math.floor(key / 4096);
      const style = 'rgba(' + MY_WEB_SOURCES[bin].rgb + ',' + alpha + ')';
      if (style !== last) { ctx.strokeStyle = style; last = style; }
      ctx.beginPath();
      for (const pts of /** @type {Array<Array<[number, number]>>} */ (paths.get(key))) {
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      }
      ctx.stroke();
      n++;
    }
    return n;
  }
}

/**
 * Distance from a point to a polyline, for hit testing.
 * @param {Array<[number, number]>} pts
 * @param {number} px
 * @param {number} py
 */
function distanceToPath(pts, px, py) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
    const dx = x2 - x1, dy = y2 - y1;
    const len = dx * dx + dy * dy;
    let t = len > 0 ? ((px - x1) * dx + (py - y1) * dy) / len : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = x1 + t * dx, qy = y1 + t * dy;
    const d = (px - qx) * (px - qx) + (py - qy) * (py - qy);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/**
 * One reader's link in this frame. The draw, the pick and the Nearby order all read this, so what the list calls near
 * is what the eye sees near.
 * @param {any} personal
 * @param {number} i
 * @param {any} opts
 * @param {{bottomY:number, topY:number}} rails
 * @returns {{a:[number, number], b:[number, number], pts:Array<[number, number]>|null}}
 */
function linkGeometry(personal, i, opts, rails) {
  const a = endpointPoint({ rail: personal.aRail[i], pos: personal.aPos[i] }, opts, rails);
  const b = endpointPoint({ rail: personal.bRail[i], pos: personal.bPos[i] }, opts, rails);
  return { a, b, pts: linkPathOf(personal, i, a, b, opts, rails) };
}

function linkPathOf(personal, i, a, b, opts, rails) {
  const gap = Math.abs(rails.bottomY - rails.topY);
  const cross = personal.aRail[i] !== personal.bRail[i];
  return threadPath(a, b, cross, { width: opts.width, gap, n: 48, eps: EPS_LINK * (opts.DPR || 1), up: personal.aRail[i] === 0 });
}

/**
 * One of Timothy's threads in this frame (Bible foot a, Volumes foot b).
 * @param {any} underlay
 * @param {number} i
 * @param {any} opts
 * @param {{bottomY:number, topY:number}} rails
 * @returns {{a:[number, number], b:[number, number], pts:Array<[number, number]>|null}}
 */
function underlayGeometry(underlay, i, opts, rails) {
  const a = /** @type {[number, number]} */ ([opts.verseX(underlay.versePos[i]), rails.bottomY]);
  const b = endpointPoint({ rail: 1, pos: underlay.votPos[i] }, opts, rails);
  return { a, b, pts: underlayPathOf(a, b, opts, rails) };
}

function underlayPathOf(a, b, opts, rails) {
  return threadPath(a, b, true, { width: opts.width, gap: Math.abs(rails.bottomY - rails.topY), n: 24, eps: EPS_CONTEXT * (opts.DPR || 1) });
}

/**
 * A pick at px misses a line whose drawn feet do not span px (within tol), as its path never leaves that span: asked
 * before the path is built.
 * @param {[number, number]} a
 * @param {[number, number]} b
 * @param {boolean} cross
 * @param {number} width
 * @param {number} px
 * @param {number} tol
 */
function missesX(a, b, cross, width, px, tol) {
  const far = cross ? FAR_FOOT : LOCAL_FAR_FOOT;
  const xa = drawnFootX(a[0], width, far), xb = drawnFootX(b[0], width, far);
  return px < Math.min(xa, xb) - tol || px > Math.max(xa, xb) + tol;
}

/**
 * How far a line passes from the middle of the view: along its drawn path, else from its nearer foot.
 * @param {{a:[number, number], b:[number, number], pts:Array<[number, number]>|null}} geo
 * @param {number} cx
 * @param {number} cy
 */
function distanceFromMiddle(geo, cx, cy) {
  if (geo.pts && geo.pts.length > 1) return distanceToPath(geo.pts, cx, cy);
  return Math.min(Math.hypot(geo.a[0] - cx, geo.a[1] - cy), Math.hypot(geo.b[0] - cx, geo.b[1] - cy));
}

/**
 * Every reader's link, the one passing nearest the middle of the view first (the Nearby list). Ties keep store order.
 * @param {any} personal
 * @param {any} opts railOpts()
 * @returns {Array<{index:number, distance:number}>}
 */
export function nearestLinks(personal, opts) {
  if (!personal || !personal.count) return [];
  const rails = railFrame({ H: opts.height, DPR: opts.DPR, inset: opts.inset }, opts.base);
  const cx = opts.width / 2, cy = (rails.topY + rails.bottomY) / 2;
  const out = [];
  for (let i = 0; i < personal.count; i++) {
    out.push({ index: i, distance: distanceFromMiddle(linkGeometry(personal, i, opts, rails), cx, cy) });
  }
  return out.sort((p, q) => p.distance - q.distance || p.index - q.index);
}

/**
 * Timothy's threads nearest the middle of the view, up to `limit`: the Nearby list while the reader has no link.
 * @param {any} underlay
 * @param {any} opts railOpts()
 * @param {number} limit
 * @returns {Array<{index:number, distance:number}>}
 */
export function nearestUnderlay(underlay, opts, limit) {
  if (!underlay || !underlay.count) return [];
  const rails = railFrame({ H: opts.height, DPR: opts.DPR, inset: opts.inset }, opts.base);
  const cx = opts.width / 2, cy = (rails.topY + rails.bottomY) / 2;
  const best = [];
  for (let i = 0; i < underlay.count; i++) {
    insertNearest(best, { index: i, distance: distanceFromMiddle(underlayGeometry(underlay, i, opts, rails), cx, cy) }, limit);
  }
  return best;
}

/**
 * The My Web ink law; z is the corpus's on-screen width over the screen's. Timothy's threads are faint, so corridors
 * glow where citations pile up. They brighten with zoom only to a plateau, and past it depth is carried by width: the
 * owner finds colors that get brighter and brighter on zooming in odd and confusing.
 */
/** Where the context's zoom ramp stops. */
export const CONTEXT_PLATEAU = 0.30;
/** The context alpha's hard bound: the walk's knob may raise the plateau to it, never past. */
export const CONTEXT_CEILING = 0.70;
/** The overview's context alpha. Higher flattens the corridors that tools/e2e-myweb.mjs measures. */
export const CONTEXT_FLOOR = 0.08;
/** The glow under Timothy's threads: this wide past the core, CSS px, at this share of the core's alpha. */
export const CONTEXT_GLOW_WIDTH = 4;
export const CONTEXT_GLOW_SHARE = 0.5;
export function personalInk(z, ceiling) {
  const zz = Math.max(1, z || 1);
  const cap = ceiling > 0 ? Math.min(ceiling, CONTEXT_CEILING) : CONTEXT_PLATEAU;
  const t = Math.min(1, Math.log(zz) / Math.log(40));
  const alpha = Math.min(cap, CONTEXT_FLOOR * Math.pow(zz, 0.75));
  return {
    // only the alpha and width are the ink law's: each thread's rgb is its source's (MY_WEB_SOURCES)
    context: { alpha, width: 0.8 + 0.8 * t, glow: { alpha: alpha * CONTEXT_GLOW_SHARE, width: CONTEXT_GLOW_WIDTH } },
    // thickens with depth, so the reader's link stays well over a context thread's ink
    link: { alpha: 0.95, width: 1.5 + 0.8 * t, halo: 7, haloAlpha: 0.16, dot: 3, dotSolo: 4, ring: 5.5,
      hoverWidth: 2.5 + 0.6 * t, hoverHalo: 11, hoverHaloAlpha: 0.3 },
  };
}

/**
 * The names are placed here, in the same walk of the bands, and painted last by drawRailNames.
 * @param {CanvasRenderingContext2D} ctx
 * @param {any} opts
 * @param {{bottomY:number, topY:number}} rails
 * @returns {{names:Array<{label:string, x:number, y:number}>, size:number, overline:boolean}|null}
 */
function drawRails(ctx, opts, rails) {
  const { width, DPR, votRail } = opts;
  const nf = nameFrame(opts);
  ctx.lineWidth = DPR;
  ctx.strokeStyle = inkCss('baseline');
  ctx.beginPath();
  ctx.moveTo(0, rails.bottomY + 1.5 * DPR); ctx.lineTo(width, rails.bottomY + 1.5 * DPR);
  ctx.stroke();
  ctx.strokeStyle = inkCss('volumesRail');
  ctx.beginPath();
  ctx.moveTo(0, rails.topY); ctx.lineTo(width, rails.topY);
  ctx.stroke();
  if (!votRail || !votRail.segments || !(votRail.total > 0)) return null;

  // The ticks stay under the names' baseline: on the phone the lower row is 8 px over the rail, so they reach below it
  // instead.
  const letterTick = nf.low ? [2, 2] : [4, 0], bandTick = nf.low ? [2, 5] : [7, 4];
  // each collection has its own pitch, and only the letters on screen are visited
  ctx.strokeStyle = inkCss('volumesTick');
  ctx.beginPath();
  for (const seg of votRail.segments) {
    if (!(seg.count > 0)) continue;
    const x0 = votRailX(seg.start, opts), x1 = votRailX(seg.start + seg.count, opts);
    if (x1 < 0 || x0 > width) continue;
    const pitch = (x1 - x0) / seg.count;
    if (!(pitch >= LETTER_TICK_MIN * DPR)) continue;
    const first = Math.max(0, Math.floor(-x0 / pitch - 0.5));
    const last = Math.min(seg.count - 1, Math.ceil((width - x0) / pitch - 0.5));
    for (let i = first; i <= last; i++) {
      const x = x0 + (i + 0.5) * pitch;
      if (x < 0 || x > width) continue;
      ctx.moveTo(x, rails.topY - letterTick[0] * DPR); ctx.lineTo(x, rails.topY + letterTick[1] * DPR);
    }
  }
  ctx.stroke();

  // a tick at each band's start, its name above the rail
  const size = nf.size * DPR;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '500 ' + size + 'px ' + WEB_FONT_FAMILY;
  setTracking(ctx, 0.10 * size);
  // every band keeps its tick, whether or not its name finds room
  const bands = [];
  const pad = Math.max(5 * DPR, NAME_GAP_EM * size), inset = 4 * DPR;
  ctx.strokeStyle = inkCss('volumesTick');
  for (const seg of votRail.segments) {
    if (!seg.count) continue;
    const span = segmentSpan(seg, opts);
    if (!span) continue;
    ctx.beginPath();
    ctx.moveTo(span.x0, rails.topY - bandTick[0] * DPR); ctx.lineTo(span.x0, rails.topY + bandTick[1] * DPR);
    ctx.stroke();
    if (span.room > 0) bands.push(railBand(seg, span, bands.length));
  }
  const placed = placeRailNames(ctx, bands, { width, pad, inset, rows: nf.rows.length })
    .map((nm) => ({ label: nm.label, x: nm.x, w: nm.w, b: nm.b, y: rails.topY - nf.rows[nm.row] * DPR }));
  // A name moved along by its neighbour stands over part of the next band: a press on it means it (pickShelf). A joined
  // name is each of its bands', so there the band under the press tells.
  if (opts.hits) {
    for (const { x, y, w, b } of placed) {
      if (!b.joined) opts.hits.push({ x0: x - w / 2, x1: x + w / 2, y0: y - 11 * DPR, y1: y + DPR, hit: { kind: 'shelf', segment: votRail.segments.indexOf(b.seg) } });
    }
  }
  setTracking(ctx, 0);
  return { names: placed, size, overline: nf.overline };
}

/**
 * Painted after every line and pin. Each name is first cut out of what lies under it with a stroke in the canvas ink,
 * so the type always reads whole.
 * @param {CanvasRenderingContext2D} ctx
 * @param {any} opts
 * @param {{bottomY:number, topY:number}} rails
 * @param {{names:Array<{label:string, x:number, y:number}>, size:number, overline:boolean}|null} placed
 */
function drawRailNames(ctx, opts, rails, placed) {
  if (!placed) return;
  const { DPR } = opts;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '500 ' + placed.size + 'px ' + WEB_FONT_FAMILY;
  setTracking(ctx, 0.10 * placed.size);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2 * KNOCKOUT * DPR;
  ctx.strokeStyle = inkCss('canvas');
  for (const nm of placed.names) ctx.strokeText(nm.label, nm.x, nm.y);
  ctx.fillStyle = inkCss('volumesLabel');
  for (const nm of placed.names) ctx.fillText(nm.label, nm.x, nm.y);
  // not on a landscape phone: its header sits there
  if (placed.overline) {
    const osize = 14 * DPR;
    ctx.font = '500 ' + osize + 'px ' + WEB_FONT_FAMILY;
    setTracking(ctx, 0.15 * osize);
    ctx.textAlign = 'left';
    ctx.fillStyle = inkCss('volumesOverline');
    ctx.fillText('THE VOLUMES OF TRUTH', 16 * DPR, rails.topY - OVERLINE_Y * DPR);
  }
  setTracking(ctx, 0);
  ctx.textAlign = 'center';
}

/** Tracked caps where the canvas has letterSpacing (Chrome 99+); a no-op where it does not. */
function setTracking(ctx, px) {
  if ('letterSpacing' in ctx) /** @type {any} */ (ctx).letterSpacing = px > 0 ? px.toFixed(2) + 'px' : '0px';
}

/**
 * Draw the personal web.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{count:number, aRail:Uint8Array, bRail:Uint8Array, aPos:Float32Array,
 * bPos:Float32Array, kind:Uint8Array}|null} personal
 * @param {{count:number, versePos:Float32Array, votPos:Float32Array, source?:Uint8Array}|null} underlay
 * @param {{verseX:(v:number)=>number, votX?:(p:number)=>number, votRail:any, verseTotal:number, width:number, height:number,
 * DPR:number, base:number, chrome:any, showUnderlay?:boolean, capFraction?:number,
 * hoverIndex?:number, focusIndex?:number, hoverUnderlay?:boolean, focusUnderlay?:boolean, shelf?:any,
 * contextCeiling?:number, contextGlow?:boolean, inset?:number}} opts hoverIndex / focusIndex index the reader's links,
 * or Timothy's notes when hoverUnderlay / focusUnderlay is set (the Focus's underlay fields).
 * shelf: what is open on one of the shelves (shelves.js): the threads that touch it stand lit,
 * Timothy's too when his notes are hidden, and the shelf is marked under it.
 * contextGlow false draws no glow (the walk's bench knob; unset in the app).
 */
export function drawPersonalWeb(ctx, personal, underlay, opts) {
  const { width, DPR, votRail, verseX } = opts;
  const rails = railFrame({ H: opts.height, DPR, inset: opts.inset }, opts.base);
  // the rails' zooms: z = the corpus's on-screen width / the screen width
  const zB = opts.verseTotal ? (verseX(opts.verseTotal) - verseX(0)) / width : 1;
  const zV = (votRail && votRail.total && opts.votX) ? (opts.votX(railSpan(votRail)) - opts.votX(0)) / width : zB;
  const z = Math.max(zB, zV);
  // a chosen line, the reader's link or Timothy's thread: the rest recedes to MYWEB_TAP_CONTEXT, never to black
  const focus = opts.focusIndex == null ? -1 : opts.focusIndex, hover = opts.hoverIndex == null ? -1 : opts.hoverIndex;
  const shelf = opts.shelf || null;
  const threads = underlay && (opts.showUnderlay || shelf) ? underlay.count : 0;
  const linkFocus = !opts.focusUnderlay && personal && focus < personal.count ? focus : -1;
  const linkHover = opts.hoverUnderlay ? -1 : hover;
  const threadFocus = opts.focusUnderlay && focus < threads ? focus : -1;
  const threadHover = opts.hoverUnderlay && hover < threads && hover !== threadFocus ? hover : -1;
  const chosen = linkFocus >= 0 || threadFocus >= 0 || !!shelf;
  const lit = shelf && underlay ? shelfNotes(underlay, shelf).filter((i) => i !== threadFocus) : [];
  const rest = chosen ? MYWEB_TAP_CONTEXT : 1;

  if (underlay && opts.showUnderlay && underlay.count) {
    // At full resolution: a half-resolution layer read as blurred to the owner. Fly-overs are thinner
    // (FLYOVER_LEG_WIDTH), so anchored lines read first.
    const rungs = inkRungs(zB, zV), flyRungs = inkRungs(1, Math.max(zB, zV));
    /** @type {Map<number, ContextBatches>} */
    const steps = new Map();
    for (let i = 0; i < underlay.count; i++) {
      // stroked last, on top of everything
      if (i === threadFocus || (shelf && onShelf(shelf, shelf.rail, shelf.rail ? underlay.votPos[i] : underlay.versePos[i]))) continue;
      const { a, b, pts } = underlayGeometry(underlay, i, opts, rails);
      if (!pts) continue;
      const fly = /** @type {any} */ (pts).cls === 'fly';
      const pA = presence(a[0], width), pB = presence(b[0], width);
      const step = (fly ? flyRungs : rungs).of(lineZoom(zB, pA, zV, pB));
      const key = step * 2 + (fly ? 1 : 0);
      let batch = steps.get(key);
      if (!batch) { batch = new ContextBatches(); steps.set(key, batch); }
      batch.add(underlay.source ? underlay.source[i] : CONTEXT_BINS - 1, a[0], b[0], pts,
        fly ? 0 : Math.round(GLOW_LEVELS * Math.min(pA, pB)));
    }
    ctx.lineCap = 'round';
    // The glow stays on mid-gesture, or the field loses about half its ink as a pinch begins. A fly-over gets none: a
    // corridor of them would glow into a slab.
    for (const key of [...steps.keys()].sort((p, q) => p - q)) {
      const cx = personalInk((key & 1 ? flyRungs : rungs).zoom(key >> 1), opts.contextCeiling).context;
      ctx.lineWidth = cx.width * DPR * (key & 1 ? FLYOVER_LEG_WIDTH : 1);
      const glow = !(key & 1) && opts.contextGlow !== false ? { alpha: cx.glow.alpha * rest, width: ctx.lineWidth + cx.glow.width * DPR } : null;
      /** @type {ContextBatches} */ (steps.get(key)).stroke(ctx, cx.alpha * rest, ctx.lineWidth * 4, opts.capFraction, glow);
    }
  }

  const names = drawRails(ctx, opts, rails);
  if (shelf) markShelf(ctx, shelf, opts, rails);
  // the open shelf's threads: a few with a halo; many as clean thin lines, as a halo round each of hundreds is one slab
  const few = lit.length <= LIT_FEW;
  if (lit.length) strokeThreads(ctx, underlay, lit, opts, rails, few ? INK.hoverHalo : null, few ? 1 : 0.8, (few ? 1.75 : 1.25) * DPR, few ? 0.25 : 0);
  if (personal && personal.count) drawLinks(ctx, personal, opts, rails, personalInk(z).link, linkHover, linkFocus, chosen, shelf);

  // Timothy's thread under the pointer, then the chosen one, in its own source's colour. Hover dims nothing.
  const compact = isCompact({ H: opts.height, DPR });
  if (threadHover >= 0) strokeThreads(ctx, underlay, [threadHover], opts, rails, INK.hoverHalo, INK.hover.alpha, INK.hover.width * DPR);
  if (threadFocus >= 0) {
    strokeThreads(ctx, underlay, [threadFocus], opts, rails, INK.chosenHalo, INK.chosen.alpha,
      (compact ? INK.chosen.widthCompact : INK.chosen.width) * DPR, 0.6);
  }
  // the Volumes names last: no pin or line prints over them
  drawRailNames(ctx, opts, rails, names);
  return rails;
}

/** The most lit threads that carry a halo each. */
const LIT_FEW = 12;

/** What is open on a shelf: a thicker piece of its line, seen even where a chapter is a hair wide. */
function markShelf(ctx, shelf, opts, rails) {
  const { DPR, verseX } = opts;
  const [x0, x1] = shelf.rail ? [votRailX(shelf.lo, opts), votRailX(shelf.hi + 1, opts)] : [verseX(shelf.lo), verseX(shelf.hi + 1)];
  const half = Math.max(2 * DPR, (x1 - x0) / 2), at = (x0 + x1) / 2, y = shelf.rail ? rails.topY : rails.bottomY + 1.5 * DPR;
  ctx.fillStyle = inkCss('chosen');
  ctx.fillRect(at - half, y - 1.5 * DPR, 2 * half, 3 * DPR);
}

/** A colour part of the way to white. @param {string} rgb @param {number} k */
const lighter = (rgb, k) => (k ? rgb.split(',').map((c) => Math.round(+c + (255 - +c) * k)).join(',') : rgb);

/**
 * Timothy's threads drawn over the rest, sampled to EPS_LINK: the faint pass's 2.5 px chords show as facets on a line
 * stroked alone.
 */
function strokeThreads(ctx, underlay, list, opts, rails, halo, alpha, width, lift = 0) {
  /** @type {Map<number, any[]>} */
  const bySource = new Map();
  for (const i of list) {
    const a = /** @type {[number, number]} */ ([opts.verseX(underlay.versePos[i]), rails.bottomY]);
    const b = endpointPoint({ rail: 1, pos: underlay.votPos[i] }, opts, rails);
    const pts = threadPath(a, b, true, { width: opts.width, gap: Math.abs(rails.bottomY - rails.topY), n: 48, eps: EPS_LINK * (opts.DPR || 1) });
    if (!pts) continue;
    const bin = underlay.source ? Math.min(CONTEXT_BINS - 1, Math.max(0, underlay.source[i] | 0)) : CONTEXT_BINS - 1;
    bySource.set(bin, (bySource.get(bin) || []).concat([pts]));
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // the halo, a dark edge that parts the line from the mass of its own colour it runs through, the core
  for (const [a, w, core] of (halo ? [[halo.alpha, halo.width * opts.DPR, 0]] : []).concat(lift ? [[0.7, width + 2 * opts.DPR, -1]] : [], [[alpha, width, 1]])) {
    ctx.lineWidth = w;
    for (const [bin, paths] of bySource) {
      ctx.strokeStyle = 'rgba(' + (core < 0 ? '0,0,0' : core ? lighter(MY_WEB_SOURCES[bin].rgb, lift) : MY_WEB_SOURCES[bin].rgb) + ',' + a + ')';
      ctx.beginPath();
      for (const pts of paths) {
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      }
      ctx.stroke();
    }
  }
}

/** The reader's links: the halos first, so none covers a neighbour's core. */
function drawLinks(ctx, personal, opts, rails, L, linkHover, linkFocus, chosen, shelf) {
  const { width, DPR } = opts;

  const paths = [];
  for (let i = 0; i < personal.count; i++) {
    const { a, b, pts } = linkGeometry(personal, i, opts, rails);
    const kind = personal.kind ? personal.kind[i] : 2;
    const rgb = myWebLinkColor(kind);
    const pin = (MY_WEB_LINK_KINDS[kind] || MY_WEB_LINK_KINDS[2]).pin;
    const thin = pts && /** @type {any} */ (pts).cls === 'fly' ? FLYOVER_LEG_WIDTH : 1;
    paths.push({ a, b, pts, rgb, pin, thin, lit: i === linkFocus || linkOnShelf(personal, i, shelf) });
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = 0; i < personal.count; i++) {
    const { pts, rgb, thin, lit } = paths[i];
    if (!pts) continue;
    const hot = i === linkHover || lit;
    // while a line is chosen the others are core only: their halos made soft gold bands round it
    if (chosen && !hot) continue;
    const dim = (chosen && !lit) ? MYWEB_TAP_CONTEXT : 1;
    ctx.strokeStyle = 'rgba(' + rgb + ',' + ((hot ? L.hoverHaloAlpha : L.haloAlpha) * dim) + ')';
    ctx.lineWidth = (hot ? L.hoverHalo : L.halo) * DPR * thin;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.stroke();
  }
  for (let i = 0; i < personal.count; i++) {
    const { a, b, pts, rgb, pin, thin, lit } = paths[i];
    if (!pts) continue;
    const dim = (chosen && !lit) ? MYWEB_TAP_CONTEXT : 1;
    ctx.strokeStyle = 'rgba(' + rgb + ',' + (L.alpha * dim) + ')';
    ctx.lineWidth = (i === linkHover || lit ? L.hoverWidth : L.width) * DPR * thin;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.stroke();
    // endpoint pins: a ring, a dot or both, by the link's shape, as the links all share one gold
    ctx.fillStyle = 'rgba(' + rgb + ',' + dim + ')';
    ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.9 * dim) + ')';
    ctx.lineWidth = 1 * DPR;
    for (const p of [a, b]) {
      if (p[0] < -EDGE_MARGIN || p[0] > width + EDGE_MARGIN) continue;
      if (pin !== 'dot') { ctx.beginPath(); ctx.arc(p[0], p[1], L.ring * DPR, 0, Math.PI * 2); ctx.stroke(); }
      if (pin !== 'ring') { ctx.beginPath(); ctx.arc(p[0], p[1], (pin === 'dot' ? L.dotSolo : L.dot) * DPR, 0, Math.PI * 2); ctx.fill(); }
    }
  }
}

function insertNearest(out, candidate, limit) {
  if (out.length === limit && candidate.distance >= out[out.length - 1].distance) return;
  let at = out.length;
  while (at > 0 && out[at - 1].distance > candidate.distance) at--;
  out.splice(at, 0, candidate);
  if (out.length > limit) out.pop();
}

/** How wide a letter or a chapter stands before a finger can mean it and not its whole collection or book (CSS px). */
export const FINGER_W = 14;

/**
 * What stands on a shelf under a point, on the shelf's own side of its line: a letter or its collection, a chapter or
 * its book. Null between them, where the lines are.
 * @param {any} g @param {any} personal @param {any} opts  railOpts
 * @param {number} px @param {number} py @param {number} depth  how far under the Bible's line it reaches
 * @param {any} [named]  the name drawn at the point (hitOverlay): where it stands over a neighbour's band, it is what is meant
 * @returns {{ kind: string, letterKey?: string, segment?: number, book?: number, chapterIndex?: number } | null}
 */
export function pickShelf(g, personal, opts, px, py, depth, named) {
  const { DPR, votRail } = opts;
  const rails = railFrame({ H: opts.height, DPR, inset: opts.inset }, opts.base), off = 3 * DPR;
  if (py > rails.bottomY + off && py < rails.bottomY + depth) {
    const ci = g.chapters.findIndex((/** @type {any} */ c) => px >= opts.verseX(c[2]) && px < opts.verseX(c[2] + c[3]));
    if (named && (ci < 0 || g.chapters[ci][0] !== named.book)) return named;
    if (ci < 0) return null;
    const c = g.chapters[ci], wide = opts.verseX(c[2] + c[3]) - opts.verseX(c[2]) >= FINGER_W * DPR;
    return wide ? { kind: 'shelf', chapterIndex: ci } : { kind: 'shelf', book: c[0] };
  }
  if (py < rails.topY - off && votRail) {
    const segment = votRail.segments.findIndex((/** @type {any} */ s) => s.count > 0 && px >= votRailX(s.start, opts) && px < votRailX(s.start + s.count, opts));
    if (named && segment !== named.segment) return named;
    if (segment < 0) return null;
    const seg = votRail.segments[segment], x0 = votRailX(seg.start, opts), pitch = (votRailX(seg.start + seg.count, opts) - x0) / seg.count;
    const letterKey = pitch >= FINGER_W * DPR ? letterKeys(personal && personal.underlay).get(seg.start + Math.floor((px - x0) / pitch)) : '';
    return letterKey ? { kind: 'letter', letterKey } : { kind: 'shelf', segment };
  }
  return null;
}

/**
 * Nearest personal links to a point.
 * @param {{count:number, aRail:Uint8Array, bRail:Uint8Array, aPos:Float32Array,
 * bPos:Float32Array}|null} personal
 * @param {{verseX:(v:number)=>number, votRail:any, verseTotal:number, width:number, height:number,
 * DPR:number, base:number, inset?:number}} opts
 * @param {number} px
 * @param {number} py
 * @param {number} tol
 * @param {number} [limit]
 * @returns {Array<{index:number, distance:number}>}
 */
export function pickPersonalLinks(personal, opts, px, py, tol, limit) {
  if (!personal || !personal.count) return [];
  const { base, DPR } = opts;
  const rails = railFrame({ H: opts.height, DPR, inset: opts.inset }, base);
  const cap = Math.max(1, Math.min(limit || 4, 8));
  const best = [];
  // every drawn line lies between the rails
  if (py < Math.min(rails.topY, rails.bottomY) - tol || py > Math.max(rails.topY, rails.bottomY) + tol) return best;
  for (let i = 0; i < personal.count; i++) {
    const a = endpointPoint({ rail: personal.aRail[i], pos: personal.aPos[i] }, opts, rails);
    const b = endpointPoint({ rail: personal.bRail[i], pos: personal.bPos[i] }, opts, rails);
    if (missesX(a, b, personal.aRail[i] !== personal.bRail[i], opts.width, px, tol)) continue;
    const pts = linkPathOf(personal, i, a, b, opts, rails);
    if (!pts) continue;
    const d = distanceToPath(pts, px, py);
    if (d < tol) insertNearest(best, { index: i, distance: d }, cap);
  }
  return best;
}

/**
 * Nearest of Timothy's threads to a point, by the same geometry as the draw: what is visible can be selected.
 * @param {{count:number, versePos:Float32Array, votPos:Float32Array, records?:Array}|null} underlay
 * @param {{verseX:(v:number)=>number, votRail:any, verseTotal:number, width:number, height:number,
 * DPR:number, base:number, inset?:number}} opts
 * @param {number} px
 * @param {number} py
 * @param {number} tol
 * @param {number} [limit]
 * @returns {Array<{index:number, distance:number, verse:number, votPos:number, record:any}>}
 */
export function pickUnderlayLinks(underlay, opts, px, py, tol, limit) {
  if (!underlay || !underlay.count) return [];
  const { base, DPR } = opts;
  const rails = railFrame({ H: opts.height, DPR, inset: opts.inset }, base);
  const cap = Math.max(1, Math.min(limit || 4, 8));
  const best = [];
  if (py < Math.min(rails.topY, rails.bottomY) - tol || py > Math.max(rails.topY, rails.bottomY) + tol) return best;
  for (let i = 0; i < underlay.count; i++) {
    const a = /** @type {[number, number]} */ ([opts.verseX(underlay.versePos[i]), rails.bottomY]);
    const b = endpointPoint({ rail: 1, pos: underlay.votPos[i] }, opts, rails);
    if (missesX(a, b, true, opts.width, px, tol)) continue;
    const pts = underlayPathOf(a, b, opts, rails);
    if (!pts) continue;
    const d = distanceToPath(pts, px, py);
    if (d < tol) insertNearest(best, {
      index: i, distance: d, verse: underlay.versePos[i], votPos: underlay.votPos[i],
      record: underlay.records && underlay.records[i],
    }, cap);
  }
  return best;
}
