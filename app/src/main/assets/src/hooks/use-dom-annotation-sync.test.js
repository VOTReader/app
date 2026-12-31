/* P11 — useDomAnnotationSync tests. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDomAnnotationSync } from './use-dom-annotation-sync.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { wordsPicked } from '../utils/passage-link.js';
import { remapCorpusMarks as remapReal } from '../stores/corpus-mark-remap.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../stores/annotation-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get AnnotationStore() { return /** @type {any} */ (globalThis).AnnotationStore; } }; });
vi.mock('../stores/note-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get NoteStore() { return /** @type {any} */ (globalThis).NoteStore; } }; });
vi.mock('../stores/link-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get LinkStore() { return /** @type {any} */ (globalThis).LinkStore; } }; });
vi.mock('../stores/bookmark-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get BookmarkStore() { return /** @type {any} */ (globalThis).BookmarkStore; } }; });

vi.mock('../stores/corpus-mark-remap.js', () => ({ remapCorpusMarks: vi.fn() }));
const remapCorpusMarks = vi.mocked(remapReal);

const APPLY = ['applyDOMHighlights', 'applyDOMLinks', 'applyNoteIcons', 'applyActiveNoteState'];
// The three that only run inside the deferred setTimeout(0) pass. The fourth,
// applyActiveNoteState, is ALSO called synchronously by the active-note
// effect on mount, so it's excluded from "not yet called" assertions.
const DEFERRED_ONLY = ['applyDOMHighlights', 'applyDOMLinks', 'applyNoteIcons'];

const baseProps = (over) => ({
  screen: 'home', letterId: null, placeKey: 'home',
  noteSheetTarget: null, setNoteSheetTarget: vi.fn(),
  ...over,
});

/** A useSyncExternalStore-shaped store whose version can be bumped, firing
    subscribers — used to simulate a lazy corpus loader resolving. */
function makeMutableStore() {
  let v = 0;
  const subs = new Set();
  return {
    subscribe: (cb) => { subs.add(cb); return () => subs.delete(cb); },
    getVersion: () => v,
    bump: () => { v += 1; subs.forEach((cb) => cb()); },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  APPLY.forEach((n) => { window[n] = vi.fn(); });
  // The hook subscribes to four stores via useSyncExternalStore (W7.3); stub
  // each with the subscribe/getVersion contract. NoteStore also needs get().
  const sub = () => () => {};
  const ver = () => 0;
  window.AnnotationStore = { subscribe: sub, getVersion: ver };
  window.LinkStore = { subscribe: sub, getVersion: ver };
  window.BookmarkStore = { subscribe: sub, getVersion: ver };
  window.NoteStore = { get: vi.fn(() => ({ groupId: 'g1' })), subscribe: sub, getVersion: ver };
  // Lazy-corpus loaders (bundle-a-bible/matthew/vot). The hook subscribes to
  // each via useSyncExternalStore so a corpus load re-runs the apply pass —
  // bumpable mutable stores let a test fire that load deterministically.
  window.__bibleCorpus = makeMutableStore();
  window.__matthewCorpus = makeMutableStore();
  window.__votCorpus = makeMutableStore();
  window.__answersCorpus = makeMutableStore();
  remapCorpusMarks.mockClear();
  // navHandoff (globalized by _entry-b in production) backs the two slots the
  // hook takes; start each case empty.
  window.navHandoff = navHandoff;
  navHandoff._resetForTests();
  window.__activeNoteGroup = undefined;
});

afterEach(() => {
  vi.useRealTimers();
  APPLY.forEach((n) => { delete window[n]; });
  delete window.AnnotationStore;
  delete window.LinkStore;
  delete window.BookmarkStore;
  delete window.NoteStore;
  delete window.__bibleCorpus;
  delete window.__matthewCorpus;
  delete window.__votCorpus;
  delete window.__answersCorpus;
  navHandoff._resetForTests();
  delete window.__activeNoteGroup;
});

describe('useDomAnnotationSync — apply pass', () => {
  it('defers the apply* passes to a 0ms tick, then runs all four', () => {
    renderHook(() => useDomAnnotationSync(baseProps()));
    DEFERRED_ONLY.forEach((n) => expect(window[n]).not.toHaveBeenCalled());
    act(() => { vi.advanceTimersByTime(0); });
    APPLY.forEach((n) => expect(window[n]).toHaveBeenCalled());
  });

  // Another text loads a few seconds after the page is up. Its pass drew the icons anew under words he was choosing, and in
  // Safari only those before the icon stayed chosen.
  describe('with words chosen', () => {
    const p = document.body.appendChild(document.createElement('p'));
    p.textContent = 'why do you beseech The Lord';
    const sel = () => /** @type {Selection} */ (window.getSelection());
    const tick = () => act(() => { vi.advanceTimersByTime(0); });
    const load = () => { act(() => { window.__matthewCorpus.bump(); }); tick(); };
    /** @param {any} [over] */
    const page = (over) => {
      const h = renderHook((props) => useDomAnnotationSync(props), { initialProps: baseProps(over) });
      tick();
      sel().selectAllChildren(p);
      expect(window.applyDOMLinks).toHaveBeenCalledTimes(1);
      return h;
    };
    afterEach(() => { sel().removeAllRanges(); });

    it('the pass for a text that has loaded waits until they are let go', () => {
      page();
      load();
      expect(window.applyDOMLinks).toHaveBeenCalledTimes(1);
      act(() => { sel().removeAllRanges(); document.dispatchEvent(new Event('selectionchange')); });
      expect(window.applyDOMLinks).toHaveBeenCalledTimes(2);
      act(() => { document.dispatchEvent(new Event('selectionchange')); });
      expect(window.applyDOMLinks).toHaveBeenCalledTimes(2);
    });

    it('a mark he makes, another page and a jump under way are drawn at once', () => {
      window.LinkStore = makeMutableStore();
      const h = page();
      load();
      act(() => { window.LinkStore.bump(); });
      tick();
      expect(window.applyDOMLinks).toHaveBeenCalledTimes(2);
      h.rerender(baseProps({ placeKey: 'letter|two' }));
      tick();
      expect(window.applyDOMLinks).toHaveBeenCalledTimes(3);
      navHandoff.set('pendingScrollHlKey', 'letter:two:1');
      load();
      expect(window.applyDOMLinks).toHaveBeenCalledTimes(4);
    });
  });

  it('isolates a failing layer so the others still run (guarded)', () => {
    window.applyDOMLinks = vi.fn(() => { throw new Error('boom'); });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderHook(() => useDomAnnotationSync(baseProps()));
    act(() => { vi.advanceTimersByTime(0); });
    expect(window.applyNoteIcons).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('takes pendingOpenNote and opens the NoteSheet for the stashed group', () => {
    navHandoff.set('pendingOpenNote', 'g1');
    const props = baseProps();
    renderHook(() => useDomAnnotationSync(props));
    act(() => { vi.advanceTimersByTime(0); });
    expect(navHandoff.peek('pendingOpenNote')).toBe(null); // consumed
    act(() => { vi.advanceTimersByTime(60); });  // inner defer
    expect(props.setNoteSheetTarget).toHaveBeenCalledWith({ groupId: 'g1', startInEditMode: false });
  });

  // Leak hunt 2026-11-01: the pass's two follow-ups (the note open, the mark jump) were untracked, so a
  // screen change within their 60 / 70 ms ran them after the unmount; the jump could then start a
  // window wheel/touchmove watch that nothing would ever stop.
  it('an unmount before the pass\'s follow-ups fire stops them: no note opens, no jump runs', () => {
    navHandoff.set('pendingOpenNote', 'g1');
    navHandoff.set('pendingScrollHlKey', 'nowhere');
    const props = baseProps();
    const addSpy = vi.spyOn(window, 'addEventListener');
    const { unmount } = renderHook(() => useDomAnnotationSync(props));
    act(() => { vi.advanceTimersByTime(0); });   // the pass: both follow-ups armed
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(200); });
    expect(props.setNoteSheetTarget).not.toHaveBeenCalled();
    expect(addSpy.mock.calls.filter(([type]) => type === 'wheel' || type === 'touchmove')).toEqual([]);
    addSpy.mockRestore();
  });

  it('does not open a NoteSheet when the stashed group no longer exists', () => {
    window.NoteStore.get = vi.fn(() => null);
    navHandoff.set('pendingOpenNote', 'gone');
    const props = baseProps();
    renderHook(() => useDomAnnotationSync(props));
    act(() => { vi.advanceTimersByTime(0); });
    act(() => { vi.advanceTimersByTime(60); });
    expect(props.setNoteSheetTarget).not.toHaveBeenCalled();
  });

  it('re-runs the apply pass when a lazy corpus finishes loading (cold-load race)', () => {
    // Repro of the reported bug: on a DIRECT entry to a chapter (cold-boot
    // resume / History / a Library tap) the corpus loads AFTER the initial
    // store-driven apply ran over the "Loading…" placeholder, with no store
    // mutation to re-trigger it — so marks/notes/icons never paint until the
    // user flips the page. The corpus version is now an apply dep, so a load
    // re-runs the pass. (Pre-fix this asserts 1 === 2 and FAILS — a true
    // RED→GREEN guard.)
    renderHook(() => useDomAnnotationSync(baseProps({ screen: 'bible-ch', letterId: 'genesis' })));
    act(() => { vi.advanceTimersByTime(0); });
    expect(window.applyDOMHighlights).toHaveBeenCalledTimes(1); // initial pass (placeholder DOM)
    act(() => { window.__bibleCorpus.bump(); });                // corpus resolves → verses mount
    act(() => { vi.advanceTimersByTime(0); });
    expect(window.applyDOMHighlights).toHaveBeenCalledTimes(2); // re-paints over the real verse DOM
    expect(window.applyNoteIcons).toHaveBeenCalledTimes(2);
  });

  it('re-applies on the matthew and vot corpus loads too', () => {
    renderHook(() => useDomAnnotationSync(baseProps()));
    act(() => { vi.advanceTimersByTime(0); });
    const base = window.applyDOMHighlights.mock.calls.length;
    act(() => { window.__matthewCorpus.bump(); });
    act(() => { vi.advanceTimersByTime(0); });
    act(() => { window.__votCorpus.bump(); });
    act(() => { vi.advanceTimersByTime(0); });
    expect(window.applyDOMHighlights).toHaveBeenCalledTimes(base + 2);
  });

  it('re-applies when the Answers corpus lands: a topic opened by link paints its marks (n4-02 probe)', () => {
    // Answers is its own lazy file (sync-loaders.js __answersCorpus); a topic opened cold by a
    // ?p= link mounted after the first pass and nothing ran the pass again.
    renderHook(() => useDomAnnotationSync(baseProps({ screen: 'wtlb-entry', letterId: 'regarding-spiritual-gifts' })));
    act(() => { vi.advanceTimersByTime(0); });
    const base = window.applyDOMHighlights.mock.calls.length;
    act(() => { window.__answersCorpus.bump(); });
    act(() => { vi.advanceTimersByTime(0); });
    expect(window.applyDOMHighlights).toHaveBeenCalledTimes(base + 1);
  });

  it('runs the corpus remap after the paint passes, guarded like them', () => {
    remapCorpusMarks.mockImplementation(() => { throw new Error('boom'); });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderHook(() => useDomAnnotationSync(baseProps()));
    act(() => { vi.advanceTimersByTime(0); });
    expect(remapCorpusMarks).toHaveBeenCalledTimes(1);
    expect(remapCorpusMarks.mock.invocationCallOrder[0]).toBeGreaterThan(window.applyNoteIcons.mock.invocationCallOrder[0]);
    expect(errSpy).toHaveBeenCalledWith('remapCorpusMarks failed', expect.any(Error));
    errSpy.mockRestore();
    remapCorpusMarks.mockReset();
  });

  it('re-applies when a chapter changes without changing the screen or letter id', () => {
    const props = baseProps({ screen: 'matthew-ch', placeKey: 'matthew-ch|matthew|1|||' });
    const { rerender } = renderHook((p) => useDomAnnotationSync(p), { initialProps: props });
    act(() => { vi.advanceTimersByTime(0); });
    expect(window.applyDOMHighlights).toHaveBeenCalledTimes(1);

    rerender({ ...props, placeKey: 'matthew-ch|matthew|2|||' });
    act(() => { vi.advanceTimersByTime(0); });
    expect(window.applyDOMHighlights).toHaveBeenCalledTimes(2);
    expect(window.applyNoteIcons).toHaveBeenCalledTimes(2);
  });

  it('re-applies when a Bible Study part changes on the same route', () => {
    const props = baseProps({ screen: 'bible-study-chapter', placeKey: 'bible-study-chapter||||study-a|part-1' });
    const { rerender } = renderHook((p) => useDomAnnotationSync(p), { initialProps: props });
    act(() => { vi.advanceTimersByTime(0); });

    rerender({ ...props, placeKey: 'bible-study-chapter||||study-a|part-2' });
    act(() => { vi.advanceTimersByTime(0); });
    expect(window.applyDOMHighlights).toHaveBeenCalledTimes(2);
    expect(window.applyDOMLinks).toHaveBeenCalledTimes(2);
  });

  it('consumes pendingScrollHlKey once it scrolls the matching mark into view', () => {
    const el = document.createElement('div');
    el.setAttribute('data-hl-key', 'k1');
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);
    navHandoff.set('pendingScrollHlKey', 'k1');
    renderHook(() => useDomAnnotationSync(baseProps()));
    act(() => { vi.advanceTimersByTime(0); });
    expect(navHandoff.peek('pendingScrollHlKey')).toBe('k1'); // peeked, not taken, until the mark is found
    act(() => { vi.advanceTimersByTime(70); });
    expect(el.scrollIntoView).toHaveBeenCalled();
    expect(navHandoff.peek('pendingScrollHlKey')).toBe(null); // consumed once it scrolled
    document.body.removeChild(el);
  });

  it('a mark on a study note opens at the copy this view of the notes has (renderer/mark-keys.js)', () => {
    const el = document.createElement('div');
    el.setAttribute('data-hl-key', 'study:matthew-11:panel-s4');
    el.setAttribute('data-hl-also', 'study:matthew-11:14-s1 study:matthew-11:15-s2');
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);
    navHandoff.set('pendingScrollHlKey', 'study:matthew-11:14-s1');
    renderHook(() => useDomAnnotationSync(baseProps()));
    act(() => { vi.advanceTimersByTime(0); });
    act(() => { vi.advanceTimersByTime(70); });
    expect(el.scrollIntoView).toHaveBeenCalled();
    expect(navHandoff.peek('pendingScrollHlKey')).toBe(null);
    document.body.removeChild(el);
  });

  it('a block taller than the screen lands on the marked words, not on its middle', () => {
    // A Blessed or WTLB entry is one block: The Blessed 3 is 6,669 px on a phone.
    const sc = document.createElement('div');
    sc.className = 'screen-scroll';
    sc.innerHTML = '<p data-hl-key="k2">Blessed are those who never lost their faith, <mark>But held it close</mark> their whole life</p>';
    const el = /** @type {HTMLElement} */ (sc.firstChild);
    el.scrollIntoView = vi.fn();
    Object.defineProperty(sc, 'clientHeight', { value: 600 });
    sc.scrollTo = /** @type {any} */ (vi.fn());
    sc.getBoundingClientRect = () => /** @type {any} */ ({ top: 0, height: 600 });
    el.getBoundingClientRect = () => /** @type {any} */ ({ top: 0, height: 6669 });
    const had = Range.prototype.getBoundingClientRect;
    Range.prototype.getBoundingClientRect = function () { return /** @type {any} */ ({ top: this.toString() === 'But held it close' ? 1000 : 0, height: 20 }); };
    document.body.appendChild(sc);
    navHandoff.set('pendingScrollHlKey', 'k2');
    navHandoff.set('pendingScrollText', 'But held it close');
    renderHook(() => useDomAnnotationSync(baseProps()));
    act(() => { vi.advanceTimersByTime(80); });
    expect(el.scrollIntoView).not.toHaveBeenCalled();
    expect(sc.scrollTo).toHaveBeenCalledWith({ top: 710, behavior: undefined });
    expect(navHandoff.peek('pendingScrollText')).toBe(null);
    if (had) Range.prototype.getBoundingClientRect = had; else delete (/** @type {any} */ (Range.prototype)).getBoundingClientRect;
    document.body.removeChild(sc);
  });

  it('a link’s end shows its words, and the line beside their paragraph; the next one opened within its moment keeps its own', () => {
    const marks = new Map();
    vi.stubGlobal('Highlight', class { constructor(/** @type {Range} */ r) { this.r = r; this.words = String(r); } has(/** @type {any} */ r) { return r === this.r; } });
    vi.stubGlobal('CSS', { highlights: marks });
    const page = document.createElement('div');
    page.innerHTML = '<p data-hl-key="letter:a:0">Hear Me. The wide path is broad.</p><p data-hl-key="letter:b:4">Turn back.</p>';
    const [a, b] = /** @type {HTMLElement[]} */ ([...page.children]);
    a.scrollIntoView = b.scrollIntoView = vi.fn();
    document.body.appendChild(page);
    const told = vi.fn();
    page.addEventListener('vot:linked', (/** @type {any} */ e) => told(e.target, String(e.detail)));
    const open = (/** @type {string} */ key, /** @type {string} */ text, at = 0) => {
      navHandoff.set('pendingScrollHlKey', key); navHandoff.set('pendingScrollText', text); navHandoff.set('pendingScrollFlash', key); navHandoff.set('pendingScrollAt', at);
      return renderHook(() => useDomAnnotationSync(baseProps()));
    };
    try {
      open('letter:a:0', 'The wide path is broad.');
      act(() => { vi.advanceTimersByTime(80); });
      expect(marks.get('vot-landing').words).toBe('The wide path is broad.');
      expect(a.hasAttribute('data-led-to')).toBe(true);
      act(() => { vi.advanceTimersByTime(3000); });
      open('letter:b:4', 'Turn back.');
      act(() => { vi.advanceTimersByTime(2000); });
      expect(marks.get('vot-landing').words, 'the first one’s moment is not the second’s').toBe('Turn back.');
      act(() => { vi.advanceTimersByTime(2100); });
      expect(marks.has('vot-landing')).toBe(false);
      open('letter:a:0', '', -1);
      act(() => { vi.advanceTimersByTime(80); });
      expect(told.mock.calls, 'the voice is told of words, not of a link to the whole letter').toEqual([[a, 'The wide path is broad.'], [b, 'Turn back.']]);
    } finally { vi.unstubAllGlobals(); page.remove(); }
  });

  it('a shared link’s words are lit in every block they stand in, till he taps; where they are others by now only the line stands', () => {
    const marks = new Map();
    vi.stubGlobal('Highlight', class extends Set { constructor(/** @type {Range[]} */ ...r) { super(r); } });
    vi.stubGlobal('CSS', { highlights: marks });
    const page = document.createElement('div'), lit = () => [...(marks.get('vot-landing') || [])].map(String);
    page.className = 'screen-scroll';
    page.innerHTML = '<p data-hl-key="letter:a:0">Hear Me. The way is broad</p><p data-hl-key="letter:a:1">and the gate is wide</p><p data-hl-key="letter:a:2">to destruction. Turn back.</p>';
    const blocks = /** @type {HTMLElement[]} */ ([...page.children]);
    blocks.forEach((el) => { el.scrollIntoView = vi.fn(); });
    document.body.appendChild(page);
    const open = (/** @type {string[]} */ words) => {
      const slots = { HlKey: 'letter:a:0', Flash: 'letter:a:0', Range: wordsPicked(9, words, { endKey: 'letter:a:2' }) };
      Object.entries(slots).forEach(([slot, v]) => navHandoff.set('pendingScroll' + slot, v));
      const { unmount } = renderHook(() => useDomAnnotationSync(baseProps()));
      act(() => { vi.advanceTimersByTime(80); });
      return unmount;
    };
    try {
      const left = open(['The way is broad', 'to destruction']);
      act(() => { vi.advanceTimersByTime(60000); });
      expect(lit()).toEqual(['The way is broad', 'and the gate is wide', 'to destruction.']);
      expect(blocks.map((el) => el.hasAttribute('data-led-to'))).toEqual([true, true, true]);
      blocks[1].click();
      expect(lit()).toEqual([]);
      left();
      blocks.forEach((el) => el.removeAttribute('data-led-to'));
      open(['The way is narrow', 'to life']);
      expect(lit()).toEqual([]);
      expect(blocks[0].hasAttribute('data-led-to')).toBe(true);
    } finally { vi.unstubAllGlobals(); page.remove(); }
  });

  // A shared link to a section of More Than a Man (its first block is a prophecy's cards) or a part of The Lamb of God (a heading)
  // found no block, and the opening page stood 2.4 s longer over the app: 46 pages.
  it('a link to the top of a page with no block of that key has landed once the page stands there', () => {
    const sc = document.createElement('div');
    sc.className = 'pager-page is-active';
    sc.innerHTML = '<div class="screen-scroll"><p data-hl-key="letter:mtm-ch2:0:ot:0">In the beginning</p></div>';
    document.body.appendChild(sc);
    const landed = vi.fn();
    sc.addEventListener('vot:landing', landed, true);
    const go = (key, placeKey) => {
      navHandoff.set('pendingScrollHlKey', key);
      const { unmount } = renderHook(() => useDomAnnotationSync(baseProps({ screen: 'bible-study-chapter', placeKey })));
      act(() => { vi.advanceTimersByTime(80); });
      unmount();
    };
    const col = /** @type {HTMLElement} */ (sc.firstElementChild);
    col.scrollTop = 900;                                                           // where he was in it last
    go('letter:mtm-ch2:0', 'home||||||');                                          // the page before it is still drawn
    go('letter:mtm-ch2:7', 'bible-study-chapter||||mtm|mtm-ch2');                  // a passage that is not here
    expect(landed).not.toHaveBeenCalled();
    expect(col.scrollTop).toBe(900);
    go('letter:mtm-ch2:0', 'bible-study-chapter||||mtm|mtm-ch2');
    expect(landed).toHaveBeenCalledTimes(1);
    expect(col.scrollTop, 'the top is what the link names').toBe(0);
    document.body.removeChild(sc);
  });

  describe('pendingScrollHlKey on a cold corpus (sweep v010)', () => {
    /** The mark's block, as the verse DOM renders it once the corpus lands. */
    const mountMark = (key) => {
      const el = document.createElement('div');
      el.setAttribute('data-hl-key', key);
      el.scrollIntoView = vi.fn();
      document.body.appendChild(el);
      return el;
    };
    afterEach(() => { document.querySelectorAll('[data-hl-key]').forEach((n) => n.remove()); });

    it('keeps the key while the route shows its Loading placeholder and scrolls once the corpus lands', () => {
      // Library -> a bookmark deep in Matthew 5, before bundle-a-matthew has
      // loaded: navigateToLink stashes the key and navigates at once, so the
      // first pass runs over the "Loading Matthew…" placeholder. Pre-fix that
      // pass took the slot, the 70 ms query found nothing, and the re-run the
      // corpus load triggers found the slot empty: the chapter opened unscrolled.
      navHandoff.set('pendingScrollHlKey', 'matthew:5:12');
      renderHook(() => useDomAnnotationSync(baseProps({ screen: 'matthew-ch', placeKey: 'matthew-ch|matthew|5||||' })));
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });               // placeholder only: nothing to scroll to
      expect(navHandoff.peek('pendingScrollHlKey')).toBe('matthew:5:12'); // still waiting

      const el = mountMark('matthew:5:12');                       // corpus resolves -> verses mount
      act(() => { window.__matthewCorpus.bump(); });
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
      expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
      expect(navHandoff.peek('pendingScrollHlKey')).toBe(null);  // consumed after the scroll
    });

    it('drops the key when the reader leaves before the mark appears, instead of jumping a later page', () => {
      navHandoff.set('pendingScrollHlKey', 'matthew:5:12');
      const props = baseProps({ screen: 'matthew-ch', placeKey: 'matthew-ch|matthew|5||||' });
      const { rerender } = renderHook((p) => useDomAnnotationSync(p), { initialProps: props });
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });               // missed on the placeholder: waits
      expect(navHandoff.peek('pendingScrollHlKey')).toBe('matthew:5:12');

      // The reader gives up and opens another page; that page happens to
      // render the same block. The abandoned jump must not yank it.
      const el = mountMark('matthew:5:12');
      rerender({ ...props, screen: 'bible-ch', placeKey: 'bible-ch|genesis|1||||' });
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });
      expect(el.scrollIntoView).not.toHaveBeenCalled();
      expect(navHandoff.peek('pendingScrollHlKey')).toBe(null);  // dropped, not left to linger
    });

    it('keeps waiting across passes on the same page (a store bump before the corpus lands)', () => {
      navHandoff.set('pendingScrollHlKey', 'matthew:5:12');
      renderHook(() => useDomAnnotationSync(baseProps({ screen: 'matthew-ch', placeKey: 'matthew-ch|matthew|5||||' })));
      act(() => { vi.advanceTimersByTime(70); });
      act(() => { window.__votCorpus.bump(); });                  // an unrelated re-run, same page
      act(() => { vi.advanceTimersByTime(70); });
      expect(navHandoff.peek('pendingScrollHlKey')).toBe('matthew:5:12');
      const el = mountMark('matthew:5:12');
      act(() => { window.__matthewCorpus.bump(); });
      act(() => { vi.advanceTimersByTime(70); });
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('never yanks the reader back when a later store bump finds a mark that mounted unseen (refuter repro)', () => {
      // Cold start, Library -> a mark in a Bible Study chapter before
      // bible-studies.js loaded: the first pass misses on "Loading…". The
      // chapter then renders with no pass to see it, the reader reads on, and
      // their next annotation re-runs the pass. Scrolling then would yank them
      // back to the Library target long after the page opened.
      window.AnnotationStore = makeMutableStore();
      const ann = /** @type {any} */ (window.AnnotationStore);
      navHandoff.set('pendingScrollHlKey', 'study:purity:ch1:p7');
      renderHook(() => useDomAnnotationSync(baseProps({ screen: 'bible-study-chapter', placeKey: 'bible-study-chapter|||purity|purity-ch1' })));
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });               // placeholder miss
      const el = mountMark('study:purity:ch1:p7');
      act(() => { vi.advanceTimersByTime(5000); });             // the reader has the page a while
      expect(el.scrollIntoView).not.toHaveBeenCalled();
      act(() => { ann.bump(); });                                // their next annotation
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });
      expect(el.scrollIntoView).not.toHaveBeenCalled();
      expect(navHandoff.peek('pendingScrollHlKey')).toBe(null);  // the stale jump is dropped, not left armed
    });

    it('words that mount while a look is planned are the ones it waits for: a shared answer opened at its title', () => {
      window.AnnotationStore = makeMutableStore();
      const ann = /** @type {any} */ (window.AnnotationStore);
      navHandoff.set('pendingScrollHlKey', 'wtlb:pride:226');
      renderHook(() => useDomAnnotationSync(baseProps({ screen: 'answers-entry', placeKey: 'answers-entry|||pride' })));
      act(() => { vi.advanceTimersByTime(70); });               // the topic waits for its details: nothing there yet
      act(() => { ann.bump(); });                                // his marks come from storage: one more look is planned
      act(() => { vi.advanceTimersByTime(60); });
      const el = mountMark('wtlb:pride:226');                    // the words come, and that look is taken before their own
      const v = window.__hlDomV;
      act(() => { window.__hlDomV = (v || 0) + 1; window.dispatchEvent(new Event('vot-hl-dom')); });
      act(() => { vi.advanceTimersByTime(200); });
      window.__hlDomV = v;
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
      expect(navHandoff.peek('pendingScrollHlKey')).toBe(null);
    });

    it('scrolls a study chapter opened cold once the studies finish loading', () => {
      // bible-studies.js is not a lazy corpus: App's studiesLoading flag is the
      // signal, and its flip re-runs the pass as the chapter's blocks mount.
      navHandoff.set('pendingScrollHlKey', 'study:purity:ch1:p7');
      const props = baseProps({ screen: 'bible-study-chapter', placeKey: 'bible-study-chapter|||purity|purity-ch1', studiesLoading: true });
      const { rerender } = renderHook((p) => useDomAnnotationSync(p), { initialProps: props });
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });               // "Loading…" placeholder: waits
      expect(navHandoff.peek('pendingScrollHlKey')).toBe('study:purity:ch1:p7');

      const el = mountMark('study:purity:ch1:p7');                // studies land -> chapter mounts
      rerender({ ...props, studiesLoading: false });
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
      expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
      expect(navHandoff.peek('pendingScrollHlKey')).toBe(null);
    });

    it('drops the wait once the reader scrolls the page themselves', () => {
      navHandoff.set('pendingScrollHlKey', 'matthew:5:12');
      renderHook(() => useDomAnnotationSync(baseProps({ screen: 'matthew-ch', placeKey: 'matthew-ch|matthew|5||||' })));
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });               // missed: waits
      window.dispatchEvent(new Event('touchmove'));              // the reader scrolls
      expect(navHandoff.peek('pendingScrollHlKey')).toBe(null);
      const el = mountMark('matthew:5:12');
      act(() => { window.__matthewCorpus.bump(); });             // even a load re-run no longer jumps
      act(() => { vi.advanceTimersByTime(0); });
      act(() => { vi.advanceTimersByTime(70); });
      expect(el.scrollIntoView).not.toHaveBeenCalled();
    });

    it('a pending timer acts only on the key still in the slot (a newer jump, goHome)', () => {
      const mark = mountMark('k1');
      navHandoff.set('pendingScrollHlKey', 'k1');
      renderHook(() => useDomAnnotationSync(baseProps()));
      act(() => { vi.advanceTimersByTime(0); });                  // pass schedules the 70 ms query for k1
      navHandoff.set('pendingScrollHlKey', 'k2');                 // a newer jump lands before it fires
      act(() => { vi.advanceTimersByTime(70); });
      expect(mark.scrollIntoView).not.toHaveBeenCalled();
      expect(navHandoff.peek('pendingScrollHlKey')).toBe('k2');   // the stale k1 timer left it alone

      navHandoff.set('pendingScrollHlKey', 'k1');
      act(() => { window.__votCorpus.bump(); });
      act(() => { vi.advanceTimersByTime(0); });                  // pass schedules a query for k1
      navHandoff.clear('pendingScrollHlKey');                     // goHome inside the 70 ms window
      act(() => { vi.advanceTimersByTime(70); });
      expect(mark.scrollIntoView).not.toHaveBeenCalled();
    });
  });
});

describe('useDomAnnotationSync — active-note toggle', () => {
  it('sets __activeNoteGroup to the open note group and re-applies', () => {
    renderHook(() => useDomAnnotationSync(baseProps({ noteSheetTarget: { groupId: 'gX' } })));
    expect(window.__activeNoteGroup).toBe('gX');
    expect(window.applyActiveNoteState).toHaveBeenCalled();
  });

  it('clears __activeNoteGroup to null when no note is open', () => {
    renderHook(() => useDomAnnotationSync(baseProps({ noteSheetTarget: null })));
    expect(window.__activeNoteGroup).toBe(null);
  });
});
