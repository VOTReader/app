/* A hold in a letter gave words without handles one time in five (Chrome 133 on a phone, 12-24): Chrome found no word right
   of the middle of a word's last letter, between two lines, nor on a footnote number's wide tap area, and the word the page
   then chose itself has no handles. hold-aim.js brings the word under the finger before Chrome looks.
   jsdom does no layout, so the page is drawn by hand: letters 10 px wide, lines 20 high and 10 apart. The hold itself, in a
   real Chrome, is in tools/e2e-select.mjs. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { startHoldAim, AIM_MS } from './hold-aim.js';
import { wordHeld } from './verse-tap.js';

const WORDS = 'Hear the word';
const g = /** @type {any} */ (window), d = /** @type {any} */ (document);
/** @type {HTMLElement} */ let p;
/** @type {HTMLElement} */ let col;
/** @type {() => void} */ let stop;
const rects = Range.prototype.getClientRects;
const box = (/** @type {number} */ left, /** @type {number} */ top, /** @type {number} */ right, /** @type {number} */ bottom) => /** @type {any} */ ({ left, top, right, bottom, width: right - left, height: bottom - top });

/** Draw one paragraph, 300 wide; the finger's place in it is \`at\`, a place between two letters, as Chrome finds it. */
function page(html = WORDS, at = 0, node = () => p.firstChild) {
  document.body.innerHTML = `<div class="screen-scroll"><p data-hl-key="letter:one:0" style="line-height:30px">${html}</p></div>`;
  col = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
  p = /** @type {HTMLElement} */ (document.querySelector('p'));
  p.getBoundingClientRect = () => box(10, 5, 310, 35);
  d.caretPositionFromPoint = () => ({ offsetNode: node(), offset: at });
}
const touch = (/** @type {string} */ type, /** @type {number} */ x, /** @type {number} */ y, n = 1) => {
  const e = new Event(type, { bubbles: true });
  Object.defineProperty(e, 'touches', { value: Array.from({ length: n }, () => ({ clientX: x, clientY: y })) });
  (d.elementFromPoint(x, y) || p).dispatchEvent(e);
};
const rest = (/** @type {number} */ x, y = 20) => { touch('touchstart', x, y); vi.advanceTimersByTime(AIM_MS); };
const aimed = () => !!document.getElementById('hold-aim');
const clean = () => { expect(aimed()).toBe(false); expect(p.style.transform).toBe(''); expect(p.style.filter).toBe(''); };

beforeEach(() => {
  vi.useFakeTimers();
  Range.prototype.getClientRects = function () {
    const i = this.startOffset, one = this.startContainer.nodeType === 3 && this.endOffset - i === 1;
    return /** @type {any} */ ([one ? box(10 + 10 * i, 10, 20 + 10 * i, 30) : box(10, 10, 10 + 10 * WORDS.length, 30)]);
  };
  page();
  d.elementFromPoint = () => p;
  stop = startHoldAim();
});
afterEach(() => {
  stop();
  Range.prototype.getClientRects = rects;
  delete d.caretPositionFromPoint; delete d.elementFromPoint;
  document.body.innerHTML = '';
  delete g.CSS;
  vi.useRealTimers();
});

