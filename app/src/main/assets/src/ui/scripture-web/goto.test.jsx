/* The go-to (A2, spec section 4.5, r3-04) wired as the screen wires it: the camera, the frame
   loop, the journey, the selection and useGoTo, rendered into a root, with a frame loop the test
   steps (requestAnimationFrame queued, tick() runs it). The words are read by the app's own
   parser over its own tables (search-data.js). */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { render, renderHook, act, fireEvent, cleanup } from '@testing-library/react';
import { useWebCamera } from './use-web-camera.js';
import { useWebSelection } from './use-web-selection.js';
import { useJourney } from './use-journey.js';
import { useFrameScheduler } from './use-frame-scheduler.js';
import { useGoTo, routeOverlayHit, gotoBoxPlace, GOTO_BOX_W, GOTO_BOX_TOP, GOTO_BOX_MIN, GOTO_HINT } from './goto.jsx';
import { useWebKeys } from './use-web-keys.js';
import { WebPanel } from './web-panel.jsx';
import { verseToX, fitPPV, maxZoomFor, PPV_MAX_CSS } from '../../utils/scripture-web/geometry.js';
import { focusState } from '../../utils/scripture-web/focus-state.js';
import { NO_FILTERS, filterMasks, setFilterMasks } from '../../utils/scripture-web/filters.js';
import { prophecySet } from '../../utils/scripture-web/frame-set.js';

let prevData;
beforeAll(async () => {
  prevData = window.VotSearchData;
  await import('../../search/search-tables.fixture.js');   // sets window.VotSearchData
});
afterAll(() => { window.VotSearchData = prevData; });

