/* W4.5 + annotation tap routing — SelectionToolbar contract.
   ────────────────────────────────────────────────────────────
   Locks the pointer-drag and tap-routing behaviors:

     P1-11a every toolbar control has an accessible name: the container is a
           named role="toolbar", style buttons announce Highlight/Underline/
           Squiggle (with aria-checked tracking the active style), and color
           swatches announce their color (+ pressed when that color is live).
     P1-15 ▲/▼ scroll-nudge buttons scroll the reading container (.screen-
           scroll ancestor) by ~60% of its visible height WITHOUT clearing the
           active selection — the Android freeze where a selection longer than
           one viewport couldn't be highlighted because drags only EXTEND the
           selection (the page can't scroll mid-selection).

     W4.5  mouse-drag selection (pointerdown → selection → pointerup)
           raises the toolbar; a plain click (collapsed selection) does not.
     tap   a click or brief touch on an existing highlight/note mark or icon
           routes to the action chip / note sheet / multi-note popover.
           Long-press (contextmenu) NEVER routes a tap — only brief taps
           (< 300 ms) and mouse clicks open chips/notes.
     raise a long-press / right-click that produced a TEXT SELECTION still
           raises the toolbar (the Android selection path, where the native
           selection machinery swallows pointerup/touchend); a bare long-press
           with nothing selected raises nothing.

   The handlers live inside a mount-time useEffect closure (attached to
   `document`), so they can only be exercised by rendering the component and
   dispatching real events. window.getSelection is stubbed over a REAL Range
   so cloneContents()/computeOffset()/treeWalker still operate on real nodes
   (jsdom's native Selection model is unreliable for addRange()). */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { SelectionToolbar, selectionClearance } from './SelectionToolbar.jsx';
import { ROOM } from '../components/near.js';
import { dockTop } from './selection-drag.js';
import { snapSelectionRange as realSnapSelectionRange } from '../../renderer/annotation-engine.jsx';
import { showToast as realShowToast, _resetToasts } from '../../utils/toast.js';
import { passageLinkFor, wordsPicked } from '../../utils/passage-link.js';

let _origGetSelection;

/** Build a reading container in document.body (sibling of the React root). */
function readingContainer(hlKey, html) {
  const p = document.createElement('p');
  p.setAttribute('data-hl-key', hlKey);
  p.innerHTML = html;
  document.body.appendChild(p);
  return p;
}

/** Stub window.getSelection. Pass a real Range for a non-collapsed selection,
    or null/undefined for a collapsed (empty) selection. */
function stubSelection(range) {
  window.getSelection = () => /** @type {any} */ ({
    isCollapsed: !range,
    rangeCount: range ? 1 : 0,
    getRangeAt: () => range,
    removeAllRanges: () => {},
    toString: () => (range ? range.toString() : ''),
    // The edge auto-scroll probe collapses a clone onto the MOVING edge.
    focusNode: range ? range.endContainer : null,
    focusOffset: range ? range.endOffset : 0,
  });
}

/** Range over [start,end] of the first text node inside `el`. jsdom has no
    layout engine, so Range.getBoundingClientRect is unimplemented — stub it
    (the component only reads it to position the toolbar, cosmetic in tests). */
function rangeOver(el, start, end) {
  const tn = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null).nextNode();
  const r = document.createRange();
  r.setStart(tn, start);
  r.setEnd(tn, end);
  r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
  return r;
}

function fire(target, type, opts = {}) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, ...opts });
  target.dispatchEvent(ev);
  return ev;
}

function mount() {
  return render(
    <SelectionToolbar onLinkRequest={vi.fn()} onNoteRequest={vi.fn()} />,
  );
}

beforeEach(() => {
  _origGetSelection = window.getSelection;
  // Fake timers for every test: the component's debounces and settle waits run on the
  // test's clock, so a wait costs nothing and never races a loaded machine (ideas L5.5).
  vi.useFakeTimers();
  // Globals SelectionToolbar reads as free variables (provided by the bundle
  // IIFE in production; stubbed here). StorageHealth / findEntryContext /
  // _bookmarkSourceLabel / bkmId are typeof-guarded in the component, so
  // they can stay undefined.
  /** @type {any} */ (globalThis).HL_COLORS = ['yellow', 'green', 'blue', 'pink', 'orange'];
  /** @type {any} */ (globalThis).HighlightStore = { get: () => [] };
  /** @type {any} */ (globalThis).AnnotationStore = {
    get: () => [], all: () => ({}), getByGroup: () => [], add: vi.fn(), removeGroup: vi.fn(), convertGroup: vi.fn(),
  };
  /** @type {any} */ (globalThis).NoteStore = { get: () => null, set: vi.fn(), remove: vi.fn() };
  /** @type {any} */ (globalThis).BookmarkStore = { add: vi.fn() };
  /** @type {any} */ (globalThis).ConfirmStrip = vi.fn(() => null);   // ANN2: capture the question/onConfirm props
  /** @type {any} */ (globalThis).snapRangeToWords = (_t, s, e) => ({ start: s, end: e });
  // Identity stub (mirrors snapRangeToWords above) — the line-break-seam logic is
  // covered in annotation-engine.test.jsx; here we assert raw offsets pass through.
  /** @type {any} */ (globalThis).snapSelectionRange = (_c, _t, s, e) => ({ start: s, end: e });
  /** @type {any} */ (globalThis).hlId = () => 'hl_test';
  window.__showAnnChip = vi.fn();
  window.__openNote = vi.fn();
  window.__showMultiNote = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.getSelection = _origGetSelection;
  document.body.innerHTML = '';
  delete /** @type {any} */ (globalThis).HL_COLORS;
  delete /** @type {any} */ (globalThis).HighlightStore;
  delete /** @type {any} */ (globalThis).AnnotationStore;
  delete /** @type {any} */ (globalThis).NoteStore;
  delete /** @type {any} */ (globalThis).BookmarkStore;
  delete /** @type {any} */ (globalThis).ConfirmStrip;
  delete /** @type {any} */ (globalThis).snapRangeToWords;
  delete /** @type {any} */ (globalThis).snapSelectionRange;
  delete /** @type {any} */ (globalThis).hlId;
});

describe('SelectionToolbar — W4.5 mouse-drag selection', () => {
  it('raises the toolbar after pointerup with a non-collapsed selection', async () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ');
    mount();
    stubSelection(rangeOver(c, 0, 14)); // "The Revelation"
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250); // past the 150ms computeAndShow
    });
    const tb = document.querySelector('.sel-toolbar');
    expect(tb).not.toBeNull();
    expect(tb.querySelector('.sel-toolbar-colors')).not.toBeNull();
    expect([...tb.querySelectorAll('.sel-action-btn span')].map((s) => s.textContent))
      .toEqual(['Note', 'Link', 'Copy', 'Share', 'Search']);
  });

  it('does not raise the toolbar on a plain click (collapsed selection)', async () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ');
    mount();
    stubSelection(null); // collapsed — a click, not a drag
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 5, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(document.querySelector('.sel-toolbar')).toBeNull();
  });

  it('applies a kind:"squiggle" annotation when the Squiggle style is selected', async () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ');
    mount();
    stubSelection(rangeOver(c, 0, 14)); // "The Revelation"
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    const squiggleBtn = document.querySelector('.sel-style-btn-squiggle');
    expect(squiggleBtn).not.toBeNull();
    act(() => { fire(squiggleBtn, 'click'); });
    const greenBtn = document.querySelector('.sel-color-btn[data-color="green"]');
    expect(greenBtn).not.toBeNull();
    act(() => { fire(greenBtn, 'click'); });
    expect(/** @type {any} */ (globalThis).AnnotationStore.add).toHaveBeenCalledWith(
      'bible:test:1:1',
      expect.objectContaining({ kind: 'squiggle', color: 'green' }),
    );
  });
});

/* 2026-12-23 (lane break): two lines of Words To Live By, parted by a <br>, were kept as one word, "proceedsFrom". */
describe('SelectionToolbar — a mark over two lines keeps them apart', () => {
  it('records a line break where the <br> stands', async () => {
    const c = readingContainer('wtlb:test:1', 'x');
    c.innerHTML = 'Every word that proceeds<br>From the mouth of The Lord';
    mount();
    const r = document.createRange();
    r.setStart(c.firstChild, 11); r.setEnd(c.lastChild, 14);
    r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
    stubSelection(r);
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => { fire(c, 'pointerup', { clientX: 80, clientY: 5 }); await vi.advanceTimersByTimeAsync(250); });
    act(() => { fire(document.querySelector('.sel-color-btn[data-color="yellow"]'), 'click'); });
    expect(/** @type {any} */ (globalThis).AnnotationStore.add).toHaveBeenCalledWith('wtlb:test:1',
      expect.objectContaining({ start: 11, end: 38, text: 'that proceeds\nFrom the mouth' }));
  });
});

/* 2026-12-23 (lane break): the Home Screen steps came up over the sheet; a press in them lowered it, the lift raised it
   on top of them, and Back closed it first: a press that did nothing he could see. */
describe('SelectionToolbar — a press in a sheet that lies over it is that sheet\'s', () => {
  it('stays as it is under it, and goes down for a press on the page', async () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of the Lord');
    mount();
    stubSelection(rangeOver(c, 0, 14));
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => { fire(c, 'pointerup', { clientX: 80, clientY: 5 }); await vi.advanceTimersByTimeAsync(250); });
    const up = () => !!document.querySelector('.sel-color-btn');
    expect(up()).toBe(true);
    const ids = ['selection-toolbar', 'install-steps'];
    /** @type {any} */ (globalThis).modalRegistry = { openIds: () => ids };
    const steps = document.body.appendChild(document.createElement('div'));
    steps.setAttribute('role', 'dialog');
    act(() => { fire(steps, 'pointerdown', { clientX: 5, clientY: 5 }); });
    expect(up()).toBe(true);
    ids.reverse();   // the sheet under it, whose words are chosen: a press there is the selection's
    act(() => { fire(steps, 'pointerdown', { clientX: 5, clientY: 5 }); });
    expect(up()).toBe(false);
    steps.remove();
    delete /** @type {any} */ (globalThis).modalRegistry;
  });
});

/* 2026-12-27: Ctrl+A with a note open took the chapter behind it, and this sheet ("John 3:1-36") came up over the note. */
describe('SelectionToolbar — words chosen behind an open sheet', () => {
  const chosen = async (/** @type {any} */ over) => {
    const page = readingContainer('bible:test:1:1', 'The Revelation of the Lord');
    const c = over.holds ? over.el.appendChild(page) : page;
    document.body.appendChild(over.el);
    mount();
    stubSelection(rangeOver(c, 0, 14));
    await act(async () => { document.dispatchEvent(new Event('selectionchange')); await vi.advanceTimersByTimeAsync(700); });
    over.el.remove();
    return !!document.querySelector('.sel-color-btn');
  };
  const sheet = (/** @type {string} */ name) => { const el = document.createElement('div'); el.className = name; el.setAttribute('aria-modal', 'true'); return el; };

  it('raise nothing over it', async () => { expect(await chosen({ el: sheet('note-sheet') })).toBe(false); });
  it('raise it when they are the open sheet\'s own', async () => { expect(await chosen({ el: sheet('verse-sheet'), holds: true })).toBe(true); });
  it('raise it beside the computer\'s player', async () => { expect(await chosen({ el: sheet('audio-manager-sheet') })).toBe(true); });
});

/* 2026-12-27: a tap on the sheet's heading, or a click between two colors, let go of the words in Safari: the sheet stood there
   for words no longer gray, and Ctrl+C took nothing. */
describe('SelectionToolbar — a press beside its buttons', () => {
  it('leaves the words chosen; a button takes the focus as ever', async () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of the Lord');
    mount();
    stubSelection(rangeOver(c, 0, 14));
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => { fire(c, 'pointerup', { clientX: 80, clientY: 5 }); await vi.advanceTimersByTimeAsync(250); });
    const goesOn = (/** @type {string} */ on) => /** @type {Element} */ (document.querySelector('.sel-toolbar ' + on)).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(goesOn('.rd-colors')).toBe(false);
    expect(goesOn('.sel-color-btn')).toBe(true);
  });
});

/* 2026-12-27: pressed on the chosen words and dragged, the browser takes the words along and tells no lift: the sheet had gone
   down for the press and never came back, the words gray, and Escape then left the page. */
describe('SelectionToolbar — the chosen words dragged with the mouse', () => {
  it('brings the sheet back as they are let go', async () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of the Lord');
    mount();
    stubSelection(rangeOver(c, 0, 14));
    const up = () => !!document.querySelector('.sel-color-btn');
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => { fire(c, 'pointerup', { clientX: 80, clientY: 5 }); await vi.advanceTimersByTimeAsync(250); });
    expect(up()).toBe(true);
    act(() => { fire(c, 'pointerdown', { clientX: 40, clientY: 5 }); fire(c, 'dragstart', { clientX: 44, clientY: 5 }); fire(c, 'pointercancel', {}); });
    expect(up()).toBe(false);
    await act(async () => { fire(c, 'dragend', { clientX: 200, clientY: 40 }); await vi.advanceTimersByTimeAsync(250); });
    expect(up()).toBe(true);
  });
});

/* 2026-12-27: the words of a note chosen with a drag that ended beside its sheet asked "Discard this note?". */
describe('SelectionToolbar — a drag that began in an open sheet', () => {
  it('is no tap beside it; a tap beside it still is, and so is one after it', () => {
    mount();
    const overlay = document.body.appendChild(document.createElement('div')), beside = vi.fn();
    overlay.innerHTML = '<div aria-modal="true"><textarea></textarea></div>';
    overlay.addEventListener('click', beside);
    const box = overlay.querySelector('textarea');
    fire(box, 'pointerdown', { clientX: 5, clientY: 5 });
    fire(overlay, 'click', { clientX: 500, clientY: 5 });   // the browser's: on what holds both
    expect(beside).not.toHaveBeenCalled();
    fire(box, 'pointerdown', { clientX: 5, clientY: 5 });
    fire(box, 'click', { clientX: 5, clientY: 5 });
    expect(beside).toHaveBeenCalledTimes(1);
    fire(overlay, 'pointerdown', { clientX: 500, clientY: 5 });
    fire(overlay, 'click', { clientX: 500, clientY: 5 });
    expect(beside).toHaveBeenCalledTimes(2);
    overlay.remove();
  });
});

