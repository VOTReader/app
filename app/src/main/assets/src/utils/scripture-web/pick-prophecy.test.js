// @ts-nocheck
/* The prophecy class is pickable where it is drawn (GL item 4). Every
   g.prophecy pair is drawn, always, by the top pass on frame-set.prophecySet's
   feet; the picker walks the same table and the same curve law, so a finger on
   the drawn line finds the pair, the arcs it overlaps are flagged with it, and
   a pair that is no arc is a thread of its own (index -1). The oracle below
   puts the finger on the drawn curve as the top pass computes it. */
import { describe, it, expect } from 'vitest';
import { pickProphecy, pickThreads, pickArcs } from './pick.js';
import { prophecySet } from './frame-set.js';
import { fansOf } from './decode.js';
import * as geo from './geometry.js';
import { describeFound, connectionMeta } from './describe.js';

const W = 800, base = 260, ceil = 240;
const view = { width: W, height: 720, base, ceil, squash: geo.squashFactor(ceil, W), localize: 1, density: 'famous', rulerDepth: 40 };
const graph = () => ({
  total: 200, count: 3,
  from: new Uint16Array([10, 60, 120]), to: new Uint16Array([150, 70, 190]), votes: new Int16Array([30, 141, 8]),
  buckets: [{ off: 0, len: 3, off20: 3, off10: 3, segments: 8, chunks: [] }], chunkSize: 256,
  books: [{ id: 'alpha', title: 'Alpha', abbr: 'Alp', start: 0 }],
  chapters: [[0, 1, 0, 200]], chapterOfVerse: new Uint16Array(200), votEdges: [], votLinks: [],
  prophecy: [
    { a: 60, b: 70, studyId: 's', chapterId: 'c' },    // arc 1 joins these verses
    { a: 20, b: 180, studyId: 's', chapterId: 'c' },   // no arc
  ],
});
const cam = { x: 100, y: 0, ppv: 4, total: 200 };

/** A point on pair k's drawn curve (the top pass's feet and law), at the share u of its span. */
function onPair(g, k, u) {
  const ps = prophecySet(g);
  const x0 = geo.footX(cam, W, ps.from[k], ps.fanA[k]), x1 = geo.footX(cam, W, ps.to[k], ps.fanB[k]);
  const { A } = geo.arcShape((x1 - x0) / 2, view.squash);
  const tau = Math.acos(1 - 2 * u);
  const p = geo.arcPointAt(tau, x0, x1, A);
  return [p.x, base - p.h];
}

describe('pickProphecy: a pair is found on the curve the top pass draws', () => {
  it('ORACLE: a finger on the drawn line, anywhere along it, finds the pair within half a px', () => {
    const g = graph();
    for (const u of [0.05, 0.25, 0.5, 0.8]) {
      const [px, py] = onPair(g, 1, u);
      const hits = pickProphecy(g, cam, view, px, py, 14);
      expect(hits[0], `u ${u}`).toMatchObject({ prophecy: 1, index: -1, from: 20, to: 180, votes: 0 });
      expect(hits[0].distance).toBeLessThan(0.5);
    }
  });

  it('a pair that is an arc names it, with its votes; a point 20 px off the line finds nothing', () => {
    const g = graph();
    const [px, py] = onPair(g, 0, 0.5);
    expect(pickProphecy(g, cam, view, px, py, 14)[0]).toMatchObject({ prophecy: 0, index: 1, votes: 141 });
    const [qx, qy] = onPair(g, 1, 0.5);
    expect(pickProphecy(g, cam, view, qx, qy - 20, 14)).toEqual([]);
  });

  it('a pair given twice is found once, as the first of the two (one row, not two)', () => {
    const g = Object.assign(graph(), { prophecy: [...graph().prophecy, { a: 180, b: 20, studyId: 's2', chapterId: 'c2' }] });
    const [px, py] = onPair(g, 1, 0.5);
    const hits = pickProphecy(g, cam, view, px, py, 14);
    expect(hits.filter((h) => h.from === 20 && h.to === 180).map((h) => h.prophecy)).toEqual([1]);
    expect(pickThreads(g, cam, view, px, py, 14, 4).filter((h) => h.from === 20 && h.to === 180).length).toBe(1);
  });

  it('reads the camera\'s y: the drawn baseline stands cam.y lower', () => {
    const g = graph();
    const [px, py] = onPair(g, 1, 0.5);
    const up = Object.assign({}, cam, { y: 30 });
    expect(pickProphecy(g, up, view, px, py + 30, 3)[0]).toMatchObject({ prophecy: 1 });
  });
});

