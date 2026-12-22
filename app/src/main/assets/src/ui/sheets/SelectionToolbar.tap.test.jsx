/* A tap on a verse (12-22). It did nothing: a verse's sheet came only with a hold, which nobody finds who is not told. A
   tap chooses the whole verse and raises that sheet; the next verse tapped is taken in; what a tap already did (a link,
   the voice's jump, a mark on some words, a double tap's full screen) stays as it was. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, screen, fireEvent, within } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { FULLSCREEN_GESTURE_EVENT } from '../../utils/fullscreen-gesture-event.js';

const V = ['There was a man of the Pharisees named Nicodemus.', 'This man came to Jesus by night.', 'Jesus answered and said to him.', 'Nicodemus said to Him.'];
const KEY = (/** @type {number} */ n) => 'bible:john:3:' + n;
const g = /** @type {any} */ (globalThis);

const Reader = () => (
  <>
    <div className="screen-scroll">
      <h2 className="heading">The New Birth</h2>
      <div className="verses-block">
        {V.map((t, i) => <span key={i} className="verse"><span className="verse-num">{i + 1} </span><span data-hl-key={KEY(i + 1)}>{t}</span> </span>)}
        <button type="button" className="a-link">a link</button>
      </div>
      <p data-hl-key="letter:one:0">A letter&rsquo;s own words.</p>
    </div>
    <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />
  </>
);
const sheet = () => screen.queryByRole('toolbar');
const name = () => { const s = sheet(); return s ? (s.querySelector('.sel-head-ref') || {}).textContent : null; };
const words = () => String(window.getSelection());
const verse = (/** @type {number} */ n) => /** @type {HTMLElement} */ (document.querySelector('[data-hl-key="' + KEY(n) + '"]'));
const has = (/** @type {string} */ n) => !!within(/** @type {HTMLElement} */ (sheet())).queryByRole('button', { name: n });

function pointer(/** @type {Element} */ el, /** @type {string} */ type, /** @type {string} */ kind) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: 50 });
  Object.defineProperty(ev, 'pointerType', { value: kind });
  el.dispatchEvent(ev);
}
/** A finger's tap as Chrome sends it: the press, the lift, the old selection gone, the click. */
function tap(/** @type {Element} */ el, { wait = 200, kind = 'touch' } = {}) {
  act(() => {
    pointer(el, 'pointerdown', kind);
    pointer(el, 'pointerup', kind);
    const s = /** @type {Selection} */ (window.getSelection()); s.removeAllRanges();
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: 50, clientY: 50 }));
  });
  act(() => { vi.advanceTimersByTime(wait); });
}