describe('SelectionToolbar — zero-width annotation guard (annotation-selection-4)', () => {
  it('does not persist a highlight for a punctuation-only selection (single container)', async () => {
    const c = readingContainer('bible:test:1:1', 'He said — and the crowd, "Amen," — went away.');
    // Real word-snap for this suite is stubbed as identity in beforeEach; swap in
    // the REAL snapSelectionRange so this test exercises the actual collapse an
    // all-punctuation run produces (annotation-engine.jsx:48: "An all-punctuation/
    // whitespace selection collapses to start===end; every caller already bails
    // on that" — applyHighlight's single-container path is the one that didn't).
    /** @type {any} */ (globalThis).snapSelectionRange = realSnapSelectionRange;
    mount();
    stubSelection(rangeOver(c, 7, 10)); // " — " (space-emdash-space) -> snaps to {10,10}
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    // The trimmed selection text is the em dash itself (non-empty), so
    // computeAndShow raises the toolbar same as any other selection.
    const yellowBtn = document.querySelector('.sel-color-btn[data-color="yellow"]');
    expect(yellowBtn).not.toBeNull();
    act(() => { fire(yellowBtn, 'click'); });
    expect(/** @type {any} */ (globalThis).AnnotationStore.add).not.toHaveBeenCalled();
  });

  /* The bail must ALSO release suppressRef, and nothing else in the file
     noticed: the Verifier deleted the `setTimeout(() => { suppressRef.current
     = false; }, 300)` line, left the guard, and got 45/45 green. The line is
     load-bearing — applyHighlight sets suppressRef true at :629 (handleNote,
     whose guard this one is modelled on, never does), and with it stuck true
     the guards at :393, :461 and :467 all return early, so the toolbar never
     appears again. No other reset rescues it: :708 needs a successful
     highlight, :750 is removeHighlight, and :1034 is a pointer-up on a toolbar
     that is not visible. One punctuation-only selection would wedge the
     selection toolbar for the rest of the session. */
  it('releases the suppress flag after the bail, so the next selection still raises the toolbar', async () => {
    const c = readingContainer('bible:test:1:1', 'He said — and the crowd, "Amen," — went away.');
    /** @type {any} */ (globalThis).snapSelectionRange = realSnapSelectionRange;
    mount();

    // 1. The punctuation-only selection that bails.
    stubSelection(rangeOver(c, 7, 10)); // " — " -> snaps to {10,10}
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    const yellowBtn = document.querySelector('.sel-color-btn[data-color="yellow"]');
    act(() => { fire(yellowBtn, 'click'); });
    expect(/** @type {any} */ (globalThis).AnnotationStore.add).not.toHaveBeenCalled();

    // 2. Past the 300 ms reset the bail schedules.
    await act(async () => { await vi.advanceTimersByTimeAsync(350); });

    // 3. A normal word selection must still be able to raise the toolbar.
    stubSelection(rangeOver(c, 11, 14)); // "and"
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(document.querySelector('.sel-color-btn[data-color="yellow"]')).not.toBeNull();
  });
});

describe('SelectionToolbar — footnote markers excluded from stored text (annotation-selection-6)', () => {
  it('strips a .fn-ref digit from the stored highlight text but keeps raw-textContent offsets', async () => {
    // "as it is written." (17 chars) + fn-ref digit "2" (container-text index
    // 17) + " Therefore" (10 chars) — three sibling text nodes under the same
    // [data-hl-key] container, exactly how Segments.jsx renders a footnote
    // marker inline (span.fn-ref, textContent = the digit).
    const c = readingContainer('letter:test:1', 'as it is written.<span class="fn-ref">2</span> Therefore');
    mount();
    const r = document.createRange();
    r.setStart(c.childNodes[0], 9);  // "written.2 Therefore" starts at "w"
    r.setEnd(c.childNodes[2], 10);   // through the end of "Therefore"
    r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
    stubSelection(r);
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    const yellowBtn = document.querySelector('.sel-color-btn[data-color="yellow"]');
    expect(yellowBtn).not.toBeNull();
    act(() => { fire(yellowBtn, 'click'); });
    // Offsets (9-28) index the RAW textContent, footnote digit included — that
    // coordinate space must not move. Only the stored display text drops the
    // digit, matching computeAndShow's own .fn-ref strip for selInfo.text.
    expect(/** @type {any} */ (globalThis).AnnotationStore.add).toHaveBeenCalledWith(
      'letter:test:1',
      expect.objectContaining({ start: 9, end: 28, text: 'written. Therefore' }),
    );
  });
});

describe('SelectionToolbar — long-press / right-click raises the toolbar (selection only)', () => {
  it('raises the toolbar when a long-press / right-click produced a text selection', () => {
    const c = readingContainer('bible:test:1:2', 'who bore witness to the word of God');
    mount();
    stubSelection(rangeOver(c, 0, 14)); // "who bore witne"
    /** @type {any} */ let ev;
    act(() => { ev = fire(c, 'contextmenu', { clientX: 20, clientY: 20 }); });
    // Suppresses the native menu and shows ours.
    expect(ev.defaultPrevented).toBe(true);
    expect(document.querySelector('.sel-toolbar')).not.toBeNull();
  });

  it('the first long-press retires the "Hold your finger" hint: it sets the hint\'s durable flag (hint1)', () => {
    const g = /** @type {any} */ (globalThis);
    let set = 0;
    g.AnnHintDismissedFlagStore = { is: () => set > 0, set: () => { set++; } };
    try {
      const c = readingContainer('bible:test:1:2', 'who bore witness to the word of God');
      mount();
      stubSelection(rangeOver(c, 0, 14));
      act(() => { fire(c, 'contextmenu', { clientX: 20, clientY: 20 }); });
      expect(document.querySelector('.sel-toolbar')).not.toBeNull();
      expect(set).toBe(1);
      act(() => { fire(c, 'contextmenu', { clientX: 20, clientY: 20 }); });
      expect(set).toBe(1);   // once: an already-set flag is not written again
    } finally { delete g.AnnHintDismissedFlagStore; }
  });

  it('a right click and a middle click on a highlight open nothing of ours; a left one its sheet', () => {
    const c = readingContainer('bible:test:1:2', '<mark class="hl-mark" data-group-id="g1" data-kind="highlight">witness</mark> to God');
    const mark = c.querySelector('mark.hl-mark');
    mount();
    stubSelection(null);
    for (const [button, times] of [[2, 0], [1, 0], [0, 1]]) {
      act(() => { for (const type of ['pointerdown', 'pointerup']) mark.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 100, clientY: 200, button })); });
      expect(window.__showAnnChip, 'button ' + button).toHaveBeenCalledTimes(times);
    }
  });

  it('a long-press on a highlight mark with NO selection does not open the chip', () => {
    const c = readingContainer(
      'bible:test:1:2',
      '<mark class="hl-mark" data-group-id="g1" data-kind="highlight">witness</mark> to God',
    );
    const mark = c.querySelector('mark.hl-mark');
    mount();
    stubSelection(null); // a bare long-press leaves a collapsed selection
    /** @type {any} */ let ev;
    act(() => { ev = fire(mark, 'contextmenu', { clientX: 100, clientY: 200 }); });
    // No chip, no note, native menu left intact (the dropped long-press behavior).
    expect(window.__showAnnChip).not.toHaveBeenCalled();
    expect(window.__openNote).not.toHaveBeenCalled();
    expect(ev.defaultPrevented).toBe(false);
    expect(document.querySelector('.sel-toolbar')).toBeNull();
  });

  it('leaves the native menu intact for a selection outside any [data-hl-key] container', () => {
    const outside = document.createElement('div');
    outside.textContent = 'app chrome, not reading text';
    document.body.appendChild(outside);
    mount();
    stubSelection(rangeOver(outside, 0, 3)); // a selection, but outside reading text
    /** @type {any} */ let ev;
    act(() => { ev = fire(outside, 'contextmenu', { clientX: 5, clientY: 5 }); });
    expect(ev.defaultPrevented).toBe(false);
    expect(document.querySelector('.sel-toolbar')).toBeNull();
  });
});

describe('SelectionToolbar — annotation tap and click routing', () => {
  // Desktop / non-text taps fire `click`; this opens the chip on a highlight.
  it('routes a click on a highlight mark to __showAnnChip', () => {
    const c = readingContainer(
      'bible:test:1:2',
      '<mark class="hl-mark" data-group-id="g9" data-kind="highlight">witness</mark> to God',
    );
    const mark = c.querySelector('mark.hl-mark');
    mount();
    stubSelection(null); // a tap leaves a collapsed selection
    act(() => { fire(mark, 'click', { clientX: 40, clientY: 60 }); });
    expect(window.__showAnnChip).toHaveBeenCalledWith(40, 60, 'bible:test:1:2', 'g9');
  });

  // Android fix: a tap on a highlight (selectable text) does NOT emit a usable
  // `click` in the WebView, so MainActivity's GestureDetector hit-tests the tap
  // point through window.__nativeTapAnnotation(cssX, cssY). elementFromPoint is
  // stubbed because jsdom has no layout engine.
  it('a reference inside marked words keeps its own tap; a mark on the reference alone opens its menu', () => {
    mount();
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'wtlb:regarding-marriage:13');
    p.innerHTML = '<mark class="hl-mark" data-group-id="g1">two of one flesh </mark><a href="#" class="wtlb-cite"><mark class="hl-mark" data-group-id="g1">(Genesis 2:21-24)</mark></a> '
      + '<a href="#" class="wtlb-cite"><mark class="hl-mark" data-group-id="g2">(Mark 10:8)</mark></a>';
    document.body.appendChild(p);
    const [words, first, alone] = p.querySelectorAll('mark');
    act(() => { fire(first, 'click', { clientX: 40, clientY: 60 }); });
    p.insertAdjacentHTML('beforeend', '<span role="link" class="letter-link-ref"><mark class="hl-mark" data-group-id="g1">The Wide Path</mark></span>');   // a study's
    act(() => { fire(p.querySelector('span mark'), 'click', { clientX: 60, clientY: 60 }); });
    expect(window.__showAnnChip).not.toHaveBeenCalled();
    act(() => { fire(words, 'click', { clientX: 10, clientY: 60 }); });
    expect(window.__showAnnChip).toHaveBeenLastCalledWith(10, 60, 'wtlb:regarding-marriage:13', 'g1');
    act(() => { fire(alone, 'click', { clientX: 90, clientY: 60 }); });
    expect(window.__showAnnChip).toHaveBeenLastCalledWith(90, 60, 'wtlb:regarding-marriage:13', 'g2');
  });

  it('a link among marked words that has led to another page leaves no menu over it', () => {
    mount();
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'wtlb:regarding-pride:109');
    p.innerHTML = '<mark class="hl-mark" data-group-id="g1">From </mark><a href="#" class="letter-link-ref"><mark class="hl-mark" data-group-id="g1">Let All in the Earth Be Brought Down</mark></a>';
    document.body.appendChild(p);
    const link = p.querySelector('a');
    link.addEventListener('click', () => p.remove());   // React has drawn the letter by the time the document hears of the click
    act(() => { fire(link.firstChild, 'click', { clientX: 40, clientY: 60 }); });
    expect(window.__showAnnChip).not.toHaveBeenCalled();
  });

  it('routes a native tap (__nativeTapAnnotation) on a highlight mark to __showAnnChip', () => {
    const c = readingContainer(
      'bible:test:1:2',
      '<mark class="hl-mark" data-group-id="g7" data-kind="highlight">witness</mark> to God',
    );
    const mark = c.querySelector('mark.hl-mark');
    mount();
    stubSelection(null);
    const origEFP = document.elementFromPoint;
    document.elementFromPoint = () => mark;
    try {
      act(() => { window.__nativeTapAnnotation(41, 61); });
    } finally {
      document.elementFromPoint = origEFP;
    }
    // chip opens at the default position (the tap point itself, no offset).
    expect(window.__showAnnChip).toHaveBeenCalledWith(41, 61, 'bible:test:1:2', 'g7');
  });

  // A native tap that lands on a note ICON must be skipped — the icon already
  // fires `click` on Android and self-routes, so routing it here too would
  // double-fire (open the note twice).
  it('native tap skips a note icon (its own click handler routes it)', () => {
    const c = readingContainer(
      'bible:test:1:2',
      'witness<span class="hl-note-icon" data-group-id="g8"></span> to God',
    );
    const icon = c.querySelector('.hl-note-icon');
    mount();
    stubSelection(null);
    const origEFP = document.elementFromPoint;
    document.elementFromPoint = () => icon;
    try {
      act(() => { window.__nativeTapAnnotation(40, 60); });
    } finally {
      document.elementFromPoint = origEFP;
    }
    expect(window.__showAnnChip).not.toHaveBeenCalled();
    expect(window.__openNote).not.toHaveBeenCalled();
  });

  // A native tap that arrives while __scrollLiftPending is set (finger just
  // lifted off a scroll) must be silently ignored — the user was scrolling,
  // not intentionally tapping the highlight.
  it('native tap is suppressed when __scrollLiftPending is set', () => {
    const c = readingContainer(
      'bible:test:1:2',
      '<mark class="hl-mark" data-group-id="g10" data-kind="highlight">word</mark>',
    );
    const mark = c.querySelector('mark.hl-mark');
    mount();
    stubSelection(null);
    window.__scrollLiftPending = true;
    const origEFP = document.elementFromPoint;
    document.elementFromPoint = () => mark;
    try {
      act(() => { window.__nativeTapAnnotation(20, 20); });
    } finally {
      document.elementFromPoint = origEFP;
      window.__scrollLiftPending = false;
    }
    expect(window.__showAnnChip).not.toHaveBeenCalled();
  });

  // A native tap on plain (non-annotated) text opens nothing.
  it('native tap on plain text opens nothing', () => {
    const c = readingContainer('bible:test:1:2', 'plain unmarked verse text');
    mount();
    stubSelection(null);
    const origEFP = document.elementFromPoint;
    document.elementFromPoint = () => c; // the container has no mark ancestor
    try {
      act(() => { window.__nativeTapAnnotation(10, 10); });
    } finally {
      document.elementFromPoint = origEFP;
    }
    expect(window.__showAnnChip).not.toHaveBeenCalled();
    expect(window.__openNote).not.toHaveBeenCalled();
  });

  it('a click on plain (non-annotated) text opens nothing', () => {
    const c = readingContainer('bible:test:1:2', 'plain unmarked verse text');
    mount();
    stubSelection(null);
    act(() => { fire(c, 'click', { clientX: 10, clientY: 10 }); });
    expect(window.__showAnnChip).not.toHaveBeenCalled();
    expect(window.__openNote).not.toHaveBeenCalled();
  });

  it('routes a click on a note mark to __openNote', () => {
    const c = readingContainer(
      'bible:test:1:2',
      '<mark class="hl-mark hl-note" data-group-id="g2" data-kind="note">witness</mark> to God',
    );
    const mark = c.querySelector('mark.hl-mark');
    mount();
    stubSelection(null);
    // Note-ness is a NoteStore entry now (not data-kind) — make g2 a note.
    /** @type {any} */ (globalThis).NoteStore.get = (g) => (g === 'g2' ? { groupId: 'g2' } : null);
    act(() => { fire(mark, 'click', { clientX: 10, clientY: 10 }); });
    expect(window.__openNote).toHaveBeenCalledWith('g2');
    expect(window.__showAnnChip).not.toHaveBeenCalled();
  });

  it('routes a click on a note icon to __openNote', () => {
    const c = readingContainer(
      'bible:test:1:2',
      'witness<span class="hl-note-icon" data-group-id="g3"></span> to God',
    );
    const icon = c.querySelector('.hl-note-icon');
    mount();
    stubSelection(null);
    act(() => { fire(icon, 'click', { clientX: 10, clientY: 10 }); });
    expect(window.__openNote).toHaveBeenCalledWith('g3');
  });

  // ANN5: the overlapping-note WINNER selection uses document.elementsFromPoint
  // (plural) to gather every noted mark at the tap point — >1 distinct group opens
  // the multi-note popover, otherwise the single note. jsdom has no layout, so
  // elementsFromPoint must be stubbed (the existing tests only stub the SINGULAR
  // elementFromPoint, leaving this branch unexercised).
  it('routes overlapping note marks to __showMultiNote (elementsFromPoint winner)', () => {
    const c = readingContainer(
      'bible:test:1:2',
      '<mark class="hl-mark hl-note" data-group-id="g1" data-kind="note">over</mark>'
      + '<mark class="hl-mark hl-note" data-group-id="g2" data-kind="note">lap</mark> to God',
    );
    const marks = c.querySelectorAll('mark.hl-mark');
    mount();
    stubSelection(null);
    /** @type {any} */ (globalThis).NoteStore.get = (g) => ((g === 'g1' || g === 'g2') ? { groupId: g } : null);
    const origEFP = document.elementsFromPoint;
    document.elementsFromPoint = () => [marks[0], marks[1]]; // both noted marks under the tap
    try {
      act(() => { fire(marks[0], 'click', { clientX: 10, clientY: 10 }); });
    } finally {
      document.elementsFromPoint = origEFP;
    }
    expect(window.__showMultiNote).toHaveBeenCalledTimes(1);
    const [gids] = /** @type {any} */ (window.__showMultiNote).mock.calls[0];
    expect([...gids].sort()).toEqual(['g1', 'g2']);
    expect(window.__openNote).not.toHaveBeenCalled();
  });

  it('routes a single note when elementsFromPoint finds no other overlap', () => {
    const c = readingContainer(
      'bible:test:1:2',
      '<mark class="hl-mark hl-note" data-group-id="g5" data-kind="note">solo</mark> to God',
    );
    const mark = c.querySelector('mark.hl-mark');
    mount();
    stubSelection(null);
    /** @type {any} */ (globalThis).NoteStore.get = (g) => (g === 'g5' ? { groupId: 'g5' } : null);
    const origEFP = document.elementsFromPoint;
    document.elementsFromPoint = () => [mark]; // only this mark at the point
    try {
      act(() => { fire(mark, 'click', { clientX: 10, clientY: 10 }); });
    } finally {
      document.elementsFromPoint = origEFP;
    }
    expect(window.__openNote).toHaveBeenCalledWith('g5');
    expect(window.__showMultiNote).not.toHaveBeenCalled();
  });

});

