/* app-css.home-large-text.test.js — Home cuts nothing off between 100 % and 300 % (home-large-text, 12-01).
   jsdom computes no layout, so this reads app.css's text; tools/e2e-home-tiles.mjs measures it on screen. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first rule whose selector list is exactly `sel` (in `src`), or null. */
function rule(sel, src = CSS) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = src.match(new RegExp('(^|[{}])\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}

describe('Home at every Text size: nothing cut off', () => {
  it.each(['.ui-lead-name', '.ui-door-name', '.ui-door-line'])('%s wraps: no clamp, no ellipsis, a long word breaks inside itself', (sel) => {
    const r = rule(sel);
    expect(r).toMatch(/overflow-wrap:\s*break-word/);
    expect(r).not.toMatch(/line-clamp|text-overflow|nowrap|overflow:\s*hidden/);
  });

  it('a card has no fixed height, and one column at every width', () => {
    for (const sel of ['.ui-lead', '.ui-door']) expect(rule(sel), sel).not.toMatch(/(^|[;\s])height:/);
    expect(rule('.ui-doors')).toMatch(/flex-direction:\s*column/);
  });

  it("the facts line's end drops under it instead of squeezing it", () => {
    expect(rule('.ui-lead-facts')).toMatch(/flex-wrap:\s*wrap/);
  });
});
