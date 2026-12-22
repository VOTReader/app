/* The shared contracts the Scripture Web's feature streams build on (CONTRACTS.md, the spine,
   2026-10-18): the camera's flyTo, the panel API, the lit set, the journey, the overlay's tap
   targets and the go-to's slot. Each stub does today's behaviour; these pin the signatures and the
   mapping onto today's cards, so a stream that fills one in keeps what the others call. */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useWebCamera } from './use-web-camera.js';
import { useWebSelection, panelOf, showsStop, PANEL_MODES, CHOOSER_MOST, isTie } from './use-web-selection.js';
import { pickThreads } from '../../utils/scripture-web/pick.js';
import { useJourney } from './use-journey.js';
import { useGoTo, routeOverlayHit } from './goto.jsx';
import { hitOverlay } from './overlay-renderer.js';
import { railFrame } from './rail-renderer.js';
import { buildVotRail } from '../../utils/scripture-web/personal-graph.js';
import { verseToX, fitPPV, END_GUTTER } from '../../utils/scripture-web/geometry.js';
import { areaOf, webFrame, COVER_MS } from '../../utils/scripture-web/web-frame.js';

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
    const journey = useJourney();
    const resumeRef = React.useRef(null);
    const personalRef = React.useRef(personal);
    const elevatorRef = React.useRef(null);
    const badgeBoxesRef = React.useRef([]);
    const overlayFrameRef = React.useRef(null);
    const railOpts = React.useCallback(() => rails || {}, []);
    const sel = useWebSelection({
      graph: g, mode, density: 'famous', showUnderlay: !!(p && p.showUnderlay), resumeRef,
      camRef: cam.camRef, viewRef: cam.viewRef, focusRef: cam.focusRef, viewFor: cam.viewFor, yFrameFor: cam.yFrameFor,
      personalRef, railOpts, elevatorRef, badgeBoxesRef, overlayFrameRef, flyTo: cam.flyTo, journey, schedule, setAnnounce,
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

  it('group with ids opens the chooser (its rows), with nothing chosen while it asks', () => {
    const { get, setAnnounce } = mount();
    act(() => { get().sel.openPanel({ mode: 'group', ids: [1, 0, 7], label: 'Genesis 1' }); });
    expect(get().sel.detail).toBeNull();
    expect(get().sel.choices.map((c) => c.index)).toEqual([1, 0]);
    expect(get().sel.panel.spec).toMatchObject({ mode: 'group', ids: [1, 0] });
    expect(get().cam.focusRef.current.arc).toBe(-1);
    expect(setAnnounce).toHaveBeenLastCalledWith(expect.stringMatching(/2/));
  });

  it("group with ids carries the chapter it was opened at, for the chooser's zoom row (w3 review)", () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'group', ids: [1, 0], label: '', chapter: 0 }); });
    expect(get().sel.panel.spec).toMatchObject({ mode: 'group', ids: [1, 0], chapter: 0 });
    expect(get().sel.choiceChapter).toBe(0);
    act(() => { get().sel.openPanel({ mode: 'group', ids: [1, 0], label: '' }); });
    expect(get().sel.panel.spec).not.toHaveProperty('chapter');
    expect(get().sel.choiceChapter).toBe(-1);
  });

  it('group with only a chapter opens the chapter sheet', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'group', ids: [], label: 'Genesis 1', chapter: 0 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'chapter', chapterIndex: 0 });
    expect(get().sel.panel.spec).toMatchObject({ mode: 'group', chapter: 0, label: 'Genesis 1' });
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
      group: { mode: 'group', ids: [1], label: '' }, letter: { mode: 'letter', letterKey: 'two/the-wide-path' },
      // exits (exits.js): a "+n" pill's fan chip, its lines by where they go
      exits: { mode: 'exits', ids: [1], label: 'Genesis', key: 'c0-30:r:0-0', side: 'right', books: [0, 0], cell: { lo: 0, hi: 30 } },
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
  it('a verse stop: its verse card, its range whole; a chapter, a line, a letter, a fan chip by their keys', () => {
    expect(showsStop({ open: { mode: 'verse', verse: 12 } }, verse(12))).toBe(true);
    expect(showsStop({ open: { mode: 'verse', verse: 12 } }, verse(13))).toBe(false);
    expect(showsStop({ open: { mode: 'verse', verse: 12, verseEnd: 14 } }, verse(12, 14))).toBe(true);
    expect(showsStop({ open: { mode: 'verse', verse: 12, verseEnd: 14 } }, verse(12)), 'a range is not its first verse').toBe(false);
    expect(showsStop({ open: { mode: 'group', chapter: 5 } }, { kind: 'chapter', chapterIndex: 5 })).toBe(true);
    expect(showsStop({ open: { mode: 'connection', arc: 3 } }, { kind: 'arc', index: 3 })).toBe(true);
    expect(showsStop({ open: { mode: 'connection', arc: 2, prophecy: true } }, { kind: 'arc', index: -1, prophecyIndex: 2 })).toBe(true);
    expect(showsStop({ open: { mode: 'letter', letterKey: 'v1/a' } }, { kind: 'letter', letterKey: 'v1/a' })).toBe(true);
    expect(showsStop({ open: { mode: 'exits', key: 'x' } }, { kind: 'exits', key: 'x' })).toBe(true);
  });
  it('a stop that opens nothing is shown while nothing is; one with no panel recorded is wherever the reader is', () => {
    expect(showsStop({ open: null }, null)).toBe(true);
    expect(showsStop({ open: null }, verse(3))).toBe(false);
    expect(showsStop({}, verse(3))).toBe(true);
    // the chooser or Nearby over it: the panel is elsewhere
    expect(showsStop({ open: { mode: 'verse', verse: 12 } }, verse(12), [{ index: 1 }])).toBe(false);
    expect(showsStop({ open: { mode: 'verse', verse: 12 } }, verse(12), null, true)).toBe(false);
    expect(showsStop(null, verse(12))).toBe(false);
  });
});