describe('SelectionToolbar — verse-number crossing (Android menu + copy)', () => {
  // Helper: cross-element range from first text node in startEl[startOff] to
  // first text node in endEl[endOff]. Mimics a selection that spans a .verse-num
  // sibling into a [data-hl-key] reading container.
  function crossRange(startEl, startOff, endEl, endOff) {
    const sn = document.createTreeWalker(startEl, NodeFilter.SHOW_TEXT, null).nextNode();
    const en = document.createTreeWalker(endEl, NodeFilter.SHOW_TEXT, null).nextNode();
    const r = document.createRange();
    r.setStart(sn, startOff);
    r.setEnd(en, endOff);
    r.getBoundingClientRect = () =>
      /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
    return r;
  }

  it('suppresses the native menu when selection starts on a verse-num but ends in reading text', () => {
    const numSpan = document.createElement('span');
    numSpan.className = 'verse-num';
    numSpan.textContent = '3';
    document.body.appendChild(numSpan);
    const c = readingContainer('bible:test:1:3', 'In the beginning God created');
    mount();
    stubSelection(crossRange(numSpan, 0, c, 5));
    /** @type {any} */ let ev;
    act(() => { ev = fire(numSpan, 'contextmenu', { clientX: 5, clientY: 5 }); });
    expect(ev.defaultPrevented).toBe(true);
    expect(document.querySelector('.sel-toolbar')).not.toBeNull();
  });

  it('Copy button writes text WITH verse numbers; clean text (without verse-num) still used for the toolbar', () => {
    const numSpan = document.createElement('span');
    numSpan.className = 'verse-num';
    numSpan.textContent = '5';
    document.body.appendChild(numSpan);
    const c = readingContainer('bible:test:1:5', 'God called the light Day');

    const writtenTexts = /** @type {string[]} */ ([]);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (t) => { writtenTexts.push(t); return Promise.resolve(); } },
      writable: true, configurable: true,
    });

    mount();
    // Range from verse-num "5" into verse text (first 17 chars = "God called the li")
    stubSelection(crossRange(numSpan, 0, c, 17));
    act(() => { fire(numSpan, 'contextmenu', { clientX: 5, clientY: 5 }); });
    expect(document.querySelector('.sel-toolbar')).not.toBeNull();

    const copyBtn = /** @type {any} */ ([...document.querySelectorAll('.sel-action-btn span')]
      .find((s) => s.textContent === 'Copy')?.closest('.sel-action-btn'));
    expect(copyBtn).not.toBeNull();
    act(() => { fire(copyBtn, 'click'); });

    expect(writtenTexts.length).toBe(1);
    // Copy text preserves the verse number "5"
    expect(writtenTexts[0]).toMatch(/5/);
    // Copy text also includes the reading content
    expect(writtenTexts[0]).toMatch(/God called the li/);
  });
});

/* FIXC (REVIEW-readers 1, REVIEW-android 3, REVIEW-tests 1): the docked sheet must never sit over the words it acts
   on. In the spirit of main's "near-top selection never sits under the toolbar" and "keeps the toolbar off the
   player", deleted when the bar became a sheet docked at the foot: the page now scrolls the words clear instead. */
describe('selectionClearance: how far the page moves the selected words clear of the docked sheet', () => {
  // A 915 px screen with a 320 px sheet: its top at 595. lineH 28 → the end handle's gap is 32 (sane-bounded 32..80).
  const base = { sheetTop: 595, viewportH: 915, lineH: 28, maxScrollDown: 5000 };

  it('words above the sheet (and their end handle): the page does not move', () => {
    expect(selectionClearance({ ...base, selTop: 400, selBottom: 420 })).toEqual({ scroll: 0, pad: 0 });
    expect(selectionClearance({ ...base, selTop: 540, selBottom: 563 })).toEqual({ scroll: 0, pad: 0 });   // 563 + 32 = 595
  });

  it('words under the sheet: the page scrolls them up just past its top, with the handle\'s gap', () => {
    expect(selectionClearance({ ...base, selTop: 710, selBottom: 763 })).toEqual({ scroll: 200, pad: 0 });   // 763 + 32 − 595
  });

  it('at the chapter\'s foot the page gets the room it lacks, and only that', () => {
    expect(selectionClearance({ ...base, selTop: 638, selBottom: 658, maxScrollDown: 0 })).toEqual({ scroll: 95, pad: 95 });
    expect(selectionClearance({ ...base, selTop: 638, selBottom: 658, maxScrollDown: 40 })).toEqual({ scroll: 95, pad: 55 });
  });

  it('an end off the screen: a select-all moves nothing; a word cut off at the foot comes up, and a longer choice as far as its start', () => {
    expect(selectionClearance({ ...base, selTop: -1900, selBottom: 1400 })).toEqual({ scroll: 0, pad: 0 });
    expect(selectionClearance({ ...base, selTop: 900, selBottom: 930, top: 56 })).toEqual({ scroll: 367, pad: 0 });
    expect(selectionClearance({ ...base, selTop: 500, selBottom: 1300, top: 56 })).toEqual({ scroll: 444, pad: 0 });
  });

  it('words drawn up the page by their start: that start stays in sight, however little of the rest does', () => {
    const drawn = { ...base, keep: /** @type {const} */ ('start'), top: 56, selBottom: 763 };
    expect(selectionClearance({ ...drawn, selTop: 120 })).toEqual({ scroll: 64, pad: 0 });
    expect(selectionClearance({ ...drawn, selTop: 50 })).toEqual({ scroll: 0, pad: 0 });
    expect(selectionClearance({ ...drawn, selTop: 700 })).toEqual({ scroll: 200, pad: 0 });   // both fit
  });

  // 12-24: a verse tapped at the foot of the screen lay under its own sheet, whole
  it('a verse tapped is seen whole wherever it stood, and its beginning where it is longer than the room', () => {
    const tapped = { ...base, keep: /** @type {const} */ ('whole'), top: 66, cover: 74, maxScrollUp: 900 };
    expect(selectionClearance({ ...tapped, selTop: 300, selBottom: 420 })).toEqual({ scroll: 0, pad: 0 });       // seen already
    expect(selectionClearance({ ...tapped, selTop: 800, selBottom: 1010 })).toEqual({ scroll: 447, pad: 0 });    // its end below the screen
    expect(selectionClearance({ ...tapped, selTop: 400, selBottom: 910 })).toEqual({ scroll: 326, pad: 0 });     // 521 of room for 510: up to the bands
    expect(selectionClearance({ ...tapped, selTop: 20, selBottom: 200 })).toEqual({ scroll: -54, pad: 0 });      // its first line under the bands
    expect(selectionClearance({ ...tapped, selTop: 20, selBottom: 200, maxScrollUp: 10 }).scroll).toBe(-10);
    expect(selectionClearance({ ...tapped, selTop: 400, selBottom: 1300 }).scroll).toBe(326);                    // too long: its beginning
    expect(selectionClearance({ ...tapped, selTop: -700, selBottom: 200 }).scroll).toBe(-774);
    expect(selectionClearance({ ...tapped, selTop: 90, selBottom: 990 }).scroll).toBe(0);                        // not for less than a line
    expect(selectionClearance({ ...tapped, selTop: 800, selBottom: 1010, maxScrollDown: 100 })).toEqual({ scroll: 447, pad: 347 });
  });

  it('the handle\'s gap tracks the line height, sane-bounded', () => {
    expect(selectionClearance({ ...base, lineH: 48, selTop: 600, selBottom: 620 }).scroll).toBe(73);    // 620 + 48 − 595
    expect(selectionClearance({ ...base, lineH: 500, selTop: 600, selBottom: 620 }).scroll).toBe(105);  // gap capped at 80
    expect(selectionClearance({ ...base, lineH: 10, selTop: 600, selBottom: 620 }).scroll).toBe(57);    // at least 32
  });
});

