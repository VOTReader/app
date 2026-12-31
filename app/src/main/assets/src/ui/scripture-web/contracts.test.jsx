/* The shared contracts the Scripture Web's feature streams build on (CONTRACTS.md, the spine,
   2026-10-18): the camera's flyTo, the panel API, the lit set, the journey, the overlay's tap
   targets and the go-to's slot. Each stub does today's behaviour; these pin the signatures and the
   mapping onto today's cards, so a stream that fills one in keeps what the others call. */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useWebCamera } from './use-web-camera.js';
import { useWebSelection, panelOf, showsStop, PANEL_MODES, TAP_MOST } from './use-web-selection.js';
import { pickThreads } from '../../utils/scripture-web/pick.js';
import { useJourney } from './use-journey.js';
import { useGoTo, routeOverlayHit } from './goto.jsx';
import { hitOverlay } from './overlay-renderer.js';
import { railFrame } from './rail-renderer.js';
import { buildVotRail } from '../../utils/scripture-web/personal-graph.js';
import { verseToX, fitPPV, END_GUTTER } from '../../utils/scripture-web/geometry.js';
import { areaOf, COVER_MS } from '../../utils/scripture-web/web-frame.js';

const TOTAL = 31102;
// one chapter (the whole canon, as the screen's Nearby fixture) and two threads
const graph = () => ({
  total: TOTAL, count: 2, buckets: [{ off: 0, len: 2, off20: 2, off10: 2, segments: 8, chunks: [[100, 20100]] }],
  books: [{ id: 'genesis-plain', title: 'Genesis', abbr: 'Gen' }],
  chapters: [[0, 1, 0, TOTAL]], chapterOfVerse: new Uint16Array(TOTAL),
  from: new Uint16Array([100, 200]), to: new Uint16Array([20100, 300]), votes: new Int16Array([7, 30]),
  votEdges: [], prophecy: [{ a: 5, b: 9000 }], votLinks: [], chunkSize: 256,
});

/** The fixture with more threads after its two, each [from, to, votes]. */
const graphWith = (more) => {
  const g = graph();
  const all = [[100, 20100, 7], [200, 300, 30], ...more];
  g.count = all.length;
  g.buckets = [{ off: 0, len: all.length, off20: all.length, off10: all.length, segments: 8, chunks: [[100, 20100]] }];
  g.from = new Uint16Array(all.map((a) => a[0]));
  g.to = new Uint16Array(all.map((a) => a[1]));
  g.votes = new Int16Array(all.map((a) => a[2]));
  return g;
};

/** The camera, the journey and the selection wired as the screen wires them. `panel`: what an open
 *  panel covers, CSS px on the right; `open(spec)` opens it as the screen does - the choice, then the
 *  room made for the panel (use-panel-layout.js usePanelCover), here at once. */
function mount({ withCamera = true, mode = 'canonical', personal = null, rails = null, topbar = null, panel = 0, make = graph, animate = undefined, onCover = undefined, underlay = false } = {}) {
  const g = make();
  const schedule = vi.fn();
  const setAnnounce = vi.fn();
  // `underlay`: Timothy's notes shown at the mount; hook.rerender({ showUnderlay }) flips them
  const hook = renderHook((/** @type {{ showUnderlay: boolean }} */ p) => {
    const modeRef = React.useRef(mode);
    const topbarRef = React.useRef(topbar);
    const cam = useWebCamera({ graph: g, density: 'famous', modeRef, schedule, topbarRef, animate, onCover });
    const roomFor = React.useCallback(() => {
      const v = cam.viewRef.current;
      return areaOf({ W: v.fullW, H: v.fullH, DPR: v.DPR }, { right: panel, bottom: 0 });
    }, [cam.viewRef]);
    const journey = useJourney({ flyTo: cam.flyTo, seekTo: cam.seekTo });
    const resumeRef = React.useRef(null);
    const personalRef = React.useRef(personal);
    const elevatorRef = React.useRef(null);
    const overlayFrameRef = React.useRef(null);
    const railOpts = React.useCallback(() => rails || {}, []);
    const sel = useWebSelection({
      graph: g, mode, density: 'famous', showUnderlay: !!(p && p.showUnderlay), resumeRef,
      camRef: cam.camRef, viewRef: cam.viewRef, focusRef: cam.focusRef, viewFor: cam.viewFor, yFrameFor: cam.yFrameFor,
      personalRef, railOpts, elevatorRef, overlayFrameRef, flyTo: cam.flyTo, seekTo: cam.seekTo, isFramed: cam.isFramed, journey, schedule, setAnnounce,
      roomFor,
    });
    return { cam, sel, journey, overlayFrameRef, elevatorRef };
  }, { initialProps: { showUnderlay: underlay } });
  const { cam } = hook.result.current;
  cam.setCanvas({ W: 800, H: 360, DPR: 1 });
  // zoomed in (8 px a verse), so a centre is not clamped back to the canon's middle
  if (withCamera) cam.camRef.current = { x: 15551, ppv: 8, total: TOTAL, y: 0 };
  const get = () => hook.result.current;
  const open = (spec) => {
    act(() => { get().sel.openPanel(spec); });
    get().cam.coverTo({ right: panel, bottom: 0 }, true);
  };
  return { hook, g, schedule, setAnnounce, get, open };
}

describe('flyTo (CONTRACTS.md section 3): the stub is instant', () => {
  it('frames an x range across the whole canvas, resolves true and draws a frame', async () => {
    const { get, schedule } = mount();
    const { camRef, flyTo } = get().cam;
    await expect(flyTo({ x0: 100, x1: 200 })).resolves.toBe(true);
    const c = camRef.current;
    expect(c.ppv).toBeCloseTo(8, 6);
    expect(verseToX(c, 800, 100)).toBeCloseTo(0, 6);
    expect(verseToX(c, 800, 200)).toBeCloseTo(800, 6);
    expect(schedule).toHaveBeenCalled();
  });

  it('frames inside the view an open panel leaves, whose edge the web never passes', async () => {
    const { get } = mount();
    const { camRef, viewRef, coverTo, flyTo } = get().cam;
    coverTo({ right: 300, bottom: 0 }, true);
    expect(viewRef.current).toEqual({ W: 500, H: 360, DPR: 1, fullW: 800, fullH: 360 });
    await flyTo({ x0: 1000, x1: 1100 });
    expect(verseToX(camRef.current, 500, 1000)).toBeCloseTo(0, 6);
    expect(verseToX(camRef.current, 500, 1100)).toBeCloseTo(500, 6);
  });

  it('the whole canon is the rest view, its gutters with it', async () => {
    const { get } = mount();
    const { camRef, flyTo } = get().cam;
    await flyTo({ x0: 0, x1: TOTAL });
    expect(camRef.current.ppv).toBeCloseTo(fitPPV(camRef.current, 800), 12);
    expect(verseToX(camRef.current, 800, 0)).toBeCloseTo(800 * END_GUTTER, 6);
    expect(verseToX(camRef.current, 800, TOTAL)).toBeCloseTo(800 * (1 - END_GUTTER), 6);
  });

  it('centres an x at the same zoom, or at a zoom given as a multiple of fit', async () => {
    const { get } = mount();
    const { camRef, flyTo } = get().cam;
    await flyTo({ x: 20100 });
    expect(camRef.current).toMatchObject({ x: 20100, ppv: 8 });
    await flyTo({ x: 9000, zoom: 4 });
    expect(camRef.current.ppv).toBeCloseTo(fitPPV(camRef.current, 800) * 4, 9);
    expect(camRef.current.x).toBe(9000);
  });

  it('resolves false with nowhere to go, and cancelFly is safe to call with nothing running', async () => {
    const bare = mount({ withCamera: false });
    await expect(bare.get().cam.flyTo({ x: 10 })).resolves.toBe(false);
    const { get } = mount();
    await expect(get().cam.flyTo(/** @type {any} */ ({}))).resolves.toBe(false);
    expect(() => get().cam.cancelFly()).not.toThrow();
  });
});