let rafQueue = [], clock = 0;
const tick = (ms = 16) => {
  clock += ms;
  const q = rafQueue; rafQueue = [];
  act(() => { for (const cb of q) cb(clock); });
};
const settle = (cap = 400) => { let n = 0; while (rafQueue.length && n++ < cap) tick(); };
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
beforeEach(() => {
  rafQueue = []; clock = 1000;
  vi.stubGlobal('requestAnimationFrame', (cb) => { rafQueue.push(cb); return rafQueue.length; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const TOTAL = 31102;
/* One book of one chapter (the whole canon) and three threads: 0 joins verse 100 to 20100, 1 joins
   200 to 300 (the strongest), 2 joins 100 to 300. */
const graph = () => ({
  total: TOTAL, count: 3, buckets: [{ off: 0, len: 3, off20: 3, off10: 3, segments: 8, chunks: [[100, 20100]] }],
  books: [{ id: 'genesis', title: 'Genesis', abbr: 'Gen' }],
  chapters: [[0, 1, 0, TOTAL]], chapterOfVerse: new Uint16Array(TOTAL),
  from: new Uint16Array([100, 200, 100]), to: new Uint16Array([20100, 300, 300]), votes: new Int16Array([7, 30, 12]),
  votEdges: [], prophecy: [], votLinks: [], chunkSize: 256,
});

/**
 * The web, as the screen wires it; `api.current` is every hook's latest answer.
 * @param {{ start?: any, cam?: { x: number, ppv: number }, keys?: boolean, frame?: { W: number, H: number, DPR: number }, web?: any, sheet?: boolean, masks?: any, mode?: string, translation?: string, density?: { current: import('../../utils/scripture-web/decode.js').Density } }} [opts]
 *   keys: the root's onKeyDown is the web's own (use-web-keys.js), not a spy; frame: the canvas in
 *   device px (default an 800x600 PC frame); web: the graph (default graph()); sheet: the panel's
 *   own docked panel (web-panel.jsx) renders for what is open, as the screen renders it (its focus
 *   hand-back with it); density: the
 *   density box ({ current }) the web reads at each render (default Famous), changed then redrawn
 *   with the returned redraw(); masks: the filters' own, put in force on the graph as web-filters.jsx does;
 *   mode: the go-to's own ('personal' is My Web)
 */
function mountWeb({ start, cam = { x: 15551, ppv: 8 }, keys = false, frame = { W: 800, H: 600, DPR: 1 }, web, sheet = false, masks = null, mode = 'canonical', translation = 'nkjv',
  density: densityBox = { current: 'famous' } } = {}) {
  const g = web || graph();
  if (masks) setFilterMasks(g, masks);
  const api = { current: /** @type {any} */ (null) };
  const setAnnounce = vi.fn();
  const rootKeys = vi.fn();
  function Web() {
    const density = densityBox.current;
    const frames = useFrameScheduler();
    const modeRef = React.useRef('canonical');
    const camera = useWebCamera({ graph: g, density, modeRef, schedule: frames.schedule, animate: frames.animate });
    if (!camera.camRef.current) {
      camera.setCanvas({ ...frame });
      camera.camRef.current = { x: cam.x, ppv: cam.ppv, total: TOTAL, y: 0 };
    }
    const journey = useJourney({ flyTo: camera.flyTo, seekTo: camera.seekTo });
    const resumeRef = React.useRef(null), wayRef = React.useRef([]);
    const personalRef = React.useRef(null);
    const elevatorRef = React.useRef(null);
    const overlayFrameRef = React.useRef(null);
    const rootRef = React.useRef(null);
    const railOpts = React.useCallback(() => ({}), []);
    const sel = useWebSelection({
      graph: g, mode: 'canonical', density, showUnderlay: false, resumeRef,
      camRef: camera.camRef, viewRef: camera.viewRef, focusRef: camera.focusRef, viewFor: camera.viewFor, yFrameFor: camera.yFrameFor,
      personalRef, railOpts, elevatorRef, overlayFrameRef, flyTo: camera.flyTo, seekTo: camera.seekTo, isFramed: camera.isFramed, journey, schedule: frames.schedule, setAnnounce,
    });
    const goTo = useGoTo({ graph: g, flyTo: camera.flyTo, seekTo: camera.seekTo, openPanel: sel.openPanel, openRow: sel.openRow, journey, lightThreads: sel.lightThreads, setAnnounce, start,
      closePanel: sel.closeCards, density, translation, mode, camRef: camera.camRef, viewRef: camera.viewRef,
      focusRef: camera.focusRef, onFrame: frames.onFrame, rootRef });
    const none = React.useRef(null);
    const web = useWebKeys({
      graph: g, guideOpen: false, emptyShown: false, listOpen: sel.listOpen, detail: sel.detail, tip: null,
      closeGuide: () => {}, dismissEmpty: () => {}, closeCards: sel.closeCards, camRef: camera.camRef, camVRef: none,
      lastRailRef: none, viewRef: camera.viewRef, focusRef: camera.focusRef, modeRef, personalRef, zoomCapFor: () => 1e9, yFrameFor: camera.yFrameFor,
      resetView: () => {}, onBack: rootKeys, dropHover: () => {}, setAnnounce, schedule: frames.schedule,
      cancelFly: camera.cancelFly, goTo: keys ? goTo : null,
    });
    api.current = { cam: camera, sel, journey, goTo, frames, overlayFrameRef };
    return (
      <div className="sw-root" ref={rootRef} tabIndex={0} onKeyDown={keys ? web.onKeyDown : rootKeys} onFocus={web.onFocus}>
        <div className="sw-controls">{goTo.button}</div>
        {goTo.box}
        {sheet && (sel.detail || sel.listOpen) ? (
          <WebPanel graph={g} mode="canonical" density={density} masks={masks} row={sel.row} onRow={sel.openRow} listOpen={sel.listOpen} listItems={sel.listItems} way={wayRef.current}
            detail={sel.detail} journey={journey} lensOn={false} onClose={sel.closeCards}
            onChoose={sel.commitFound} openPanel={sel.openPanel} followThread={sel.followThread} followRow={sel.followRow}
            zoomTo={sel.zoomTo} onOpen={() => {}} lightThreads={sel.lightThreads} />
        ) : null}
      </div>
    );
  }
  const view = render(<Web />);
  const redraw = () => act(() => { view.rerender(<Web />); });
  return { ...view, g, api, setAnnounce, rootKeys, redraw, get: () => api.current };
}

const box = (c) => c.querySelector('.sw-goto');
const input = (c) => /** @type {HTMLInputElement} */ (c.querySelector('.sw-goto-input'));
const rowTexts = (c) => Array.from(c.querySelectorAll('.sw-goto-row')).map((r) => r.getAttribute('aria-label')); // WA5: the rows are two lines; their names keep the words apart

describe('the go-to box (spec 4.5)', () => {
  it('the search button opens it, with the keyboard in it; nothing typed, the verses with the most threads are offered', () => {
    const { container, getByRole } = mountWeb();
    expect(box(container), 'at rest: no box').toBeNull();
    fireEvent.click(getByRole('button', { name: /go to a book, chapter or verse/i }));
    expect(box(container)).toBeTruthy();
    expect(document.activeElement).toBe(input(container));
    // 12-22: it opened on an empty box with a hint, nothing for a reader with no place in mind
    expect(container.querySelector('.sw-goto-head').textContent).toBe('Most connected');
    expect(rowTexts(container)).toHaveLength(4);
    expect(rowTexts(container).slice(0, 2).sort(), 'the two verses with two threads').toEqual(['Genesis 1:101', 'Genesis 1:301']);
    expect(container.querySelector('.sw-goto-hint'), 'rows to choose: no hint').toBeNull();
    // offers, not a guess at what is typed: Enter takes none until one is chosen
    expect(container.querySelector('.sw-goto-row.is-sel')).toBeNull();
    fireEvent.keyDown(input(container), { key: 'Enter' });
    expect(box(container), 'Enter on nothing goes nowhere').toBeTruthy();
    fireEvent.keyDown(input(container), { key: 'ArrowUp' });
    const rows = container.querySelectorAll('.sw-goto-row');
    expect(rows[rows.length - 1].classList.contains('is-sel'), 'up from none is the last').toBe(true);
  });

  it('nothing typed, the places the reader has been come first, the newest at the top', async () => {
    const { container, get } = mountWeb();
    for (const place of ['Gen 1:1', 'Gen 1:7']) {
      act(() => { get().goTo.open(); });
      fireEvent.change(input(container), { target: { value: place } });
      fireEvent.keyDown(input(container), { key: 'Enter' });
      settle(); await flush();
    }
    act(() => { get().goTo.open(); });
    expect(Array.from(container.querySelectorAll('.sw-goto-head')).map((h) => h.textContent)).toEqual(['Where you have been', 'Most connected']);
    expect(rowTexts(container).slice(0, 2)).toEqual(['Genesis 1:7', 'Genesis 1:1']);
  });

  it('suggests live as it is typed, through the app\'s own parser; the arrows move the choice', () => {
    const { container, get } = mountWeb();
    act(() => { get().goTo.open(); });
    fireEvent.change(input(container), { target: { value: 'Gen 1:1' } });
    const rows = rowTexts(container);
    expect(rows[0]).toBe('Genesis 1:1');
    expect(rows[rows.length - 1]).toBe('Genesis 1, whole chapter');
    expect(rows.length).toBeLessThanOrEqual(5);
    const sel = () => Array.from(container.querySelectorAll('.sw-goto-row')).findIndex((r) => r.classList.contains('is-sel'));
    expect(sel()).toBe(0);
    expect(input(container).getAttribute('aria-activedescendant')).toBe('sw-goto-opt-0');
    // WEB3 (w-goto): Enter's pick from the start, but the rows stay plain until the arrows choose
    const list = () => container.querySelector('.sw-goto-list');
    expect(list().classList.contains('is-moved')).toBe(false);
    fireEvent.keyDown(input(container), { key: 'ArrowDown' });
    expect(sel()).toBe(1);
    expect(list().classList.contains('is-moved'), 'the arrows chose: the row is filled').toBe(true);
    fireEvent.keyDown(input(container), { key: 'ArrowUp' });
    fireEvent.keyDown(input(container), { key: 'ArrowUp' });
    expect(sel(), 'up from the first is the last').toBe(rows.length - 1);
  });

  /* w4 (the phone stream): on the phone in landscape the soft keyboard takes about half of the
     411 px root, and the box with three rows, a hairline and the hint ran 27 px under it (the
     stand-in shot s07k). 12-22: under rows it said nothing the field's own placeholder had not, so it
     stands only where there are none (.sw-goto-scroll, goto CSS, still scrolls whatever is there). */
  it('compact: three rows; the hint, in the one scroll, only where there is no row to choose', () => {
    const phone = { W: Math.round(891 * 2.625), H: Math.round(411 * 2.625), DPR: 2.625 };
    const { container, get } = mountWeb({ frame: phone });
    act(() => { get().goTo.open(); });
    expect(box(container).classList.contains('is-compact')).toBe(true);
    expect(rowTexts(container).length, 'nothing typed: three offers').toBe(3);
    fireEvent.change(input(container), { target: { value: 'Gen 1:1' } });
    expect(rowTexts(container).length, 'the phone takes three rows').toBe(3);
    expect(container.querySelector('.sw-goto-hint'), 'rows to choose: nothing under them').toBeNull();
    fireEvent.change(input(container), { target: { value: 'Zzyzx' } });
    expect(rowTexts(container)).toEqual([]);
    const hint = container.querySelector('.sw-goto-hint');
    expect(hint.textContent, 'nothing it can name: said, with what to type').toBe('No place by that name. ' + GOTO_HINT + '.');
    expect(hint.parentElement.classList.contains('sw-goto-scroll')).toBe(true);
    cleanup();
    const pc = mountWeb();
    act(() => { pc.get().goTo.open(); });
    fireEvent.change(input(pc.container), { target: { value: 'Gen 1:1' } });
    expect(rowTexts(pc.container).length).toBeGreaterThan(0);
    expect(pc.container.querySelector('.sw-goto-hint')).toBeNull();
  });

  /* a keyboard taller than the stand-in leaves less than three rows: the list scrolls in the box
     (goto CSS), and the chosen row is kept in view as the arrows move it */
  it('the chosen row is kept in view as the arrows move it (the list scrolls when the keyboard leaves less room)', () => {
    const into = vi.fn();
    const had = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
    Element.prototype.scrollIntoView = function (o) { into(this, o); };
    try {
      const { container, get } = mountWeb();
      act(() => { get().goTo.open(); });
      fireEvent.change(input(container), { target: { value: 'Gen 1:1' } });
      into.mockClear();
      fireEvent.keyDown(input(container), { key: 'ArrowDown' });
      const rows = container.querySelectorAll('.sw-goto-row');
      expect(into).toHaveBeenCalledWith(rows[1], { block: 'nearest' });
    } finally {
      if (had) Object.defineProperty(Element.prototype, 'scrollIntoView', had);
      else delete Element.prototype.scrollIntoView;
    }
  });

  it('a verse row takes its text when the Bible corpus lands while the box is open (it loads lazily)', () => {
    let version = 0, loaded = false;
    const subs = new Set();
    vi.stubGlobal('__bibleCorpus', {
      subscribe: (cb) => { subs.add(cb); return () => subs.delete(cb); },
      getVersion: () => version, get loaded() { return loaded; },
    });
    vi.stubGlobal('resolveVerseText', (r) => (loaded && r.bookId === 'genesis' && r.chapter === 1 && r.verse === 1 ? 'In the beginning' : ''));
    const { container, get } = mountWeb();
    act(() => { get().goTo.open(); });
    fireEvent.change(input(container), { target: { value: 'Gen 1:1' } });
    expect(rowTexts(container)[0], 'no corpus yet: the reference alone').toBe('Genesis 1:1');
    act(() => { loaded = true; version = 1; for (const cb of subs) cb(); });
    expect(rowTexts(container)[0]).toBe('Genesis 1:1, In the beginning');
  });

  it('and turns to the chosen Bible when that lands (the app draws again then)', () => {
    const W = /** @type {any} */ (window);
    vi.stubGlobal('resolveVerseText', () => 'In the beginning');
    vi.stubGlobal('translateVerse', (_b, _ch, v, code) => (code === 'kjv' && W.BIBLE_KJV ? 'KJV' : v.text));
    const { container, get, redraw } = mountWeb({ translation: 'kjv' });
    act(() => { get().goTo.open(); });
    fireEvent.change(input(container), { target: { value: 'Gen 1:1' } });
    expect(rowTexts(container)[0]).toBe('Genesis 1:1, In the beginning');
    try {
      W.BIBLE_KJV = { genesis: { 1: [{ n: 1, text: 'KJV' }] } };
      redraw();
      expect(rowTexts(container)[0]).toBe('Genesis 1:1, KJV');
    } finally { delete W.BIBLE_KJV; }
  });

  it('Enter on a verse: the box closes, the camera frames it, its threads light, verse mode opens; its first path has the one stop', async () => {
    const { container, get, setAnnounce } = mountWeb();
    act(() => { get().goTo.open(); });
    fireEvent.change(input(container), { target: { value: 'Genesis 1:101' } });
    fireEvent.keyDown(input(container), { key: 'Enter' });
    expect(box(container)).toBeNull();
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 100 });
    expect(Array.from(get().cam.focusRef.current.lit).sort()).toEqual([0, 2]);
    expect(setAnnounce).toHaveBeenLastCalledWith('Genesis 1:101, 2 connections');
    settle();
    await flush();
    const cam = get().cam.camRef.current;
    // a verse is shown on the whole web, where all of its threads are seen
    expect(cam.ppv).toBeCloseTo(fitPPV(cam, 800), 9);
    expect(get().journey.stack.map((e) => e.label), 'the verse the view happened to be centred on is no stop').toEqual(['Genesis 1:101']);
  });

  /* w4 interaction hunt: a range lit its threads, then opened verse mode on its first verse, whose
     own lit set took over as the panel came: the live region said the range's count, the web lit
     the first verse's. The panel opens on the range, and what it lights, what it lists and the
     announcement agree. */
  it('Enter on a range: the panel opens on the range, the range lit; the list and the announcement agree', async () => {
    const { container, get, setAnnounce } = mountWeb({ sheet: true });
    act(() => { get().goTo.open('Genesis 1:101-201'); });
    fireEvent.keyDown(input(container), { key: 'Enter' });
    settle(); await flush();
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 100, verseEnd: 200 });
    expect(Array.from(get().cam.focusRef.current.lit).sort(), 'the range: 1 starts at its last verse').toEqual([0, 1, 2]);
    expect(setAnnounce).toHaveBeenLastCalledWith('Genesis 1:101-201, 3 connections');
    expect(container.querySelector('.sw-panel-title').textContent).toBe('Genesis 1:101-201');
    expect(container.querySelector('.sw-vlist-title').textContent).toBe('Connected verses · 3');
    expect(get().sel.panel.spec).toEqual({ mode: 'verse', verse: 100, verseEnd: 200 });
  });

  it('Enter on a chapter frames it at about 70 % with its group open; on a book, the book fills the frame', async () => {
    const { container, get } = mountWeb();
    act(() => { get().goTo.open('Genesis 1'); });
    expect(rowTexts(container)[0]).toBe('Genesis 1, whole chapter');
    fireEvent.keyDown(input(container), { key: 'Enter' });
    expect(get().sel.detail).toMatchObject({ kind: 'chapter', chapterIndex: 0 });
    settle(); await flush();
    const cam = get().cam.camRef.current;
    // 70 % of the frame is the chapter: the camera is zoomed OUT past fit, clamped back to fit
    expect(cam.ppv).toBeCloseTo(fitPPV(cam, 800), 9);
  });

  it('a short chapter is framed at the zoom ceiling, centred, not at 70 % (the ceiling wins; CONTRACTS.md deviation)', async () => {
    // Genesis 2 is two verses: 70 % of an 800 px frame would be 280 px a verse, past the 44 CSS
    // px a verse the camera stops at (geometry.js maxZoomFor), so it lands at the ceiling: 88 px,
    // 11 % of the frame, on the chapter's centre
    const g = graph();
    g.chapters = [[0, 1, 0, 15550], [0, 2, 15550, 2], [0, 3, 15552, TOTAL - 15552]];
    g.chapterOfVerse = new Uint16Array(TOTAL).map((_, v) => (v < 15550 ? 0 : v < 15552 ? 1 : 2));
    const { container, get } = mountWeb({ web: g, cam: { x: 3000, ppv: 1 } });
    act(() => { get().goTo.open('Genesis 2'); });
    expect(rowTexts(container)[0]).toBe('Genesis 2, whole chapter');
    fireEvent.keyDown(input(container), { key: 'Enter' });
    settle(); await flush();
    const cam = get().cam.camRef.current;
    const ceiling = fitPPV(cam, 800) * maxZoomFor(TOTAL, 800);
    expect(ceiling).toBeCloseTo(PPV_MAX_CSS, 9);
    expect(0.7 * 800 / 2, 'what 70 % asks').toBeGreaterThan(ceiling);
    expect(cam.ppv).toBeCloseTo(ceiling, 9);
    expect(cam.x, 'centred on the chapter').toBeCloseTo(15551, 6);
  });

  it('Escape in the box closes it and goes no further; a press outside closes it too', () => {
    const { container, get, rootKeys } = mountWeb();
    act(() => { get().goTo.open(); });
    fireEvent.keyDown(input(container), { key: 'Escape' });
    expect(box(container)).toBeNull();
    expect(rootKeys, 'the root never saw the Escape the box took').not.toHaveBeenCalled();
    act(() => { get().goTo.open(); });
    expect(box(container)).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(box(container)).toBeNull();
  });

  it('the press on the web that closes the box is not taken by the web; one on a control still is', () => {
    const { container, get, getByRole } = mountWeb();
    const root = container.querySelector('.sw-root');
    const web = root.appendChild(document.createElement('canvas'));
    const pressed = vi.fn();
    root.addEventListener('pointerdown', pressed);
    act(() => { get().goTo.open(); });
    fireEvent.pointerDown(web);
    expect(box(container)).toBeNull();
    expect(pressed, 'the gestures never saw it: no thread opens').not.toHaveBeenCalled();
    fireEvent.pointerDown(web);
    expect(pressed, 'the next press is the web\'s own').toHaveBeenCalledTimes(1);
    act(() => { get().goTo.open(); });
    const other = container.querySelector('.sw-controls').appendChild(document.createElement('button'));
    fireEvent.pointerDown(other);
    expect(box(container)).toBeNull();
    expect(pressed).toHaveBeenCalledTimes(2);
    expect(getByRole('button', { name: /go to a book, chapter or verse/i })).toBeTruthy();
  });

  it('a dialog that keeps the keyboard (dialog-focus-contract): Tab stays in the box, and focus goes home on close', () => {
    const { container, get, getByRole } = mountWeb();
    const button = getByRole('button', { name: /go to a book, chapter or verse/i });
    button.focus();
    fireEvent.click(button);
    expect(document.activeElement).toBe(input(container));
    // w4 ARIA hunt: the trap kept Tab in the box while it told assistive technology the page
    // behind it was still there; a modal dialog says it is modal
    expect(box(container).getAttribute('role')).toBe('dialog');
    expect(box(container).getAttribute('aria-modal')).toBe('true');
    expect(fireEvent.keyDown(input(container), { key: 'Tab' }), 'Tab does not walk out of the box').toBe(false);
    expect(fireEvent.keyDown(input(container), { key: 'Tab', shiftKey: true })).toBe(false);
    // focus that got out (a stray .focus() behind the box) is pulled back on the next Tab
    button.focus();
    fireEvent.keyDown(button, { key: 'Tab' });
    expect(document.activeElement, 'pulled back into the box').toBe(input(container));
    fireEvent.keyDown(input(container), { key: 'Escape' });
    expect(document.activeElement, 'back to the button that opened it').toBe(button);
    // opened from nowhere (the page had no focus): home is the web itself
    /** @type {HTMLElement} */ (document.activeElement).blur();
    act(() => { get().goTo.open(); });
    fireEvent.keyDown(input(container), { key: 'Escape' });
    expect(document.activeElement).toBe(container.querySelector('.sw-root'));
  });

  it('nothing it can name: no rows, and Enter says so', () => {
    const { container, get, setAnnounce } = mountWeb();
    act(() => { get().goTo.open('love one another'); });
    expect(rowTexts(container)).toEqual([]);
    fireEvent.keyDown(input(container), { key: 'Enter' });
    expect(setAnnounce).toHaveBeenLastCalledWith('No book, chapter or verse called love one another');
    expect(box(container)).toBeTruthy();
  });
});