describe('pickThreads: the arcs, flagged when they are a pair, and the pairs that are no arc', () => {
  /* On the whole web hundreds of threads run under a fingertip, none of them to be told from the next; the gold line is the
     one the reader sees there and taps, and by distance alone it opened 1 time in 100. */
  it('in a crowd the gold line under the finger comes first; where the lines stand apart the nearest does', () => {
    const crowd = (n) => Object.assign(graph(), {
      count: n, from: new Uint16Array(n).fill(21), to: new Uint16Array(n).fill(180), votes: new Int16Array(n).fill(9),
      buckets: [{ off: 0, len: n, off20: n, off10: n, segments: 8, chunks: [] }],
    });
    const at = (n) => {
      const g = crowd(n), [px, py] = onPair(g, 1, 0.12);
      const near = pickArcs(g, cam, view, px, py + 2, 14, 8), gold = pickProphecy(g, cam, view, px, py + 2, 14)[0];
      return { near, gold, hits: pickThreads(g, cam, view, px, py + 2, 14, 8) };
    };
    const many = at(12), few = at(3);
    expect(many.near).toHaveLength(8);
    expect(many.near[7].distance, 'PRECONDITION: eight threads nearer than the gold one').toBeLessThan(many.gold.distance);
    expect(many.hits[0]).toMatchObject({ prophecy: 1, from: 20, to: 180 });
    expect(many.hits).toHaveLength(8);
    expect(many.hits[1].distance, 'then the nearest, as ever').toBe(many.near[0].distance);
    expect(few.hits.map((h) => h.prophecy)).toEqual([-1, -1, -1, 1]);
  });

  it('an arc that is a pair comes back once, flagged with it (not twice)', () => {
    const g = graph();
    const [px, py] = onPair(g, 0, 0.5);
    const hits = pickThreads(g, cam, view, px, py, 14, 4);
    const its = hits.filter((h) => h.index === 1);
    expect(its.length).toBe(1);
    expect(its[0].prophecy).toBe(0);
  });

  it('a pair that is no arc is a thread of its own (index -1); a plain arc carries prophecy -1', () => {
    const g = graph();
    const [px, py] = onPair(g, 1, 0.3);
    const hits = pickThreads(g, cam, view, px, py, 14, 4);
    expect(hits[0]).toMatchObject({ index: -1, prophecy: 1 });
    for (const h of pickArcs(g, cam, view, px, py, 14, 4)) {
      const t = hits.find((x) => x.index === h.index);
      if (t && h.index !== 1) expect(t.prophecy).toBe(-1);
    }
  });

  it('nearest first, and no more than asked', () => {
    const g = graph();
    const [px, py] = onPair(g, 1, 0.5);
    const hits = pickThreads(g, cam, view, px, py, 400, 2);
    expect(hits.length).toBeLessThanOrEqual(2);
    for (let i = 1; i < hits.length; i++) expect(hits[i].distance).toBeGreaterThanOrEqual(hits[i - 1].distance);
  });

  it('the ruler band is the ruler\'s: a camera looking up sinks a line through it, and the sunk part (scissored away) is not picked', () => {
    const g = graph();
    const up = Object.assign({}, cam, { y: 100 });
    const fans = fansOf(g);
    const x0 = geo.footX(up, W, g.from[0], fans.fanA[0]), x1 = geo.footX(up, W, g.to[0], fans.fanB[0]);
    const { A } = geo.arcShape((x1 - x0) / 2, view.squash);
    const p = geo.arcPointAt(Math.asin(50 / A), x0, x1, A);   // 50 px over the sunk baseline: 50 px under the ruler's top
    const py = base + up.y - p.h;
    expect(py).toBeGreaterThan(base + 14);
    expect(pickArcs(g, up, view, p.x, py, 14, 4).map((h) => h.index), 'CONTROL: the curve is there').toContain(0);
    expect(pickThreads(g, up, view, p.x, py, 14, 4)).toEqual([]);
    // above the ruler the same line is picked as ever
    const q = geo.arcPointAt(Math.PI / 2, x0, x1, A);
    expect(pickThreads(g, up, view, q.x, base + up.y - q.h, 14, 4).map((h) => h.index)).toContain(0);
  });

  it('a graph with no prophecy is pickArcs, each hit flagged -1', () => {
    const g = Object.assign(graph(), { prophecy: [] });
    const [px, py] = onPair(graph(), 0, 0.5);
    const plain = pickArcs(g, cam, view, px, py, 14, 4);
    const hits = pickThreads(g, cam, view, px, py, 14, 4);
    expect(hits.map((h) => h.index)).toEqual(plain.map((h) => h.index));
    expect(hits.every((h) => h.prophecy === -1)).toBe(true);
  });
});

