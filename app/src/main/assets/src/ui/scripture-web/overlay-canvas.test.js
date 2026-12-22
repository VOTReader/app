// @ts-nocheck
/* The canvas stream (w3): the overlay's wayfinding on the real asset, read
   off a recording 2D context. The deep-zoom ruler (r3-03), the overview's
   names (r2-01a), the cited strip (Q1 a), the centre chapter (§4.4), the
   hit boxes the tap path reads (hitOverlay), and the label engine fed from
   the frame (digest C2, item 3). */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import * as geo from '../../utils/scripture-web/geometry.js';
import * as dec from '../../utils/scripture-web/decode.js';
import { footBundles, lensRange, labelFeed } from '../../utils/scripture-web/pick.js';
import { areaOf, webFrame, webViewArgs, centreOf } from '../../utils/scripture-web/web-frame.js';
import { citationsForVerse } from '../../utils/scripture-web/vot-citations.js';
import { css, TAP_CONTEXT } from '../../utils/scripture-web/sw-ink.js';
import { paintCanonOverlay, paintMyWebOverlay, hitOverlay, stackRows, citedVerses, chipKeepers, DEEP_FULL, LABEL_RECEDE, FAN_MOST, FAN_MOST_COMPACT, fanAt, TAP_MIN, COMB_FROM, COMB_FULL, COMB_LEAD } from './overlay-renderer.js';
import { exitCensus } from '../../utils/scripture-web/exits.js';

// the fan's census, spied on (its own law: it runs only while a fan is up)
vi.mock('../../utils/scripture-web/exits.js', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, exitCensus: vi.fn(real.exitCensus) };
});

vi.setConfig({ testTimeout: 60000 });

const here = dirname(fileURLToPath(import.meta.url));
const ASSET = resolve(here, '../../data/scripture-web-data.js');
const g = dec.decodeGraph(runInNewContext(readFileSync(ASSET, 'utf8') + ';SCRIPTURE_WEB_DATA', {}));

const bookIndex = (prefix) => g.books.findIndex((b) => b.id === prefix || b.id.startsWith(prefix + '-'));
const verseOf = (prefix, chapter, verse) => {
  const bi = bookIndex(prefix);
  const c = g.chapters.find((ch) => ch[0] === bi && ch[1] === chapter);
  return c[2] + verse - 1;
};
const ISA = bookIndex('isaiah');
const ISA53_6 = verseOf('isaiah', 53, 6);

const FRAMES = {
  pc: { W: 1600, H: 900, DPR: 1 },
  phone: { W: Math.round(891 * 2.6), H: Math.round(411 * 2.6), DPR: 2.6 },
  se: { W: 667 * 2, H: 375 * 2, DPR: 2 },   // the iPhone SE's landscape, the narrowest phone that keeps the legend
};

/** A 2D context that records what is drawn; text is `em` (0.5) em a glyph plus the tracking. */
/* A "+n" pill reads "n" since 2026-10-23 (Corbin: the "+" goes): a pill's count is told from a
   numeral by its weight, 600 (drawPills), where the numerals carry none. */
const isPill = (c) => /^\d[\d,]*$/.test(c.t) && /^600 /.test(c.font);
const isNum = (c) => /^\d+$/.test(c.t) && !/^600 /.test(c.font);

function recorder(canvas = null, em = 0.5) {
  const calls = [];
  const state = { font: '10px serif', letterSpacing: '0px', globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, textAlign: 'start', textBaseline: 'alphabetic', lineJoin: 'miter' };
  const stack = [];
  const ctx = Object.assign(Object.create(null), state, {
    canvas,
    save() { stack.push(Object.fromEntries(Object.keys(state).map((k) => [k, ctx[k]]))); },
    restore() { const s = stack.pop(); if (s) Object.assign(ctx, s); },
    measureText(t) { return { width: textWidth(ctx, t) }; },
    fillText(t, x, y) { calls.push({ op: 'fillText', t: String(t), x, y, font: ctx.font, align: ctx.textAlign, base: ctx.textBaseline, alpha: ctx.globalAlpha, fill: ctx.fillStyle, w: textWidth(ctx, t), ls: parseFloat(ctx.letterSpacing) || 0 }); },
    fillRect(x, y, w, h) { calls.push({ op: 'fillRect', x, y, w, h, fill: ctx.fillStyle }); },
    createLinearGradient() { return { addColorStop() {} }; },
    em,
  });
  for (const k of ['clearRect', 'strokeText', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'arcTo', 'rect', 'fill', 'stroke']) ctx[k] = (...a) => calls.push({ op: k, a });
  ctx.fill = (...a) => calls.push({ op: 'fill', a, fill: ctx.fillStyle, alpha: ctx.globalAlpha });
  return { ctx, calls, texts: () => calls.filter((c) => c.op === 'fillText') };
}
function fontPxOf(font) { return parseFloat(/([\d.]+)px/.exec(font)[1]); }
function textWidth(ctx, t) {
  const n = String(t).length;
  return ((ctx.em || 0.5) * fontPxOf(ctx.font) + (parseFloat(ctx.letterSpacing) || 0)) * n;
}
/** A drawn text's box (device px), from its alignment. */
function textBox(c) {
  const x0 = c.align === 'center' ? c.x - c.w / 2 : c.align === 'right' ? c.x - c.w : c.x;
  return { x0, x1: x0 + c.w };
}
/** The centre of a left-aligned name's glyphs: the tracking after its last glyph inks nothing (label-engine's measure). */
const glyphMid = (c) => textBox(c).x0 + (c.w - (c.ls || 0)) / 2;

/** The frame's view, or what `panel` CSS px of open panel leave of it (web-frame areaOf). */
const viewOf = (name, panel = 0) => areaOf(FRAMES[name], { right: panel, bottom: 0 });
function frameAt(name, zoom, verse, extra = {}) {
  const v = viewOf(name, extra.panel);
  const cam = geo.createCamera(g.total);
  cam.ppv = geo.fitPPV(cam, v.W) * zoom;
  cam.x = verse;
  cam.y = 0;
  const f = webFrame(v, false, cam.ppv);
  const view = webViewArgs(v, cam, f, 'famous', Object.assign({ arc: -1, range: null, hover: null, lit: null }, extra.focus || {}));
  const lens = lensRange(g, cam, v.W);
  const fs = {
    g, cam, view, v, chrome: { bg: '#000000', fsRuler: 13, fsLabel: 13 }, canvasH: v.H, inset: extra.inset == null ? 56 * v.DPR : extra.inset,
    yFrame: { base: f.base, ceil: f.ceil, squash: view.squash, maxSpan: dec.maxSpanOf(g) },
    density: 'famous', focusArc: view.focusArc, bundles: { cells: footBundles(g, cam, view, v.DPR) }, lens, lensDim: 1,
    centre: centreOf(g, lens, zoom), keepOut: extra.keepOut || null, hits: [],
  };
  // a "+n" pill's fan asked for (focus.ask): a function of the frame picks its cell
  fs.ask = typeof extra.ask === 'function' ? extra.ask(fs) : extra.ask || null;
  return fs;
}

/** The ask of the frame's brightest "+n" pill (the most threads at one cell). */
function brightestAsk(fs) {
  const W = fs.v.W;
  let best = null, n = 0;
  for (const c of fs.bundles.cells) {
    const k = c.drawn + (c.hidden || 0);
    const cx = ((c.lo + c.hi + 1) / 2 - fs.cam.x) * fs.cam.ppv + fs.v.W / 2;
    if (k > n && cx >= 0 && cx <= W) { n = k; best = c; }
  }
  return best ? { key: 'cell:' + best.lo + '-' + best.hi, cell: { lo: best.lo, hi: best.hi }, side: null, books: null } : null;
}
function paint(name, zoom, verse, extra) {
  const fs = frameAt(name, zoom, verse, extra);
  const rec = recorder(extra && extra.canvas, extra && extra.em);
  const out = paintCanonOverlay(rec.ctx, fs);
  fs.hits = out.hits;
  return { fs, rec, out };
}
const zMax = (name) => geo.maxZoomFor(g.total, FRAMES[name].W / FRAMES[name].DPR);

describe('stackRows: the ruler stacks keep every row and close the gaps first', () => {
  const rows = [{ k: 'a', top: 4, h: 5 }, { k: 'b', top: 12, h: 30, min: 10 }, { k: 'c', top: 52, h: 9 }];
  it('lays the natural stack where it fits', () => {
    const st = stackRows(rows, 62, 100);
    expect(st.a).toEqual({ top: 4, h: 5 });
    expect(st.b).toEqual({ top: 12, h: 30 });
    expect(st.c).toEqual({ top: 52, h: 9 });
    expect(st.end).toBe(62);
  });
  it('a short band closes the gaps, then the flexible row gives height; rows stay in order and apart', () => {
    for (const avail of [55, 45, 30]) {
      const st = stackRows(rows, 62, avail);
      expect(st.a.top + st.a.h).toBeLessThanOrEqual(st.b.top);
      expect(st.b.top + st.b.h).toBeLessThanOrEqual(st.c.top);
      expect(st.b.h).toBeGreaterThanOrEqual(10);
      if (avail >= 30) expect(st.end).toBeLessThanOrEqual(avail + 1e-9);
    }
  });
});

describe('the cited strip marks exactly the verses the panel lists citations for (Q1 a)', () => {
  it('a verse is cited iff citationsForVerse lists something for it', () => {
    const { pre, count } = citedVerses(g);
    expect(count, 'the asset carries cited verses').toBeGreaterThan(100);
    const sample = [];
    for (let x = 0; x < g.total; x += 13) sample.push(x);
    const c53 = g.chapters.find((ch) => ch[0] === ISA && ch[1] === 53);
    for (let x = c53[2]; x < c53[2] + c53[3]; x++) sample.push(x);
    for (const x of sample) expect(pre[x + 1] - pre[x] > 0, 'verse ' + x).toBe(citationsForVerse(g, x, null).length > 0);
  });
  /* w3 review (major): one solid tick on every pixel column holding any cited verse saturated -
     3,367 of 31,102 verses are cited, and at the PC overview 85 % of the New Testament's columns
     were lit at the full ink, a continuous gold rule from Matthew to Revelation where r2-01a (and
     the states checklist, #1) asks for a sparse strip. Every cited verse still leaves a mark, but a
     column's ink follows how much of it is cited: one verse in nineteen is faint, the clusters
     stand out. */
  it("at the overview a column's ink follows how much of it is cited: one verse in nineteen is faint, the New Testament is not a solid rule", () => {
    const { pre } = citedVerses(g);
    const full = css('cited').match(/rgba\(214,179,95,([\d.]+)\)/);
    const inkA = Number(full[1]);
    for (const name of ['pc', 'phone']) {
      const { rec, fs } = paint(name, 1, g.total / 2);
      const W = fs.v.W, s = fs.v.DPR;
      const top = fs.view.base + (name === 'pc' ? 5 : 3) * s;   // w4: the PC strip a pixel lower (README §3)
      // each strip column's alpha (the rects of one path take the fill that closes it)
      const colA = new Float64Array(W);
      let pending = [];
      for (const c of rec.calls) {
        if (c.op === 'beginPath') pending = [];
        else if (c.op === 'rect' && Math.abs(c.a[1] - top) < 1e-6) pending.push(c.a);
        else if (c.op === 'fill' && pending.length) {
          const m = String(c.fill).match(/^rgba\(214,179,95,([\d.]+)\)$/);
          if (m) for (const [x, , w] of pending) for (let k = Math.round(x); k < Math.round(x + w); k++) colA[k] = Number(m[1]) / inkA;
          pending = [];
        }
      }
      const mt = verseOf('matthew', 1, 1);
      let ntCols = 0, ntStrong = 0, lit = 0, drawn = 0;
      const rows = [];
      for (let c = 0; c < W; c++) {
        const lo = Math.max(0, Math.floor(geo.xToVerse(fs.cam, W, c))), hi = Math.min(g.total, Math.ceil(geo.xToVerse(fs.cam, W, c + 1)));
        const n = pre[hi] - pre[lo];
        if (n > 0) lit++;
        if (colA[c] > 0) drawn++;
        expect(colA[c] > 0, name + ': column ' + c + ' holds ' + n + ' cited verses').toBe(n > 0);
        if (n > 0) rows.push({ d: n / (hi - lo), a: colA[c], n, m: hi - lo });
        if (lo >= mt) { ntCols++; if (colA[c] >= 0.5) ntStrong++; }
      }
      expect(drawn, name + ': every column with a cited verse is marked').toBe(lit);
      // the ink rises with the share of the column that is cited
      rows.sort((p, q) => p.d - q.d);
      for (let k = 1; k < rows.length; k++) expect(rows[k].a, name + ' at density ' + rows[k].d.toFixed(3)).toBeGreaterThanOrEqual(rows[k - 1].a - 1e-9);
      // one cited verse in a column of many is faint; the densest columns take the full ink
      for (const r of rows) if (r.n === 1 && r.m >= 10) expect(r.a, name + ': 1 of ' + r.m).toBeLessThanOrEqual(0.35);
      expect(rows[rows.length - 1].a, name + ': the densest column').toBeCloseTo(1, 6);
      // the New Testament reads as clusters, not a rule
      expect(ntStrong / ntCols, name + ': ' + ntStrong + ' of ' + ntCols + ' NT columns at half the ink or more').toBeLessThan(0.45);
    }
  });

  it('the overview paints the strip in the cited gold, one run per lit pixel column', () => {
    const { rec } = paint('pc', 1, g.total / 2);
    const fills = rec.calls.filter((c) => c.op === 'fill');
    expect(fills.length).toBeGreaterThan(0);
    // the strip is a path of rects under the baseline; at least a few dozen columns are lit
    const rects = rec.calls.filter((c) => c.op === 'rect');
    expect(rects.length).toBeGreaterThan(30);
  });
});

