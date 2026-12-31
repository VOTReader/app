// @ts-nocheck
// @vitest-environment jsdom
/* near — menus drop from their button and a mark's sheet stands by its words, in a window with room. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';

vi.stubGlobal('React', React);
const { ROOM, nearSpot, standsClear, useUnderButton, useNearWords } = await import('./near.js');
const CSS = readFileSync(resolve(import.meta.dirname, '../../../app.css'), 'utf8');
const WIN = { width: 1440, height: 900 };
const SHEET = { width: 500, height: 300 };
/** @param {boolean} room */
const windowWith = (room) => { window.matchMedia = /** @type {any} */ ((/** @type {string} */ q) => ({ matches: room && q === ROOM })); };

afterEach(cleanup);

describe('nearSpot', () => {
  it('stands under the words, centred on them', () => {
    expect(nearSpot({ top: 200, bottom: 230, left: 600, right: 800 }, SHEET, WIN)).toEqual({ top: 242, left: 450 });
  });
  it('stands over them when the foot of the window is too near', () => {
    expect(nearSpot({ top: 700, bottom: 730, left: 600, right: 800 }, SHEET, WIN).top).toBe(388);
  });
  it('stands at the foot when they fill the window, and never leaves the window at a side', () => {
    expect(nearSpot({ top: 100, bottom: 850, left: 0, right: 40 }, SHEET, WIN)).toEqual({ top: 588, left: 12 });
  });
  it('keeps the seat it is told to, inside the window', () => {
    expect(nearSpot({ top: 200, bottom: 700, left: 600, right: 800 }, SHEET, WIN, { top: 242, left: 450 })).toEqual({ top: 242, left: 450 });
    expect(nearSpot({ top: 200, bottom: 700, left: 600, right: 800 }, { width: 500, height: 700 }, WIN, { top: 242, left: 450 })).toEqual({ top: 188, left: 450 });
  });
  it('waits at the edge its words were scrolled over', () => {
    expect(nearSpot({ top: -900, bottom: -870, left: 600, right: 800 }, SHEET, WIN).top).toBe(12);
    expect(nearSpot({ top: 2000, bottom: 2030, left: 600, right: 800 }, SHEET, WIN).top).toBe(588);
  });
});

describe('standsClear', () => {
  it('says what nearSpot does: a place under the words or over them, clear of the top bar, or none that leaves them free', () => {
    window.innerHeight = WIN.height;
    for (const bar of [0, 66]) {
      document.body.innerHTML = '<nav class="top-nav"></nav>';
      document.querySelector('.top-nav').getBoundingClientRect = () => /** @type {any} */ ({ bottom: bar });
      for (let top = 0; top < 880; top += 7) {
        const words = { top, bottom: top + 110, left: 600, right: 800 }, at = nearSpot(words, SHEET, { ...WIN, bar }).top;
        expect(at, 'under the bar of ' + bar + ' at ' + top).toBeGreaterThanOrEqual(bar + 12);
        expect(standsClear(words, SHEET.height), bar + ' ' + top).toBe(at >= words.bottom + 12 || at + SHEET.height + 12 <= words.top);
      }
    }
    document.body.innerHTML = '';
  });
});