describe('the panel API (CONTRACTS.md section 6): each mode opens today\'s card', () => {
  it('connection opens the connection sheet and chooses the thread', () => {
    const { get } = mount();
    let opened;
    act(() => { opened = get().sel.openPanel({ mode: 'connection', arc: 1 }); });
    expect(opened).toBe(true);
    expect(get().sel.detail).toMatchObject({ kind: 'arc', index: 1, from: 200, to: 300 });
    expect(get().sel.panel.spec).toEqual({ mode: 'connection', arc: 1 });
    expect(get().cam.focusRef.current).toMatchObject({ arc: 1, prophecy: false, range: null, hover: -1, lit: null });
  });

  it('verse opens the verse sheet and keeps the verse lit as a range', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 100 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 100 });
    expect(get().sel.panel.spec).toEqual({ mode: 'verse', verse: 100 });
    expect(get().cam.focusRef.current.range).toEqual([100, 100]);
  });

  it("a chapter opens as a verse does: its own threads lit, the rest stepped back, and no stop of the path", () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'group', chapter: 0 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'chapter', chapterIndex: 0 });
    expect(get().sel.panel.spec).toMatchObject({ mode: 'group', chapter: 0, label: 'Genesis 1' });
    const f = get().cam.focusRef.current;
    expect(f).toMatchObject({ scene: 'verse', range: [get().sel.detail.lo, get().sel.detail.hi] });
    expect(f.lit.length).toBeGreaterThan(0);
    expect(get().journey.stack).toEqual([]);
    act(() => { expect(get().sel.openPanel({ mode: 'group', chapter: 99 })).toBe(false); });
  });

  it('a prophecy pair opens as a connection, chosen as the pair (no OpenBible arc joins it here)', () => {
    const { get } = mount();
    let opened;
    act(() => { opened = get().sel.openPanel({ mode: 'connection', arc: 0, prophecy: true }); });
    expect(opened).toBe(true);
    expect(get().sel.detail).toMatchObject({ kind: 'arc', index: -1, prophecyIndex: 0, prophecy: true, from: 5, to: 9000 });
    expect(get().sel.panel.spec).toEqual({ mode: 'connection', arc: 0, prophecy: true });
    expect(get().cam.focusRef.current).toMatchObject({ arc: 0, prophecy: true });
  });

  it('a letter opens with the verses it cites; one no curated edge carries opens nothing', () => {
    const { get, g } = mount();
    g.votEdges.push({ v: 300, key: 'two/the-wide-path', title: 'The Wide Path', volKey: 'two', letterId: 'the-wide-path', at: [{ p: 2 }] },
      { v: 100, key: 'two/the-wide-path', title: 'The Wide Path', volKey: 'two', letterId: 'the-wide-path', at: [{ p: 5 }] });
    let opened;
    act(() => { opened = get().sel.openPanel({ mode: 'letter', letterKey: 'two/the-wide-path' }); });
    expect(opened).toBe(true);
    expect(get().sel.detail).toMatchObject({ kind: 'letter', letterKey: 'two/the-wide-path', title: 'The Wide Path', verses: [100, 300] });
    expect(get().sel.panel.spec).toEqual({ mode: 'letter', letterKey: 'two/the-wide-path' });
    act(() => { opened = get().sel.openPanel({ mode: 'letter', letterKey: 'two/no-such-letter' }); });
    expect(opened).toBe(false);
  });

  it('an unknown arc, an out-of-range verse and an empty group still open nothing', () => {
    const { get } = mount();
    for (const spec of [{ mode: 'connection', arc: 9 }, { mode: 'connection', arc: 3, prophecy: true },
      { mode: 'verse', verse: TOTAL }, { mode: 'group', ids: [], label: '' }]) {
      let opened;
      act(() => { opened = get().sel.openPanel(/** @type {any} */ (spec)); });
      expect(opened, JSON.stringify(spec)).toBe(false);
    }
    expect(get().sel.panel).toBeNull();
  });

  it("PANEL_MODES says which modes openPanel opens: the reader's doors offer only what opens (screen-routes.jsx)", () => {
    // letter mode is in (the panel stream), so every mode opens and the reader's "See this letter's
    // scriptures" door appears; the case holds each flag to the behaviour, on a fixture that has the
    // letter's citations (a key no curated edge carries opens nothing, in any mode's terms)
    const valid = {
      connection: { mode: 'connection', arc: 1 }, verse: { mode: 'verse', verse: 100 },
      group: { mode: 'group', chapter: 0 }, letter: { mode: 'letter', letterKey: 'two/the-wide-path' },
      path: { mode: 'path' }, mine: { mode: 'mine', found: { kind: 'chapter', chapterIndex: 0 } },
    };
    expect(Object.keys(PANEL_MODES).sort()).toEqual(Object.keys(valid).sort());
    expect(PANEL_MODES.letter, 'letter mode landed with the panel stream').toBe(true);
    const withLetter = () => {
      const g = graph();
      g.votEdges.push({ v: 100, key: 'two/the-wide-path', title: 'The Wide Path', volKey: 'two', letterId: 'the-wide-path', at: [{ p: 5 }] });
      return g;
    };
    for (const [mode, spec] of Object.entries(valid)) {
      const { get } = mount({ make: withLetter });
      let opened;
      act(() => { opened = get().sel.openPanel(/** @type {any} */ (spec)); });
      expect(opened, mode).toBe(PANEL_MODES[mode]);
    }
  });

  it('opts.back keeps the open card as the new one\'s parent (the panel\'s way back)', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 1 }); });
    const first = get().sel.detail;
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 100 }, { back: true }); });
    expect(get().sel.detail.parent).toBe(first);
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 200 }); });
    expect(get().sel.detail.parent).toBeUndefined();
  });

  it('closePanel is the one close: the card goes and the focus is let go whole', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0 }); });
    act(() => { get().sel.lightThreads([0, 1]); });
    expect(get().sel.closePanel).toBe(get().sel.closeCards);
    act(() => { get().sel.closePanel(); });
    expect(get().sel.panel).toBeNull();
    expect(get().cam.focusRef.current).toMatchObject({ arc: -1, range: null, lit: null, litKey: '' });
    expect(get().cam.focusRef.current, 'range2 is retired (w5): the focus has no second range').not.toHaveProperty('range2');
  });
});

/* 2026-11-03: the trail asks whether the panel shows the stop the reader is at (use-journey.js isAt):
   away from it, Back goes back to it first. */
