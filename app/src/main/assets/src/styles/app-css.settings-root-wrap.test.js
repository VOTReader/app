/* app-css.settings-root-wrap.test.js — Settings' first screen wraps a group's name instead of cutting it short.
   jsdom computes no layout; the before/after shots are the proof on screen, this keeps the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe("Settings' first screen keeps every group's name whole", () => {
  it('row titles and lines on the Settings root wrap at their spaces, at every text size', () => {
    const m = CSS.match(/(^|[}\s])\.ws1-settings\.is-root \.ui-row-title, \.ws1-settings\.is-root \.ui-row-meta\s*\{([^}]*)\}/);
    expect(m).not.toBeNull();
    expect(m[2]).toMatch(/white-space:\s*normal/);
    expect(m[2]).toMatch(/overflow-wrap:\s*break-word/);
  });
});

describe("the restore sheet's Backup and This phone columns stay inside the card at large text", () => {
  const body = (sel) => {
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = CSS.match(new RegExp('(^|[}\\s])' + esc + '\\s*\\{([^}]*)\\}'));
    return m ? m[2] : null;
  };
  it('the pair keeps its natural width as its basis, in the counts\' own em, and its columns shrink to halves once 5 em each would not fit', () => {
    const b = body('.vot-large-text .ws3-counts.has-here .ws3-count-pair');
    expect(b).toMatch(/flex:\s*1 1 calc\(10em \+ var\(--sp-4\)\)/);   // not 100%: beside a short name it stays on the name's line
    expect(b).toMatch(/font-size:\s*var\(--ts-meta\)/);                 // 5 em of the counts, as the cells' min-width was
    expect(b).toMatch(/display:\s*grid/);
    expect(b).toMatch(/grid-template-columns:\s*repeat\(2,\s*min\(5em,\s*calc\(\(100% - var\(--sp-4\)\) \/ 2\)\)\)/);
    expect(b).toMatch(/justify-content:\s*end/);
    expect(b).toMatch(/min-width:\s*0/);
  });
  it('a cell may wrap, so nothing is held wider than its half', () => {
    const b = body('.vot-large-text .ws3-counts.has-here .ws3-count-pair .ws3-count-n');
    expect(b).toMatch(/min-width:\s*0/);
    expect(b).toMatch(/white-space:\s*normal/);
    expect(b).toMatch(/overflow-wrap:\s*break-word/);
  });
  it('the This phone header may use half the gap beside it, so it keeps one line where it fits and 8 px always stays beside Backup', () => {
    expect(body('.vot-large-text .ws3-counts.has-here .ws3-count.is-head .ws3-count-pair > .ws3-count-n:last-child')).toMatch(/margin-left:\s*calc\(-0\.5 \* var\(--sp-4\)\)/);
  });
});

describe("the restore sheet's Backup and This phone column heads are readable in both themes", () => {
  // lw-check-9b: they were --text-3, 3.13:1 on the light sheet's surface-2 and 4.11:1 in dark (AA asks 4.5 at this size).
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const tokens = [...CSS.matchAll(/--surface-2:\s*(#[0-9a-f]{6});[\s\S]*?--text-2:\s*(#[0-9a-f]{6});\s*--text-3:\s*(#[0-9a-f]{6});/gi)];
  it('the head cells take a text colour that clears 4.5:1 on the card in dark and in light', () => {
    const m = CSS.match(/(^|[}\s])\.ws3-count\.is-head \.ws3-count-n\s*\{([^}]*)\}/);
    expect(m).not.toBeNull();
    const tok = (m[2].match(/color:\s*var\(--(text-\d)/) || [])[1];
    expect(tok).toBeTruthy();
    expect(tokens.length).toBeGreaterThanOrEqual(2);   // the dark and the light palette
    for (const t of tokens) {
      const ink = tok === 'text-2' ? t[2] : tok === 'text-3' ? t[3] : null;
      expect(ink, tok).toBeTruthy();
      expect(ratio(ink, t[1])).toBeGreaterThanOrEqual(4.5);
    }
  });
});