describe('SelectionToolbar — the raised sheet never sits on the selected words (layout effect)', () => {
  /* jsdom has no layout: only the .sel-toolbar reports a size (412 x 320), the window is 915 tall, so the sheet's top
     is at 595. The reading column is a .screen-scroll with a controllable scrollTop. */
  let restore;
  beforeEach(() => {
    const oh = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    const ih = window.innerHeight;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() { return this.classList && this.classList.contains('sel-toolbar') ? 320 : 0; },
    });
    window.innerHeight = 915;
    const box = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {   // at the foot of the window, or as far below it as it is pulled
      const el = /** @type {HTMLElement} */ (this);
      return el.classList.contains('sel-toolbar') ? /** @type {any} */ ({ top: 915 - el.offsetHeight + (parseFloat(el.style.transform.slice(11)) || 0) }) : box.call(this);
    };
    restore = () => { Object.defineProperty(HTMLElement.prototype, 'offsetHeight', oh); Element.prototype.getBoundingClientRect = box; window.innerHeight = ih; };
  });
  afterEach(() => { restore(); });

  /** As a browser has it: the room added under the words makes it longer, and a column is never less long than high. */
  function column(scrollTop, scrollHeight = 6000) {
    const s = document.createElement('div');
    s.className = 'screen-scroll';
    Object.defineProperty(s, 'scrollHeight', { configurable: true, get: () => Math.max(800, scrollHeight + (parseFloat(s.style.paddingBottom) || 0)) });
    Object.defineProperty(s, 'clientHeight', { configurable: true, get: () => 800 });
    let st = scrollTop;
    Object.defineProperty(s, 'scrollTop', { configurable: true, get: () => st, set: (v) => { st = Math.max(0, v); } });
    document.body.appendChild(s);
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'bible:matthew:5:5');
    p.textContent = 'Blessed are the meek, For they shall inherit the earth.';
    s.appendChild(p);
    return { col: s, block: p };
  }
  function selectAt(block, top, bottom) {
    const r = rangeOver(block, 30, 54);
    r.getBoundingClientRect = () => /** @type {any} */ ({ left: 40, top, right: 300, bottom, width: 260, height: bottom - top });
    stubSelection(r);
    act(() => { fire(block, 'contextmenu', { clientX: 60, clientY: top + 4 }); });
    return /** @type {HTMLElement} */ (document.querySelector('.sel-toolbar'));
  }

  it('a long-press low on the screen: the page scrolls the words up clear of the sheet (RED before FIXC: it covered them)', () => {
    const { col, block } = column(1000);
    mount();
    expect(selectAt(block, 710, 763)).not.toBeNull();
    expect(col.scrollTop).toBe(1200);        // 763 + 32 − 595: the words and their end handle sit above the sheet
    expect(col.style.paddingBottom).toBe('');
  });

  it('in a laptop\'s window the page moves only where the sheet has no place clear of the words, under or over them', () => {
    const was = window.matchMedia;
    window.matchMedia = /** @type {any} */ ((/** @type {string} */ q) => ({ matches: q === ROOM }));
    window.innerHeight = 650;
    try {
      for (const [top, bottom, to] of [[200, 260, 1000], [420, 480, 1000], [250, 330, 1056]]) {   // under; over; neither: 330 + 32 − (650 − 320 − 24)
        const { col, block } = column(1000);
        const { unmount } = mount();
        expect(selectAt(block, top, bottom)).not.toBeNull();
        expect(col.scrollTop, top + ' to ' + bottom).toBe(to);
        act(() => { window.__hideSelectionToolbar && window.__hideSelectionToolbar(); });
        unmount(); col.remove();
      }
    } finally { window.matchMedia = was; }
  });

  it('words drawn up the page by their start: the page stays with that start', () => {
    const { col, block } = column(1000);
    mount();
    const r = rangeOver(block, 0, 54);
    r.getBoundingClientRect = () => /** @type {any} */ ({ left: 40, top: 60, right: 300, bottom: 763, width: 260, height: 703 });
    stubSelection(r);
    const sel = window.getSelection();
    window.getSelection = () => /** @type {any} */ ({ ...sel, getRangeAt: () => r, focusNode: r.startContainer, focusOffset: 0 });
    act(() => { fire(block, 'contextmenu', { clientX: 60, clientY: 64 }); });
    expect(document.querySelector('.sel-toolbar')).not.toBeNull();
    expect(col.scrollTop).toBe(1060);        // 200 would clear the last line; the start is 60 px under the column's top
  });

  it('under a finger the column is cut off at the sheet, where Android would draw a handle on its buttons, and whole again after', async () => {
    const { col, block } = column(1000);
    col.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 0, right: 412, bottom: 915, width: 412, height: 915 });
    mount();
    const down = new MouseEvent('pointerdown', { bubbles: true });
    Object.defineProperty(down, 'pointerType', { value: 'touch' });
    act(() => { block.dispatchEvent(down); fire(block, 'pointercancel'); });
    selectAt(block, 300, 320);
    expect(col.style.clipPath).toBe('inset(0 0 300px 0)');   // 320 of sheet, less its round corners
    const bar = /** @type {Element} */ (document.querySelector('.sel-toolbar .sheet-grab'));
    const pull = async (/** @type {string} */ type, /** @type {number} */ y) => { await act(async () => { fire(bar, type, { clientX: 200, clientY: y }); }); };
    await pull('pointerdown', 600); await pull('pointermove', 650);
    expect(col.style.clipPath).toBe('inset(0 0 250px 0)');   // pulled down by its bar, the page is there where the sheet was
    vi.advanceTimersByTime(200);   // slowly: a flick would close it
    await pull('pointerup', 650);
    expect(col.style.clipPath).toBe('inset(0 0 300px 0)');
    act(() => { window.__hideSelectionToolbar && window.__hideSelectionToolbar(); });
    expect(col.style.clipPath).toBe('');
  });

  it('the cut waits for the sheet to have risen, and keeps to its height (its question before Remove is short)', async () => {
    const { col, block } = column(1000), had = /** @type {any} */ (globalThis).ResizeObserver;
    col.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 0, right: 412, bottom: 915, width: 412, height: 915 });
    /** @type {any} */ let sized, risen;
    /** @type {any} */ (globalThis).ResizeObserver = class { constructor(cb) { this.cb = cb; } observe(el) { if (el.classList.contains('sel-toolbar')) sized = this.cb; } unobserve() {} disconnect() {} };
    /** @type {any} */ (HTMLElement.prototype).getAnimations = () => [{ finished: new Promise((r) => { risen = r; }) }];
    try {
      mount();
      const down = new MouseEvent('pointerdown', { bubbles: true });
      Object.defineProperty(down, 'pointerType', { value: 'touch' });
      act(() => { block.dispatchEvent(down); fire(block, 'pointercancel'); });
      selectAt(block, 300, 320);
      expect(document.querySelector('.sel-toolbar')).not.toBeNull();
      expect(col.style.clipPath).toBe('');
      risen(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      expect(col.style.clipPath).toBe('inset(0 0 300px 0)');
      Object.defineProperty(document.querySelector('.sel-toolbar'), 'offsetHeight', { value: 139, configurable: true });
      sized();
      expect(col.style.clipPath).toBe('inset(0 0 119px 0)');
    } finally { /** @type {any} */ (globalThis).ResizeObserver = had; delete (/** @type {any} */ (HTMLElement.prototype)).getAnimations; }
  });

  it('a long-press already above the sheet: the page does not move', () => {
    const { col, block } = column(1000);
    mount();
    selectAt(block, 300, 320);
    expect(col.scrollTop).toBe(1000);
  });

  it('the chapter\'s last lines: the column gets the room it lacks while the sheet is up, and gives it back', () => {
    const { col, block } = column(5200, 6000);   // 5200 + 800 = 6000: nothing left to scroll
    mount();
    selectAt(block, 638, 658);
    expect(col.style.paddingBottom).toBe('95px');
    expect(col.scrollTop).toBe(5295);
    act(() => { stubSelection(null); window.__hideSelectionToolbar && window.__hideSelectionToolbar(); });
    expect(document.querySelector('.sel-toolbar')).toBeNull();
    expect(col.style.paddingBottom).toBe('');
    expect(col.scrollTop).toBe(5200);
  });

  it('a page shorter than its column (Psalm 117): the room under the words is filled first, and then the verse has its way up', () => {
    const { col, block } = column(0, 726);   // 74 px empty under the words
    mount();
    selectAt(block, 638, 658);
    expect(col.style.paddingBottom).toBe('169px');   // 95 to go up, as above, and the 74
    expect(col.scrollTop).toBe(95);
    act(() => { stubSelection(null); window.__hideSelectionToolbar && window.__hideSelectionToolbar(); });
    expect(col.style.paddingBottom).toBe('');
    expect(col.scrollTop).toBe(0);
  });

  it('closed again, the reader stands where he was; not once he has read on, nor on another page', () => {
    const { col, block } = column(1000);
    mount();
    const close = () => act(() => { stubSelection(null); window.__hideSelectionToolbar && window.__hideSelectionToolbar(); });
    vi.spyOn(performance, 'now').mockReturnValue(5000);
    selectAt(block, 710, 763);
    expect(col.scrollTop).toBe(1200);
    close();
    expect(col.scrollTop).toBe(1000);
    selectAt(block, 710, 763);
    col.scrollTop = 1450;
    vi.mocked(performance.now).mockReturnValue(9000);
    close();
    expect(col.scrollTop).toBe(1450);
    selectAt(block, 710, 763);
    expect(col.scrollTop).toBe(1650);
    block.setAttribute('data-hl-key', 'bible:matthew:6:5');
    close();
    expect(col.scrollTop).toBe(1650);
  });

  /** A finger that scrolls the page to y, and lifts. */
  const scrollTo = (/** @type {HTMLElement} */ block, /** @type {HTMLElement} */ col, /** @type {number} */ y) => {
    act(() => { fire(block, 'pointerdown', { clientX: 60, clientY: 300 }); });
    vi.advanceTimersByTime(800);
    col.scrollTop = y;
    act(() => { fire(block, 'touchend'); vi.advanceTimersByTime(300); });
    expect(document.querySelector('.sel-toolbar')).not.toBeNull();
  };

  it('words held: the page moves once for them, and is not pulled back to them as he scrolls up from there', () => {
    const { col, block } = column(1000);
    mount();
    selectAt(block, 710, 763);
    expect(col.scrollTop).toBe(1200);
    for (const y of [900, 600]) { scrollTo(block, col, y); expect(col.scrollTop).toBe(y); }
    act(() => { stubSelection(null); window.__hideSelectionToolbar && window.__hideSelectionToolbar(); });
    expect(col.scrollTop).toBe(600);
    selectAt(block, 710, 763);               // held anew: once more
    expect(col.scrollTop).toBe(800);
  });

  it('the phone turned: the page is put back at his place, and the words are brought clear of the sheet again', () => {
    const { col, block } = column(1000), wide = window.innerWidth;
    const turn = (/** @type {number} */ width, /** @type {number} */ y) => act(() => {
      window.innerWidth = width; col.scrollTop = y;   // use-scroll-memory.js
      window.dispatchEvent(new Event('resize')); vi.advanceTimersByTime(1);
    });
    mount();
    try {
      selectAt(block, 710, 763);
      turn(844, 500); expect(col.scrollTop).toBe(700);
      turn(390, 1000); expect(col.scrollTop).toBe(1200);
      turn(390, 1190); expect(col.scrollTop, 'the address bar came or went').toBe(1190);
      scrollTo(block, col, 600);
      turn(844, 300); expect(col.scrollTop, 'he had gone on from them').toBe(300);
    } finally { window.innerWidth = wide; }
  });

  it('keeps the words off the player too: the sheet covers the bar, and the words clear the sheet', () => {
    // main's "keeps the toolbar off the player": the docked sheet sits over the mini player (z-index), so clearing
    // the sheet's top clears the dock as well; the words never end up between the two.
    const bar = document.createElement('div'); bar.className = 'audio-bar'; document.body.appendChild(bar);
    const { col, block } = column(0);
    mount();
    selectAt(block, 600, 640);
    expect(col.scrollTop).toBe(77);          // 640 + 32 − 595
  });
});

describe('SelectionToolbar — ANN2 remove-confirm discloses note deletion', () => {
  // Raise the toolbar over an EXISTING highlight (so the ✕ shows), then press ✕.
  async function raiseAndPressClear({ noted }) {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ');
    const ann = [{ id: 'a1', start: 0, end: 14, groupId: 'g1', kind: 'highlight', color: 'yellow' }];
    /** @type {any} */ (globalThis).HighlightStore.get = () => ann;   // covers [0,14] → existingHl → ✕ shows
    Object.assign(/** @type {any} */ (globalThis).AnnotationStore, { get: () => ann, getByGroup: () => [{ key: 'bible:test:1:1', ann: ann[0] }], remove: vi.fn() });
    /** @type {any} */ (globalThis).NoteStore.get = (g) => (noted && g === 'g1' ? { groupId: 'g1' } : null);
    mount();
    stubSelection(rangeOver(c, 0, 14)); // "The Revelation"
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    const clearBtn = document.querySelector('.sel-color-clear');
    expect(clearBtn).not.toBeNull();
    act(() => { fire(clearBtn, 'click'); });
  }
  const questions = () => /** @type {any} */ (globalThis).ConfirmStrip.mock.calls.map((c) => c[0] && c[0].question);

  it('a NOTED highlight: the confirm warns the note text will be deleted', async () => {
    await raiseAndPressClear({ noted: true });
    expect(questions().some((q) => /note/i.test(q || '') && /deleted/i.test(q || ''))).toBe(true);
  });

  it('an UN-noted highlight: the confirm keeps the plain wording (no false note warning)', async () => {
    await raiseAndPressClear({ noted: false });
    expect(questions().some((q) => q === 'Remove this highlight?')).toBe(true);
    expect(questions().some((q) => /note/i.test(q || ''))).toBe(false);
  });

  it('confirming removes the highlight AND its note (the disclosed behavior)', async () => {
    await raiseAndPressClear({ noted: true });
    const call = /** @type {any} */ (globalThis).ConfirmStrip.mock.calls.find((c) => c[0] && typeof c[0].onConfirm === 'function');
    expect(call).toBeTruthy();
    act(() => { call[0].onConfirm(); });
    expect(/** @type {any} */ (globalThis).AnnotationStore.remove).toHaveBeenCalledWith('bible:test:1:1', 'a1');
    expect(/** @type {any} */ (globalThis).NoteStore.remove).toHaveBeenCalledWith('g1');
  });
});

describe('SelectionToolbar — P1-11a accessible names', () => {
  /** Raise the toolbar over a fresh selection and return its root element. */
  async function raiseToolbar() {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ');
    mount();
    stubSelection(rangeOver(c, 0, 14)); // "The Revelation"
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    const tb = document.querySelector('.sel-toolbar');
    expect(tb).not.toBeNull();
    return /** @type {HTMLElement} */ (tb);
  }

  it('the container is a named toolbar landmark', async () => {
    const tb = await raiseToolbar();
    expect(tb.getAttribute('role')).toBe('toolbar');
    expect((tb.getAttribute('aria-label') || '').length).toBeGreaterThan(0);
  });

  it('style buttons have distinct names and aria-checked tracks the active style', async () => {
    const tb = await raiseToolbar();
    const names = () => [...tb.querySelectorAll('.sel-style-btn')].map((b) => b.getAttribute('aria-label'));
    // All three previously announced as bare "A" (the visible glyph).
    expect(names()).toEqual(['Highlight', 'Underline', 'Wavy underline']);
    // Default style is highlight — pressed there, not on the others.
    expect(tb.querySelector('.sel-style-btn')?.getAttribute('aria-checked')).toBe('true');
    expect(tb.querySelector('.sel-style-btn-underline')?.getAttribute('aria-checked')).toBe('false');
    expect(tb.querySelector('.sel-style-btn-squiggle')?.getAttribute('aria-checked')).toBe('false');
    // Switching styles flips the pressed state (state-aware naming).
    act(() => { fire(/** @type {Element} */ (tb.querySelector('.sel-style-btn-squiggle')), 'click'); });
    expect(tb.querySelector('.sel-style-btn-squiggle')?.getAttribute('aria-checked')).toBe('true');
    expect(tb.querySelector('.sel-style-btn')?.getAttribute('aria-checked')).toBe('false');
  });

  it('color swatches announce their color and mark the live color pressed', async () => {
    // Existing green highlight over the selection → the green swatch is "current".
    const ann = [{ start: 0, end: 14, groupId: 'g1', kind: 'highlight', color: 'green' }];
    /** @type {any} */ (globalThis).HighlightStore.get = () => ann;
    /** @type {any} */ (globalThis).AnnotationStore.get = () => ann;
    const tb = await raiseToolbar();
    const swatches = [...tb.querySelectorAll('.sel-color-btn[data-color]')];
    expect(swatches.length).toBeGreaterThan(0);
    swatches.forEach((b) => {
      const color = b.getAttribute('data-color') || '';
      // Previously nameless (title only): now the name carries the color.
      expect(b.getAttribute('aria-label') || '').toContain(color);
    });
    const pressed = (c) => tb.querySelector('.sel-color-btn[data-color="' + c + '"]')?.getAttribute('aria-checked');
    expect(pressed('green')).toBe('true');
    expect(pressed('yellow')).toBe('false');
    // The ✕ remove button has an accessible name too.
    const clear = tb.querySelector('.sel-color-clear');
    expect(clear).not.toBeNull();
    expect((clear?.getAttribute('aria-label') || '')).toMatch(/remove/i);
  });
});

/* The handle-drag edge scroll (2026-07-29/30: computeEdgeAutoScroll and its per-tick re-probe) became
   selection-drag.js in rs1 (2026-10-22): its guarantees (bands, a still middle, a degenerate box, stopping at a
   lift and on a collapse, reversing for the opposite band, never winding the page back to a selection the reader
   scrolled away from) are pinned in selection-drag.test.js. */

