/* app-css.android-serif.test.js — lw-ui-14: what a Pixel really draws (lw-engine-12's FOUNDs, measured with
   tools/e2e-textzoom.mjs --fonts-dir android: Noto Serif, wider than Windows' Times).
   #2 The Scriptures index's bar title "The Scriptures of Truth" was cut to "...of Tr..." at 360 px at 100 % (48 px over at
      320): on that screen it may take two balanced lines, as every bar title does at large text.
   #1/#7 The Scripture index rows (Groups, All books, a genre's books): the count kept its place beside the name and
      squeezed to a word a line, then ran over the chevron (165 % at the Pixel's 411/427 px, 130 % at 360/320). The
      index is a size container now; below the width its longest name and count need side by side (Groups ~22.8 rem in
      Noto, books ~17.7 rem), the count goes under the name as at large text. Thresholds 19.5 / 17.25 rem keep 360 px and
      320 px at 100 % as they were in Windows' face.
   lw-ui-14b (#3 #4 #5 #6): at 320 px from 165 % (and every phone at 300 %) a long word in a row title ("SoundCloud",
      "Transfiguration", "Understanding,", "Bookmarks") was 2-38 px wider than its line, while the page gutter (20 px),
      a card's padding (16 px) and a row's gap and padding (14 / 12-14 px) stayed at their px size. --tight is 8 px
      wherever the screen holds 12.6 rem or more (every phone at 100 %, so nothing there moves by a pixel) and 0 below;
      those spacings are their old size less that 8 px, so the words get up to 38-44 px back.
   jsdom computes no layout: this reads app.css and the screen's markup. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const RAW = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const JSX = readFileSync(resolve(here, '..', 'ui', 'screens', 'ScripturesHome.jsx'), 'utf8');

function rule(sel, src = RAW) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = src.match(new RegExp('(^|[{}])\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}
function block(head) {
  const i = RAW.search(head); if (i < 0) return '';
  let d = 0; const j = RAW.indexOf('{', i);
  for (let k = j; k < RAW.length; k++) { if (RAW[k] === '{') d++; else if (RAW[k] === '}' && --d === 0) return RAW.slice(j + 1, k); }
  return '';
}

describe('Scriptures in Android\'s serif (lw-ui-14)', () => {
  it('#2: the index\'s bar title wraps to two balanced lines instead of an ellipsis', () => {
    const r = rule('.rd-bindex-screen .top-nav > .bar-title');
    expect(r).toMatch(/white-space:\s*normal/);
    expect(r).toMatch(/text-wrap:\s*balance/);
    expect(r).toMatch(/-webkit-line-clamp:\s*2/);
  });

  it("every clamped bar title keeps 2 px above and below: Noto's ascent and descent pass the 1.15 line, so a -webkit-box clip shaved 2 px (hub 09:39)", () => {
    for (const sel of ['.vot-large-text :where(.top-nav > .bar-title)',
      '.screen-layout:has(> .screen-scroll .songs-screen) > .top-nav > .bar-title',
      '.screen-layout:has(> .screen-scroll .listen-coll) > .top-nav > .bar-title',
      '.rd-bindex-screen .top-nav > .bar-title']) {
      const r = rule(sel);
      expect(r, sel).toMatch(/-webkit-line-clamp/);
      expect(r, sel).toMatch(/padding-block:\s*2px/);
    }
  });
  it('the index is a size container, and the Groups list is marked so it can take its own width', () => {
    expect(RAW).toMatch(/(^|[{}])\s*\.rd-bindex\s*\{[^}]*container:\s*vot-bindex(\s+[\w-]+)*\s*\/\s*inline-size/);
    expect(JSX).toMatch(/rd-bindex\$\{allBooks \? '' : ' is-groups'\}/);
  });

  for (const [what, rem, sel] of [['a book list', '17.25rem', ':where(:root:not(.vot-large-text)) .rd-bindex .ui-row:has(> .ui-row-value)'], ['the Groups list', '19.5rem', ':where(:root:not(.vot-large-text)) .rd-bindex.is-groups .ui-row:has(> .ui-row-value)']]) {
    it('#1/#7: below ' + rem + ' ' + what + ' puts the count under the name, the chevron beside both', () => {
      const body = block(new RegExp('@container\\s+vot-bindex\\s*\\(max-width:\\s*' + rem.replace('.', '\\.') + '\\)\\s*\\{'));
      expect(body).not.toBe('');
      const r = rule(sel, body);
      expect(r).toMatch(/display:\s*grid/);
      expect(r).toMatch(/grid-template-areas:\s*"text chev"\s*"val chev"/);
    });
  }

  it('#3-#6: --tight is 8 px down to 12.6 rem of screen and 0 below; gutter, card padding and the kit row are built on it', () => {
    expect(RAW).toMatch(/--tight:\s*clamp\(0px,\s*100vw - 12\.6rem,\s*8px\)/);
    expect(RAW).toMatch(/--gutter:\s*calc\(12px \+ var\(--tight\)\)/);   // 20 px
    expect(RAW).toMatch(/--card-pad:\s*calc\(8px \+ var\(--tight\)\)/);   // 16 px
    const row = rule('.root-row, .ui-row');
    expect(row).toMatch(/gap:\s*calc\(6px \+ var\(--tight\)\)/);   // 14 px
    expect(row).toMatch(/padding:\s*10px calc\(4px \+ var\(--tight\)\) 10px calc\(6px \+ var\(--tight\)\)/);   // 12 / 14 px
    // the hairline between rows keeps starting under the text: pad + chip + gap
    expect(RAW).toMatch(/left:\s*calc\(12px \+ var\(--icon-chip\) \+ 2 \* var\(--tight\)\)/);   // 66 px
    // the letter page ("SoundCloud") and About's first page (the site URL) have their own side padding: 8 px less there too
    expect(rule('.page-wrapper')).toMatch(/padding:\s*2rem min\(1\.5rem, max\(calc\(16px \+ var\(--tight\)\), calc\(7vw - 8px \+ var\(--tight\)\)\)\) 6rem/);
    expect(rule('.ws4-fr')).toMatch(/padding:\s*0 calc\(20px \+ var\(--tight\)\) var\(--sp-4\)/);
  });
});

describe('lw-ui-14c: the Tabs sheet card keeps its title whole (lw-engine-13 F1, F5)', () => {
  // A two-column card grid leaves a card's title about 124 px beside the close button: "The Seventh Day" lost 34 px at
  // 360 px and 54 at 320 at 100 % in a Pixel's serif, and "Volume Two" clipped from 165 %. Two lines, never mid-word.
  // lw-ui-15: at 320 px the title has ~84 px and 'The Seventh' no longer fits one line, so 'The / Seventh / Day' needs
  // three (it ended '... Seventh…' at two): the title takes up to three lines.
  it('title takes up to three lines, subtitle up to two, neither breaks inside a word', () => {
    for (const [sel, n] of [['.tab-card-title', 3], ['.tab-card-subtitle', 2]]) {
      const r = rule(sel);
      expect(r).not.toMatch(/white-space:\s*nowrap/);
      expect(r).toMatch(new RegExp('-webkit-line-clamp:\\s*' + n + ';'));
      expect(r).toMatch(/overflow-wrap:\s*normal/);
    }
    // the close button draws 36 px and keeps a 44 px press; no gap beside it
    expect(rule('.tab-card-close')).toMatch(/width:\s*36px/);
    expect(rule('.tab-card-close::before')).toMatch(/inset:\s*0 0 0 -8px/);
    expect(rule('.tab-card-body')).toMatch(/gap:\s*0;/);
  });
  it('F4: a Listen recording row\'s reader and length wrap instead of clipping', () => {
    expect(rule('.listen-recs .ui-row-meta')).toMatch(/white-space:\s*normal/);
  });
  it('the card grid is two columns only while each holds 8.25 rem (every phone at 100 %), never three below 780 px', () => {
    expect(rule('.tabs-overview-grid')).toMatch(/grid-template-columns:\s*repeat\(auto-fit, minmax\(max\(8\.25rem, calc\(\(100% - var\(--grid-gap\)\) \/ 2 - 1px\)\), 1fr\)\)/);
  });
});

describe('lw-ui-14d: what a Pixel draws at 320 px below the large-text class (lw-engine-13 F2, F3, F5)', () => {
  // F2: a search group's name took a word a line and ran under its count at 320 and 360 px / 165 % (18-26 px): W10's grid (name over
  // count) starts only at the large-text class. The header's box is a size container; below 12.3 rem it takes the same grid.
  it('F2: the search group header is a size container and below 12.3 rem puts the count under the name', () => {
    expect(rule('.srch-group-h')).toMatch(/container:\s*srch-head \/ inline-size/);
    const q = RAW.match(/@container srch-head \(max-width:\s*12\.3rem\)\s*\{([\s\S]*?)\n\s*\}\s*\n/);
    expect(q).toBeTruthy();
    expect(q[1]).toMatch(/\.srch-group-header\s*\{[^}]*display:\s*grid/);
    expect(q[1]).toMatch(/\.srch-group-count-inline\s*\{[^}]*grid-row:\s*2/);
  });
  it('F5: the player kicker wraps its count to a second line instead of cutting the collection; each part stays whole', () => {
    const k = block('.np-kicker {');
    expect(k).toMatch(/flex-wrap:\s*wrap/);
    expect(k).toMatch(/white-space:\s*nowrap/);
  });
  it('F5: a Bookmarks row is a size container; below 15 rem its title and meta wrap', () => {
    expect(rule('.bkm-row')).toMatch(/container:\s*bkm-row \/ inline-size/);
    const q = RAW.match(/@container bkm-row \(max-width:\s*15rem\)\s*\{([\s\S]*?)\n\s*\}\s*\n/);
    expect(q).toBeTruthy();
    expect(q[1]).toMatch(/\.ui-row-title, \.ui-row-meta\s*\{[^}]*white-space:\s*normal/);
    expect(q[1]).toMatch(/\.ui-row-meta:has\(> \.ui-meta-cut\)\s*\{[^}]*display:\s*block/);
  });
});

describe('lw-ui-15: a row title breaks only when its word is wider than the whole row (lw-engine-12 #8, 300 %)', () => {
  // At 411/427 px / 300 % in Noto Serif, 'SoundCloud' (321 px) broke in a 291 px title beside its icon chip and chevron
  // while the row's line was 359. Under 9.5 rem of contents page, letter-end group, Library group or Scriptures index
  // the chip and the go-to chevron step aside; 320 px at 180 % is 10.3 rem, so no ledgered stop moves.
  it('the four places are named vot-rows containers (the Scriptures index keeps its own name too)', () => {
    expect(rule('.sty, :is(.related-section, .library-root) .ui-group')).toMatch(/container:\s*vot-rows\s*\/\s*inline-size/);
    expect(RAW).toMatch(/(^|[{}])\s*\.rd-bindex\s*\{[^}]*container:\s*vot-bindex vot-rows\s*\/\s*inline-size/);
  });
  it('under 9.5 rem the decorative chip and the chevron go, an expander and a Play lead stay', () => {
    const body = block(/@container\s+vot-rows\s*\(max-width:\s*9\.5rem\)\s*\{/);
    expect(body).toMatch(/:is\(\.ui-row, \.ui-row-main\) > span\.ui-row-lead\[aria-hidden="true"\]\s*\{\s*display:\s*none/);
    expect(body).toMatch(/\.ui-row-chev:not\(\.is-expander\)\s*\{\s*display:\s*none/);
    expect(body).toMatch(/column-gap:\s*0/);
    // never an unnamed query for this: it would match any row's nearest container
    expect(RAW).not.toMatch(/@container\s*\(max-width:\s*9\.5rem\)/);
  });
});