describe('wordHeld: the word a finger means, and whether Chrome finds it there', () => {
  it('in a word: itself, as it is', () => {
    page(WORDS, 6);   // before the h of "the"
    expect(wordHeld(p, 72, 20)).toMatchObject({ aim: null });
  });
  it('right of the middle of its last letter: that letter\'s left half', () => {
    page(WORDS, 8);   // behind "the"
    const held = wordHeld(p, 88, 20);
    expect(String(held && held.range)).toBe('the');
    expect(held && held.aim).toEqual({ x: 82.5, y: 20 });
  });
  it('between two lines: the word on the nearer one', () => {
    page(WORDS, 6);
    const held = wordHeld(p, 72, 34);
    expect(String(held && held.range)).toBe('the');
    expect(held && held.aim && held.aim.y).toBe(20);
  });
  it('in the blank beside a line: its last word', () => {
    page(WORDS + '.', 14);   // behind the stop, where Chrome finds the stop alone, or nothing
    const held = wordHeld(p, 290, 20);
    expect(String(held && held.range)).toBe('word');
    expect(held && held.aim).toEqual({ x: 132.5, y: 20 });
    expect(wordHeld(p, 290, 60)).toBeNull();   // under the paragraph
  });
  it('none on a link, nor on a page beside', () => {
    page('<a href="#x">Hear</a> the word', 4, () => /** @type {any} */ (p.querySelector('a')).firstChild);
    expect(wordHeld(p.querySelector('a'), 48, 20)).toBeNull();
    page(WORDS, 8);
    col.setAttribute('inert', '');
    expect(wordHeld(p, 88, 20)).toBeNull();
  });
});

describe('a finger that rests where Chrome finds no word', () => {
  it('gets the word under it, and what is drawn stays where it was: the two moves are each other\'s opposite', () => {
    page(WORDS, 8);
    rest(88.5);
    const [, x, y] = /** @type {RegExpExecArray} */ (/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(p.style.transform));
    const by = /** @type {Element} */ (document.querySelector('#hold-aim feOffset'));
    expect(Number(x)).toBe(6);                       // 88.5 is over what stood at 82.5
    expect(Number(by.getAttribute('dx'))).toBe(-6);
    expect(Number(y) + Number(by.getAttribute('dy'))).toBe(0);
    expect(p.style.filter).toContain('#hold-aim');
  });

  it.each([['Chrome\'s menu comes', 'contextmenu'], ['the finger lifts', 'touchend'], ['Chrome takes the touch', 'touchcancel'], ['the page scrolls', 'scroll']])('all is as before when %s', (_n, type) => {
    page(WORDS, 8);
    rest(88);
    expect(aimed()).toBe(true);
    col.dispatchEvent(new Event(type, { bubbles: true }));
    clean();
  });

  it('or when it goes on its way; a hair is no way', () => {
    page(WORDS, 8);
    rest(88);
    touch('touchmove', 91, 22);
    expect(aimed()).toBe(true);
    touch('touchmove', 88, 40);
    clean();
  });

  it('a tap, a swipe, two fingers and a word Chrome finds are left alone', () => {
    page(WORDS, 8);
    touch('touchstart', 88, 20); vi.advanceTimersByTime(AIM_MS - 30); touch('touchend', 88, 20, 0); vi.advanceTimersByTime(500);
    clean();
    touch('touchstart', 88, 20); touch('touchmove', 60, 20); vi.advanceTimersByTime(500);
    clean();
    touch('touchstart', 88, 20, 2); vi.advanceTimersByTime(500);
    clean();
    page(WORDS, 6);
    rest(72);
    clean();
  });

  it('a block that moves or is filtered already is left as it is', () => {
    page(WORDS, 8);
    p.style.transform = 'scale(2)';
    rest(88);
    expect(aimed()).toBe(false);
    expect(p.style.transform).toBe('scale(2)');
  });
});

it('beside a footnote\'s number the finger goes through its wide tap area to the words, for as long as it rests', () => {
  page('Hear<span class="fn-ref" role="button">1<i class="fn-tap"></i></span> the word', 2);
  const num = /** @type {HTMLElement} */ (p.querySelector('.fn-ref'));
  d.elementFromPoint = () => num.querySelector('.fn-tap');
  rest(32);
  expect(num.style.pointerEvents).toBe('none');
  expect(aimed()).toBe(false);            // the word is under it as it is
  touch('touchend', 32, 20, 0);
  expect(num.style.pointerEvents).toBe('');   // before the click: a slow tap still opens the note
});

it('an iPhone finds the word by itself', () => {
  stop();
  g.CSS = { supports: (/** @type {string} */ k) => k === '-webkit-touch-callout' };
  stop = startHoldAim();
  page(WORDS, 8);
  rest(88);
  clean();
});
