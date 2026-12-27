// @ts-nocheck — reads app.css and the sources as text
/* With the phone's "reduce motion" on, 0.01 ms for every element made a transition of every change, also where the app has
   none, and what was measured right after a change was still the page before it: one step of larger text took John 6:20 to
   6:16, a page left at its end came back 80 px higher at each reload, and a held word was never brought under the finger
   (hold-aim.js leaves a block with a transition alone). jsdom runs no transitions, so this reads the rule, and what makes
   it safe: no code waits for a transition's end, which would never come. */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const src = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CSS = readFileSync(resolve(src, '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('reduce motion', () => {
  it('no change is a transition', () => {
    const m = CSS.match(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*, \*::before, \*::after\s*\{([^}]*)\}/);
    expect(m, 'the rule for every element').toBeTruthy();
    expect(m[1]).toMatch(/transition:\s*none\s*!important/);
    expect(m[1]).not.toMatch(/transition-duration/);
  });

  it('nothing waits for the end of one', () => {
    const code = readdirSync(src, { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !/\.test\.jsx?$/.test(f));
    expect(code.length).toBeGreaterThan(300);
    expect(code.filter((f) => /transitionend/i.test(readFileSync(resolve(src, f), 'utf8')))).toEqual([]);
  });
});
