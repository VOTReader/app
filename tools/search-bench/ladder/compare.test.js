/**
 * tools/search-bench/ladder/compare.test.js — the paired comparison of two ladder runs (compare.mjs).
 */

import { describe, it, expect } from 'vitest';
import { mcnemarExact, compareRuns, formatCompare } from './compare.mjs';

describe('mcnemarExact', () => {
  it('no discordant pairs: p = 1', () => {
    expect(mcnemarExact(0, 0)).toBe(1);
  });
  it('matches the two-sided binomial by hand', () => {
    // n = 5, k = 0: 2 * (1/32)
    expect(mcnemarExact(5, 0)).toBeCloseTo(0.0625, 10);
    // n = 10, k = 1: 2 * (1 + 10) / 1024
    expect(mcnemarExact(1, 9)).toBeCloseTo(22 / 1024, 10);
    // symmetric in wins and losses, and capped at 1
    expect(mcnemarExact(9, 1)).toBeCloseTo(mcnemarExact(1, 9), 12);
    expect(mcnemarExact(3, 3)).toBe(1);
  });
  it('stays finite for a big n', () => {
    const p = mcnemarExact(600, 400);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1e-9);
  });
});

const r = (id, tier, pass, extra = {}) => ({ id, tier, pass, held: false, split: 'train', ...extra });

describe('compareRuns', () => {
  const A = [r('d01-1', 'd01', true), r('d01-2', 'd01', false), r('d02-1', 'd02', true), r('d02-2', 'd02', true, { split: 'dev' }),
    r('d09-9', 'd09', false, { held: true }), r('d09-8', 'd09', true, { held: true }), r('only-a', 'd03', true)];
  const B = [r('d01-1', 'd01', true), r('d01-2', 'd01', true), r('d02-1', 'd02', false), r('d02-2', 'd02', true, { split: 'dev' }),
    r('d09-9', 'd09', true, { held: true }), r('d09-8', 'd09', true, { held: true })];
  const cmp = compareRuns(A, B);
  it('pairs open rows by id: wins, losses, ties per level and overall', () => {
    expect(cmp.level.d01).toMatchObject({ n: 2, wins: 1, losses: 0, ties: 1 });
    expect(cmp.level.d02).toMatchObject({ n: 2, wins: 0, losses: 1, ties: 1 });
    expect(cmp.overall).toMatchObject({ n: 4, wins: 1, losses: 1, ties: 2, p: 1 });
    expect(cmp.unpaired).toBe(1);
  });
  it('sealed rows only as counts, never in a level', () => {
    expect(cmp.level.d09).toBeUndefined();
    expect(cmp.sealed).toEqual({ a: { n: 2, pass: 1 }, b: { n: 2, pass: 2 } });
    const text = formatCompare(cmp).join('\n');
    expect(text).toContain('sealed: A 1/2, B 2/2');
    expect(text).not.toContain('d09');
  });
  it('--split keeps one split', () => {
    expect(compareRuns(A, B, { split: 'dev' }).overall).toMatchObject({ n: 1, ties: 1 });
  });
});