describe('showsStop: is the open card the stop\'s own?', () => {
  const verse = (v, end) => ({ kind: 'verse', verse: v, verseEnd: end });
  it('a verse stop: its verse card, its range whole; a chapter, a line, a letter by their keys', () => {
    expect(showsStop({ open: { mode: 'verse', verse: 12 } }, verse(12))).toBe(true);
    expect(showsStop({ open: { mode: 'verse', verse: 12 } }, verse(13))).toBe(false);
    expect(showsStop({ open: { mode: 'verse', verse: 12, verseEnd: 14 } }, verse(12, 14))).toBe(true);
    expect(showsStop({ open: { mode: 'verse', verse: 12, verseEnd: 14 } }, verse(12)), 'a range is not its first verse').toBe(false);
    expect(showsStop({ open: { mode: 'group', chapter: 5 } }, { kind: 'chapter', chapterIndex: 5 })).toBe(true);
    expect(showsStop({ open: { mode: 'connection', arc: 3 } }, { kind: 'arc', index: 3 })).toBe(true);
    expect(showsStop({ open: { mode: 'connection', arc: 2, prophecy: true } }, { kind: 'arc', index: -1, prophecyIndex: 2 })).toBe(true);
    expect(showsStop({ open: { mode: 'letter', letterKey: 'v1/a' } }, { kind: 'letter', letterKey: 'v1/a' })).toBe(true);
  });
  it('a stop that opens nothing is shown while nothing is; one with no panel recorded is wherever the reader is', () => {
    expect(showsStop({ open: null }, null)).toBe(true);
    expect(showsStop({ open: null }, verse(3))).toBe(false);
    expect(showsStop({}, verse(3))).toBe(true);
    // the list over it: the panel is elsewhere
    expect(showsStop({ open: { mode: 'verse', verse: 12 } }, verse(12), true)).toBe(false);
    expect(showsStop(null, verse(12))).toBe(false);
  });
});

describe('panelOf: today\'s open card in the panel\'s terms', () => {
  it('maps every card kind, and nothing open', () => {
    expect(panelOf({ kind: 'arc', index: 3 }).spec).toEqual({ mode: 'connection', arc: 3 });
    expect(panelOf({ kind: 'link', index: 2 }).spec).toEqual({ mode: 'connection', arc: 2, myWeb: 'link' });
    expect(panelOf({ kind: 'underlay', index: 4 }).spec).toEqual({ mode: 'connection', arc: 4, myWeb: 'underlay' });
    expect(panelOf({ kind: 'verse', verse: 12 }).spec).toEqual({ mode: 'verse', verse: 12 });
    expect(panelOf({ kind: 'chapter', chapterIndex: 5, book: { title: 'Isaiah' }, chapter: 53 }).spec)
      .toEqual({ mode: 'group', ids: [], label: 'Isaiah 53', chapter: 5 });
    const shelf = { kind: 'shelf', shelf: { rail: 1, lo: 0, hi: 29 }, title: 'Volume One', rows: [] };
    expect(panelOf(shelf).spec).toEqual({ mode: 'mine', found: shelf });
    expect(panelOf(null)).toBeNull();
  });

  it('a prophecy pair with no arc names the pair; a letter names its key', () => {
    expect(panelOf({ kind: 'arc', index: -1, prophecyIndex: 2 }).spec).toEqual({ mode: 'connection', arc: 2, prophecy: true });
    expect(panelOf({ kind: 'letter', letterKey: 'three/i-am-risen' }).spec).toEqual({ mode: 'letter', letterKey: 'three/i-am-risen' });
  });
});

describe('the lit set (CONTRACTS.md section 2): lightThreads is its one writer', () => {
  it('lights ids over the chosen thread and hover, and a new choice clears it', () => {
    const { get, schedule } = mount();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 1 }); });
    schedule.mockClear();
    act(() => { get().sel.lightThreads([0, 1]); });
    const f = get().cam.focusRef.current;
    expect(f.arc).toBe(1);
    expect(Array.from(f.lit)).toEqual([0, 1]);
    expect(f.litKey).not.toBe('');
    expect(schedule).toHaveBeenCalled();
    expect(get().cam.viewFor()).toMatchObject({ focusArc: 1, focusProphecy: -1, litKey: f.litKey });
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 200 }); });
    // a new choice replaces the set: verse mode lights the verse's own threads (arc 1, 200-300)
    const v = get().cam.focusRef.current;
    expect(Array.from(v.lit)).toEqual([1]);
    expect(v.litKey).not.toBe(f.litKey);
    act(() => { get().sel.lightThreads([1]); });
    act(() => { get().sel.lightThreads(null); });
    expect(get().cam.focusRef.current).toMatchObject({ lit: null, litKey: '', range: [200, 200] });
  });
});