describe('panelOf: today\'s open card in the panel\'s terms', () => {
  it('maps every card kind, the chooser, and nothing open', () => {
    expect(panelOf({ kind: 'arc', index: 3 }, null).spec).toEqual({ mode: 'connection', arc: 3 });
    expect(panelOf({ kind: 'link', index: 2 }, null).spec).toEqual({ mode: 'connection', arc: 2, myWeb: 'link' });
    expect(panelOf({ kind: 'underlay', index: 4 }, null).spec).toEqual({ mode: 'connection', arc: 4, myWeb: 'underlay' });
    expect(panelOf({ kind: 'verse', verse: 12 }, null).spec).toEqual({ mode: 'verse', verse: 12 });
    expect(panelOf({ kind: 'chapter', chapterIndex: 5, book: { title: 'Isaiah' }, chapter: 53 }, null).spec)
      .toEqual({ mode: 'group', ids: [], label: 'Isaiah 53', chapter: 5 });
    expect(panelOf({ kind: 'bundle', label: 'Isaiah 53' }, null).spec).toEqual({ mode: 'group', ids: [], label: 'Isaiah 53' });
    expect(panelOf(null, [{ index: 4 }, { index: 9 }]).spec).toEqual({ mode: 'group', ids: [4, 9], label: '' });
    expect(panelOf(null, null)).toBeNull();
    expect(panelOf(null, [])).toBeNull();
  });

  /* GL review 2026-10-18 (finding 6): a chooser row for a prophecy pair that is no OpenBible arc
     reads index -1, and the group's ids are arc ids: -1 handed on is an id no reader can index. */
  it('a group names only OpenBible arcs: a chooser row for a lone prophecy pair is in its rows, not its ids', () => {
    const rows = [{ index: 4 }, { index: -1, prophecy: true, prophecyIndex: 2 }, { index: 9 }];
    const p = panelOf(null, rows);
    expect(p.spec).toEqual({ mode: 'group', ids: [4, 9], label: '' });
    expect(p.info).toBe(rows);
    // a chooser of lone pairs only: no arc to name, the rows still say what it holds
    expect(panelOf(null, [{ index: -1, prophecy: true, prophecyIndex: 0 }]).spec).toEqual({ mode: 'group', ids: [], label: '' });
    // the card of one: the pair by its index, flagged (the panel's connection spec)
    expect(panelOf({ kind: 'arc', index: -1, prophecy: true, prophecyIndex: 2 }, null).spec)
      .toEqual({ mode: 'connection', arc: 2, prophecy: true });
  });

  it('a prophecy pair with no arc names the pair; a letter names its key', () => {
    expect(panelOf({ kind: 'arc', index: -1, prophecyIndex: 2 }, null).spec).toEqual({ mode: 'connection', arc: 2, prophecy: true });
    expect(panelOf({ kind: 'letter', letterKey: 'three/i-am-risen' }, null).spec).toEqual({ mode: 'letter', letterKey: 'three/i-am-risen' });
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

  it('Follow still lands on the far foot at the same zoom, through flyTo, and offers the way back', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 1 }); });
    const info = get().sel.detail;
    expect(info.far).toBe('from'); // the camera sat nearer verse 300 when it opened
    const ppv = get().cam.camRef.current.ppv; // the zoom the opening framed
    act(() => { get().sel.followThread(info); });
    // the camera centres the far foot, which stands at the verse's middle (w3 review, round 2)
    expect(get().cam.camRef.current.x).toBeCloseTo(200.5, 6);
    expect(get().cam.camRef.current.ppv).toBe(ppv);
    // the arrival is a stop (2026-11-03): the verse, its thread in chosen, the way back a step of the trail
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 200 });
    expect(get().cam.focusRef.current.arc).toBe(1);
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
    open({ mode: 'connection', arc: 1 });
    const c = get().cam.camRef.current;
    expect(get().cam.viewRef.current.W).toBe(500);
    const a = verseToX(c, 500, 200), b = verseToX(c, 500, 300 + 1);
    expect(a).toBeGreaterThan(0.09 * 500);
    expect(b).toBeLessThan(500 - 0.09 * 500);
    expect(a).toBeCloseTo(500 - b, 0); // centred in the 500 px beside the panel, not on the canvas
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

  it('Isaiah to Revelation 13 frames whole beside the panel; Follow keeps the far foot in and the zoom', () => {
    const m = pc({ x: 18000, ppv: 2 }, [[18000, TOTAL - 300, 50]]);
    m.open({ mode: 'connection', arc: 2 });
    const info = m.get().sel.detail;
    expect(info.far).toBe('to');
    for (const v of [18000, TOTAL - 300]) {
      expect(across(m, v)).toBeGreaterThan(0.05);
      expect(across(m, v)).toBeLessThan(0.99);
    }
    const z = zoom(m);
    act(() => { m.get().sel.followThread(info); });
    expect(across(m, TOTAL - 300)).toBeGreaterThan(0.1);
    expect(across(m, TOTAL - 300)).toBeLessThan(1 - END_GUTTER);
    expect(zoom(m)).toBeCloseTo(z, 9);
  });

  it('Genesis 1:1 to Revelation 22:21 frames whole too: no thread is wider than the web beside its panel', () => {
    const m = pc({ x: 30800, ppv: 4 }, [[0, TOTAL - 1, 90]]);
    m.open({ mode: 'connection', arc: 2 });
    expect(across(m, 0)).toBeGreaterThanOrEqual(END_GUTTER);
    expect(across(m, TOTAL - 1)).toBeLessThanOrEqual(1 - END_GUTTER);
    expect(m.get().sel.returnTo, 'zoomed out: the way back is offered').toMatchObject({ label: 'Genesis 1:' + TOTAL });
  });

  /* w3 review, round 2: Follow handed bringIn the bare verse index, the left edge of the verse's
     cell, while the foot stands at its middle (v + 0.5, as frameFound has it). */
  it("Follow and a row's Follow centre the far foot itself at deep zoom", () => {
    const m = pc({ x: 5000, ppv: 60 }, [[5000, 9000, 40]]);
    m.open({ mode: 'verse', verse: 5000 });
    const z = zoom(m);
    act(() => { m.get().sel.followRow({ index: 2, hereVerse: 5000, otherVerse: 9000 }); });
    expect(zoom(m)).toBeCloseTo(z, 9);
    expect(across(m, 9000)).toBeCloseTo(0.5, 2);
    // the line's own Follow walks it back, as deep: the arrival is the verse, so the line opens again
    act(() => { m.get().sel.openPanel({ mode: 'connection', arc: 2 }, { frame: false }); });
    const info = Object.assign({}, m.get().sel.detail, { far: 'from' });
    act(() => { m.get().sel.followThread(info); });
    expect(zoom(m)).toBeCloseTo(z, 9);
    expect(across(m, 5000)).toBeCloseTo(0.5, 2);
  });

  it('the way back shows the verses that were left, panel closed or still open', () => {
    for (const closed of [true, false]) {
      const m = pc({ x: 18000, ppv: 20 }, [[18000, 26000, 50]]);
      m.open({ mode: 'connection', arc: 2 });
      expect(zoom(m), 'PRECONDITION: the thread zoomed the web out').toBeLessThan(zoomAt(20) / 2);
      if (closed) { act(() => { m.get().sel.closeCards(); }); m.get().cam.coverTo({ right: 0, bottom: 0 }, true); }
      act(() => { m.get().sel.returnBack(); });
      expect(m.get().cam.camRef.current.x).toBeCloseTo(18000, 6);
      expect(zoom(m)).toBeCloseTo(zoomAt(20), 6);
    }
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

describe('a row\'s Follow and the zoom row (the panel stream)', () => {
  it('followRow arrives at the end the row names: its verse opens there, the row\'s thread chosen', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 200 }); });
    act(() => { get().sel.followRow({ index: 1, hereVerse: 200, otherVerse: 300 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 300 });
    expect(get().cam.camRef.current.x).toBeCloseTo(300.5, 6); // the foot, at the verse's middle
    // its thread in stays chosen; the verse's own threads light round it, as verse mode's do
    expect(get().cam.focusRef.current).toMatchObject({ arc: 1, range: [300, 300] });
    expect(get().journey.stack.map((e) => e.verse)).toEqual([200, 300]);
    // a row that names no thread does nothing
    act(() => { get().sel.followRow({ index: 99, hereVerse: 0, otherVerse: 1 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 300 });
  });

  it('zoomTo closes the panel and fits the chapter across the web', () => {
    const { get } = mount({ panel: 300 });
    act(() => { get().sel.openPanel({ mode: 'group', ids: [1, 0], label: '' }); });
    expect(get().sel.choices).toHaveLength(2);
    act(() => { get().sel.zoomTo(0); });
    expect(get().sel.choices).toBeNull();
    expect(get().sel.detail).toBeNull();
    expect(get().cam.focusRef.current).toMatchObject({ arc: -1, range: null, lit: null });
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

/* w3 review, round 2: the chooser's "Zoom to" took the chapter under the tap's x, and a tap high
   on long threads is over a chapter none of them touches: zooming there sent them all off screen. */
describe("the chooser's Zoom to, from a tap", () => {
  const cam = { x: 2520, ppv: 0.2 };
  /** Tap down the column at x until the chooser opens; y -1 when it never did. Every tap is made
   *  from the same untouched frame: a tap that finds one thread opens it and frames it (frameFound
   *  flies the camera), and while it is chosen only its lit threads are targets (pick.js
   *  focusedPickFilter, A1), so the scan closes it and puts the camera back before the next tap. */
  const tapAt = (more, x, ys) => {
    const m = mount({ make: graphChapters(more) });
    for (const y of ys) {
      act(() => { m.get().sel.closeCards(); });
      m.get().cam.camRef.current = Object.assign({ total: TOTAL, y: 0 }, cam);
      act(() => { m.get().sel.handlersRef.current.tap(x, y); });
      if (m.get().sel.choices) return { m, y };
    }
    return { m, y: -1 };
  };

  it('a tap high over a chapter the threads do not touch zooms where their feet stand, the nearer first', () => {
    // two threads a few verses apart, from chapter 10 to chapter 39, crossing high over chapter 25
    const { m, y } = tapAt([[1050, 3990, 10], [1060, 3980, 9]], 400, Array.from({ length: 300 }, (_, i) => 2 + i));
    expect(y, 'the tap found the crossing').toBeGreaterThan(0);
    expect(m.get().cam.viewFor().base - y, 'high over the baseline').toBeGreaterThan(100);
    expect(m.get().sel.choices.map((c) => c.index).sort()).toEqual([2, 3]);
    // under the tap is chapter 25; chapters 10 and 39 hold two feet each, and 39 is the nearer
    expect(m.get().sel.choiceChapter).toBe(39);
  });

  /* w3 review, round 2: the tap asked the pick for 4 threads, so a dense crossing always read "4
     threads close together" and "Strongest first" sorted only the 4 nearest. */
  it('a tap lists up to CHOOSER_MOST threads under it, and says when the list is the nearest of more', () => {
    const fan = (n) => Array.from({ length: n }, (_, k) => [1050 + k, 3990 - k, 10 + k]);
    const ys = Array.from({ length: 300 }, (_, i) => 2 + i);
    const six = tapAt(fan(6), 400, ys).m.get().sel;
    expect(six.choices).toHaveLength(6);
    expect(six.choiceCut).toBe(false);
    // s27.3: exactly CHOOSER_MOST is all of them, not "the nearest" of more
    const eight = tapAt(fan(8), 400, ys).m.get().sel;
    expect(eight.choices).toHaveLength(8);
    expect(eight.choiceCut).toBe(false);
    const ten = tapAt(fan(10), 400, ys).m.get().sel;
    expect(CHOOSER_MOST).toBe(8);
    expect(ten.choices).toHaveLength(CHOOSER_MOST);
    expect(ten.choiceCut).toBe(true);
  });

  it('a tap down among the feet zooms to the chapter under it', () => {
    // the feet stand at the end of chapter 39; the tap is a fraction of a verse into chapter 40
    const x = (4000.3 - cam.x) * cam.ppv + 400;
    const base = webFrame({ W: 800, H: 360, DPR: 1 }, false, cam.ppv).base;
    const { m, y } = tapAt([[1050, 3999, 10], [1060, 3998, 9]], x, [base - 12, base - 8, base - 5]);
    expect(y, 'the tap opened the chooser').toBeGreaterThan(0);
    expect(m.get().sel.choiceChapter).toBe(40);
  });
});

/* w4 device check (finding 7): on a dense field under a fingertip a second thread was within 8 px
   of almost every tap, so a dozen taps at the overview, 30x and 40x all opened "The 8 nearest
   threads" and none chose its line. A tap clearly nearer one line chooses it; a real tie asks.
   C5 holds: every line is still tappable, nearer to it than to any other, or from the chooser. */
describe('a tap clearly nearest one line chooses it; a tie asks (w4)', () => {
  it('isTie: a second within 8 px is a tie unless the nearest is twice as near and 3 px nearer', () => {
    expect(isTie(1, 3, 1), '2 px apart').toBe(true);
    expect(isTie(0, 2, 1), 'on one line, the other 2 px off').toBe(true);
    expect(isTie(1, 5, 1)).toBe(false);
    expect(isTie(2, 9, 1), 'no second within 8 px').toBe(false);
    expect(isTie(3 * 2.6, 7 * 2.6, 2.6), 'device px on a phone: 3 and 7 CSS px').toBe(false);
    expect(isTie(4 * 2.6, 7 * 2.6, 2.6), '4 and 7: not twice as near').toBe(true);
  });

  it('down a column over two threads: a tap clearly nearer one chooses it outright, a tie opens the chooser', () => {
    // two threads 40 verses apart at each foot, their crowns over the same column 8 px apart
    const m = mount({ make: graphChapters([[1050, 3990, 10], [1090, 3950, 9]]) });
    const cam = { x: 2520, ppv: 0.2 };
    let direct = 0, asked = 0;
    for (let y = 2; y < 302; y++) {
      act(() => { m.get().sel.closeCards(); });
      m.get().cam.camRef.current = Object.assign({ total: TOTAL, y: 0 }, cam);
      const near = pickThreads(/** @type {any} */ (m.g), m.get().cam.camRef.current, m.get().cam.viewFor(), 400, y, 14, CHOOSER_MOST);
      if (near.length < 2 || near[1].distance > 8) continue;
      const tie = isTie(near[0].distance, near[1].distance, 1);
      act(() => { m.get().sel.handlersRef.current.tap(400, y); });
      const { choices, detail } = m.get().sel;
      if (tie) {
        asked++;
        expect(choices && choices.length, 'y ' + y + ': a tie asks').toBe(2);
      } else {
        direct++;
        expect(choices, 'y ' + y + ': ' + near[0].distance.toFixed(1) + ' against ' + near[1].distance.toFixed(1)).toBeNull();
        expect(detail && detail.index, 'y ' + y + ': the nearest is chosen').toBe(near[0].index);
      }
    }
    expect(direct, 'taps clearly nearer one line (the chooser opened on every one before)').toBeGreaterThan(0);
    expect(asked, 'taps at the crossing').toBeGreaterThan(0);
  });
});

describe('the overlay\'s tap targets (CONTRACTS.md section 4)', () => {
  const book = { kind: 'book', book: 0 };
  const pill = { kind: 'pill', ids: [1], label: 'Genesis 1' };

  it('hitOverlay is null with nothing recorded (today), and finds the top box in device px when there is', () => {
    expect(hitOverlay(null, 10, 10)).toBeNull();
    expect(hitOverlay(/** @type {any} */ ({ v: { DPR: 2 }, hits: [] }), 10, 10)).toBeNull();
    const fs = /** @type {any} */ ({ v: { DPR: 2 }, hits: [
      { x0: 0, y0: 0, x1: 100, y1: 40, hit: book },
      { x0: 20, y0: 0, x1: 60, y1: 40, hit: pill },
    ] });
    expect(hitOverlay(fs, 15, 10)).toBe(pill); // css 15 is device 30, inside both: the later box wins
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
    expect(get().journey.stack.map((e) => e.label)).toEqual(['Genesis']);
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
   the drawn strip a pill or a chip there wins, so the wider target steals no tap. */
describe('the elevator is a 44 px target that yields to a pill in its reach', () => {
  it('finds the track 44 px in, and lets a pill there have its tap', () => {
    const { get } = mount();
    const { sel, elevatorRef, overlayFrameRef } = get();
    elevatorRef.current = { x0: 776, x1: 800, y0: 20, y1: 300, maxY: 500, at: 0, reach: 756 };
    expect(typeof sel.liftAt(790, 150), 'on the drawn strip').toBe('function');
    expect(typeof sel.liftAt(760, 150), 'in the reach').toBe('function');
    expect(sel.liftAt(740, 150), 'past the reach: the web pans').toBeNull();
    overlayFrameRef.current = { v: { DPR: 1 }, hits: [{ x0: 740, x1: 770, y0: 140, y1: 160, hit: { kind: 'pill', ids: [], label: '3' } }] };
    expect(sel.liftAt(760, 150), 'a pill in the reach wins').toBeNull();
    expect(typeof sel.liftAt(790, 150), 'the drawn strip is still the track').toBe('function');
  });
});
