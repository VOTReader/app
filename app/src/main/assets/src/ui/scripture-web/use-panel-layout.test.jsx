// @ts-nocheck
/* Where the panel stands and what it takes of the web (spec section 3, Q12), then the hooks and the
   page's own chrome on a root of a given size. */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { panelLayout, coverOf, usePanelLayout, usePanelCover, paintCover, SHEET_BELOW } from './use-panel-layout.js';

describe('panelLayout: a column to read a verse in, the rest the web\'s', () => {
  it('docked, 36 % between 400 and 560 px', () => {
    expect(panelLayout(1600, 900)).toMatchObject({ panelW: 560, compact: false, sheet: false, narrow: false, gutter: 24 });
    expect(panelLayout(1366, 768).panelW).toBe(492);
    expect(panelLayout(2560, 1440).panelW).toBe(560);
    expect(panelLayout(1000, 700).panelW).toBe(400);
  });

  it('on a phone held sideways (root height <= 500) 43 % between 280 and 380: the web keeps more than half', () => {
    expect(panelLayout(915, 412)).toMatchObject({ panelW: 380, compact: true, sheet: false, gutter: 16 });
    expect(panelLayout(640, 360).panelW).toBe(280);
    expect(panelLayout(1600, 500).compact).toBe(true);
    expect(panelLayout(1600, 501).compact).toBe(false);
    for (const [w, h] of [[640, 360], [780, 360], [891, 411], [915, 412]]) expect(panelLayout(w, h).panelW / w, w + ' wide').toBeLessThan(0.45);
  });

  it('narrow, or a tablet held up, it is a sheet at the foot, half the height at most', () => {
    expect(panelLayout(SHEET_BELOW - 1, 800)).toMatchObject({ sheet: true, narrow: true, panelW: SHEET_BELOW - 1, sheetH: 400 });
    expect(panelLayout(SHEET_BELOW, 400)).toMatchObject({ sheet: false, narrow: true });
    expect(panelLayout(768, 1024)).toMatchObject({ sheet: true, narrow: false, panelW: 768, sheetH: 512 });
    expect(panelLayout(400, 1200).sheetH).toBe(560);
    expect(panelLayout(1024, 1366).sheet, 'a large tablet held up has the width to share').toBe(false);
  });

  // an iPhone SE in Safari is a root 553 x 375: half of that height to a sheet left the web its buttons and no threads
  it('a phone on its side has no height to share: docked from 480 px, and there the web\'s switch steps aside', () => {
    expect(panelLayout(553, 375)).toMatchObject({ sheet: false, tight: true, panelW: 280 });
    expect(panelLayout(480, 320).sheet).toBe(false);
    expect(panelLayout(479, 320)).toMatchObject({ sheet: true, tight: false });
    expect(panelLayout(540, 520), 'a small window with the height keeps its sheet').toMatchObject({ sheet: true, tight: false });
    expect(panelLayout(616, 360).tight, 'a small phone in a browser tab').toBe(true);
    expect(panelLayout(664, 390).tight, 'an iPhone 14 in Safari holds the switch').toBe(false);
    expect(panelLayout(1000, 700).tight).toBe(false);
  });

  it('an unmeasured root has no layout', () => {
    expect(panelLayout(0, 600)).toBeNull();
    expect(panelLayout(800, 0)).toBeNull();
  });

  it('coverOf is the docked width, or the sheet height, and nothing while closed', () => {
    expect(coverOf(panelLayout(1600, 900), true)).toEqual({ right: 560, bottom: 0 });
    expect(coverOf(panelLayout(1600, 900), false)).toEqual({ right: 0, bottom: 0 });
    expect(coverOf(panelLayout(500, 800), true)).toEqual({ right: 0, bottom: 400 });
    expect(coverOf(null, true)).toEqual({ right: 0, bottom: 0 });
  });
});

/** A root element of a given size (jsdom lays nothing out). */
function rootOf(w, h) {
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => w });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => h });
  document.body.appendChild(el);
  return el;
}

describe('the hooks', () => {
  it('usePanelLayout reads the root', () => {
    const wrapRef = { current: rootOf(1600, 900) };
    const { result } = renderHook(() => usePanelLayout(wrapRef));
    expect(result.current.layout).toMatchObject({ w: 1600, h: 900, panelW: 560 });
    wrapRef.current.remove();
  });

  it('usePanelCover tells the camera what the panel takes, and gives the panel its size', () => {
    const el = rootOf(1600, 900);
    const wrapRef = { current: el };
    const coverTo = vi.fn();
    const wide = panelLayout(1600, 900), upright = panelLayout(500, 800);
    const { rerender } = renderHook(({ open, layout }) => usePanelCover({ layout, open, coverTo, wrapRef }),
      { initialProps: { open: false, layout: null } });
    expect(coverTo, 'nothing before the root is measured').not.toHaveBeenCalled();
    rerender({ open: false, layout: wide });
    expect(coverTo).toHaveBeenLastCalledWith({ right: 0, bottom: 0 }, false);
    expect(el.style.getPropertyValue('--sw-panel-w')).toBe('560px');
    rerender({ open: true, layout: wide });
    expect(coverTo).toHaveBeenLastCalledWith({ right: 560, bottom: 0 }, false);
    // the root turned under the open panel: told at once, no slide
    rerender({ open: true, layout: upright });
    expect(coverTo).toHaveBeenLastCalledWith({ right: 0, bottom: 400 }, true);
    expect(el.style.getPropertyValue('--sw-sheet-h')).toBe('400px');
    el.remove();
  });
});

describe('paintCover: the page\'s chrome keeps to the view, and the panel slides by the same number', () => {
  const page = () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="sw-area"></div><div class="sw-panel"></div><div class="sw-filter-sheet"></div>';
    return { root, area: root.querySelector('.sw-area'), panel: root.querySelector('.sw-panel'), filters: root.querySelector('.sw-filter-sheet') };
  };
  it('half way in, the chrome gives up half and the panel stands the other half off its place', () => {
    const { root, area, panel, filters } = page();
    paintCover(root, area, { right: 190, bottom: 0 }, { right: 380, bottom: 0 });
    expect(area.style.right).toBe('190px');
    expect(area.style.getPropertyValue('--sw-cover-right')).toBe('190px');
    expect(panel.style.transform).toBe('translate(190px,0px)');
    expect(filters.style.transform).toBe('translate(190px,0px)');
    paintCover(root, area, { right: 380, bottom: 0 }, { right: 380, bottom: 0 });
    expect(area.style.right).toBe('380px');
    expect(panel.style.transform, 'landed: no transform left to blur its text').toBe('');
  });
  it('a sheet comes up from the foot; closed, the chrome has the whole root again', () => {
    const { root, area, panel } = page();
    paintCover(root, area, { right: 0, bottom: 100 }, { right: 0, bottom: 400 });
    expect(area.style.bottom).toBe('100px');
    expect(panel.style.transform).toBe('translate(0px,300px)');
    paintCover(root, area, { right: 0, bottom: 0 }, { right: 0, bottom: 0 });
    expect(area.style.right + area.style.bottom).toBe('');
    expect(() => paintCover(null, null, { right: 0, bottom: 0 }, { right: 0, bottom: 0 })).not.toThrow();
  });
});
