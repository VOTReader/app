import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareAndSay } from './copy-share.js';

const nav = /** @type {any} */ (navigator);
const g = /** @type {any} */ (globalThis);
afterEach(() => { delete nav.share; delete g.showToast; });

describe('shareAndSay', () => {
  it('is quiet where the phone took it or the reader closed it, and says so where nothing went', async () => {
    g.showToast = vi.fn();
    nav.share = async () => {};
    expect(await shareAndSay('x')).toBe('shared');
    nav.share = async () => { throw Object.assign(new Error('closed'), { name: 'AbortError' }); };
    expect(await shareAndSay('x')).toBe('cancelled');
    expect(g.showToast).not.toHaveBeenCalled();
    delete nav.share;   // no share sheet and, here, no clipboard
    expect(await shareAndSay('x')).toBe('failed');
    expect(g.showToast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Couldn’t share' }));
  });
});