describe("My Web's focus names its list (fix-review #4, #11)", () => {
  /* w4 interaction hunt: Timothy's notes turned off with one of their threads open left the card
     ("TIMOTHY'S NOTE Genesis 35:10 ...") and the focus on a thread no longer drawn */
  it("Timothy's notes turned off: a card on one of their threads closes, the focus lets go; a reader's link stays", () => {
    const { get, hook } = mount({ underlay: true });
    act(() => { get().sel.commitFound({ kind: 'underlay', index: 3, source: { label: 'Genesis 1:1' }, target: { label: 'A letter' } }); });
    expect(get().sel.detail, 'PRECONDITION: the note is open').toMatchObject({ kind: 'underlay' });
    act(() => { hook.rerender({ showUnderlay: false }); });
    expect(get().sel.detail).toBeNull();
    expect(get().cam.focusRef.current).toMatchObject({ arc: -1, underlay: false });
    act(() => { hook.rerender({ showUnderlay: true }); });
    act(() => { get().sel.commitFound({ kind: 'link', index: 1, source: { label: 'Genesis 1:1' }, target: { label: 'A letter' } }); });
    act(() => { hook.rerender({ showUnderlay: false }); });
    expect(get().sel.detail, "the reader's own link is still drawn: it stays open").toMatchObject({ kind: 'link', index: 1 });
  });

  it("a chosen Timothy thread is chosen in its own list, a reader's link in theirs", () => {
    const { get } = mount();
    act(() => { get().sel.commitFound({ kind: 'underlay', index: 3, source: { label: 'Genesis 1:1' }, target: { label: 'A letter' } }); });
    expect(get().cam.focusRef.current).toMatchObject({ arc: 3, underlay: true, hover: -1, hoverUnderlay: false });
    act(() => { get().sel.commitFound({ kind: 'link', index: 1, source: { label: 'Genesis 1:1' }, target: { label: 'A letter' } }); });
    expect(get().cam.focusRef.current).toMatchObject({ arc: 1, underlay: false });
  });
  it("a reader's link under the pointer is the hover, and dropping the hover lets go of either list", () => {
    vi.stubGlobal('requestAnimationFrame', (f) => { f(0); return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    try {
      // one plumb link from mid-canon on the Bible rail to mid-rail on the Volumes
      const votRail = buildVotRail([{ volKey: 'one', label: 'Volume One', items: Array.from({ length: 10 }, (_, i) => ({ id: 'l' + i, title: 'L' + i })) }]);
      const W = 800, H = 360, base = 300;
      const links = {
        count: 1, aRail: new Uint8Array([0]), bRail: new Uint8Array([1]),
        aPos: new Float32Array([TOTAL / 2]), bPos: new Float32Array([votRail.total / 2 - 0.5]), kind: new Uint8Array([2]),
        records: [{ id: 'r1', source: { type: 'letter', label: 'A letter' }, target: { type: 'letter', label: 'Another' } }],
      };
      const rails = { width: W, height: H, DPR: 1, base, votRail, verseTotal: TOTAL,
        verseX: (v) => (v / TOTAL) * W, votX: (q) => (q / votRail.total) * W };
      const { get, schedule } = mount({ mode: 'personal', personal: { graph: links, underlay: null, votRail }, rails });
      const frame = railFrame({ H, DPR: 1 }, base);
      schedule.mockClear();
      act(() => { get().sel.handlersRef.current.hover(W / 2, (frame.topY + frame.bottomY) / 2); });
      expect(get().cam.focusRef.current).toMatchObject({ hover: 0, hoverUnderlay: false });
      expect(schedule).toHaveBeenCalled();
      get().cam.focusRef.current.hoverUnderlay = true;
      act(() => { get().sel.dropHover(); });
      expect(get().cam.focusRef.current).toMatchObject({ hover: -1, hoverUnderlay: false });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("camFor: My Web splits its two cameras at the gap's midline (fix-review #7)", () => {
  it("reads the rails as the draw places them, the top chrome's inset included", () => {
    const topbar = { offsetTop: 0, offsetHeight: 140 };
    const { get } = mount({ mode: 'personal', topbar });
    const { cam } = get();
    cam.viewRef.current = { W: 1600, H: 900, DPR: 1 };
    const bible = cam.camRef.current, vols = { x: 5, ppv: 10, total: 10, y: 0 };
    cam.camVRef.current = vols;
    const base = cam.frame().base;
    const drawn = railFrame({ H: 900, DPR: 1, inset: 140 }, base), bare = railFrame({ H: 900, DPR: 1 }, base);
    const mid = (drawn.topY + drawn.bottomY) / 2, midBare = (bare.topY + bare.bottomY) / 2;
    expect(mid).toBeGreaterThan(midBare + 10);    // the inset moves the split: the test can tell
    expect(cam.camFor(mid - 1)).toBe(vols);
    expect(cam.camFor(mid + 1)).toBe(bible);
    // between the two midlines: the Volumes half as drawn, not the bare frame's Bible half
    expect(cam.camFor((mid + midBare) / 2)).toBe(vols);
  });
});

describe('the journey (CONTRACTS.md section 7): a real trail since the navigation stream (w3)', () => {
  // was "the stub keeps nothing" (the spine's stub); the law it pinned is now the real trail's:
  // the stack re-renders when it changes, and the panel still reaches it through the selection hook
  it('keeps the trail, re-renders on it, and is reached through the selection hook', () => {
    const { hook, get } = mount();
    const j = get().journey;
    expect(j.stack).toEqual([]);
    expect(j.back()).toBeNull();
    act(() => { j.push({ verse: 100, label: 'Genesis 1:101' }, { verse: 5, label: 'Genesis 1:6' }); });
    expect(get().journey.stack.map((e) => e.verse)).toEqual([5, 100]);
    expect(get().sel.journey).toBe(get().journey);
    const now = get().journey;
    hook.rerender();
    expect(get().journey, 'identity-stable while the trail is').toBe(now);
    act(() => { get().journey.clear(); });
    expect(get().journey.stack).toEqual([]);
  });

  it('going to a verse of the open line is a stop, and the camera shows both ends of the step', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 1 }); });
    const info = get().sel.detail;
    expect(info.far).toBe('from'); // the camera sat nearer verse 300 when it opened
    act(() => { get().sel.followThread(info); });
    const c = get().cam.camRef.current;
    for (const v of [200, 300]) {
      expect(verseToX(c, 800, v + 0.5), 'verse ' + v).toBeGreaterThan(0);
      expect(verseToX(c, 800, v + 0.5), 'verse ' + v).toBeLessThan(800);
    }
    // the arrival is the verse's own picture: its lines lit, none of them singled out
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 200 });
    expect(get().cam.focusRef.current).toMatchObject({ scene: 'verse', range: [200, 200], arc: -1 });
    expect([...get().cam.focusRef.current.lit]).toEqual([1]);
    expect(get().journey.stack.map((e) => e.verse)).toEqual([300, 200]);
    expect(get().journey.here.via).toEqual({ arc: 1 });
  });
});

/* The web makes room for its panel (2026-12-22). The panel once lay over the canvas and each camera
   move, clamp and frame was told what it covered; the review rounds of w3 and w4 were each about one
   that was not. The view is now the part of the canvas the panel leaves, so what is in the view is in
   sight, and a camera keeps the verses it shows while the view narrows. */
describe('the panel frames what it opens (spec section 3)', () => {
  it('a connection stands whole in the view beside the panel, both feet in, 10 % margins', () => {
    const { get, open } = mount({ panel: 300 });
    // from the whole web, where a line of a few chapters is a hair on the baseline
    get().cam.camRef.current = { x: TOTAL / 2, ppv: fitPPV({ total: TOTAL }, 800), total: TOTAL, y: 0 };
    open({ mode: 'connection', arc: 1 });
    const c = get().cam.camRef.current;
    expect(get().cam.viewRef.current.W).toBe(500);
    const a = verseToX(c, 500, 200), b = verseToX(c, 500, 300 + 1);
    expect(a).toBeGreaterThan(0.09 * 500);
    expect(b).toBeLessThan(500 - 0.09 * 500);
    expect(a).toBeCloseTo(500 - b, 0); // centred in the 500 px beside the panel, not on the canvas
    expect(get().cam.isFramed(), 'the web chose this zoom, not the reader').toBe(true);
  });

  /* 12-23: from close in, a line to the far end of the Bible let the zoom out to hold both feet, and
     the reader lost the place they had zoomed to. The panel has both verses; the zoom is theirs */
  it('a line wider than what the reader zoomed to keeps their zoom, its near foot in view', () => {
    const { get, open } = mount({ panel: 300 });
    get().cam.camRef.current = { x: 20130, ppv: 8, total: TOTAL, y: 0 };
    open({ mode: 'connection', arc: 0 });
    const c = get().cam.camRef.current;
    // the same verses in view, in the narrower view the panel leaves (web-frame keepView)
    expect(c.ppv).toBeCloseTo(8 * 500 / 800, 9);
    expect(verseToX(c, 500, 20100.5)).toBeGreaterThan(0);
    expect(verseToX(c, 500, 20100.5)).toBeLessThan(500);
    expect(get().cam.isFramed()).toBe(false);
  });

  it('a second line, tapped while the web is framed on the first, is framed in its turn', () => {
    const m = mount({ panel: 300, make: () => graphWith([[250, 900, 5]]) });
    m.get().cam.camRef.current = { x: TOTAL / 2, ppv: fitPPV({ total: TOTAL }, 800), total: TOTAL, y: 0 };
    m.open({ mode: 'connection', arc: 1 });
    m.open({ mode: 'connection', arc: 2 });
    const c = m.get().cam.camRef.current;
    expect(verseToX(c, 500, 250)).toBeGreaterThan(0.09 * 500);
    expect(verseToX(c, 500, 901)).toBeLessThan(500 - 0.09 * 500);
  });

  it('a verse in view stays where it stands in the picture; the panel hides none of it', () => {
    const { get, open } = mount({ panel: 300 });
    const share = (v) => verseToX(get().cam.camRef.current, get().cam.viewRef.current.W, v + 0.5) / get().cam.viewRef.current.W;
    for (const v of [15520, 15540, 15580]) {
      const was = share(v);
      open({ mode: 'verse', verse: v });
      expect(share(v), 'verse ' + v).toBeCloseTo(was, 9);
      get().cam.coverTo({ right: 0, bottom: 0 }, true);
      expect(share(v), 'and the panel closed again').toBeCloseTo(was, 9);
    }
    expect(get().cam.camRef.current.ppv).toBeCloseTo(8, 9);
  });

  it("a verse in the view's outer tenth is brought in: its threads fan out on both sides", () => {
    for (const v of [15597, 15506]) {
      const { get, open } = mount({ panel: 300 });
      open({ mode: 'verse', verse: v });
      expect(verseToX(get().cam.camRef.current, 500, v + 0.5)).toBeCloseTo(250, 6);
    }
  });
});

