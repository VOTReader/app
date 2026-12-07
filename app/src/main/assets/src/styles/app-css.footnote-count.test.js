/* app-css.footnote-count.test.js — the footnote sheet's "of M" count stays on one line.
   lw-check-9b (light walk, 360 px at 180 % text): the head read "Footnote 1 of" with "3" alone on the line under it.
   jsdom computes no layout; the walk's shots are the proof on screen, this keeps the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe("the footnote sheet's count", () => {
  it('"of M" (or "· N of M") never breaks inside itself', () => {
    const blocks = [...CSS.matchAll(/(^|[}\s])\.fn-sheet-num-of\s*\{([^}]*)\}/g)].map((m) => m[2]);
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.some((b) => /white-space:\s*nowrap/.test(b))).toBe(true);
  });
});