describe('the words: a prophecy pair reads "Prophecy fulfilled" (the mockup\'s chosen panel)', () => {
  const ctx = (g) => ({ g, personal: null, cam, v: { W }, viewFor: () => view, density: 'famous' });
  it('an arc that is a pair: "Prophecy fulfilled" in the rows and the sheet', () => {
    const g = graph();
    const [px, py] = onPair(g, 0, 0.5);
    const hit = pickThreads(g, cam, view, px, py, 14, 4).find((h) => h.index === 1);
    const info = describeFound({ kind: 'arc', hit }, ctx(g));
    expect(info).toMatchObject({ prophecy: true, prophecyIndex: 0 });
    expect(connectionMeta(info)).toBe('Prophecy fulfilled');
  });

  it('a pair that is no arc reads the same', () => {
    const g = graph();
    const [px, py] = onPair(g, 1, 0.5);
    const info = describeFound({ kind: 'arc', hit: pickThreads(g, cam, view, px, py, 14, 4)[0] }, ctx(g));
    expect(info).toMatchObject({ kind: 'arc', index: -1, prophecy: true, prophecyIndex: 1 });
    expect(connectionMeta(info)).toBe('Prophecy fulfilled');
  });

  it('CONTROL: an ordinary arc keeps its words', () => {
    const g = graph();
    const info = describeFound({ kind: 'arc', hit: { index: 0, from: 10, to: 150, votes: 30 } }, ctx(g));
    expect(info).toMatchObject({ prophecy: false, prophecyIndex: -1 });
    // the votes are not said: a reader has no scale to read them on (12-23)
    expect(connectionMeta(info)).toBe('');
  });
});

/* A1 (w2 digest item 7): while a line is chosen the rest recede to the tap context and step back as
   targets too, so a tap beside the chosen line lands on empty sky and clears. The shader recedes the
   rest for a chosen prophecy pair as for an arc (web-renderer.js: `chosen` counts focusProphecy),
   and the top pass recedes the prophecy class but for the chosen and the pairs the chosen range
   keeps lit (frame-set.topSet); the targets follow the same law. */
describe('while a line is chosen, the receded threads and prophecy pairs are not targets (A1)', () => {
  /** A point on arc i as drawn (its feet by rank), at the share u of its span. */
  function onArc(g, i, u) {
    const { fanA, fanB } = fansOf(g);
    const x0 = geo.footX(cam, W, g.from[i], fanA[i]), x1 = geo.footX(cam, W, g.to[i], fanB[i]);
    const { A } = geo.arcShape((x1 - x0) / 2, view.squash);
    const p = geo.arcPointAt(Math.acos(1 - 2 * u), x0, x1, A);
    return [p.x, base - p.h];
  }
  const hitsAt = (g, v, [px, py]) => pickThreads(g, cam, v, px, py, 6, 8);

  it('CONTROL: with nothing chosen arc 0 and pair 1 are both targets', () => {
    const g = graph();
    expect(hitsAt(g, view, onArc(g, 0, 0.3)).some((h) => h.index === 0)).toBe(true);
    expect(hitsAt(g, view, onPair(g, 1, 0.7)).some((h) => h.prophecy === 1)).toBe(true);
  });

  it('a chosen prophecy pair: a tap on a receded arc finds nothing of it; the pair itself is found', () => {
    const g = graph();
    const v = { ...view, focusArc: -1, focusProphecy: 1, focusRange: null };
    expect(hitsAt(g, v, onArc(g, 0, 0.3)).some((h) => h.index === 0)).toBe(false);
    expect(hitsAt(g, v, onPair(g, 1, 0.7))[0]).toMatchObject({ prophecy: 1, index: -1 });
  });

  it('a chosen pair that is an arc too keeps that arc a target, as the one thread it is', () => {
    const g = graph();
    const v = { ...view, focusArc: -1, focusProphecy: 0, focusRange: null };
    expect(hitsAt(g, v, onPair(g, 0, 0.5))[0]).toMatchObject({ prophecy: 0, index: 1 });
    expect(hitsAt(g, v, onPair(g, 1, 0.7)).some((h) => h.prophecy === 1)).toBe(false);
  });

  it('a chosen arc: a receded prophecy pair is no target; a range with a foot of it keeps it one', () => {
    const g = graph();
    const chosen = { ...view, focusArc: 2, focusRange: null };
    expect(hitsAt(g, chosen, onPair(g, 1, 0.7)).some((h) => h.prophecy === 1)).toBe(false);
    const ranged = { ...view, focusArc: -1, focusRange: [15, 25] };
    expect(hitsAt(g, ranged, onPair(g, 1, 0.7)).some((h) => h.prophecy === 1)).toBe(true);
  });
});
