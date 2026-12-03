/* app-css.android-serif.test.js — lw-ui-14: what a Pixel really draws (lw-engine-12's FOUNDs, measured with
   tools/e2e-textzoom.mjs --fonts-dir android: Noto Serif, wider than Windows' Times).
   #2 The Scriptures index's bar title "The Scriptures of Truth" was cut to "...of Tr..." at 360 px at 100 % (48 px over at
      320): on that screen it may take two balanced lines, as every bar title does at large text.
   #1/#7 The Scripture index rows (Groups, All books, a genre's books): the count kept its place beside the name and
      squeezed to a word a line, then ran over the chevron (165 % at the Pixel's 411/427 px, 130 % at 360/320). The
      index is a size container now; below the width its longest name and count need side by side (Groups ~22.8 rem in
      Noto, books ~17.7 rem), the count goes under the name as at large text. Thresholds 19.5 / 17.25 rem keep 360 px and
      320 px at 100 % as they were in Windows' face.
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

  it('the index is a size container, and the Groups list is marked so it can take its own width', () => {
    expect(RAW).toMatch(/(^|[{}])\s*\.rd-bindex\s*\{[^}]*container:\s*vot-bindex\s*\/\s*inline-size/);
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
});
