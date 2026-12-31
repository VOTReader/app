/* A tap on a verse (12-22). It did nothing: a verse's sheet came only with a hold, which nobody finds who is not told. A
   tap chooses the whole verse and raises that sheet; it goes to the next verse tapped; what a tap already did (a link,
   the voice's jump, a mark on some words, a double tap's full screen) stays as it was. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, screen, fireEvent, within } from '@testing-library/react';
import { flushSync } from 'react-dom';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';
import { FULLSCREEN_GESTURE_EVENT } from '../../utils/fullscreen-gesture-event.js';
import { setTabsOpen } from '../../utils/tab-switcher-state.js';
import { ROOM } from '../components/near.js';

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

function pointer(/** @type {Element} */ el, /** @type {string} */ type, /** @type {string} */ kind, { x = 50, y = 50, primary = true } = {}) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(ev, 'pointerType', { value: kind });
  Object.defineProperty(ev, 'isPrimary', { value: primary });
  el.dispatchEvent(ev);
}
/** A finger's tap as Chrome sends it: the press, the lift, the old selection gone, the click. */
function tap(/** @type {Element} */ el, { wait = 200, kind = 'touch', held = 0, primary = true } = {}) {
  act(() => {
    pointer(el, 'pointerdown', kind, { primary });
    vi.advanceTimersByTime(held);
    pointer(el, 'pointerup', kind, { primary });
    const s = /** @type {Selection} */ (window.getSelection()); s.removeAllRanges();
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: 50, clientY: 50 }));
    document.dispatchEvent(new Event('selectionchange'));   // jsdom's own comes by a timer that is not faked in the hook's fast run
  });
  act(() => { vi.advanceTimersByTime(wait); });
}

beforeEach(() => {
  vi.useFakeTimers();
  g.HL_COLORS = ['yellow', 'green'];
  g.HighlightStore = { get: () => [] };
  g.snapSelectionRange = snapSelectionRange;
  g.ConfirmStrip = ConfirmStrip;
  g.AnnotationStore = { get: (/** @type {string} */ k) => g.HighlightStore.get(k), getByGroup: () => [], subscribe: () => () => {} };
  g.NoteStore = { get: () => null };
  window.__showAnnChip = vi.fn();
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => {});   // jsdom drops the selection as focus moves; Chrome does not
});
afterEach(() => {
  cleanup();
  const s = window.getSelection(); if (s) s.removeAllRanges();
  for (const k of ['StateStore', 'HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'modalRegistry', 'snapSelectionRange', 'ConfirmStrip']) delete g[k];
  window.__showAnnChip = null;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('what is no tap on a verse', () => {
  /** Lay the page out: each verse one line of words 200 wide at x 60, 24 high, 40 apart; the number at x 30. */
  const laidOut = () => {
    const rect = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => /** @type {any} */ ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
    const row = (/** @type {Element | null} */ el) => [...document.querySelectorAll('.verse')].findIndex((v) => v.contains(el));
    Range.prototype.getClientRects = function () { const i = row(this.startContainer.parentElement); return /** @type {any} */ (i < 0 ? [] : [rect(60, 100 + 40 * i, 200, 24)]); };
    vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function () { const i = row(this); return /** @type {any} */ (i < 0 ? [] : [rect(30, 100 + 40 * i, 8, 12)]); });
  };
  const had = Range.prototype.getClientRects;
  afterEach(() => { Range.prototype.getClientRects = had; });
  const at = (/** @type {number} */ x, /** @type {number} */ y, /** @type {Element} */ el) => {
    act(() => { pointer(el, 'pointerdown', 'touch', { x, y }); pointer(el, 'pointerup', 'touch', { x, y }); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y })); });
    act(() => { vi.advanceTimersByTime(300); });
    const up = name();
    if (up) fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Close' }));
    return up;
  };

  it('the page’s edge, the room after the last word, the gap between two verses; the words and the number are', () => {
    render(<Reader />);
    laidOut();
    const box = /** @type {Element} */ (verse(2).closest('.verse'));   // as wide as the page: the browser says "on it" for all of these
    expect(at(100, 150, verse(2))).toBe('John 3:2');
    expect(at(34, 146, /** @type {Element} */ (box.querySelector('.verse-num')))).toBe('John 3:2');
    expect(at(5, 150, box)).toBeNull();
    expect(at(330, 150, box)).toBeNull();
    expect(at(100, 171, box)).toBeNull();
  });

  it('the finger that stops a rolling page, one that rests, and a second one', () => {
    render(<Reader />);
    const page = /** @type {Element} */ (document.querySelector('.screen-scroll'));
    act(() => { page.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(30); });
    tap(verse(2));
    expect(sheet()).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    tap(verse(2), { held: 350 });
    expect(sheet()).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    tap(verse(2), { primary: false });
    expect(sheet()).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    tap(verse(2));
    expect(name()).toBe('John 3:2');
  });

  // 2026-12-27: a click on a verse was lost for a third of a second after the wheel had stopped, as if a finger had stopped the page
  it('a mouse on a page still moving; once it stands, right after the wheel, its click counts', () => {
    render(<Reader />);
    const page = /** @type {Element} */ (document.querySelector('.screen-scroll'));
    act(() => { page.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(30); });
    tap(verse(2), { kind: 'mouse' });
    expect(sheet()).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); page.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(120); });
    tap(verse(2), { kind: 'mouse', wait: 500 });
    expect(name()).toBe('John 3:2');
  });

  it('any, once the reader has turned it off: a held verse still opens, and a whole verse’s mark is a mark again', () => {
    g.StateStore = { get: () => ({ settings: { tapVerse: false } }) };
    render(<Reader />);
    tap(verse(2));
    expect(sheet()).toBeNull();
    expect(words()).toBe('');
    const text = /** @type {Text} */ (verse(3).firstChild), r = document.createRange();
    r.setStart(text, 0); r.setEnd(text, 5);
    act(() => { /** @type {Selection} */ (window.getSelection()).addRange(r); document.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })); vi.advanceTimersByTime(500); });
    expect(name()).toBe('John 3:3');
  });
});

