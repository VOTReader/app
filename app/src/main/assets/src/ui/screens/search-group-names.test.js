/* intuit-fix #82: Search grouped results under names the Volumes page does not use ("Lord's Little Flock", "Holy Days"
   beside "Letters to The Lord's Little Flock", "Regarding The Holy Days"). Each collection the Volumes page lists is
   named the same in Search's group headings (SRCH_GROUP_META, index.html). */
import { describe, it, expect } from 'vitest';
// @ts-ignore -- no node types in this tsconfig
import { readFileSync } from 'node:fs';
// @ts-ignore -- no node types in this tsconfig
import { resolve, dirname } from 'node:path';
// @ts-ignore -- no node types in this tsconfig
import { fileURLToPath } from 'node:url';
import { COL_BY_KEY, READING_CHAIN } from '../../data/scripture-resolution.js';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(resolve(here, '../../../index.html'), 'utf8');

const m = html.match(/const SRCH_GROUP_META = (\{[\s\S]*?\n\});/);
const meta = m && new Function('return ' + m[1])();

describe('Search group names match the Volumes page', () => {
  it('lists the study notes and headings after every collection (Corbin 2026-10-23)', () => {
    expect(meta.notes.label).toBe('Study notes and headings');
    for (const k of Object.keys(meta)) if (k !== 'notes' && k !== 'other') expect(meta.notes.order, k).toBeGreaterThan(meta[k].order);
  });
  it('names every listed collection the way the Volumes page does', () => {
    for (const k of READING_CHAIN) {
      const c = COL_BY_KEY.get(k);
      expect(meta[c.searchVolId] && meta[c.searchVolId].label, k).toBe(c.label);
    }
  });
});
