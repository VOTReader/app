/* The Volumes rail's names keep their distance (sw-chrome-r3, item 5).
   ─────────────────────────────────────────────────────────────────────────
   Design & Perf's 1920-wide captures (2026-09-11): the short collections at the right end of
   the top rail — TIMOTHY, HOLY DAYS, MTAM, LAMB, FLOCK — print into one another. The loop in
   drawPersonalWeb placed a name that fits its band on row 0 and flipped a name up to twice
   its band between rows (`row = 1 - row`), tracking nothing about where the previous name on
   a row ENDED. MEASURED in headless Chrome with the vendored Cinzel (tools: measure-rail-labels,
   tree ed29295a, 30 zoom/pan reads per frame): at 1920 x 1080 @1 HOLY DAYS and MTAM sit 3 px
   apart on one row ("HOLY DAYSMTAM"); at the phone's landscape frame (952 CSS px wide, DPR 2)
   the worst same-row gap is 18 device px — no violation there today. The law both rails now
   share (placeRailLabels): two rows, prefer the top, a neighbour on the same row keeps a
   5 CSS px gap (the scripture rail's own pad), a name that fits on neither row is not printed
   and its tick stays.

   The rail here is the REAL chain in reading order with the real item counts (803 nodes:
   Vol I 30 … Holy Days 16, then the seven studies), so the band edges match the app's at
   the same width; the fake context returns the widths Chrome measured for Cinzel 600 at 11 px
   (scaled by the font size the loop sets, so DPR 2 reads in device px as the loop does). */
import { describe, it, expect } from 'vitest';
import { buildVotRail } from '../../utils/scripture-web/personal-graph.js';
import { placeRailLabels } from '../../utils/scripture-web/rail-labels.js';
import * as RR from './rail-renderer.js';
import { hitOverlay } from './overlay-renderer.js';

const { drawPersonalWeb, railFrame, pickShelf } = RR;

if (typeof globalThis.Path2D === 'undefined') {
  /** @type {any} */ (globalThis).Path2D = class Path2D { moveTo() {} lineTo() {} arc() {} };
}

// READING_CHAIN order, then BIBLE_STUDIES order; counts as the corpus ships them (2026-09-11).
// Each as personal-build.js gives it to the rail: its short name, the shorter forms its family steps
// down through, the family, and the one name a family may take over all its bands
/** @type {Array<{volKey:string, short:string, n:number, less?:string[], group:string, join?:string}>} */
const CHAIN = [
  ...[['one', 'I', 30], ['two', 'II', 29], ['three', 'III', 30], ['four', 'IV', 29], ['five', 'V', 29], ['six', 'VI', 31], ['seven', 'VII', 67]]
    .map(([volKey, r, n]) => ({ volKey: String(volKey), short: 'Vol ' + r, n: +n, less: [String(r)], group: 'vol' })),
  { volKey: 'rebuke', short: 'Rebuke', n: 31, group: 'rebuke' },
  { volKey: 'wtlb1', short: 'Words to Live By I', n: 150, less: ['Words I', 'I'], group: 'wtlb' },
  { volKey: 'wtlb2', short: 'Words to Live By II', n: 203, less: ['Words II', 'II'], group: 'wtlb' },
  { volKey: 'blessed', short: 'Blessed', n: 9, group: 'blessed' },
  { volKey: 'flock', short: 'Flock', n: 62, group: 'flock' },
  { volKey: 'timothy', short: 'Timothy', n: 15, group: 'timothy' },
  { volKey: 'holydays', short: 'Holy Days', n: 16, group: 'holydays' },
  ...[['more-than-a-man', 'More Than a Man', 31], ['odds-chart', 'Odds Chart', 1], ['lamb-of-god', 'Lamb of God', 16], ['state-of-the-dead', 'State of the Dead', 5],
    ['grace-and-the-law', 'Grace and the Law', 7], ['trinity-exposed', 'Trinity Exposed', 6], ['purity', 'Purity', 6]]
    .map(([id, short, n]) => ({ volKey: 'study-' + id, short: String(short), n: +n, group: 'studies', join: 'Bible Studies' })),
];
const rail = buildVotRail(CHAIN.map(({ n, ...c }) => Object.assign({ label: c.short, items: Array.from({ length: n }, (_, i) => ({ id: c.volKey + '-' + i, title: c.short + ' ' + i })) }, c)));
const STUDIES = 'BIBLE STUDIES', FIRST_STUDY = 14;
/** The forms a collection may be named by on the rail, longest first. */
const formsOf = (i) => [CHAIN[i].short, ...(CHAIN[i].less || [])].map((t) => t.toUpperCase());
/** The names a drawn rail puts in order, one per collection: a joined name stands for each of the studies. */
const readAll = (names) => {
  const t = names.map((l) => l.text), at = t.indexOf(STUDIES);
  return at < 0 ? t : t.slice(0, at).concat(CHAIN.slice(FIRST_STUDY).map(() => STUDIES), t.slice(at + 1));
};
expect(rail.total).toBe(803);

