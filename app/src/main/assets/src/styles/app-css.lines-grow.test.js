/* Words that grow with Text Size need lines that grow with them: a highlight's words at 180 % were set on lines of 27 px and
   lay over each other, and a link's quote lost its last line (12-22). jsdom lays nothing out, so this holds the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('line heights', () => {
  it('no rule sets a size from the text scale on lines of a fixed height', () => {
    const bad = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => /font-size:\s*var\(--ts-/.test(m[2]) && /line-height:\s*[\d.]+px/.test(m[2])).map((m) => m[1].trim());
    expect(bad).toEqual([]);
  });
});

/* The Odds Chart's longest figures at 180 % on a phone are wider than their row, which hides what runs out of it:
   "36,028,797,018,963,968" stood there as "6,028,797,018,963,968". */
describe("a figure in a study's chart", () => {
  it('goes on in a second line when it is longer than its row', () => {
    const rule = /\.is-figure-row \.bold-italic\s*\{([^}]*)\}/.exec(CSS);
    expect(rule && rule[1]).toMatch(/float:\s*right/);
    expect(rule && rule[1]).toMatch(/overflow-wrap:\s*anywhere/);
  });
});

/* The way back at 180 % on a phone stood as "The Scripture …" on a line of its own, a third of it empty: its name kept
   the width it has beside "Back to". */
describe('the name in the way back', () => {
  it('may use the whole row at large text', () => {
    const rule = /\.vot-large-text \.back-hint-pill \.back-hint-title\s*\{([^}]*)\}/.exec(CSS);
    expect(rule && rule[1]).toMatch(/max-width:\s*100%/);
    expect(CSS.indexOf('.vot-large-text .back-hint-pill .back-hint-title')).toBeGreaterThan(CSS.indexOf('.back-hint-pill .back-hint-title {'));
  });
});
