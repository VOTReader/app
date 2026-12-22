// @ts-nocheck — reads app.css with node fs
/* feat-audit 1 (hub ruling 11-28): with Bookmark gone the hold menu has five tiles (four without Link), and the
   grid left a hole in its last row (three columns: two tiles and a gap; two columns at large text: one and a gap).
   The last row's tiles fill it: six tracks, two each; a lone last tile spans all six, a last pair three each; at
   large text, two columns and a lone last tile spans both. The pictures measure it; this pins the rules. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app.css'), 'utf8');
const has = (sel, decl) => {
  const i = css.indexOf(sel + ' {');
  expect(i, sel).toBeGreaterThan(-1);
  expect(css.slice(i, css.indexOf('}', i)), sel).toContain(decl);
  return i;
};

describe('the hold menu tiles leave no hole in their last row', () => {
  it('six tracks, two per tile; a lone last tile spans the row, a last pair half each', () => {
    has('.rd-tiles.sel-toolbar-actions', 'grid-template-columns: repeat(6, minmax(0, 1fr))');
    has('.sel-toolbar-actions > .rd-tile', 'grid-column: span 2');
    has('.sel-toolbar-actions > .rd-tile:last-child:nth-child(3n+1)', 'grid-column: span 6');
    has('.sel-toolbar-actions > .rd-tile:nth-last-child(2):nth-child(3n+1)', 'grid-column: span 3');
    expect(css).toContain('.sel-toolbar-actions > .rd-tile:last-child:nth-child(3n+2),');
  });
  it('at large text, two columns, the resets after the rules they undo, and a lone last tile spans both', () => {
    const base = has('.sel-toolbar-actions > .rd-tile:last-child:nth-child(3n+1)', 'span 6');
    has('.vot-large-text .rd-tiles.sel-toolbar-actions', 'grid-template-columns: repeat(2, minmax(0, 1fr))');
    const reset = has('.vot-large-text .sel-toolbar-actions > .rd-tile:nth-child(n)', 'grid-column: auto');
    has('.vot-large-text .sel-toolbar-actions > .rd-tile:last-child:nth-child(odd)', 'grid-column: span 2');
    expect(reset).toBeGreaterThan(base);
  });
  it('where the sheet is wide enough, all of them in one row, each the same width; large text takes the two columns back', () => {
    const row = css.indexOf('@container sel-sheet (min-width: 18.2rem)');
    expect(row).toBeGreaterThan(-1);
    expect(css.slice(row, row + 420)).toContain('.rd-tiles.sel-toolbar-actions > .rd-tile.sel-action-btn:nth-child(n) { grid-column: auto; }');
    expect(has('.vot-large-text .rd-tiles.sel-toolbar-actions', 'grid-auto-flow: row')).toBeGreaterThan(row);
  });
  it('the pair row leaves no hole either: Listen from here and Repeat share a row or fill one each', () => {
    has('.rd-pair-btn:is(.sel-listen-btn, .sel-repeat-btn)', 'flex: 1 1 auto');
  });
});

/* feat-audit 2: the bookmark popover's Edit / Move here / Delete keep one line each (at 180% "Move here" broke
   in two); a row too narrow for all three wraps whole buttons. */
describe('the bookmark popover buttons', () => {
  it('keep their words on one line and wrap as whole buttons', () => {
    has('.bkm-popover-btn', 'white-space: nowrap');
    has('.bkm-popover-actions', 'flex-wrap: wrap');
  });
});
