// @ts-nocheck — IntersectionObserver stubbed per test (jsdom has none)
/* MiniTitleBand — the band itself (search200 UX B10, item 1): what it watches, when it
   shows, and what it covers (a jump to a paragraph clears it as it clears the "Back to" row). */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { MiniTitleBand, stickyCover } from './MiniTitleBand.jsx';

class FakeIO {
  constructor(cb, opts) { this.cb = cb; this.opts = opts; this.els = []; FakeIO.all.push(this); }
  observe(el) { this.els.push(el); }
  disconnect() { this.disconnected = true; }
  fire(entry) { this.cb([{ target: this.els[0], rootBounds: { top: 100 }, ...entry }]); }
}
FakeIO.all = [];

function Page({ hint = false, title = 'Abide', pageKey = 'a' }) {
  const heroRef = React.useRef(null);
  const band = <MiniTitleBand heroRef={heroRef} eyebrow="Volume Three · Letter 17" title={title} pageKey={pageKey} />;
  return (
    <div className="screen-scroll">
      {hint ? <div className="back-hint-row">{band}</div> : <div className="mini-title-anchor">{band}</div>}
      <header className="hero" ref={heroRef}><h1>{title}</h1></header>
      <p className="para">text</p>
    </div>
  );
}
const band = () => document.querySelector('.mini-title');

beforeEach(() => { FakeIO.all = []; globalThis.IntersectionObserver = FakeIO; });
afterEach(() => { cleanup(); delete globalThis.IntersectionObserver; });