/* The PC frame of the w3 review, 1600x900 (DPR 2): the docked panel covers 640 CSS px, 40 %. */
describe("the panel shows what it opens beside itself, even at the canon's end", () => {
  const W = 3200, AREA = 960;
  const pc = (cam, more = []) => {
    const m = mount({ panel: 640, make: () => graphWith(more) });
    m.get().cam.setCanvas({ W, H: 1800, DPR: 2 });
    m.get().cam.camRef.current = Object.assign({ total: TOTAL, y: 0 }, cam);
    return m;
  };
  /** Where verse v's foot stands across the view beside the panel: 0 its left edge, 1 the panel's. */
  const across = (m, v) => verseToX(m.get().cam.camRef.current, 2 * AREA, v + 0.5) / (2 * AREA);
  const zoom = (m) => m.get().cam.camRef.current.ppv / fitPPV({ total: TOTAL }, m.get().cam.viewRef.current.W);
  const zoomAt = (ppv) => ppv / fitPPV({ total: TOTAL }, W);

  it("a verse in Revelation 21 opened at the overview: the whole web stands beside the panel, at the overview's zoom", () => {
    const m = pc({ x: TOTAL / 2, ppv: fitPPV({ total: TOTAL }, W) });
    m.open({ mode: 'verse', verse: TOTAL - 45 });
    expect(m.get().cam.viewRef.current.W).toBe(2 * AREA);
    expect(zoom(m)).toBeCloseTo(1, 9);
    expect(across(m, -0.5)).toBeCloseTo(END_GUTTER, 9);
    expect(across(m, TOTAL - 0.5)).toBeCloseTo(1 - END_GUTTER, 9);
  });

  it("John 3:16 off the view is brought to its middle, at the reader's zoom", () => {
    const m = pc({ x: 18000, ppv: 0.4 });
    m.open({ mode: 'verse', verse: 26137 });
    expect(across(m, 26137)).toBeCloseTo(0.5, 2);
    expect(zoom(m)).toBeCloseTo(zoomAt(0.4), 9);
  });

  it("Revelation 22:21 opened from Isaiah stands clear of the panel at the reader's zoom, the canon's end at its gutter", () => {
    const m = pc({ x: 18000, ppv: 2 });
    m.open({ mode: 'verse', verse: TOTAL - 1 });
    expect(across(m, TOTAL - 0.5)).toBeCloseTo(1 - END_GUTTER, 9);
    expect(zoom(m)).toBeCloseTo(zoomAt(2), 9);
  });

  it('Isaiah to Revelation 13 frames whole beside the panel; gone to, both verses are still in view', () => {
    const m = pc({ x: TOTAL / 2, ppv: fitPPV({ total: TOTAL }, W) }, [[18000, TOTAL - 300, 50]]);
    m.open({ mode: 'connection', arc: 2 });
    const info = m.get().sel.detail;
    expect(info.far).toBe('to');
    const both = (when) => {
      for (const v of [18000, TOTAL - 300]) {
        expect(across(m, v), when).toBeGreaterThan(0.02);
        expect(across(m, v), when).toBeLessThan(0.99);
      }
    };
    both('open');
    act(() => { m.get().sel.followThread(info); });
    both('gone to');
    // the web had chosen the zoom for the line; on a verse the reader has the whole web again
    expect(zoom(m)).toBeCloseTo(1, 6);
  });

  /* 12-23: a step from close in keeps as much of the reader's own zoom as shows them where they
     were and where they have come to: a verse in the middle of nowhere is what lost them */
  it('a step from deep in lets the zoom out no more than both its verses take', () => {
    const m = pc({ x: 5000, ppv: 60 }, [[5000, 9000, 40], [9000, 9400, 40]]);
    m.open({ mode: 'verse', verse: 5000 });
    act(() => { m.get().sel.followRow({ index: 2, hereVerse: 5000, otherVerse: 9000 }); });
    for (const v of [5000, 9000]) expect(Math.abs(across(m, v) - 0.5), 'verse ' + v).toBeLessThan(0.45);
    expect(Math.abs(across(m, 9000) - across(m, 5000)), 'no further out than that').toBeGreaterThan(0.8);
    // a nearer step is in view already: nothing moves but what it takes to show it
    const z = zoom(m);
    act(() => { m.get().sel.followRow({ index: 3, hereVerse: 9000, otherVerse: 9400 }); });
    expect(zoom(m)).toBeCloseTo(z, 9);
    expect(Math.abs(across(m, 9400) - 0.5)).toBeLessThan(0.45);
  });

  it('on the whole web a step moves nothing', () => {
    const m = pc({ x: TOTAL / 2, ppv: fitPPV({ total: TOTAL }, W) }, [[5000, 29000, 40]]);
    m.open({ mode: 'verse', verse: 5000 });
    const was = Object.assign({}, m.get().cam.camRef.current);
    act(() => { m.get().sel.followRow({ index: 2, hereVerse: 5000, otherVerse: 29000 }); });
    expect(m.get().cam.camRef.current).toEqual(was);
  });
});

