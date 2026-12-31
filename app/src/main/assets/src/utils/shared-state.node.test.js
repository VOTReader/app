// @vitest-environment node
// @ts-nocheck — reads the bridge slot off globalThis
/* shared-state with no window: the bridge slot lives on globalThis instead, so
   copies in a worker (or a test rig) still share one state per name. The jsdom
   suite cannot stub window away (unforgeable in the fast pool), so this file
   runs in the node environment instead. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { sharedState } from './shared-state.js';

describe('sharedState with no window', () => {
  afterEach(() => { delete globalThis.__votShared; });

  it('keeps the one state on globalThis and hands every caller the same object', () => {
    expect(typeof window).toBe('undefined');
    const make = vi.fn(() => ({ n: 0 }));
    const a = sharedState('t-node', make);
    const b = sharedState('t-node', make);
    expect(a).toBe(b);
    expect(make).toHaveBeenCalledTimes(1);
    expect(globalThis.__votShared['t-node']).toBe(a);
  });
});
