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

describe('the covers of Songs', () => {
  it('a name on a song’s card has more room in a wide window', () => {
    const phone = parseFloat(decls('.sg-face').width), wide = parseFloat(decls('.sg-face', 'min-width: 700px').width);
    expect(phone).toBe(94);
    expect(wide).toBeGreaterThanOrEqual(130);   // "Volumes of Truth" on one line
    expect(CSS.indexOf('.sg-face { width: ' + wide)).toBeGreaterThan(CSS.indexOf('.sg-face { flex'));   // same weight: the later one counts
  });
});
