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

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(resolve(here, '../../../index.html'), 'utf8');
const volumes = readFileSync(resolve(here, './VolumesHome.jsx'), 'utf8');

describe('Search group names match the Volumes page', () => {
  it('names every listed collection the way the Volumes page does', () => {
    const m = html.match(/const SRCH_GROUP_META = (\{[\s\S]*?\n\});/);
    expect(m).toBeTruthy();
    const meta = new Function('return ' + m[1])();
    const rows = [...volumes.matchAll(/k: '([a-z0-9]+)', title: (?:'([^']+)'|"([^"]+)")/g)].map((r) => [r[1], r[2] || r[3]]);
    expect(rows.length).toBeGreaterThanOrEqual(7);
    for (const [k, title] of rows) expect(meta[k] && meta[k].label, k).toBe(title);
  });
});
