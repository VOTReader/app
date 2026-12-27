// @ts-nocheck — reads index.html as text with node APIs, as HydrationGate.boot-splash.test.jsx
/* "Try one of these" (SrchStart.jsx): ten at a time out of index.html's two pools, others every six hours. */
import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SrchPicks, picksAt } from './SrchStart.jsx';

const html = fs.readFileSync('app/src/main/assets/index.html', 'utf8');
const at = html.indexOf('const SRCH_QUICK_PICKS = ');
const POOLS = new Function(html.slice(at, html.indexOf('};', at) + 2) + ' return SRCH_QUICK_PICKS;')();
const OF = { volumes: POOLS.volumes.split('|'), scriptures: POOLS.scriptures.split('|') };
const HOUR = 3600000;
const at1 = (/** @type {number} */ i) => new Date(2026, 11, 26 + Math.floor(i / 4), 6 * (i % 4) + 1).getTime();   // an hour into each turn, by the local clock
const noon = new Date(2026, 11, 26, 12).getTime();
const turns = Array.from({ length: 300 }, (_, i) => at1(i));
const count = (ten, pool) => ten.filter((q) => pool.includes(q)).length;

beforeEach(() => { globalThis.SRCH_QUICK_PICKS = POOLS; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('the ten offered', () => {
  it('are seven of the Volumes and three of the Bible; on a side, ten of that side', () => {
    for (const t of turns) {
      const ten = picksAt(t, 'all');
      expect([new Set(ten).size, count(ten, OF.volumes), count(ten, OF.scriptures)]).toEqual([10, 7, 3]);
      for (const side of ['volumes', 'scriptures']) expect(count([...new Set(picksAt(t, side))], OF[side])).toBe(10);
    }
    expect(picksAt(noon, 'here')).toEqual(picksAt(noon, 'all'));
  });

  it('are others at midnight, six, noon and six, and the same ones between', () => {
    expect(picksAt(noon + 6 * HOUR - 1, 'all')).toEqual(picksAt(noon, 'all'));
    for (const side of ['all', 'volumes', 'scriptures']) expect(count(picksAt(noon - 1, side), picksAt(noon, side)), side).toBe(0);
  });

  it('come round, every one, within six days', () => {
    expect(new Set(turns.slice(0, 23).flatMap((t) => picksAt(t, 'all'))).size).toBe(OF.volumes.length + OF.scriptures.length);
  });

  it('are short, and none is in both pools or twice in one', () => {
    const all = [...OF.volumes, ...OF.scriptures];
    expect(new Set(all.map((q) => q.toLowerCase())).size).toBe(all.length);
    expect(all.filter((q) => q.length > 25 || q !== q.trim())).toEqual([]);
  });
});

it('the ten change when the page is come back to, not while it is looked at', () => {
  vi.useFakeTimers({ now: noon });
  const { container } = render(<SrchPicks side="all" onPick={() => {}} />);
  const shown = () => [...container.querySelectorAll('.srch-quick-chip')].map((c) => c.textContent);
  expect(shown()).toEqual(picksAt(noon, 'all'));
  vi.advanceTimersByTime(7 * HOUR);
  expect(shown()).toEqual(picksAt(noon, 'all'));
  fireEvent(document, new Event('visibilitychange'));
  expect(shown()).toEqual(picksAt(noon + 7 * HOUR, 'all'));
});
