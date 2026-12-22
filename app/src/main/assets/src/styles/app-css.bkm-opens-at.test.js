/* app-css.bkm-opens-at.test.js — a bookmark row's "Opens at" preview line stays whole at every text size.
   At 130 % on phone widths (360 / 411 px), .bkm-row-opens kept white-space: nowrap + ellipsis below
   .vot-large-text (180 %), crushing and clipping more than a third of the line in Library > Bookmarks.
   Wrapping on the base rule lets the line stay readable at 100 %, 130 % and 180 % alike; jsdom lays
   nothing out, so e2e-textzoom and the before/after shots prove the pixels while this pins the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the rule whose selector is `sel` (first match), or null. */
function rule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = CSS.match(new RegExp('(^|[}\\s])' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}

describe("a bookmark row's Opens at line", () => {
  it('wraps onto whole lines at every text size instead of clipping with a one-line ellipsis', () => {
    const r = rule('.bkm-row-opens');
    expect(r).not.toBeNull();
    expect(r).toMatch(/display:\s*block/);
    expect(r).toMatch(/min-width:\s*0/);
    expect(r).toMatch(/white-space:\s*normal/);
    expect(r).toMatch(/overflow-wrap:\s*break-word/);
    expect(r).not.toMatch(/white-space:\s*nowrap/);
    expect(r).not.toMatch(/text-overflow:\s*ellipsis/);
    expect(r).not.toMatch(/overflow:\s*hidden/);
  });

  it('does not leave a redundant .vot-large-text .bkm-row-opens override behind', () => {
    expect(rule('.vot-large-text .bkm-row-opens')).toBeNull();
  });

  it('the name, the place and the date wrap whole, never cut ("The Parable of The Great L…", "Letters from Timothy · Le…")', () => {
    const r = rule('.bkm-row .ui-row-title, .bkm-row .ui-row-meta');
    expect(r).toMatch(/white-space:\s*normal/);
    expect(r).toMatch(/overflow-wrap:\s*break-word/);
  });

  it('a note row says its place whole', () => {
    const all = [...CSS.matchAll(/(?:^|[}\s])\.note-row-source\s*\{([^}]*)\}/g)].map((m) => m[1]).join(';');
    expect(all).toMatch(/overflow-wrap:\s*break-word/);
    expect(all).not.toMatch(/nowrap|ellipsis|hidden/);
  });
});