/* Where the PC box sits (the review of 2026-10-18): centred over the canvas area at every width, it
   covered the search button that opens it and half of "Scripture" below about 1900 px. The rects
   are the real ones, read by tools/e2e-sw-goto.mjs in headless Chrome: the topbar (Back and the
   title) from x 14 to 287, the control row from x 1041 at 1600, 807 at 1366, 1361 at 1920, both
   from y 10 to 70. */
describe('the PC box keeps clear of the title and the control row', () => {
  const TOPBAR = { l: 14, t: 10, r: 287, b: 70 };
  const controls = (W, l) => ({ l, t: 10, r: W - 14, b: 70 });
  const meets = (p, q) => p.l < q.r && q.l < p.r && p.t < q.b && q.t < p.b;
  const boxOf = (p) => ({ l: p.x - p.w / 2, r: p.x + p.w / 2, t: p.top, b: p.top + 56 });

  it("1600x900: in the gap, the spec's 640 px at top 24, moved left of the control row", () => {
    const p = gotoBoxPlace({ W: 1600, chrome: [TOPBAR, controls(1600, 1041)] });
    expect(p).toEqual({ x: 697, w: GOTO_BOX_W, top: GOTO_BOX_TOP });
    expect(meets(boxOf(p), controls(1600, 1041))).toBe(false);
    expect(meets(boxOf(p), TOPBAR)).toBe(false);
  });

  it('1366x768: the gap is under 480 px, so it drops under the chrome, centred, 8 px below it', () => {
    expect(1041 - 287 - 48).toBeGreaterThanOrEqual(GOTO_BOX_MIN);
    expect(807 - 287 - 48).toBeLessThan(GOTO_BOX_MIN);
    const p = gotoBoxPlace({ W: 1366, chrome: [TOPBAR, controls(1366, 807)] });
    expect(p).toEqual({ x: 683, w: GOTO_BOX_W, top: 78 });
    expect(meets(boxOf(p), controls(1366, 807))).toBe(false);
    expect(meets(boxOf(p), TOPBAR)).toBe(false);
  });

  it("1920x1080: wide enough that the web's centre is clear, so the spec's place stands", () => {
    expect(gotoBoxPlace({ W: 1920, chrome: [TOPBAR, controls(1920, 1361)] })).toEqual({ x: 960, w: 640, top: 24 });
  });

  it('the web beside a panel, 1180 px of 1600: the centre moves left, the box keeps right of the title or drops under it', () => {
    const p = gotoBoxPlace({ W: 1180, chrome: [TOPBAR, controls(1180, 1041)] });
    expect(p).toEqual({ x: 631, w: 640, top: 24 });
    expect(boxOf(p).l).toBe(TOPBAR.r + 24);
  });

  it('a gap between 480 and 640 px takes a narrower box rather than dropping', () => {
    const p = gotoBoxPlace({ W: 1440, chrome: [TOPBAR, controls(1440, 880)] });
    expect(p.top).toBe(GOTO_BOX_TOP);
    expect(p.w).toBe(880 - 287 - 48);
    expect(meets(boxOf(p), controls(1440, 880))).toBe(false);
  });

  it("chrome not laid out (null) or out of the top band (a narrow root's row at the bottom) is not in the way", () => {
    expect(gotoBoxPlace({ W: 1366, chrome: [null, null] })).toEqual({ x: 683, w: 640, top: 24 });
    expect(gotoBoxPlace({ W: 1366, chrome: [TOPBAR, { l: 14, t: 700, r: 900, b: 758 }] })).toEqual({ x: 683, w: 640, top: 24 });
    expect(gotoBoxPlace({ W: 600, chrome: [] })).toEqual({ x: 300, w: 552, top: 24 });
  });
});

