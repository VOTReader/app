/* A page inside a page, with the browser's own entries and the Back router as the app joins them. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useInnerBack } from './use-inner-back.js';
import { useAndroidBack } from './use-android-back.js';
import { useHistorySync, _resetHistoryEntries } from './use-history-sync.js';
import { modalRegistry } from './use-modal-registry.js';

const w = /** @type {any} */ (window);
const nav = (/** @type {string} */ screen) => ({ screen, bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, genreId: null, gardenPage: null });
let pushes = 0, leave = /** @type {any} */ (null);
const pop = () => act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { n: history.state.n - 1 } })); });

beforeEach(() => {
  _resetHistoryEntries(); modalRegistry._reset(); history.replaceState(null, ''); pushes = 0;
  const push = history.pushState.bind(history);
  vi.spyOn(history, 'pushState').mockImplementation((...a) => { pushes++; push(...a); });
  leave = vi.spyOn(history, 'go').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); modalRegistry._reset(); _resetHistoryEntries(); delete w.__votOpening; delete w.__historyReady; delete w.__screenBack; });

/** A screen with pages inside it, `at` of them open. */
function pages(/** @type {string} */ screen, at = 0) {
  return renderHook(() => {
    const [depth, setDepth] = React.useState(at);
    useInnerBack(depth ? () => setDepth(depth - 1) : null, depth);
    useHistorySync(nav(screen));
    useAndroidBack(/** @type {any} */ ({ screen, goNavOrigin: () => {}, goHome: () => {}, cancelDwell: () => {}, setScreen: () => {}, getStudyById: () => null }));
    return { depth, open: () => setDepth((d) => d + 1), up: () => setDepth((d) => d - 1) };
  }).result;
}

describe('a page inside a page has a Back of its own in the browser', () => {
  // 2026-12-31: a friend's plan link, "Pace", and Back: the app was gone.
  it('on the page a link opened: Back is that page, and the next one the chat', () => {
    w.__votOpening = { el: document.createElement('div') };
    const r = pages('reading-plans');
    w.__votOpening.el = null;
    expect(pushes).toBe(0);
    act(() => r.current.open());
    expect(pushes).toBe(1);
    pop();
    expect(r.current.depth).toBe(0);
    expect(leave).not.toHaveBeenCalled();
    expect(pushes, 'no entry put under the link’s page').toBe(1);
  });

  it('and with one gone back by the arrow, Back is still the chat', () => {
    w.__votOpening = { el: document.createElement('div') };
    const r = pages('reading-plans');
    w.__votOpening.el = null;
    for (let i = 0; i < 3; i++) { act(() => r.current.open()); act(() => r.current.up()); }
    expect(pushes).toBe(1);
    pop();
    expect(leave).toHaveBeenCalledWith(-1);
  });

  it('a sheet over it: the sheet, the page, one Back each', () => {
    w.__votOpening = { el: document.createElement('div') };
    const r = pages('reading-plans');
    w.__votOpening.el = null;
    act(() => r.current.open());
    const dismiss = vi.fn(() => modalRegistry.unregister('sheet'));
    modalRegistry.register({ id: 'sheet', dismiss });
    expect(pushes).toBe(2);
    pop();
    expect(dismiss).toHaveBeenCalled();
    expect(r.current.depth).toBe(1);
    pop();
    expect(r.current.depth).toBe(0);
    expect(leave).not.toHaveBeenCalled();
  });

  it('two deep: each opens with its own, so no Back has to put one back', () => {
    const r = pages('settings');
    const own = pushes;
    act(() => r.current.open()); act(() => r.current.open());
    expect(pushes).toBe(own + 2);
    pop(); pop();
    expect(r.current.depth).toBe(0);
    expect(pushes).toBe(own + 2);
  });

  it('a screen that comes up inside is the one step it was', () => {
    pages('settings', 1);
    expect(pushes).toBe(1);   // the page's own
  });
});
