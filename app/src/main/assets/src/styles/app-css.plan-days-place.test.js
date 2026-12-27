// @ts-nocheck — reads app.css as text
/* The page of a plan, all its days open, is put back by the pixels it was scrolled (utils/plan-nav.js keepTop), so its days
   have to stand at their true heights when it is drawn anew. They were skipped until seen (content-visibility: auto, 50 px
   each; they are 60 to 110): back from a letter of March 16 he was at March 25, in Safari at April 3.
   jsdom computes no styles, so this reads app.css TEXT. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the days of a reading plan', () => {
  it('are laid out whole, for the place he left is kept in pixels', () => {
    const rules = [...CSS.matchAll(/([^{}]*\.pl-day(?![\w-])[^{}]*)\{([^}]*)\}/g)];
    expect(rules.some((m) => /border-radius/.test(m[2])), 'the rule of a day').toBe(true);
    for (const m of rules) expect(m[2], m[1].trim()).not.toMatch(/content-visibility|contain-intrinsic/);
  });
});
