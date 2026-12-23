/* The phone's Back in Chrome (use-back-watch.js). jsdom has neither CloseWatcher nor the Navigation API, so both
   are small stand-ins here; the real pair was walked on the S22 (Chrome 159): Home with the player open, a page
   opened cold, and Songs > Pop > a song's sheet, all backed out of with no touch in between. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

/** @type {any[]} */
let held;
/** @type {(e: any) => void} */
let entry;
let back;
let useBackWatch;
/** A registry and listeners of its own for each test: the module never lets go of its own. */
let modalRegistry;
let heard = [];
const win = /** @type {any} */ (window);
const phoneBack = () => { const w = held[held.length - 1]; if (!w) return 'browser'; held.pop(); w.onclose(); return 'app'; };
const touch = () => document.dispatchEvent(new Event('pointerup'));

async function load({ ua = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/159.0.0.0 Mobile', watcher = true } = {}) {
  vi.resetModules();
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
  held = [];
  if (watcher) win.CloseWatcher = class { constructor() { held.push(this); } destroy() { held = held.filter((w) => w !== this); } };
  win.navigation = { addEventListener: (_t, fn) => { entry = fn; } };
  ({ modalRegistry } = await import('./use-modal-registry.js'));
  /** @type {any} */ (globalThis).modalRegistry = modalRegistry;
  const add = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation((/** @type {any[]} */ ...a) => { heard.push(a); return /** @type {any} */ (add)(...a); });
  back = vi.spyOn(history, 'back').mockImplementation(() => {});
  ({ useBackWatch } = await import('./use-back-watch.js'));
}

afterEach(() => {
  for (const a of heard.splice(0)) /** @type {any} */ (document).removeEventListener(...a);
  delete win.CloseWatcher; delete win.navigation; delete /** @type {any} */ (globalThis).modalRegistry;
  vi.restoreAllMocks();
});

describe('useBackWatch', () => {
  it('Back over Home closes what is open there, one press each, and then is the browser’s again', async () => {
    await load();
    renderHook(() => useBackWatch('home'));
    expect(held.length).toBe(0);
    const closed = [];
    modalRegistry.register({ id: 'player', dismiss: (how) => { closed.push('player ' + how); modalRegistry.unregister('player'); } });
    modalRegistry.register({ id: 'up-next', dismiss: (how) => { closed.push('up-next ' + how); modalRegistry.unregister('up-next'); } });
    expect(held.length).toBe(1);
    expect(phoneBack()).toBe('app');
    expect(phoneBack()).toBe('app');
    expect(closed).toEqual(['up-next back', 'player back']);
    expect(back).not.toHaveBeenCalled();
    expect(phoneBack()).toBe('browser');
  });

  it('a sheet closed by its own button lets go of Back; one that asks to stay keeps the next press', async () => {
    await load();
    renderHook(() => useBackWatch('home'));
    modalRegistry.register({ id: 'a', dismiss: () => {} });
    phoneBack();
    expect(held.length).toBe(1);
    modalRegistry.unregister('a');
    expect(held.length).toBe(0);
  });

  it('a page opened cold: the entry under it came with no touch, so Back goes through history.back()', async () => {
    await load();
    const { rerender } = renderHook(({ s }) => useBackWatch(s), { initialProps: { s: 'audio-library' } });
    entry({ navigationType: 'push' });
    expect(phoneBack()).toBe('app');
    expect(back).toHaveBeenCalledTimes(1);
    entry({ navigationType: 'traverse' });
    rerender({ s: 'home' });
    expect(phoneBack()).toBe('browser');
  });

  it('the entry a Back put back is caught too, and a touch hands Back to the browser', async () => {
    await load();
    renderHook(() => useBackWatch('volumes-home'));
    touch();
    entry({ navigationType: 'push' });
    expect(held.length).toBe(0);
    entry({ navigationType: 'traverse' });
    entry({ navigationType: 'push' });
    expect(held.length).toBe(1);
    touch();
    expect(held.length).toBe(0);
  });

  it('a sheet over a page with thin entries goes first, then the page', async () => {
    await load();
    renderHook(() => useBackWatch('audio-library-songs'));
    entry({ navigationType: 'push' });
    const dismiss = vi.fn(() => modalRegistry.unregister('sheet'));
    modalRegistry.register({ id: 'sheet', dismiss });
    phoneBack();
    expect(dismiss).toHaveBeenCalledWith('back');
    expect(back).not.toHaveBeenCalled();
    phoneBack();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('holds nothing at a computer, where Escape would close twice, or without CloseWatcher', async () => {
    for (const o of [{ ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/159.0.0.0' }, { watcher: false }]) {
      await load(o);
      const { unmount } = renderHook(() => useBackWatch('home'));
      modalRegistry.register({ id: 'a', dismiss: () => {} });
      expect(held.length).toBe(0);
      unmount();
      delete win.CloseWatcher;
    }
  });
});
