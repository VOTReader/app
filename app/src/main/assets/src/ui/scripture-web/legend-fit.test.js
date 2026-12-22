/* legend-fit.test.js — lw-ui-18: where the Scripture Web's key goes when the bottom bar cannot hold it.
   The key's line (nearby / far, cited in the Volumes, prophecy fulfilled) sat between the pills and the zoom
   in one unwrapped line about 590 px wide. Wider than about 560 px (no longer .sw-narrow, where it hides), any
   bar narrower than about 1000 px ran it over Filters, List, the zoom and Whole web (tools/e2e-textzoom
   tablet + side ledgers, 81 lines at 600-1024 and 640x360). */
import { describe, it, expect } from 'vitest';
import { legendPlace, lineNatural } from './legend-fit.js';

describe('legendPlace', () => {
  const bar = { pills: 266, end: 84, gap: 8, between: 14 };
  const key = [250, 159, 150]; // 587 with the margins
  const phoneKey = [110, 135, 130]; // 403
  it('keeps the key in the bar where pills + key + zoom fit side by side (a PC, a wide rotated phone)', () => {
    expect(legendPlace({ ...bar, bar: 1576, cues: key, compact: false })).toBe('bar');
    expect(legendPlace({ ...bar, bar: 791, cues: phoneKey, compact: true })).toBe('bar');
    // exactly full: still fits
    expect(legendPlace({ ...bar, bar: 266 + 8 + 587 + 8 + 84, cues: key, compact: false })).toBe('bar');
  });
  it('gives the key its own row above the bar on a tablet where it does not fit (720 px, Whole web shown)', () => {
    expect(legendPlace({ ...bar, bar: 696, cues: key, compact: false })).toBe('row');
    expect(legendPlace({ ...bar, end: 200, bar: 1000, cues: key, compact: false })).toBe('row');
  });
  it('keeps the cues that fit on a phone on its side, the first first, and none where not one does', () => {
    // 360 x 780 (a Galaxy S22): the whole key went, and with it what near and far look like
    expect(legendPlace({ ...bar, bar: 756, cues: phoneKey, compact: true })).toBe('cues-2');
    expect(legendPlace({ ...bar, bar: 616, cues: phoneKey, compact: true })).toBe('cues-1');
    expect(legendPlace({ ...bar, bar: 460, cues: phoneKey, compact: true })).toBe('cues-off');
    // My Web's key has two cues
    expect(legendPlace({ ...bar, bar: 500, cues: [100, 90], compact: true })).toBe('cues-1');
  });
  it('lifts the credit over the bar on a phone whose bar has no room for its longest word (a verse open, an iPhone in Safari)', () => {
    // 664 px long, a card open and zoomed: pills 136 and Whole web + zoom 192 in a bar of 354; its cues are not laid out
    expect(legendPlace({ pills: 136, end: 192, gap: 8, bar: 354, cues: [0, 0, 0], compact: true })).toBe('legend-up');
    // a Galaxy S22 (780 px): the credit wraps in the bar as it did
    expect(legendPlace({ pills: 136, end: 192, gap: 8, bar: 421, cues: [0, 0, 0], compact: true })).toBe('bar');
  });
  it('says bar when nothing was measured (hidden key, no bar yet), so nothing moves on a guess', () => {
    expect(legendPlace({ ...bar, bar: 0, cues: key, compact: false })).toBe('bar');
    expect(legendPlace({ ...bar, bar: 696, cues: [0, 0, 0], compact: false })).toBe('bar');
  });
});

describe('lineNatural', () => {
  it('sums the items side by side with the gap between them, wrapped or not', () => {
    expect(lineNatural([100, 200, 50], 14)).toBe(378);
    expect(lineNatural([120], 14)).toBe(120);
    expect(lineNatural([], 14)).toBe(0);
  });
});
