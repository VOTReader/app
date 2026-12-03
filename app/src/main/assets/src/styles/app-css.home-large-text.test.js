/* app-css.home-large-text.test.js — Home cuts nothing off between 100 % and 300 % (home-large-text, 12-01).
   On main a tile's title was clamped to two lines (cut from 120 %), the search pill ended in "…" at 130–175 % and
   "Start a reading plan" at 140–175 %, then ran a word a line at 190–250 % beside its 60 px chevron and ×.
   jsdom computes no layout, so this reads app.css's text; the proof on screen (box scans 100–300 % and PNG pairs at
   360 and 412 px, dark and light) is reports/claude-1126/c1201/home. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first rule whose selector list is exactly `sel` (in `src`), or null. */
function rule(sel, src = CSS) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = src.match(new RegExp('(^|[{}])\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}
const OFFER = '.vot-large-text .home-root .upnext-offer:not(.upnext-plan)';

describe('Home at every Text size: nothing cut off', () => {
  it("a tile's title is not clamped", () => {
    const r = rule('.home-root .root-tile-title');
    expect(r).toMatch(/display:\s*block/);
    expect(r).toMatch(/-webkit-line-clamp:\s*unset/);
    expect(r).toMatch(/overflow:\s*visible/);
  });

  it('the tiles go one to a row when Home is narrower than two "Scriptures" (a rem container query)', () => {
    expect(rule('.home-root')).toMatch(/container:\s*vot-home\s*\/\s*inline-size/);
    const q = CSS.match(/@container vot-home \(max-width:\s*calc\(([\d.]+)rem \+ 76px\)\)\s*\{([^{}]*\{[^}]*\})\s*\}/);
    expect(q).not.toBeNull();
    // 2 x "Scriptures" at the title's 1.125rem / 500, with room: DejaVu Serif (Linux's serif) 5.98rem, Libre Baskerville
    // (the widest reading face) 5.87, Noto Serif (the Pixel's System Serif) 5.62, Times 4.56 (lw-ui-12: at 10rem the
    // Pixel's serif broke "Scrip-tures" over two lines in 6 cells, e.g. 412 px at 165 %). tools/e2e-home-tiles.mjs
    // measures it on screen.
    expect(+q[1]).toBeGreaterThanOrEqual(12.2);
    expect(q[2]).toMatch(/\.home-root \.root-tiles\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });

  it('the search pill and the plan offer wrap at every size; the pill keeps its 48 px floor', () => {
    const pill = rule('.home-root .root-search');
    expect(pill).toMatch(/height:\s*auto/);
    expect(pill).toMatch(/min-height:\s*var\(--field-h\)/);
    expect(rule('.home-root .root-search span')).toMatch(/white-space:\s*normal/);
    expect(rule('.home-root .upnext-offer .upnext-title')).toMatch(/white-space:\s*normal/);
  });

  it("at large text the offer's × wraps under only when needed, and a Today row's chevron keeps its 100 % size", () => {
    expect(rule(OFFER)).toMatch(/flex-wrap:\s*wrap/);
    expect(rule(OFFER + ' > .upnext-go')).toMatch(/min-width:\s*min\(100%,\s*calc\([\d.]+rem \+ 36px\)\)/);
    expect(rule(OFFER + ' > .upnext-x')).toMatch(/margin-left:\s*auto/);
    // the chevron is the kit's 18 px icon (main's look-4); only its rem margin grew, so at large text the margin is fixed,
    // and never padding (on the border-box icon padding would shrink the stroke)
    const chev = rule('.vot-large-text .home-root svg.upnext-chev');
    expect(chev).toMatch(/margin:\s*0 5px/);
    expect(chev).not.toMatch(/padding|font-size/);
    expect(rule('.vot-large-text .home-root .upnext-chev')).toBeNull();
  });
});