// The web's face (Source Serif 4 500, sw-ink FONT) at 11 px with no tracking, measureText().width in
// CSS px, Chrome headless (2026-12-22); the fake adds the tracking the loop sets per glyph, as
// Chrome's letterSpacing does.
const WIDTH_11 = {
  'VOL I': 28.76, 'VOL II': 32.96, 'VOL III': 37.16, 'VOL IV': 36.55, 'VOL V': 32.34, 'VOL VI': 36.55, 'VOL VII': 40.75,
  'I': 4.2, 'II': 8.4, 'III': 12.61, 'IV': 11.99, 'V': 7.79, 'VI': 11.99, 'VII': 16.19,
  'REBUKE': 44.71, 'BLESSED': 47.74, 'FLOCK': 36.64, 'TIMOTHY': 52.6, 'HOLY DAYS': 59.37,
  'WORDS TO LIVE BY I': 109.84, 'WORDS TO LIVE BY II': 114.04, 'WORDS I': 47.38, 'WORDS II': 51.58,
  'MORE THAN A MAN': 106.79, 'ODDS CHART': 70.87, 'LAMB OF GOD': 75.98, 'STATE OF THE DEAD': 109.05, 'GRACE AND THE LAW': 117.04,
  'TRINITY EXPOSED': 98.98, 'PURITY': 41.17, 'BIBLE STUDIES': 80.61,
};
const VERSES = 31102;

/** A recording 2D context: the labels drawn (text, centre x, baseline y, measured width) and
 *  the ticks (moveTo at the tick's top). @returns {any} */
function recordingCtx() {
  const labels = [], ticks = [];
  const state = { font: '500 11px serif', textAlign: 'center', letterSpacing: '0px' };
  const fontPx = () => { const m = /(\d+(?:\.\d+)?)px/.exec(state.font); return m ? parseFloat(m[1]) : 11; };
  const width = (text) => {
    const base = WIDTH_11[text] != null ? WIDTH_11[text] : text.length * 0.62 * 11;   // unmeasured names: 0.62 em per glyph
    return base * (fontPx() / 11) + text.length * (parseFloat(state.letterSpacing) || 0);
  };
  const noop = () => {};
  return {
    labels, ticks,
    get font() { return state.font; }, set font(v) { state.font = v; },
    get textAlign() { return state.textAlign; }, set textAlign(v) { state.textAlign = v; },
    get letterSpacing() { return state.letterSpacing; }, set letterSpacing(v) { state.letterSpacing = v; },
    lineWidth: 0, strokeStyle: '', fillStyle: '', textBaseline: '', lineCap: '', lineJoin: '', globalAlpha: 1,
    beginPath: noop, lineTo: noop, arc: noop, stroke: noop, fill: noop, clearRect: noop, save: noop, restore: noop,
    moveTo(x, y) { ticks.push({ x, y }); },
    measureText: (text) => ({ width: width(String(text)) }),
    fillText(text, x, y) { const w = width(String(text)); labels.push({ text: String(text), x, y, w, size: fontPx(), left: x - w / 2, right: x + w / 2 }); },
    strokeText() {},   // the names' knockout (drawRailNames): not a label
  };
}

