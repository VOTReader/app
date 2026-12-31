/* tap-guard (cp1 sweep) — the reading screens' tap-to-hide headings, title
   and summary are words AND controls. A double-click on a heading hid every
   heading with its first click and selected a word of the verse that slid up
   with its second; a drag over a heading's words hid them. The same second
   press opened a chapter where Genesis had stood. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { clickEndedSelection, guardDoubleTaps, tapToggle } from './tap-guard.js';

const origGetSelection = window.getSelection;
afterEach(() => {
  window.getSelection = origGetSelection;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

/** @param {Range | null} range */
function stubSelection(range) {
  window.getSelection = () => /** @type {any} */ ({
    isCollapsed: !range, rangeCount: range ? 1 : 0,
    getRangeAt: () => range, toString: () => (range ? range.toString() : ''),
  });
}
function heading() {
  const h = document.createElement('div');
  h.className = 'section-heading section-heading-tappable';
  h.textContent = 'Rivers of Living Water';
  document.body.appendChild(h);
  return h;
}

describe('clickEndedSelection', () => {
  it('a drag or double-click over the control\'s own words is selecting, not a tap', () => {
    const h = heading();
    const r = document.createRange();
    r.setStart(/** @type {any} */ (h.firstChild), 0);
    r.setEnd(/** @type {any} */ (h.firstChild), 6);
    stubSelection(r);
    expect(clickEndedSelection(h)).toBe(true);
  });

  it('a tap (nothing selected) or a selection somewhere else is a tap', () => {
    const h = heading();
    stubSelection(null);
    expect(clickEndedSelection(h)).toBe(false);
    const other = document.createElement('p');
    other.textContent = 'On the last day';
    document.body.appendChild(other);
    const r = document.createRange();
    r.selectNodeContents(other);
    stubSelection(r);
    expect(clickEndedSelection(h)).toBe(false);
  });
});

describe('tapToggle', () => {
  it('a tap acts; the end of a selection over the control does not', () => {
    const h = heading();
    const act = vi.fn();
    stubSelection(null);
    tapToggle(act)({ currentTarget: h });
    expect(act).toHaveBeenCalledTimes(1);
    const r = document.createRange();
    r.selectNodeContents(h);
    stubSelection(r);
    tapToggle(act)({ currentTarget: h });
    expect(act).toHaveBeenCalledTimes(1);
  });
});

