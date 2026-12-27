// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* GardenView tests — the page turn + the durable page memory.
   ──────────────────────────────────────
   The turn itself is the reading pages' engine (ui/pager/pager.test.js); here it is
   pinned that the Garden's strip hands it the right pictures. The GardenPosStore heal/record wiring is pinned at the component level
   with the ~8 free globals stubbed — that's the behavior that closes
   the owner's "lost my place overnight" report, so it gets real
   render coverage, not just a unit.
*/

import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent, screen } from '@testing-library/react';
import { computeAccessibleName } from 'dom-accessibility-api';
import { GardenView } from './GardenView.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';
import { COL_BY_KEY } from '../../data/scripture-resolution.js';
import { buildScreenRoutes } from '../screen-routes.jsx';

const GLOBALS = [
  'PlatformBridge', 'gardenTierLimits', 'gardenIsCached', 'gardenPreload',
  'gardenCrawled', 'gardenCacheKey', 'gardenUrl', 'GARDEN_TOTAL', 'GardenPosStore',
  'gardenImageCache',
];

function setupGardenGlobals(posStore) {
  globalThis.PlatformBridge = { setImmersiveMode: () => {}, getNetworkInfo: () => ({ metered: false, slow: false }) };
  globalThis.gardenTierLimits = () => ({ ahead: 0, lru: 5 });
  globalThis.gardenIsCached = () => true;
  globalThis.gardenPreload = () => {};
  globalThis.gardenCrawled = new Set();
  globalThis.gardenImageCache = {};
  globalThis.gardenCacheKey = (p, t) => `${t}:${p}`;
  globalThis.gardenUrl = (p) => `https://example.test/${p}.jpg`;
  globalThis.GARDEN_TOTAL = 209;
  globalThis.GardenPosStore = posStore;
}

afterEach(() => {
  cleanup();
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const mkPos = (over = {}) => ({
  getState: () => 'loaded',
  get: () => 0,
  set: vi.fn(),
  subscribe: () => () => {},
  ...over,
});

// Raw touch-event simulation (matches ScreenLayout.test.jsx's fireTouch): the
// gesture handlers are wired via a mount-time addEventListener, not a React
// synthetic prop, so a real DOM event with `touches`/`changedTouches` defined
// is required — RTL's fireEvent has no built-in touch-list support.
function fireTouch(target, type, touches, changedTouches) {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'touches', { value: touches, configurable: true });
  Object.defineProperty(ev, 'changedTouches', { value: changedTouches || touches, configurable: true });
  target.dispatchEvent(ev);
}

const renderGarden = (props = {}) => render(
  <GardenView page={1} onPageChange={() => {}} onBack={() => {}} tier="std" {...props} />,
);

/** One finger from x to x, in steps, as a browser sends it. */
function drag(target, from, to, { y = 0, ms = 400 } = {}) {
  const t = (x, dy) => ({ identifier: 1, clientX: x, clientY: 200 + dy });
  const send = (type, touches, changed, at) => { const ev = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'touches', { value: touches }); Object.defineProperty(ev, 'changedTouches', { value: changed }); Object.defineProperty(ev, 'timeStamp', { value: at }); act(() => { target.dispatchEvent(ev); }); };
  send('touchstart', [t(from, 0)], [t(from, 0)], 1000);
  for (let i = 1; i <= 8; i++) send('touchmove', [t(from + (to - from) * i / 8, y * i / 8)], [t(from + (to - from) * i / 8, y * i / 8)], 1000 + ms * i / 8);
  send('touchend', [], [t(to, y)], 1000 + ms);
}
/** garden-pages.json as these tests have it (read once and kept, so the same rows for all of them). */
const ROWS = [[8, 'one', 'i-am-god', 'I AM GOD', 'I am He who formed'], [9, 'three', 'god-eternal', 'God Eternal', 'Behold all creation!']];
const strip = () => document.querySelector('.garden-strip');
const pagesOn = () => [...document.querySelectorAll('.garden-slide')].map((s) => (s.classList.contains('garden-slide-after') ? 'after' : s.querySelector('img').alt.replace('Garden page ', '') + (s.classList.contains('is-on') ? '*' : '')));

