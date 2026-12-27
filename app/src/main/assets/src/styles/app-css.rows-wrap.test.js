/* app-css.rows-wrap.test.js: a bookmark's row and a note's row say their name and their place whole, at every text size. jsdom lays
   nothing out, so this pins the rules in app.css. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The declarations of every rule whose selector is `sel`. @param {string} sel */
const rules = (sel) => CSS.split('}').map((r) => r.split('{')).filter((p) => (p[p.length - 2] || '').trim() === sel).map((p) => p[p.length - 1]).join(';');

describe('rows that wrap', () => {
  it('a bookmark: the name, the place and the date ("The Parable of The Great L…", "Letters from Timothy · Le…")', () => {
    expect(rules('.bkm-row .ui-row-title, .bkm-row .ui-row-meta')).toMatch(/white-space:\s*normal[\s\S]*overflow-wrap:\s*break-word|overflow-wrap:\s*break-word[\s\S]*white-space:\s*normal/);
  });
  it('what he wrote on it keeps its lines, one thought under another', () => {
    for (const sel of ['.bkm-thought', '.bkm-row-thought']) expect(rules(sel), sel).toMatch(/white-space:\s*pre-line/);
  });
  it('a note: its place', () => {
    expect(rules('.note-row-source')).toMatch(/overflow-wrap:\s*break-word/);
    expect(rules('.note-row-source')).not.toMatch(/nowrap|ellipsis|hidden/);
  });
});
