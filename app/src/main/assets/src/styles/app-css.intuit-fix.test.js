/* intuit-fix (VOTReader intuitiveness walk 11-27, checked by hand, D:/AgentBackbone/reports/vot-intuitive-walk/DIGEST.md):
   the CSS the findings' fixes rest on. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { distanceRampRGB } from '../utils/scripture-web/palette.js';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8');

/** The declaration block of the first rule whose selector text starts with `selector` (comments stripped). */
function ruleBlock(css, selector) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const idx = bare.indexOf(selector);
  if (idx === -1) return null;
  const open = bare.indexOf('{', idx);
  const close = bare.indexOf('}', open);
  if (open === -1 || close === -1) return null;
  return bare.slice(open + 1, close);
}
const hex = (rgb) => '#' + rgb.map((n) => n.toString(16).padStart(2, '0')).join('');

describe("intuit-fix #15: Scripture Web's Filters dots wear the key's colours", () => {
  // The key (.sw-key-gradient, the arcs' DISTANCE_RAMP) runs nearby purple to far green; the dots had Nearby green and
  // Far purple. Each dot now takes the ramp's colour inside its band (filters.js DISTANCE_BANDS near 0-.26,
  // middle .26-.51, far .51-1): near at .14 (purple), middle at .37 (blue), far at the far end (green).
  it.each([['is-near', 0.14], ['is-middle', 0.37], ['is-far', 1]])('.sw-filter-dot.%s is the ramp at t %s', (cls, t) => {
    const block = ruleBlock(CSS, '.sw-filter-dot.' + cls + ' {');
    expect(block).not.toBeNull();
    expect(block.toLowerCase()).toContain('background: ' + hex(distanceRampRGB(t)));
  });

  it('Nearby is no longer green, nor Far purple', () => {
    expect(ruleBlock(CSS, '.sw-filter-dot.is-near {')).not.toMatch(/#6fbf73/i);
    expect(ruleBlock(CSS, '.sw-filter-dot.is-far {')).not.toMatch(/#a66fd0/i);
  });
});