describe('MiniTitleBand', () => {
  it('shows only when the hero has gone ABOVE the column top, not below it', () => {
    render(<Page />);
    const io = FakeIO.all[0];
    expect(io.opts.rootMargin).toBe('-1px 0px 0px 0px');
    act(() => io.fire({ isIntersecting: false, boundingClientRect: { top: 900, bottom: 1100 } }));
    expect(band().classList.contains('shown')).toBe(false);
    act(() => io.fire({ isIntersecting: false, boundingClientRect: { top: -150, bottom: 60 } }));
    expect(band().classList.contains('shown')).toBe(true);
    act(() => io.fire({ isIntersecting: true, boundingClientRect: { top: 0, bottom: 200 } }));
    expect(band().classList.contains('shown')).toBe(false);
  });

  it('shows once the rest of the hero would sit behind it: its line is the band bottom edge, under the "Back to" row', () => {
    // A search landing left the hero's last 10px showing under the "Back to" row, and so no
    // name on screen: the band shows once what is left of the hero fits behind it.
    const real = HTMLElement.prototype.getBoundingClientRect;
    const H = { 'mini-title': 48, 'back-hint-row': 45 };
    HTMLElement.prototype.getBoundingClientRect = function () {
      const h = H[String(this.className).split(' ')[0]] || 0;
      return { top: 0, bottom: h, height: h, left: 0, right: 0, width: 0, x: 0, y: 0 };
    };
    try {
      render(<Page />);
      expect(FakeIO.all[0].opts.rootMargin).toBe('-49px 0px 0px 0px');
      cleanup();
      render(<Page hint />);
      expect(FakeIO.all[1].opts.rootMargin).toBe('-94px 0px 0px 0px');
    } finally {
      HTMLElement.prototype.getBoundingClientRect = real;
    }
  });

  it('steps aside while the page is read down, and comes back on a landing or a move back up', () => {
    render(<Page />);
    const col = document.querySelector('.screen-scroll');
    Object.defineProperty(col, 'clientHeight', { value: 600 });
    const to = (y) => act(() => { col.scrollTop = y; col.dispatchEvent(new Event('scroll')); });
    const isShown = () => band().classList.contains('shown');
    act(() => FakeIO.all[0].fire({ isIntersecting: false, boundingClientRect: { top: -150, bottom: 60 } }));
    expect(isShown()).toBe(true);
    to(5);                                  // a resting finger's drift
    expect(isShown()).toBe(true);
    to(60);
    expect(isShown()).toBe(false);
    to(900);
    to(750);                                // a few lines read again are still reading
    expect(isShown()).toBe(false);
    to(690);                                // a third of the screen, in two moves
    expect(isShown()).toBe(true);
    to(1000);
    expect(isShown()).toBe(false);
    // a restorer puts the column at a place: the page names itself again (its hero read as gone)
    const hero = document.querySelector('.hero');
    hero.getBoundingClientRect = () => ({ top: -400, bottom: -200, height: 200 });
    act(() => { col.scrollTop = 4000; col.dispatchEvent(new Event('vot:placed')); });
    expect(isShown()).toBe(true);
    act(() => { col.dispatchEvent(new Event('scroll')); });   // the scroll event of that same write
    expect(isShown()).toBe(true);
  });

  it('comes back for a reader who goes back in short drags, whose finger slips the other way as it lifts', () => {
    render(<Page />);
    const col = document.querySelector('.screen-scroll');
    Object.defineProperty(col, 'clientHeight', { value: 600 });
    const to = (y) => act(() => { col.scrollTop = y; col.dispatchEvent(new Event('scroll')); });
    const isShown = () => band().classList.contains('shown');
    act(() => FakeIO.all[0].fire({ isIntersecting: false, boundingClientRect: { top: -150, bottom: 60 } }));
    to(3000);
    expect(isShown()).toBe(false);
    to(2880); to(2883);
    expect(isShown()).toBe(false);
    to(2760); to(2763);
    expect(isShown()).toBe(true);
    // Small looks back while he reads on are no way back, however many.
    let y = 3400;
    to(y);
    for (let i = 0; i < 10; i++) { to(y -= 80); expect(isShown()).toBe(false); to(y += 200); }
    expect(isShown()).toBe(false);
  });

  it('names the page after the app\'s own way to a landing, smooth or at once, until the reader reads on', () => {
    vi.useFakeTimers();
    try {
      render(<Page />);
      const col = document.querySelector('.screen-scroll');
      const to = (y) => act(() => { col.scrollTop = y; col.dispatchEvent(new Event('scroll')); });
      const isShown = () => band().classList.contains('shown');
      act(() => { col.dispatchEvent(new Event('vot:landing')); });
      to(300); to(900);                      // a smooth scroll, frame by frame
      act(() => FakeIO.all[0].fire({ isIntersecting: false, boundingClientRect: { top: -900, bottom: -700 } }));
      to(1500); to(1833);
      expect(isShown()).toBe(true);
      act(() => { vi.advanceTimersByTime(400); });
      expect(isShown()).toBe(true);
      to(1900);                              // the reader reads on
      expect(isShown()).toBe(false);
      act(() => { col.dispatchEvent(new Event('vot:landing')); });   // the next hit, in the same page
      to(2600);
      expect(isShown()).toBe(true);
      act(() => { col.dispatchEvent(new Event('touchstart')); });    // a finger before it stood still
      to(2660);
      expect(isShown()).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it('stays when the page is moved by what loads in above the text, not by the reader', () => {
    render(<Page />);
    const col = document.querySelector('.screen-scroll');
    let tall = 3496;
    Object.defineProperty(col, 'scrollHeight', { configurable: true, get: () => tall });
    const to = (y) => act(() => { col.scrollTop = y; col.dispatchEvent(new Event('scroll')); });
    act(() => { col.scrollTop = 1542; col.dispatchEvent(new Event('vot:placed')); });
    act(() => FakeIO.all[0].fire({ isIntersecting: false, boundingClientRect: { top: -900, bottom: -700 } }));
    tall = 3548; to(1594);                  // the song pill came in: 52px more above, and the browser moved along
    expect(band().classList.contains('shown')).toBe(true);
    to(1620);                               // the reader reads on
    expect(band().classList.contains('shown')).toBe(false);
  });

  it('lets go of its observer when the page goes, and starts again for the next page', () => {
    const { rerender, unmount } = render(<Page />);
    const first = FakeIO.all[0];
    act(() => first.fire({ isIntersecting: false, boundingClientRect: { top: -150, bottom: 60 } }));
    rerender(<Page title="Next" pageKey="b" />);
    expect(first.disconnected).toBe(true);
    expect(band().classList.contains('shown')).toBe(false);
    unmount();
    expect(FakeIO.all[1].disconnected).toBe(true);
  });

  it('draws the band, hidden, where there is no IntersectionObserver', () => {
    delete globalThis.IntersectionObserver;
    expect(() => render(<Page />)).not.toThrow();
    expect(band().classList.contains('shown')).toBe(false);
  });

  it('stickyCover: what sits over the column top, the "Back to" row and the band together', () => {
    const rect = (h) => () => ({ top: 0, bottom: h, height: h, left: 0, right: 0, width: 0 });
    render(<Page hint />);
    document.querySelector('.back-hint-row').getBoundingClientRect = rect(45);
    band().getBoundingClientRect = rect(44);
    expect(stickyCover(document.querySelector('.para'))).toBe(89);
    cleanup();
    render(<Page />);
    band().getBoundingClientRect = rect(44);
    expect(stickyCover(document.querySelector('.para'))).toBe(44);
  });
});