describe('the web makes room for its panel, and takes it back (use-web-camera.js coverTo, stepCover)', () => {
  const W = 3200, SPAN = 2100, PANEL = { right: 640, bottom: 0 }, NONE = { right: 0, bottom: 0 };
  const at = (mode, make = {}) => {
    const covers = [];
    const m = mount({ mode, onCover: (now, to) => covers.push([now.right, to.right]), ...make });
    const { cam } = m.get();
    cam.setCanvas({ W, H: 1800, DPR: 2 });
    cam.camRef.current = { x: 15551, ppv: 4 * fitPPV({ total: TOTAL }, W), total: TOTAL, y: 0 };
    if (mode === 'personal') cam.camVRef.current = { x: SPAN / 2, ppv: 4 * fitPPV({ total: SPAN }, W), total: SPAN, y: 0 };
    cam.coverTo(NONE); // the screen's first word: nothing open
    covers.length = 0;
    /** The verses at the view's two edges, for each camera. */
    const shown = () => [cam.camRef.current, mode === 'personal' ? cam.camVRef.current : null].filter(Boolean)
      .map((c) => [c.x - cam.viewRef.current.W / 2 / c.ppv, c.x + cam.viewRef.current.W / 2 / c.ppv]);
    return { m, cam, covers, shown };
  };
  const run = (cam, each = () => {}) => {
    let t = 1000, n = 0;
    while (cam.stepCover(t)) { each(); t += 16; if (++n > 100) throw new Error('never lands'); }
    each();
    return n + 1;
  };

  for (const mode of ['canonical', 'personal']) {
    it((mode === 'personal' ? 'My Web, both rails' : 'the canon') + ': the same verses stand in the view on every frame of the way, and after', () => {
      const { cam, covers, shown } = at(mode);
      const was = shown();
      const same = () => shown().forEach((s, r) => s.forEach((v, e) => expect(v).toBeCloseTo(was[r][e], 6)));
      cam.coverTo(PANEL);
      expect(cam.viewRef.current.W, 'nothing moves until a frame draws').toBe(W);
      const widths = [];
      const frames = run(cam, () => { same(); widths.push(cam.viewRef.current.W); });
      expect(cam.viewRef.current.W).toBe(W - 1280);
      // narrower every frame, at an ease: over COVER_MS, no frame a jump
      widths.forEach((w, i) => { if (i) expect(w).toBeLessThanOrEqual(widths[i - 1]); });
      expect(frames).toBeGreaterThanOrEqual(Math.floor(COVER_MS / 16));
      expect(Math.max(...widths.slice(1).map((w, i) => widths[i] - w))).toBeLessThan(0.25 * 1280);
      // the page is told each step, and where it ends (its chrome and the panel keep to the same number)
      expect(covers[covers.length - 1]).toEqual([640, 640]);
      expect(covers.every((c) => c[1] === 640)).toBe(true);
      cam.coverTo(NONE);
      run(cam, same);
      expect(cam.viewRef.current.W).toBe(W);
      expect(cam.camRef.current.ppv).toBeCloseTo(4 * fitPPV({ total: TOTAL }, W), 9);
    });
  }

  it('closed while it still opens, the web turns back from where it is', () => {
    const { cam } = at('canonical');
    cam.coverTo(PANEL);
    for (let i = 0; i < 6; i++) cam.stepCover(1000 + 16 * i);
    const mid = cam.viewRef.current.W;
    expect(mid).toBeLessThan(W);
    expect(mid).toBeGreaterThan(W - 1280);
    cam.coverTo(NONE);
    cam.stepCover(2000);
    expect(cam.viewRef.current.W).toBeGreaterThanOrEqual(mid);
    expect(cam.viewRef.current.W - mid).toBeLessThan(0.25 * 1280);
    let t = 2016;
    while (cam.stepCover(t)) t += 16;
    expect(cam.viewRef.current.W).toBe(W);
  });

  it('at once for a reader who asks for less motion, and for a screen that opens on its panel', () => {
    const { cam } = at('canonical');
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    try { cam.coverTo(PANEL); } finally { vi.unstubAllGlobals(); }
    expect(cam.viewRef.current.W).toBe(W - 1280);
    expect(cam.stepCover(1000)).toBe(false);
    const fresh = mount().get().cam;
    fresh.setCanvas({ W, H: 1800, DPR: 2 });
    fresh.coverTo(PANEL);
    expect(fresh.viewRef.current.W).toBe(W - 1280);
  });

  it('a camera kept from another visit shows the verses it was left on, in whatever view it comes back to', () => {
    const { cam } = at('canonical');
    // left on a phone upright with the panel open: 1360 px of view, 6x
    const left = { W: 1360, H: 1081, DPR: 2, fullW: 2402, fullH: 1081 };
    cam.camRef.current = { x: 20000, ppv: 6 * fitPPV({ total: TOTAL }, left.W), total: TOTAL, y: 0, view: left };
    cam.coverTo(PANEL, true);
    const c = cam.camRef.current;
    expect(c.view, 'read once').toBeUndefined();
    expect(c.x).toBe(20000);
    expect(c.ppv).toBeCloseTo(6 * fitPPV({ total: TOTAL }, W - 1280), 9);
  });
});

