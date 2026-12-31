// @ts-nocheck — free-var globals stubbed per test (bundle-d contract)
/* A06.3 (idea sweep 2026-10-22; traced on the S22's installed PWA 2026-10-22): a note marker opens its sheet on
   the tap's lift (pointerup), and the browser's click for that same tap lands 5-20 ms later on the sheet's backdrop,
   which closes it. On the phone a tap on a note marker never showed its note (11 taps of 11). The click of a tap
   already routed on its lift is spent: it reaches nothing, whatever opened under the finger. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';

let origGetSelection;
let closed;

function fire(target, type, opts = {}) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, ...opts });
  target.dispatchEvent(ev);
  return ev;
}

beforeEach(() => {
  origGetSelection = window.getSelection;
  window.getSelection = () => ({ isCollapsed: true, rangeCount: 0, getRangeAt: () => null, removeAllRanges: () => {}, toString: () => '' });
  globalThis.HL_COLORS = ['yellow'];
  globalThis.HighlightStore = { get: () => [] };
  globalThis.AnnotationStore = { get: () => [], all: () => ({}), getByGroup: () => [], add: vi.fn(), removeGroup: vi.fn(), convertGroup: vi.fn() };
  globalThis.NoteStore = { get: () => ({ body: 'a note' }), set: vi.fn(), remove: vi.fn() };
  globalThis.snapRangeToWords = (_t, s, e) => ({ start: s, end: e });
  globalThis.snapSelectionRange = (_c, _t, s, e) => ({ start: s, end: e });
  globalThis.hlId = () => 'hl_test';
  closed = vi.fn();
  // The sheet a note marker opens: a backdrop that closes on a click, put up at once under the finger.
  window.__openNote = vi.fn(() => {
    const overlay = document.createElement('div');
    overlay.className = 'note-sheet-overlay';
    overlay.addEventListener('click', closed);
    document.body.appendChild(overlay);
  });
  window.__showAnnChip = vi.fn();
  window.__showMultiNote = vi.fn();
});

afterEach(() => {
  cleanup();
  window.getSelection = origGetSelection;
  document.body.innerHTML = '';
  for (const k of ['HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'snapRangeToWords', 'snapSelectionRange', 'hlId']) delete globalThis[k];
  delete window.__openNote;
  delete window.__showAnnChip;
  delete window.__showMultiNote;
});

function tapNoteMarker() {
  const p = document.createElement('p');
  p.setAttribute('data-hl-key', 'bible:john:3:16');
  p.innerHTML = 'so loved<span class="hl-note-icon" data-group-id="g1">*</span> the world';
  document.body.appendChild(p);
  render(<SelectionToolbar onLinkRequest={vi.fn()} onNoteRequest={vi.fn()} />);
  const icon = p.querySelector('.hl-note-icon');
  act(() => {
    fire(icon, 'pointerdown', { clientX: 50, clientY: 100 });
    fire(icon, 'pointerup', { clientX: 50, clientY: 100 });
  });
  expect(window.__openNote).toHaveBeenCalledWith('g1');
  return /** @type {HTMLElement} */ (document.querySelector('.note-sheet-overlay'));
}

describe('SelectionToolbar — the click of a tap routed on its lift (A06.3)', () => {
  it('never reaches the sheet the tap opened, and never routes the marker again', () => {
    const overlay = tapNoteMarker();
    act(() => { fire(overlay, 'click', { clientX: 51, clientY: 102 }); });
    expect(closed).not.toHaveBeenCalled();
    expect(window.__openNote).toHaveBeenCalledTimes(1);
  });

  it('nor does the second tap of a double tap; the reader\'s next one is their own: it closes the sheet', () => {
    const overlay = tapNoteMarker(), t = performance.now(), now = vi.spyOn(performance, 'now');
    for (const [ms, times] of [[10, 0], [380, 0], [900, 1]]) {
      now.mockReturnValue(t + ms);
      act(() => { fire(overlay, 'click', { clientX: 51, clientY: 102 }); });
      expect(closed, ms + ' ms').toHaveBeenCalledTimes(times);
    }
    now.mockRestore();
  });

  it('a click somewhere else is not the tap\'s own', () => {
    const overlay = tapNoteMarker();
    act(() => { fire(overlay, 'click', { clientX: 200, clientY: 400 }); });
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

describe('a link\'s sign that stands inside a highlight', () => {
  /** @returns {{ icon: Element, opened: any, words: Element }} */
  function linkInAHighlight() {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'letter:the-wide-path');
    p.innerHTML = '<mark class="hl-mark hl-yellow" data-group-id="g1">For the way <span class="inline-link-icon" role="button"></span>is narrow</mark>';
    document.body.appendChild(p);
    globalThis.NoteStore.get = () => null;
    window.__showAnnChip = vi.fn();
    const icon = /** @type {Element} */ (p.querySelector('.inline-link-icon')), opened = vi.fn((e) => e.stopPropagation());
    icon.addEventListener('click', opened);
    render(<SelectionToolbar onLinkRequest={vi.fn()} onNoteRequest={vi.fn()} />);
    return { icon, opened, words: /** @type {Element} */ (p.querySelector('mark')) };
  }
  const tap = (el) => act(() => { for (const t of ['pointerdown', 'pointerup', 'click']) fire(el, t, { clientX: 50, clientY: 100 }); });

  it('opens the link, not the highlight', () => {
    const { icon, opened } = linkInAHighlight();
    tap(icon);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(window.__showAnnChip).not.toHaveBeenCalled();
  });

  it('is left to its own click in the Android app too', () => {
    const { icon } = linkInAHighlight();
    const at = document.elementFromPoint;
    document.elementFromPoint = () => icon;
    try { act(() => { window.__nativeTapAnnotation(50, 100); }); } finally { document.elementFromPoint = at; }
    expect(window.__showAnnChip).not.toHaveBeenCalled();
  });

  it('the words beside it still open the highlight', () => {
    const { words, opened } = linkInAHighlight();
    tap(words);
    expect(window.__showAnnChip).toHaveBeenCalledTimes(1);
    expect(opened).not.toHaveBeenCalled();
  });
});
