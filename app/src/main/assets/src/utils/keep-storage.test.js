import { describe, it, expect, vi, afterEach } from 'vitest';
import { askToKeepStorage } from './keep-storage.js';

const G = /** @type {any} */ (globalThis);
const storage = (/** @type {any} */ v) => Object.defineProperty(window.navigator, 'storage', { configurable: true, value: v });
const on = (/** @type {string} */ p) => { G.StorageHealth = { getPlatform: () => p }; };
afterEach(() => { delete G.StorageHealth; storage(undefined); });

describe('askToKeepStorage', () => {
  it('asks on Chrome, Edge, a Home Screen iPhone and a browser it cannot name', async () => {
    for (const p of ['chrome', 'edge', 'safari-pwa', 'unknown']) {
      const persist = vi.fn(async () => true); storage({ persist }); on(p);
      expect(await askToKeepStorage(), p).toBe(true);
      expect(persist, p).toHaveBeenCalledTimes(1);
    }
  });
  it('never asks in a Safari tab (the 7 days still apply) or on Firefox (a prompt)', async () => {
    for (const p of ['safari-tab', 'firefox']) {
      const persist = vi.fn(async () => true); storage({ persist }); on(p);
      expect(await askToKeepStorage(), p).toBeNull();
      expect(persist, p).not.toHaveBeenCalled();
    }
  });
  it('says no when refused, and null where it cannot ask or the ask fails', async () => {
    storage({ persist: async () => false }); expect(await askToKeepStorage()).toBe(false);
    storage({}); expect(await askToKeepStorage()).toBeNull();
    storage(undefined); expect(await askToKeepStorage()).toBeNull();
    storage({ persist: async () => { throw new Error('no'); } }); expect(await askToKeepStorage()).toBeNull();
  });
});
