/* intuit-fix #73: Settings offered four book-list layouts in builder words ("Genre grid", "Compact List", "Book Grid",
   "Canonical Scroll") while the Bible's book list has drawn only two since r-bindex: Groups and All books (its switch,
   ScripturesHome.jsx). The option table in index.html is the switch's two choices in the switch's own words. */
import { describe, it, expect } from 'vitest';
// @ts-ignore -- no node types in this tsconfig
import { readFileSync } from 'node:fs';
// @ts-ignore -- no node types in this tsconfig
import { resolve, dirname } from 'node:path';
// @ts-ignore -- no node types in this tsconfig
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(resolve(here, '../../../index.html'), 'utf8');
const screen = readFileSync(resolve(here, './ScripturesHome.jsx'), 'utf8');

describe('SCRIPTURE_LAYOUT_OPTIONS (index.html)', () => {
  it('offers the book list\'s own two views, by the names its switch uses', () => {
    const m = html.match(/const SCRIPTURE_LAYOUT_OPTIONS = (\[[\s\S]*?\]);/);
    expect(m).toBeTruthy();
    const opts = new Function('return ' + m[1])();
    expect(opts.map((o) => o.id)).toEqual(['genre', 'canon']);
    expect(opts.map((o) => o.label)).toEqual(['Groups', 'All books']);
    // the switch on the screen writes the same ids with the same words
    expect(screen).toContain("{ id: 'genre', label: 'Groups' }, { id: 'canon', label: 'All books' }");
    for (const o of opts) expect(o.desc).not.toMatch(/genre|canonical|grid|scroll/i);
  });
});