beforeEach(() => {
  vi.useFakeTimers();
  g.HL_COLORS = ['yellow', 'green'];
  g.HighlightStore = { get: () => [] };
  g.AnnotationStore = { get: () => [], getByGroup: () => [], subscribe: () => () => {} };
  g.NoteStore = { get: () => null };
  window.__showAnnChip = vi.fn();
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => {});   // jsdom drops the selection as focus moves; Chrome does not
});
afterEach(() => {
  cleanup();
  const s = window.getSelection(); if (s) s.removeAllRanges();
  for (const k of ['HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'modalRegistry']) delete g[k];
  window.__showAnnChip = null;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a tap on a verse', () => {
  it('chooses all of it at once, and its sheet says which it is; the cross puts it away', () => {
    render(<Reader />);
    tap(verse(2), { wait: 0 });
    expect(words()).toBe(V[1]);       // lit under the finger, before the sheet is there
    act(() => { vi.advanceTimersByTime(200); });
    expect(name()).toBe('John 3:2');
    fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Close' }));
    expect(sheet()).toBeNull();
    expect(words()).toBe('');
  });

  it('on its number too', () => {
    render(<Reader />);
    tap(/** @type {Element} */ (document.querySelectorAll('.verse-num')[2]));
    expect(name()).toBe('John 3:3');
  });

  it('offers no Search for a whole verse; words held still have it', () => {
    render(<Reader />);
    tap(verse(2));
    expect(has('Copy')).toBe(true);
    expect(has('Search')).toBe(false);
    const text = /** @type {Text} */ (verse(3).firstChild);
    act(() => {
      const r = document.createRange(); r.setStart(text, 0); r.setEnd(text, 5);
      const s = /** @type {Selection} */ (window.getSelection()); s.removeAllRanges(); s.addRange(r);
      verse(3).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(has('Search')).toBe(true);
  });

  it('the next verse tapped is taken in with it, and a chosen one tapped again is let go', () => {
    render(<Reader />);
    tap(verse(2));
    tap(verse(4));
    expect(name()).toBe('John 3:2-4');
    tap(verse(4));
    expect(name()).toBe('John 3:2-3');
    tap(verse(2));
    expect(name()).toBe('John 3:3');
    tap(verse(1));
    expect(name()).toBe('John 3:1-3');
    tap(verse(2)); tap(verse(1));
    expect(sheet()).toBeNull();
  });

  it('a tap beside the verses puts the sheet away; the page can be scrolled under it', () => {
    render(<Reader />);
    tap(verse(2));
    act(() => { pointer(verse(4), 'pointerdown', 'touch'); pointer(verse(4), 'pointercancel', 'touch'); vi.advanceTimersByTime(600); });
    expect(name()).toBe('John 3:2');
    tap(/** @type {Element} */ (document.querySelector('.heading')));
    expect(sheet()).toBeNull();
  });
});

describe('what a tap already does stays as it was', () => {
  it('a control, a heading and a letter\u2019s words choose nothing', () => {
    render(<Reader />);
    for (const q of ['.a-link', '.heading', '[data-hl-key="letter:one:0"]']) {
      tap(/** @type {Element} */ (document.querySelector(q)));
      expect(sheet()).toBeNull();
    }
  });

  it('the voice jumped to the words tapped: no sheet as well', () => {
    render(<Reader />);
    const col = /** @type {Element} */ (document.querySelector('.screen-scroll'));
    const jump = (/** @type {Event} */ e) => e.preventDefault();
    col.addEventListener('click', jump);
    tap(verse(2));
    expect(sheet()).toBeNull();
    col.removeEventListener('click', jump);
  });

  it('a tap that puts something away (a hold\u2019s words, an open menu) chooses nothing', () => {
    render(<Reader />);
    const text = /** @type {Text} */ (verse(3).firstChild);
    const r = document.createRange(); r.setStart(text, 0); r.setEnd(text, 5);
    /** @type {Selection} */ (window.getSelection()).addRange(r);
    tap(verse(2));
    expect(sheet()).toBeNull();
    g.modalRegistry = { openIds: () => ['more-menu'] };
    tap(verse(2));
    expect(sheet()).toBeNull();
    g.modalRegistry = { openIds: () => ['audio-manager-sheet'] };   // the computer's player beside the page
    tap(verse(2));
    expect(name()).toBe('John 3:2');
  });

  it('two taps are full screen: the choice is undone, and the second tap chooses nothing', () => {
    render(<Reader />);
    tap(verse(2), { wait: 0 });
    act(() => { pointer(verse(2), 'pointerdown', 'touch'); document.dispatchEvent(new CustomEvent(FULLSCREEN_GESTURE_EVENT, { detail: { x: 50, y: 50 } })); });
    tap(verse(2));
    expect(sheet()).toBeNull();
    expect(words()).toBe('');
    // slower, with the sheet already up: it lets the second tap through to the page, then goes
    act(() => { vi.advanceTimersByTime(1000); });
    tap(verse(2));
    expect(/** @type {HTMLElement} */ (sheet()).style.pointerEvents).toBe('none');
    act(() => { document.dispatchEvent(new CustomEvent(FULLSCREEN_GESTURE_EVENT, { detail: { x: 50, y: 50 } })); });
    expect(sheet()).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    tap(verse(2));
    act(() => { vi.advanceTimersByTime(400); });
    expect(/** @type {HTMLElement} */ (sheet()).style.pointerEvents).toBe('');
  });

  it('a mark on some words opens the mark; one on whole verses chooses those verses', () => {
    const group = (/** @type {any[]} */ list) => { g.AnnotationStore.getByGroup = () => list; };
    render(<Reader />);
    verse(2).innerHTML = 'This <mark class="hl-mark" data-group-id="g">man</mark> came to Jesus by night.';
    group([{ key: KEY(2), ann: { start: 5, end: 8 } }]);
    tap(/** @type {Element} */ (verse(2).querySelector('mark')));
    expect(window.__showAnnChip).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    for (const n of [3, 4]) verse(n).innerHTML = '<mark class="hl-mark" data-group-id="g">' + V[n - 1] + '</mark>';
    group([{ key: KEY(4), ann: { start: 0, end: V[3].length - 1 } }, { key: KEY(3), ann: { start: 0, end: V[2].length } }]);
    tap(/** @type {Element} */ (verse(3).querySelector('mark')));
    expect(window.__showAnnChip).toHaveBeenCalledTimes(1);
    expect(name()).toBe('John 3:3-4');
  });
});