describe('a finger held between two lines, where Chrome chooses no word', () => {
  const hold = (/** @type {Element} */ el, kind = 'touch') => {
    act(() => { pointer(el, 'pointerdown', kind); vi.advanceTimersByTime(600); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 })); vi.advanceTimersByTime(300); });
  };
  const rects = Range.prototype.getClientRects;
  afterEach(() => { delete /** @type {any} */ (document).caretPositionFromPoint; Range.prototype.getClientRects = rects; });
  /** Verse 2 in two lines, 20 high and 10 apart; the finger is at 50, 50. The middle of its words lies `off` px from there. */
  const twoLines = (off = 0) => {
    const box = (/** @type {number} */ top, /** @type {number} */ bottom, left = 0, right = 100) => /** @type {any} */ ({ left, right, top, bottom, width: right - left, height: bottom - top });
    Range.prototype.getClientRects = function () { return /** @type {any} */ (this.endOffset - this.startOffset === 1 && this.startContainer.nodeType === 3 ? [box(25, 45, 48, 56)] : [box(25, 45), box(55, 75)]); };
    verse(2).style.lineHeight = '30px';
    vi.spyOn(verse(2), 'getBoundingClientRect').mockReturnValue(box(25 - off, 75 - off));
    /** @type {any} */ (document).caretPositionFromPoint = () => ({ offsetNode: verse(2).firstChild, offset: 6 });
  };

  it('at the very middle of a verse, where TalkBack holds every one, chooses it whole: between two lines and on one', () => {
    render(<Reader />);
    twoLines();
    hold(/** @type {Element} */ (verse(2).closest('.verse')));   // the gap is the verse's box, not its words
    expect(name()).toBe('John 3:2');
    expect(words()).toBe(V[1]);
    fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Close' }));
    act(() => { window.getSelection()?.removeAllRanges(); });
    hold(verse(2));
    expect(words()).toBe(V[1]);
  });

  it('a tap on the bar over it puts it away as the × does, the words let go', () => {
    render(<Reader />);
    tap(verse(2));
    expect(name()).toBe('John 3:2');
    fireEvent.click(/** @type {Element} */ (document.querySelector('.sel-toolbar .sheet-grab')));
    expect(sheet()).toBeNull();
    expect(String(window.getSelection())).toBe('');
  });

  it('at that middle in the blank beside a short last line, too', () => {
    render(<Reader />);
    twoLines();
    const box = (/** @type {number} */ top, /** @type {number} */ bottom, right = 100) => /** @type {any} */ ({ left: 0, right, top, bottom, width: right, height: bottom - top });
    Range.prototype.getClientRects = function () { return /** @type {any} */ ([box(15, 35), box(45, 65, 30)]); };   // the finger is at 50, 50
    hold(verse(2));
    expect(words()).toBe(V[1]);
  });

  it('on its number, the verse', () => {
    render(<Reader />);
    twoLines(3);
    const num = /** @type {Element} */ (/** @type {Element} */ (verse(2).closest('.verse')).querySelector('.verse-num'));
    /** @type {any} */ (document).caretPositionFromPoint = () => ({ offsetNode: num.firstChild, offset: 1 });
    hold(num);
    expect(words()).toBe(V[1]);
  });

  it('anywhere else in it, the word there', () => {
    render(<Reader />);
    twoLines(3);
    hold(/** @type {Element} */ (verse(2).closest('.verse')));
    expect(sheet()).toBeTruthy();
    expect(words()).toBe('man');
  });

  it('in a letter, whose paragraph can be screens long, the word that stands there', () => {
    render(<Reader />);
    const p = /** @type {Element} */ (document.querySelector('[data-hl-key="letter:one:0"]'));
    /** @type {any} */ (document).caretPositionFromPoint = () => ({ offsetNode: p.firstChild, offset: 4 });
    hold(p);
    expect(sheet()).toBeTruthy();
    expect(words()).toBe('letter’s');
  });

  it('a mouse\u2019s double click takes the word under it, though its first click chose the verse (review of batch 51)', () => {
    render(<Reader />);
    twoLines(3);
    const click = (/** @type {number} */ detail) => act(() => {
      pointer(verse(2), 'pointerdown', 'mouse'); pointer(verse(2), 'pointerup', 'mouse');
      verse(2).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail, clientX: 50, clientY: 50 }));
      vi.advanceTimersByTime(160);
    });
    click(1);
    expect(words()).toBe(V[1]);
    expect(/** @type {HTMLElement} */ (sheet()).style.pointerEvents, 'the second click goes through the sheet, to the word').toBe('none');
    act(() => { vi.advanceTimersByTime(310); });
    expect(/** @type {HTMLElement} */ (sheet()).style.pointerEvents, 'a slow one too, up to half a second').toBe('none');
    click(2);
    expect(words()).toBe('man');
    expect(sheet()).toBeTruthy();
  });

  it('nothing on a link or beside the words, nor for a mouse’s right button', () => {
    render(<Reader />);
    hold(screen.getByText('a link'));
    hold(screen.getByText('The New Birth'));
    hold(/** @type {Element} */ (verse(2).closest('.verse')), 'mouse');
    expect(sheet()).toBeNull();
    expect(words()).toBe('');
  });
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

  // Corbin 12-23: "they should be mutually exclusive ... you shouldn't be able to have multiple up at the same time"
  it('one verse at a time: the sheet goes to the next verse tapped, and the chosen one tapped again is let go', () => {
    render(<Reader />);
    tap(verse(2));
    tap(verse(4));
    expect(name()).toBe('John 3:4');
    expect(words()).toBe(V[3]);
    tap(verse(1));
    expect(name()).toBe('John 3:1');
    expect(words()).toBe(V[0]);
    tap(verse(1));
    expect(sheet()).toBeNull();
    expect(words()).toBe('');
  });

  // Corbin 12-27: "add the + to the verse sheet"
  it('the + takes the next verse as well; the sheet stays a tap\u2019s, and the steps for the voice stay folded', () => {
    render(<Reader />);
    tap(verse(2));
    const more = () => within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Add the next verse' });
    const press = () => { act(() => { pointer(more(), 'pointerdown', 'touch'); pointer(more(), 'pointerup', 'touch'); fireEvent.click(more()); }); act(() => { vi.advanceTimersByTime(400); }); };
    expect(more().closest('.sel-head'), 'where a finger sees it').toBeTruthy();
    press();
    expect(name()).toBe('John 3:2-3');
    expect(words()).toContain(V[1]);
    expect(words()).toContain(V[2]);
    const steps = /** @type {Element} */ (/** @type {HTMLElement} */ (sheet()).querySelector('.sel-steps'));
    expect(steps.className).toBe('sel-steps');
    expect(/** @type {Element} */ (steps.querySelector('[aria-live]')).textContent, 'and the voice hears what is chosen now').toMatch(/^John 3:2-3: /);
    press();
    expect(name()).toBe('John 3:2-4');
    expect(more().getAttribute('aria-disabled'), 'the last verse of the chapter').toBe('true');
    press();
    expect(name()).toBe('John 3:2-4');
    tap(verse(1));
    expect(name(), 'a tap goes to that verse alone, as before').toBe('John 3:1');
    expect(words()).toBe(V[0]);
    expect(more().getAttribute('aria-disabled')).toBeNull();
  });

  // Corbin 12-27: "what about a - to the verse sheet"
  it('the - lets the last verse go again, and is there only while there is more than one', () => {
    render(<Reader />);
    tap(verse(2));
    const button = (/** @type {string} */ n) => within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: n });
    const press = (/** @type {string} */ n) => { act(() => { fireEvent.click(button(n)); }); act(() => { vi.advanceTimersByTime(400); }); };
    expect(has('Leave out the last verse')).toBe(false);
    press('Add the next verse');
    press('Add the next verse');
    expect(name()).toBe('John 3:2-4');
    press('Leave out the last verse');
    expect(name()).toBe('John 3:2-3');
    expect(words()).not.toContain(V[3]);
    press('Leave out the last verse');
    expect(name()).toBe('John 3:2');
    expect(words()).toBe(V[1]);
    expect(has('Leave out the last verse')).toBe(false);
    tap(verse(4));
    expect(name(), 'and a tap still moves the sheet').toBe('John 3:4');
  });

  // 12-27: by the words, the sheet moved with each press. The next one fell on a verse (the choice was gone) or on a color.
  it('in a window with room the + and the - stay under the pointer: the sheet holds still, and the page shows the last verse', () => {
    const had = [window.matchMedia, window.innerHeight, Range.prototype.getBoundingClientRect];
    const oh = /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight'));
    const box = (/** @type {number} */ top, /** @type {number} */ height) => /** @type {any} */ ({ left: 400, right: 900, width: 500, top, height, bottom: top + height });
    const held = () => parseFloat(/** @type {HTMLElement} */ (sheet()).style.getPropertyValue('--near-top'));
    window.matchMedia = /** @type {any} */ ((/** @type {string} */ q) => ({ matches: q === ROOM }));
    window.innerHeight = 800;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList.contains('sel-toolbar') ? 380 : 0; } });
    try {
      for (const [first, seat, after] of /** @type {[number, number, number[]][]} */ ([[100, 172, [580, 640, 640]], [520, 128, [500, 500, 500]]])) {   // under the first verse; over it
        const { unmount } = render(<Reader />);
        const col = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
        col.scrollTop = 500;
        const top = (/** @type {number} */ n) => first + 60 * (n - 1) + 500 - col.scrollTop;   // each verse 60 high
        const row = (/** @type {Node} */ node) => V.findIndex((_, i) => verse(i + 1).contains(node)) + 1;
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () { return this.classList.contains('sel-toolbar') ? box(held(), 380) : row(this) ? box(top(row(this)), 60) : box(0, 0); });
        Range.prototype.getBoundingClientRect = function () { const a = row(this.startContainer), b = row(this.endContainer); return box(top(a), 60 * (b - a + 1)); };
        const press = (/** @type {string} */ n) => { act(() => { fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: n })); }); act(() => { vi.advanceTimersByTime(800); document.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(400); }); return [held(), col.scrollTop]; };
        tap(verse(1), { wait: 1000, kind: 'mouse' });
        expect([held(), col.scrollTop]).toEqual([seat, 500]);
        expect([press('Add the next verse'), press('Add the next verse'), press('Leave out the last verse')]).toEqual(after.map((y) => [seat, y]));
        expect(name()).toBe('John 3:1-2');
        col.scrollTop -= 30;
        act(() => { document.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(400); });
        expect(held(), 'scrolled by the reader: it goes with the words').toBe(first === 100 ? 122 : 158);
        press('Add the next verse');
        tap(verse(4), { wait: 1000, kind: 'mouse' });
        expect(held(), 'another verse: it stands by that one').toBe(top(4) + 72 > 408 ? top(4) - 392 : top(4) + 72);
        unmount();
      }
    } finally {
      window.matchMedia = /** @type {any} */ (had[0]); window.innerHeight = /** @type {any} */ (had[1]); Range.prototype.getBoundingClientRect = /** @type {any} */ (had[2]);
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', oh);
    }
  });

  it('the + goes past a study note between two verses, and has nothing to add where only notes follow', () => {
    render(<><div className="screen-scroll">
      <p data-hl-key="study:matthew-5:22">But I say to you.</p><p data-hl-key="study:matthew-5:22-s1">A note.</p>
      <p data-hl-key="study:matthew-5:23">Therefore if you bring your gift.</p><p data-hl-key="study:matthew-5:panel-s1">Another note.</p>
    </div><SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} /></>);
    tap(/** @type {Element} */ (document.querySelector('[data-hl-key="study:matthew-5:22"]')));
    const more = () => within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Add the next verse' });
    act(() => { fireEvent.click(more()); });
    expect(name()).toBe('Matthew 5:22-23');
    expect(more().getAttribute('aria-disabled')).toBe('true');
    act(() => { fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Leave out the last verse' })); });
    expect(name(), 'and the - past it on the way back').toBe('Matthew 5:22');
    expect(words()).toBe('But I say to you.');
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

  it('with Find in this chapter open the verse found is taken; a finger first puts away the keyboard its field has up', () => {
    render(<Reader />);
    g.modalRegistry = { openIds: () => ['find-in-unit'] };
    const field = vi.spyOn(Document.prototype, 'activeElement', 'get').mockReturnValue(document.createElement('input'));
    tap(verse(2));
    expect(sheet()).toBeNull();
    tap(verse(2), { kind: 'mouse' });   // no keyboard to put away
    expect(name()).toBe('John 3:2');
    fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Close' }));
    field.mockRestore();
    act(() => { vi.advanceTimersByTime(1000); });
    tap(verse(3));
    expect(name()).toBe('John 3:3');
  });

  it('the page makes room for the sheet once no second tap can come, and goes back when the sheet is closed', () => {
    const oh = /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight'));
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList.contains('sel-toolbar') ? window.innerHeight - 300 : 0; } });
    const had = Range.prototype.getBoundingClientRect;
    Range.prototype.getBoundingClientRect = () => /** @type {any} */ ({ left: 40, top: 500, right: 300, bottom: 560, width: 260, height: 60 });
    try {
      render(<Reader />);
      const col = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
      col.scrollTop = 1000;
      tap(verse(2), { wait: 400 });
      expect(name()).toBe('John 3:2');
      expect(col.scrollTop).toBe(1000);
      act(() => { document.dispatchEvent(new CustomEvent(FULLSCREEN_GESTURE_EVENT, { detail: { x: 50, y: 50 } })); vi.advanceTimersByTime(1000); });
      expect(col.scrollTop).toBe(1000);
      const lent = /** @type {any[]} */ ([]);
      col.addEventListener('vot:lent', (e) => lent.push([/** @type {CustomEvent} */ (e).detail, col.scrollTop]));
      tap(verse(2), { wait: 440 });
      expect(col.scrollTop).toBe(1292);   // 560 + 32 - 300
      fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Close' }));
      expect(col.scrollTop).toBe(1000);
      expect(lent).toEqual([[1292, 1000], [1000, 1292]]);   // his kept place is told each time, before the page moves
    } finally { Object.defineProperty(HTMLElement.prototype, 'offsetHeight', oh); Range.prototype.getBoundingClientRect = had; }
  });

  /** The sheet leaves 300 px over it; `rect` is where the chosen words stand. */
  const room = (/** @type {{ top: number, bottom: number }} */ rect, /** @type {(col: HTMLElement) => void} */ run) => {
    const oh = /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')), had = Range.prototype.getBoundingClientRect;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList.contains('sel-toolbar') ? window.innerHeight - 300 : 0; } });
    Range.prototype.getBoundingClientRect = () => /** @type {any} */ ({ left: 40, right: 300, width: 260, height: rect.bottom - rect.top, ...rect });
    try {
      render(<Reader />);
      const col = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
      col.scrollTop = 1000;
      run(col);
    } finally { Object.defineProperty(HTMLElement.prototype, 'offsetHeight', oh); Range.prototype.getBoundingClientRect = had; }
  };

  it('in a mark over many verses the one he tapped stays in sight, not the first (review of batch 51)', () => {
    room({ top: -900, bottom: 560 }, (col) => {   // the mark began screens above
      for (const n of [2, 3, 4]) verse(n).innerHTML = '<mark class="hl-mark" data-group-id="g">' + V[n - 1] + '</mark>';
      g.AnnotationStore.getByGroup = () => [2, 3, 4].map((n) => ({ key: KEY(n), ann: { start: 0, end: V[n - 1].length } }));
      verse(4).getBoundingClientRect = () => /** @type {any} */ ({ left: 40, top: 500, right: 300, bottom: 560, width: 260, height: 60 });
      tap(/** @type {Element} */ (verse(4).querySelector('mark')), { wait: 440 });
      expect(name()).toBe('John 3:2-4');
      expect(col.scrollTop).toBe(1292);   // as for that verse alone
    });
  });

  it('the next verse is taken while the page still comes to rest for the first; a touch that stops his own scroll leaves the one chosen', () => {
    room({ top: 500, bottom: 560 }, (col) => {
      const rolls = () => act(() => { col.dispatchEvent(new Event('scroll')); });
      tap(verse(2), { wait: 440 });
      expect(col.scrollTop).toBe(1292);
      rolls();   // the sheet's own move of it
      tap(verse(3), { wait: 440 });
      expect(name()).toBe('John 3:3');
      col.scrollTop = 400;
      rolls();
      tap(verse(4), { wait: 440 });
      expect(name()).toBe('John 3:3');
      expect(words().trim()).toBe(V[2]);
      act(() => { vi.advanceTimersByTime(1000); });
      tap(verse(4), { wait: 440 });
      expect(name()).toBe('John 3:4');
    });
  });

  it('in a window with room, a clicked verse that the foot cuts comes up whole', () => {
    const had = window.matchMedia;
    window.matchMedia = /** @type {any} */ ((/** @type {string} */ q) => ({ matches: q === ROOM }));
    try {
      for (const [bottom, moved] of [[window.innerHeight - 10, 0], [window.innerHeight + 30, 1]]) {
        const box = { top: bottom - 110, bottom };
        room(box, (col) => {
          verse(4).getBoundingClientRect = () => /** @type {any} */ ({ left: 40, right: 300, width: 260, height: 110, ...box });
          tap(verse(4), { wait: 1000, kind: 'mouse' });
          expect(name()).toBe('John 3:4');
          const by = col.scrollTop - 1000;
          expect(moved ? by >= 30 && by <= 110 : by === 0, 'moved by ' + by).toBe(true);
        });
        cleanup();
      }
    } finally { window.matchMedia = had; }
  });

  // 2026-12-27: the sheet stands by the whole mark, at the window's foot when that fills it, but was asked whether it stands
  // clear of the clicked verse alone: "yes, over it", and it lay on that verse (6 of 28 clicks at 1280x800 and near it).
  it('the same in a window with room, where the clicked verse alone would leave the sheet a place', () => {
    const had = window.matchMedia;
    window.matchMedia = /** @type {any} */ ((/** @type {string} */ q) => ({ matches: q === ROOM }));
    try {
      room({ top: 60, bottom: 700 }, (col) => {
        for (const n of [2, 3, 4]) verse(n).innerHTML = '<mark class="hl-mark" data-group-id="g">' + V[n - 1] + '</mark>';
        g.AnnotationStore.getByGroup = () => [2, 3, 4].map((n) => ({ key: KEY(n), ann: { start: 0, end: V[n - 1].length } }));
        verse(4).getBoundingClientRect = () => /** @type {any} */ ({ left: 40, top: 640, right: 300, bottom: 700, width: 260, height: 60 });
        tap(/** @type {Element} */ (verse(4).querySelector('mark')), { wait: 1000, kind: 'mouse' });
        expect(name()).toBe('John 3:2-4');
        expect(col.scrollTop).toBeGreaterThan(1400);   // the verse is over the sheet
      });
    } finally { window.matchMedia = had; }
  });

  it('two taps for full screen on another verse, the page moved for the first: it is at his line at once (review of batch 51)', () => {
    room({ top: 500, bottom: 560 }, (col) => {
      tap(verse(2), { wait: 440 });
      expect(col.scrollTop).toBe(1292);
      /** @type {any} */ (col).scrollTo = () => {};   // a glide the page laid out anew cuts short
      tap(verse(3), { wait: 0 });
      act(() => { document.dispatchEvent(new CustomEvent(FULLSCREEN_GESTURE_EVENT, { detail: { x: 50, y: 50 } })); });
      expect(sheet()).toBeNull();
      expect(col.scrollTop).toBe(1000);
    });
  });

  it('Tabs opened with a verse chosen: its sheet is gone and the page at his line before the picture is taken', () => {
    const oh = /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight'));
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList.contains('sel-toolbar') ? window.innerHeight - 300 : 0; } });
    const had = Range.prototype.getBoundingClientRect;
    Range.prototype.getBoundingClientRect = () => /** @type {any} */ ({ left: 40, top: 500, right: 300, bottom: 560, width: 260, height: 60 });
    try {
      render(<Reader />);
      const col = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
      col.scrollTop = 1000;
      tap(verse(2), { wait: 440 });
      expect(col.scrollTop).toBe(1292);
      act(() => { setTabsOpen(true); expect(col.scrollTop).toBe(1000); });
      expect(sheet()).toBeNull();
    } finally { act(() => setTabsOpen(false)); Object.defineProperty(HTMLElement.prototype, 'offsetHeight', oh); Range.prototype.getBoundingClientRect = had; }
  });

  it('words held, then a button of the page: they are let go, and the sheet does not rise over what it opened', () => {
    render(<><Reader /><button type="button">Open tabs</button></>);
    const text = /** @type {Text} */ (verse(3).firstChild);
    const r = document.createRange(); r.setStart(text, 0); r.setEnd(text, 5);
    act(() => { /** @type {Selection} */ (window.getSelection()).addRange(r); document.dispatchEvent(new Event('selectionchange')); vi.advanceTimersByTime(2000); });
    expect(document.querySelector('.sel-toolbar')).not.toBeNull();
    tap(/** @type {HTMLElement} */ (screen.getByRole('button', { name: 'Open tabs' })), { wait: 2000 });
    expect(words()).toBe('');
    expect(document.querySelector('.sel-toolbar')).toBeNull();
  });

  it.each([
    ['a footnote’s number', 'fn-ref', true], ['a note’s icon', 'hl-note-icon', true], ['a cite', 'inline-scrip-ref', true],
    ['a link’s icon', 'verse-link-icon', false],
  ])('a hold that began on %s keeps the word it chose when the finger lifts, other words chosen before it or none', (_what, cls, inBlock) => {
    const icon = <span className={cls} role="button" tabIndex={0} aria-label="It" />;
    render(<><Reader /><div className="screen-scroll"><span className="verse"><span data-hl-key="letter:a:1">Hold fast{inBlock ? icon : null}</span>{inBlock ? null : icon}</span></div></>);
    const text = /** @type {Text} */ (/** @type {Element} */ (document.querySelector('[data-hl-key="letter:a:1"]')).firstChild), it = screen.getByRole('button', { name: 'It' });
    for (const [from, to] of [[0, 4], [5, 9]]) {
      act(() => { pointer(it, 'pointerdown', 'touch'); vi.advanceTimersByTime(520); });
      const r = document.createRange(), s = /** @type {Selection} */ (window.getSelection());
      r.setStart(text, from); r.setEnd(text, to);
      act(() => { s.removeAllRanges(); s.addRange(r); it.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); vi.advanceTimersByTime(250); });
      act(() => { pointer(it, 'pointerup', 'touch'); vi.advanceTimersByTime(2000); });
      expect(words()).toBe('Hold fast'.slice(from, to));
      expect(sheet()).not.toBeNull();
    }
  });

  it('closed, the page does not go back from the verse the voice has gone on to', () => {
    const oh = /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight'));
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList.contains('sel-toolbar') ? window.innerHeight - 300 : 0; } });
    const had = Range.prototype.getBoundingClientRect, player = g.AudioPlayer, css = g.CSS;
    Range.prototype.getBoundingClientRect = () => /** @type {any} */ ({ left: 40, top: 500, right: 300, bottom: 560, width: 260, height: 60 });
    try {
      render(<Reader />);
      const col = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
      col.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 0, right: 390, bottom: 700, width: 390, height: 700 });
      /** The line read now stands at `at` in the text. */
      const reads = (/** @type {number} */ at) => {
        const line = { startContainer: verse(2).firstChild, getBoundingClientRect: () => ({ top: at - col.scrollTop, bottom: at + 40 - col.scrollTop }) };
        g.CSS = { ...css, highlights: new Map([['vot-reading', new Set([line])]]) };
        g.AudioPlayer = { getState: () => ({ status: 'playing' }) };
      };
      for (const [at, after] of [[1400, 1000], [1900, 1292]]) {   // in sight from his line too; only from here
        col.scrollTop = 1000;
        tap(verse(2), { wait: 440 });
        expect(col.scrollTop).toBe(1292);
        reads(at);
        fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Close' }));
        expect(col.scrollTop).toBe(after);
        act(() => { vi.advanceTimersByTime(1500); });
      }
    } finally { Object.defineProperty(HTMLElement.prototype, 'offsetHeight', oh); Range.prototype.getBoundingClientRect = had; g.AudioPlayer = player; g.CSS = css; }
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

  // 12-27: the sheet did not know of a first tap that was not its own, and rose over the full screen with the second.
  it.each([
    ['the voice has the first (it jumps there)', (/** @type {Element} */ page) => page.addEventListener('click', (e) => e.preventDefault(), { once: true })],
    ['the first stops a rolling page', (/** @type {Element} */ page) => page.dispatchEvent(new Event('scroll'))],
  ])('two taps are full screen, and choose nothing, when %s', (_, first) => {
    render(<Reader />);
    first(/** @type {Element} */ (document.querySelector('.screen-scroll')));
    tap(verse(2), { wait: 380 });
    act(() => { pointer(verse(2), 'pointerdown', 'touch'); document.dispatchEvent(new CustomEvent(FULLSCREEN_GESTURE_EVENT, { detail: { x: 50, y: 50 } })); });
    tap(verse(2));
    expect(sheet()).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    tap(verse(2));
    expect(name()).toBe('John 3:2');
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

  /* A mark whose words have left the letter is a dotted line where they stood (annotation-engine.jsx notHere). In the Bible a
     tap on one chooses the verse; a letter has no verse to choose, and the tap did nothing: the mark could not be reached. */
  it('a dotted line under a letter\u2019s words opens its mark; under a verse it is still the verse', () => {
    render(<Reader />);
    const dotted = (/** @type {Element} */ el, /** @type {string} */ id) => {
      const m = document.createElement('mark'); m.className = 'hl-mark hl-underline hl-green hl-approx'; m.setAttribute('data-group-id', id);
      m.textContent = el.textContent; el.textContent = ''; el.appendChild(m); return m;
    };
    tap(dotted(/** @type {Element} */ (document.querySelector('[data-hl-key="letter:one:0"]')), 'g-letter'));
    expect(window.__showAnnChip).toHaveBeenCalledTimes(1);
    expect(/** @type {any} */ (window.__showAnnChip).mock.calls[0].slice(2)).toEqual(['letter:one:0', 'g-letter']);
    act(() => { vi.advanceTimersByTime(1000); });
    tap(dotted(verse(2), 'g-verse'));
    expect(window.__showAnnChip, 'the verse, not the mark').toHaveBeenCalledTimes(1);
    expect(name()).toContain('John 3:2');
  });

  it('a question before Remove left unanswered goes with its sheet: the next one is not drawn with it (review of batch 51)', () => {
    g.HighlightStore.get = (/** @type {string} */ k) => (k === KEY(2) ? [{ start: 0, end: V[1].length - 1, groupId: 'g', kind: 'highlight', color: 'green' }] : []);
    render(<Reader />);
    /** The question takes the focus as it is drawn, and Safari then lets the chosen words go. */
    const asked = () => /** @type {any} */ (HTMLElement.prototype.focus).mock.contexts.filter((/** @type {Element} */ e) => e.textContent === 'Cancel').length;
    tap(verse(2));
    fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Remove highlight' }));
    expect(asked()).toBe(1);
    tap(/** @type {Element} */ (document.querySelector('.heading')));
    expect(sheet()).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    tap(verse(3));
    expect(name()).toBe('John 3:3');
    expect(asked()).toBe(1);
  });

  // 12-27: with a mouse the click was taken for one beside the words, its button being gone. Remove asked nothing, and its mark could not go.
  it('a button that goes with its own press leaves the sheet up: Remove asks, and the - keeps the one verse left', () => {
    g.HighlightStore.get = (/** @type {string} */ k) => (k === KEY(2) ? [{ start: 0, end: V[1].length - 1, groupId: 'g', kind: 'highlight', color: 'green' }] : []);
    /** As a browser sends it: React has drawn what the press did before the page hears of the click. */
    const click = (/** @type {string} */ n) => {
      document.body.addEventListener('click', () => flushSync(() => {}), { once: true });
      act(() => { within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: n }).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: 500, clientY: 500 })); });
      act(() => { vi.advanceTimersByTime(400); });
    };
    render(<Reader />);
    tap(verse(2), { kind: 'mouse', wait: 1000 });
    click('Remove highlight');
    expect(has('Yes, remove')).toBe(true);
    click('Cancel');
    expect(name()).toBe('John 3:2');
    click('Add the next verse');
    click('Leave out the last verse');
    expect(name()).toBe('John 3:2');
    expect(words()).toBe(V[1]);
  });

  it('the question before Remove stays when the same words are chosen again: Safari lets go of them as the focus goes to it', () => {
    g.HighlightStore.get = (/** @type {string} */ k) => (k === KEY(2) ? [{ start: 0, end: V[1].length - 1, groupId: 'g', kind: 'highlight', color: 'green' }] : []);
    render(<Reader />);
    tap(verse(2), { wait: 1000 });
    fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: 'Remove highlight' }));
    act(() => { document.dispatchEvent(new Event('selectionchange')); vi.advanceTimersByTime(600); });
    expect(has('Yes, remove')).toBe(true);
    tap(verse(3));
    expect(name()).toBe('John 3:3');
    expect(has('Yes, remove')).toBe(false);
  });

  it('a verse all in one color: its sheet has Remove, and the color it has is lit', () => {
    const ann = { start: 0, end: V[1].length - 1, groupId: 'g', kind: 'highlight', color: 'green' };   // as it is kept: without the full stop
    g.HighlightStore.get = (/** @type {string} */ k) => (k === KEY(2) ? [ann] : []);
    render(<Reader />);
    tap(verse(2));
    expect(has('Remove highlight')).toBe(true);
    expect(within(/** @type {HTMLElement} */ (sheet())).getByRole('radio', { name: 'green highlight' }).getAttribute('aria-checked')).toBe('true');
    tap(verse(3));
    expect(has('Remove highlight')).toBe(false);
  });

  it('a mark over several verses: its color and style are lit as over one, and go as a verse without it is taken in', () => {
    const lit = () => within(/** @type {HTMLElement} */ (sheet())).getAllByRole('radio', { checked: true }).map((e) => e.getAttribute('aria-label'));
    const press = (/** @type {string} */ n) => { act(() => { fireEvent.click(within(/** @type {HTMLElement} */ (sheet())).getByRole('button', { name: n })); }); act(() => { vi.advanceTimersByTime(400); }); };
    g.HighlightStore.get = (/** @type {string} */ k) => ([KEY(2), KEY(3)].includes(k) ? [{ start: 0, end: V[k === KEY(2) ? 1 : 2].length - 1, groupId: 'g', kind: 'underline', color: 'green' }] : []);
    render(<Reader />);
    tap(verse(2));
    expect(lit()).toEqual(['Underline', 'green underline']);
    press('Add the next verse');
    expect(name()).toBe('John 3:2-3');
    expect(lit()).toEqual(['Underline', 'green underline']);
    press('Add the next verse');
    expect(name()).toBe('John 3:2-4');
    expect(lit()).toEqual(['Underline']);
  });
});
