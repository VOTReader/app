// @ts-nocheck — the fixtures are hand-built graphs, typed loosely on purpose
/* pick.visibleArcs: the drawn threads a reader can see, in draw order, by the law the shader draws with. */
import { describe, it, expect } from 'vitest';
import * as pick from './pick.js';
import * as geo from './geometry.js';

const { squashFactor, createCamera } = geo;

function makeGraph(pairs, total = 100) {
  const chapters = [[0, 1, 0, 50], [0, 2, 50, 50]];
  const chapterOfVerse = new Uint16Array(total);
  for (let ci = 0; ci < chapters.length; ci++) {
    for (let v = 0; v < chapters[ci][3]; v++) chapterOfVerse[chapters[ci][2] + v] = ci;
  }
  const n = pairs.length;
  const from = new Uint16Array(n), to = new Uint16Array(n), votes = new Int16Array(n);
  pairs.forEach((p, i) => { from[i] = p[0]; to[i] = p[1]; votes[i] = 30; });
  return {
    total, count: n, from, to, votes,
    buckets: [{ off: 0, len: n, off20: n, off10: n, segments: 32, chunks: [] }],
    books: [{ id: 'alpha', title: 'Alpha', abbr: 'Alp', start: 0 }],
    chapters, chapterOfVerse, densityTiers: [20, 7],
    attribution: '', votEdges: [], prophecy: [], votLinks: [],
  };
}
const width = 1000, ceil = 240;
const viewOf = (base) => ({ width, height: base + 80, base, ceil, squash: squashFactor(ceil, width), localize: 1, density: 'famous', rulerDepth: 40 });
const camAt = (g, x, y = 0) => {
  const cam = createCamera(g.total);
  cam.ppv = 40; cam.x = x; cam.y = y;
  return cam;
};
describe('visibleArcs: the drawn threads a label pass walks', () => {
  /* Restated for E1 (GL step 2): the draw order is the frame's visible set's,
     by span step (frame-set.spanStep), the same at every zoom (it was the
     asset's bucket order). Restated again (w4 INK, item 2): widest first,
     so the shortest lies on top. */
  it('returns the threads whose body is in the frame, in draw order (widest first), and not the ones wholly off it', () => {
    const g = makeGraph([[5, 35], [60, 70], [0, 99], [30, 31]]);
    const view = viewOf(520);
    const cam = camAt(g, 20);                       // frame holds verses 7.5 .. 32.5
    const got = Array.from(pick.visibleArcs(g, cam, view, 100));
    expect(got).toEqual([2, 0, 3]);
  });

  it('honours the density prefix: a thread past bucketDrawCount is not drawn, so it is not walked', () => {
    const g = makeGraph([[5, 35], [10, 20]]);
    g.buckets = [{ off: 0, len: 2, off20: 1, off10: 2, segments: 32, chunks: [] }];   // Essential draws one, Famous both
    const view = Object.assign(viewOf(520), { density: 'essential' });
    const got = Array.from(pick.visibleArcs(g, camAt(g, 20), view, 100));
    expect(got).toEqual([0]);
  });

  it('stops at the limit', () => {
    const g = makeGraph([[5, 35], [10, 20], [12, 22]]);
    expect(Array.from(pick.visibleArcs(g, camAt(g, 20), viewOf(520), 2))).toHaveLength(2);
  });
});
