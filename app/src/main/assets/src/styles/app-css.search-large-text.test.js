/* app-css.search-large-text.test.js — the search box at large Text Size (search200 wave 3).
   ─────────────────────────────────────────────────────────────────────────────
   At 300% on a 320 px phone the box's rem padding (36 px a side), the row gap and the
   ✕'s 60 px glyph left about three letters of the query in view. At the large-text
   root class (use-settings: Text Size 1.8 and up) the box's side padding, the row gap
   and the ✕ are held to phone px and its own words to 36 px, so "fear not" fits whole
   (headless Chrome, 320 x 680: 3.1 letters before, 8.6 after). Below 1.8 nothing changes.
   jsdom computes no styles, so these read app.css TEXT (the b10 test's parser). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8');

/* Every style rule in the sheet: its selectors, its declarations, and the at-rule
   preludes it is nested in ('' at top level). Comments stripped first. */
function parseRules(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const stack = [];
  let buf = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '{') {
      const head = buf.trim();
      buf = '';
      if (head.startsWith('@')) { stack.push(head); continue; }
      const close = src.indexOf('}', i);
      rules.push({ selectors: head.split(',').map((s) => s.trim().replace(/\s+/g, ' ')), body: src.slice(i + 1, close), at: stack.join(' ') });
      i = close;
    } else if (c === '}') {
      stack.pop();
      buf = '';
    } else if (c === ';') {
      buf = ''; // a statement at-rule (@import) or a declaration in an at-rule's own body (@font-face)
    } else buf += c;
  }
  return rules;
}
const RULES = parseRules(CSS);

/** The declarations of every rule naming exactly `selector`, inside an at-rule matching `at`. */
function decls(selector, at = '') {
  const out = {};
  for (const r of RULES) {
    if (!r.selectors.includes(selector)) continue;
    if (at ? !r.at.includes(at) : r.at !== '') continue;
    for (const d of r.body.split(';')) {
      const k = d.indexOf(':');
      if (k > 0) out[d.slice(0, k).trim()] = d.slice(k + 1).trim();
    }
  }
  return out;
}

const px = (v) => { const m = /^(\d+(?:\.\d+)?)px$/.exec(String(v || '')); return m ? Number(m[1]) : NaN; };

describe('the search box at large Text Size', () => {
  it('holds the box side padding to phone px', () => {
    // FA2: the magnifier (left) and the clear (right) lie over the field's ends, so its padding is their room and
    // no more: 14 + 18 + 10 at the left, the 48 px clear at the right
    const d = decls('.vot-large-text .search-input');
    expect(px(d['padding-left'])).toBeLessThanOrEqual(42);
    expect(px(d['padding-right'])).toBeLessThanOrEqual(48);
  });
  it('caps the box words at 36 px, never above the reader size', () => {
    expect(decls('.vot-large-text .search-input')['font-size']).toBe('min(var(--fs-16), 36px)');
  });
  it('holds the row gap and the clear button to phone px, the ✕ still a 44 px target', () => {
    expect(px(decls('.vot-large-text .srch-input-row').gap)).toBeLessThanOrEqual(6);
    const c = decls('.vot-large-text .srch-clear-btn');
    expect(px(c['min-width'])).toBe(44);
    expect(c['font-size']).toBe('min(var(--fs-20), 28px)');
  });
  it('leaves the box alone below large text', () => {
    // WA3: the box is a pill; FA2: the field is the whole pill, the magnifier and the clear over its ends (42 / 48)
    expect(decls('.search-input').padding).toBe('0 48px 0 42px');
    expect(decls('.search-input')['font-size']).toBe('var(--ts-control)');
  });
});

/* large-text-n3 (audit 2026-11-23): from 240% the three tabs were wider than a phone and the last ran off screen. The
   fourth, the place he came from, ran off it from 120% (12-23: 34 px at 320 px wide, 45 px at 412 px and 170%), below the
   size .vot-large-text starts at. So the names decide, not the size: a tab's least width is its name's, and the row
   takes another line exactly when those do not fit (measured 320 to 700 px, 100% to 300%, five places). */
describe('the tabs at any Text Size', () => {
  it('take another line when their names do not fit', () => {
    expect(decls('.srch-corpus-row')['flex-wrap']).toBe('wrap');
    expect(decls('.srch-corpus-btn')).toMatchObject({ width: 'min-content', 'max-width': '100%', 'overflow-wrap': 'break-word' });
  });
  it('share what is left by the length of their counts', () => {
    expect(decls('.srch-corpus-btn').flex).toBe('calc(1 + var(--n, 0)) 1 auto');
  });
});