/* Back is the way the reader came, verse by verse: where they were opens again, its threads lit. */
describe('Back opens the verse before', () => {
  const back = async (get) => {
    act(() => { get().journey.back(); });
    // the fly, its landing's reopen, then the frame that reopen asked for
    settle(); await flush(); settle();
  };
  const litOf = (get) => Array.from(get().cam.focusRef.current.lit || []);

  it('the first verse gone to is where the path starts: nothing before it, and Back leaves it as it is', async () => {
    const { container, get } = mountWeb();
    act(() => { get().goTo.open('Genesis 1:101'); });
    fireEvent.keyDown(input(container), { key: 'Enter' });
    settle(); await flush();
    let to;
    act(() => { to = get().goTo.back(); });
    settle(); await flush(); settle();
    expect(to).toBe(false);
    expect(get().sel.panel.spec).toMatchObject({ mode: 'verse', verse: 100 });
    expect(litOf(get).sort()).toEqual([0, 2]);
  });

  it('a verse gone to from the search after another: Back opens the first again, its threads lit', async () => {
    const { container, get } = mountWeb();
    for (const place of ['Genesis 1:101', 'Genesis 1:201']) {
      act(() => { get().goTo.open(place); });
      fireEvent.keyDown(input(container), { key: 'Enter' });
      settle(); await flush();
    }
    expect(get().journey.stack.map((e) => e.verse)).toEqual([100, 200]);
    expect(litOf(get)).toEqual([1]);
    await back(get);
    expect(get().sel.panel.spec).toMatchObject({ mode: 'verse', verse: 100 });
    expect(litOf(get).sort()).toEqual([0, 2]);
  });

  /* w4 interaction hunt: a book from the go-to after a verse left the verse's panel open and its
     threads lit over the book (the panel named John 3:16 over Romans). A book opens nothing, so
     what was open closes, and Back opens it again. */
  it('a go-to book after a verse: the verse panel closes and its threads let go; Back opens the verse again', async () => {
    const { container, get } = mountWeb();
    act(() => { get().goTo.open('Genesis 1:101'); });
    fireEvent.keyDown(input(container), { key: 'Enter' });
    settle(); await flush();
    act(() => { get().goTo.open('Genesis'); });
    expect(rowTexts(container)[0]).toBe('Genesis, whole book');
    fireEvent.keyDown(input(container), { key: 'Enter' });
    settle(); await flush();
    expect(get().sel.panel, 'a book opens no panel').toBeNull();
    expect(litOf(get)).toEqual([]);
    await back(get);
    expect(get().sel.panel.spec).toMatchObject({ mode: 'verse', verse: 100 });
    expect(litOf(get).sort(), 'its threads lit again').toEqual([0, 2]);
  });

  /* w4 interaction hunt: a row's Follow pushed its arrival with no `open`, so the trail filled it
     from what was open at the push: the PREVIOUS connection (setDetail had not rendered). Each
     arrival carries its own panel: since 2026-11-03 a stop is its verse (where the reader came
     from, the ways on), and the trail sets out from the verse the first row left. */
  it('two verses gone to, then Back: each stop\'s verse opens again, with the thread it was reached by, home the verse the path set out from', async () => {
    const { get } = mountWeb({ cam: { x: 150, ppv: 8 } });
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0 }); });
    settle();
    act(() => { get().sel.followRow({ index: 2, hereVerse: 100, otherVerse: 300 }); });
    settle(); await flush();
    act(() => { get().sel.followRow({ index: 1, hereVerse: 300, otherVerse: 200 }); });
    settle(); await flush();
    expect(get().sel.panel.spec).toMatchObject({ mode: 'verse', verse: 200 });
    expect(get().journey.stack.map((e) => e.verse)).toEqual([100, 300, 200]);
    await back(get);
    expect(get().sel.panel.spec, 'the first row\'s verse').toMatchObject({ mode: 'verse', verse: 300 });
    expect(get().journey.here.via, 'the thread it was reached by').toMatchObject({ arc: 2 });
    expect(get().cam.focusRef.current.arc, 'its lines lit, none of them singled out').toBe(-1);
    await back(get);
    expect(get().sel.panel.spec, 'where the trail set out').toMatchObject({ mode: 'verse', verse: 100 });
    expect(get().journey.tree.rows.map((r) => [r.stop.verse, r.kind]), 'what lies past it stays on the path').toEqual([[100, 'here'], [300, 'ahead'], [200, 'ahead']]);
  });

  it('a book is a place to look at, not a stop: the path keeps its verses alone', async () => {
    const { container, get } = mountWeb({ cam: { x: 9000, ppv: 8 } });
    act(() => { get().goTo.open('Genesis 1:101'); });
    fireEvent.keyDown(input(container), { key: 'Enter' });
    settle(); await flush();
    const nav = () => ({ graph: graph(), flyTo: get().cam.flyTo, openPanel: get().sel.openPanel, closePanel: get().sel.closeCards });
    act(() => { routeOverlayHit({ kind: 'book', book: 0 }, nav()); });
    settle(); await flush();
    expect(get().sel.panel).toBeNull();
    expect(get().journey.stack.map((e) => e.label)).toEqual(['Genesis 1:101']);
    await back(get);
    expect(get().sel.panel.spec, 'Back is the verse the reader stands on').toMatchObject({ mode: 'verse', verse: 100 });
  });
});