function frame(widthCss, DPR, heightCss = 600) {
  const W = widthCss * DPR, H = heightCss * DPR;
  return {
    W, H, DPR,
    opts: {
      width: W, height: H, H, DPR, base: H - Math.min(80, heightCss / 4) * DPR, votRail: rail, verseTotal: VERSES,
      verseX: (verse) => (verse / VERSES) * W,                     // the fit camera: the canon spans the frame
      chrome: { bg: '#000000', fsRuler: 10 }, showUnderlay: false, hoverIndex: -1, focusIndex: -1,
    },
  };
}

/** Same-row gaps between neighbouring names, smallest first. */
function sameRowGaps(labels) {
  const gaps = [];
  for (const y of [...new Set(labels.map((l) => l.y))]) {
    const row = labels.filter((l) => l.y === y).sort((a, b) => a.left - b.left);
    for (let i = 1; i < row.length; i++) gaps.push({ y, a: row[i - 1].text, b: row[i].text, gap: row[i].left - row[i - 1].right });
  }
  return gaps.sort((a, b) => a.gap - b.gap);
}

const topRailLabels = (ctx, f) => {
  const rails = railFrame({ H: f.H, DPR: f.DPR }, f.opts.base);
  // the Volumes rail's names sit above the top rail line (the PC's overline names the rail, not a collection)
  return ctx.labels.filter((l) => l.y < rails.topY && l.text !== 'THE VOLUMES OF TRUTH');
};