describe('SelectionToolbar — the ▲/▼ nudge row is retired', () => {
  function scrollerWithContainer(scrollTop) {
    const s = document.createElement('div');
    s.style.overflowY = 'auto';
    Object.defineProperty(s, 'scrollHeight', { configurable: true, get: () => 2000 });
    Object.defineProperty(s, 'clientHeight', { configurable: true, get: () => 700 });
    let st = scrollTop;
    Object.defineProperty(s, 'scrollTop', {
      configurable: true, get: () => st,
      set: (v) => { st = Math.min(Math.max(0, v), 2000 - 700); },
    });
    document.body.appendChild(s);
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'bible:test:1:1');
    p.textContent = 'The Revelation of Jesus Christ';
    s.appendChild(p);
    return { scroller: s, container: p };
  }

  it('no nudge buttons render while a selection is active (real scrolling replaced them)', () => {
    const { container } = scrollerWithContainer(0);
    mount();
    stubSelection(rangeOver(container, 0, 14));
    act(() => { fire(container, 'contextmenu', { clientX: 20, clientY: 20 }); });
    expect(document.querySelector('.sel-toolbar')).not.toBeNull();
    expect(document.querySelector('.sel-nudge-btn')).toBeNull();
  });
});

/* A15 — Copy / Share outcomes are reported, never swallowed.
   Before: copyText and handleShare fired the promise, `.catch(() => {})`'d
   it, and cleared the selection in the same tick, so a browser that denied
   clipboard access lost the reader's quote in silence. The contract now:
   success says so, an intentional native-share cancel stays quiet, and any
   failure leaves the quote on screen, selectable, with a retry. */
describe('SelectionToolbar — Copy / Share outcomes are reported (A15)', () => {
  const QUOTE = 'In the beginning was the Word';
  /** @type {PropertyDescriptor | undefined} */ let origClipboard;
  /** @type {PropertyDescriptor | undefined} */ let origShare;

  beforeEach(() => {
    origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    /** @type {any} */ (globalThis).showToast = realShowToast;
  });

  afterEach(() => {
    _resetToasts();
    delete /** @type {any} */ (globalThis).showToast;
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete /** @type {any} */ (navigator).clipboard;
    if (origShare) Object.defineProperty(navigator, 'share', origShare);
    else delete /** @type {any} */ (navigator).share;
  });

  /** @param {((t: string) => Promise<void>) | null} writeText */
  function setClipboard(writeText) {
    Object.defineProperty(navigator, 'clipboard', {
      value: writeText ? { writeText } : undefined, writable: true, configurable: true,
    });
  }
  /** @param {((d: any) => Promise<void>) | undefined} fn */
  function setShare(fn) {
    Object.defineProperty(navigator, 'share', { value: fn, writable: true, configurable: true });
  }
  function denied() {
    return Promise.reject(Object.assign(new Error('Write permission denied.'), { name: 'NotAllowedError' }));
  }
  function raiseToolbar() {
    const c = readingContainer('bible:test:1:1', QUOTE);
    mount();
    stubSelection(rangeOver(c, 0, QUOTE.length));
    act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });
    expect(document.querySelector('.sel-toolbar')).not.toBeNull();
  }
  /** @param {string} label */
  function tapAction(label) {
    const btn = /** @type {any} */ ([...document.querySelectorAll('.sel-action-btn span')]
      .find((s) => s.textContent === label)?.closest('.sel-action-btn'));
    expect(btn).toBeTruthy();
    act(() => { fire(btn, 'click'); });
  }
  async function settle() {
    await act(async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); });
  }
  function recovery() { return document.querySelector('[role="dialog"].copy-fallback, [role="alertdialog"].copy-fallback'); }
  function toastText() { const t = document.querySelector('.vot-toast.show'); return t ? t.textContent : ''; }

  it('Copy denied by the browser keeps the quote on screen, selectable, with a retry', async () => {
    setClipboard(denied);
    raiseToolbar();
    tapAction('Copy');
    await settle();
    const dlg = recovery();
    expect(dlg).not.toBeNull();
    const box = /** @type {HTMLTextAreaElement|null} */ (dlg && dlg.querySelector('textarea'));
    expect(box && box.value).toContain(QUOTE);
    expect(box && box.readOnly).toBe(true);
    expect([...(dlg ? dlg.querySelectorAll('button') : [])].map((b) => b.textContent)).toContain('Try again');
    expect(dlg && dlg.textContent).toMatch(/copy/i);
    expect(toastText()).not.toMatch(/Copied/);
  });

  // A reader's report, 2026-11-20: "I hit copy and nothing happens. Then the highlighted area is deselected."
  it('Copy on a clipboard that never answers still ends on the retry sheet, with the words kept', async () => {
    setClipboard(() => new Promise(() => {}));
    raiseToolbar();
    tapAction('Copy');
    await settle();
    expect(recovery()).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    const dlg = recovery();
    expect(dlg).not.toBeNull();
    expect(/** @type {any} */ (dlg).querySelector('textarea').value).toContain(QUOTE);
  });

  it('Copy is taken inside the tap, on the copy event it raises, before the selection is cleared', async () => {
    /** @type {Record<string, string>} */ const data = {};
    /** @type {string[]} */ const order = [];
    const origExec = /** @type {any} */ (document).execCommand;
    /** @type {any} */ (document).execCommand = () => {
      order.push('copy');
      const ev = new Event('copy', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'clipboardData', { value: { setData: (/** @type {string} */ t, /** @type {string} */ v) => { data[t] = v; } } });
      document.body.dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    const writeText = vi.fn(() => new Promise(() => {}));
    setClipboard(/** @type {any} */ (writeText));
    try {
      raiseToolbar();
      const stubbed = window.getSelection;   // stubSelection hands out a new object per call
      window.getSelection = () => Object.assign(/** @type {any} */ (stubbed()), { removeAllRanges: () => { order.push('clear'); } });
      tapAction('Copy');
      await settle();
      expect(order.slice(0, 2)).toEqual(['copy', 'clear']);
      expect(data['text/plain']).toContain(QUOTE);
      expect(writeText).not.toHaveBeenCalled();
      expect(toastText()).toMatch(/Copied/);
      expect(recovery()).toBeNull();
    } finally { /** @type {any} */ (document).execCommand = origExec; }
  });

  it('Copy with no clipboard API at all (an insecure page) is reported, not thrown', async () => {
    setClipboard(null);
    raiseToolbar();
    tapAction('Copy');
    await settle();
    expect(recovery()).not.toBeNull();
  });

  it('a successful Copy confirms with a "Copied" toast and no dialog', async () => {
    const written = /** @type {string[]} */ ([]);
    setClipboard((t) => { written.push(t); return Promise.resolve(); });
    raiseToolbar();
    tapAction('Copy');
    await settle();
    expect(written.length).toBe(1);
    expect(written[0]).toContain(QUOTE);
    expect(toastText()).toMatch(/^Copied/);
    expect(recovery()).toBeNull();
  });

  it('Share cancelled by the reader stays quiet: no toast, no dialog, nothing copied', async () => {
    const written = /** @type {string[]} */ ([]);
    setClipboard((t) => { written.push(t); return Promise.resolve(); });
    setShare(() => Promise.reject(Object.assign(new Error('Share canceled'), { name: 'AbortError' })));
    raiseToolbar();
    tapAction('Share');
    await settle();
    expect(written.length).toBe(0);
    expect(toastText()).toBe('');
    expect(recovery()).toBeNull();
  });

  it('Share unavailable copies instead and tells the reader to paste it', async () => {
    setShare(undefined);
    setClipboard(() => Promise.resolve());
    raiseToolbar();
    tapAction('Share');
    await settle();
    expect(toastText()).toMatch(/Copied/);
    expect(toastText()).toMatch(/paste/i);
    expect(recovery()).toBeNull();
  });

  /* A8 (2026-09-22): Share carries the passage as a link that opens there;
     the reader's own journal writing never travels as a link. */
  /** @param {string} key */
  function raiseToolbarOn(key) {
    const c = readingContainer(key, QUOTE);
    mount();
    stubSelection(rangeOver(c, 0, QUOTE.length));
    act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });
    expect(document.querySelector('.sel-toolbar')).not.toBeNull();
  }
  it('Share sends the quote, its reference, and the app\'s link at those words', async () => {
    const sent = /** @type {any[]} */ ([]);
    setShare((d) => { sent.push(d); return Promise.resolve(); });
    raiseToolbarOn('bible:john:3:16');
    tapAction('Share');
    await settle();
    expect(sent.length).toBe(1);
    expect(sent[0].text).toBe('"' + QUOTE + '"\n\nJohn 3:16\n' + passageLinkFor('bible:john:3:16', wordsPicked(0, [QUOTE])));
  });

  /* n6-10 (sweep 2): a quote across three verses was labelled with its
     first verse only ("John 3:16"). The link still opens the first verse. */
  it('(n6-10) a quote across verses is labelled with its range', async () => {
    const sent = /** @type {any[]} */ ([]);
    setShare((d) => { sent.push(d); return Promise.resolve(); });
    const vs = ['bible:john:3:16', 'bible:john:3:17', 'bible:john:3:18'].map((k) => readingContainer(k, QUOTE));
    mount();
    const r = document.createRange();
    r.setStart(/** @type {any} */ (vs[0].firstChild), 3);
    r.setEnd(/** @type {any} */ (vs[2].firstChild), 10);
    r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
    stubSelection(r);
    act(() => { fire(vs[0], 'contextmenu', { clientX: 5, clientY: 5 }); });
    tapAction('Share');
    await settle();
    expect(sent.length).toBe(1);
    // ASCII hyphen: Permanent Rule 1 (verse ranges never take an en dash, labels included; cp1).
    expect(sent[0].text).toMatch(/"\n\nJohn 3:16-18\nhttps:\/\/votreader\.github\.io\/app\/john-3\?p=bible:john:3:16&r=3-14(?:-[0-9a-z]{1,4}){2}&e=bible:john:3:18$/);   // whole words
    expect(sent[0].text).not.toMatch(/[–—]/);
  });

  /* n6-10, the rest: the quote is in the reader's translation while the link opens in the recipient's, so the
     label names it ("John 3:16 (KJV)"): two readers comparing the words know why they differ. */
  it('(n6-10) a Bible quote names the reader\'s translation', async () => {
    const g = /** @type {any} */ (globalThis);
    g.StateStore = { get: () => ({ settings: { translation: 'kjv', shareScripture: 'translation' } }) };   // SHARE1: the tier that names it
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV', desc: 'New King James Version' }, { id: 'kjv', label: 'KJV', desc: 'King James Version' }];
    try {
      const sent = /** @type {any[]} */ ([]);
      setShare((d) => { sent.push(d); return Promise.resolve(); });
      const c = readingContainer('bible:john:3:16', QUOTE);
      mount();
      const r = document.createRange();
      r.setStart(/** @type {any} */ (c.firstChild), 3);
      r.setEnd(/** @type {any} */ (c.firstChild), 20);
      r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
      stubSelection(r);
      act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });
      tapAction('Share');
      await settle();
      expect(sent[0].text).toMatch(/"\n\nJohn 3:16 \(KJV\)$/);
    } finally { delete g.StateStore; delete g.TRANSLATION_OPTIONS; }
  });

  it('Share from the reader’s own journal sends the words alone, no link (A8)', async () => {
    const sent = /** @type {any[]} */ ([]);
    setShare((d) => { sent.push(d); return Promise.resolve(); });
    raiseToolbarOn('journal:abc123:0');
    tapAction('Share');
    await settle();
    expect(sent.length).toBe(1);
    expect(sent[0].text).toBe(QUOTE);
  });

  it('Share failing for another reason, with copy denied too, keeps the quote recoverable', async () => {
    setShare(() => Promise.reject(Object.assign(new Error('not allowed'), { name: 'NotAllowedError' })));
    setClipboard(denied);
    raiseToolbar();
    tapAction('Share');
    await settle();
    const dlg = recovery();
    expect(dlg).not.toBeNull();
    const box = /** @type {HTMLTextAreaElement|null} */ (dlg && dlg.querySelector('textarea'));
    expect(box && box.value).toContain(QUOTE);
  });

  it('Try again copies from a fresh tap, closes the dialog and confirms "Copied"', async () => {
    let allow = false;
    setClipboard(() => (allow ? Promise.resolve() : denied()));
    raiseToolbar();
    tapAction('Copy');
    await settle();
    const dlg = recovery();
    expect(dlg).not.toBeNull();
    allow = true;
    const retry = /** @type {any} */ ([...(dlg ? dlg.querySelectorAll('button') : [])]
      .find((b) => b.textContent === 'Try again'));
    act(() => { fire(retry, 'click'); });
    await settle();
    expect(recovery()).toBeNull();
    expect(toastText()).toMatch(/^Copied/);
  });
});

/* cg1 — a poem's lines are separate <div>s; Copy must keep them as lines. */
describe('SelectionToolbar — Copy keeps a poetry selection\'s line breaks (cg1)', () => {
  /** @type {PropertyDescriptor | undefined} */ let origClipboard;
  beforeEach(() => { origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard'); });
  afterEach(() => {
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete /** @type {any} */ (navigator).clipboard;
  });

  it('copies two poetry lines as two lines, not glued together', () => {
    // A DIV container (a <div> inside the harness's <p> would be re-parented by the HTML parser).
    const c = document.createElement('div');
    c.setAttribute('data-hl-key', 'letter:test:3');
    c.innerHTML = '<div class="poem-line">If anyone adds to these words,</div><div class="poem-line">I will add to them the punishments</div>';
    document.body.appendChild(c);
    const written = /** @type {string[]} */ ([]);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (t) => { written.push(t); return Promise.resolve(); } }, writable: true, configurable: true,
    });
    mount();
    const lines = c.querySelectorAll('.poem-line');
    const r = document.createRange();
    r.setStart(/** @type {any} */ (lines[0].firstChild), 0);
    r.setEnd(/** @type {any} */ (lines[1].firstChild), 34);
    r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
    stubSelection(r);
    act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });
    const copyBtn = /** @type {any} */ ([...document.querySelectorAll('.sel-action-btn span')]
      .find((s) => s.textContent === 'Copy')?.closest('.sel-action-btn'));
    act(() => { fire(copyBtn, 'click'); });
    expect(written[0]).toBe('If anyone adds to these words,\nI will add to them the punishments');
  });

  /* n6-02 (sweep 2): the cg1 fix reached Copy only; Share still sent
     frag.textContent, so a poem's lines and a letter's paragraphs arrived glued. */
  it('(n6-02) Share keeps the lines apart too, numbered as Copy numbers them (cp2)', async () => {
    const origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    const sent = /** @type {any[]} */ ([]);
    Object.defineProperty(navigator, 'share', { value: (d) => { sent.push(d); return Promise.resolve(); }, writable: true, configurable: true });
    try {
      const c = document.createElement('div');
      c.setAttribute('data-hl-key', 'letter:test:3');
      c.innerHTML = '<div class="poem-line"><span class="verse-num">18</span>If anyone adds to these words,</div><div class="poem-line">I will add to them the punishments</div>';
      document.body.appendChild(c);
      mount();
      const lines = c.querySelectorAll('.poem-line');
      const r = document.createRange();
      r.setStart(/** @type {any} */ (lines[0].firstChild), 0);
      r.setEnd(/** @type {any} */ (lines[1].firstChild), 34);
      r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
      stubSelection(r);
      act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });
      const shareBtn = /** @type {any} */ ([...document.querySelectorAll('.sel-action-btn span')]
        .find((s) => s.textContent === 'Share')?.closest('.sel-action-btn'));
      act(() => { fire(shareBtn, 'click'); });
      await act(async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); });
      expect(sent.length).toBe(1);
      expect(sent[0].text.startsWith('18 If anyone adds to these words,\nI will add to them the punishments')).toBe(true);
    } finally {
      if (origShare) Object.defineProperty(navigator, 'share', origShare);
      else delete /** @type {any} */ (navigator).share;
    }
  });
});