describe('the edge names: where the chosen thread leaves the frame', () => {
  const choose = (get, arc) => {
    act(() => { get().sel.openPanel({ mode: 'connection', arc }, { frame: false }); });
    act(() => { get().frames.schedule(); });
    settle();
  };
  const edge = (c, side) => /** @type {HTMLButtonElement} */ (c.querySelector('.sw-goto-edge-' + side));
  it('its far end off the frame is named at that side; a tap shows both ends, and goes nowhere', async () => {
    const { container, get } = mountWeb({ cam: { x: 120, ppv: 8 } });
    choose(get, 0);
    expect(edge(container, 'right') && edge(container, 'right').textContent).toBe('Genesis 1:20101 ›');
    expect(edge(container, 'left')).toBeNull();
    edge(container, 'right').focus();
    fireEvent.click(edge(container, 'right'));
    settle(); await flush(); settle();
    // the name is gone (that end is in view now): the keyboard is on the web, not the body
    expect(edge(container, 'right')).toBeNull();
    expect(document.activeElement, 'focus goes home to the root').toBe(container.querySelector('.sw-root'));
    const cam = get().cam.camRef.current;
    for (const v of [100.5, 20100.5]) {
      expect(verseToX(cam, 800, v)).toBeGreaterThan(0);
      expect(verseToX(cam, 800, v)).toBeLessThan(800);
    }
    expect(get().sel.detail, 'the thread is still what is open').toMatchObject({ kind: 'arc', index: 0 });
    expect(get().journey.stack).toEqual([]);
  });

  it('a prophecy\'s gold line is named as any other', async () => {
    const web = Object.assign(graph(), { prophecy: [{ a: 15000, b: 100 }] });
    const { container, get } = mountWeb({ cam: { x: 120, ppv: 8 }, web });
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0, prophecy: true }, { frame: false }); });
    act(() => { get().frames.schedule(); });
    settle();
    expect(edge(container, 'right') && edge(container, 'right').textContent).toBe('Genesis 1:15001 ›');
    expect(edge(container, 'left')).toBeNull();
    fireEvent.click(edge(container, 'right'));
    settle(); await flush(); settle();
    expect(edge(container, 'right')).toBeNull();
    for (const v of [100.5, 15000.5]) {
      expect(verseToX(get().cam.camRef.current, 800, v)).toBeGreaterThan(0);
      expect(verseToX(get().cam.camRef.current, 800, v)).toBeLessThan(800);
    }
  });

  it('compact (a root 500 px tall or less, not a narrow one) takes the compact names', () => {
    // the phone in landscape: 891x411 CSS px at 2.625, wider than any narrow root, but compact
    const phone = { W: Math.round(891 * 2.625), H: Math.round(411 * 2.625), DPR: 2.625 };
    const { container, get } = mountWeb({ cam: { x: 120, ppv: 8 }, frame: phone });
    choose(get, 0);
    expect(edge(container, 'right').classList.contains('is-compact')).toBe(true);
    cleanup();
    const pc = mountWeb({ cam: { x: 120, ppv: 8 } });
    choose(pc.get, 0);
    expect(edge(pc.container, 'right').classList.contains('is-compact')).toBe(false);
  });

  it('none when both ends are in view or both are out, and none for the lines of a verse, only for a chosen one', () => {
    const { container, get } = mountWeb({ cam: { x: 250, ppv: 4 } });
    // the view holds verses 150-350: thread 1 (200-300) is wholly in it, 2 (100-300) leaves on the
    // left, and 0 (100-20100) has both ends out (it only passes over)
    choose(get, 2);
    expect(edge(container, 'left').textContent).toBe('‹ Genesis 1:101');
    expect(edge(container, 'right')).toBeNull();
    choose(get, 0);
    expect(container.querySelector('.sw-goto-edge')).toBeNull();
    choose(get, 1);
    expect(container.querySelector('.sw-goto-edge'), 'wholly in view').toBeNull();
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 300 }, { frame: false }); });
    act(() => { get().frames.schedule(); });
    settle();
    expect(container.querySelector('.sw-goto-edge'), 'a verse: its lines are named by its list').toBeNull();
  });

  it('none on My Web: what is chosen there is a link of the reader\'s, and its number is no thread of the big web', () => {
    // seen on a phone: the first link of all open, zoomed in on Genesis, and "‹ Genesis 1:4" stood at the edge
    const { container, get } = mountWeb({ cam: { x: 120, ppv: 8 }, mode: 'personal' });
    choose(get, 0);
    expect(container.querySelector('.sw-goto-edge')).toBeNull();
  });
});

