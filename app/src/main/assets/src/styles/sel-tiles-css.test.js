// @ts-nocheck — reads app.css with node fs
/* The tiles of the sheets over the page. feat-audit 1 (hub ruling 11-28): they leave no hole in their last row. 12-24: how
   many stand in a row is measured from their names (ui/components/Tiles.jsx), not set by a list of text sizes. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app.css'), 'utf8');
const has = (sel, decl) => {
  const i = css.indexOf('    ' + sel + ' {');
  expect(i, sel).toBeGreaterThan(-1);
  expect(css.slice(i, css.indexOf('}', i)), sel).toContain(decl);
};

describe('the tiles of a sheet', () => {
  it('as many to a row as Tiles.jsx found room for; a last row with fewer fills its width', () => {
    has('.rd-tiles', 'flex-wrap: wrap');
    has('.rd-tiles > .rd-tile', 'flex: 1 1 calc(100% / var(--per, 4) - 8px)');
  });
  it('nothing else counts them, whatever the size of the text', () => {
    expect(css).not.toMatch(/\.(?:rd-tiles|sel-toolbar-actions|sel-verse-tiles)[^{}]*\{[^}]*grid-template-columns/);
  });
  it('the pair row leaves no hole either: Listen from here fills its row', () => {
    has('.rd-pair-btn.sel-listen-btn', 'flex: 1 1 auto');
  });
});
