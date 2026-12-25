/* app-css.songs.test.js — the covers of Songs in a wide window and at large text.
   ─────────────────────────────────────────────────────────────────────────────
   jsdom computes no styles, so this reads app.css text; the widths were looked at on the built app (412, 768, 1280 px). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations written for exactly `selector`, the last one winning; `at`: inside that media query. */
function decls(selector, at = '') {
  const out = {};
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const line of CSS.split('\n')) {
    const media = /@media \(([^)]*)\)/.exec(line);
    if ((media ? media[1] : '') !== at) continue;
    const m = new RegExp('(?:^|[{}]|\\s)' + esc + ' \\{([^}]*)\\}').exec(line);
    if (!m || (!media && !line.trim().startsWith(selector + ' {'))) continue;
    for (const d of m[1].split(';')) { const k = d.indexOf(':'); if (k > 0) out[d.slice(0, k).trim()] = d.slice(k + 1).trim(); }
  }
  return out;
}

describe('the bar', () => {
  it('keeps a song’s long maker off the pause button, and leaves a letter the whole line ("1 min left · 1 of 29" at 360 px)', () => {
    expect(/\.audio-bar-summary \{[^}]*?padding: ([^;]*);/.exec(CSS)[1]).toBe('0');
    expect(decls('.audio-bar.is-song .audio-bar-summary')['padding-right']).toBe('6px');
  });
});

describe('the covers of Songs', () => {
  it('a name on a song’s card has more room in a wide window', () => {
    const phone = parseFloat(decls('.sg-face').width), wide = parseFloat(decls('.sg-face', 'min-width: 700px').width);
    expect(phone).toBe(94);
    expect(wide).toBeGreaterThanOrEqual(130);   // "Volumes of Truth" on one line
    expect(CSS.indexOf('.sg-face { width: ' + wide)).toBeGreaterThan(CSS.indexOf('.sg-face { flex'));   // same weight: the later one counts
  });

  /* "Scriptu / re", "CaiAshe / r13" at 300 %. A long word ("Electronic") is 5.6 em wide, a long handle ("penniwoodz") 6. */
  it('at large text a name grows only as far as its cover has room for a whole word', () => {
    const vw = (sel) => Number(/^min\(.*, ([\d.]+)vw\)$/.exec(decls(sel)['font-size'] || '')?.[1]);
    const shelf = (sel) => Number(/^min\(.*, ([\d.]+)vw\)$/.exec(decls(sel).width || '')?.[1]);
    expect(decls('.vot-large-text .sg-tiles')['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))');
    const column = (360 - 24 - 12) / 2 / 3.6;   // a tile of two across on a 360 px phone, in vw
    expect(vw('.vot-large-text .sg-tile-name') * 5.6).toBeLessThanOrEqual(column);
    expect(vw('.vot-large-text .sg-people .sg-tile-name') * 6).toBeLessThanOrEqual(column);
    expect(shelf('.vot-large-text .sg-rail > .sg-tile.sg-tile')).toBeGreaterThanOrEqual(column);
    expect(shelf('.vot-large-text .sg-rail.sg-people > .sg-tile.sg-tile')).toBeGreaterThanOrEqual(column);
  });
});