describe('the start prop (CONTRACTS.md section 8): the web opens on a place, once', () => {
  it('a verse: instantly; its threads lit; verse mode open; the path starts there', async () => {
    const { get } = mountWeb({ start: { verse: { bookId: 'genesis', chapter: 1, verse: 201 } } });
    await flush();
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 200 });
    expect(Array.from(get().cam.focusRef.current.lit)).toEqual([1]);
    expect(get().journey.stack.map((e) => e.label)).toEqual(['Genesis 1:201']);
    act(() => { get().sel.closePanel(); });
    act(() => { get().frames.schedule(); });
    settle();
    expect(get().sel.detail, 'consumed once: a later frame does not reopen it').toBeNull();
  });
  /* w4 interaction hunt: the door's start flies at once (instant), before the panel it opens has
     rendered. The web keeps the verses it shows as it makes room, so the place stays framed. */
  const nineChapters = () => {
    const g = graph();
    // Genesis 1 is verses 0-999, 2-8 are 100 verses each from 1000, 9 is the rest
    g.chapters = [[0, 1, 0, 1000]];
    for (let c = 2; c <= 8; c++) g.chapters.push([0, c, 1000 + (c - 2) * 100, 100]);
    g.chapters.push([0, 9, 1700, TOTAL - 1700]);
    g.chapterOfVerse = new Uint16Array(TOTAL).map((_, v) => (v < 1000 ? 0 : v < 1700 ? 1 + Math.floor((v - 1000) / 100) : 8));
    return g;
  };
  it('a verse with a docked panel coming: the whole web in the view the panel leaves', async () => {
    const { get } = mountWeb({ web: nineChapters(), start: { verse: { bookId: 'genesis', chapter: 5, verse: 51 } } });
    await flush();
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 1350 });
    act(() => { get().cam.coverTo({ right: 300, bottom: 0 }, true); });
    const cam = get().cam.camRef.current;
    expect(cam.ppv).toBeCloseTo(fitPPV(cam, 500), 6);
  });
  it('a chapter numeral tapped (routeOverlayHit) frames the chapter in the view its group leaves', async () => {
    const g = nineChapters();
    const { get } = mountWeb({ web: g, cam: { x: 9000, ppv: 1 } });
    act(() => { get().cam.coverTo({ right: 0, bottom: 0 }, true); });
    act(() => { routeOverlayHit({ kind: 'chapter', book: 0, chapter: 5 }, { graph: g, flyTo: get().cam.flyTo, openPanel: get().sel.openPanel }); });
    // the panel opens while the camera flies: where it lands is read against the view it has then
    act(() => { get().cam.coverTo({ right: 300, bottom: 0 }, true); });
    settle(); await flush();
    const cam = get().cam.camRef.current;
    // Genesis 5 (1300-1399) at 70 % of the 500 px view
    expect(cam.ppv).toBeCloseTo(3.5, 6);
    expect(verseToX(cam, 500, 1350)).toBeCloseTo(250, 6);
  });
  it('a letter asks the panel for letter mode (the panel stream builds it; the ask is pinned here)', () => {
    const openPanel = vi.fn(() => true);
    const camRef = { current: { x: 100, ppv: 8, total: TOTAL, y: 0 } };
    const viewRef = { current: { W: 800, H: 600, DPR: 1 } };
    renderHook(() => useGoTo({ graph: graph(), flyTo: vi.fn(() => Promise.resolve(true)), openPanel,
      start: { letterKey: 'two/the-wide-path' }, camRef, viewRef, focusRef: { current: focusState() } }));
    expect(openPanel).toHaveBeenCalledTimes(1);
    expect(openPanel).toHaveBeenCalledWith({ mode: 'letter', letterKey: 'two/the-wide-path' });
  });
});