/* LISTEN FROM HERE (item 7, 2026-09-24). The live reading pane registers
   window.__votListenFrom { has, start } while its unit has a recording
   (ReadAlongHighlight, onListen). The toolbar offers ONE extra action then, in
   its own row between the style/colour strip and the six actions (the Codex
   mockup pick, r1 option 2); text without a recording keeps today's toolbar. */
describe('SelectionToolbar — Listen from here', () => {
  afterEach(() => { delete /** @type {any} */ (window).__votListenFrom; });

  async function raise(c, start, end) {
    stubSelection(rangeOver(c, start, end));
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    return /** @type {HTMLElement} */ (document.querySelector('.sel-toolbar'));
  }

  it('offers it, in the pair row under the six actions, on text with a recording', async () => {
    const c = readingContainer('letter:one:chosen:3', 'Many things will I teach you. And though you feel weak');
    const start = vi.fn(() => true);
    /** @type {any} */ (window).__votListenFrom = { has: (k) => k === 'letter:one:chosen:3', start };
    mount();
    const tb = await raise(c, 30, 45);   // "And though you "
    const btn = /** @type {HTMLButtonElement} */ (tb.querySelector('.sel-listen-btn'));
    expect(btn).not.toBeNull();
    expect(btn.textContent.trim()).toBe('Listen from here');
    expect(btn.getAttribute('type')).toBe('button');
    // r-sel: in the pair row under the six tiles.
    const rows = [...tb.children].map((el) => el.className);
    const iListen = rows.findIndex((cl) => /rd-pair/.test(cl));
    expect(btn.closest('.rd-pair')).not.toBeNull();
    expect(iListen).toBeGreaterThan(rows.findIndex((cl) => /sel-toolbar-actions/.test(cl)));
    // The six actions are untouched.
    expect([...tb.querySelectorAll('.sel-action-btn span')].map((s) => s.textContent))
      .toEqual(['Note', 'Link', 'Copy', 'Share', 'Search']);
    expect(start).not.toHaveBeenCalled();
  });

  it('a tap starts the recording at the selection start and puts the toolbar away', async () => {
    const c = readingContainer('letter:one:chosen:3', 'Many things will I teach you. And though you feel weak');
    const start = vi.fn(() => true);
    /** @type {any} */ (window).__votListenFrom = { has: () => true, start };
    mount();
    const tb = await raise(c, 30, 45);
    act(() => { fire(/** @type {any} */ (tb.querySelector('.sel-listen-btn')), 'click'); });
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith('letter:one:chosen:3', 30);
    expect(document.querySelector('.sel-toolbar')).toBeNull();
  });

  it('text without a recording keeps today\'s toolbar exactly (no pane, or a block the pane does not own)', async () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ');
    mount();
    let tb = await raise(c, 4, 14);
    expect(tb.querySelector('.sel-listen-btn')).toBeNull();
    expect(tb.querySelector('.sel-listen-btn')).toBeNull();
    cleanup();
    /** @type {any} */ (window).__votListenFrom = { has: () => false, start: vi.fn(() => true) };
    mount();
    tb = await raise(c, 4, 14);
    expect(tb.querySelector('.sel-listen-btn')).toBeNull();
  });
});

/* cp1 (2026-09-26, a reader's request): a copied passage arrived as
   "37On the last day, ..." with no reference, and the reader typed
   "John 7:37-39" under it by hand. The Copy button and EVERY other way of
   copying (Ctrl+C, the Android selection menu, the iOS callout: the document
   `copy` event) now give a verse per line, "37 On", and the reference. */
describe('SelectionToolbar — a copied passage names itself (cp1)', () => {
  const V37 = 'On the last day, that great day of the feast, YahuShua stood and cried out, saying, “If anyone thirsts, let him come to Me and drink.';
  const V38 = 'He who believes in Me, as the Scripture has said, out of his heart will flow rivers of living water.”';
  const V39 = 'But this He spoke concerning the Spirit, whom those believing in Him would receive; for the Holy Spirit was not yet given, because YahuShua was not yet glorified.';
  const WANT = `"37 ${V37}\n38 ${V38}\n39 ${V39}"\n\nJohn 7:37-39`;   // SHARE1: Copy's default, no translation
  const g = /** @type {any} */ (globalThis);
  /** @type {PropertyDescriptor | undefined} */ let origClipboard;

  beforeEach(() => {
    origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    g._bookTitle = (/** @type {string} */ id) => (id === 'john' ? 'John' : id);
    g.StateStore = { get: () => ({ settings: { translation: 'rnkjv' } }) };
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'rnkjv', label: 'NKJV-R', base: 'nkjv' }];
  });
  afterEach(() => {
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete /** @type {any} */ (navigator).clipboard;
    delete g._bookTitle; delete g.StateStore; delete g.TRANSLATION_OPTIONS;
  });

  /** BibleChapterView's markup: gutter number, verse block, icons, space. */
  function chapter() {
    const wrap = document.createElement('div');
    wrap.className = 'verses-block';
    wrap.innerHTML = [[37, V37], [38, V38], [39, V39]].map(([n, t]) =>
      `<span id="v-${n}" class="verse"><span class="verse-num">${n}</span><span data-hl-key="bible:john:7:${n}">${t}</span> </span>`).join('');
    document.body.appendChild(wrap);
    return wrap;
  }
  /** The reader's selection: from the "37" in the gutter to the end of verse 39. */
  function readersRange() {
    const r = document.createRange();
    r.setStart(/** @type {any} */ (document.querySelector('#v-37 .verse-num')).firstChild, 0);
    const end = /** @type {any} */ (document.querySelector('[data-hl-key="bible:john:7:39"]')).firstChild;
    r.setEnd(end, end.length);
    r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
    return r;
  }
  /** A `copy` event as the browser dispatches it, with a clipboardData to write to.
      @param {EventTarget} target */
  function nativeCopy(target) {
    const data = /** @type {Record<string, string>} */ ({});
    const ev = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', { value: { setData: (/** @type {string} */ t, /** @type {string} */ v) => { data[t] = v; } } });
    target.dispatchEvent(ev);
    return { ev, data };
  }

  it('the Copy button copies the reader\'s John 7:37-39 as asked: "37 On ...", a verse per line, then the reference', () => {
    chapter();
    const written = /** @type {string[]} */ ([]);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (/** @type {string} */ t) => { written.push(t); return Promise.resolve(); } }, writable: true, configurable: true,
    });
    mount();
    stubSelection(readersRange());
    act(() => { fire(/** @type {any} */ (document.querySelector('#v-38')), 'contextmenu', { clientX: 5, clientY: 5 }); });
    const copyBtn = /** @type {any} */ ([...document.querySelectorAll('.sel-action-btn span')]
      .find((s) => s.textContent === 'Copy')?.closest('.sel-action-btn'));
    act(() => { fire(copyBtn, 'click'); });
    expect(written).toEqual([WANT]);
  });

  it('Ctrl+C / the native menu\'s Copy (the document copy event) writes the same text and replaces the browser\'s', () => {
    chapter();
    mount();
    stubSelection(readersRange());
    const { ev, data } = nativeCopy(/** @type {any} */ (document.querySelector('#v-37 .verse-num')));
    expect(data['text/plain']).toBe(WANT);
    expect(ev.defaultPrevented).toBe(true);
  });

  it('a copy inside a text field is the field\'s own (search box, journal editor, the copy-fallback retry)', () => {
    chapter();
    const box = document.createElement('textarea');
    box.value = 'my own words';
    document.body.appendChild(box);
    mount();
    stubSelection(readersRange());   // even with reading text selected elsewhere
    const { ev, data } = nativeCopy(box);
    expect(data['text/plain']).toBeUndefined();
    expect(ev.defaultPrevented).toBe(false);
  });

  it('Share sends what Copy sends (the numbers too, cp2), then Copy\'s reference and a link that opens the app at the first verse', async () => {
    chapter();
    const origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    const sent = /** @type {any[]} */ ([]);
    Object.defineProperty(navigator, 'share', { value: (/** @type {any} */ d) => { sent.push(d); return Promise.resolve(); }, writable: true, configurable: true });
    try {
      mount();
      stubSelection(readersRange());
      act(() => { fire(/** @type {any} */ (document.querySelector('#v-38')), 'contextmenu', { clientX: 5, clientY: 5 }); });
      const shareBtn = /** @type {any} */ ([...document.querySelectorAll('.sel-action-btn span')]
        .find((sp) => sp.textContent === 'Share')?.closest('.sel-action-btn'));
      act(() => { fire(shareBtn, 'click'); });
      await act(async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); });
      expect(sent[0].text).toBe(`"37 ${V37}\n38 ${V38}\n39 ${V39}"\n\nJohn 7:37-39\n` + passageLinkFor('bible:john:7:37', wordsPicked(0, [V37, V39], { endKey: 'bible:john:7:39' })));
    } finally {
      if (origShare) Object.defineProperty(navigator, 'share', origShare);
      else delete /** @type {any} */ (navigator).share;
    }
  });

  it('Share keeps a Words To Live By poem\'s <br> lines apart (they arrived glued: "captiveThat")', async () => {
    const p = readingContainer('wtlb:faith:2', '');
    p.innerHTML = 'Take your every thought captive<br><br>That you may be set apart';
    const origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    const sent = /** @type {any[]} */ ([]);
    Object.defineProperty(navigator, 'share', { value: (/** @type {any} */ d) => { sent.push(d); return Promise.resolve(); }, writable: true, configurable: true });
    try {
      mount();
      const r = document.createRange();
      r.setStart(p, 0);
      r.setEnd(p, p.childNodes.length);
      r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
      stubSelection(r);
      act(() => { fire(p, 'contextmenu', { clientX: 5, clientY: 5 }); });
      const shareBtn = /** @type {any} */ ([...document.querySelectorAll('.sel-action-btn span')]
        .find((sp) => sp.textContent === 'Share')?.closest('.sel-action-btn'));
      act(() => { fire(shareBtn, 'click'); });
      await act(async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); });
      expect(sent[0].text.startsWith('Take your every thought captive\n\nThat you may be set apart')).toBe(true);
    } finally {
      if (origShare) Object.defineProperty(navigator, 'share', origShare);
      else delete /** @type {any} */ (navigator).share;
    }
  });

  /* A letter's Copy ends with its page on thevolumesoftruth.com; its Share offers that and
     the app's link, each at the words themselves (Corbin 2026-12-29). */
  it('a letter: Copy links the website, Share the website or the app, as it is chosen', async () => {
    g.findEntryContext = () => ({ kind: 'letter', screen: 'vot-letter', collection: 'Volume Two', title: 'The Wide Path' });
    const p = readingContainer('letter:the-wide-path:1', 'Yet in your arrogance, you continue to forsake your Maker.');
    const written = /** @type {string[]} */ ([]);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (/** @type {string} */ t) => { written.push(t); return Promise.resolve(); } }, writable: true, configurable: true,
    });
    const origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    const sent = /** @type {any[]} */ ([]);
    Object.defineProperty(navigator, 'share', { value: (/** @type {any} */ d) => { sent.push(d); return Promise.resolve(); }, writable: true, configurable: true });
    try {
      mount();
      const words = 'Yet in your arrogance, you continue to forsake your Maker.';
      const raise = () => {
        stubSelection(rangeOver(p, 0, words.length));
        act(() => { fire(p, 'contextmenu', { clientX: 5, clientY: 5 }); });
      };
      const press = (/** @type {string} */ label) => act(() => { fire(/** @type {any} */ ([...document.querySelectorAll('.sel-action-btn span')]
        .find((sp) => sp.textContent === label)?.closest('.sel-action-btn')), 'click'); });
      raise();
      press('Copy');
      expect(written).toEqual(['"' + words + '"\n\n'
        + 'https://www.thevolumesoftruth.com/The_Wide_Path']);
      const pick = (/** @type {string} */ label) => act(() => { fire(/** @type {any} */ ([...document.querySelectorAll('.sel-link-choice button')].find((b) => b.textContent === label)), 'click'); });
      raise();
      press('Share');
      pick('Website link');
      await act(async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); });
      expect(sent[0].text).toBe('"' + words + '"\n\nhttps://www.thevolumesoftruth.com/The_Wide_Path#:~:text=Yet%20in%20your%20arrogance%2C,to%20forsake%20your%20Maker%2E');
      raise();
      press('Share');
      pick('App link');
      await act(async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); });
      expect(sent[1].text).toBe('"' + words + '"\n\n' + passageLinkFor('letter:the-wide-path:1', wordsPicked(0, [words])));
    } finally {
      delete g.findEntryContext; delete g.StateStore;
      if (origShare) Object.defineProperty(navigator, 'share', origShare);
      else delete /** @type {any} */ (navigator).share;
    }
  });

  it('the reader\'s own journal and text outside the reading blocks keep the browser\'s copy', () => {
    const p = readingContainer('journal:e1:b1', 'What I learned today');
    mount();
    stubSelection(rangeOver(p, 0, 8));
    let r = nativeCopy(p);
    expect(r.data['text/plain']).toBeUndefined();
    expect(r.ev.defaultPrevented).toBe(false);
    const d = document.createElement('div');
    d.textContent = 'Reading settings';
    document.body.appendChild(d);
    stubSelection(rangeOver(d, 0, 7));
    r = nativeCopy(d);
    expect(r.ev.defaultPrevented).toBe(false);
  });

  it('a select-all highlight marks only the page on screen, never the swipe previews of the next and previous chapters', async () => {
    const peek = document.createElement('div');
    peek.className = 'pager-peek pager-peek-next';
    peek.setAttribute('inert', '');
    peek.innerHTML = '<span class="verse"><span class="verse-num">1</span><span data-hl-key="bible:john:8:1">But Jesus went to the Mount of Olives.</span></span>';
    chapter();
    document.body.appendChild(peek);
    mount();
    const all = document.createRange();
    all.setStart(document.body, 0);
    all.setEnd(document.body, document.body.childNodes.length);
    all.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
    stubSelection(all);
    // Ctrl+A: no pointer, so the toolbar rises from the settled selectionchange.
    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
      await vi.advanceTimersByTimeAsync(400);
    });
    const yellow = /** @type {any} */ (document.querySelector('.sel-color-btn[data-color="yellow"]'));
    act(() => { fire(yellow, 'click'); });
    const keys = g.AnnotationStore.add.mock.calls.map((/** @type {any[]} */ c) => c[0]);
    expect(keys).toEqual(['bible:john:7:37', 'bible:john:7:38', 'bible:john:7:39']);
  });
});

