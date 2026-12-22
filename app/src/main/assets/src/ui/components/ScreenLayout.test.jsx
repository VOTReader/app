/* ScreenLayout — scroll-lift click-suppression contract.
   ──────────────────────────────────────────────────────
   After a scroll (or a >300 ms hold) on the reading content, the next
   synthesized click is suppressed so a finger that lifts on a footnote /
   link / highlight doesn't accidentally activate it. The suppressor is a
   document-wide, capture-phase, one-shot click eater (it must out-race the
   renderer's element-level touchend handlers, which run before any bubble
   listener).

   It MUST only eat clicks landing INSIDE the scroll container. A deliberate
   tap on chrome OUTSIDE it — the Tabs button and every other .top-nav
   control — must pass through, even within the 300 ms window. This is the
   regression guard for the "Tabs button lights up gold but does nothing
   after scrolling" bug: the suppressor used to swallow the next click
   ANYWHERE, so a scroll-then-tap-Tabs (the natural read-then-switch gesture)
   had its click stopPropagation'd before React's onClick ever saw it.

   The handlers live in a mount-time useEffect closure attached to the scroll
   container + document, so they can only be exercised by rendering the
   component and dispatching real events. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { ScreenLayout } from './ScreenLayout.jsx';
import { OnStrip } from '../pager/test-utils.jsx';

beforeEach(() => {
  // `__scrollEl` is a bundle-level global (index.html `let`); the ref callback
  // assigns it by bare name. Pre-create the property so the strict-mode ESM
  // assignment resolves instead of throwing ReferenceError.
  /** @type {any} */ (globalThis).__scrollEl = null;
  // jsdom has no ResizeObserver; the scroll-notch effect constructs one.
  globalThis.ResizeObserver = globalThis.ResizeObserver
    || class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); });

function fireTouch(target, type, x, y) {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'touches', { value: [{ clientX: x, clientY: y }], configurable: true });
  target.dispatchEvent(ev);
}

/** A scroll gesture that lifts on the reading content → arms the one-shot. */
function armSuppressorByScroll(scrollEl) {
  fireTouch(scrollEl, 'touchstart', 100, 300);
  fireTouch(scrollEl, 'touchmove', 100, 278); // dy = 22 > 8 px and > dx → a scroll
  fireTouch(scrollEl, 'touchend', 100, 278);
}

function fireClick(target) {
  const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
  target.dispatchEvent(ev);
  return ev;
}

// ScreenLayout has no explicit props type (destructured params infer as
// all-required); cast to any so the test can omit the cosmetic props.
const SL = /** @type {any} */ (ScreenLayout);

function mount() {
  return render(
    <SL
      hideTabsBtn
      navChildren={<button data-testid="nav-btn" className="nav-home">nav</button>}
    >
      <button data-testid="content-btn">content</button>
    </SL>,
  );
}

describe('ScreenLayout scroll-lift click suppression', () => {
  it('suppresses the accidental click on reading content after a scroll', () => {
    const { container } = mount();
    const scrollEl = container.querySelector('.screen-scroll');
    const contentBtn = container.querySelector('[data-testid="content-btn"]');
    act(() => { armSuppressorByScroll(scrollEl); });
    const ev = fireClick(contentBtn);
    expect(ev.defaultPrevented).toBe(true); // in-content tap is eaten (intended)
  });

  it('does NOT suppress a deliberate tap on nav chrome after a scroll (Tabs-button bug)', () => {
    const { container } = mount();
    const scrollEl = container.querySelector('.screen-scroll');
    const navBtn = container.querySelector('[data-testid="nav-btn"]');
    act(() => { armSuppressorByScroll(scrollEl); });
    const ev = fireClick(navBtn);
    expect(ev.defaultPrevented).toBe(false); // out-of-scroll chrome tap passes through
  });

  it('leaves clicks alone entirely when there was no preceding scroll', () => {
    const { container } = mount();
    const contentBtn = container.querySelector('[data-testid="content-btn"]');
    const ev = fireClick(contentBtn); // no arm step
    expect(ev.defaultPrevented).toBe(false);
  });
});

describe('ScreenLayout touchend propagation vs the pager (horizontal-swipe settle)', () => {
  // The capture-phase suppressor lives on .screen-scroll; the pager's end once
  // listened in the bubble phase on the same element (it is on the document's
  // capture phase now). If the suppressor stopPropagation's the touchend, a
  // listener further in never hears it: then the pager never settled → the page froze
  // mid-swipe ("holds part-way", worst on Matthew where dense study-note buttons
  // make almost every swipe start on an interactive target). A horizontal swipe
  // must therefore pass its touchend through; a vertical scroll-lift must still
  // be suppressed. Drive performance.now() so the >300ms "tooLong" branch (the
  // one that bit) is exercised deterministically.
  function withClock(fn) {
    const real = performance.now;
    let t = 1000;
    /** @type {any} */ (performance).now = () => t;
    try { return fn((next) => { t = next; }); }
    finally { /** @type {any} */ (performance).now = real; }
  }

  it('does NOT stop a horizontal swipe touchend on an interactive target (the "holds part-way" fix)', () => {
    const { container } = mount();
    const scrollEl = container.querySelector('.screen-scroll');
    const contentBtn = container.querySelector('[data-testid="content-btn"]'); // a <button> ∈ INTERACTIVE_SEL
    let pagerEndReached = false;
    scrollEl.addEventListener('touchend', () => { pagerEndReached = true; }); // models the pager's bubble end()
    withClock((setT) => {
      act(() => {
        fireTouch(contentBtn, 'touchstart', 200, 300);
        fireTouch(contentBtn, 'touchmove', 100, 296); // dx 100 ≫ dy 4 → horizontal lock
        setT(1400);                                    // 400ms later → tooLong branch
        fireTouch(contentBtn, 'touchend', 100, 296);
      });
    });
    expect(pagerEndReached).toBe(true); // touchend reached .screen-scroll → pager can settle
  });

  it('still stops a vertical scroll-lift touchend on an interactive target (suppression intact)', () => {
    const { container } = mount();
    const scrollEl = container.querySelector('.screen-scroll');
    const contentBtn = container.querySelector('[data-testid="content-btn"]');
    let bubbleReached = false;
    scrollEl.addEventListener('touchend', () => { bubbleReached = true; });
    withClock((setT) => {
      act(() => {
        fireTouch(contentBtn, 'touchstart', 100, 300);
        fireTouch(contentBtn, 'touchmove', 100, 278); // dy 22 > dx → vertical scroll lock
        setT(1400);
        fireTouch(contentBtn, 'touchend', 100, 278);
      });
    });
    expect(bubbleReached).toBe(false); // suppressor stopPropagation'd it (intended)
  });
});

