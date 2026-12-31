/* TourOverlay — what the tour draws, and that nothing behind it hears a tap. The real page, at real sizes and with a
   clumsy hand, is tools/e2e-tour.mjs. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { TourOverlay } from './TourOverlay.jsx';
import { TourController } from '../../utils/tour-controller.js';
import { TourDoneFlagStore } from '../../stores/app-flag-stores.js';
import { modalRegistry } from '../../hooks/use-modal-registry.js';

const HOME = '<div class="top-nav" data-box="0 0 360 60"><button class="nav-search-btn" aria-label="Search" data-box="250 8 40 40">s</button><button class="root-gear-btn" data-box="310 8 40 40">g</button></div>'
  + '<button class="home-tile home-volumes" data-box="20 100 320 80">The Volumes of Truth</button><button class="home-tile home-scriptures" data-box="20 200 320 80">The Bible</button><nav class="tabbar" data-box="0 580 360 60">tabs</nav>';
const LETTER = '<div class="top-nav" data-box="0 0 360 60"><button class="nav-more-btn" data-box="310 8 40 40">m</button></div><button class="hero-play-pill" data-box="100 120 160 40">Listen</button>'
  + '<p class="letter-para"><span class="bold-italic" data-box="20 220 300 30">Thus says The Lord</span></p>';
/** @type {HTMLElement} */ let page;
/** @param {string} html */
const show = (html) => {
  page.innerHTML = html;
  for (const el of page.querySelectorAll('[data-box]')) {
    const [x, y, w, h] = /** @type {string} */ (el.getAttribute('data-box')).split(' ').map(Number);
    el.getBoundingClientRect = () => /** @type {any} */ ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
  }
};
const wait = (ms = 400) => act(() => { vi.advanceTimersByTime(ms); });
const press = (/** @type {string} */ name) => { fireEvent.click(screen.getByRole('button', { name })); wait(); };
const rings = () => [...document.querySelectorAll('.tour-ring')].map((r) => ['x', 'y', 'width', 'height'].map((k) => Number(r.getAttribute(k))).join(' '));
const begin = () => { render(<TourOverlay />); act(() => TourController.start()); wait(); };
const title = () => screen.getByRole('dialog').querySelector('h2')?.textContent;
const shade = () => /** @type {Element} */ (document.querySelector('.tour-shade'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] });
  Object.assign(window, { innerWidth: 360, innerHeight: 640 });
  Element.prototype.scrollIntoView = vi.fn();
  TourDoneFlagStore._resetForTests({ forceLoaded: true });
  TourController._resetForTests();
  /** @type {any} */ (globalThis).TourController = TourController;
  document.body.innerHTML = '<div id="page"></div>';
  page = /** @type {HTMLElement} */ (document.getElementById('page'));
  show(HOME);
  TourController.attachNav({ hold: () => (/** @type {boolean} */ stay) => { if (!stay) show(HOME); }, home: () => show(HOME), letter: () => show(LETTER) });
});
afterEach(() => { cleanup(); vi.useRealTimers(); delete /** @type {any} */ (globalThis).TourController; });