/* Seen live while fixing large-text-n3: a passage card's "Open Matthew 5" is a nowrap pill that ran past the card's
   edge at 300%. At large text it wraps inside the card and becomes a rounded box. */
describe("the passage card's Open button at large Text Size", () => {
  it('wraps inside the card instead of being cut', () => {
    const d = decls('.vot-large-text .srch-direct-open');
    expect(d['white-space']).toBe('normal');
    expect(d['max-width']).toBe('100%');
    expect(d['border-radius']).toBe('var(--r-card)');
  });
});

/* W10 (search200 e2e, the lw-ui 180% sweep on a 360 px phone): a section header's count sat beside its name, which
   left the name a word a line ("The / Scriptures / of / Truth"). At large text the header is a grid, name over
   count | chevron, so the name has the row's width. Below large text the row is the flex row it was. */
describe('the section headers at large Text Size', () => {
  it('put the count under the name, the chevron beside both', () => {
    const h = decls('.vot-large-text .srch-group-header');
    expect(h.display).toBe('grid');
    expect(h['grid-template-columns']).toBe('minmax(0, 1fr) auto');
    expect(decls('.vot-large-text .srch-group-name')['grid-row']).toBe('1');
    const c = decls('.vot-large-text .srch-group-count-inline');
    expect(c['grid-column']).toBe('1');
    expect(c['grid-row']).toBe('2');
    const v = decls('.vot-large-text .srch-group-header .srch-group-chevron');
    expect(v['grid-column']).toBe('2');
    expect(v['grid-row']).toBe('1 / span 2');
  });
  it('stay a flex row below large text', () => {
    expect(decls('.srch-group-header').display).toBe('flex');
  });
});

/* W10: a verse card's meta line ("John 2:17 · Faith Without Works Is Dead") ended in "…" beside the reference at 180%. */
describe("a verse card's meta line", () => {
  it('takes the next line instead of an ellipsis', () => {
    expect(decls('.srch-card-top')['flex-wrap']).toBe('wrap');
    const d = decls('.srch-card-loc.is-inline');
    expect(d['text-overflow']).toBeUndefined();
    expect(d['white-space']).toBeUndefined();
    expect(d.flex).toBe('1 1 auto');
  });
});

/* W10: the empty box read "Search everyt…" from 150% on a 360 px phone. With no query there is no ✕, so the hint takes
   its room, and the hint's size steps down only as far as the field's width needs ("Search the Bible"). */
describe('the empty search box hint', () => {
  it('takes the clear button room while it shows', () => {
    expect(px(decls('.search-input:placeholder-shown')['padding-right'])).toBe(14);
    expect(px(decls('.vot-large-text .search-input:placeholder-shown')['padding-right'])).toBe(14);
  });
  it('fits the field: never above the box size, smaller only as the pill needs', () => {
    expect(decls('.search-input::placeholder')['font-size']).toBe('min(1em, calc((100cqi - 56px) / 9.8))');
    expect(decls('.srch-input-row')['container-type']).toBe('inline-size');
  });
});

/* W10: a suggestion's name ("Faith Without W…" beside "James 2" at 100% in the phone's serif), the Go to rows ("Songs of
   the …" at 180%) and a passage card's "See it in the Scripture Web" (150%) ended in "…". All wrap between words. */
describe('the names on Search', () => {
  it('wrap instead of an ellipsis', () => {
    for (const sel of ['.srch-direct-also .ui-row.is-one .ui-row-title', '.ws2-also .ui-row .ui-row-title']) {
      const d = decls(sel);
      expect(d['white-space'], sel).toBe('normal');
      expect(d['text-overflow'], sel).toBe('clip');
    }
    for (const sel of ['.srch-row-t', '.srch-suggest-label', '.srch-hint', '.srch-line']) {
      expect(decls(sel)['font-family'] || decls(sel).flex, sel).toBeTruthy();
      expect(decls(sel)['white-space'], sel).toBeUndefined();
    }
  });
  it('a suggestion\'s hint takes the next line when the name needs the row', () => {
    expect(decls('.srch-suggest-item')['flex-wrap']).toBe('wrap');
    expect(decls('.srch-suggest-label').flex).toBe('1 1 auto');   // by the name's own length: rows of a like length stand alike
  });
});