describe('a resting mouse over the open panel hovers nothing under it (spec section 3)', () => {
  // The gesture surface is the root, so a mouse resting on the docked panel (its text, its padding)
  // reached the web's hover: the chip named the chapter under the panel and the thread under it lit
  // (the w3 PC shot, the chip "Romans 9" over Matthew while the pointer read the credit).
  it('no chip and no hovered thread under the panel; the canvas area still hovers, and leaving it drops the chip', () => {
    const queue = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => { queue.push(cb); return queue.length; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const flush = () => act(() => { while (queue.length) queue.shift()(0); });
    try {
      const { get, open } = mount({ panel: 300 });
      const y = get().cam.viewFor().base + 6; // the ruler: a chapter under any x of the canon
      // closed, the point the panel will cover hovers the web
      get().sel.handlersRef.current.hover(700, y); flush();
      expect(get().sel.tip).toMatchObject({ info: { kind: 'chapter' } });
      open({ mode: 'connection', arc: 1 });
      // open: over the panel, nothing
      get().sel.handlersRef.current.hover(700, y); flush();
      expect(get().sel.tip).toBeNull();
      expect(get().cam.focusRef.current.hover).toBe(-1);
      // the canvas area it leaves still hovers
      get().sel.handlersRef.current.hover(100, y); flush();
      expect(get().sel.tip).toMatchObject({ info: { kind: 'chapter' } });
      // and moving from there onto the panel drops the chip
      act(() => { get().sel.handlersRef.current.hover(520, y); }); flush();
      expect(get().sel.tip).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('the hover chip names what the pointer is on', () => {
  // kept for any move under 4 px while it was the same kind of thing: over the whole web a chapter is
  // about a pixel wide, so the chip said Hosea 9 where a click opened Joel 1
  it('three pixels on, over the next chapter, it names that one', () => {
    vi.stubGlobal('requestAnimationFrame', (cb) => { cb(0); return 0; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    try {
      const { get } = mount({ make: () => Object.assign(graph(), { chapters: [[0, 1, 0, 15551], [0, 2, 15551, TOTAL - 15551]], chapterOfVerse: Uint16Array.from({ length: TOTAL }, (_, i) => (i < 15551 ? 0 : 1)) }) });
      const y = get().cam.viewFor().base + 6, on = (x) => { act(() => { get().sel.handlersRef.current.hover(x, y); }); return get().sel.tip; };
      const first = on(399);
      expect(first.info).toMatchObject({ kind: 'chapter', chapter: 1 });
      expect(on(398), 'the same chapter: the chip stays where it is').toBe(first);
      expect(on(402).info).toMatchObject({ kind: 'chapter', chapter: 2 });
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('the mouse leaving the web, or resting on the chrome, hovers nothing (gestures.js leave)', () => {
  it('leave drops the chip and the hovered thread, and a second leave is a no-op', () => {
    const queue = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => { queue.push(cb); return queue.length; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const flush = () => act(() => { while (queue.length) queue.shift()(0); });
    try {
      const { get } = mount();
      const y = get().cam.viewFor().base + 6;
      get().sel.handlersRef.current.hover(100, y); flush();
      expect(get().sel.tip).toMatchObject({ info: { kind: 'chapter' } });
      act(() => { get().sel.handlersRef.current.leave(); }); flush();
      expect(get().sel.tip).toBeNull();
      expect(get().cam.focusRef.current.hover).toBe(-1);
      act(() => { get().sel.handlersRef.current.leave(); }); flush();
      expect(get().sel.tip).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('a connected verse gone to, and the zoom row', () => {
  it('followRow arrives at the end the row names: its verse opens there, its own lines lit', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 200 }); });
    act(() => { get().sel.followRow({ index: 1, hereVerse: 200, otherVerse: 300 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 300 });
    expect(get().cam.focusRef.current).toMatchObject({ scene: 'verse', arc: -1, range: [300, 300] });
    expect(get().journey.stack.map((e) => e.verse)).toEqual([200, 300]);
    // a row that names no thread does nothing
    act(() => { get().sel.followRow({ index: 99, hereVerse: 0, otherVerse: 1 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 300 });
  });

  it('a prophecy pair that is no arc is one of its verse\'s rows: lit, opened, hovered and followed as the pair', () => {
    const { get } = mount();
    const focus = () => get().cam.focusRef.current;
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 5 }); });
    const id = graph().count;
    expect([...focus().lit]).toContain(id);
    act(() => { get().sel.hintRow(id); });
    expect(focus()).toMatchObject({ hover: -1, hoverProphecy: 0 });
    act(() => { get().sel.openRow(id); });
    expect(get().sel.row).toBe(id);
    expect(focus()).toMatchObject({ scene: 'verse', range: [5, 5], arc: 0, prophecy: true, hoverProphecy: -1 });
    act(() => { get().sel.followRow({ index: id, hereVerse: 5, otherVerse: 9000 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 9000 });
    expect(get().journey.trail.stops.at(-1).via).toEqual({ arc: 0, prophecy: true });
  });

  it('a prophecy pair that is no arc is in the List with the rest, and counted', () => {
    const { get } = mount();
    act(() => { get().sel.setListOpen(true); });
    const [head, ...rows] = get().sel.listItems;
    expect(head).toMatchObject({ kind: 'chapter', listed: 3, connections: 3 });
    expect(rows.map((r) => [r.index, r.prophecyIndex]), 'strongest first: 50 as its verse\'s card has it, 30, 7').toEqual([[-1, 0], [1, -1], [0, -1]]);
  });

  it('going along a prophecy opens the passage its study cites there, and the path keeps it whole', () => {
    const site = (v, ve, part) => ({ v, studyId: 's', chapterId: 'c', key: 'study:s/c', at: [{ p: 4, ve, sub: [part, 0] }] });
    const make = () => Object.assign(graph(), { prophecy: [{ a: 5, b: 9000, studyId: 's', chapterId: 'c', p: 4 }], votEdges: [site(5, 6, 'ot'), site(9000, 9003, 'nt')] });
    const { get } = mount({ make });
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0, prophecy: true }); });
    act(() => { get().sel.followThread(Object.assign({}, get().sel.detail, { far: 'to' })); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 9000, verseEnd: 9003, label: 'Genesis 1:9001-9004' });
    expect(get().cam.focusRef.current.range).toEqual([9000, 9003]);
    expect(get().journey.trail.stops.map((s) => [s.label, s.open])).toEqual([
      ['Genesis 1:6-7', { mode: 'verse', verse: 5, verseEnd: 6 }], ['Genesis 1:9001-9004', { mode: 'verse', verse: 9000, verseEnd: 9003 }]]);
  });

  it("a row opened marks its line and moves nothing: not the verse, not the camera, not the path", () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 200 }); });
    const was = { cam: Object.assign({}, get().cam.camRef.current), stack: get().journey.stack.map((e) => e.verse) };
    act(() => { get().sel.openRow(1); });
    expect(get().sel.row).toBe(1);
    expect(get().cam.focusRef.current).toMatchObject({ scene: 'verse', range: [200, 200], arc: 1 });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 200 });
    expect(get().cam.camRef.current).toEqual(was.cam);
    expect(get().journey.stack.map((e) => e.verse)).toEqual(was.stack);
    act(() => { get().sel.openRow(-1); });
    expect(get().cam.focusRef.current.arc).toBe(-1);
  });

  it('a row opened with the web panned away from both its verses brings the two back; with one in view nothing moves', () => {
    const { get } = mount();
    const cam = () => get().cam.camRef.current;
    const holds = (v) => Math.abs(v + 0.5 - cam().x) * cam().ppv <= get().cam.viewRef.current.W / 2;
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 200 }); });
    act(() => { get().cam.camRef.current = Object.assign({}, cam(), { x: 15000, ppv: cam().ppv * 8 }); });
    expect([holds(200), holds(300)], 'PRECONDITION: neither end is on the web').toEqual([false, false]);
    act(() => { get().sel.openRow(1); });
    expect([holds(200), holds(300)]).toEqual([true, true]);
    // arc 0 runs from 100 to 20100: its near foot is in view, and the far one is named at the edge
    act(() => { get().cam.camRef.current = Object.assign({}, cam(), { x: 200, ppv: get().cam.viewRef.current.W / 400 }); });
    const was = Object.assign({}, cam());
    act(() => { get().sel.openRow(0); });
    expect(cam()).toEqual(was);
  });

  it('the rows in view brighten their lines among a verse with many (seeRows)', () => {
    const many = Array.from({ length: 30 }, (_, k) => [1000, 1100 + 10 * k, 100 - k]);
    const { get, schedule } = mount({ make: () => graphWith(many) });
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 1000 }); });
    const bright = () => [...get().cam.focusRef.current.bright];
    expect(get().cam.focusRef.current.lit).toHaveLength(30);
    expect(bright()).toEqual(Array.from({ length: 12 }, (_, k) => 2 + k));
    schedule.mockClear();
    act(() => { get().sel.seeRows([3, 4]); });
    expect(schedule, 'rows already bright: nothing to draw').not.toHaveBeenCalled();
    act(() => { get().sel.seeRows([25, 26]); });
    expect(bright().slice(-2)).toEqual([25, 26]);
    expect(schedule).toHaveBeenCalled();
  });

  it('zoomTo fits the chapter across the web, its panel still open', () => {
    const { get } = mount({ panel: 300 });
    act(() => { get().sel.openPanel({ mode: 'group', chapter: 0 }); });
    act(() => { get().sel.zoomTo(0); });
    expect(get().sel.detail).toMatchObject({ kind: 'chapter' });
    act(() => { get().sel.zoomTo(99); }); // no such chapter: nothing moves, nothing throws
  });
});

/** The fixture cut into chapters of 100 verses (chapter c holds verses 100c to 100c + 99). */
const graphChapters = (more) => () => {
  const g = graphWith(more);
  const n = Math.ceil(TOTAL / 100);
  g.chapters = Array.from({ length: n }, (_, c) => [0, c + 1, c * 100, Math.min(100, TOTAL - c * 100)]);
  g.chapterOfVerse = Uint16Array.from({ length: TOTAL }, (_, v) => Math.floor(v / 100));
  return g;
};