describe('GardenView — what it downloads, and at what size', () => {
  const conn = (c) => Object.defineProperty(navigator, 'connection', { configurable: true, value: c });
  const asked = (isAndroid) => {
    vi.useFakeTimers();
    const pages = new Set();
    setupGardenGlobals(mkPos());
    globalThis.PlatformBridge.isAndroid = isAndroid;
    globalThis.gardenPreload = (p, t) => { pages.add(p); globalThis.gardenCrawled.add(`${t}:${p}`); };
    renderGarden({ page: 50 });
    act(() => { vi.advanceTimersByTime(10000); });
    return pages;
  };
  afterEach(() => { vi.useRealTimers(); delete navigator.connection; });

  it('a browser keeps no page, so it is asked only for the ones at hand (12-23: it asked for all 209)', () => {
    expect([...asked(false)]).toEqual([50]);
  });
  it('the Android app keeps them: on Wi-Fi the rest follow, on a phone plan they do not', () => {
    conn({ type: 'wifi' });
    expect(asked(true).size).toBeGreaterThan(10);
    cleanup();
    conn({ type: 'cellular' });
    expect([...asked(true)]).toEqual([50]);
  });
  it('the page in view has the line to itself: the ones beside it and ahead are asked for once it is there', () => {
    setupGardenGlobals(mkPos());
    globalThis.gardenIsCached = () => false;
    globalThis.gardenTierLimits = () => ({ ahead: 2, lru: 5 });
    globalThis.gardenPreload = vi.fn();
    renderGarden({ page: 50 });
    const asked = () => [...document.querySelectorAll('.garden-page-img[src]')].map((i) => i.alt);
    expect(asked()).toEqual(['Garden page 50']);
    expect(globalThis.gardenPreload.mock.calls.map((c) => c[0])).toEqual([50]);
    fireEvent.load(document.querySelector('.is-on .garden-page-img'));
    expect(asked()).toEqual(['Garden page 49', 'Garden page 50', 'Garden page 51']);
    expect(new Set(globalThis.gardenPreload.mock.calls.map((c) => c[0]))).toEqual(new Set([50, 51, 52]));
  });
  it('the size of the pictures is chosen in the Garden itself', () => {
    setupGardenGlobals(mkPos());
    const onTier = vi.fn();
    renderGarden({ tier: 'standard', onTier });
    fireEvent.click(screen.getByRole('button', { name: /^Page 1 of 209/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Image size: Standard' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Phone/ }));
    expect(onTier).toHaveBeenCalledWith('mobile');
  });
});

describe('GardenView — the page turns under the finger', () => {
  const wide = () => { Element.prototype.getBoundingClientRect = function () { return { width: 400, height: 800, left: 0, top: 0, right: 400, bottom: 800, x: 0, y: 0 }; }; };
  const real = Element.prototype.getBoundingClientRect;
  afterEach(() => { Element.prototype.getBoundingClientRect = real; });
  /** The Garden as the app holds it: the page it is told comes back as its page. */
  function Host({ at = 5, told = () => {}, after = null }) {
    const [page, setPage] = React.useState(at);
    globalThis.goTo = setPage;
    return <GardenView page={page} onPageChange={(p) => { told(p); setPage(p); }} onBack={() => {}} tier="std" after={after} />;
  }

  it('the pictures before and after stand beside the one being looked at, out of a screen reader\'s way', () => {
    setupGardenGlobals(mkPos());
    render(<Host />);
    expect(pagesOn()).toEqual(['4', '5*', '6']);
    expect(screen.getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual(['Garden page 5']);
  });

  it('a page with a letter\'s words says the letter and its opening words; a picture says its number', async () => {
    setupGardenGlobals(mkPos());
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ json: () => Promise.resolve(ROWS) })));
    render(<Host at={8} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.getByRole('img').getAttribute('alt')).toBe('Garden page 8, I AM GOD: I am He who formed…');
    act(() => globalThis.goTo(7));
    expect(screen.getByRole('img').getAttribute('alt')).toBe('Garden page 7');
    vi.unstubAllGlobals();
  });

  it('a drag past half, or a flick, turns the page; the picture that comes is the one that stood beside', () => {
    setupGardenGlobals(mkPos()); wide();
    const told = vi.fn();
    render(<Host told={told} />);
    const six = document.querySelector('[alt="Garden page 6"]');
    drag(document.querySelector('.garden-image-area'), 350, 100, { ms: 900 });
    expect(told).toHaveBeenLastCalledWith(6);
    expect(pagesOn()).toEqual(['5', '6*', '7']);
    expect(document.querySelector('.is-on img')).toBe(six);
    drag(document.querySelector('.garden-image-area'), 100, 180, { ms: 80 });
    expect(told).toHaveBeenLastCalledWith(5);
    expect(told).toHaveBeenCalledTimes(2);
  });

  it('a short slow drag, one that goes up or down, and the first page back turn nothing', () => {
    setupGardenGlobals(mkPos()); wide();
    const told = vi.fn();
    render(<Host told={told} at={1} />);
    drag(document.querySelector('.garden-image-area'), 350, 270, { ms: 900 });
    drag(document.querySelector('.garden-image-area'), 350, 250, { y: 200, ms: 100 });
    drag(document.querySelector('.garden-image-area'), 50, 350);
    expect(told).not.toHaveBeenCalled();
    expect(strip().style.transform).toBe('translate3d(0%,0,0)');
  });

  it('Next, Next, Previous and the arrow keys go one page each; "Go to a page" starts the strip there', () => {
    setupGardenGlobals(mkPos());
    const told = vi.fn();
    render(<Host told={told} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(told.mock.calls.map((c) => c[0])).toEqual([6, 7, 6, 7, 6]);
    expect(strip().style.transform).toBe('translate3d(-100%,0,0)');
    act(() => globalThis.goTo(150));
    expect(pagesOn()).toEqual(['149', '150*', '151']);
    expect(strip().style.transform).toBe('translate3d(0%,0,0)');
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(told).toHaveBeenLastCalledWith(149);
  });

  it('after the last picture stands what the reading order goes on to, and a turn goes there', () => {
    setupGardenGlobals(mkPos()); wide();
    const onClick = vi.fn(), told = vi.fn();
    render(<Host at={209} told={told} after={{ label: 'Next', title: 'Genesis 1', onClick }} />);
    expect(pagesOn()).toEqual(['208', '209*', 'after']);
    drag(document.querySelector('.garden-image-area'), 350, 100);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(told).not.toHaveBeenCalled();
  });

  it('a picture that failed while it stood beside is asked for again when the reader comes to it', () => {
    setupGardenGlobals(mkPos());
    render(<Host />);
    const six = document.querySelector('[alt="Garden page 6"]');
    fireEvent.error(six);
    expect(screen.queryByText(/didn’t load/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.queryByText(/didn’t load/)).toBeNull();
    expect(document.querySelector('.is-on img')).not.toBe(six);
  });
});

describe('GardenView — durable page memory (GardenPosStore)', () => {
  it('heals a default page-1 mount to the remembered page once the store is loaded', () => {
    const pos = mkPos({ get: () => 57 });
    setupGardenGlobals(pos);
    const onPageChange = vi.fn();
    renderGarden({ page: 1, onPageChange });
    expect(onPageChange).toHaveBeenCalledWith(57);
  });

  it('does NOT heal when the tab restored a real page (page !== 1)', () => {
    const pos = mkPos({ get: () => 120 });
    setupGardenGlobals(pos);
    const onPageChange = vi.fn();
    renderGarden({ page: 57, onPageChange });
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it('does NOT heal when nothing was ever remembered (lastPage <= 1)', () => {
    const pos = mkPos({ get: () => 0 });
    setupGardenGlobals(pos);
    const onPageChange = vi.fn();
    renderGarden({ page: 1, onPageChange });
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it('waits for hydration: a pending store heals when it transitions to loaded', () => {
    let state = 'pending';
    let notify = null;
    const pos = mkPos({
      getState: () => state,
      get: () => 88,
      subscribe: (cb) => { notify = cb; return () => { notify = null; }; },
    });
    setupGardenGlobals(pos);
    const onPageChange = vi.fn();
    renderGarden({ page: 1, onPageChange });
    expect(onPageChange).not.toHaveBeenCalled();
    act(() => { state = 'loaded'; if (notify) notify(); });
    expect(onPageChange).toHaveBeenCalledWith(88);
  });

  it('records page CHANGES write-through, but never the mount value', () => {
    const pos = mkPos({ get: () => 0 });
    setupGardenGlobals(pos);
    const { rerender } = renderGarden({ page: 1 });
    expect(pos.set).not.toHaveBeenCalled(); // mount value not recorded
    rerender(
      <GardenView page={2} onPageChange={() => {}} onBack={() => {}} tier="std" />,
    );
    expect(pos.set).toHaveBeenCalledWith(2);
  });

  it('survives a missing GardenPosStore global (bare hosts)', () => {
    setupGardenGlobals(undefined);
    delete globalThis.GardenPosStore;
    expect(() => renderGarden({ page: 1 })).not.toThrow();
  });
});

describe('GardenView — image failure retry (Wave 0)', () => {
  // The Garden is the app's ONE network feature: a failed page used to
  // dead-end on "Failed to load" with no way back short of leaving the
  // screen. The error surface must offer a retry, mirroring the StudiesHome
  // "Try again" pill convention.
  const failCurrentPage = () => fireEvent.error(document.querySelector('.is-on .garden-page-img'));

  it('a failed page surfaces "Try again" instead of dead-ending', () => {
    setupGardenGlobals(mkPos());
    renderGarden({ page: 5 });
    failCurrentPage();
    expect(screen.getByText(/didn’t load/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('Try again evicts the stale failed preload and re-requests the image', () => {
    setupGardenGlobals(mkPos());
    // A stale FAILED preload entry: gardenPreload no-ops while it lingers,
    // so retry must drop it for the crawl/preload path to ever re-fetch.
    globalThis.gardenImageCache['std:5'] = { complete: false, naturalWidth: 0 };
    renderGarden({ page: 5 });
    failCurrentPage();
    const before = document.querySelector('.is-on .garden-page-img');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(globalThis.gardenImageCache['std:5']).toBeUndefined();
    const after = document.querySelector('.is-on .garden-page-img');
    expect(after).not.toBe(before); // remounted via key → fresh request for the same URL
    expect(screen.queryByText(/didn’t load/)).toBeNull();
    expect(screen.getByText('Loading page 5…')).toBeTruthy();
  });

  it('asks again by itself when the network is back, three times at most', () => {
    vi.useFakeTimers();
    try {
      setupGardenGlobals(mkPos());
      renderGarden({ page: 5 });
      failCurrentPage();
      act(() => { vi.advanceTimersByTime(9000); });
      expect(screen.getByText(/didn’t load/)).toBeTruthy();   // offline it waits
      act(() => { window.dispatchEvent(new Event('online')); });
      for (let i = 0; i < 2; i++) {
        expect(screen.getByText('Loading page 5…')).toBeTruthy();
        failCurrentPage();
        act(() => { vi.advanceTimersByTime(1500); });
      }
      failCurrentPage();
      act(() => { vi.advanceTimersByTime(9000); });
      expect(screen.getByText(/didn’t load/)).toBeTruthy();   // then Try again stands there as before
    } finally { vi.useRealTimers(); }
  });

  it('a failure AFTER a retry re-surfaces the retry affordance (no one-shot)', () => {
    setupGardenGlobals(mkPos());
    renderGarden({ page: 5 });
    failCurrentPage();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    failCurrentPage();
    expect(screen.getByText(/didn’t load/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('GardenView — an enlarged picture on a computer', () => {
  // 2026-12-27: on a computer two pages stand side by side, "+" goes to the gutter between them, and nothing but a finger moved
  // the picture: the words on both sides stayed cut. And a touch pad's scroll is dozens of small turns, each a whole step of 15 %.
  it('a mouse moves an enlarged picture; the wheel zooms by how far it turned, and not when it turns sideways', () => {
    setupGardenGlobals(mkPos());
    renderGarden({ page: 5 });
    const area = document.querySelector('.garden-image-area'), img = () => document.querySelector('.garden-slide.is-on .garden-spread');
    Object.defineProperties(img(), { clientWidth: { value: 400 }, clientHeight: { value: 600 } });
    Object.defineProperties(area, { clientWidth: { value: 400 }, clientHeight: { value: 600 } });
    const place = () => (/translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(img().style.transform) || [0, 0, 0, 1]).slice(1).map(Number);
    const mouse = (type, x, y, buttons = 1) => fireEvent[type](area, { clientX: x, clientY: y, buttons });
    mouse('mouseDown', 100, 100); mouse('mouseMove', 60, 100);
    expect(place()).toEqual([0, 0, 1]);   // whole, it stays where it is
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const [, , scale] = place();
    mouse('mouseMove', 10, 10, 0); mouse('mouseDown', 100, 100); mouse('mouseMove', 90, 130); mouse('mouseMove', 80, 150);
    expect(place()).toEqual([-20, 50, scale]);
    mouse('mouseMove', 200, 200, 0);
    expect(place()).toEqual([-20, 50, scale]);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    for (let i = 0; i < 12; i++) fireEvent.wheel(area, { deltaY: -2 });
    expect(place()[2]).toBeCloseTo(1.15 ** 0.24, 3);
    fireEvent.wheel(area, { deltaX: 40 });
    expect(place()[2]).toBeCloseTo(1.15 ** 0.24, 3);
    fireEvent.wheel(area, { deltaY: -100 });
    expect(place()[2]).toBeCloseTo(1.15 ** 1.24, 3);
  });
});

describe('GardenView — accessible names (Wave 0)', () => {
  it('the zoom buttons and full screen are named, and full screen has a way back (WS6, mock g-page)', () => {
    setupGardenGlobals(mkPos());
    renderGarden({ page: 5 });
    screen.getByRole('button', { name: 'Zoom in' });
    screen.getByRole('button', { name: 'Zoom out' });
    expect(screen.getByRole('heading', { name: 'A Return to The Garden' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(document.querySelector('.garden-fullscreen.is-bare')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave full screen' }));
    expect(document.querySelector('.garden-fullscreen.is-bare')).toBeNull();
  });

  it('every icon-only button has an accessible name', () => {
    setupGardenGlobals(mkPos());
    renderGarden({ page: 5 });
    // The three svg-only buttons, pinned by their exact names…
    screen.getByRole('button', { name: 'Back' });
    screen.getByRole('button', { name: 'Previous page' });
    screen.getByRole('button', { name: 'Next page' });
    // …and the sweep: NO nameless button anywhere on the screen.
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) {
      expect(computeAccessibleName(btn).trim()).not.toBe('');
    }
  });

  it('the jump-to-page number input is labeled', () => {
    setupGardenGlobals(mkPos());
    renderGarden({ page: 5 });
    fireEvent.click(screen.getByRole('button', { name: 'Page 5 of 209: go to a page' }));
    expect(screen.getByRole('spinbutton', { name: 'Go to page, 1 to 209' })).toBeTruthy();
  });

  // ideas audit A10.2: the counter is a pill that says it jumps, and the field has its Go
  it('the page pill opens the jump; Go jumps, and a tap on Go is not a walk away', () => {
    setupGardenGlobals(mkPos());
    const onPageChange = vi.fn();
    renderGarden({ page: 5, onPageChange });
    const pill = screen.getByRole('button', { name: /^Page 5 of 209/ });
    expect(pill.querySelector('.garden-page-chevron')).toBeTruthy();
    fireEvent.click(pill);
    const field = screen.getByRole('spinbutton', { name: /^Go to page/ });
    const go = screen.getByRole('button', { name: 'Go' });
    expect(go.disabled).toBe(true);
    fireEvent.change(field, { target: { value: '210' } });
    fireEvent.click(go);
    expect(onPageChange).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '120' } });
    fireEvent.click(go);
    expect(onPageChange).toHaveBeenCalledWith(120);
    expect(screen.queryByRole('dialog', { name: 'Pages' })).toBeNull();
  });

  // 12-23: the pages as the book lies open, in place of a slider over numbers
  it('the pages sheet: an opening to a picture under its letter\'s name, open at this one; its words are what it opens', async () => {
    setupGardenGlobals(mkPos());
    vi.stubGlobal('fetch', () => Promise.resolve({ json: () => Promise.resolve(ROWS) }));
    const onPageChange = vi.fn();
    renderGarden({ page: 9, onPageChange });
    await act(async () => { await Promise.resolve(); });
    vi.unstubAllGlobals();
    const open = () => fireEvent.click(screen.getByRole('button', { name: /^Page 9 of 209/ }));
    open();
    const here = screen.getByRole('button', { name: 'God Eternal, pages 9 and 10' });
    expect(here.getAttribute('aria-current')).toBe('page');
    expect(document.activeElement).toBe(here);
    expect(document.querySelectorAll('.garden-pair')).toHaveLength(105);
    expect(screen.getByRole('button', { name: 'page 209' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I AM GOD, pages 7 and 8' }));
    expect(onPageChange).toHaveBeenLastCalledWith(8);      // the words' page, not the photograph's
    expect(screen.queryByRole('dialog', { name: 'Pages' })).toBeNull();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'pages 19 and 20' }));
    expect(onPageChange).toHaveBeenLastCalledWith(19);
    open();
    fireEvent.click(document.querySelector('.select-sheet-backdrop'));
    expect(screen.queryByRole('dialog', { name: 'Pages' })).toBeNull();
  });

  /* 12-27: the copy went as the photograph came, which fades in from nothing: every picture was black for a third of a second. */
  it('until the photograph is there its small copy stands in its place, and stays under it while it fades in', () => {
    setupGardenGlobals(mkPos());
    globalThis.gardenIsCached = () => false;
    renderGarden({ page: 9 });
    const slide = document.querySelector('.garden-slide.is-on');
    expect(slide.querySelector('.garden-small').style.backgroundImage).toContain('garden-small-1.webp');
    const photo = slide.querySelector('.garden-page-img');
    fireEvent.load(photo);
    expect(slide.querySelector('.garden-small').className).toBe('garden-small is-done');
    const fade = /opacity ([\d.]+s)/.exec(photo.style.transition)[1];
    expect(readFileSync('app/src/main/assets/app.css', 'utf8')).toContain(`.garden-small.is-done { visibility:hidden; transition:visibility 0s ${fade}; }`);
  });
});

/* 2026-12-23: a spread of the book, cut in two on a screen with room for both. */
describe('GardenView — two pages side by side on a wide screen', () => {
  let wide, told;
  beforeEach(() => {
    wide = true; told = new Set();
    vi.stubGlobal('matchMedia', (q) => ({ get matches() { return q.includes('min-aspect-ratio') && wide; }, addEventListener: (_, cb) => told.add(cb), removeEventListener: (_, cb) => told.delete(cb) }));
    setupGardenGlobals(mkPos());
  });
  afterEach(() => vi.unstubAllGlobals());
  const turnScreen = (to) => act(() => { wide = to; for (const cb of told) cb(); });
  const inView = () => [...document.querySelectorAll('.is-on .garden-page-img')].map((i) => i.alt.replace('Garden page ', ''));
  function Book({ from, onPage = () => {} }) {
    const [page, setPage] = React.useState(from);
    return <GardenView page={page} onPageChange={(p) => { onPage(p); setPage(p); }} onBack={() => {}} tier="std" />;
  }

  it('the opening a page is in, whichever of the two it is; Next goes to the next opening', () => {
    const onPage = vi.fn();
    render(<Book from={88} onPage={onPage} />);
    expect(inView()).toEqual(['87', '88']);
    expect(document.querySelector('.garden-page-counter').textContent).toBe('Pages 87-88 of 209');
    fireEvent.click(screen.getByRole('button', { name: 'Next pages' }));
    expect(onPage).toHaveBeenLastCalledWith(89);
    expect(inView()).toEqual(['89', '90']);
    fireEvent.click(screen.getByRole('button', { name: 'Previous pages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous pages' }));
    expect(inView()).toEqual(['85', '86']);
  });

  it('the last page stands alone, and nothing comes after it', () => {
    render(<Book from={208} />);
    expect(inView()).toEqual(['207', '208']);
    fireEvent.click(screen.getByRole('button', { name: 'Next pages' }));
    expect(inView()).toEqual(['209']);
    expect(screen.getByRole('button', { name: 'Page 209 of 209: go to a page' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next pages' }).disabled).toBe(true);
  });

  it('turning the screen keeps the page and full screen, and asks for no page on the way', () => {
    render(<Book from={88} />);
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    turnScreen(false);
    expect(inView()).toEqual(['88']);
    expect(document.querySelectorAll('.garden-slide')).toHaveLength(3);
    expect(document.querySelector('.garden-strip').style.transform).toBe('translate3d(0%,0,0)');
    expect(document.querySelector('.garden-slide.is-on').style.left).toBe('0%');
    turnScreen(true);
    expect(inView()).toEqual(['87', '88']);
    expect(document.querySelectorAll('.garden-slide')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Leave full screen' })).toBeTruthy();
  });

  it('one of the two that did not come says so by its number, and is the one asked for again', () => {
    globalThis.gardenIsCached = () => false;
    render(<Book from={87} />);
    const [left, right] = document.querySelectorAll('.is-on .garden-page-img');
    fireEvent.load(left); fireEvent.error(right);
    expect(screen.getByRole('status').textContent).toMatch(/^Page 88 didn’t load/);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    const [l2, r2] = document.querySelectorAll('.is-on .garden-page-img');
    expect(l2).toBe(left); expect(r2).not.toBe(right);
    fireEvent.error(l2); fireEvent.error(r2);
    expect(screen.getByRole('status').textContent).toMatch(/^Pages 87 and 88 didn’t load/);
  });
});

/* 2026-12-23: a page's words are 6 px tall on a phone and nothing opened the letter they are from. */
describe('GardenView — the letter a page is from', () => {
  const withLetters = async (props) => {
    setupGardenGlobals(mkPos());
    globalThis.PlatformBridge.isAndroid = false;
    vi.stubGlobal('fetch', () => Promise.resolve({ json: () => Promise.resolve(ROWS) }));
    const r = renderGarden(props);
    await act(async () => { await Promise.resolve(); });
    vi.unstubAllGlobals();
    return r;
  };

  it('stands under the photograph and under the words, names its volume, and is gone where a page has no words', async () => {
    const onRead = vi.fn();
    const { rerender } = await withLetters({ page: 9, onRead });
    fireEvent.click(screen.getByRole('button', { name: /^Read in Volume Three ?God Eternal$/ }));
    expect(onRead).toHaveBeenCalledWith({ page: 9, vol: 'three', id: 'god-eternal', title: 'God Eternal', at: 'Behold all creation!' });
    const at = (page) => rerender(<GardenView page={page} onPageChange={() => {}} onBack={() => {}} tier="std" onRead={onRead} />);
    at(10);
    expect(screen.getByRole('button', { name: /^Read in Volume Three/ })).toBeTruthy();
    at(20);
    expect(screen.queryByRole('button', { name: /^Read in/ })).toBeNull();
  });

  it('opens at the page\'s own words, with a way back to The Garden', () => {
    globalThis.GardenView = GardenView; globalThis.GARDEN_TOTAL = 209; globalThis.GARDEN_DEFAULT_TIER = 'standard'; globalThis.COL_BY_KEY = COL_BY_KEY;
    const navigateToLink = vi.fn();
    try {
      const routes = buildScreenRoutes({ settings: {}, gardenPage: 9, setGardenPage: () => {}, goGardenBack: () => {}, navigateToLink });
      routes['garden-view']().props.onRead({ page: 9, vol: 'three', id: 'god-eternal', title: 'God Eternal', at: 'Behold all creation!' });
      routes['garden-view']().props.onRead({ page: 5, vol: 'wtlb2', id: 'splendor', title: 'Splendor', at: 'My splendor' });
    } finally { for (const k of ['GardenView', 'GARDEN_DEFAULT_TIER', 'COL_BY_KEY']) delete globalThis[k]; }
    expect(navigateToLink.mock.calls).toEqual([
      [{ type: 'letter', letterId: 'god-eternal', screen: 'vot-three-letter', surpriseAnchor: { type: 'excerpt', text: 'Behold all creation!', letterId: 'god-eternal' } }, { sourceLetterTitle: 'A Return to The Garden' }],
      [{ type: 'wtlb', letterId: 'splendor', screen: 'wtlb-two-entry', surpriseAnchor: { type: 'excerpt', text: 'My splendor', letterId: 'splendor' } }, { sourceLetterTitle: 'A Return to The Garden' }],
    ]);
  });
});

/* 2026-12-22, eyes closed: Next was pressed and nothing said a page had come; Full screen took its own button away and left
   the keyboard on nothing, and so did Previous on the way back to page 1. */
describe('GardenView — where am I, without looking', () => {
  afterEach(() => { vi.useRealTimers(); cleanup(); GLOBALS.forEach((k) => { delete globalThis[k]; }); });
  const live = () => document.querySelector('.garden-fullscreen > [aria-live]').textContent;
  const at = () => computeAccessibleName(document.activeElement);
  const Turning = ({ from, onRead = undefined }) => {
    const [page, setPage] = React.useState(from);
    return <GardenView page={page} onPageChange={setPage} onBack={() => {}} theme="dark" onThemeChange={() => {}} tier="std" onRead={onRead} />;
  };
  const press = (name) => { const b = screen.getByRole('button', { name }); b.focus(); fireEvent.click(b); };

  it('a turned page is said a beat after the press, once, and is no stop afterwards', () => {
    vi.useFakeTimers();
    setupGardenGlobals(mkPos());
    render(<Turning from={5} />);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(live(), 'opening says nothing: the title has the focus').toBe('');
    press('Next page');
    expect(live()).toBe('');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(live()).toBe('Page 6 of 209');
    act(() => { vi.advanceTimersByTime(3000); });
    expect(live()).toBe('');
  });

  it('with the letter its words are from, which is all of the page a voice can tell', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve({ json: () => Promise.resolve(ROWS) }));
    vi.useFakeTimers();
    setupGardenGlobals(mkPos());
    render(<Turning from={7} onRead={() => {}} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    press('Next page');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(live()).toBe('Page 8 of 209, I AM GOD');
    vi.unstubAllGlobals();
  });

  it('Previous onto page 1 goes out under the reader: the page pill has the focus, and says the page itself', () => {
    vi.useFakeTimers();
    setupGardenGlobals(mkPos());
    render(<Turning from={2} />);
    press('Previous page');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(at()).toBe('Page 1 of 209: go to a page');
    expect(live()).toBe('');
  });

  it('Full screen gives the focus to the way back, and that gives it to Full screen again', () => {
    setupGardenGlobals(mkPos());
    render(<Turning from={5} />);
    press('Full screen');
    expect(at()).toBe('Leave full screen');
    press('Leave full screen');
    expect(at()).toBe('Full screen');
  });
});

describe('GardenView — the phone\'s Back, which Chrome spends on leaving full screen', () => {
  let full;
  const go = (el) => act(() => { full = el; document.dispatchEvent(new Event('fullscreenchange')); vi.advanceTimersByTime(300); });
  const open = (ua) => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', new Proxy(navigator, { get: (t, k) => (k === 'userAgent' ? ua : Reflect.get(t, k)) }));
    full = null;
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => full });
    setupGardenGlobals(mkPos());
    const onBack = vi.fn();
    render(<GardenView page={5} onPageChange={() => {}} onBack={onBack} tier="1600" />);
    go(document.documentElement);
    return onBack;
  };
  const PHONE = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/159.0.0.0 Mobile';
  afterEach(() => { delete document.fullscreenElement; vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('leaves the Garden at the first press', () => {
    const onBack = open(PHONE);
    expect(onBack).not.toHaveBeenCalled();
    go(null);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('brings the bars back when they are put away, and closes a sheet that is open, and stays', () => {
    const onBack = open(PHONE);
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    go(null);
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeTruthy();
    const dismiss = vi.fn();
    vi.stubGlobal('modalRegistry', { isAnyOpen: () => true, peek: () => ({ dismiss }) });
    go(document.documentElement);
    go(null);
    expect(dismiss).toHaveBeenCalledWith('back');
    expect(onBack).not.toHaveBeenCalled();
  });

  it('an iPad, where a swipe down leaves full screen too, stays in the Garden', () => {
    const onBack = open('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15');
    go(null);
    expect(onBack).not.toHaveBeenCalled();
  });
});

/* 2026-12-27: Escape on a computer, and the browser's Back, went from a picture without its bars straight to Home: they ask
   the page first (hooks/use-android-back.js, window.__screenBack), and the Garden said nothing. */
describe('GardenView: Back and Escape with the bars put away', () => {
  it('bring the bars back and stay; with the bars there they leave', () => {
    setupGardenGlobals(mkPos());
    render(<GardenView page={5} onPageChange={() => {}} onBack={() => {}} tier="1600" />);
    expect(window.__screenBack).toBeFalsy();
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    let stays = false;
    act(() => { stays = window.__screenBack(); });
    expect(stays).toBe(true);
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeTruthy();
    expect(window.__screenBack).toBeFalsy();
  });
  it('a Garden left with its bars away answers no other page\'s Back', () => {
    setupGardenGlobals(mkPos());
    const { unmount } = render(<GardenView page={5} onPageChange={() => {}} onBack={() => {}} tier="1600" />);
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    unmount();
    expect(window.__screenBack).toBeFalsy();
  });
});

describe('GardenView — pinch must not leak into the swipe test (gap-garden-viewer-and-image-cache-5)', () => {
  // g.tapStartX/Y is written only by onTouchStart's single-finger branch and
  // was never invalidated once a second finger arrives and the gesture
  // becomes a pinch. A pinch that zooms back to exactly scale 1 and then has
  // its two fingers lift ONE AT A TIME (not simultaneously) used to compare
  // the LAST finger's lift position against the FIRST finger's original
  // touch-down position — a large, meaningless "distance" that read as a
  // horizontal swipe and flipped the page right after a pinch gesture.
  const area = () => document.querySelector('.garden-image-area');

  it('a pinch ending at scale 1 with a sequential finger-lift does not fire a page flip', () => {
    setupGardenGlobals(mkPos());
    const onPageChange = vi.fn();
    renderGarden({ page: 5, onPageChange });

    fireTouch(area(), 'touchstart', [{ clientX: 100, clientY: 200 }]); // finger A down
    fireTouch(area(), 'touchstart', [{ clientX: 100, clientY: 200 }, { clientX: 300, clientY: 200 }]); // finger B down -> pinch
    fireTouch(area(), 'touchmove', [{ clientX: 50, clientY: 200 }, { clientX: 350, clientY: 200 }]); // zoom in
    fireTouch(area(), 'touchmove', [{ clientX: 100, clientY: 200 }, { clientX: 300, clientY: 200 }]); // pinch back to scale 1
    fireTouch(area(), 'touchend', [{ clientX: 300, clientY: 200 }], [{ clientX: 100, clientY: 200 }]); // finger A lifts first (B remains)
    fireTouch(area(), 'touchend', [], [{ clientX: 210, clientY: 200 }]); // finger B lifts last, having drifted

    expect(onPageChange).not.toHaveBeenCalled();
  });

  it('a plain single-finger swipe still works after a completed pinch gesture', () => {
    setupGardenGlobals(mkPos());
    const onPageChange = vi.fn();
    renderGarden({ page: 5, onPageChange });

    // A full pinch gesture that completes normally (both fingers lift together).
    fireTouch(area(), 'touchstart', [{ clientX: 100, clientY: 200 }]);
    fireTouch(area(), 'touchstart', [{ clientX: 100, clientY: 200 }, { clientX: 300, clientY: 200 }]);
    fireTouch(area(), 'touchmove', [{ clientX: 50, clientY: 200 }, { clientX: 350, clientY: 200 }]);
    fireTouch(area(), 'touchmove', [{ clientX: 100, clientY: 200 }, { clientX: 300, clientY: 200 }]);
    fireTouch(area(), 'touchend', [], [{ clientX: 100, clientY: 200 }, { clientX: 300, clientY: 200 }]);

    // A separate, later single-finger swipe must still flip the page.
    Object.defineProperty(document.querySelector('.garden-strip'), 'getBoundingClientRect', { value: () => ({ width: 150 }) });
    fireTouch(area(), 'touchstart', [{ clientX: 300, clientY: 200 }]);
    fireTouch(area(), 'touchmove', [{ clientX: 290, clientY: 200 }]);
    fireTouch(area(), 'touchmove', [{ clientX: 200, clientY: 200 }]);
    fireTouch(area(), 'touchend', [], [{ clientX: 200, clientY: 200 }]);

    expect(onPageChange).toHaveBeenCalledWith(6);
  });

  it('touchcancel only resets gesture state — it never evaluates a swipe or double-tap', () => {
    setupGardenGlobals(mkPos());
    const onPageChange = vi.fn();
    renderGarden({ page: 5, onPageChange });

    fireTouch(area(), 'touchstart', [{ clientX: 100, clientY: 200 }]);
    fireTouch(area(), 'touchcancel', [], [{ clientX: 250, clientY: 200 }]); // interrupted mid-drag

    expect(onPageChange).not.toHaveBeenCalled();
  });
});

describe('GardenView — a tap on the picture puts the bars away and brings them back', () => {
  const area = () => document.querySelector('.garden-image-area');
  const bare = () => document.querySelector('.garden-fullscreen').classList.contains('is-bare');
  const tap = (held = 0, on = area()) => {
    fireTouch(on, 'touchstart', [{ clientX: 100, clientY: 200 }]);
    act(() => { vi.advanceTimersByTime(held); });
    fireTouch(on, 'touchend', [], [{ clientX: 100, clientY: 200 }]);
  };
  const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });
  beforeEach(() => { vi.useFakeTimers(); setupGardenGlobals(mkPos()); });
  afterEach(() => { vi.useRealTimers(); });

  it('once the moment for a second tap has passed', () => {
    renderGarden({ page: 5 });
    tap(); wait(200);
    expect(bare()).toBe(false);
    wait(150);
    expect(bare()).toBe(true);
    expect(document.activeElement.getAttribute('aria-label')).not.toBe('Leave full screen');   // no ring in the corner
    tap(); wait(350);
    expect(bare()).toBe(false);
  });

  it('two taps zoom and leave the bars as they are', () => {
    renderGarden({ page: 5 });
    tap(); wait(120); tap(); wait(1000);
    expect(bare()).toBe(false);
  });

  it('a swipe, a long press and a tap that became a pinch leave them too', () => {
    renderGarden({ page: 5 });
    tap(700); wait(1000);
    expect(bare()).toBe(false);
    fireTouch(area(), 'touchstart', [{ clientX: 300, clientY: 200 }]);
    fireTouch(area(), 'touchmove', [{ clientX: 200, clientY: 200 }]);
    fireTouch(area(), 'touchend', [], [{ clientX: 200, clientY: 200 }]);
    wait(1000);
    expect(bare()).toBe(false);
    tap(); wait(100);
    fireTouch(area(), 'touchstart', [{ clientX: 100, clientY: 200 }, { clientX: 300, clientY: 200 }]);
    wait(1000);
    expect(bare()).toBe(false);
  });

  it('nothing is left running when the Garden closes', () => {
    const { unmount } = renderGarden({ page: 5 });
    tap(); unmount();
    expect(() => wait(1000)).not.toThrow();
  });
});

/* Corbin 2026-10-22 23:5x: "Audio should not play in those two screens" (the Garden and the Scripture Web). Entering
   the Garden pauses the player where it is; the bar hides over it (app.css cz5) and nothing resumes by itself. */
describe('GardenView — no audio here', () => {
  it('entering the Garden pauses the player once, and leaving resumes nothing', () => {
    setupGardenGlobals(mkPos());
    const pause = vi.spyOn(AudioPlayer, 'pauseIfPlaying').mockImplementation(() => {});
    const toggle = vi.spyOn(AudioPlayer, 'toggle').mockImplementation(() => {});
    try {
      const view = renderGarden();
      expect(pause).toHaveBeenCalledTimes(1);
      view.rerender(<GardenView page={2} onPageChange={() => {}} onBack={() => {}} tier="std" />);
      expect(pause).toHaveBeenCalledTimes(1);          // a page turn is not a new entry
      view.unmount();
      expect(toggle).not.toHaveBeenCalled();
    } finally {
      pause.mockRestore();
      toggle.mockRestore();
    }
  });
});