describe('the keys\' halves (G2): Enter or Space, and [ ]', () => {
  it('selectCentre chooses the thread with a foot nearest the centre, the strongest among the nearest', () => {
    const { get, setAnnounce } = mountWeb({ cam: { x: 15551, ppv: 8 } });
    let chose;
    act(() => { chose = get().goTo.selectCentre(); });
    expect(chose, 'no foot in view: nothing to choose').toBe(false);
    expect(setAnnounce).toHaveBeenLastCalledWith('No thread in view');
    const mid = mountWeb({ cam: { x: 20080, ppv: 8 } });
    act(() => { mid.get().goTo.selectCentre(); });
    expect(mid.get().sel.detail).toMatchObject({ kind: 'arc', index: 0 });
    const near = mountWeb({ cam: { x: 300, ppv: 8 } });
    act(() => { near.get().goTo.selectCentre(); });
    expect(near.get().sel.detail, 'feet at 300: threads 1 and 2; 1 is the stronger').toMatchObject({ kind: 'arc', index: 1 });
  });
  it('selectCentre chooses among what the filters keep: never a thread they hide, a prophecy as any other line', () => {
    const choose = (/** @type {any} */ filters, a = 280) => {
      const web = Object.assign(graph(), { prophecy: [{ a, b: 9000 }] });
      setFilterMasks(web, filterMasks(web, { ...NO_FILTERS, ...filters }, prophecySet(web)));
      const { get } = mountWeb({ cam: { x: 300, ppv: 8 }, web });
      act(() => { get().goTo.selectCentre(); });
      return get().sel.detail;
    };
    expect(choose({}), 'nothing filtered: the strongest at 300').toMatchObject({ kind: 'arc', index: 1 });
    expect(choose({}, 300), 'a prophecy at 300 is the stronger').toMatchObject({ kind: 'arc', index: -1, prophecyIndex: 0, from: 300 });
    expect(choose({ distance: 'far' }), 'the threads at 300 are near ones, the prophecy is far').toMatchObject({ prophecyIndex: 0, from: 280 });
    expect(choose({ distance: 'far' }, 8000), 'nothing left in view').toBeNull();
    expect(choose({ prophecy: true })).toMatchObject({ kind: 'arc', prophecy: true, prophecyIndex: 0, from: 280, to: 9000 });
  });
  it('[ and ] step through the threads at the chosen verse, strongest first, round and round', () => {
    const { get } = mountWeb({ cam: { x: 100, ppv: 8 } });
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 100 }); });
    // the reader stands at the verse and stays there: the rows open one after another
    const step = (d) => { act(() => { get().goTo.step(d); }); return get().sel.row; };
    expect(step(1)).toBe(2);
    expect(step(1)).toBe(0);
    expect(step(1)).toBe(2);
    expect(step(-1)).toBe(0);
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 100 });
  });
  // on a passage's card and a chapter's they walked the verse at the middle of the view, "No threads at Matthew 3:9."
  it('[ and ] at a passage or a chapter step through what its card lists, wherever the web is', () => {
    const { get, setAnnounce } = mountWeb({ cam: { x: 15551, ppv: 8 }, sheet: true });
    const step = (d) => { act(() => { get().goTo.step(d); }); return get().sel.row; };
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 100, verseEnd: 200 }); });
    expect([step(1), step(1), step(1), step(1)], 'the strongest first, round and round').toEqual([1, 2, 0, 1]);
    expect(setAnnounce, 'the verse outside the passage').toHaveBeenLastCalledWith('Genesis 1:301');
    act(() => { get().sel.openPanel({ mode: 'group', chapter: 0 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'chapter' });
    expect([step(-1), step(1), step(1)]).toEqual([0, 1, 2]);
    expect(get().sel.detail, 'the card stays the chapter\'s').toMatchObject({ kind: 'chapter' });
  });
  // s24.5: the list was kept per verse whatever the density, so after a change [ and ] walked the
  // old density's lines (here thread 2, which Essential does not draw)
  it('[ and ] list the verse again when the density changes', () => {
    const density = /** @type {{ current: any }} */ ({ current: 'famous' });
    const web = { ...graph(), buckets: [{ off: 0, len: 3, off20: 1, off10: 3, segments: 8, chunks: [[100, 20100]] }] };
    const { get, redraw } = mountWeb({ cam: { x: 100, ppv: 8 }, web, density, sheet: true });
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 100 }); });
    const step = (d) => { act(() => { get().goTo.step(d); }); return get().sel.row; };
    expect(step(1)).toBe(2);
    expect(step(1)).toBe(0);
    density.current = 'essential';
    redraw();
    expect(step(1), 'Essential holds thread 0 alone at verse 100').toBe(0);
  });
  // they opened the lines a filter hid, one after another, in gold on a web that had none of them
  it('[ and ] walk what the card lists: the lines the filters leave, and all of them once "Show all" has', () => {
    const web = graph(), masks = filterMasks(web, { ...NO_FILTERS, distance: 'far' }, prophecySet(web));
    const { get, getByRole, setAnnounce } = mountWeb({ cam: { x: 100, ppv: 8 }, web, masks, sheet: true });
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 100 }); });
    expect(setAnnounce).toHaveBeenLastCalledWith('Genesis 1:101, 1 of 2 connections.');
    const step = (d) => { act(() => { get().goTo.step(d); }); return get().sel.row; };
    expect([step(1), step(1)], 'thread 0 goes far; 2 is near').toEqual([0, 0]);
    fireEvent.click(getByRole('button', { name: 'Show all' }));
    expect([...get().cam.focusRef.current.lit].sort()).toEqual([0, 2]);
    expect([step(1), step(1)]).toEqual([2, 0]);
    // the line being read goes with "Show fewer" where the filter hides it
    step(1);
    fireEvent.click(getByRole('button', { name: 'Show fewer' }));
    expect(get().sel.row).toBe(-1);
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 200 }); });
    expect(step(1), 'the one line of verse 200 is near').toBe(-1);
    expect(setAnnounce).toHaveBeenLastCalledWith('No connections here with these filters.');
  });
});

