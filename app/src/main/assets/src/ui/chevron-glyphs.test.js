// @ts-nocheck — reads the ui/ sources through node fs, as the other source-census tests do
/* look-4 (audit 11-23): chevrons typed as text (›, ▸) drew at a font's size and weight beside the kit's stroked
   chevron icon, so two rows in one card (Home's Continue and a plan offer) carried two kinds of arrow. Every row and
   link chevron is the kit's <UiIcon name="chev">. This census reads each screen and component source.
   Left on purpose: the search screen's cards (SrchCard, SrchTopicCard; the search chat owns them this week) and the
   Scripture Web's fallback pager (‹ › as a pair of page buttons, not a row chevron). */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, dirname, relative } from 'path';
import { fileURLToPath } from 'url';

const UI = dirname(fileURLToPath(import.meta.url));
const LEFT = new Set(['components/SrchCard.jsx', 'components/SrchTopicCard.jsx', 'scripture-web/WebFallbackList.jsx']);

/** @param {string} dir @returns {string[]} */
function jsxFiles(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return jsxFiles(p);
    return /\.jsx$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

/* A glyph as an element's whole text (">›<"), as a JSX string child ({'›'}), or as one side of a toggle (? '⌄' : '›'). */
const GLYPH = /(>\s*[›▸]\s*<)|(\{\s*['"][›▸]['"]\s*\})|(['"][⌄›▸]['"]\s*:\s*['"][⌄›▸]['"])/;

describe('look-4: chevrons are the kit icon, not typed glyphs', () => {
  it('no screen or component draws › or ▸ as text', () => {
    const hits = [];
    for (const f of jsxFiles(UI)) {
      const rel = relative(UI, f).replace(/\\/g, '/');
      if (LEFT.has(rel)) continue;
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        if (GLYPH.test(line)) hits.push(rel + ':' + (i + 1));
      });
    }
    expect(hits).toEqual([]);
  });
  it('the census can see a glyph (it fails on one)', () => {
    expect(GLYPH.test('<span className="upnext-chev" aria-hidden="true">›</span>')).toBe(true);
    expect(GLYPH.test("<span>{'›'}</span>")).toBe(true);
    expect(GLYPH.test("{earlier ? '⌄' : '›'}")).toBe(true);
    expect(GLYPH.test('<UiIcon name="chev" size="sm" />')).toBe(false);
  });
});
