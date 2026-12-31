// @ts-nocheck - fake IntersectionObserver
/* use-page-end: a plan's reading is checked off by this call, so it must come when the reader reached the end and never
   because a page flew past or was only opened. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { usePageEnd } from './use-page-end.js';

let see; const PLACE = { kind: 'bible', bookId: 'genesis', chapter: 1 };
beforeEach(() => {
  vi.useFakeTimers();
  see = null;
  vi.stubGlobal('IntersectionObserver', class { constructor(cb) { see = (on) => act(() => cb([{ isIntersecting: on }])); } observe() {} disconnect() { see = null; } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const column = () => { const c = document.createElement('div'); c.innerHTML = '<p>words</p><div class="reading-end"></div>'; return { current: c }; };
function mount(over = {}) {
  const onEnd = vi.fn(); const still = { current: { id: '', ms: 0 } };
  const at = (chapter = 1) => ({ inList: true, list: { id: 'plan:r1:0', onEnd }, place: { ...PLACE, chapter }, ...over });
  const hook = renderHook((p) => usePageEnd(p), { initialProps: { at: at(), id: 'a', column: column(), still } });
  return { onEnd, still, hook, at, leave: (id, forward) => act(() => hook.result.current({ id }, forward)) };
}
const pass = (ms) => act(() => { vi.advanceTimersByTime(ms); });

describe('usePageEnd', () => {
  it('says so once the end has been on screen for a second, once per visit', () => {
    const { onEnd } = mount();
    see(true); pass(900); expect(onEnd).not.toHaveBeenCalled();
    pass(200); expect(onEnd).toHaveBeenCalledWith(PLACE);
    see(false); see(true); pass(3000); expect(onEnd).toHaveBeenCalledTimes(1);
  });
  it('an end that only passed by does not count, nor one behind another app', () => {
    const { onEnd } = mount();
    see(true); pass(400); see(false); pass(3000); expect(onEnd).not.toHaveBeenCalled();
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    see(true); pass(3000); expect(onEnd).not.toHaveBeenCalled();
    vis.mockRestore();
  });
  it('turning on from its end counts; a page that flew past, and turning back, do not', () => {
    const { onEnd, still, leave } = mount();
    leave('a', true); expect(onEnd).not.toHaveBeenCalled();                      // it never came to rest
    still.current = { id: 'a', ms: 900 }; leave('a', false); expect(onEnd).not.toHaveBeenCalled();
    leave('a', true); expect(onEnd).toHaveBeenCalledTimes(1);
  });
  /** A page 700 high whose text (or the box given) ends at `bottom`. */
  const tall = (html, ends) => {
    const col = document.createElement('div'); col.innerHTML = html;
    Object.defineProperty(col, 'clientHeight', { value: 700 }); col.getBoundingClientRect = () => ({ bottom: 760 });
    for (const [sel, bottom] of Object.entries(ends)) col.querySelector(sel).getBoundingClientRect = () => ({ bottom });
    return { current: col };
  };
  const turnOn = (column) => {
    const onEnd = vi.fn();
    const hook = renderHook((p) => usePageEnd(p), { initialProps: { at: { inList: true, list: { id: 'plan:r1:0', onEnd }, place: PLACE }, id: 'a', column, still: { current: { id: 'a', ms: 5000 } } } });
    act(() => hook.result.current({ id: 'a' }, true));
    return onEnd.mock.calls.length;
  };
  it('looking through a day by turning its pages reads none of them: only a turn from the last lines counts', () => {
    const page = '<p>words</p><div class="reading-end"></div>';
    expect(turnOn(tall(page, { '.reading-end': 7400 }))).toBe(0);
    expect(turnOn(tall(page, { '.reading-end': 1000 }))).toBe(0);
    expect(turnOn(tall(page, { '.reading-end': 900 }))).toBe(1);
    expect(turnOn(tall(page, { '.reading-end': -300 }))).toBe(1);
  });
  it('a chapter with study notes under it ends with its last verse', () => {
    const page = '<div class="verses-block"><span class="verse">1</span><span class="verse" id="z">2</span></div><p>notes</p><div class="reading-end"></div>';
    expect(turnOn(tall(page, { '#z': 700, '.reading-end': 6000 }))).toBe(1);
    expect(turnOn(tall(page, { '#z': 3000, '.reading-end': 6000 }))).toBe(0);
  });
  it('turning on from a page whose text never came does not count', () => {
    const onEnd = vi.fn(), col = document.createElement('div'); col.innerHTML = '<div class="route-fallback" role="alert">You’re offline</div>';
    const hook = renderHook((p) => usePageEnd(p), { initialProps: { at: { inList: true, list: { id: 'plan:r1:0', onEnd }, place: PLACE }, id: 'a', column: { current: col }, still: { current: { id: 'a', ms: 9000 } } } });
    act(() => hook.result.current({ id: 'a' }, true)); expect(onEnd).not.toHaveBeenCalled();
    col.innerHTML = '<p>words</p>'; act(() => hook.result.current({ id: 'a' }, true)); expect(onEnd).toHaveBeenCalledTimes(1);
  });
  it('the next page is a visit of its own', () => {
    const { onEnd, hook, at } = mount();
    see(true); pass(1100);
    hook.rerender({ at: at(2), id: 'b', column: column(), still: { current: { id: '', ms: 0 } } });
    see(true); pass(1100);
    expect(onEnd.mock.calls.map((c) => c[0].chapter)).toEqual([1, 2]);
  });
  it('the first page a reader opens, its text still on the way: its end is found when it comes', () => {
    const onEnd = vi.fn(), empty = { current: null };
    renderHook((p) => usePageEnd(p), { initialProps: { at: { inList: true, list: { id: 'plan:r1:0', onEnd }, place: PLACE }, id: 'a', column: empty, still: { current: { id: '', ms: 0 } } } });
    pass(600); expect(see).toBeNull();
    empty.current = column().current; pass(1500);
    see(true); pass(1100); expect(onEnd).toHaveBeenCalledTimes(1);
  });
  it('a page that stands whole on the screen shows its end as it opens: it is read once its words can have been', () => {
    const short = () => { const c = column(); c.current.innerHTML = '<span data-hl-key="bible:psalms:131:1">' + 'word '.repeat(60) + '</span><div class="reading-end"></div>'; return c; };
    const open = (/** @type {any} */ col, ms) => {
      const onEnd = vi.fn(), still = { current: { id: 'a', ms } };
      const hook = renderHook((p) => usePageEnd(p), { initialProps: { at: { inList: true, list: { id: 'plan:r1:0', onEnd }, place: PLACE }, id: 'a', column: col, still } });
      return { onEnd, on: () => act(() => hook.result.current({ id: 'a' }, true)) };
    };
    const a = open(short()); see(true); pass(5900); expect(a.onEnd, 'only opened').not.toHaveBeenCalled(); pass(200); expect(a.onEnd).toHaveBeenCalledTimes(1);
    const b = open(short(), 5900); b.on(); expect(b.onEnd, 'leafed past').not.toHaveBeenCalled();
    const c = open(short(), 6100); c.on(); expect(c.onEnd).toHaveBeenCalledTimes(1);
    const down = short(); down.current.scrollTop = 900;   // the end of a longer page: he has come down to it
    const d = open(down); see(true); pass(1100); expect(d.onEnd).toHaveBeenCalledTimes(1);
  });
  it('reading outside a list tells nobody and watches nothing', () => {
    const { onEnd, still, leave } = mount({ inList: false });
    expect(see).toBeNull(); still.current = { id: 'a', ms: 900 }; leave('a', true); expect(onEnd).not.toHaveBeenCalled();
  });
});
