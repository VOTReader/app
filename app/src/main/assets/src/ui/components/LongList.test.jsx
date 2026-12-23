// @ts-nocheck — a small layout stands in for jsdom's empty boxes
/* fast lane, 12-22: a Library list of 4,000 rows opened after 10 s on a slow phone, every row drawn before the first was
   shown. The rows near the screen are drawn, the others keep their room, and a place put back finds its rows. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LongList, PLENTY } from './LongList.jsx';
import { announcePlaced } from '../../utils/scroll-place.js';

const VIEW = 800;
let rowHigh, realRect, name = 0;
/** Rows stacked under a column that begins at the top of the screen, moved by its scrollTop. */
function top(el) {
  const sc = el.closest('.screen-scroll'); if (el === sc) return 0;
  let y = -sc.scrollTop;
  const flat = [...sc.children].flatMap((c) => (c.classList.contains('the-list') ? [...c.children] : [c]));
  for (const e of flat) { if (e === el) return y; if (el.contains(e)) return y; y += high(e); }
  return y;
}
const high = (e) => (e.hasAttribute('data-row') ? rowHigh(Number(e.dataset.row)) : parseFloat(e.style.height) || 0);

beforeEach(() => {
  rowHigh = () => 100; name++;
  globalThis.ReactDOM = ReactDOM;
  realRect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    if (!this.closest('.screen-scroll')) return realRect.call(this);
    const t = top(this), h = this.hasAttribute('data-row') || this.style.height ? high(this) : 0;
    return { top: t, bottom: t + h, height: h, left: 0, right: 400, width: 400, x: 0, y: t };
  };
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return this.classList.contains('screen-scroll') ? VIEW : 0; } });
});
afterEach(() => { cleanup(); Element.prototype.getBoundingClientRect = realRect; delete HTMLElement.prototype.clientHeight; delete globalThis.ReactDOM; });

const items = (n) => Array.from({ length: n }, (_, i) => ({ id: i }));
const Page = ({ list, on }) => (
  <div className="screen-scroll">
    <LongList name={'list-' + (on || name)} items={list} keyOf={(x) => x.id} list={(rows) => <div className="the-list">{rows}</div>}
      row={(x) => <div key={x.id} data-row={x.id}>{x.id}</div>} />
  </div>
);
const rows = () => [...document.querySelectorAll('[data-row]')].map((e) => Number(e.dataset.row));
const column = () => document.querySelector('.screen-scroll');
const length = () => [...column().children].reduce((a, e) => a + (e.classList.contains('the-list') ? [...e.children].reduce((b, r) => b + high(r), 0) : high(e)), 0);
/** The rows on the screen now. */
const seen = () => rows().filter((i) => { const b = document.querySelector('[data-row="' + i + '"]').getBoundingClientRect(); return b.bottom > 0 && b.top < VIEW; });

describe('LongList', () => {
  it('a list of up to ' + PLENTY + ' rows is drawn whole, with nothing around it', () => {
    render(<Page list={items(PLENTY)} />);
    expect(rows()).toHaveLength(PLENTY);
    expect(column().children).toHaveLength(1);
  });
  it('of 4,000 rows only those near the screen are drawn, and the page is as long as all of them', () => {
    render(<Page list={items(4000)} />);
    expect(rows().length).toBeLessThan(60);
    expect(rows()[0]).toBe(0);
    expect(length()).toBe(400000);
  });
  it('a place put back far down has its rows in the same frame, and so does a scroll', () => {
    render(<Page list={items(4000)} />);
    act(() => { column().scrollTop = 250000; announcePlaced(column()); });
    expect(seen()).toEqual([2500, 2501, 2502, 2503, 2504, 2505, 2506, 2507]);
    act(() => { column().scrollTop = 251000; column().dispatchEvent(new Event('scroll')); });
    expect(seen()[0]).toBe(2510);
    expect(rows().length).toBeLessThan(60);
    expect(length()).toBe(400000);
  });
  it('the last row is reached', () => {
    render(<Page list={items(4000)} />);
    act(() => { column().scrollTop = 400000 - VIEW; announcePlaced(column()); });
    expect(seen()).toEqual([3992, 3993, 3994, 3995, 3996, 3997, 3998, 3999]);
  });
  it('rows of other heights: left and come back to, the same row stands at the same place', () => {
    rowHigh = (i) => 60 + (i * 37) % 90;
    const first = render(<Page list={items(1000)} on="kept" />);
    for (let y = 0; y < 30000; y += 700) act(() => { column().scrollTop = y; column().dispatchEvent(new Event('scroll')); });
    const at = seen()[0], y = column().scrollTop, was = document.querySelector('[data-row="' + at + '"]').getBoundingClientRect().top;
    first.unmount();
    render(<Page list={items(1000)} on="kept" />);
    act(() => { column().scrollTop = y; announcePlaced(column()); });
    expect(seen()[0]).toBe(at);
    expect(document.querySelector('[data-row="' + at + '"]').getBoundingClientRect().top).toBe(was);
  });
  it('a larger text size: the heights from before are let go', () => {
    const first = render(<Page list={items(1000)} on="size" />);
    first.unmount(); rowHigh = () => 150;
    render(<Page list={items(1000)} on="size" />);
    expect(length()).toBe(150000);
  });
  it('in a Safari without scroll anchoring the row looked at stays where it is as rows never seen come in above it', () => {
    vi.useFakeTimers();
    globalThis.CSS = { supports: () => false };
    try {
      rowHigh = (i) => (i < 40 ? 60 : 60 + (i * 37) % 190);     // the first ones are lower than most: the guess is short
      render(<Page list={items(1000)} />);
      const sc = column(), at = (i) => document.querySelector('[data-row="' + i + '"]').getBoundingClientRect().top;
      act(() => { sc.scrollTop = 30000; announcePlaced(sc); });
      const step = (by) => {
        const row = seen()[1], was = at(row);
        act(() => { sc.scrollTop += by; sc.dispatchEvent(new Event('scroll')); });
        expect(Math.abs(at(row) - (was - by))).toBeLessThan(0.01);
      };
      for (let i = 0; i < 60; i++) step(-120);
      // at rest: the room above is what its rows take, and nothing on the screen has moved
      const row = seen()[0], was = at(row), y = sc.scrollTop;
      sc.dispatchEvent(Object.assign(new Event('touchstart'), { touches: [{}] }));
      act(() => { vi.advanceTimersByTime(400); });
      expect(sc.scrollTop).toBe(y);                               // not under a finger
      sc.dispatchEvent(Object.assign(new Event('touchend'), { touches: [] }));
      act(() => { vi.advanceTimersByTime(400); });
      expect(sc.scrollTop).not.toBe(y);
      expect(Math.abs(at(row) - was)).toBeLessThan(0.01);
      // and the first row is reached, with nothing above it
      for (let i = 0; i < 400 && sc.scrollTop > 0; i++) act(() => { sc.scrollTop = Math.max(0, sc.scrollTop - 400); sc.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(200); });
      expect([seen()[0], at(0)]).toEqual([0, 0]);
    } finally { delete globalThis.CSS; vi.useRealTimers(); }
  });
  it('a shorter list (a search) shows its own rows', () => {
    const { rerender } = render(<Page list={items(4000)} />);
    act(() => { column().scrollTop = 250000; announcePlaced(column()); });
    column().scrollTop = 0;
    rerender(<Page list={items(4000).slice(3000, 3200)} />);
    expect(seen()[0]).toBe(3000);
    rerender(<Page list={items(3)} />);
    expect(rows()).toEqual([0, 1, 2]);
  });
});