describe('the two hooks', () => {
  it('a menu learns the place under its button as it opens, and again on a resize', () => {
    let right = 1000;
    /** @param {{ open: boolean }} p */
    const Menu = ({ open }) => {
      const ref = React.useRef(/** @type {any} */ (null));
      const style = useUnderButton(ref, open);
      return <><button ref={(el) => { ref.current = el; if (el) el.getBoundingClientRect = () => /** @type {any} */ ({ bottom: 50, right }); }}>b</button>{open ? <div data-testid="m" style={/** @type {any} */ (style)} /> : null}</>;
    };
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1440 });
    const { getByTestId } = render(<Menu open />);
    expect(getByTestId('m').style.getPropertyValue('--near-top')).toBe('56px');
    expect(getByTestId('m').style.getPropertyValue('--near-right')).toBe('440px');
    right = 900;
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(getByTestId('m').style.getPropertyValue('--near-right')).toBe('540px');
  });

  it('a sheet that stays keeps its seat through a scroll and a draw; another size of window seats it by its words again', () => {
    let top = 200, stays = false;
    const Sheet = () => {
      const ref = React.useRef(/** @type {any} */ (null));
      useNearWords(ref, true, () => ({ top, bottom: top + 30, left: 600, right: 800 }), () => stays);
      return <div data-testid="s" ref={ref} />;
    };
    window.innerHeight = 900;
    windowWith(true);
    const { getByTestId, rerender } = render(<Sheet />), at = () => getByTestId('s').style.getPropertyValue('--near-top');
    stays = true;
    top = 100;
    act(() => { document.dispatchEvent(new Event('scroll')); });
    rerender(<Sheet />);
    expect(at()).toBe('242px');
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(at()).toBe('142px');
  });

  it('a sheet follows its words as the page scrolls with room, and is left alone on a phone', () => {
    let top = 200;
    const Sheet = () => {
      const ref = React.useRef(/** @type {any} */ (null));
      useNearWords(ref, true, () => ({ top, bottom: top + 30, left: 600, right: 800 }));
      return <div data-testid="s" ref={ref} />;
    };
    window.innerHeight = 900;
    windowWith(true);
    const { getByTestId, unmount } = render(<Sheet />);
    expect(getByTestId('s').style.getPropertyValue('--near-top')).toBe('242px');
    top = 100;
    act(() => { document.dispatchEvent(new Event('scroll')); });
    expect(getByTestId('s').style.getPropertyValue('--near-top')).toBe('142px');
    unmount();
    windowWith(false);
    expect(render(<Sheet />).getByTestId('s').getAttribute('style')).toBe(null);
  });

  it('a sheet by the last words of a line leaves the footnote open beside the page uncovered', () => {
    const Sheet = () => {
      const ref = React.useRef(/** @type {any} */ (null));
      useNearWords(ref, true, () => ({ top: 200, bottom: 230, left: 1000, right: 1080 }));
      return <><div className="note-card rail open" ref={(el) => { if (el) el.getBoundingClientRect = () => /** @type {any} */ ({ left: 940 }); }} /><div data-testid="s" ref={(el) => { ref.current = el; if (el) Object.defineProperty(el, 'offsetWidth', { value: 500 }); }} /></>;
    };
    windowWith(true);
    expect(render(<Sheet />).getByTestId('s').style.getPropertyValue('--near-left')).toBe('428px');   // 940 - 12 - 500
  });
});

describe('app.css: a window with room', () => {
  const block = CSS.slice(CSS.indexOf('@media ' + ROOM + ' {'), CSS.indexOf('@keyframes roomIn'));
  it('asks the same query as ROOM, so a phone upright or on its side keeps its sheets', () => {
    expect(CSS).toContain('@media ' + ROOM + ' {');
    expect(ROOM).toMatch(/min-width: 768px.*min-height: 500px/);
  });
  it('menus read the place under their button, the mark and selection sheets the place by the words', () => {
    expect(block).toMatch(/\.more-menu\.rd-menu-sheet \{ top: var\(--near-top, 60px\); right: var\(--near-right, 8px\); bottom: auto;/);
    expect(block).toMatch(/\.rd-sheet \{ top: var\(--near-top, auto\); left: var\(--near-left, 0\);/);
  });
  // 2026-12-27: this block's own height for .rd-sheet undid the limit in a low window (1093x513: a 1366x768 laptop at 125 %),
  // and the sheet lay on the words it was for.
  it('the sheet of the chosen words keeps its limit there, so that they stay in sight above it', () => {
    expect(block).toMatch(/\.rd-sheet \{[^}]*max-height:/);
    expect(CSS).toMatch(/\n\s*\.sel-toolbar\.rd-sheet, [^{}]*\{ max-height: calc\(60vh \+ [^{}]*\}/);
  });
  it('sheets to pick from or answer stand in the middle, over a keyboard', () => {
    expect(block).toMatch(/\.select-sheet \{ top: 0; bottom: var\(--keyboard-height, 0px\); height: fit-content;[^}]*margin: auto;/);
    expect(block).toMatch(/\.note-sheet-overlay, \.nb-picker-overlay, \.link-sidebar-overlay, \.link-picker-overlay \{ align-items: center; \}/);
  });
});