describe('the overview ruler (r2-01a)', () => {
  for (const name of ['pc', 'phone']) {
    it(name + ': every book name is wholly on the frame, none overlaps another, the majors are named', () => {
      const { rec, fs, out } = paint(name, 1, g.total / 2);
      const names = new Set(g.books.flatMap((b) => [String(b.title).toUpperCase(), String(b.abbr).toUpperCase()]));
      const drawn = rec.texts().filter((c) => names.has(c.t));
      // one row since w4 (r2-01a): the phone holds fewer names than its two rows did
      expect(drawn.length).toBeGreaterThan(name === 'pc' ? 20 : 12);
      for (const c of drawn) {
        const b = textBox(c);
        expect(b.x0, c.t + ' starts on the frame').toBeGreaterThanOrEqual(0);
        expect(b.x1, c.t + ' ends on the frame').toBeLessThanOrEqual(fs.v.W);
      }
      for (let i = 0; i < drawn.length; i++) {
        for (let j = i + 1; j < drawn.length; j++) {
          if (drawn[i].y !== drawn[j].y) continue;
          const a = textBox(drawn[i]), b = textBox(drawn[j]);
          expect(a.x1 <= b.x0 || b.x1 <= a.x0, drawn[i].t + ' / ' + drawn[j].t).toBe(true);
        }
      }
      const texts = drawn.map((c) => c.t);
      for (const major of ['GENESIS', 'ISAIAH', 'REVELATION']) {
        expect(texts.some((t) => t === major || g.books.some((b) => String(b.abbr).toUpperCase() === t && String(b.title).toUpperCase() === major)), major).toBe(true);
      }
      // each named book is a tap target
      expect(out.hits.filter((h) => h.hit.kind === 'book').length).toBe(drawn.length);
    });
  }

  it('no name is printed under a corner button (#20): the zones come from the screen root', () => {
    const v = FRAMES.phone, s = v.DPR;
    const root = { className: 'sw-root', offsetParent: null };
    const el = (left, top, w, h) => ({ offsetLeft: left, offsetTop: top, offsetWidth: w, offsetHeight: h, offsetParent: root });
    // WA4: the right corner holds the bottom bar's zoom pair (at fit, no "Whole web")
    const els = { '.sw-wbot-end': el(891 - 12 - ZOOM_W, 411 - 7 - 40, ZOOM_W, 40) };
    root.querySelector = (sel) => els[sel] || null;
    const canvas = { closest: () => root, offsetLeft: 0, offsetTop: 0, offsetParent: root };
    const { rec, fs } = paint('phone', 1, g.total / 2, { canvas });
    const zone = { x0: (891 - 12 - ZOOM_W - 8) * s, x1: v.W, y0: (411 - 7 - 40 - 8) * s, y1: v.H };
    const names = new Set(g.books.flatMap((b) => [String(b.title).toUpperCase(), String(b.abbr).toUpperCase()]));
    const drawn = rec.texts().filter((c) => names.has(c.t));
    expect(drawn.length, 'one row of names on the phone (w4)').toBeGreaterThan(12);
    for (const c of drawn) {
      const b = textBox(c);
      const top = c.y - fontPxOf(c.font) * 0.7;
      const meets = b.x0 < zone.x1 && b.x1 > zone.x0 && top < zone.y1 && c.y > zone.y0;
      expect(meets, c.t + ' under the corner buttons').toBe(false);
    }
    // the right end is still named, on the row the buttons leave free
    expect(drawn.some((c) => textBox(c).x1 > fs.v.W * 0.95), 'a name at the right end').toBe(true);
  });

  it('the panel docking moves the corner buttons, and the very next frame keeps the text off them (w3 review: the 500 ms cache keyed on size and class)', () => {
    const v = FRAMES.phone, s = v.DPR, panel = 300;
    for (const zoom of [1, 40]) {
      const root = { className: 'sw-root', offsetParent: null };
      const el = (left, top, w, h) => ({ offsetLeft: left, offsetTop: top, offsetWidth: w, offsetHeight: h, offsetParent: root });
      // WA4: the corner buttons are the bottom bar's end (Whole web while zoomed in or docked, the zoom
      // pair), which ends at the docked panel's edge; the pills hold the bar's left end
      const at = (dx) => {
        const w = (zoom > 1 || dx ? WHOLE_W + 8 : 0) + ZOOM_W;
        return { '.sw-wbot-end': el(891 - dx - 12 - w, 411 - 7 - 40, w, 40), '.sw-wpills': el(12, 411 - 7 - 40, PILLS_W, 40) };
      };
      let els = at(0);
      root.querySelector = (sel) => els[sel] || null;
      const canvas = { closest: () => root, offsetLeft: 0, offsetTop: 0, offsetParent: root };
      paint('phone', zoom, ISA53_6, { canvas });
      // the panel docks on the right and the buttons move left with it; the frame right after
      els = at(panel);
      const { rec } = paint('phone', zoom, ISA53_6, { canvas, panel });
      const endW = WHOLE_W + 8 + ZOOM_W;
      const zone = { x0: (891 - panel - 12 - endW - 8) * s, x1: (891 - panel - 12 + 8) * s, y0: (411 - 7 - 40 - 8) * s, y1: v.H };
      const drawn = rec.texts().filter((c) => /^[0-9A-Z]+$/.test(c.t));
      expect(drawn.length, zoom + 'x').toBeGreaterThan(5);
      for (const c of drawn) {
        const b = textBox(c);
        const top = c.y - fontPxOf(c.font) * 0.7;
        const meets = b.x0 < zone.x1 && b.x1 > zone.x0 && top < zone.y1 && c.y > zone.y0;
        expect(meets, zoom + 'x: ' + c.t + ' under the moved corner buttons').toBe(false);
      }
    }
  });

  it('the top scrim is painted behind the header while the chrome shows, and not when it is hidden', () => {
    const shown = paint('pc', 1, g.total / 2);
    const hidden = paint('pc', 1, g.total / 2, { inset: 0 });
    const firstRect = (rec) => rec.calls.find((c) => c.op === 'rect');
    expect(firstRect(shown.rec).a.slice(0, 2)).toEqual([0, 0]);
    expect(firstRect(shown.rec).a[3]).toBeGreaterThanOrEqual(104);
    expect(firstRect(hidden.rec).a[1]).toBeGreaterThan(0);
  });
});

/* w4, the band stream: the band under the baseline read as r2-01a, r2-06 and r3-03 read. A
   screen root laid out as app.css lays it out (the round buttons at their corner, or at the canvas
   area's bottom-left while the panel is docked; the hidden pill; the legend's one line), CSS px. */
/* WA4: the v2 chrome (app.css "WA4 web"): one bottom bar, 40 px tall, 12 px in and 7 px up, ending at
   the docked panel's edge: the pills (Go to, Filters, List) at its left, the key between, and at its
   right the zoom pair, with "Whole web" before it while zoomed in or a panel is open. The hide-all
   button renders only while the chrome is hidden ("Show controls", bottom-right; bottom-left beside a
   docked panel); the bar's buttons are then visibility:hidden, which keeps their layout boxes. */
const PILLS_W = 88 + 8 + 96 + 8 + 76;   // Go to, Filters, List at 14 px, 8 px apart
const ZOOM_W = 84, WHOLE_W = 94;
/* `whole`: the canon zoomed past fit (use-web-renderer.js railZoom.whole), so "Whole web" shows and the
   root is .sw-zoomed; a zoomed phone (.sw-compact.sw-zoomed) drops the key's cue line (WA4). */
function chromeRoot(name, { panel = 0, hidden = false, whole = false } = {}) {
  const pc = name === 'pc';
  const W = Math.round(FRAMES[name].W / FRAMES[name].DPR), H = Math.round(FRAMES[name].H / FRAMES[name].DPR);
  const bar = 40, bottom = 7, side = 12, btn = pc ? 44 : 40, pill = pc ? 160 : 148;
  const root = { className: 'sw-root sw-collapse' + (pc ? '' : ' sw-compact') + (panel ? ' sw-panel-open' : '') + (whole ? ' sw-zoomed' : '') + (hidden ? ' sw-chrome-hidden' : ''), offsetParent: null };
  const el = (left, top, w, h) => ({ offsetLeft: left, offsetTop: top, offsetWidth: w, offsetHeight: h, offsetParent: root });
  const top = H - bottom - bar;
  const endW = (whole || panel ? WHOLE_W + 8 : 0) + ZOOM_W;
  const barRight = W - (panel ? panel + 12 : 12);
  const els = {};
  els['.sw-wpills'] = el(side, top, PILLS_W, bar);
  els['.sw-wbot-end'] = el(barRight - endW, top, endW, bar);
  if (hidden) els['.sw-hide-all'] = panel ? el(pc ? 80 : 68, H - bottom - btn, pill, btn) : el(W - 12 - pill, H - bottom - btn, pill, btn);
  // the key's two lines, no padding in the bar, its foot at the bar's foot: the 12 px chips with their
  // 1 px edges, a 3 px gap, the 11 px count and credit at line-height 1.2; with a panel open, or on a
  // zoomed phone, the cue line hides and the count-and-credit line stays
  const lh = panel || (whole && !pc) ? 11 * 1.2 : 14 + 3 + 11 * 1.2;
  const legendLeft = side + PILLS_W + 8;
  els['.sw-legend'] = el(legendLeft, H - bottom - lh, barRight - endW - 8 - legendLeft, lh);
  root.querySelector = (sel) => els[sel] || null;
  const canvas = { closest: () => root, offsetLeft: 0, offsetTop: 0, offsetParent: root };
  const s = FRAMES[name].DPR;
  const zones = Object.entries(els).filter(([k]) => k !== '.sw-legend').map(([, e]) => ({
    x0: (e.offsetLeft - 8) * s, x1: (e.offsetLeft + e.offsetWidth + 8) * s, y0: (e.offsetTop - 8) * s, y1: (e.offsetTop + e.offsetHeight + 8) * s,
  }));
  return { canvas, zones, legendTop: (H - bottom - lh) * s };
}
const bookIds = (prefix) => g.books.filter((b) => b.id === prefix || b.id.startsWith(prefix + '-'));
const MAJOR_FORMS = new Set(['genesis', 'psalms', 'isaiah', 'matthew', 'john', 'revelation']
  .flatMap((p) => bookIds(p)).flatMap((b) => [String(b.title).toUpperCase(), String(b.abbr).toUpperCase()]));
const ABBRS = new Set(g.books.map((b) => String(b.abbr).toUpperCase()));
const TITLES = new Set(g.books.map((b) => String(b.title).toUpperCase()));
const bookTexts = (rec) => rec.texts().filter((c) => (ABBRS.has(c.t) || TITLES.has(c.t)) && c.align !== 'center');
/** Every mark the band inks, as boxes (device px): the fillRects, and the path rects and dots by the fill that closes them. */
function inked(rec, fills) {
  const out = [];
  let pending = [];
  for (const c of rec.calls) {
    if (c.op === 'fillRect') { if (fills(c.fill)) out.push({ x0: c.x, x1: c.x + c.w, y0: c.y, y1: c.y + c.h, fill: c.fill }); }
    else if (c.op === 'beginPath') pending = [];
    else if (c.op === 'rect') pending.push({ x0: c.a[0], x1: c.a[0] + c.a[2], y0: c.a[1], y1: c.a[1] + c.a[3] });
    else if (c.op === 'arc') pending.push({ x0: c.a[0] - c.a[2], x1: c.a[0] + c.a[2], y0: c.a[1] - c.a[2], y1: c.a[1] + c.a[2] });
    else if (c.op === 'fill') { if (fills(c.fill)) for (const b of pending) out.push(Object.assign(b, { fill: c.fill })); pending = []; }
  }
  return out;
}
const meet = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const textRect = (c) => { const b = textBox(c); return { x0: b.x0, x1: b.x1, y0: c.y - fontPxOf(c.font) * 0.66, y1: c.y }; };
const BAR_FILLS = new Set([css('chapterBar'), css('chapterBar', 0.5625)]);

