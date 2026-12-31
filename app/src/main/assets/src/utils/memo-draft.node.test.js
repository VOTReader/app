// @vitest-environment node
// @ts-nocheck — a fake store and size-only blobs
/* memo-draft with no document or window: start/stop guard both listeners, so the
   same code can run where there is no page (a worker, a test rig). The jsdom
   suite cannot stub document/window away (unforgeable in the fast pool), so
   this file runs in the node environment instead. */
import { describe, it, expect, vi } from 'vitest';
import { createMemoDraft } from './memo-draft.js';

describe('memo-draft: no page', () => {
  it('start and stop work with no document or window', async () => {
    expect(typeof document).toBe('undefined');
    expect(typeof window).toBe('undefined');
    const store = { put: vi.fn(() => Promise.resolve('m1')), delete: vi.fn(() => Promise.resolve()) };
    const d = createMemoDraft({
      store, owner: 'j1', everyMs: 1000,
      snapshot: () => ({ blob: { size: 100, type: 'audio/webm' }, durMs: 2000, mime: 'audio/webm' }),
    });
    d.start();
    await d.flush();
    expect(store.put).toHaveBeenCalledTimes(1);
    await expect(d.stop()).resolves.toBe('m1');
  });
});
