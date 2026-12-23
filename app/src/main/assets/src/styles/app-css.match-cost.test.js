/* app-css.match-cost.test.js — what the stylesheet costs on every element of every page (ov3-fast, 2026-12-23).
   A browser files a rule under the class, id or tag its LAST part names, and tries it only on elements that have it. A
   last part that is a list, ":is(.a, .b)", names none: the rule is tried on every element there is, each time a page is
   styled. Thirty such rules and the ::highlight() ones were two thirds of the time an S22 took to style a chapter.
   Written out (".x .a, .x .b") the same rule costs next to nothing. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Split at `at` outside brackets. @param {string} s @param {RegExp} at */
function split(s, at) {
  const out = ['']; let deep = 0;
  for (const c of s) {
    if (c === '(' || c === '[') deep++; else if (c === ')' || c === ']') deep--;
    if (!deep && at.test(c)) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((x) => x.trim()).filter(Boolean);
}
/** The sheet without what is for paper: a print is styled once. */
const screen = CSS.slice(0, CSS.lastIndexOf('@media print'));
const selectors = [...screen.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && s[0] !== '@').flatMap((s) => split(s, /,/));

describe('app.css — a rule names what it styles', () => {
  it('reads the stylesheet', () => { expect(selectors.length).toBeGreaterThan(3000); });
  it('no rule of its own ends in a list of classes: they are written out', () => {
    const loose = selectors.filter((s) => {
      const parts = split(s, /[\s>+~]/);
      const list = /^:(?:is|where)\((.*?)\)(?::[\w-]+(?:\([^)]*\))?)*$/.exec(parts[parts.length - 1]);
      const items = list ? split(list[1], /,/) : [];
      return parts.length === 1 && items.length > 1 && items.every((x) => /^\.[\w-]+$/.test(x));   // "a > b" beside "c" weigh differently: such a list stays
    });
    // rules for a state few elements are ever in, or for parts of a slider: not tried unless it is there
    expect(loose.filter((s) => !/:(focus-visible|hover|focus)\b/.test(s))).toEqual([]);
  });
  it('a highlight has its colours on the root, or inside the one page that uses it', () => {
    expect(selectors.filter((s) => /^::highlight\(|^body\.light ::highlight\(/.test(s))).toEqual([]);
  });
});
