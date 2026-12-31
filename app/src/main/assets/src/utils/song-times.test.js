// @ts-nocheck
/* song-times: when a song sings each line, where the published words do not say it. A wrong read here puts the light, and a
   tap, on another line of the letter. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as TABLE from './song-times-table.js';
import { hasSungLines, shortTimes, sungTimes } from './song-times.js';
import { shortId } from './song-sort.js';

const A = 'a1b2c3d4e5f6', B = 'b1b2c3d4e5f6';
/** The reader over another table. */
const reader = async (whole, inside = '') => {
  vi.resetModules();
  vi.doMock('./song-times-table.js', () => ({ SUNG_LINES: whole, SUNG_INSIDE: inside }));
  return import('./song-times.js');
};
afterEach(() => { vi.doUnmock('./song-times-table.js'); vi.resetModules(); });

describe('song-times', () => {
  it('reads back what was written: lines passed over, sung again, after a long rest, in a long letter', async () => {
    const at = [{ c: 3, s: 0.25 }, { c: 4, s: 4 }, { c: 6, s: 9.5 }, { c: 6, s: 60 }, { c: 7, s: 75.5 }, { c: 0, s: 91 }, { c: 130, s: 400.25 }];
    const { sungTimes: read } = await reader(shortTimes(B, 5, [{ c: 0, s: 1 }]) + ' ' + shortTimes(A, 133, at));
    expect(read(A)).toEqual({ n: 133 % 64, inside: false, at });
    expect(read(B).at).toEqual([{ c: 0, s: 1 }]);
  });

  it('rounds to a quarter of a second, and never adds the rounding up', async () => {
    const at = Array.from({ length: 40 }, (_, c) => ({ c, s: (c + 1) * 3.1 }));
    const { sungTimes: read } = await reader(shortTimes(A, 40, at));
    read(A).at.forEach((x, i) => expect(Math.abs(x.s - at[i].s)).toBeLessThanOrEqual(0.125 + 1e-9));
  });

  it('says of which songs every line is known, and of which only those inside a published one', async () => {
    const t = await reader(shortTimes(A, 2, [{ c: 0, s: 1 }]), shortTimes(B, 2, [{ c: 0, s: 1 }]));
    expect([t.hasSungLines(A), t.hasSungLines(B), t.hasSungLines('c1b2c3d4e5f6')]).toEqual([true, false, false]);
    expect(t.sungTimes(B).inside).toBe(true);
    expect(t.sungTimes('c1b2c3d4e5f6')).toBeNull();
  });

  it('the app\'s own table: each song once, its lines one after another within the song', () => {
    const pieces = [TABLE.SUNG_LINES, TABLE.SUNG_INSIDE].flatMap((t) => t.split(' '));
    expect(new Set(pieces.map((p) => p.slice(0, 4))).size).toBe(pieces.length);
    expect(hasSungLines('1c8e2e3ff254')).toBe(true);          // The Alarm of War, published without any words
    expect(TABLE.SUNG_LINES).toContain(shortId('1c8e2e3ff254'));
    const { at } = sungTimes('1c8e2e3ff254');
    expect(at[0].c).toBeGreaterThan(40);
    at.forEach((x, i) => { if (i) expect(x.s).toBeGreaterThan(at[i - 1].s); expect(x.s).toBeLessThan(183); });
  });
});