/* w4 device check (finding 7): on a dense field under a fingertip a second thread was within 8 px
   of almost every tap, so a dozen taps at the overview, 30x and 40x all opened "The 8 nearest
   threads" and none chose its line. 12-23: a tap always chooses the nearest line, on both webs, and
   the others as near are listed under it, so no question stands between a tap and its line and every
   line is still reached (C5). */
describe('a tap chooses the nearest line; the others as near are listed under it', () => {
  it('down a column over two threads: every tap opens the nearer, with the other under it when it is as near', () => {
    // two threads 40 verses apart at each foot, their crowns over the same column 8 px apart
    const m = mount({ make: graphChapters([[1050, 3990, 10], [1090, 3950, 9]]) });
    const cam = { x: 2520, ppv: 0.2 };
    let alone = 0, crowded = 0;
    for (let y = 2; y < 302; y++) {
      act(() => { m.get().sel.closeCards(); });
      m.get().cam.camRef.current = Object.assign({ total: TOTAL, y: 0 }, cam);
      const near = pickThreads(/** @type {any} */ (m.g), m.get().cam.camRef.current, m.get().cam.viewFor(), 400, y, 14, TAP_MOST);
      if (!near.length) continue;
      act(() => { m.get().sel.handlersRef.current.tap(400, y); });
      const { detail } = m.get().sel;
      expect(detail && detail.index, 'y ' + y + ': the nearest is chosen').toBe(near[0].index);
      if (near.length > 1 && near[1].distance <= 8) {
        crowded++;
        expect(detail.also.map((d) => d.index), 'y ' + y).toEqual([near[1].index]);
      } else { alone++; expect(detail.also, 'y ' + y).toBeUndefined(); }
    }
    expect(alone).toBeGreaterThan(0);
    expect(crowded).toBeGreaterThan(0);
  });

  it('a tap on a line of the verse the reader stands on opens its row there', () => {
    const m = mount({ make: graphChapters([[1050, 3990, 10], [1050, 2900, 9]]) });
    m.get().cam.camRef.current = { x: 2520, ppv: 0.2, total: TOTAL, y: 0 };
    act(() => { m.get().sel.openPanel({ mode: 'verse', verse: 1050 }); });
    let opened = -1;
    for (let y = 2; y < 302 && opened < 0; y++) {
      const near = pickThreads(/** @type {any} */ (m.g), m.get().cam.camRef.current, m.get().cam.viewFor(), 400, y, 14, 4);
      if (!near.length || near[0].index !== 2) continue;
      act(() => { m.get().sel.handlersRef.current.tap(400, y); });
      opened = m.get().sel.row;
    }
    expect(opened).toBe(2);
    expect(m.get().sel.detail, 'still on the verse').toMatchObject({ kind: 'verse', verse: 1050 });
  });
});

describe('the overlay\'s tap targets (CONTRACTS.md section 4)', () => {
  const book = { kind: 'book', book: 0 };
  const numeral = { kind: 'chapter', book: 0, chapter: 1 };

  it('hitOverlay is null with nothing recorded (today), and finds the top box in device px when there is', () => {
    expect(hitOverlay(null, 10, 10)).toBeNull();
    expect(hitOverlay(/** @type {any} */ ({ v: { DPR: 2 }, hits: [] }), 10, 10)).toBeNull();
    const fs = /** @type {any} */ ({ v: { DPR: 2 }, hits: [
      { x0: 0, y0: 0, x1: 100, y1: 40, hit: book },
      { x0: 20, y0: 0, x1: 60, y1: 40, hit: numeral },
    ] });
    expect(hitOverlay(fs, 15, 10)).toBe(numeral); // css 15 is device 30, inside both: the later box wins
    expect(hitOverlay(fs, 5, 10)).toBe(book);
    expect(hitOverlay(fs, 5, 30)).toBeNull();
  });

  // was "routeOverlayHit routes nothing yet" (the spine's stub); the navigation stream routes it
  // now, and the law it pinned keeps its intent: the tap reaches routeOverlayHit before the line
  // picking, and whatever it handles stops there (goto.test.jsx has each route's own cases)
  it('a tap on a recorded target is routed before the line picking: a book name frames its book', () => {
    expect(routeOverlayHit(/** @type {any} */ (book), /** @type {any} */ ({}))).toBe(false);
    expect(routeOverlayHit(null, null)).toBe(false);
    const { get } = mount();
    get().overlayFrameRef.current = { v: { DPR: 1 }, hits: [{ x0: 0, y0: 0, x1: 800, y1: 360, hit: book }] };
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 1 }); });
    act(() => { get().sel.handlersRef.current.tap(400, 5); });
    // the fixture's one book is the whole canon: the canon at fit, and the tap went no further
    const c = get().cam.camRef.current;
    expect(verseToX(c, 800, 0)).toBeCloseTo(800 * END_GUTTER, 6);
    expect(verseToX(c, 800, TOTAL)).toBeCloseTo(800 * (1 - END_GUTTER), 6);
    // the name's tap closes what was open, as the go-to's book does (s24.4; it once left the line
    // docked over the book); the framed canon above is what shows the tap was the name's
    expect(get().sel.detail, "the name's tap closes the open line").toBeNull();
    // a book is somewhere to look, not a verse the reader went to: no stop of their path
    expect(get().journey.stack).toEqual([]);
  });
});

describe('the go-to (CONTRACTS.md sections 8 and 9)', () => {
  // was "fills the header slot with nothing today" (the spine's stub); the go-to is real now
  // (goto.test.jsx), and the law this keeps is its edge: a host without the web's camera gets the
  // same frozen nothing every render, with every call safe
  it('without the camera there is no go-to: nothing in the slot, the same object every render', () => {
    const { result, rerender } = renderHook(() => useGoTo({ start: { verse: { bookId: 'john', chapter: 3, verse: 16 } } }));
    const first = result.current;
    expect(first).toMatchObject({ button: null, box: null, isOpen: false });
    expect(() => { first.open('John 3:16'); first.close(); }).not.toThrow();
    rerender();
    expect(result.current).toBe(first);
  });
});

/* ideas audit s25.1: the elevator's strip is 24 px to see, 44 px for a finger; in the reach past
   the drawn strip a name or a number there wins, so the wider target steals no tap. */
describe('the elevator is a 44 px target that yields to a number in its reach', () => {
  it('finds the track 44 px in, and lets a number there have its tap', () => {
    const { get } = mount();
    const { sel, elevatorRef, overlayFrameRef } = get();
    elevatorRef.current = { x0: 776, x1: 800, y0: 20, y1: 300, maxY: 500, at: 0, reach: 756 };
    expect(typeof sel.liftAt(790, 150), 'on the drawn strip').toBe('function');
    expect(typeof sel.liftAt(760, 150), 'in the reach').toBe('function');
    expect(sel.liftAt(740, 150), 'past the reach: the web pans').toBeNull();
    overlayFrameRef.current = { v: { DPR: 1 }, hits: [{ x0: 740, x1: 770, y0: 140, y1: 160, hit: { kind: 'chapter', book: 0, chapter: 3 } }] };
    expect(sel.liftAt(760, 150), 'a number in the reach wins').toBeNull();
    expect(typeof sel.liftAt(790, 150), 'the drawn strip is still the track').toBe('function');
  });
});
