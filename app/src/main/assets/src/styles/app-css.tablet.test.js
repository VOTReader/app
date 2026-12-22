/* app-css.tablet.test.js — lw-ui-18: a tablet, a Chromebook and a folded-open phone (600-1024 px), measured with
   tools/e2e-textzoom.mjs --widths 600x960,720x1024,840x900,1024x768 --fonts-dir android (lw-ui-17b's ledger).
   #1 Scripture Web: the key's line ran over Filters, List, the zoom and Whole web wherever the bottom bar was
      narrower than pills + key + zoom (legend-fit.js decides; the root carries the answer as a class).
      .sw-legend-row: the key (cues, count, credit) leaves the bar for its own centred row just above it, wrapping
      only if the screen is narrower than its line. .sw-cues-off (a phone on its side, no height for a row): the
      cues are kept laid out for the measure but unseen and untouchable; the count and the credit stay.
   jsdom computes no layout: this reads app.css. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const RAW = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function rule(sel, src = RAW) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = src.match(new RegExp('(^|[{}\\n])\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}

describe('#1 Scripture Web key off the bottom bar where it does not fit', () => {
  it('.sw-legend-row lifts the key to its own full-width row above the bar', () => {
    const r = rule('.sw-root.sw-legend-row .sw-wbot .sw-legend');
    expect(r).not.toBeNull();
    expect(r).toMatch(/position:\s*absolute/);
    expect(r).toMatch(/left:\s*0/);
    expect(r).toMatch(/right:\s*0/);
    expect(r).toMatch(/bottom:\s*calc\(100%/);
  });
  it('the row\'s cue line wraps (only a screen narrower than the line makes it)', () => {
    const r = rule('.sw-root.sw-legend-row .sw-wbot .sw-legend-line');
    expect(r).not.toBeNull();
    expect(r).toMatch(/flex-wrap:\s*wrap/);
  });
  it('.sw-cues-off hides the cues without taking them out of layout (the measure still reads their widths)', () => {
    const r = rule('.sw-root.sw-cues-off .sw-wbot .sw-legend-line');
    expect(r).not.toBeNull();
    expect(r).toMatch(/visibility:\s*hidden/);
    expect(r).toMatch(/position:\s*absolute/);
    expect(r).not.toMatch(/display:\s*none/);
  });
  it('.sw-cues-1 and .sw-cues-2 hide the cues past the first one or two, still laid out', () => {
    for (const [cls, from] of [['sw-cues-1', 2], ['sw-cues-2', 3]]) {
      const at = RAW.indexOf('.sw-root.' + cls + ' .sw-wbot .sw-legend-line > :nth-child(n + ' + from + ')');
      expect(at, cls).toBeGreaterThan(0);
      expect(RAW.slice(at, RAW.indexOf('}', at))).toMatch(/position: absolute;[^}]*visibility: hidden/);
    }
  });
  it('both rules come after the bar\'s own .sw-legend rules, so they win at equal specificity', () => {
    const base = RAW.indexOf('.sw-root .sw-wbot .sw-legend {');
    expect(base).toBeGreaterThan(0);
    expect(RAW.indexOf('.sw-root.sw-legend-row .sw-wbot .sw-legend {')).toBeGreaterThan(base);
    expect(RAW.indexOf('.sw-root.sw-cues-off .sw-wbot .sw-legend-line {')).toBeGreaterThan(RAW.indexOf('.sw-root .sw-wbot .sw-legend-line {'));
  });
});
