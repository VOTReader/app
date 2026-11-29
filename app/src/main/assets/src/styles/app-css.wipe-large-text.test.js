/* app-css.wipe-large-text.test.js - held4: at large text (1.8 and up) "Delete all your data?" put Cancel and
   "Delete everything" side by side and the second ran off the dialog ("Delete every"). The pair stacks there.
   jsdom computes no layout; the 180%/200% shots are the proof on screen, this keeps the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the delete-all dialog at large text', () => {
  it('stacks its Cancel and Delete everything', () => {
    const m = CSS.match(/\.vot-large-text \.ws3-dialog \.ui-btn-row\s*\{([^}]*)\}/);
    expect(m && m[1]).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });
  it('leaves the standard size as two side by side', () => {
    expect(CSS).toMatch(/\.ui-btn-row \{ display: grid; grid-template-columns: 1fr 1fr;/);
  });
});