describe('ScreenLayout scroll-target registration (trackScroll)', () => {
  it('registers its container as the global __scrollEl by default (a real screen)', () => {
    const { container } = render(<SL hideTabsBtn navChildren={null}>x</SL>);
    expect(/** @type {any} */ (globalThis).__scrollEl).toBe(container.querySelector('.screen-scroll'));
  });

  it('does NOT hijack __scrollEl when trackScroll is false (an overlay)', () => {
    // Simulate a real reading screen already being the scroll target.
    const reading = document.createElement('div');
    /** @type {any} */ (globalThis).__scrollEl = reading;
    render(<SL hideTabsBtn trackScroll={false} navChildren={null}>x</SL>);
    expect(/** @type {any} */ (globalThis).__scrollEl).toBe(reading); // overlay left it alone
  });

  it('does NOT null __scrollEl when a trackScroll=false overlay unmounts (the recording-death fix)', () => {
    // The bug: the Tabs overview (its own ScreenLayout) nulled __scrollEl on
    // close, killing scroll recording on the screen underneath until the next
    // nav. With trackScroll={false}, opening AND closing it leave __scrollEl —
    // the reading container — fully intact.
    const reading = document.createElement('div');
    /** @type {any} */ (globalThis).__scrollEl = reading;
    const { unmount } = render(<SL hideTabsBtn trackScroll={false} navChildren={null}>x</SL>);
    expect(/** @type {any} */ (globalThis).__scrollEl).toBe(reading);
    unmount();
    expect(/** @type {any} */ (globalThis).__scrollEl).toBe(reading); // still intact after close
  });
});

describe('ScreenLayout on a reading page (ui/pager/ReaderPager.jsx)', () => {
  const bar = <button data-testid="own-bar">bar</button>;
  const page = (/** @type {boolean} */ active, /** @type {any} */ frame = undefined) => <OnStrip active={active} frame={frame}><SL navChildren={bar}><p>body</p></SL></OnStrip>;

  it('draws its column only, and hands its bar to the reader, which stands still while the pages turn', () => {
    const frame = vi.fn();
    const { container } = render(page(true, frame));
    expect(container.querySelector('.screen-scroll').textContent).toBe('body');
    expect(container.querySelector('.top-nav')).toBeNull();
    expect(frame).toHaveBeenLastCalledWith(expect.objectContaining({ navChildren: bar }));
  });

  it('beside the page being read it leaves the scroll target alone; read, the same column takes it', () => {
    const reading = document.createElement('div');
    /** @type {any} */ (globalThis).__scrollEl = reading;
    const { container, rerender } = render(page(false));
    const col = container.querySelector('.screen-scroll');
    expect(/** @type {any} */ (globalThis).__scrollEl).toBe(reading);
    rerender(page(true));
    expect(container.querySelector('.screen-scroll'), 'the same node').toBe(col);
    expect(/** @type {any} */ (globalThis).__scrollEl).toBe(col);
  });

  it('its line under the bar is there before it slides in, when the page stands scrolled', () => {
    const put = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    Object.defineProperty(Element.prototype, 'scrollTop', { configurable: true, get: () => 300, set() {} });
    try { expect(render(page(false)).container.querySelector('.page-edge').className).toBe('page-edge is-scrolled'); } finally { Object.defineProperty(Element.prototype, 'scrollTop', /** @type {any} */ (put)); }
  });
});

/* The three tab roots (the layout pass, 2026-11-10): no resume dot and no ⋯ menu; navEnd (the gear) after Tabs. */
describe('ScreenLayout — a tab root', () => {
  it('draws navEnd in the ⋯ menu’s place and marks the bar a root bar', () => {
    const { container } = render(
      <SL root hideTabsBtn navChildren={<h1 className="root-title">Library</h1>} navEnd={<button data-testid="gear">gear</button>}>
        <p>page</p>
      </SL>,
    );
    const nav = container.querySelector('.top-nav');
    expect(nav.className).toBe('top-nav top-nav-root');
    expect(nav.lastElementChild.getAttribute('data-testid')).toBe('gear');
    expect(container.querySelector('.nav-more-btn, .reading-dot-nav')).toBeNull();
  });
});