describe("through the web's own keys (use-web-keys.js)", () => {
  it('/ opens the box, Enter goes, the keyboard comes home; Escape closes the box before the panel', () => {
    const { container, get } = mountWeb({ keys: true });
    const root = /** @type {HTMLElement} */ (container.querySelector('.sw-root'));
    root.focus();
    fireEvent.keyDown(root, { key: '/' });
    expect(box(container)).toBeTruthy();
    expect(document.activeElement).toBe(input(container));
    fireEvent.change(input(container), { target: { value: 'Gen 1:101' } });
    fireEvent.keyDown(input(container), { key: 'Enter' });
    expect(box(container)).toBeNull();
    expect(document.activeElement, 'the web has the keyboard again').toBe(root);
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 100 });
    fireEvent.keyDown(root, { key: 'k', ctrlKey: true });
    expect(box(container)).toBeTruthy();
    root.focus();
    fireEvent.keyDown(root, { key: 'Escape' });
    expect(box(container), 'the box went first').toBeNull();
    expect(get().sel.detail, 'the panel stays for the next press').toMatchObject({ kind: 'verse' });
    fireEvent.keyDown(root, { key: 'Escape' });
    expect(get().sel.detail).toBeNull();
  });
  // review 2026-10-18: opened from the search button, the box's trap gave focus back to the button
  // after choose had sent it home, so the arrows, Enter and Backspace went to the button; and the
  // panel opening in the same commit took the button as where its own close goes
  it('opened from the search button, Enter on a book: the keyboard is on the web, not the button, and the arrows pan it', async () => {
    const g = graph();
    g.books = [{ id: 'genesis', title: 'Genesis', abbr: 'Gen' }, { id: 'exodus', title: 'Exodus', abbr: 'Exod' }];
    g.chapters = [[0, 1, 0, 15550], [1, 1, 15550, TOTAL - 15550]];
    g.chapterOfVerse = new Uint16Array(TOTAL).map((_, v) => (v < 15550 ? 0 : 1));
    const { container, get } = mountWeb({ keys: true, web: g, cam: { x: 20000, ppv: 1 } });
    const root = /** @type {HTMLElement} */ (container.querySelector('.sw-root'));
    const button = /** @type {HTMLElement} */ (container.querySelector('.sw-goto-btn'));
    button.focus();
    fireEvent.click(button);
    expect(document.activeElement).toBe(input(container));
    fireEvent.change(input(container), { target: { value: 'Genesis' } });
    fireEvent.keyDown(input(container), { key: 'Enter' });
    expect(box(container)).toBeNull();
    expect(document.activeElement, 'the web has the keyboard, not the button that opened the box').toBe(root);
    settle(); await flush();
    const x = get().cam.camRef.current.x;
    fireEvent.keyDown(/** @type {HTMLElement} */ (document.activeElement), { key: 'ArrowRight' });
    settle();
    expect(get().cam.camRef.current.x, 'the arrows pan the web').toBeGreaterThan(x);
  });

  it('opened from the search button, Enter on a verse, then its panel closed: the keyboard goes home to the web', async () => {
    const { container, get } = mountWeb({ keys: true, sheet: true });
    const root = /** @type {HTMLElement} */ (container.querySelector('.sw-root'));
    const button = /** @type {HTMLElement} */ (container.querySelector('.sw-goto-btn'));
    button.focus();
    fireEvent.click(button);
    fireEvent.change(input(container), { target: { value: 'Gen 1:101' } });
    fireEvent.keyDown(input(container), { key: 'Enter' });
    const sheet = /** @type {HTMLElement} */ (container.querySelector('.sw-sheet'));
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 100 });
    expect(document.activeElement, 'the panel takes the keyboard as it opens').toBe(sheet);
    settle(); await flush();
    fireEvent.click(/** @type {HTMLElement} */ (sheet.querySelector('.sw-sheet-close')));
    expect(container.querySelector('.sw-sheet')).toBeNull();
    expect(document.activeElement, 'its close goes home to the web, not to the search button').toBe(root);
  });

  it('Backspace goes back along the path, the verse named; nothing further back, said so', async () => {
    const { container, get, setAnnounce } = mountWeb({ keys: true });
    const root = /** @type {HTMLElement} */ (container.querySelector('.sw-root'));
    for (const place of ['Genesis 1:101', 'Genesis 1:201']) {
      act(() => { get().goTo.open(place); });
      fireEvent.keyDown(input(container), { key: 'Enter' });
      settle(); await flush();
    }
    fireEvent.keyDown(root, { key: 'Backspace' });
    settle(); await flush(); settle();
    expect(setAnnounce).toHaveBeenCalledWith('Back to Genesis 1:101');
    expect(get().journey.stack.map((e) => e.label)).toEqual(['Genesis 1:101']);
    expect(get().sel.panel.spec).toMatchObject({ mode: 'verse', verse: 100 });
    fireEvent.keyDown(root, { key: 'Backspace' });
    expect(setAnnounce).toHaveBeenLastCalledWith('Nothing to go back to');
  });

  it('Enter on the web takes the line at the centre; ] steps on from it', () => {
    const { container, get } = mountWeb({ keys: true, cam: { x: 300, ppv: 8 } });
    const root = /** @type {HTMLElement} */ (container.querySelector('.sw-root'));
    fireEvent.keyDown(root, { key: 'Enter' });
    expect(get().sel.detail).toMatchObject({ kind: 'arc', index: 1 });
    fireEvent.keyDown(root, { key: ']' });
    expect(get().sel.detail.index, 'the next line at verse 300').toBe(2);
  });

  /* w4 quality hunt: the panel takes focus when it first opens (web-panel.jsx), and the web's keys
     only ran with the root itself focused, so after Enter the [ ] + - and arrows the help text
     promises did nothing. The panel's own container is the web's for its keys; a control inside it
     keeps its own keys (a row's Enter is the row's). */
  it('after Enter opens the panel and the panel has the keyboard, ] still steps and + still zooms', () => {
    const { container, get } = mountWeb({ keys: true, sheet: true, cam: { x: 300, ppv: 8 } });
    const root = /** @type {HTMLElement} */ (container.querySelector('.sw-root'));
    root.focus();
    fireEvent.keyDown(root, { key: 'Enter' });
    expect(get().sel.detail).toMatchObject({ kind: 'arc', index: 1 });
    const panel = /** @type {HTMLElement} */ (container.querySelector('.sw-panel'));
    expect(document.activeElement, 'PRECONDITION: the panel took the keyboard').toBe(panel);
    fireEvent.keyDown(panel, { key: ']' });
    expect(get().sel.detail.index, 'the next line at verse 300').toBe(2);
    const ppv = get().cam.camRef.current.ppv;
    fireEvent.keyDown(document.activeElement, { key: '+' });
    expect(get().cam.camRef.current.ppv).toBeGreaterThan(ppv);
    // a control inside the panel keeps its keys
    const close = /** @type {HTMLElement} */ (container.querySelector('.sw-sheet-close'));
    const at = get().sel.detail.index;
    fireEvent.keyDown(close, { key: ']' });
    expect(get().sel.detail.index).toBe(at);
  });
});

describe('routeOverlayHit (CONTRACTS.md section 4): what a tap on a drawn name does', () => {
  it('a book name frames its book; a chapter numeral its chapter, open', async () => {
    const { get } = mountWeb({ cam: { x: 9000, ppv: 8 } });
    const nav = () => ({ graph: graph(), flyTo: get().cam.flyTo, openPanel: get().sel.openPanel });
    let handled;
    act(() => { handled = routeOverlayHit({ kind: 'book', book: 0 }, nav()); });
    expect(handled).toBe(true);
    settle(); await flush();
    const cam = get().cam.camRef.current;
    expect(cam.ppv, 'the one book is the whole canon: the canon at fit').toBeCloseTo(fitPPV(cam, 800), 9);
    expect(cam.x).toBeCloseTo(TOTAL / 2, 6);
    expect(get().journey.stack, 'a book is no stop of the path').toEqual([]);
    act(() => { handled = routeOverlayHit({ kind: 'chapter', book: 0, chapter: 1 }, nav()); });
    expect(handled).toBe(true);
    expect(get().sel.detail).toMatchObject({ kind: 'chapter', chapterIndex: 0 });
  });

  // s24.4: the go-to's book closed what was open (w4), a tap on the drawn name left it docked
  it('a book name closes the panel that was open and frames the book', () => {
    const { get } = mountWeb({ cam: { x: 9000, ppv: 8 } });
    act(() => { get().sel.openPanel({ mode: 'group', chapter: 0 }); });
    expect(get().sel.detail).toBeTruthy();
    const flyTo = vi.fn();
    const nav = { graph: graph(), flyTo, openPanel: get().sel.openPanel, closePanel: get().sel.closeCards };
    act(() => { expect(routeOverlayHit({ kind: 'book', book: 0 }, nav)).toBe(true); });
    expect(get().sel.detail).toBeNull();
    expect(flyTo).toHaveBeenCalledTimes(1);
  });

  it('nothing it can route: no graph, an unknown chapter, an unknown kind', () => {
    expect(routeOverlayHit({ kind: 'book', book: 0 }, /** @type {any} */ ({}))).toBe(false);
    expect(routeOverlayHit(null, null)).toBe(false);
    const nav = /** @type {any} */ ({ graph: graph(), flyTo: vi.fn(), openPanel: vi.fn() });
    expect(routeOverlayHit({ kind: 'chapter', book: 0, chapter: 9 }, nav)).toBe(false);
    expect(routeOverlayHit(/** @type {any} */ ({ kind: 'nope' }), nav)).toBe(false);
    expect(nav.flyTo).not.toHaveBeenCalled();
  });
});
