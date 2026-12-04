/* legend-fit.test.js — lw-ui-18: where the Scripture Web's key goes when the bottom bar cannot hold it.
   The key's line (nearby / far, cited in the Volumes, prophecy fulfilled) sat between the pills and the zoom
   in one unwrapped line about 590 px wide. Wider than about 560 px (no longer .sw-narrow, where it hides), any
   bar narrower than about 1000 px ran it over Filters, List, the zoom and Whole web (tools/e2e-textzoom
   tablet + side ledgers, 81 lines at 600-1024 and 640x360). */
import { describe, it, expect } from 'vitest';
import { legendPlace, lineNatural } from './legend-fit.js';

describe('legendPlace', () => {
  const bar = { pills: 266, end: 84, gap: 8 };
  it('keeps the key in the bar where pills + key + zoom fit side by side (a PC, a wide rotated phone)', () => {
    expect(legendPlace({ ...bar, bar: 1576, line: 587, compact: false })).toBe('bar');
    expect(legendPlace({ ...bar, bar: 776, line: 400, compact: true })).toBe('bar');
    // exactly full: still fits
    expect(legendPlace({ ...bar, bar: 266 + 8 + 587 + 8 + 84, line: 587, compact: false })).toBe('bar');
  });
  it('gives the key its own row above the bar on a tablet where it does not fit (720 px, Whole web shown)', () => {
    expect(legendPlace({ ...bar, bar: 696, line: 587, compact: false })).toBe('row');
    expect(legendPlace({ ...bar, end: 200, bar: 1000, line: 587, compact: false })).toBe('row');
  });
  it('lets the key\'s cues give way on a phone on its side (no height for a row; Filters holds the same toggles)', () => {
    expect(legendPlace({ ...bar, bar: 616, line: 400, compact: true })).toBe('cues-off');
  });
  it('says bar when nothing was measured (hidden key, no bar yet), so nothing moves on a guess', () => {
    expect(legendPlace({ ...bar, bar: 0, line: 587, compact: false })).toBe('bar');
    expect(legendPlace({ ...bar, bar: 696, line: 0, compact: false })).toBe('bar');
  });
});

describe('lineNatural', () => {
  it('sums the items side by side with the gap between them, wrapped or not', () => {
    expect(lineNatural([100, 200, 50], 14)).toBe(378);
    expect(lineNatural([120], 14)).toBe(120);
    expect(lineNatural([], 14)).toBe(0);
  });
});