describe('guardDoubleTaps', () => {
  /** @type {() => void} */ let off;
  /** @type {any} */ let there;   // what lies under the first press by now
  const acts = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    acts.mockClear();
    off = guardDoubleTaps();
    document.elementFromPoint = () => there;
  });
  afterEach(() => { off(); delete /** @type {any} */ (document).elementFromPoint; });

  const HEARD = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'];
  /** @param {string} html @returns {any} a control on the page, now under the finger */
  const put = (html) => {
    document.body.insertAdjacentHTML('beforeend', html);
    there = document.body.lastElementChild;
    HEARD.forEach((type) => there.addEventListener(type, (/** @type {any} */ e) => acts(type, e.currentTarget)));
    return there;
  };
  /** The browser says when the finger did it, however late the page is told. */
  const press = (/** @type {any} */ el, x = 100, y = 700, detail = 1, when = performance.now()) => HEARD.forEach((type) => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: type === 'click' ? detail : 0 });
    Object.defineProperty(e, 'timeStamp', { value: when });
    el.dispatchEvent(e);
  });
  const clicks = () => acts.mock.calls.filter(([type]) => type === 'click').length;

  it.each([
    ['another page\u2019s row', '<button class="book">Genesis</button>', '<button class="chapter">Genesis 2</button>'],
    ['the next of a list of the same kind', '<button class="row">Psalm 117</button>', '<button class="row">Psalm 118</button>'],
    ['the next of a list that has the same name', '<button class="row" data-place="r1">Pause John</button>', '<button class="row" data-place="r2">Pause John</button>'],
    ['the answer to its own question', '<button class="is-small" aria-label="Delete link">Delete</button>', '<button class="is-danger">Yes, delete</button>'],
    ['the words under a sheet that closed', '<button aria-label="yellow"></button>', '<p>For God so <mark>loved</mark> the world</p>'],
    ['the verse that slid up where a heading was', '<div role="heading">The New Birth</div>', '<p>There was a man of the Pharisees</p>'],
  ])('a second press on %s does nothing, from its first event on', (_what, was, now) => {
    const first = put(was);
    press(first);
    first.remove();
    const next = put(now);
    acts.mockClear();
    vi.advanceTimersByTime(180);
    press(next, 104, 690);
    expect(acts).not.toHaveBeenCalled();
  });

  it.each([
    ['the same button', '<button>+</button>', null],
    ['the bar\u2019s arrow, drawn anew', '<button class="arrow" aria-label="Next chapter"></button>', '<button class="arrow" aria-label="Next chapter"></button>'],
    ['Back, on the page behind', '<button class="pill" aria-label="Back to Psalm 3"></button>', '<button class="bar" aria-label="Back"></button>'],
  ])('%s may be pressed as fast as one likes', (_what, was, now) => {
    const first = put(was);
    press(first);
    const next = now ? put(now) : first;
    for (let i = 0; i < 3; i++) { vi.advanceTimersByTime(90); press(next); }
    expect(clicks()).toBe(4);
  });

  it('a button that deletes answers one question at a press, though the next one stands in its place', () => {
    const go = put('<button class="ui-btn is-danger">Continue</button>');
    press(go);
    vi.advanceTimersByTime(180);
    press(go);
    expect(clicks()).toBe(1);
    vi.advanceTimersByTime(421);
    press(go);
    expect(clicks()).toBe(2);
  });

  it('a card that slides away with its page is pressed once; a button that a growing sheet lifts, as often as it is hit', () => {
    const card = put('<button>Next chapter</button>');
    let left = 0, top = 640;
    card.getBoundingClientRect = () => /** @type {any} */ ({ left, top });
    press(card);
    top = 620; press(card);
    expect(clicks()).toBe(2);
    left = -40; press(card);
    expect(clicks()).toBe(2);
  });

  it('a press made while a slow phone still draws the page is no press on that page, however late it is told', () => {
    const first = put('<button>Read John 1</button>');
    press(first);
    first.remove();
    const listen = put('<button>Listen</button>'), made = performance.now() + 600;
    acts.mockClear();
    vi.setSystemTime(Date.now() + 900);   // no timer has run: the page is only now drawn
    press(listen, 100, 700, 1, made);
    expect(acts).not.toHaveBeenCalled();
    vi.advanceTimersByTime(421);
    press(listen);
    expect(clicks()).toBe(1);
  });

  it('a press elsewhere, later, by a key, or beside a button that still stands is its own', () => {
    const first = put('<button>Genesis</button>');
    press(first);
    vi.advanceTimersByTime(1);
    const next = put('<button>Genesis 2</button>');
    press(next, 100, 300);
    expect(clicks(), 'elsewhere').toBe(2);
    there = first; press(first);
    there = first; press(next, 110, 700);
    expect(clicks(), 'its neighbor').toBe(4);
    there = next; press(next, 100, 700, 0);
    expect(clicks(), 'a key').toBe(5);
    vi.advanceTimersByTime(422);
    there = null; press(next);
    expect(clicks(), 'later').toBe(6);
  });

  it('the finger that puts a menu away by its shade presses nothing on the page beneath, nor does its second tap', () => {
    const shade = put('<div class="rd-menu-scrim"></div>'), card = put('<button>The Bible</button>');
    shade.addEventListener('pointerdown', () => shade.remove());   // as MoreMenu and GearMenu do
    HEARD.forEach((type) => (type === 'pointerdown' ? shade : card).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 100, clientY: 700, detail: 1 })));
    expect(acts.mock.calls, 'the page heard the lift').toEqual([['pointerdown', shade]]);
    vi.advanceTimersByTime(180);
    press(card);
    expect(clicks(), 'its second tap').toBe(0);
    vi.advanceTimersByTime(422);
    press(card);
    expect(clicks(), 'the next tap is the page\u2019s').toBe(1);
  });

  it('the first press on the words and no control: the second is heard (two taps are full screen)', () => {
    const words = put('<p>In the beginning</p>');
    press(words);
    const sheet = put('<button>Highlight</button>');
    press(sheet);
    expect(clicks()).toBe(2);
  });
});