/* cp1 sweep — the toolbar keeps out of the way while things move. */
describe('SelectionToolbar — steps aside while the selection or the page is moving', () => {
  afterEach(() => { vi.useRealTimers(); });
  const toolbar = () => /** @type {HTMLElement | null} */ (document.querySelector('.sel-toolbar'));

  it('a handle drag under a raised toolbar fades it until the selection settles, then it comes back', () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ, which God gave Him');
    mount();
    stubSelection(rangeOver(c, 4, 14));
    act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });
    expect(toolbar()?.classList.contains('is-adjusting')).toBe(false);
    vi.useFakeTimers();
    // The start handle is dragged: the selection changes under the raised toolbar.
    stubSelection(rangeOver(c, 0, 14));
    act(() => { document.dispatchEvent(new Event('selectionchange')); });
    expect(toolbar()?.classList.contains('is-adjusting')).toBe(true);
    act(() => { vi.advanceTimersByTime(200); });
    stubSelection(rangeOver(c, 0, 20));
    act(() => { document.dispatchEvent(new Event('selectionchange')); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(toolbar()?.classList.contains('is-adjusting'), 'still dragging: stays aside').toBe(true);
    act(() => { vi.advanceTimersByTime(100); });
    expect(toolbar()).not.toBeNull();
    expect(toolbar()?.classList.contains('is-adjusting'), 'settled: back').toBe(false);
  });

  it('stays aside while a handle is still held (selection-drag), however long, and rises at the lift', () => {
    // rs1: raised in the middle of a drag, its placement could scroll the page under the finger (S22).
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ, which God gave Him');
    mount();
    stubSelection(rangeOver(c, 4, 14));
    act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });
    vi.useFakeTimers();
    try {
      document.body.classList.add('sel-dragging');      // selection-drag.js: an end is being dragged
      stubSelection(rangeOver(c, 4, 30));
      act(() => { document.dispatchEvent(new Event('selectionchange')); });
      act(() => { vi.advanceTimersByTime(3000); });     // the finger rests at the edge while the page scrolls
      expect(toolbar()?.classList.contains('is-adjusting'), 'held: stays aside').toBe(true);
      document.body.classList.remove('sel-dragging');   // the lift: selection-drag lets go first (capture phase)
      act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });
      expect(toolbar()?.classList.contains('is-adjusting')).toBe(false);
      act(() => { vi.advanceTimersByTime(1000); });
      expect(toolbar()?.classList.contains('is-adjusting')).toBe(false);
    } finally {
      document.body.classList.remove('sel-dragging');
    }
  });

  it('the raised selection\'s own late selectionchange (after the long-press contextmenu) does not blink it', () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ, which God gave Him');
    mount();
    const r = rangeOver(c, 4, 14);
    stubSelection(r);
    act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });
    act(() => { document.dispatchEvent(new Event('selectionchange')); });   // queued before the raise, delivered after
    expect(toolbar()?.classList.contains('is-adjusting')).toBe(false);
  });

  it('comes back after the drag even when Android swallowed the long-press lift (the drag flag stuck on)', () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ, which God gave Him');
    mount();
    stubSelection(rangeOver(c, 4, 14));
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });   // no pointerup ever arrives
    act(() => { fire(c, 'contextmenu', { clientX: 5, clientY: 5 }); });   // the long-press raises it
    expect(toolbar()).not.toBeNull();
    vi.useFakeTimers();
    stubSelection(rangeOver(c, 4, 30));
    act(() => { document.dispatchEvent(new Event('selectionchange')); });
    expect(toolbar()?.classList.contains('is-adjusting')).toBe(true);
    act(() => { vi.advanceTimersByTime(400); });
    expect(toolbar()?.classList.contains('is-adjusting')).toBe(false);
  });

  it('after a lift it waits for a fling to come to rest before it rises', () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ');
    vi.useFakeTimers();
    mount();
    stubSelection(rangeOver(c, 4, 14));
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    act(() => { fire(c, 'pointerup', { clientX: 5, clientY: 300 }); });
    for (let t = 0; t < 400; t += 50) {               // the page is still flying
      act(() => { c.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(50); });
    }
    expect(toolbar(), 'no toolbar riding the fling').toBeNull();
    act(() => { vi.advanceTimersByTime(250); });
    expect(toolbar()).not.toBeNull();
  });

  it('another scroller moving (a sheet, a strip of chips) does not hold it back', () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ');
    const strip = document.createElement('div');
    document.body.appendChild(strip);
    vi.useFakeTimers();
    mount();
    stubSelection(rangeOver(c, 4, 14));
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    act(() => { fire(c, 'pointerup', { clientX: 80, clientY: 5 }); });
    for (let t = 0; t < 200; t += 50) {
      act(() => { strip.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(50); });
    }
    expect(toolbar()).not.toBeNull();
  });

  it('with no fling it rises as it always did', () => {
    const c = readingContainer('bible:test:1:1', 'The Revelation of Jesus Christ');
    vi.useFakeTimers();
    mount();
    stubSelection(rangeOver(c, 4, 14));
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    act(() => { fire(c, 'pointerup', { clientX: 80, clientY: 5 }); });
    act(() => { vi.advanceTimersByTime(160); });
    expect(toolbar()).not.toBeNull();
  });
});

/* Corbin 12-27: "Make instead of happing to hold the share button to see the other options, they pop up when you tap share". Until then a
   tap sent the link Settings names, and a hold (cp2) offered the website's, the app's and the title and date. */
describe('SelectionToolbar — a tap on Share shows what can go along', () => {
  const g = /** @type {any} */ (globalThis);
  const WORDS = 'Yet in your arrogance, you continue to forsake your Maker.';
  const SITE = 'https://www.thevolumesoftruth.com/The_Wide_Path';
  const APP = passageLinkFor('letter:the-wide-path:1', wordsPicked(0, [WORDS]));   // at the words themselves
  /** @type {any[]} */ let sent;
  /** @type {PropertyDescriptor | undefined} */ let origShare;
  beforeEach(() => {
    sent = [];
    origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    Object.defineProperty(navigator, 'share', { value: (/** @type {any} */ d) => { sent.push(d); return Promise.resolve(); }, writable: true, configurable: true });
    g.findEntryContext = () => ({ kind: 'letter', screen: 'vot-letter', collection: 'Volume Two', title: 'The Wide Path' });
    g._bookTitle = (/** @type {string} */ id) => (id === 'john' ? 'John' : id);
  });
  afterEach(() => {
    if (origShare) Object.defineProperty(navigator, 'share', origShare);
    else delete /** @type {any} */ (navigator).share;
    delete g.findEntryContext; delete g._bookTitle; delete g.StateStore;
  });
  const settle = () => act(async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); });
  const shareBtn = () => /** @type {any} */ ([...document.querySelectorAll('.sel-action-btn span')].find((sp) => sp.textContent === 'Share')?.closest('.sel-action-btn'));
  const choices = () => [...document.querySelectorAll('.sel-link-choice button')].map((b) => b.textContent);
  const choice = (/** @type {string} */ label) => /** @type {any} */ ([...document.querySelectorAll('.sel-link-choice button')].find((b) => b.textContent === label));
  function raise(/** @type {string} */ key, /** @type {string} */ words) {
    const p = readingContainer(key, words);
    mount();
    stubSelection(rangeOver(p, 0, words.length));
    act(() => { fire(p, 'contextmenu', { clientX: 5, clientY: 5 }); });
    return p;
  }
  const again = () => { cleanup(); document.body.innerHTML = ''; sent.length = 0; };
  const tapShare = () => act(() => { fire(shareBtn(), 'click'); });

  it('both links stand there, the one Settings names first; nothing is shared yet; a second tap closes them', async () => {
    raise('letter:the-wide-path:1', WORDS);
    expect(document.querySelector('.sel-link-choice')).toBeNull();
    expect(shareBtn().getAttribute('aria-expanded')).toBe('false');
    tapShare();
    expect(choices()).toEqual(['App link', 'Website link', 'With title', 'Cancel']);
    expect(shareBtn().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement, 'the keyboard and the voice go on there').toBe(choice('App link'));
    await settle();
    expect(sent).toEqual([]);
    tapShare();
    expect(document.querySelector('.sel-link-choice')).toBeNull();
    again();
    g.StateStore = { get: () => ({ settings: { shareLink: 'site' } }) };
    raise('letter:the-wide-path:1', WORDS);
    tapShare();
    expect(choices().slice(0, 2)).toEqual(['Website link', 'App link']);
  });

  it('"Website link" shares the words and their page on thevolumesoftruth.com, at them; with "Open at the words you shared" off, the page alone', async () => {
    g.StateStore = { get: () => ({ settings: { linkHighlight: false } }) };
    raise('letter:the-wide-path:1', WORDS);
    tapShare();
    act(() => { fire(choice('Website link'), 'click'); });
    await settle();
    expect(sent.map((d) => d.text)).toEqual(['"' + WORDS + '"\n\n' + SITE]);
    expect(document.querySelector('.sel-toolbar')).toBeNull();
    again();
    g.StateStore = { get: () => ({ settings: {} }) };
    raise('letter:the-wide-path:1', WORDS);
    tapShare();
    act(() => { fire(choice('Website link'), 'click'); });
    await settle();
    expect(sent.map((d) => d.text)).toEqual(['"' + WORDS + '"\n\n'
      + SITE + '#:~:text=Yet%20in%20your%20arrogance%2C,to%20forsake%20your%20Maker%2E']);
  });

  it('held out of habit, or right-clicked, it shows the same, and the sheet is not raised anew', async () => {
    raise('letter:the-wide-path:1', WORDS);
    act(() => { fire(shareBtn(), 'contextmenu', { button: 2 }); });
    expect(choice('App link')).toBeTruthy();
    act(() => { fire(choice('App link'), 'click'); });
    await settle();
    expect(sent.map((d) => d.text)).toEqual(['"' + WORDS + '"\n\n' + APP]);
  });

  /* A passage sent to others can carry its source, a direct link and the letter's date. */
  it('"With title and date" sends the citation over the link Share gives, whatever goes with the words otherwise', async () => {
    g.findEntryContext = () => ({ kind: 'letter', screen: 'vot-letter', collection: 'Volume Two', title: 'The Wide Path', entry: { num: 1, date: '3/28/05' } });
    const full = '"' + WORDS + '"\n\nVolume Two, Letter 1: The Wide Path · 3/28/05\n';
    for (const settings of /** @type {any[]} */ ([{}, { shareLink: 'site', linkHighlight: false }, { shareLetters: 'none' }])) {
      sent.length = 0;
      g.StateStore = { get: () => ({ settings }) };
      raise('letter:the-wide-path:1', WORDS);
      tapShare();
      expect(!!choice('App link'), JSON.stringify(settings)).toBe(settings.shareLetters !== 'none');
      act(() => { fire(choice('With title and date'), 'click'); });
      await settle();
      expect(sent.map((d) => d.text), JSON.stringify(settings)).toEqual([full + (settings.shareLink ? SITE : APP)]);
      cleanup(); document.body.innerHTML = '';
    }
  });

  it('with Sharing on "Nothing" the words alone can go, as they did', async () => {
    g.StateStore = { get: () => ({ settings: { shareLetters: 'none' } }) };
    raise('letter:the-wide-path:1', WORDS);
    tapShare();
    expect(choices()).toEqual(['Only the words', 'With title', 'Cancel']);
    act(() => { fire(choice('Only the words'), 'click'); });
    await settle();
    expect(sent.map((d) => d.text)).toEqual([WORDS]);
  });

  it('a writing with no date offers "With title"; when the setting already adds the citation there is no third choice', async () => {
    raise('letter:the-wide-path:1', WORDS);
    tapShare();
    act(() => { fire(choice('With title'), 'click'); });
    await settle();
    expect(sent.map((d) => d.text)).toEqual(['"' + WORDS + '"\n\nThe Wide Path (Volume Two)\n' + APP]);
    again();
    g.StateStore = { get: () => ({ settings: { shareLetters: 'citation' } }) };
    raise('letter:the-wide-path:1', WORDS);
    tapShare();
    expect(choices()).toEqual(['App link', 'Website link', 'Cancel']);
  });

  it('Cancel closes them and leaves the sheet, the focus on Share; with nothing to choose (the Bible) the tap shares', async () => {
    raise('letter:the-wide-path:1', WORDS);
    tapShare();
    act(() => { fire(choice('Cancel'), 'click'); });
    expect(document.querySelector('.sel-link-choice')).toBeNull();
    expect(document.activeElement).toBe(shareBtn());
    again();
    raise('bible:john:3:16', 'For God so loved the world');
    expect(shareBtn().hasAttribute('aria-expanded')).toBe(false);
    tapShare();
    expect(document.querySelector('.sel-link-choice')).toBeNull();
    await settle();
    expect(sent.map((d) => d.text)).toEqual(['"For God so loved the world"\n\nJohn 3:16\n' + passageLinkFor('bible:john:3:16', wordsPicked(0, ['For God so loved the world']))]);
  });

  it('a share closed again says nothing more: both links stood there; one that could only copy says so', async () => {
    g.showToast = vi.fn();
    const origClip = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      Object.defineProperty(navigator, 'share', { value: () => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })), writable: true, configurable: true });
      raise('letter:the-wide-path:1', WORDS);
      tapShare();
      act(() => { fire(choice('Website link'), 'click'); });
      await settle();
      expect(g.showToast).not.toHaveBeenCalled();
      again();
      delete /** @type {any} */ (navigator).share;
      /** @type {string[]} */ const copied = [];
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: (/** @type {string} */ t) => { copied.push(t); return Promise.resolve(); } }, configurable: true });
      raise('letter:the-wide-path:1', WORDS);
      tapShare();
      act(() => { fire(choice('App link'), 'click'); });
      await settle();
      expect(copied).toEqual(['"' + WORDS + '"\n\n' + APP]);
      expect(g.showToast.mock.calls.map((/** @type {any[]} */ c) => c[0].text)).toEqual(['Copied. Paste it where you want to share it.']);
    } finally {
      delete g.showToast;
      if (origClip) Object.defineProperty(navigator, 'clipboard', origClip); else delete /** @type {any} */ (navigator).clipboard;
    }
  });
});

