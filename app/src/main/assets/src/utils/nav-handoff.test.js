/* D2 — navHandoff tests.
   ─────────────────────────
   The typed one-shot navigation hand-off slots (utils/nav-handoff.js).
   Verifies the set / take / peek / clear / has contract, null handling,
   and that state lives on window so every bundle's module copy shares it.
*/

import { describe, it, expect, beforeEach } from 'vitest';
import { navHandoff } from './nav-handoff.js';

beforeEach(() => {
  navHandoff._resetForTests();
});

describe('navHandoff', () => {
  it('take reads AND clears (one-shot consume)', () => {
    navHandoff.set('pendingSearchQuery', 'hello');
    expect(navHandoff.take('pendingSearchQuery')).toBe('hello');
    // gone after take
    expect(navHandoff.peek('pendingSearchQuery')).toBeNull();
    expect(navHandoff.has('pendingSearchQuery')).toBe(false);
    expect(navHandoff.take('pendingSearchQuery')).toBeNull();
  });

  it('state is backed by window so separate module copies share it (cross-bundle)', () => {
    // Simulate a second bundle's module copy by operating directly on the
    // window-held backing Map the module reads/writes.
    navHandoff.set('pendingOpenNote', 'g9');
    expect(window.__navHandoffSlots.get('pendingOpenNote')).toBe('g9');
    // A write made "from the other bundle" (directly on the shared Map) is
    // visible through the navHandoff API.
    window.__navHandoffSlots.set('pendingOpenNote', 'g-other');
    expect(navHandoff.peek('pendingOpenNote')).toBe('g-other');
  });
});
