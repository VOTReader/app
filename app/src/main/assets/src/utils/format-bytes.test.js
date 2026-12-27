/* W2.5 — formatBytes tests. Pure unit tests; no DOM, no async. */

import { describe, it, expect } from 'vitest';
import { formatBytes, phoneSize } from './format-bytes.js';

describe('formatBytes', () => {
  it('formats bytes under 1 KB as plain bytes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1)).toBe('1 B');
    expect(formatBytes(999)).toBe('999 B');
  });

  it('formats KB scale with one decimal place', () => {
    expect(formatBytes(1000)).toBe('1.0 KB');
    expect(formatBytes(1500)).toBe('1.5 KB');
    expect(formatBytes(999e3)).toBe('999.0 KB');
  });

  it('formats MB scale with one decimal place', () => {
    expect(formatBytes(1e6)).toBe('1.0 MB');
    expect(formatBytes(47e6)).toBe('47.0 MB');
    expect(formatBytes(999e6)).toBe('999.0 MB');
  });

  it('formats GB scale with one decimal place', () => {
    expect(formatBytes(1e9)).toBe('1.0 GB');
    expect(formatBytes(2.4e9)).toBe('2.4 GB');
  });

  it('formats TB scale with one decimal place', () => {
    expect(formatBytes(1e12)).toBe('1.0 TB');
    expect(formatBytes(3.7e12)).toBe('3.7 TB');
  });

  // Sweep low (mw9): the unit was picked before rounding, so a size a hair under a unit read "1000.0 KB".
  it('a size that rounds up to 1000 of a unit is shown in the next unit', () => {
    expect(formatBytes(999949)).toBe('999.9 KB');
    expect(formatBytes(999951)).toBe('1.0 MB');
    expect(formatBytes(1e6 - 1)).toBe('1.0 MB');
    expect(formatBytes(1e9 - 1)).toBe('1.0 GB');
    expect(formatBytes(1e12 - 1)).toBe('1.0 TB');
  });

  // Your data showed both on one page: "of 10.0 GB" and, two rows down, "10.7 GB free".
  it('says the same size as phoneSize', () => {
    for (const n of [18.4e6, 10737418240, 1.199e12, 3.7e12]) expect(parseFloat(formatBytes(n))).toBeCloseTo(parseFloat(phoneSize(n)), n < 1e9 ? 0 : 1);
    expect(phoneSize(1.199e12)).toBe('1.2 TB');
  });

  it('returns "?" for null / undefined / negative / NaN / non-number inputs', () => {
    expect(formatBytes(null)).toBe('?');
    expect(formatBytes(undefined)).toBe('?');
    expect(formatBytes(-1)).toBe('?');
    expect(formatBytes(NaN)).toBe('?');
    expect(formatBytes(Infinity)).toBe('?');
    expect(formatBytes(/** @type {any} */ ('not a number'))).toBe('?');
  });
});