describe('the Volumes rail keeps its names apart (one placement law for both rails)', () => {
  /* w4 fix pass (review, major 1): a reader must tell the gap between two names from the gap
     inside one. Tracked caps put about 0.4 em between the words of one name ("HOLY DAYS",
     "VOL IV"); the pad between names was 5 px, the same, so on a PC "TIMOTHY HOLY DAYS MTAM"
     read as one string and on the phone "VOL I VOL II VOL III VOL IV" as one line. The law
     now keeps 0.9 em at least (a name's box ends after its own tracking). */
  const GAP_EM = 0.9;
  // w4 review (major 3): at 732 x 360 a name wider than twice its slot was dropped (HOLY DAYS),
  // and a portrait phone (426 x 952) took the PC's 13 px type by its height and lost most
  // names; the frames below run from the PC down to a 360 px portrait phone
  const FRAMES = /** @type {Array<[number, number, number]>} */ ([
    [1920, 1080, 1], [1600, 900, 1], [952, 600, 2], [891, 411, 2.6], [800, 360, 2], [732, 360, 2], [640, 360, 2],
    [1024, 768, 1], [768, 1024, 2], [426, 952, 2], [412, 915, 2.6], [360, 780, 3],
  ]);
  for (const [wCss, hCss, dpr] of FRAMES) {
    // an upright phone's rail (the app lays the web on its side there) has no room for one of the words
    const most = wCss < 640 ? CHAIN.length - 1 : CHAIN.length;
    it(`${wCss} x ${hCss} @${dpr}: ${most === CHAIN.length ? 'every collection' : 'all but one collection'} named, and no two names on one row nearer than ${GAP_EM} em`, () => {
      const f = frame(wCss, dpr, hCss);
      const ctx = recordingCtx();
      drawPersonalWeb(ctx, null, null, f.opts);
      const names = topRailLabels(ctx, f);
      // the precondition: the rail is populated the way the app populates it, so an empty
      // rail cannot pass the distance law for free
      const all = readAll(names);
      expect(all.length, 'names drawn: ' + names.map((l) => l.text).join(',')).toBeGreaterThanOrEqual(most);
      const gaps = sameRowGaps(names);
      const size = names[0].size;
      expect(gaps[0].gap, `closest pair ${gaps[0].a}|${gaps[0].b} at y${gaps[0].y}`).toBeGreaterThanOrEqual(GAP_EM * size - 1e-6);
      // each by one of its own forms (or the studies' one name), in rail order, inside the screen
      let i = -1;
      for (const t of all.filter((x) => x !== STUDIES)) {
        const was = i;
        do i++; while (i < CHAIN.length && !formsOf(i).includes(t));
        expect(i, `${t} after ${was}`).toBeLessThan(CHAIN.length);
      }
      for (const l of names) {
        expect(l.left, l.text).toBeGreaterThanOrEqual(0);
        expect(l.right, l.text).toBeLessThanOrEqual(f.W);
      }
      // a numbered family reads as one: each with its word, or the first with it and the rest numerals
      const vols = all.slice(0, 7), words = all.slice(8, 10);
      expect(vols[0]).toBe('VOL I');
      expect(new Set(vols.slice(1).map((t) => t.startsWith('VOL '))).size, vols.join(',')).toBe(1);
      expect(words.join(' '), 'never a bare numeral first').toMatch(/^WORDS .*I (WORDS .*)?II$/);
    });
  }

  // a name moved over by its neighbour stood partly over the next band, and the press followed the band:
  // the right half of HOLY DAYS opened More Than a Man
  for (const [wCss, hCss, dpr] of /** @type {Array<[number, number, number]>} */ ([[1280, 800, 1], [844, 390, 3], [426, 952, 2]])) {
    it(`${wCss} x ${hCss}: a press anywhere on a name opens what it names`, () => {
      const f = frame(wCss, dpr, hCss), ctx = recordingCtx(), hits = [];
      drawPersonalWeb(ctx, null, null, Object.assign(f.opts, { hits }));
      const names = topRailLabels(ctx, f).filter((l) => l.text !== STUDIES);
      expect(names.length).toBeGreaterThan(9);
      let i = -1;
      for (const l of names) {
        do i++; while (!formsOf(i).includes(l.text));
        for (const x of [l.left + dpr, l.x, l.right - dpr]) {
          const named = hitOverlay(/** @type {any} */ ({ v: { DPR: dpr }, hits }), x / dpr, (l.y - 4 * dpr) / dpr);
          expect(pickShelf({ chapters: [] }, null, f.opts, x, l.y - 4 * dpr, 40, named), `${l.text} at ${Math.round(x)}`).toEqual({ kind: 'shelf', segment: i });
        }
      }
    });
  }

  it('a frame narrower than a PC names the rail in the phone\'s 11 px type whatever its height, three rows under the overline (w4 review: 426 x 952 took the PC\'s 13 px)', () => {
    for (const [wCss, hCss, dpr] of /** @type {Array<[number, number, number]>} */ ([[426, 952, 2], [360, 780, 3]])) {
      const f = frame(wCss, dpr, hCss);
      const ctx = recordingCtx();
      drawPersonalWeb(ctx, null, null, f.opts);
      const names = topRailLabels(ctx, f);
      expect(readAll(names).length).toBeGreaterThanOrEqual(CHAIN.length - 1);
      for (const l of names) expect(l.size, l.text).toBeCloseTo(11 * dpr, 6);
      const rails = railFrame({ H: f.H, DPR: f.DPR }, f.opts.base);
      const ys = [...new Set(names.map((l) => l.y))].sort((p, q) => q - p);
      expect(ys.length).toBeLessThanOrEqual(3);
      // the lowest row clears a reader's pin (its 5.5 px ring and 1 px stroke)
      expect(rails.topY - ys[0]).toBeGreaterThanOrEqual(6.5 * dpr);
      // the overline still names the rail, its baseline a clear 5 px over the top row's caps (0.7 em)
      const over = ctx.labels.find((l) => l.text === 'THE VOLUMES OF TRUTH');
      expect(over).toBeTruthy();
      expect(ys[ys.length - 1] - 0.7 * 11 * dpr - over.y).toBeGreaterThanOrEqual(5 * dpr - 1e-6);
    }
    // a PC keeps its 13 px, on its one row (w5: a second row is for a frame one row cannot name)
    const pc = frame(1600, 1, 900);
    const ctx = recordingCtx();
    drawPersonalWeb(ctx, null, null, pc.opts);
    const names = topRailLabels(ctx, pc);
    for (const l of names) expect(l.size).toBe(13);
    expect(new Set(names.map((l) => l.y)).size).toBe(1);
  });

  /* w4 readdown item 3: HOLY DAYS stood raised on a second row over its neighbours, where r2-05
     names the rail on one row. A PC: one row, every collection by its short name over its own slot,
     the seven studies by the one name they share until a zoom gives each its own room. */
  it('a PC names every collection on one row, in words, each over its own slot', () => {
    for (const [wCss, hCss] of [[1920, 1080], [1600, 900]]) {
      const f = frame(wCss, 1, hCss);
      const ctx = recordingCtx();
      drawPersonalWeb(ctx, null, null, f.opts);
      const names = topRailLabels(ctx, f), all = readAll(names);
      const tag = wCss + ': ' + names.map((l) => l.text).join(' ');
      expect(all.length, tag).toBe(CHAIN.length);
      expect(new Set(names.map((l) => l.y)).size, tag).toBe(1);
      const slot = f.W / CHAIN.length;
      CHAIN.slice(0, FIRST_STUDY).forEach((c, i) => {
        if (c.group !== 'wtlb') expect(names[i].text, tag).toBe(c.short.toUpperCase());
        expect(Math.abs(names[i].x - (i + 0.5) * slot), names[i].text).toBeLessThanOrEqual(slot / 2 + 1e-6);
      });
    }
  });

  it('12-22: a phone on its side names them in words, on two rows where one has no room, the studies by one name until a zoom', () => {
    for (const [wCss, hCss, dpr] of [[915, 412, 2.625], [891, 411, 2.6], [780, 360, 3]]) {
      const f = frame(wCss, dpr, hCss);
      const at = (k) => {
        const ctx = recordingCtx(), span = rail.span || rail.total;
        // from the right end: the studies are in the view
        drawPersonalWeb(ctx, null, null, Object.assign({}, f.opts, { votX: (u) => f.W - (span - u) / span * f.W * k }));
        return topRailLabels(ctx, f);
      };
      const fit = at(1).map((l) => l.text);
      expect(fit, wCss + ': ' + fit.join(' ')).toEqual(expect.arrayContaining(['VOL I', 'REBUKE', 'BLESSED', 'FLOCK', 'TIMOTHY', 'HOLY DAYS', STUDIES]));
      expect(new Set(at(1).map((l) => l.y)).size).toBeLessThanOrEqual(2);
      const near = at(4).map((l) => l.text);
      expect(near, wCss + ' zoomed: ' + near.join(' ')).toEqual(expect.arrayContaining(['LAMB OF GOD', 'STATE OF THE DEAD', 'GRACE AND THE LAW', 'TRINITY EXPOSED', 'PURITY']));
      expect(near).not.toContain(STUDIES);
    }
  });

  it('every name stands inside the view, centred on what it holds of its band, and a band its edge cuts keeps its form or goes unnamed', () => {
    // 1.33x, from the left end: the right quarter of the rail is off the view
    for (const [wCss, hCss, dpr] of /** @type {Array<[number, number, number]>} */ ([[1200, 900, 1], [591, 411, 2.6]])) {
      const f = frame(wCss, dpr, hCss);
      const span = rail.span || rail.total, k = 4 / 3;
      const ctx = recordingCtx();
      drawPersonalWeb(ctx, null, null, Object.assign({}, f.opts, { votX: (u) => (u / span) * f.W * k }));
      const names = topRailLabels(ctx, f);
      expect(names.length).toBeGreaterThan(5);
      for (const l of names) expect(l.right, `${wCss}: ${l.text}`).toBeLessThanOrEqual(f.W + 1e-6);
      // the bands wholly past the edge go unnamed; every band wholly in view is named. The band the
      // edge cuts is named by a form of its own or not at all
      const slot = (f.W * k) / CHAIN.length;
      const all = names.map((l) => l.text).join(',');
      const at = (i) => names.find((l) => formsOf(i).includes(l.text));
      CHAIN.forEach((_, i) => {
        if (i * slot >= f.W) expect(at(i), `${all}: ${CHAIN[i].short} is past the edge`).toBeUndefined();
        else if ((i + 1) * slot <= f.W && i < FIRST_STUDY) expect(at(i), `${all}: ${CHAIN[i].short} is whole`).toBeTruthy();
      });
    }
  });

  /* w4 fix round 2 (review, major): panning a zoomed Volumes rail flipped a whole family between
     its names and its nav badges ("VOL III | VOL IV | VOL V" to "V3 | V4 | V5 | V6 | V7" and
     back) because a band cut to a sliver by the view's edge failed the room test and
     stepped its family down, and at a docked panel's edge TIMOTHY read "LT". A cut band never
     steps its family: it takes its family's form, or none, and its name comes back as the band
     comes on screen. */
  const ZOOM = 5, STEPS = 40;
  const formAt = new Map();
  CHAIN.forEach((_, i) => formsOf(i).forEach((t, k) => { if (!formAt.has(t)) formAt.set(t, { i, k }); }));
  /** The names of one frame, keyed to their collection and form (0 the name, 1 the badge). */
  const read = (f, extra) => {
    const ctx = recordingCtx();
    drawPersonalWeb(ctx, null, null, Object.assign({}, f.opts, extra));
    return topRailLabels(ctx, f).map((l) => Object.assign({ text: l.text }, formAt.get(l.text)));
  };
  for (const [wCss, hCss, dpr] of /** @type {Array<[number, number, number]>} */ ([
    [1600, 900, 1], [891, 411, 2.6], [732, 360, 2], [1200, 900, 1], [591, 411, 2.6],
  ])) {
    it(`${wCss} x ${hCss} @${dpr}: panning a ${ZOOM}x Volumes rail never flips a family between its names and its numerals`, () => {
      const f = frame(wCss, dpr, hCss);
      const span = rail.span || rail.total;
      const slot = (f.W * ZOOM) / CHAIN.length;
      // the precondition: at 5x every slot is wider than any name in any form, so a band wholly
      // on screen never lacks room and its family has no reason to step down
      expect(slot).toBeGreaterThan(70 * dpr * 2);
      let prev = null;
      for (let s = 0; s < STEPS; s++) {
        const off = (s / (STEPS - 1)) * (ZOOM - 1) * f.W;
        const votX = (u) => (u / span) * f.W * ZOOM - off;
        const names = read(f, { votX });
        const where = `step ${s}: ` + names.map((n) => n.text).join(' | ');
        for (const n of names) expect(n.k, where).toBe(0);
        // every band wholly in view is named
        CHAIN.forEach((_, i) => {
          const x0 = i * slot - off, x1 = (i + 1) * slot - off;
          if (x0 >= 0 && x1 <= f.W) expect(names.some((n) => n.i === i), `${where}: ${CHAIN[i].short} is whole and unnamed`).toBe(true);
        });
        // a family keeps its form from one step to the next
        const fam = new Map(names.map((n) => [CHAIN[n.i].group, n.k]));
        if (prev) for (const [g, k] of fam) if (prev.has(g)) expect(k, `${where}: ${g} changed form`).toBe(prev.get(g));
        prev = fam;
      }
    });
  }

  it('every visible collection keeps its tick whether or not its name was printed', () => {
    const f = frame(952, 2);
    const ctx = recordingCtx();
    drawPersonalWeb(ctx, null, null, f.opts);
    const rails = railFrame({ H: f.H, DPR: f.DPR }, f.opts.base);
    const tickTops = ctx.ticks.filter((t) => Math.abs(t.y - (rails.topY - 7 * f.DPR)) < 0.01);
    expect(tickTops.length).toBe(CHAIN.length);
  });
});

describe('placeRailLabels — the law itself', () => {
  it('a name that would touch the previous one on the top row takes the second; a third that fits neither is not placed', () => {
    const rows = placeRailLabels([{ left: 0, right: 40 }, { left: 42, right: 80 }, { left: 44, right: 70 }], 5);
    expect(rows).toEqual([0, 1, -1]);
  });
  it('far enough apart, everyone stays on the top row; exactly the pad is enough', () => {
    expect(placeRailLabels([{ left: 0, right: 40 }, { left: 45, right: 80 }, { left: 85, right: 90 }], 5)).toEqual([0, 0, 0]);
  });
  it('an empty or inverted box is skipped, not placed', () => {
    expect(placeRailLabels([{ left: 10, right: 10 }, { left: 20, right: 15 }, { left: 0, right: 5 }], 5)).toEqual([-1, -1, 0]);
  });
});