describe('the band under the baseline (w4: r2-01a, r2-06, r3-03)', () => {
  for (const name of ['pc', 'phone']) {
    it(name + ': the overview names stand on ONE row, in one form (the abbreviations), a word apart, the six majors and only they in bold', () => {
      for (const hidden of [false, true]) {
        const { canvas, zones } = chromeRoot(name, { hidden });
        const { rec, fs } = paint(name, 1, g.total / 2, { canvas });
        const s = fs.v.DPR, what = name + (hidden ? ' hidden' : '');
        const drawn = bookTexts(rec);
        expect(drawn.length, what + ': names').toBeGreaterThan(name === 'pc' ? 20 : 12);
        expect([...new Set(drawn.map((c) => Math.round(c.y)))], what + ': one row').toHaveLength(1);
        for (const c of drawn) expect(ABBRS.has(c.t), what + ': ' + c.t + ' is an abbreviation').toBe(true);
        const boxes = drawn.map(textBox).sort((a, b) => a.x0 - b.x0);
        for (let i = 1; i < boxes.length; i++) expect(boxes[i].x0 - boxes[i - 1].x1, what + ': a word apart').toBeGreaterThanOrEqual(12 * s - 1e-6);
        for (const c of drawn) {
          const major = MAJOR_FORMS.has(c.t);
          expect(/\b600\b/.test(c.font), what + ': ' + c.t + ' bold iff major').toBe(major);
          expect(c.fill, what + ': ' + c.t + ' ink').toBe(css(major ? 'bookLabelMajor' : 'bookLabel'));
        }
        for (const c of drawn) for (const z of zones) expect(meet(textRect(c), z), what + ': ' + c.t + ' under a corner button or the pill').toBe(false);
        for (const t of ['GEN', 'REV']) expect(drawn.some((c) => c.t === t), what + ': ' + t).toBe(true);
      }
    });
  }

  /* w4 review: at 667x375 Revelation (404 verses, about 8.7 px of the rail) went unnamed: its
     name (about 29 px in the web's face) was over three times its span. The canon's end book,
     wholly on the frame at the canon's edge, is named all the same: held to that edge, its name
     can only stand over the canon's end. Real glyph widths here: the caps run about 0.7 em. */
  for (const name of ['pc', 'phone', 'se']) {
    it(name + ': the overview names Genesis and Revelation at the canon\'s two ends, at the real glyph widths', () => {
      for (const hidden of [false, true]) {
        const { canvas, zones } = chromeRoot(name, { hidden });
        const { rec, fs } = paint(name, 1, g.total / 2, { canvas, em: 0.7 });
        const s = fs.v.DPR, what = name + (hidden ? ' hidden' : '');
        const X = (v) => (v - fs.cam.x) * fs.cam.ppv + fs.v.W / 2;
        const drawn = bookTexts(rec);
        const gen = drawn.find((c) => c.t === 'GEN'), rev = drawn.find((c) => c.t === 'REV');
        expect(gen, what + ': GEN').toBeTruthy();
        expect(rev, what + ': REV').toBeTruthy();
        const rb = textBox(rev), gb = textBox(gen);
        expect(rb.x1, what + ': REV ends on the frame').toBeLessThanOrEqual(fs.v.W);
        expect(rb.x1, what + ': REV stands over its own book').toBeGreaterThan(X(verseOf('revelation', 1, 1)));
        expect(gb.x0, what + ': GEN starts on the frame').toBeGreaterThanOrEqual(0);
        const boxes = drawn.map(textBox).sort((a, b) => a.x0 - b.x0);
        for (let i = 1; i < boxes.length; i++) expect(boxes[i].x0 - boxes[i - 1].x1, what + ': a word apart').toBeGreaterThanOrEqual(12 * s - 1e-6);
        for (const c of drawn) for (const z of zones) expect(meet(textRect(c), z), what + ': ' + c.t + ' under a corner button or the pill').toBe(false);
      }
    });
  }

  /* w4 review 2 (major): each name was pinned to its book's centre, so a name a few pixels short
     of the gap went: at 1600x900 LUKE ended 11 px from JOHN (3 short of the word) and ACTS 9 px,
     and the Gospels read "MATT ... JOHN" with a hole between, as JOSH, JUDG, MARK and ROM did
     against r2-01a; on the phone PROV went between PS and ISA. A name that meets a neighbour slides
     along its own book first, to the nearest place a word clear, its centre still over that book. */
  for (const [name, want] of [['pc', ['LUKE', 'ACTS']], ['phone', ['PROV']]]) {
    it(name + ': a name a few pixels short of the word slides along its own book rather than go (' + want.join(', ') + ')', () => {
      for (const hidden of [false, true]) {
        const { canvas, zones } = chromeRoot(name, { hidden });
        const { rec, fs } = paint(name, 1, g.total / 2, { canvas, em: 0.7 });
        const s = fs.v.DPR, what = name + (hidden ? ' hidden' : '');
        const X = (v) => (v - fs.cam.x) * fs.cam.ppv + fs.v.W / 2;
        const drawn = bookTexts(rec);
        const list = drawn.map((c) => c.t).join(' ');
        for (const t of want) expect(drawn.some((c) => c.t === t), what + ': ' + t + ' in ' + list).toBe(true);
        for (const c of drawn) {
          const bi = g.books.findIndex((b) => String(b.abbr).toUpperCase() === c.t);
          const c0 = g.chapters.find((ch) => ch[0] === bi), c1 = g.chapters.filter((ch) => ch[0] === bi).pop();
          const x0 = Math.max(0, X(c0[2])), x1 = Math.min(fs.v.W, X(c1[2] + c1[3]));
          const b = textBox(c), mid = glyphMid(c);
          expect(b.x1 > x0 && b.x0 < x1, what + ': ' + c.t + ' over its own book').toBe(true);
          // the canon's end books may be held to the frame's edge, wider than their span (REV)
          if (bi === 0 || bi === g.books.length - 1) continue;
          expect(mid, what + ': ' + c.t + "'s centre over its own book").toBeGreaterThanOrEqual(x0 - 1e-6);
          expect(mid, what + ': ' + c.t + "'s centre over its own book").toBeLessThanOrEqual(x1 + 1e-6);
        }
        const boxes = drawn.map(textBox).sort((a, b) => a.x0 - b.x0);
        for (let i = 1; i < boxes.length; i++) expect(boxes[i].x0 - boxes[i - 1].x1, what + ': a word apart').toBeGreaterThanOrEqual(12 * s - 1e-6);
        for (const c of drawn) for (const z of zones) expect(meet(textRect(c), z), what + ': ' + c.t + ' under a corner button or the pill').toBe(false);
      }
    });
  }

  /* w4 fix 2: a name slid to the nearest place a bare word clear sat hard against its neighbour,
     "LUKE |JOHN| ACTS" and "1CHR|2CHR" 13 px apart where every other pair stands 17 to 65 apart, as
     r2-01a's roomy cells never do. A slide looks first for a place a wider gap clear, along its own
     book, and takes the bare word only where the book has no more room, with no name lost to it.
     w5: a name that makes room by moving its neighbours keeps every roomy cell roomy, save r2-01a's
     own names on a PC, which may close them to the word: MARK and ROM close the run from MATT to
     ROM (LUKE|JOHN and JOHN|ACTS stand a word apart there, every cell of the run alike). */
  for (const [name, pairs, n] of [['pc', [['1CHR', '2CHR'], ['JER', 'EZEK']], 25], ['phone', [['ISA', 'JER']], 15]]) {
    it(name + ': a slid name is not hard against its neighbour where its own book has room (' + pairs.map((p) => p.join('|')).join(', ') + ')', () => {
      for (const hidden of [false, true]) {
        const { canvas } = chromeRoot(name, { hidden });
        const { rec, fs } = paint(name, 1, g.total / 2, { canvas, em: 0.7 });
        const s = fs.v.DPR, what = name + (hidden ? ' hidden' : '');
        const drawn = bookTexts(rec);
        const list = drawn.map((c) => c.t).join(' ');
        expect(drawn.length, what + ': no name lost to the room: ' + list).toBeGreaterThanOrEqual(n);
        const box = (t) => { const c = drawn.find((d) => d.t === t); expect(c, what + ': ' + t + ' in ' + list).toBeTruthy(); return textBox(c); };
        for (const [a, b] of pairs) expect(box(b).x0 - box(a).x1, what + ': ' + a + ' to ' + b).toBeGreaterThanOrEqual(20 * s);
      }
    });
  }

  /* w4 readdown (minor): on a 1600x900 PC the one row named JOSH, LUKE and ACTS again, but JUDG, MARK
     and ROM still went. Each was placed against neighbours that had already taken the middle of their
     own books, where sliding over their own books those neighbours left it room. A name that meets
     its neighbours may move them along their own books (each centre still over its own book) before
     it goes, on the one row, a word clear of each, and no name already standing is lost for it. */
  it('pc: the one row names JUDG, MARK and ROM too, its neighbours giving way along their own books', () => {
    for (const em of [0.65, 0.7]) {
      for (const hidden of [false, true]) {
        const { canvas, zones } = chromeRoot('pc', { hidden });
        const { rec, fs } = paint('pc', 1, g.total / 2, { canvas, em });
        const s = fs.v.DPR, what = 'pc em ' + em + (hidden ? ' hidden' : '');
        const X = (v) => (v - fs.cam.x) * fs.cam.ppv + fs.v.W / 2;
        const drawn = bookTexts(rec);
        const list = drawn.map((c) => c.t).join(' ');
        expect([...new Set(drawn.map((c) => Math.round(c.y)))], what + ': one row').toHaveLength(1);
        for (const t of ['GEN', 'EXOD', 'LEV', 'NUM', 'DEUT', 'JOSH', 'JUDG', 'PS', 'ISA', 'MATT', 'MARK', 'LUKE', 'JOHN', 'ACTS', 'REV']) {
          expect(drawn.some((c) => c.t === t), what + ': ' + t + ' in ' + list).toBe(true);
        }
        // in the wider letter the canon's gutters (geometry.js END_GUTTER) leave ROM's place to 1COR
        expect(drawn.some((c) => c.t === 'ROM' || (em > 0.65 && c.t === '1COR')), what + ': ROM in ' + list).toBe(true);
        // the 23 it drew less 1COR (Matthew to 1 Corinthians has room for six names a word apart, not
        // seven, and ROM stands first in canon order), with JUDG, MARK and ROM
        expect(drawn.length, what + ': ' + list).toBeGreaterThanOrEqual(25);
        for (const c of drawn) {
          const bi = g.books.findIndex((b) => String(b.abbr).toUpperCase() === c.t);
          if (bi === 0 || bi === g.books.length - 1) continue;
          const c0 = g.chapters.find((ch) => ch[0] === bi), c1 = g.chapters.filter((ch) => ch[0] === bi).pop();
          const mid = glyphMid(c);
          expect(mid, what + ': ' + c.t + "'s centre over its own book").toBeGreaterThanOrEqual(Math.max(0, X(c0[2])) - 1e-6);
          expect(mid, what + ': ' + c.t + "'s centre over its own book").toBeLessThanOrEqual(Math.min(fs.v.W, X(c1[2] + c1[3])) + 1e-6);
        }
        const boxes = drawn.map(textBox).sort((a, b) => a.x0 - b.x0);
        for (let i = 1; i < boxes.length; i++) expect(boxes[i].x0 - boxes[i - 1].x1, what + ': a word apart').toBeGreaterThanOrEqual(12 * s - 1e-6);
        for (const c of drawn) for (const z of zones) expect(meet(textRect(c), z), what + ': ' + c.t + ' under a corner button or the pill').toBe(false);
      }
    }
  });

  it('a thin rule stands between each two neighbouring names, and only there (r2-01a\'s cells)', () => {
    for (const [name, zoom, verse] of [['pc', 1, g.total / 2], ['phone', 1, g.total / 2], ['pc', 3.5, verseOf('ezekiel', 1, 1)]]) {
      const { canvas } = chromeRoot(name, { whole: zoom > 1.02 }); // WA4: zoomed, the root is .sw-zoomed
      const { rec, fs } = paint(name, zoom, verse, { canvas });
      const s = fs.v.DPR, what = name + ' ' + zoom + 'x';
      const drawn = bookTexts(rec).map((c) => Object.assign(textRect(c), { t: c.t })).sort((a, b) => a.x0 - b.x0);
      expect(drawn.length, what).toBeGreaterThan(3);
      const y0 = Math.min(...drawn.map((r) => r.y0)), y1 = Math.max(...drawn.map((r) => r.y1));
      const rules = inked(rec, (f) => f === css('chapterTick')).filter((r) => r.y0 < y1 && r.y1 > y0);
      for (const r of rules) expect(r.x1 - r.x0, what + ': thin').toBeLessThanOrEqual(Math.max(1, Math.round(0.6 * s)) + 1e-9);
      for (let k = 1; k < drawn.length; k++) {
        const a = drawn[k - 1], b = drawn[k];
        const between = rules.filter((r) => r.x0 >= a.x1 && r.x1 <= b.x0);
        expect(between.length, what + ': one rule between ' + a.t + ' and ' + b.t).toBe(1);
      }
      expect(rules.length, what + ': no rule but between two names').toBe(drawn.length - 1);
    }
  });

  it('full names when there is room: zoomed to the prophets every name is the title, and back at the overview every name the abbreviation', () => {
    const ezek = verseOf('ezekiel', 1, 1);
    for (const name of ['pc', 'phone']) {
      const near = bookTexts(paint(name, 3.5, ezek).rec);
      expect(near.length, name + ' 3.5x names').toBeGreaterThan(3);
      for (const c of near) expect(TITLES.has(c.t), name + ' 3.5x: ' + c.t + ' is a title').toBe(true);
      expect(near.some((c) => c.t === 'EZEKIEL'), name + ' EZEKIEL').toBe(true);
      const far = bookTexts(paint(name, 1, g.total / 2).rec);
      for (const c of far) expect(ABBRS.has(c.t), name + ' 1x: ' + c.t).toBe(true);
    }
  });

  for (const name of ['pc', 'phone']) {
    it(name + ': the chapter-length bars read as bars (r2-01a): thin bars a few pixels apart hanging from one line, the books alternately shaded, their lengths the chapters\'', () => {
      const { canvas } = chromeRoot(name);
      const { rec, fs } = paint(name, 1, g.total / 2, { canvas });
      const s = fs.v.DPR, W = fs.v.W;
      const bars = inked(rec, (f) => BAR_FILLS.has(f));
      expect(bars.length, 'bars').toBeGreaterThan(W / (6 * s));
      const top = Math.min(...bars.map((b) => b.y0));
      for (const b of bars) expect(b.y0, 'hanging from one line').toBeCloseTo(top, 6);
      for (const b of bars) {
        expect(b.x1 - b.x0, 'at least a device pixel').toBeGreaterThanOrEqual(1 - 1e-9);
        expect(b.x1 - b.x0, 'thin').toBeLessThanOrEqual(1.5 * s + 1e-9);
      }
      const xs = bars.map((b) => b.x0).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1], 'a bar every few pixels, not a solid strip').toBeGreaterThanOrEqual(2.5 * s - 1e-6);
      let ink = 0;
      for (const b of bars) ink += b.x1 - b.x0;
      expect(ink / W, 'the strip is mostly black between its bars').toBeLessThan(0.5);
      const hs = bars.map((b) => b.y1 - b.y0).sort((a, b) => a - b);
      expect(hs[hs.length - 1], 'the longest chapter the longest bar').toBeGreaterThan(1.6 * hs[Math.floor(hs.length / 2)]);
      expect(new Set(bars.map((b) => b.fill)).size, 'the books alternately shaded').toBe(2);
    });
  }

  /* w4 review: with every chapter of 64 verses or more given the full bar, Psalm 119 (176 verses)
     stood no taller than Numbers 7 or Luke 1; the spec's and r2-01a's bars have their few clear
     peaks, the deepest Psalm 119's, among the short psalms around it. */
  for (const name of ['pc', 'phone']) {
    it(name + ': at the overview Psalm 119\'s bar is the longest of all, and the short psalms around it short', () => {
      const { rec, fs } = paint(name, 1, g.total / 2);
      const bars = inked(rec, (f) => BAR_FILLS.has(f)).sort((a, b) => a.x0 - b.x0);
      const X = (v) => (v - fs.cam.x) * fs.cam.ppv + fs.v.W / 2;
      const p119 = verseOf('psalms', 119, 1);
      let k = -1;
      for (let i = 0; i < bars.length; i++) if (bars[i].x0 <= X(p119) + 0.5) k = i;
      expect(k, 'the bar holding Psalm 119').toBeGreaterThanOrEqual(0);
      const h = (b) => b.y1 - b.y0;
      for (let i = 0; i < bars.length; i++) if (i !== k) expect(h(bars[i]), 'bar ' + i + ' against Psalm 119\'s').toBeLessThan(h(bars[k]));
      // the bar after it opens at Psalm 120, the songs of ascents (3 to 9 verses), and is among the
      // shortest (the next one, from Psalm 129, holds 132, 135 and 136 too, so it is not all songs)
      const songs = bars[k + 1];
      expect(songs, 'the bar after Psalm 119\'s').toBeTruthy();
      expect(Math.abs(songs.x0 - X(verseOf('psalms', 120, 1)))).toBeLessThanOrEqual(1);
      expect(h(songs), 'the songs of ascents').toBeLessThan(0.4 * h(bars[k]));
    });
  }

  /* w4 review: whether a book's start opened a bar was read from the ROUNDED device x of it and of
     the bar before, so a sub-pixel pan moved that difference by a pixel near the bar pitch and the
     grouping at that boundary changed: bars came and went while panning. */
  for (const name of ['pc', 'phone']) {
    it(name + ': a sub-pixel pan never regroups the bars: the same bars, the same lengths, at every pan within a pixel', () => {
      const bars = (dx) => {
        const fs = frameAt(name, 1, g.total / 2);
        fs.cam.x += dx / fs.cam.ppv;
        const rec = recorder();
        paintCanonOverlay(rec.ctx, fs);
        return inked(rec, (f) => BAR_FILLS.has(f)).sort((a, b) => a.x0 - b.x0);
      };
      const at0 = bars(0);
      expect(at0.length).toBeGreaterThan(100);
      for (let k = 1; k < 10; k++) {
        const at = bars(-k / 10);
        expect(at.length, 'bars at a pan of ' + k / 10 + ' device px').toBe(at0.length);
        at.forEach((b, i) => {
          expect(b.y1 - b.y0, 'bar ' + i + "'s length at a pan of " + k / 10).toBeCloseTo(at0[i].y1 - at0[i].y0, 6);
          expect(Math.abs(b.x0 - at0[i].x0), 'bar ' + i + ' stays put within a pixel').toBeLessThanOrEqual(1);
        });
      }
    });
  }

  /* w4 review 2 (minor) held that two bar starts d * ppv >= minGap apart, unrounded, can round to
     minGap - 1 apart and touch at DPR 1. They cannot: Math.round(y) is floor(y + 0.5), and
     floor(u + d) >= floor(u) + floor(d), so rounding never brings two starts closer than the floor of
     their distance - minGap (a whole number) for a book start, floor(3 s) for a run - and both stay a
     device pixel or more wider than a bar (round(1.5 s) at most). Witnessed at every DPR the app
     meets, over pans a fiftieth of a pixel apart. */
  it('two neighbouring bars never touch: at least one device pixel of black between them, at every DPR, zoom and sub-pixel pan', () => {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.625, 3]) {
      FRAMES['dpr' + dpr] = { W: Math.round(1600 * dpr), H: Math.round(900 * dpr), DPR: dpr };
      // the overview, and zooms where a bar is at its widest (a run 5-6 px: two device px at DPR 1)
      for (const zoom of [1, 1.67, 2.5, 3.4]) {
        for (let k = 0; k < 20; k++) {
          const fs = frameAt('dpr' + dpr, zoom, verseOf('psalms', 1, 1));
          fs.cam.x += -k / 20 / fs.cam.ppv;
          const rec = recorder();
          paintCanonOverlay(rec.ctx, fs);
          const bars = inked(rec, (f) => BAR_FILLS.has(f)).sort((p, q) => p.x0 - q.x0);
          expect(bars.length).toBeGreaterThan(100);
          for (let i = 1; i < bars.length; i++) {
            expect(bars[i].x0 - bars[i - 1].x1, 'DPR ' + dpr + ' ' + zoom + 'x, pan ' + k / 20 + ': the black between bars ' + (i - 1) + ' and ' + i).toBeGreaterThanOrEqual(1);
          }
        }
      }
      delete FRAMES['dpr' + dpr];
    }
  });

  /* r2-01a at 900 px: the names stand about 55-60 px over the legend. w4's +90 row left about 78
     (it was about 98 before w4: the dead band); the w4 review set the bound at the picture's 60.
     w4 review 2: the +110 row met that bound by moving the black above the names (58 px between the
     common bars and the names); the band was 177 px from the baseline to the legend where r2-01a's
     is about 134. Measured off r2-01a (row by row, 941 px tall): half its bars end within 38 px of
     the names' cap top, nine in ten within 28, the longest 15 above it; the names' foot about 50
     over the legend's line. Both gaps are held now, and the band's depth with them. */
  it("pc: the band reads as r2-01a: the names just under the bars and about 55 px over the legend, the band no deeper than the picture's", () => {
    const { canvas, legendTop } = chromeRoot('pc');
    const { rec, fs } = paint('pc', 1, g.total / 2, { canvas });
    const base = fs.view.base;
    const names = bookTexts(rec);
    const foot = Math.max(...names.map((c) => c.y)), capTop = Math.min(...names.map((c) => textRect(c).y0));
    expect(legendTop - foot, 'the gap from the names to the legend (r2-01a: about 50-55)').toBeLessThanOrEqual(60);
    expect(legendTop - foot, 'and the names do not crowd the legend').toBeGreaterThanOrEqual(48);
    const bars = inked(rec, (f) => BAR_FILLS.has(f));
    const barTop = Math.min(...bars.map((b) => b.y0)), barFoot = Math.max(...bars.map((b) => b.y1));
    const feet = bars.map((b) => b.y1).sort((p, q) => p - q);
    const q = (t) => feet[Math.min(feet.length - 1, Math.floor(t * feet.length))];
    const cited = inked(rec, (f) => /^rgba\(214,179,95,/.test(String(f)));
    const citedFoot = Math.max(...cited.map((b) => b.y1));
    expect(barTop - citedFoot, 'the bars start just under the cited strip').toBeGreaterThanOrEqual(4);
    expect(capTop - q(0.5), 'half the bars end near the names (r2-01a: 38; it was 62)').toBeLessThanOrEqual(42);
    expect(capTop - q(0.9), 'nine in ten (r2-01a: 28; it was 52)').toBeLessThanOrEqual(38);
    expect(capTop - barFoot, 'the names stand clear under the longest bar (r2-01a: 15)').toBeGreaterThanOrEqual(12);
    expect(capTop - barFoot, 'and just under it (it was 28)').toBeLessThanOrEqual(22);
    expect(barFoot - barTop, "bars as tall as the picture's").toBeGreaterThanOrEqual(36);
    expect(barTop - base).toBeGreaterThan(0);
    expect(legendTop - base, 'the band from the baseline to the legend (r2-01a: about 134; it was 177)').toBeLessThanOrEqual(150);
  });

  /** Isaiah 7:14 - Matthew 1:23, the s04 pair, as an OpenBible thread. */
  const S04 = (() => {
    const a = verseOf('isaiah', 7, 14), b = verseOf('matthew', 1, 23);
    for (let i = 0; i < g.count; i++) if ((g.from[i] === a && g.to[i] === b) || (g.from[i] === b && g.to[i] === a)) return { i, a, b };
    return { i: -1, a, b };
  })();
  for (const name of ['pc', 'phone']) {
    it(name + ': the chosen line\'s foot labels ("Isa 7:14", "Matt 1:23") stand just under the baseline, clear of the bars and the cited strip, above the book names (r2-02)', () => {
      expect(S04.i, 'the s04 thread').toBeGreaterThanOrEqual(0);
      const W = FRAMES[name].W;
      const fit = geo.fitPPV({ total: g.total }, W);
      const zoom = (0.7 * W) / ((S04.b - S04.a) * fit);
      const { canvas } = chromeRoot(name, { whole: zoom > 1.02 }); // WA4: zoomed, the root is .sw-zoomed
      const { rec, fs } = paint(name, zoom, (S04.a + S04.b) / 2, { canvas, focus: { arc: S04.i } });
      const s = fs.v.DPR;
      const gold = rec.texts().filter((c) => c.fill === css('chosenLabel'));
      expect(gold.map((c) => c.t).sort(), name + ' at ' + zoom.toFixed(1) + 'x').toEqual(['Isa 7:14', 'Matt 1:23']);
      const marks = inked(rec, (f) => BAR_FILLS.has(f) || /^rgba\(214,179,95,/.test(String(f)));
      const names = bookTexts(rec);
      expect(names.length).toBeGreaterThan(3);
      const nameTop = Math.min(...names.map((c) => textRect(c).y0));
      for (const c of gold) {
        const r = textRect(c);
        const halo = { x0: r.x0 - 2 * s, x1: r.x1 + 2 * s, y0: r.y0 - 2 * s, y1: r.y1 + 2 * s };
        const under = marks.filter((m) => meet(m, halo));
        expect(under.length, c.t + ': bars or cited ticks under it').toBe(0);
        expect(r.y0, c.t + ' under the baseline').toBeGreaterThan(fs.view.base);
        expect(r.y1, c.t + ' above the names').toBeLessThan(nameTop);
      }
    });
  }

  it('phone at the deep span, the legend on its one line: the "+n" pills stay, clear of the chapter numerals (the stack closed its gaps under the legend and the pills went)', () => {
    const { canvas } = chromeRoot('phone', { whole: true }); // WA4: a zoomed phone keeps only the credit line
    for (const zoom of [85, 196, 211]) {
      const { rec, fs } = paint('phone', zoom, ISA53_6, { canvas });
      const s = fs.v.DPR;
      const pills = rec.texts().filter(isPill);
      expect(pills.length, zoom + 'x: pills').toBeGreaterThan(2);
      const nums = rec.texts().filter((c) => isNum(c) && Math.abs(fontPxOf(c.font) - 20 * s) < 1e-6);
      expect(nums.length, zoom + 'x: numerals').toBeGreaterThan(2);
      const pillFoot = Math.max(...pills.map((c) => c.y)) + 9 * s, numTop = Math.min(...nums.map((c) => textRect(c).y0));
      expect(numTop - pillFoot, zoom + 'x: the pills end above the numerals').toBeGreaterThanOrEqual(0);
      // the black fade the stuck "‹ ISAIAH" stands on starts under the pills' row (it took the "+n" there)
      const fades = rec.calls.filter((c, i) => c.op === 'rect' && rec.calls[i + 1] && rec.calls[i + 1].op === 'fill' && typeof rec.calls[i + 1].fill === 'object' && c.a[1] > fs.view.base);
      expect(fades.length, zoom + 'x: the fades').toBeGreaterThan(0);
      for (const f of fades) expect(f.a[1], zoom + 'x: the fade under the pills').toBeGreaterThanOrEqual(pillFoot - 1 * s);
    }
  });

  it('phone 200x: the ruler runs to the right end, its numerals clear above the corner buttons, and nothing is drawn under them', () => {
    const { canvas, zones } = chromeRoot('phone', { whole: true }); // WA4: zoomed in, "Whole web" shows
    const { rec, fs } = paint('phone', 207, ISA53_6, { canvas });
    const s = fs.v.DPR;
    const marks = inked(rec, (f) => [css('verseTick'), css('chapterTick'), css('citedDot')].includes(f) || /^rgba\(214,179,95,/.test(String(f)));
    expect(marks.length).toBeGreaterThan(50);
    for (const m of marks) for (const z of zones) expect(meet(m, z), 'a tick, rule or dot under a corner button at ' + Math.round(m.x0 / s)).toBe(false);
    for (const c of rec.texts()) for (const z of zones) expect(meet(textRect(c), z), '"' + c.t + '" under a corner button').toBe(false);
    const nums = rec.texts().filter((c) => isNum(c) && Math.abs(fontPxOf(c.font) - 20 * s) < 1e-6);
    const right = Math.max(...nums.map((c) => textBox(c).x1));
    expect(right / s, 'a chapter numeral at the right end (the right ' + Math.round((fs.v.W - right) / s) + ' px were empty)').toBeGreaterThan(891 - 90);
  });

  it('phone, panel open: the corner buttons at the bottom-left cover neither "JOHN" and its numeral 1 at the book start nor "‹ JOHN" stuck at the edge; the ticks run clear of them', () => {
    const panel = 374;
    const { canvas, zones } = chromeRoot('phone', { panel, whole: true });
    const v = viewOf('phone', panel), s = v.DPR;
    // 85x of the whole frame, the state it was found in: the view beside the panel is narrower
    const zoom = 85 * v.fullW / v.W, ppv = geo.fitPPV({ total: g.total }, v.W) * zoom;
    const john1 = verseOf('john', 1, 1);
    // John 1:1 30 px in from the left edge (the s08 state), then the frame 60 px inside John
    for (const [dx, sticky] of [[-30, false], [60, true]]) {
      const { rec } = paint('phone', zoom, john1 + dx / ppv + (v.W / 2) / ppv, { canvas, panel });
      const texts = rec.texts();
      const what = (sticky ? 'stuck' : 'at its start') + ': ';
      const name = texts.find((c) => c.t === 'JOHN');
      expect(name, what + 'the name: ' + texts.map((c) => c.t).join(' ')).toBeTruthy();
      if (sticky) expect(texts.some((c) => c.t === '‹'), what + 'its arrow').toBe(true);
      // at its start the chapter's numeral stands beside the name; stuck, chapter 1 is under the fade
      const one = texts.find((c) => c.t === '1' && Math.abs(fontPxOf(c.font) - 20 * s) < 1e-6);
      if (!sticky) expect(one, what + 'the numeral 1').toBeTruthy();
      for (const c of texts) for (const z of zones) expect(meet(textRect(c), z), what + '"' + c.t + '" under a corner button').toBe(false);
      const marks = inked(rec, (f) => [css('verseTick'), css('chapterTick'), css('citedDot')].includes(f));
      // WA4: beside a docked panel the bottom bar's pills and end span nearly the canvas area's whole
      // foot, so the ticks in that row give way to them (the assertion below); the band is still drawn
      expect(marks.length).toBeGreaterThan(10);
      for (const m of marks) for (const z of zones.slice(0, 2)) expect(meet(m, z), what + 'a tick under a corner button').toBe(false);
    }
  });

  /* w4 readdown item 3 (w4/phone/r3/x3-gen-1-1-phone-after.png): Genesis 1:1 chosen, the panel docked, the
     canon's start about 50 px in from the left edge, so Genesis began under ? and hide-UI and its name
     gave way to them: the far-left book went unnamed. It stands just right of them, over its own book. */
  it('phone, panel open: a book that starts under the corner buttons is named just right of them, over its own book', () => {
    const panel = 374;
    const { canvas, zones } = chromeRoot('phone', { panel, whole: true });
    const v = viewOf('phone', panel), s = v.DPR;
    for (const [book, zoom] of [['genesis', 200], ['genesis', 85], ['john', 200]]) {
      const ppv = geo.fitPPV({ total: g.total }, v.W) * zoom;   // device px a verse
      const v1 = verseOf(book, 1, 1);
      const end = verseOf(book, 2, 1);
      for (const at of [24, 52, 80]) {
        const { rec } = paint('phone', zoom, v1 + (v.W / 2 - at * s) / ppv, { canvas, panel });
        const what = book + ' ' + zoom + 'x, its start ' + at + ' px in: ';
        const texts = rec.texts();
        const full = book.toUpperCase();
        const name = texts.find((c) => c.t === full || c.t === full.slice(0, 3) || c.t === full.slice(0, 4));
        expect(name, what + 'the name: ' + texts.map((c) => c.t).join(' ')).toBeTruthy();
        for (const z of zones) expect(meet(textRect(name), z), what + 'the name under a corner button').toBe(false);
        // over its own book: from the book's start to the frame's right edge (Genesis 1 alone is wider)
        const startX = at * s, endX = startX + (end - v1) * ppv;
        expect(textBox(name).x0, what + 'not before its book').toBeGreaterThanOrEqual(startX - 1e-6);
        expect(textBox(name).x1 - (name.ls || 0), what + 'inside its first chapter').toBeLessThanOrEqual(Math.max(endX, v.W));
      }
    }
  });
});

describe('the deep band (r3-03): chapter numerals, verse ticks and numerals, the sticky book', () => {
  it('pc 40x on Isaiah 53: the chapter numerals are the primary mark, 53 in gold, the frame inside Isaiah says so at the left edge', () => {
    const { rec, out, fs } = paint('pc', 40, ISA53_6);
    const t = rec.texts();
    const n53 = t.filter((c) => c.t === '53');
    expect(n53.length, 'chapter 53 is numbered').toBe(1);
    expect(fontPxOf(n53[0].font), 'at the spec size').toBe(28);
    expect(n53[0].fill, 'the centre chapter in gold').toBe('rgb(214,179,95)');
    const others = t.filter((c) => isNum(c) && c.t !== '53' && fontPxOf(c.font) === 28);
    expect(others.length, 'other chapters numbered').toBeGreaterThan(2);
    for (const c of others) expect(c.fill, c.t + ' plain').toBe(css('chapterNumeral'));
    expect(t.some((c) => c.t === '‹'), 'the sticky arrow').toBe(true);
    expect(t.some((c) => c.t === 'ISAIAH'), 'the sticky name').toBe(true);
    expect(t.some((c) => c.t === 'JEREMIAH' || c.t === 'JER'), 'the next book named at its start').toBe(true);
    // the numeral is a tap target that names its chapter
    const box = out.hits.find((h) => h.hit.kind === 'chapter' && h.hit.chapter === 53);
    expect(box && box.hit.book).toBe(ISA);
    const hit = hitOverlay(fs, (box.x0 + box.x1) / 2 / fs.v.DPR, (box.y0 + box.y1) / 2 / fs.v.DPR);
    expect(hit).toEqual({ kind: 'chapter', book: ISA, chapter: 53 });
  });

  it('phone 300x on Isaiah 53: verse numerals every 5th, later every verse; no text under 12 CSS px anywhere', () => {
    for (const [zoom, every] of [[300, 5], [zMax('phone'), 1]]) {
      const { rec, fs } = paint('phone', zoom, ISA53_6);
      const s = fs.v.DPR;
      const t = rec.texts();
      for (const c of t) expect(fontPxOf(c.font) / s, c.t + ' at ' + zoom + 'x').toBeGreaterThanOrEqual(12 - 1e-9);
      const vnums = t.filter((c) => c.align === 'center' && isNum(c) && Math.abs(fontPxOf(c.font) - 12 * s) < 1e-6);
      expect(vnums.length, 'verse numerals at ' + zoom + 'x').toBeGreaterThan(0);
      if (every === 5) for (const c of vnums) expect(Number(c.t) % 5, c.t).toBe(0);
      else expect(vnums.some((c) => Number(c.t) % 5 !== 0)).toBe(true);
    }
  });

  /* w4 review: r3-03's phone frame (about 211x, 6 CSS px a verse) has its every-5th verse
     numerals in full ink, but they faded in from 6 to 8 px a verse, so there they were barely
     begun, and at 196x not drawn at all. They fade in from 4.5 px a verse, full by 6. */
  it('phone at r3-03\'s span (211x on Isaiah 53) has its every-5th verse numerals in full ink, and at 196x already drawn', () => {
    for (const [zoom, least] of [[196, 0.5], [211, 0.95]]) {
      const { canvas } = chromeRoot('phone', { whole: true }); // WA4: a zoomed phone keeps only the credit line
      const { rec, fs } = paint('phone', zoom, ISA53_6, { canvas });
      const s = fs.v.DPR, what = 'phone ' + zoom + 'x (' + (fs.cam.ppv / s).toFixed(2) + ' px a verse)';
      const vnums = rec.texts().filter((c) => c.align === 'center' && isNum(c) && Math.abs(fontPxOf(c.font) - 12 * s) < 1e-6);
      expect(vnums.length, what + ': verse numerals').toBeGreaterThan(3);
      for (const c of vnums) {
        expect(Number(c.t) % 5, what + ': ' + c.t).toBe(0);
        expect(c.alpha, what + ': ' + c.t + ' ink').toBeGreaterThanOrEqual(least);
      }
    }
  });

  it('the next book is announced at the right when it starts within a frame width', () => {
    // the last verses of Malachi: Matthew is just past the right edge
    const end = verseOf('matthew', 1, 1) - 1;
    const v = FRAMES.pc;
    const zoom = 40;
    const ppv = geo.fitPPV({ total: g.total }, v.W) * zoom;
    const { rec } = paint('pc', zoom, end - (v.W * 0.55) / ppv);
    const t = rec.texts();
    expect(t.some((c) => c.t === '›'), 'the right arrow').toBe(true);
    expect(t.some((c) => c.t === 'MATTHEW')).toBe(true);
  });

  it('the sticky names black fade: no numeral under its solid part, the numerals beside it drawn over it, and the gold wash over it (w3 review: ghosted numerals, a dark box in the wash)', () => {
    const malachiEnd = verseOf('matthew', 1, 1) - 1;
    const ppvPc = geo.fitPPV({ total: g.total }, FRAMES.pc.W) * 40;
    for (const [name, zoom, verse, sides] of [
      ['pc', 40, ISA53_6, ['left']], ['phone', 300, ISA53_6, ['left']], ['phone', zMax('phone'), ISA53_6, ['left']],
      ['pc', 40, malachiEnd - (FRAMES.pc.W * 0.55) / ppvPc, ['right']],
    ]) {
      const { rec, fs } = paint(name, zoom, verse);
      const s = fs.v.DPR, Wc = fs.v.W, span = 160 * s, solid = 0.55 * span;
      const calls = rec.calls;
      const what = name + ' ' + Math.round(zoom) + 'x';
      for (const side of sides) {
        const gx = side === 'left' ? 0 : Wc - span;
        const gi = calls.findIndex((c) => c.op === 'rect' && Math.abs(c.a[0] - gx) < 1e-6 && Math.abs(c.a[2] - span) < 1e-6);
        expect(gi, what + ': the ' + side + ' fade').toBeGreaterThanOrEqual(0);
        const z0 = side === 'left' ? 0 : Wc - solid, z1 = side === 'left' ? solid : Wc;
        const f0 = side === 'left' ? 0 : Wc - span, f1 = side === 'left' ? span : Wc;
        let beside = 0;
        calls.forEach((c, k) => {
          if (c.op !== 'fillText' || !isNum(c)) return;
          const b = textBox(c);
          expect(b.x1 <= z0 || b.x0 >= z1, what + ': numeral ' + c.t + ' at ' + Math.round(b.x0) + ' under the solid fade').toBe(true);
          if (b.x1 > f0 && b.x0 < f1) { beside++; expect(k, what + ': numeral ' + c.t + ' drawn before the fade over it').toBeGreaterThan(gi); }
        });
        // the wash's gold top edge comes after the fade and over the baseline
        const edge = calls.findIndex((c) => c.op === 'rect' && Math.abs(c.a[1] - fs.view.base) < 1e-6 && Math.abs(c.a[3] - 1 * s) < 1e-6);
        const baseline = calls.findIndex((c) => c.op === 'fillRect' && Math.abs(c.y - fs.view.base) < 1e-6 && c.w === fs.v.W);
        if (edge >= 0) {
          expect(edge, what + ': the wash after the fade').toBeGreaterThan(gi);
          expect(edge, what + ': the wash edge over the baseline').toBeGreaterThan(baseline);
        }
        if (side === 'left' && name === 'pc') {
          expect(edge, what + ': the centre chapter is washed').toBeGreaterThanOrEqual(0);
          expect(beside, what + ': a numeral beside the fade').toBeGreaterThan(0);
        }
      }
    }
  });

  it('no chapter rule cuts through a numeral or a name, and under a stride no bare "1" stands for a book', () => {
    const tick = css('chapterTick');
    for (const [name, zoom] of [['pc', 6], ['pc', 40], ['phone', 6], ['phone', 40]]) {
      const { rec, fs } = paint(name, zoom, ISA53_6);
      const s = fs.v.DPR;
      const rules = rec.calls.filter((c) => c.op === 'fillRect' && c.fill === tick);
      expect(rules.length, name + ' ' + zoom + 'x rules').toBeGreaterThan(10);
      const texts = rec.texts();
      for (const c of texts) {
        const b = textBox(c), top = c.y - fontPxOf(c.font) * 0.7;
        expect(b.x0 >= 0 && b.x1 <= fs.v.W, name + ' ' + zoom + 'x: "' + c.t + '" wholly on the frame').toBe(true);
        for (const r of rules) {
          const cuts = r.x > b.x0 + 1 && r.x < b.x1 - 1 && r.y < c.y && r.y + r.h > top;
          expect(cuts, name + ' ' + zoom + 'x: a rule at ' + Math.round(r.x / s) + ' cuts "' + c.t + '"').toBe(false);
        }
      }
      // 6x and 40x number under a stride (Song of Songs, Lamentations, Jeremiah start on these frames)
      const bare = texts.filter((c) => c.t === '1' && Math.abs(fontPxOf(c.font) - fs.v.DPR * (name === 'pc' ? 28 : 20)) < 1e-6);
      expect(bare.length, name + ' ' + zoom + 'x bare "1"').toBe(0);
    }
  });

  it('the sticky name is pushed along by the next book, gives way to its abbreviation, and never slides off the frame', () => {
    const v = FRAMES.phone, s = v.DPR;
    const ppv = geo.fitPPV({ total: g.total }, v.W) * 6;
    const prov = verseOf('proverbs', 1, 1);
    const seen = new Set();
    for (let xs = 20; xs <= 420; xs += 10) {
      const { rec } = paint('phone', 6, prov - (xs * s - v.W / 2) / ppv);
      const t = rec.texts();
      for (const c of t) expect(textBox(c).x0, '"' + c.t + '" with Proverbs at ' + xs).toBeGreaterThanOrEqual(0);
      const arrow = t.find((c) => c.t === '‹');
      if (arrow) {
        const name = t.find((c) => Math.abs(c.y - arrow.y) < 1e-6 && c.t !== '‹' && c.x > arrow.x && c.x < arrow.x + 60 * s);
        expect(name, 'the arrow has its name at ' + xs).toBeTruthy();
        seen.add(name.t);
      }
    }
    expect(seen.has('PSALMS'), 'the title while it fits').toBe(true);
  });

  it('the overview hands over to the deep band: no chapter-length bars past it, no numerals before it', () => {
    const before = paint('pc', 3, ISA53_6).rec.texts().filter((c) => isNum(c));
    expect(before.length, 'no numerals at 3x').toBe(0);
    const after = paint('pc', DEEP_FULL + 0.5, ISA53_6).rec.calls.filter((c) => c.op === 'fillRect' && c.h > 4 && c.w > 1.5);
    expect(after.length, 'no bars at depth').toBe(0);
  });
});

describe('the pills and the labels', () => {
  it('a pill is a tap target whose ids are the threads it counts', () => {
    const { out } = paint('pc', 40, ISA53_6);
    const pills = out.hits.filter((h) => h.hit.kind === 'pill');
    expect(pills.length, 'pills at 40x on Isaiah 53').toBeGreaterThan(0);
    expect(out.badges.length).toBe(pills.length);
    pills.forEach((p, k) => {
      const cell = out.badges[k].cell;
      expect(p.hit.ids.length, p.hit.label).toBe(cell.drawn + (cell.hidden || 0));
      expect(p.hit.label).toMatch(/^Isaiah|^Jeremiah|^Lamentations|^Ezekiel|^[1-3A-Z]/);
    });
  });

  it('a pill counts its threads once: every read of ids hands back the same array (w3 review: a walk of every thread per read)', () => {
    const { out } = paint('pc', 40, ISA53_6);
    const pills = out.hits.filter((h) => h.hit.kind === 'pill');
    expect(pills.length).toBeGreaterThan(0);
    for (const p of pills) {
      const first = p.hit.ids;
      expect(first).toBeInstanceOf(Int32Array);
      expect(p.hit.ids, p.hit.label).toBe(first);
    }
  });

  /* digest item 3: the old pass walked visibleArcs (the crossing set in bucket order, cut at a
     limit) and stopped among fly-overs far above the frame: 22 of the 86 threads on the frame were
     named. Fed from the frame, every thread with a foot on it is a candidate, ranked by votes, and
     the names reach across the frame. What is shown is what stays clean (C2, "fully zoomed in must
     look good and clean"): the chips at the feet, and over them a short column of far ends; the
     upper half of the sky is the threads'. */
  it('at the ceiling over Isaiah 53 the labels reach across the frame and leave the upper sky to the threads (digest item 3: 22 of 86)', () => {
    for (const [name, least] of [['pc', 40], ['phone', 25]]) {
      const { out, fs, rec } = paint(name, zMax(name), ISA53_6);
      const feed = labelFeed(g, fs.cam, { width: fs.v.W, base: fs.view.base, squash: fs.view.squash, density: 'famous', inset: fs.inset });
      const footed = feed.filter((f) => f.fromOn || f.toOn).length;
      expect(footed, name + ': threads with a foot on the frame').toBeGreaterThan(100);
      expect(out.labels, name + ': ' + out.labels + ' of ' + footed + ' named').toBeGreaterThanOrEqual(least);
      const named = rec.texts().filter((c) => /·|→|←/.test(c.t));
      expect(named.length).toBe(out.labels);
      for (let third = 0; third < 3; third++) {
        const inThird = named.filter((c) => { const b = textBox(c); const cx = (b.x0 + b.x1) / 2; return cx >= (third * fs.v.W) / 3 && cx < ((third + 1) * fs.v.W) / 3; });
        expect(inThird.length, name + ': labels in third ' + third).toBeGreaterThan(3);
      }
      const skyMid = (fs.inset + fs.view.base) / 2;
      for (const c of named) expect(c.y, name + ': ' + c.t + ' in the upper sky').toBeGreaterThan(skyMid);
    }
  });

  it('on the phone the far ends stand in at most 3 rows, and a word apart on a row (w3 review: a 5-row wall of text at the ceiling)', () => {
    const { rec, fs } = paint('phone', zMax('phone'), ISA53_6);
    const s = fs.v.DPR, clear = 24 * s;
    const legs = rec.texts().filter((c) => /→$|^←/.test(c.t) && c.fill !== css('chosenLabel'));
    expect(legs.length, 'far ends named').toBeGreaterThan(5);
    const rows = [...new Set(legs.map((c) => Math.round(c.y)))];
    expect(rows.length, 'rows: ' + rows.join(', ')).toBeLessThanOrEqual(3);
    for (let i = 0; i < legs.length; i++) {
      for (let j = i + 1; j < legs.length; j++) {
        if (Math.abs(legs[i].y - legs[j].y) > 1) continue;
        const a = textBox(legs[i]), b = textBox(legs[j]);
        const gap = Math.max(a.x0 - b.x1, b.x0 - a.x1);
        expect(gap, legs[i].t + ' / ' + legs[j].t).toBeGreaterThanOrEqual(clear - 1e-6);
      }
    }
  });

  it('the chips stand about one per 160 px (PC) and 120 px (phone), never closer', () => {
    for (const [name, every] of [['pc', 160], ['phone', 120]]) {
      const { rec, fs } = paint(name, 200, ISA53_6);
      const xs = rec.texts().filter((c) => / · /.test(c.t) && c.align === 'center').map((c) => c.x).sort((a, b) => a - b);
      expect(xs.length, name + ' chips').toBeGreaterThan(2);
      for (let k = 1; k < xs.length; k++) expect(xs[k] - xs[k - 1], name).toBeGreaterThanOrEqual(every * fs.v.DPR - 1e-6);
    }
  });

  it('labels never run past the edge of the view an open panel leaves, or under the scrim', () => {
    const { rec, fs } = paint('pc', zMax('pc'), ISA53_6, { panel: 400 });
    const chips = rec.texts().filter((c) => /·|→|←/.test(c.t));
    expect(chips.length).toBeGreaterThan(0);
    for (const c of chips) {
      const b = textBox(c);
      expect(b.x1, c.t).toBeLessThanOrEqual(fs.v.W);
      expect(c.y, c.t).toBeGreaterThan(fs.inset);
    }
  });

  it("My Web's Bible names stand whole inside the view beside a panel, none cut by its edge (w4 review: TIMO..., REV)", () => {
    for (const [name, panel] of /** @type {Array<[string, number]>} */ ([['pc', 400], ['phone', 300]])) {
      const fs = /** @type {any} */ (frameAt(name, 1, g.total / 2, { panel }));
      const v = fs.v;
      // My Web's own rail options: no Volumes rail, so only the Bible names print here
      fs.rail = { width: v.W, height: v.H, DPR: v.DPR, base: fs.view.base, verseTotal: g.total, verseX: (x) => geo.verseToX(fs.cam, v.W, x), votRail: null, chrome: fs.chrome };
      const rec = recorder();
      paintMyWebOverlay(rec.ctx, fs);
      const names = rec.texts().filter((c) => c.y > fs.view.base);
      expect(names.length, name).toBeGreaterThan(3);
      for (const c of names) {
        expect(textBox(c).x0, name + ' ' + c.t).toBeGreaterThanOrEqual(-1e-6);
        expect(textBox(c).x1, name + ' ' + c.t).toBeLessThanOrEqual(v.W + 1e-6);
      }
    }
  });

  /* w4 integration: the band stream put the canon overview's names on ONE row (r2-01a), while My
     Web's Bible rail, "read as the canon overview reads it", kept its two rows (34 and 48 px under
     the baseline); the shots showed JOSH, 2SAM, 2KGS, DAN, MARK and ACTS cascading to a second row
     where r2-05 names the Bible on one. The two rails now agree. */
  it("My Web's Bible names stand on ONE row, as the canon overview's and r2-05's do", () => {
    for (const name of ['pc', 'phone']) {
      const v = FRAMES[name];
      const fs = /** @type {any} */ (frameAt(name, 1, g.total / 2));
      fs.rail = { width: v.W, height: v.H, DPR: v.DPR, base: fs.view.base, verseTotal: g.total, verseX: (x) => geo.verseToX(fs.cam, v.W, x), votRail: null, chrome: fs.chrome };
      const rec = recorder();
      paintMyWebOverlay(rec.ctx, fs);
      const drawn = bookTexts(rec).filter((c) => c.y > fs.view.base);
      expect(drawn.length, name + ': names').toBeGreaterThan(name === 'pc' ? 18 : 12);
      expect([...new Set(drawn.map((c) => Math.round(c.y)))], name + ': one row').toHaveLength(1);
      const boxes = drawn.map(textBox).sort((a, b) => a.x0 - b.x0);
      for (let i = 1; i < boxes.length; i++) expect(boxes[i].x0 - boxes[i - 1].x1, name + ': a word apart').toBeGreaterThanOrEqual(12 * v.DPR - 1e-6);
    }
  });

  it("a DOM chip over the canvas (the go-to's verse chip, goto.jsx) is kept out of as the panel is: no label prints under it", () => {
    for (const name of ['pc', 'phone']) {
      const s = FRAMES[name].DPR;
      const labels = (rec) => rec.texts().filter((c) => /·|→|←/.test(c.t) && c.fill !== css('chosenLabel'));
      const free = labels(paint(name, 200, ISA53_6).rec).filter((c) => c.align === 'center');
      expect(free.length, name + ' chips').toBeGreaterThan(2);
      // the verse chip as goto.jsx publishes it (CSS px): standing over the first chip's foot
      const c = free[0], b = textBox(c);
      const keep = { x0: b.x0 / s - 6, x1: b.x1 / s + 120, y0: c.y / s - 16, y1: c.y / s + 12 };
      const meets = (t) => {
        const tb = textBox(t), h = fontPxOf(t.font) / 2;
        return tb.x0 < keep.x1 * s && tb.x1 > keep.x0 * s && t.y - h < keep.y1 * s && t.y + h > keep.y0 * s;
      };
      expect(free.filter(meets).length, name + ': with no keep-out the chip is there').toBeGreaterThan(0);
      const kept = labels(paint(name, 200, ISA53_6, { keepOut: [keep] }).rec);
      expect(kept.filter(meets).map((t) => t.t), name).toEqual([]);
      expect(kept.length, name + ': the rest of the frame keeps its labels').toBeGreaterThan(1);
    }
  });

  it("the chosen line with a foot past the view's edge: no dot there, and that end is written beside the leg on the frame (w3 review: on0/on1 read W)", () => {
    const right = 400;
    const probe = frameAt('pc', 40, ISA53_6, { panel: right });
    const v = probe.v, s = v.DPR;
    const { fanA, fanB } = dec.fansOf(g);
    let pick = -1;
    for (const bucket of g.buckets) {
      const end = bucket.off + dec.bucketDrawCount(bucket, 'famous');
      for (let i = bucket.off; i < end && pick < 0; i++) {
        const x0 = geo.footX(probe.cam, v.W, g.from[i], fanA[i]), x1 = geo.footX(probe.cam, v.W, g.to[i], fanB[i]);
        if (x0 > 80 * s && x0 < v.W - 300 * s && x1 > v.W + 40 * s && x1 < v.fullW - 40 * s && geo.arcShape((x1 - x0) / 2, probe.view.squash).A > 120 * s) pick = i;
      }
      if (pick >= 0) break;
    }
    expect(pick, 'a thread from the view to past its edge').toBeGreaterThanOrEqual(0);
    const { rec, fs } = paint('pc', 40, ISA53_6, { focus: { arc: pick }, panel: right });
    expect(fs.focusArc).toBe(pick);
    const dots = rec.calls.filter((c) => c.op === 'arc' && c.a[2] === 4 * s);
    expect(dots.length, 'the foot on the frame is marked').toBe(1);
    for (const d of dots) expect(d.a[0], 'a dot under the panel').toBeLessThanOrEqual(v.W);
    const gold = rec.texts().filter((c) => c.fill === css('chosenLabel'));
    const far = gold.filter((c) => / →$|^← /.test(c.t));
    expect(far.length, 'the end past the edge written beside the leg: ' + gold.map((c) => c.t).join(', ')).toBe(1);
    expect(textBox(far[0]).x1).toBeLessThanOrEqual(v.W);
    expect(gold.length, 'one foot reference and the far end').toBe(2);
  });

  it('a chosen line makes the other labels step back with the threads, two thirds of their way (TAP_CONTEXT), never to black', () => {
    expect(LABEL_RECEDE).toBeCloseTo(1 - (1 - TAP_CONTEXT) * 0.65, 12);
    expect(LABEL_RECEDE).toBeGreaterThan(TAP_CONTEXT);
    expect(LABEL_RECEDE).toBeLessThan(1);
    const others = (rec) => rec.texts().filter((c) => /·|→|←/.test(c.t) && c.fill !== css('chosenLabel'));
    const free = others(paint('pc', zMax('pc'), ISA53_6).rec);
    expect(free.length).toBeGreaterThan(5);
    for (const c of free) expect(c.alpha, c.t).toBeCloseTo(1, 6);
    const probe = frameAt('pc', zMax('pc'), ISA53_6);
    const pick = labelFeed(g, probe.cam, { width: probe.v.W, base: probe.view.base, squash: probe.view.squash, density: 'famous', inset: probe.inset })
      .find((f) => f.fromOn && f.toOn).i;
    const chosen = others(paint('pc', zMax('pc'), ISA53_6, { focus: { arc: pick } }).rec);
    expect(chosen.length).toBeGreaterThan(5);
    for (const c of chosen) expect(c.alpha, c.t).toBeCloseTo(LABEL_RECEDE, 6);
  });

  it('hysteresis: a label placed on one frame keeps its thread on the next, a pixel later', () => {
    const a = paint('pc', zMax('pc'), ISA53_6);
    const b = paint('pc', zMax('pc'), ISA53_6 + 1 / a.fs.cam.ppv);
    const chips = (r) => new Set(r.rec.texts().filter((c) => /·/.test(c.t)).map((c) => c.t));
    const ca = chips(a), cb = chips(b);
    let kept = 0;
    for (const t of ca) if (cb.has(t)) kept++;
    expect(kept / Math.max(1, ca.size)).toBeGreaterThan(0.9);
  });
});

describe('labelFeed: every drawn thread a reader can see on the frame', () => {
  it('at the ceiling it holds every thread with a foot on the frame, and fly-overs only when asked', () => {
    const fs = frameAt('pc', zMax('pc'), ISA53_6);
    const view = { width: fs.v.W, base: fs.view.base, squash: fs.view.squash, density: 'famous', inset: fs.inset };
    const feed = labelFeed(g, fs.cam, view);
    const ids = new Set(feed.map((f) => f.i));
    const { fanA, fanB } = dec.fansOf(g);
    let footed = 0;
    for (const bucket of g.buckets) {
      const end = bucket.off + dec.bucketDrawCount(bucket, 'famous');
      for (let i = bucket.off; i < end; i++) {
        const x0 = geo.footX(fs.cam, fs.v.W, g.from[i], fanA[i]), x1 = geo.footX(fs.cam, fs.v.W, g.to[i], fanB[i]);
        if ((x0 >= 0 && x0 <= fs.v.W) || (x1 >= 0 && x1 <= fs.v.W)) { footed++; expect(ids.has(i), 'thread ' + i).toBe(true); }
      }
    }
    expect(feed.length).toBe(footed);
    const withFly = labelFeed(g, fs.cam, view, { flyovers: true });
    expect(withFly.length).toBeGreaterThanOrEqual(feed.length);
    for (const f of withFly) if (!f.fromOn && !f.toOn) expect(f.x0 < 0 && f.x1 > fs.v.W).toBe(true);
  });
});

/* w3 review (major): from 4x to 40x the chip pass made a candidate for every foot on the frame
   (about 17,000 threads at 6x) and sorted every 40 px bucket of them, to keep three a bucket:
   panning at 6x cost 8.3 ms a frame against the spine's 0.6. The keepers are now chosen in one
   pass with no sort, and nothing is made for a foot that cannot win. */
describe('the tap targets are a finger wide (w3 review: the hit boxes ran 14-30 px tall against 44)', () => {
  const TAP = 44;
  for (const [name, zoom] of [['phone', 1], ['phone', 40], ['phone', 300], ['pc', 1], ['pc', 40]]) {
    it(name + ' ' + zoom + "x: every hit box is at least 44 CSS px each way, in the ruler band (a fan's chips in the sky), around what it names", () => {
      // the brightest pill's fan up (deep in), so its chips' targets are held to the same law
      const { out, fs } = paint(name, zoom, ISA53_6, { panel: name === 'pc' ? 400 : 0, ask: zoom > 1 ? brightestAsk : null });
      const s = fs.v.DPR;
      expect(out.hits.length, 'tap targets').toBeGreaterThan(3);
      const kinds = new Set(out.hits.map((h) => h.hit.kind));
      expect(kinds.has(zoom === 1 ? 'book' : 'chapter')).toBe(true);
      if (zoom > 1) expect(kinds.has('exit'), "the fan's chips").toBe(true);
      for (const h of out.hits) {
        const what = h.hit.kind + ' ' + (h.hit.chapter || h.hit.book || h.hit.label);
        expect(h.y1 - h.y0, what + ' tall').toBeGreaterThanOrEqual(TAP * s - 1e-6);
        expect(h.x1 - h.x0, what + ' wide').toBeGreaterThanOrEqual(TAP * s - 1e-6);
        // a fan's chips stand in the sky, over the baseline (overlay-renderer.js drawFan)
        if (h.hit.kind === 'exit') {
          expect(h.y0, what + ' on the canvas').toBeGreaterThanOrEqual(-1e-6);
          expect(h.y1, what + ' over the baseline').toBeLessThanOrEqual(fs.view.base + 1e-6);
        } else expect(h.y0, what + ' under the baseline').toBeGreaterThanOrEqual(fs.view.base - 1e-6);
        expect(h.y1, what + ' on the canvas').toBeLessThanOrEqual(fs.v.H + 1e-6);
        expect(h.x0, what).toBeGreaterThanOrEqual(-1e-6);
        expect(h.x1, what + ' left of the panel').toBeLessThanOrEqual(fs.v.W + 1e-6);
        expect(h.core, what + ' keeps its drawn box').toBeTruthy();
        expect(h.core.x0 >= h.x0 - 1e-6 && h.core.x1 <= h.x1 + 1e-6 && h.core.y0 >= h.y0 - 1e-6 && h.core.y1 <= h.y1 + 1e-6, what + ' inside').toBe(true);
      }
    });
  }

  it('a tap a little off a numeral still finds it, and where two grown targets meet the nearer drawn one wins', () => {
    const { out, fs } = paint('phone', 40, ISA53_6);
    const s = fs.v.DPR;
    const at = (x, y) => hitOverlay(fs, x / s, y / s);
    const ch = out.hits.filter((h) => h.hit.kind === 'chapter');
    expect(ch.length).toBeGreaterThan(2);
    for (const h of ch) {
      const cx = (h.core.x0 + h.core.x1) / 2;
      // just under and just over the drawn box, inside the grown one
      for (const y of [h.core.y1 + 4 * s, h.core.y0 - 4 * s]) {
        if (y < h.y0 || y > h.y1) continue;
        const hit = at(cx, y);
        expect(hit, 'chapter ' + h.hit.chapter).toBeTruthy();
        if (hit.kind === 'chapter') expect(hit.chapter).toBe(h.hit.chapter);
      }
    }
    // the overview's one row of names (w4; it was two, and this read a tap between the rows):
    // where two neighbours' grown targets meet, a tap nearer one name reads that name
    const ov = paint('phone', 1, ISA53_6);
    const books = ov.out.hits.filter((h) => h.hit.kind === 'book').sort((p, q) => p.core.x0 - q.core.x0);
    let pairs = 0;
    for (let k = 1; k < books.length; k++) {
      const a = books[k - 1], b = books[k];
      if (!(a.x1 > b.x0)) continue;   // their grown targets do not meet
      const y = (a.core.y0 + a.core.y1) / 2;
      expect(hitOverlay(ov.fs, (a.core.x1 + 1 * s) / s, y / s), 'just right of a name').toBe(a.hit);
      expect(hitOverlay(ov.fs, (b.core.x0 - 1 * s) / s, y / s), 'just left of its neighbour').toBe(b.hit);
      pairs++;
    }
    expect(pairs, 'neighbouring names whose targets meet').toBeGreaterThan(3);
  });
});

describe('a "+n" pill\'s fan (exits.js): its stacks beside the column, the pill ringed, nothing without an ask', () => {
  const S06B = verseOf('isaiah', 53, 1) + 13;
  /** paint, with the strokes' ink recorded */
  const paintInk = (name, zoom, verse, extra) => {
    const fs = frameAt(name, zoom, verse, extra);
    const rec = recorder();
    rec.ctx.stroke = () => rec.calls.push({ op: 'stroke', style: rec.ctx.strokeStyle, lw: rec.ctx.lineWidth });
    const out = paintCanonOverlay(rec.ctx, fs);
    fs.hits = out.hits;
    fs.fanZone = out.fanZone;
    return { fs, rec, out };
  };
  const meet = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

  for (const [name, zoom, verse] of [['pc', 208.8, S06B], ['phone', 211, S06B], ['pc', 40, ISA53_6], ['phone', 40, ISA53_6]]) {
    it(name + ' ' + zoom + 'x: the stacks stay inside the gutters, clear of the pills and of each other, nearest lowest', () => {
      const { out, fs } = paintInk(name, zoom, verse, { ask: brightestAsk });
      const s = fs.v.DPR, Wc = fs.v.W / s;
      const most = name === 'phone' ? FAN_MOST_COMPACT : FAN_MOST;
      expect(out.fan.length, 'a fan is up').toBeGreaterThan(0);
      for (const side of ['left', 'right']) {
        const stack = out.fan.filter((c) => c.side === side);
        expect(stack.length, side).toBeLessThanOrEqual(most);
        for (let k = 1; k < stack.length; k++) {
          expect(stack[k].y1, side + ' chip ' + k + ' over the one before').toBeLessThanOrEqual(stack[k - 1].y0);
          // nearest lowest: each chip up the stack names books farther from the column
          if (side === 'left') expect(stack[k].hi).toBeLessThan(stack[k - 1].lo);
          else expect(stack[k].lo).toBeGreaterThan(stack[k - 1].hi);
        }
      }
      for (const c of out.fan) {
        expect(c.x0, c.label + ' inside the left gutter').toBeGreaterThanOrEqual(16 - 1);
        expect(c.x1, c.label + ' inside the right gutter').toBeLessThanOrEqual(Wc - 16 + 1);
        expect(c.y1 * s, c.label + ' over the baseline').toBeLessThanOrEqual(fs.view.base + 1e-6);
        for (const b of out.badges) {
          expect(meet({ x0: c.x0 * s, x1: c.x1 * s, y0: c.y0 * s, y1: c.y1 * s }, b), c.label + ' clear of a pill').toBe(false);
        }
        for (const d of out.fan) if (d !== c) expect(meet(c, d), c.label + ' clear of ' + d.label).toBe(false);
        expect(c.label, 'ASCII hyphens').not.toMatch(/[\u2013\u2014]/);
      }
      // left-going chips on the left of right-going ones
      const L = out.fan.filter((c) => c.side === 'left'), R = out.fan.filter((c) => c.side === 'right');
      if (L.length && R.length) expect(Math.max(...L.map((c) => c.x1))).toBeLessThanOrEqual(Math.min(...R.map((c) => c.x0)));
      // the fan's ground holds its chips (a resting pointer there keeps it up)
      for (const c of out.fan) expect(fanAt(fs, (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2)).toBe(true);
      // its chips' tap targets go to the chip: the middle of each finds its own hit
      const exits = out.hits.filter((h) => h.hit.kind === 'exit');
      expect(exits.length).toBe(out.fan.length);
      for (const h of exits) {
        const hit = hitOverlay(fs, (h.core.x0 + h.core.x1) / 2 / s, (h.core.y0 + h.core.y1) / 2 / s);
        expect(hit).toBe(h.hit);
        expect(h.hit.ids.length, h.hit.label + ": the chip's count is its lines'").toBe(h.hit.count);
      }
    });
  }

  it('the pill wears the lit ring while its fan is up, and only then', () => {
    const lit = css('lit');
    const up = paintInk('pc', 208.8, S06B, { ask: brightestAsk });
    expect(up.rec.calls.filter((c) => c.op === 'stroke' && c.style === lit).length, 'the pill, ringed').toBe(1);
    const rest = paintInk('pc', 208.8, S06B);
    expect(rest.rec.calls.filter((c) => c.op === 'stroke' && c.style === lit).length).toBe(0);
    expect(rest.out.fan).toEqual([]);
    expect(rest.out.fanZone).toBe(null);
  });

  it('no fan before the deep band is half in (deepT < 0.5, under about 4.7x)', () => {
    for (const zoom of [3, 4.3]) {
      const { out } = paintInk('pc', zoom, ISA53_6, { ask: { key: 'cell:x', cell: { lo: ISA53_6, hi: ISA53_6 + 2 }, side: null, books: null } });
      expect(out.fan, zoom + 'x').toEqual([]);
      expect(out.hits.some((h) => h.hit.kind === 'exit'), zoom + 'x').toBe(false);
    }
  });

  it('with no ask up the census never runs; a fan up counts its cell once a frame', () => {
    vi.mocked(exitCensus).mockClear();
    paintInk('pc', 208.8, S06B);
    paintInk('phone', 40, ISA53_6);
    expect(exitCensus).not.toHaveBeenCalled();
    paintInk('pc', 208.8, S06B, { ask: brightestAsk });
    expect(exitCensus).toHaveBeenCalledTimes(1);
    expect(vi.mocked(exitCensus).mock.calls[0][3]).toMatchObject({ lo: expect.any(Number), hi: expect.any(Number) });
  });

  it("a pill's hit names its cell; a fan chip asked for wears the lit ring", () => {
    const { out, fs } = paintInk('pc', 208.8, S06B, { ask: brightestAsk });
    const pill = out.hits.find((h) => h.hit.kind === 'pill' && h.hit.cell && h.hit.cell.lo === fs.ask.cell.lo);
    expect(pill, "the asked pill's hit").toBeTruthy();
    const chip = out.hits.find((h) => h.hit.kind === 'exit').hit;
    const asked = paintInk('pc', 208.8, S06B, { ask: (f) => Object.assign(brightestAsk(f), { side: chip.side, books: [chip.lo, chip.hi] }) });
    const ringed = asked.out.fan.filter((c) => c.asked);
    expect(ringed.length).toBe(1);
    expect([ringed[0].side, ringed[0].lo, ringed[0].hi]).toEqual([chip.side, chip.lo, chip.hi]);
    expect(asked.rec.calls.filter((c) => c.op === 'stroke' && c.style === css('lit')).length, 'the pill and the chip').toBe(2);
  });
});

describe('the face arriving (w3 review: the overlay kept the last frame, its ctx and graph, in a module global)', () => {
  it('the overlay paints nothing on its own when the face loads; whoever subscribed (the screen schedule) is told once', async () => {
    vi.resetModules();
    globalThis.FontFace = class {
      constructor(family) { this.family = family; this.status = 'unloaded'; }
      load() { this.status = 'loaded'; return Promise.resolve(this); }
    };
    Object.defineProperty(document, 'fonts', { configurable: true, value: { add() {}, ready: Promise.resolve() } });
    try {
      const le = await import('../../utils/scripture-web/label-engine.js');
      const ov = await import('./overlay-renderer.js');
      const schedule = vi.fn();
      const off = le.onWebFontReady(schedule);
      const rec = recorder();
      ov.paintCanonOverlay(rec.ctx, frameAt('pc', 40, ISA53_6));
      const n = rec.calls.length;
      expect(n).toBeGreaterThan(100);
      await new Promise((r) => setTimeout(r, 0));
      expect(le.webFontReady()).toBe(true);
      expect(schedule).toHaveBeenCalledTimes(1);
      expect(rec.calls.length, 'no repaint of the old frame from inside the overlay').toBe(n);
      off();
    } finally {
      delete globalThis.FontFace;
      delete document.fonts;
      vi.resetModules();
    }
  });
});

describe('the chip pass chooses its keepers in one pass', () => {
  /** The sort per bucket the pass replaced (the old cull), as the reference. */
  function sortedKeepers(fs, memo, left, right, bucketW, keep) {
    const view = { width: fs.v.W, base: fs.view.base, squash: fs.view.squash, density: 'famous', inset: fs.inset };
    const c = fs.centre;
    const by = new Map();
    for (const f of labelFeed(g, fs.cam, view)) {
      for (let side = 0; side < 2; side++) {
        if (!(side ? f.toOn : f.fromOn)) continue;
        const fx = side ? f.x1 : f.x0;
        if (fx < left || fx > right) continue;
        const near = side ? g.to[f.i] : g.from[f.i];
        const cand = { key: f.i * 2 + side, tier: c && near >= c.x0 && near < c.x1 ? 1 : 2, score: g.votes[f.i], fx };
        const k = Math.floor(fx / bucketW);
        if (!by.has(k)) by.set(k, []);
        by.get(k).push(cand);
      }
    }
    const was = (p) => (memo.has(p.key) ? 0 : 1);
    const out = [];
    for (const l of by.values()) {
      l.sort((p, q) => (p.tier - q.tier) || (was(p) - was(q)) || (q.score - p.score) || (p.key - q.key));
      l.forEach((p, j) => { if (j < keep || !was(p)) out.push(p); });
    }
    return { out, view };
  }

  for (const [name, zoom] of [['pc', 6], ['phone', 6], ['pc', 40], ['phone', 300]]) {
    it(name + ' ' + zoom + 'x: the same feet as a full sort of every bucket, with and without a memory', () => {
      const fs = frameAt(name, zoom, ISA53_6);
      const s = fs.v.DPR, every = (name === 'pc' ? 160 : 120) * s;
      const left = 16 * s, right = fs.v.W - 16 * s;
      const probe = sortedKeepers(fs, new Map(), left, right, every / 4, 3);
      // a memory of every 7th foot the frame holds, whatever its rank
      const memo = new Map();
      for (const f of labelFeed(g, fs.cam, probe.view)) if (f.i % 7 === 0) memo.set(f.i * 2 + (f.fromOn ? 0 : 1), 0);
      for (const m of [new Map(), memo]) {
        const want = sortedKeepers(fs, m, left, right, every / 4, 3).out;
        const got = chipKeepers(g, fs.cam, probe.view, { left, right, bucketW: every / 4, keep: 3, centre: fs.centre, memory: m });
        const key = (p) => p.key + ':' + p.tier + ':' + p.score + ':' + p.fx;
        expect(got.map(key).sort(), name + ' ' + zoom + 'x, memory of ' + m.size).toEqual(want.map(key).sort());
        expect(got.length, 'keepers').toBeGreaterThan(10);
        if (m.size) expect(got.length).toBeGreaterThan(probe.out.length);
      }
    });
  }

  it('panning at 6x: a frame costs about what one labelFeed walk does, not a sort of every foot', () => {
    // a context that draws nothing, so the overlay's own work is what is timed
    const nop = () => {};
    const ctx = Object.assign(Object.create(null), { font: '10px serif', letterSpacing: '0px', globalAlpha: 1, canvas: null,
      save: nop, restore: nop, clearRect: nop, fillText: nop, strokeText: nop, fillRect: nop, beginPath: nop, closePath: nop,
      moveTo: nop, lineTo: nop, arc: nop, arcTo: nop, rect: nop, fill: nop, stroke: nop,
      measureText(t) { return { width: String(t).length * 7 }; }, createLinearGradient() { return { addColorStop: nop }; } });
    for (const name of ['pc', 'phone']) {
      const ppv = geo.fitPPV({ total: g.total }, FRAMES[name].W) * 6;
      const frames = [];
      for (let k = 0; k < 40; k++) frames.push(frameAt(name, 6, ISA53_6 + (k * 3) / ppv));   // 3 device px a frame
      const view = (fs) => ({ width: fs.v.W, base: fs.view.base, squash: fs.view.squash, density: 'famous', inset: fs.inset });
      for (const fs of frames.slice(0, 8)) { paintCanonOverlay(ctx, fs); labelFeed(g, fs.cam, view(fs)); }
      const tp = [], tf = [];
      for (const fs of frames) {
        let t0 = performance.now();
        paintCanonOverlay(ctx, fs);
        tp.push(performance.now() - t0);
        t0 = performance.now();
        labelFeed(g, fs.cam, view(fs));
        tf.push(performance.now() - t0);
      }
      const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
      // measured in node: the sorting pass 5.4 ms a frame against a 0.75 ms walk (7x); one pass about 1 ms (1.3x)
      expect(med(tp), name + ': ' + med(tp).toFixed(2) + ' ms a frame against a ' + med(tf).toFixed(2) + ' ms walk').toBeLessThan(3.5 * med(tf));
    }
  });
});

/* w4 device check (d06, d07): up in the sky at 30-40x the live readout "~1,861 verses" was filled in
   the distance ramp's colour at .8, its only separation a thin halo, and blended into the threads
   of that same colour behind it. It reads in the chrome's own ink now; the ramp keeps its tick. */
describe('the sky\'s live altitude readout', () => {
  it('reads in the chrome\'s ink over its halo, not in the ramp\'s colour of the threads behind it', () => {
    for (const name of ['pc', 'phone']) {
      const fs = frameAt(name, 30, ISA53_6);
      fs.cam.y = 0.35 * fs.view.base;
      const rec = recorder();
      const out = paintCanonOverlay(rec.ctx, fs);
      expect(out.altitudeSpan, name + ': a span at the frame\'s middle row').toBeGreaterThan(0);
      const read = rec.texts().filter((c) => /^~[\d,]+ verses$/.test(c.t));
      expect(read.length, name + ': one readout').toBe(1);
      expect(read[0].fill, name).toBe(css('textBody', 0.92));
    }
  });
});

/* THE VERSE ZOOM (Corbin 2026-10-21: "zoom way, way, way in. All the way to a single linked verse").
   Past the tap rule the camera goes on to one verse 0.8 of the frame (geometry.deepZoomFor); there
   each link leaves from its own foot across the verse's cell, the comb writes every far end along its
   leg as a tap target for that thread, and the verse's own words stand in the band. */
describe('the verse zoom: one verse fills the frame, every link its own labelled leg', () => {
  const JOHN3_16 = verseOf('john', 3, 16);
  const deep = (name) => geo.deepZoomFor(g.total, FRAMES[name].W / FRAMES[name].DPR);
  const paintDeep = (name, verse, extra = {}) => {
    const fs = frameAt(name, deep(name), verse, extra);
    const rec = recorder();
    rec.ctx.translate = () => {}; rec.ctx.rotate = () => {}; rec.ctx.clip = () => {};
    const out = paintCanonOverlay(rec.ctx, fs);
    fs.hits = out.hits;
    return { fs, rec, out };
  };
  const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

  for (const name of ['pc', 'phone']) {
    it(`${name}: at one verse the comb labels John 3:16's links, no two tags overlap, and a tag taps its own thread`, () => {
      const { fs, out } = paintDeep(name, JOHN3_16 + 0.5);
      const ppvCss = fs.cam.ppv / FRAMES[name].DPR;
      expect(ppvCss, 'the verse fills 0.8 of the frame').toBeCloseTo(0.8 * FRAMES[name].W / FRAMES[name].DPR, 6);
      const threads = out.hits.filter((h) => h.hit && h.hit.kind === 'thread');
      expect(threads.length, 'the comb writes far ends along the legs').toBeGreaterThan(3);
      for (const t of threads) {
        const i = t.hit.index;
        expect(i >= 0 && i < g.count, 'a tag names a real thread').toBe(true);
        // the verse fills 0.8 of the frame, so its neighbours show a tenth each at the edges
        const near = (v) => Math.abs(v - JOHN3_16) <= 1;
        expect(near(g.from[i]) || near(g.to[i]), 'a tag on screen belongs to a verse on screen').toBe(true);
        // s25.2: a finger's target each way, not a line of type tall
        const dpr = FRAMES[name].DPR;
        expect((t.x1 - t.x0) / dpr, 'tap target width').toBeGreaterThanOrEqual(TAP_MIN - 1e-6);
        expect((t.y1 - t.y0) / dpr, 'tap target height').toBeGreaterThanOrEqual(TAP_MIN - 1e-6);
      }
      for (let a = 0; a < threads.length; a++) {
        for (let b = a + 1; b < threads.length; b++) {
          expect(overlap(threads[a].core, threads[b].core), `tags ${a} and ${b} overlap`).toBe(false);
        }
      }
      const t = threads[0];
      const hit = hitOverlay(fs, (t.core.x0 + t.core.x1) / 2 / FRAMES[name].DPR, (t.core.y0 + t.core.y1) / 2 / FRAMES[name].DPR);
      expect(hit && hit.kind, 'a tap on a tag reaches its thread').toBe('thread');
      expect(hit.index).toBe(t.hit.index);
    });
  }

  it("the verse's own words stand in the band at one verse", () => {
    const words = 'For God so loved the world that He gave His only begotten Son';
    const { rec } = paintDeep('pc', JOHN3_16 + 0.5, {});
    const withText = (() => {
      const fs = frameAt('pc', deep('pc'), JOHN3_16 + 0.5);
      fs.textOf = (v) => (v === JOHN3_16 ? words : '');
      const r = recorder(); r.ctx.translate = () => {}; r.ctx.rotate = () => {}; r.ctx.clip = () => {};
      paintCanonOverlay(r.ctx, fs);
      return r;
    })();
    const drawn = withText.texts().map((c) => c.t).join(' ');
    expect(drawn).toContain('loved');
    expect(rec.texts().map((c) => c.t).join(' '), 'no text source, no words').not.toContain('loved');
  });

  // 12-22: on a phone on its side the bottom buttons left the words 14 px and cut their one line in half
  it("a phone: the verses' words stand whole above the corner buttons, and so do the numerals before them", () => {
    const words = 'For God so loved the world that He gave His only begotten Son, that whoever believes in Him should not perish but have everlasting life.';
    const { canvas, zones } = chromeRoot('phone', { whole: true });
    const s = FRAMES.phone.DPR, top = Math.min(...zones.map((z) => z.y0));
    const at = (ppvCss) => {
      const fs = frameAt('phone', ppvCss * s / geo.fitPPV({ total: g.total }, FRAMES.phone.W), JOHN3_16 + 0.5);
      fs.textOf = (v) => (v === JOHN3_16 ? words : '');
      const r = recorder(canvas); r.ctx.translate = () => {}; r.ctx.rotate = () => {}; r.ctx.clip = () => {};
      paintCanonOverlay(r.ctx, fs);
      return r.texts().filter((c) => c.y > fs.view.base);
    };
    const plate = at(deep('phone') * geo.fitPPV({ total: g.total }, FRAMES.phone.W) / s);
    expect(plate.map((c) => c.t).join(' '), 'to its last word').toContain('everlasting life.');
    for (const c of plate) expect(c.y + 0.25 * fontPxOf(c.font), '"' + c.t + '"').toBeLessThanOrEqual(top);
    const nums = at(24).filter((c) => /^\d+$/.test(c.t));
    expect(nums.map((c) => c.t), 'the numerals of the verses either side').toEqual(expect.arrayContaining(['15', '16', '17']));
    for (const c of nums) expect(c.y, 'numeral ' + c.t).toBeLessThanOrEqual(top);
  });

  // s25.6: the plates' layouts were keyed on the text's length, so another translation's verse of
  // the same length drew the first one's lines
  it('a verse of the same length in other words draws its own words', () => {
    const one = 'For God so loved the world that He gave His only begotten Son';
    const two = one.replace('loved', 'cared');
    const paintWith = (words) => {
      const fs = frameAt('pc', deep('pc'), JOHN3_16 + 0.5);
      fs.textOf = (v) => (v === JOHN3_16 ? words : '');
      const r = recorder(); r.ctx.translate = () => {}; r.ctx.rotate = () => {}; r.ctx.clip = () => {};
      paintCanonOverlay(r.ctx, fs);
      return r.texts().map((c) => c.t).join(' ');
    };
    expect(two.length).toBe(one.length);
    expect(paintWith(one)).toContain('loved');
    const drawn = paintWith(two);
    expect(drawn).toContain('cared');
    expect(drawn).not.toContain('loved');
  });
});

/* w5 minor (s08 phone): the count in a phone's one-row header sat where the top scrim had fallen to
   .36, so a lit gold bundle read through it. On a compact frame the dark end now holds to the
   header's bottom (the inset) before it fades; PC keeps its ramp. */
describe("the top scrim holds under a phone's header", () => {
  const stopsOf = (name) => {
    const fs = frameAt(name, 40, ISA53_6);
    const rec = recorder();
    const grads = [];
    rec.ctx.createLinearGradient = (x0, y0, x1, y1) => {
      const gr = { y1, stops: [], addColorStop(o, c) { this.stops.push([o, c]); } };
      grads.push(gr); return gr;
    };
    rec.ctx.translate = () => {}; rec.ctx.rotate = () => {}; rec.ctx.clip = () => {};
    paintCanonOverlay(rec.ctx, fs);
    // the scrim is the gradient that starts at the scrim's own dark end
    const g0 = grads.find((g) => g.stops.length && g.stops[0][1] === css('scrim'));
    return { fs, g0 };
  };
  const alphaOf = (c) => parseFloat(/,([\d.]+)\)$/.exec(c)[1]);
  it('phone: at the header\'s bottom the scrim is still at 0.9 of its dark end', () => {
    const { fs, g0 } = stopsOf('phone');
    expect(g0, 'the scrim was drawn').toBeTruthy();
    const hold = g0.stops[1];
    expect(hold[0] * g0.y1).toBeCloseTo(fs.inset, 6);
    expect(alphaOf(hold[1])).toBeCloseTo(0.65 * 0.9, 3);
  });
  it('pc: the ramp is as it was', () => {
    const { g0 } = stopsOf('pc');
    expect(g0.stops[1][0]).toBe(0.55);
    expect(alphaOf(g0.stops[1][1])).toBeCloseTo(0.65 * 0.6, 3);
  });
});

/* night review 11-01 #2: the comb placed before the chips and the leg labels and took their room
   (and a 44 px tap) at full strength from 72 px a verse, though it drew at quiet * combT, a sixtieth
   of its ink at 75 px. The labels at full ink went and near-invisible tags stood in for them: a dip,
   not a cross-fade. Now the stronger side places first and the fainter names only what is left. */
describe('the comb hands over from the chips as a cross-fade, not a dip', () => {
  const JOHN3_16 = verseOf('john', 3, 16) + 0.5;
  const at = (name, ppvCss) => {
    const zoom = (ppvCss * FRAMES[name].DPR) / geo.fitPPV({ total: g.total }, FRAMES[name].W);
    const fs = frameAt(name, zoom, JOHN3_16);
    const rec = recorder(); rec.ctx.translate = () => {}; rec.ctx.rotate = () => {}; rec.ctx.clip = () => {};
    const out = paintCanonOverlay(rec.ctx, fs);
    return {
      inked: rec.texts().filter((c) => c.alpha > 0.3).length,
      threads: out.hits.filter((h) => h.hit && h.hit.kind === 'thread').length,
    };
  };
  for (const name of ['pc', 'phone']) {
    it(`${name}: labels at ink hold through the hand-over, and a faint tag takes no tap`, () => {
      const before = at(name, COMB_FROM - 2);
      expect(before.inked, 'labels at ink before the comb').toBeGreaterThan(10);
      // combT (smoothstep COMB_FROM..COMB_FULL) is under COMB_LEAD below the band's midpoint
      const mid = (COMB_FROM + COMB_FULL) / 2;
      for (let ppv = COMB_FROM + 2; ppv < COMB_FULL; ppv += 4) {
        const now = at(name, ppv);
        expect(now.inked, `${ppv} px a verse: labels at ink`).toBeGreaterThanOrEqual(0.8 * before.inked);
        if (ppv < mid - 1) expect(now.threads, `${ppv} px a verse: a faint tag is not a tap target`).toBe(0);
        if (ppv > mid + 1) expect(now.threads, `${ppv} px a verse: the comb's tags are its threads' taps`).toBeGreaterThan(3);
      }
      expect(COMB_LEAD).toBe(0.5);
    });
  }
});