describe('dockTop: the toolbar measures its room below the selection against the bottom dock', () => {
  const box = (cls, top, h, display = 'block') => {
    const el = document.createElement('div'); el.className = cls; el.style.display = display;
    el.getBoundingClientRect = () => /** @type {DOMRect} */ ({ top, bottom: top + h, left: 0, right: 100, width: 100, height: h, x: 0, y: top, toJSON() { return {}; } });
    document.body.appendChild(el); return el;
  };
  afterEach(() => { document.body.innerHTML = ''; });
  it('is the viewport bottom when nothing floats', () => {
    expect(dockTop(document, 915)).toBe(915);
  });
  it('is the highest visible control: the pill over the player', () => {
    box('audio-bar', 845, 70); box('audio-bar-pull', 822, 26); box('ascroll-pill', 745, 52);
    expect(dockTop(document, 915)).toBe(745);
  });
  it('skips a hidden control (a stopped auto-scroll pill while find is open)', () => {
    box('audio-bar', 845, 70); box('ascroll-pill', 600, 51, 'none');
    expect(dockTop(document, 915)).toBe(845);
  });
});

/* The Scripture Web's door (the navigation stream, w3; the digest's A2 "doors in from reading").
   The app's routes register window.__openScriptureWeb(start, { check }) (screen-routes.jsx): a
   selection in a letter, entry or study chapter offers "Scriptures it quotes" (letter mode), in its own
   full-width row under the actions (as a seventh action the grid of three laid out 3/3/1: the
   review of 2026-10-18). A verse's own door stands under its related verses (VerseSheet, 12-22).
   The routes say whether the page has a door (check); no bridge, no row. */
describe('SelectionToolbar — the Scripture Web door', () => {
  afterEach(() => { delete /** @type {any} */ (window).__openScriptureWeb; });

  async function raise(c, start, end) {
    stubSelection(rangeOver(c, start, end));
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    return /** @type {HTMLElement} */ (document.querySelector('.sel-toolbar'));
  }
  const door = (tb) => /** @type {HTMLButtonElement | null} */ (tb.querySelector('[data-door="web"]'));

  it('a Bible verse has no door of its own in the sheet: it stands under Related verses', async () => {
    /** @type {any} */ (window).__openScriptureWeb = vi.fn(() => true);
    const c = readingContainer('bible:john:3:16', 'For God so loved the world');
    mount();
    expect(door(await raise(c, 0, 10))).toBeNull();
  });

  it('several verses are asked for whole: it opened on the first of them', () => {
    const open = /** @type {any} */ (window).__openScriptureWeb = vi.fn(() => true);
    const vs = ['bible:john:3:16', 'bible:john:3:17', 'bible:john:3:18'].map((k) => readingContainer(k, 'For God so loved the world'));
    mount();
    const r = document.createRange();
    r.setStart(/** @type {any} */ (vs[0].firstChild), 3);
    r.setEnd(/** @type {any} */ (vs[2].firstChild), 10);
    stubSelection(r);
    act(() => { fire(vs[0], 'contextmenu', { clientX: 5, clientY: 5 }); });
    expect(open).toHaveBeenLastCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 } }, { check: true });
  });

  it('a letter: "Scriptures it cites", for the page\'s own letter (intuit-fix #47)', async () => {
    const open = vi.fn(() => true);
    /** @type {any} */ (window).__openScriptureWeb = open;
    const c = readingContainer('letter:the-wide-path:4', 'Enter by the narrow gate');
    mount();
    const btn = door(await raise(c, 0, 9));
    expect(btn.textContent.trim()).toBe('Scriptures it quotes');
    act(() => { btn.click(); });
    expect(open).toHaveBeenCalledWith('this-letter');
  });

  it('a door that is shown is asked, though the page has since been found to have nothing there: the routes say so', async () => {
    const open = /** @type {any} */ (window).__openScriptureWeb = vi.fn(() => true);
    const c = readingContainer('wtlb:crowning-glory:0', 'A crown upon your head');
    mount();
    const btn = door(await raise(c, 0, 9));
    open.mockImplementation(() => false);
    act(() => { btn.click(); });
    expect(open.mock.calls.filter((/** @type {any[]} */ c) => c.length === 1), 'the others only asked').toEqual([['this-letter']]);
  });

  it('the pair row under the six actions, which stay two rows of three', async () => {
    /** @type {any} */ (window).__openScriptureWeb = vi.fn(() => true);
    const c = readingContainer('letter:the-wide-path:4', 'Enter by the narrow gate');
    mount();
    const tb = await raise(c, 0, 9);
    const btn = door(tb);
    const row = btn.closest('.rd-pair');
    expect(row).not.toBeNull();
    expect(row.querySelectorAll('button')).toHaveLength(1);
    expect(btn.classList.contains('sel-action-btn'), 'not a seventh cell in the grid').toBe(false);
    expect([...tb.querySelectorAll('.sel-toolbar-actions .sel-action-btn span')].map((s) => s.textContent))
      .toEqual(['Note', 'Link', 'Copy', 'Share', 'Search']);
    const rows = [...tb.children];
    expect(rows.indexOf(row)).toBeGreaterThan(rows.findIndex((r) => r.classList.contains('sel-toolbar-actions')));
  });

  it('no door where the routes have none, or no routes: the six actions as they were', async () => {
    /** @type {any} */ (window).__openScriptureWeb = vi.fn(() => false);
    const c = readingContainer('letter:hidden:1', 'A hidden page');
    mount();
    const tb = await raise(c, 0, 8);
    expect(door(tb)).toBeNull();
    cleanup();
    delete /** @type {any} */ (window).__openScriptureWeb;
    const b = readingContainer('bible:john:3:17', 'For God did not send');
    mount();
    expect(door(await raise(b, 0, 8))).toBeNull();
  });
});

/* AOGCG O6: on a passage of an Answers topic (wtlb:<topic id>:<n>, ANSWERS loaded) the toolbar offers
   "Share as a card" in the same full-width row the web's door uses; it opens the card sheet with the
   passage verbatim and its own source. Nowhere else. */
describe('SelectionToolbar — Share as a card (Answers)', () => {
  const G = ['ANSWERS', 'ANSWERS_META', 'SheetHandle', 'useFocusTrap', 'ReactDOM'];
  /** @type {Record<string, PropertyDescriptor | undefined>} */
  let saved = {};
  beforeEach(() => {
    const w = /** @type {any} */ (window);
    // vitest.setup.js installs some of these (useFocusTrap) for every test: put them back after, never delete them.
    saved = Object.fromEntries(G.map((g) => [g, Object.getOwnPropertyDescriptor(w, g)]));
    w.ANSWERS = [{ id: 'there-is-no-other', title: 'THERE IS NO OTHER', paragraphs: [
      { text: 'For I am a Great King! Says The Lord.' }, { text: '~ [From “The Alarm of War” ~ Volume 7]' }] }];
    w.SheetHandle = ({ onClose }) => <button type="button" onClick={onClose} aria-label="Close">x</button>;
    w.useFocusTrap = () => ({ current: null });
    w.ReactDOM = ReactDOM;
  });
  afterEach(() => {
    const w = /** @type {any} */ (window);
    for (const g of G) { delete w[g]; const d = saved[g]; if (d) Object.defineProperty(w, g, d); }
    delete w.__closeSheet;
  });

  async function raise(c, start, end) {
    stubSelection(rangeOver(c, start, end));
    act(() => { fire(c, 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => {
      fire(c, 'pointerup', { clientX: 80, clientY: 5 });
      await vi.advanceTimersByTimeAsync(250);
    });
    return /** @type {HTMLElement} */ (document.querySelector('.sel-toolbar'));
  }
  const door = (tb) => /** @type {HTMLButtonElement | null} */ (tb.querySelector('[data-door="card"]'));

  it('an Answers passage: its own row under the six actions, opening the card with the words and their source', async () => {
    const c = readingContainer('wtlb:there-is-no-other:0', 'For I am a Great King! Says The Lord.');
    mount();
    const tb = await raise(c, 0, 22);
    const btn = door(tb);
    expect(btn.textContent.trim()).toBe('Share as a card');
    expect(btn.closest('.rd-pair')).not.toBeNull();
    expect([...tb.querySelectorAll('.sel-toolbar-actions .sel-action-btn span')].map((s) => s.textContent))
      .toEqual(['Note', 'Link', 'Copy', 'Share', 'Search']);
    act(() => { btn.click(); });
    expect(document.querySelector('.sel-toolbar')).toBeNull();
    const sheet = document.querySelector('[role="dialog"][aria-label="Share as a card"]');
    expect(sheet).not.toBeNull();
    expect(sheet.querySelector('canvas').getAttribute('aria-label')).toBe('For I am a Great King! “The Alarm of War” · Volume 7');
    act(() => { /** @type {HTMLElement} */ (sheet.querySelector('[aria-label="Close"]')).click(); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('Share, "With title and date": the date is the passage\'s own header\'s', async () => {
    const w = /** @type {any} */ (window);
    w.ANSWERS = [{ id: 'there-is-no-other', title: 'THERE IS NO OTHER', siteUrl: 'https://answersonlygodcangive.com/There_Is_No_Other', paragraphs: [
      { text: '_4/8/10_ From YahuShua HaMashiach, Our Lord and Savior' }, { text: 'For I am a Great King! Says The Lord.' }, { text: '~ [From “The Alarm of War” ~ Volume 7]' }] }];
    w.findEntryContext = () => ({ kind: 'wtlb', screen: 'answers-entry', collection: 'Answers Only God Can Give', title: 'THERE IS NO OTHER', entry: w.ANSWERS[0] });
    const sent = [];
    const was = Object.getOwnPropertyDescriptor(navigator, 'share');
    Object.defineProperty(navigator, 'share', { value: (d) => { sent.push(d.text); return Promise.resolve(); }, configurable: true });
    try {
      const c = readingContainer('wtlb:there-is-no-other:1', 'For I am a Great King! Says The Lord.');
      mount();
      const tb = await raise(c, 0, 37);
      const share = [...tb.querySelectorAll('.sel-action-btn')].find((b) => b.textContent === 'Share');
      act(() => { fire(share, 'click'); });
      const cite = [...document.querySelectorAll('.sel-link-choice-btn')].find((b) => /^With title/.test(b.textContent));
      expect(cite.textContent).toBe('With title and date');
      await act(async () => { fire(cite, 'click'); await vi.advanceTimersByTimeAsync(0); });
      expect(sent).toEqual(['"For I am a Great King! Says The Lord."\n\nThe Alarm of War (Volume Seven) · 4/8/10\n' + passageLinkFor('wtlb:there-is-no-other:1', wordsPicked(0, ['For I am a Great King! Says The Lord.']))]);
    } finally {
      delete w.findEntryContext;
      if (was) Object.defineProperty(navigator, 'share', was); else delete (/** @type {any} */ (navigator)).share;
    }
  });

  it('the web\'s door on an Answers topic names a topic, not a letter (seam walk 10-22 F6)', async () => {
    const open = vi.fn(() => true);
    /** @type {any} */ (window).__openScriptureWeb = open;
    try {
      const c = readingContainer('wtlb:there-is-no-other:0', 'For I am a Great King! Says The Lord.');
      mount();
      const tb = await raise(c, 0, 22);
      const web = /** @type {HTMLButtonElement} */ (tb.querySelector('[data-door="web"]'));
      expect(web.textContent.trim()).toBe('Scriptures it quotes');
      act(() => { web.click(); });
      expect(open).toHaveBeenCalledWith('this-letter');
    } finally { delete /** @type {any} */ (window).__openScriptureWeb; }
  });

  it('a selection across two passages is signed with the topic, as its copy is: its words are of two letters', async () => {
    const w = /** @type {any} */ (window);
    w.ANSWERS = [{ id: 'there-is-no-other', title: 'THERE IS NO OTHER', paragraphs: [
      { text: 'For I am a Great King! Says The Lord.' }, { text: '~ [From “The Alarm of War” ~ Volume 7]' },
      { text: 'Be still, and know.' }, { text: '~ [From “A Second Letter” ~ Volume 3]' }] }];
    const ps = ['For I am a Great King! Says The Lord.', '~ [From “The Alarm of War” ~ Volume 7]', 'Be still, and know.']
      .map((t, i) => readingContainer('wtlb:there-is-no-other:' + i, t));
    mount();
    const r = document.createRange();
    r.setStart(/** @type {any} */ (ps[0].firstChild), 4);
    r.setEnd(/** @type {any} */ (ps[2].firstChild), 9);
    r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
    stubSelection(r);
    act(() => { fire(ps[0], 'pointerdown', { clientX: 5, clientY: 5 }); });
    await act(async () => { fire(ps[2], 'pointerup', { clientX: 80, clientY: 5 }); await vi.advanceTimersByTimeAsync(250); });
    act(() => { /** @type {HTMLElement} */ (door(/** @type {HTMLElement} */ (document.querySelector('.sel-toolbar')))).click(); });
    const label = document.querySelector('[role="dialog"][aria-label="Share as a card"] canvas').getAttribute('aria-label');
    expect(label.startsWith('I am a Great King!')).toBe(true);
    expect(label).toMatch(/\n\nBe still\W*THERE IS NO OTHER$/);
  });

  it('not on a selection with no words in it (nothing to set on a card)', async () => {
    const c = readingContainer('wtlb:there-is-no-other:0', '** __ **');
    mount();
    const tb = await raise(c, 0, 8);
    expect(tb).not.toBeNull();
    expect(door(tb)).toBeNull();
  });

  it('not on Words To Live By, a letter, or before the Answers corpus is in', async () => {
    const w = readingContainer('wtlb:devotion:1', 'Words To Live By');
    mount();
    expect(door(await raise(w, 0, 5))).toBeNull();
    cleanup();
    const l = readingContainer('letter:the-wide-path:4', 'Enter by the narrow gate');
    mount();
    expect(door(await raise(l, 0, 5))).toBeNull();
    cleanup();
    delete /** @type {any} */ (window).ANSWERS;
    const a = readingContainer('wtlb:there-is-no-other:0', 'For I am a Great King!');
    mount();
    expect(door(await raise(a, 0, 5))).toBeNull();
  });
});