describe('TourOverlay', () => {
  it('draws nothing until it is asked for', () => {
    const { container } = render(<TourOverlay />);
    wait();
    expect(container.innerHTML).toBe('');
  });

  it('a dialog with its count, title and words, Next in focus; Back only after the first stop, Done at the last', () => {
    begin();
    const card = screen.getByRole('dialog', { name: 'Read', description: 'Tap a book to open it.' });
    expect(card.textContent).toBe('1 of 6SkipReadTap a book to open it.Next');
    expect(document.activeElement?.textContent).toBe('Next');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    for (let i = 0; i < 5; i++) press('Next');
    expect(card.textContent).toBe('6 of 6SkipSearch and SettingsSearch finds any word in the Letters and the Bible. The gear has light or dark, and Settings, where this tour stays.BackDone');
    press('Done');
    expect(document.querySelector('[class^=tour]')).toBeNull();
  });

  it('a ring around each thing the stop names, and a hole in the shade for it', () => {
    begin();
    expect(rings()).toEqual(['14 94 332 92', '14 194 332 92']);
    expect(document.querySelector('.tour-dim')?.getAttribute('d')?.match(/z/g)).toHaveLength(3);
    press('Next');
    expect(rings()).toEqual(['304 2 52 52']);
  });

  // "Continue reading · John 3" tells a screen reader that John 3 is in The Bible: moved above the books, it was ringed as one of them.
  it('the books are ringed wherever they stand, and no other card that names one', () => {
    show(HOME.replace('<button class="home-tile home-volumes"', '<div class="home-tile home-resume" data-box="20 60 320 30">Continue reading John 3 The Bible</div>$&'));
    TourController.attachNav({});
    begin();
    expect(rings()).toEqual(['14 94 332 92', '14 194 332 92']);
  });

  it('two things so near that their lines would cross have one line around both; two in one row, apart, have two', () => {
    show(HOME.replace('20 200 320 80', '20 190 320 80'));
    TourController.attachNav({});
    begin();
    expect(rings()).toEqual(['14 94 332 182']);
    TourController.attachNav({ home: () => show(HOME) });
    for (let i = 0; i < 5; i++) press('Next');
    expect(title()).toBe('Search and Settings');
    expect(rings()).toHaveLength(2);
  });

  it('a tap in the ring is Next; a tap or a long press beside it is nothing; the page behind hears neither', () => {
    begin();
    const heard = vi.fn();
    page.addEventListener('click', heard);
    fireEvent.click(shade(), { clientX: 180, clientY: 500 });
    expect(fireEvent.contextMenu(shade(), { clientX: 180, clientY: 500 })).toBe(false);
    wait();
    expect(title()).toBe('Read');
    fireEvent.click(shade(), { clientX: 180, clientY: 140 });
    wait();
    expect(title()).toBe('Larger words');
    expect(heard).not.toHaveBeenCalled();
  });

  it('a double tap is one tap: at the start, on Next, and on the way out, where the shade stays that long', () => {
    render(<TourOverlay />);
    act(() => TourController.start());
    fireEvent.click(shade(), { clientX: 180, clientY: 140 });
    wait();
    expect(title()).toBe('Read');
    const next = screen.getByRole('button', { name: 'Next' });
    fireEvent.click(next); fireEvent.click(next);
    wait();
    expect(title()).toBe('Larger words');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(shade().innerHTML).toBe('');
    wait();
    expect(shade()).toBeNull();
  });

  it('the keyboard stays in the card: after a tap on the shade, and when Back goes from it at the first stop', () => {
    begin();
    expect(fireEvent.mouseDown(shade())).toBe(false);
    press('Next');
    screen.getByRole('button', { name: 'Back' }).focus();
    press('Back');
    expect(document.activeElement?.textContent).toBe('Next');
  });

  it('marks the line it speaks of, and takes the mark away with the stop', () => {
    begin();
    for (let i = 0; i < 3; i++) press('Next');
    expect(title()).toBe('Mark a line');
    const line = /** @type {Element} */ (page.querySelector('.bold-italic'));
    expect(line.className).toBe('bold-italic tour-mark hl-mark hl-yellow');
    press('Back');
    expect(line.className).toBe('bold-italic');
    press('Next');
    expect(line.className).toMatch(/tour-mark/);
    TourController.attachNav({});
    act(() => TourController.skip());
    expect(document.querySelector('.tour-mark')).toBeNull();
  });

  it('speaks only of what is there: with Search switched off, of the gear', () => {
    begin();
    for (let i = 0; i < 5; i++) press('Next');
    page.querySelector('.nav-search-btn')?.remove();
    wait();
    expect(rings()).toEqual(['304 2 52 52']);
    expect(screen.getByRole('dialog').querySelector('p')?.textContent).toBe('The gear has light or dark, and Settings, where this tour stays.');
  });

  it('a page that never comes: the card stands in the middle and the tour goes on', () => {
    TourController.attachNav({ letter: () => show('') });
    begin();
    press('Next');
    wait(3200);
    expect(rings()).toEqual([]);
    expect(title()).toBe('Larger words');
    press('Next');
    expect(title()).toBe('Hear it read');
  });

  it('brings a thing below the screen into sight, and takes back what it set for that', () => {
    show(HOME.replace('20 100 320 80', '20 900 320 80').replace('20 200 320 80', '20 1000 320 80'));
    TourController.attachNav({});
    begin();
    const door = /** @type {HTMLElement} */ (page.querySelector('.home-tile'));
    expect(door.scrollIntoView).toHaveBeenCalled();
    expect(door.style.scrollMarginTop).not.toBe('');
    press('Skip');
    expect(door.style.scrollMarginTop).toBe('');
  });

  // The page's own restore puts a page that has just opened at its top, a moment after the tour brought the thing into sight:
  // for 0.3 s the ring stood on another card, and the tour's own went off the screen.
  it('a thing put back out of sight is brought in again in the next frame', () => {
    const moved = /** @type {any} */ (Element.prototype.scrollIntoView), tiles = [...page.querySelectorAll('.home-tile')];
    const at = (/** @type {number} */ y) => tiles.forEach((el, i) => { const top = y + 100 * i; el.getBoundingClientRect = () => /** @type {any} */ ({ left: 20, top, right: 340, bottom: top + 80, width: 320, height: 80 }); });
    at(900);
    TourController.attachNav({});
    moved.mockImplementation(() => at(100));
    render(<TourOverlay />);
    act(() => TourController.start());
    expect(moved).toHaveBeenCalledTimes(1);
    at(900);
    wait(40);
    expect(rings()).toEqual(['14 94 332 92', '14 194 332 92']);
    expect(moved).toHaveBeenCalledTimes(2);
    // and where the page cannot bring it, it is not asked for in every frame
    moved.mockImplementation(() => {});
    at(900);
    wait(200);
    expect(moved).toHaveBeenCalledTimes(3);
  });

  describe('a task', () => {
    const open = () => { render(<TourOverlay />); act(() => TourController.show('hear')); wait(100); };
    const finger = (/** @type {number} */ x, /** @type {number} */ y) => { act(() => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y })); }); };

    it('is one card with Done alone', () => {
      open();
      expect(screen.getByRole('dialog', { name: 'Hear a page read aloud' }).textContent).toBe('Hear a page read aloudTap Listen on a letter or a chapter. The words light up as they are read.Done');
      expect(rings()).toEqual(['94 114 172 52']);
      wait(); press('Done');
      expect(document.querySelector('.tour-card')).toBeNull();
      expect(page.querySelector('.home-tile')).toBeTruthy();
    });

    it('Listen is ringed, never the Pause of the page being read nor the song beside it', () => {
      const pill = (/** @type {string} */ more, /** @type {string} */ words, /** @type {string} */ box) => `<button class="hero-play-pill ${more}" data-box="${box}">${words}</button>`;
      const letter = (/** @type {string} */ html) => TourController.attachNav({ hold: () => () => {}, home: () => show(HOME), letter: () => show(html) });
      const playing = pill('letter-listen-pill is-playing', 'Pause', '100 120 160 40') + pill('letter-sung-pill', 'Hear it sung', '100 170 160 40');
      letter(playing + pill('', 'Listen', '100 300 160 40'));
      open();
      expect(rings()).toEqual(['94 294 172 52']);
      wait(); press('Done');
      letter(playing);
      act(() => TourController.show('hear')); wait(3200);
      expect(title()).toBe('Hear a page read aloud');
      expect(rings()).toEqual([]);
    });

    it('a finger in its ring ends the card at once and leaves him there: the thing has the tap', () => {
      open(); wait();
      expect(shade().classList.contains('is-live')).toBe(true);
      finger(180, 140);
      expect(document.querySelector('[class^=tour]')).toBeNull();
      expect(page.querySelector('.hero-play-pill')).toBeTruthy();
    });

    it('a thing that lies under the tab bar or a recording\'s bar is brought out from under it first; one above them stays', () => {
      const bars = '<div class="top-nav" data-box="0 0 360 60"></div><nav class="tabbar" data-box="0 580 360 60"></nav>', box = '<button class="home-half" data-box="20 520 320 50">Continue reading</button>';
      const moved = /** @type {any} */ (Element.prototype.scrollIntoView);
      const task = () => { act(() => TourController.show('continue')); wait(); };
      TourController.attachNav({ home: () => show(bars + box) });
      render(<TourOverlay />);
      task();
      expect(moved, 'clear of the tab bar').not.toHaveBeenCalled();
      press('Done');
      TourController.attachNav({ home: () => show(bars + '<div class="audio-bar" data-box="8 504 344 70"></div>' + box) });
      task();
      expect(moved.mock.instances[0], 'under a recording\'s bar').toBe(page.querySelector('.home-half'));
      press('Done');
      moved.mockClear();
      TourController.attachNav({ home: () => show(bars + box.replace('20 520 320 50', '20 560 320 60')) });
      task();
      expect(moved, 'under the tab bar').toHaveBeenCalled();
    });

    it('a finger beside the ring is nothing, and so is the second tap of the row that opened it', () => {
      open();
      finger(180, 140);
      expect(title()).toBe('Hear a page read aloud');
      expect(shade().classList.contains('is-live')).toBe(false);
      wait(); finger(20, 400);
      expect(title()).toBe('Hear a page read aloud');
    });

    it('the tour\'s own ring stays shut', () => {
      begin();
      expect(shade().classList.contains('is-live')).toBe(false);
      finger(100, 140);
      expect(title()).toBe('Read');
    });
  });

  it('Escape and the phone\'s Back mean Skip', () => {
    begin();
    expect(modalRegistry.peek()?.id).toBe('tour');
    act(() => modalRegistry.peek()?.dismiss());
    wait();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(modalRegistry.isAnyOpen()).toBe(false);
  });
});
