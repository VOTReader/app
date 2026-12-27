/* app-css.marker-targets.test.js — item #10 of the 2026-10-22 idea sweep (A06.2, L2.3): the note, link and
   bookmark markers in the reading text were 14-16 px targets, hard to hit on a phone, and so were the note
   sheet's buttons and the bookmark row's options.
   ─────────────────────────────────────────────────────────────────────────────
   jsdom computes no styles, so these read app.css TEXT (as app-css.search200-b10.test.js does). A marker takes
   a tap near it through an invisible box the size of the line it sits in (not 44 px: a box that tall would take
   the taps meant for the words on the lines above and below); its glyph stays on top, so of two markers side by
   side each keeps its own. Out of the text, the targets are a full 44 px. */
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
      buf = '';
    } else buf += c;
  }
  return rules;
}
const RULES = parseRules(CSS);

/** The declarations of every top-level rule naming exactly `selector`, later rules winning. */
function decls(selector) {
  const out = {};
  for (const r of RULES) {
    if (!r.selectors.includes(selector) || r.at !== '') continue;
    for (const d of r.body.split(';')) {
      const k = d.indexOf(':');
      if (k > 0) out[d.slice(0, k).trim()] = d.slice(k + 1).trim();
    }
  }
  return out;
}

const BOOKMARK = '.inline-bookmark-icon';
const ICONS = ['.hl-note-icon', '.verse-link-icon', '.inline-link-icon'];

describe('#10 — the markers in the reading text take a tap near them', () => {
  it('a bookmark\'s carries an invisible box the size of its line around its glyph', () => {
    expect(decls(BOOKMARK).position).toBe('relative');
    const box = decls(BOOKMARK + '::before');
    expect(box.content).toBe("''");
    expect(box.position).toBe('absolute');
    const [v, h] = String(box.inset).split(/\s+/).map((x) => -parseFloat(x));
    expect(v).toBeGreaterThanOrEqual(7);       // 14 px + 2 x 8 = 30 px tall: the line, not the lines around it
    expect(v).toBeLessThanOrEqual(9);
    expect(h).toBeGreaterThanOrEqual(10);      // 34 px wide
  });

  it('a bookmark\'s keeps its glyph above any neighbour\'s box', () => {
    const svg = decls(BOOKMARK + ' svg');
    expect(svg.position).toBe('relative');
    expect(svg['z-index']).toBe('1');
  });

  it.each(ICONS)('%s has its tap area on the glyph itself, above any neighbour\'s box', (m) => {
    const svg = decls(m + ' svg');
    expect(svg['box-sizing']).toBe('content-box');
    const [v, h] = svg.padding.split(/\s+/).map(parseFloat);
    expect(2 * v + parseFloat(svg.height)).toBeGreaterThanOrEqual(30);   // the line, not the lines around it
    expect(2 * v + parseFloat(svg.height)).toBeLessThanOrEqual(34);
    expect(2 * h + parseFloat(svg.width)).toBeGreaterThanOrEqual(34);
    expect(svg['z-index']).toBe('1');
  });

  /* A line may break before a box of its own, joiner or not, and in Safari behind it too: one linked verse in ten had its
     icon alone on the next line, and on an iPhone one in seven that had a note's icon there as well. */
  it.each(ICONS)('%s is room in the line of its word, never a box that can stand alone on the next', (m) => {
    expect(decls(m).display).toBeUndefined();
    expect(decls(m)['white-space']).toBe('nowrap');
    expect(decls(m + '::before').content).toBe('"\\2060"');   // a verse ends with it: nothing after it, the padding alone broke off
    expect(decls(m + ' svg').position).toBe('absolute');
    expect(decls(m + '-badge').display).toBeUndefined();
  });

  it('a link\'s tap area leaves the note\'s icon before it alone', () => {
    const roomBefore = parseFloat(decls('.inline-link-icon')['padding-inline-start']) - parseFloat(decls('.inline-link-icon svg').width) - 1;
    for (const note of ['.hl-keep', '.hl-note-icon']) {
      const svg = decls(note + ' + .inline-link-icon svg');
      expect(parseFloat(svg['padding-inline-start'])).toBe(roomBefore);   // from the end of the note's glyph on
      expect(parseFloat(svg['inset-inline-start'])).toBe(0);              // and the link's own glyph stays where it is
    }
  });

  it('a stacked note marker\'s count stays above its glyph', () => {
    expect(Number(decls('.hl-note-icon-badge::after')['z-index'])).toBeGreaterThan(1);
  });
});

describe('#10 — out of the text the targets are 44 px', () => {
  it('the note sheet\'s Save and Cancel are the shared buttons, 48 px tall', () => {
    // r-note (W2f): Cancel | Save are .ui-btn (min-height var(--btn-h), 48 px).
    expect(decls('.ui-btn')['min-height']).toBe('var(--btn-h)');
  });

  it('the note colour dot sits in a 44 px button that takes no more room than the dot', () => {
    const hit = decls('.note-sheet-color-hit');
    expect(hit.width).toBe('44px');
    expect(hit.height).toBe('44px');
    expect(hit.margin).toBe('-13px');          // 44 - 2 x 13 = the dot's 18 px
  });

});
