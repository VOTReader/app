/* app-css.sw-credit.test.js - the OpenBible.info credit in Scripture Web's bottom bar.
   lw-ui-19: on a phone on its side (640 x 360) zoomed into Genesis, the bar keeps Go to, Filters, List, Whole web and the
   zoom, leaving the key's slot 149 px; the credit ("Cross-reference data (c) OpenBible.info (CC-BY)", 229 px) was held on one
   line and ran 80 px out of it, under the Whole web pill (e2e-textzoom side ledger; tools/_sw-probe measure). In the bar it
   now breaks at its spaces when its slot is short; with room it stays one line. jsdom lays nothing out: the side ledger is
   the proof on screen, this keeps the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (sel) => { const m = CSS.match(new RegExp('(?:^|[}\\s])' + sel.replace(/[.*+?^$()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}')); return m ? m[1] : null; };

describe("Scripture Web bar's credit", () => {
  it('wraps at its spaces inside the key slot instead of running under the pills', () => {
    const v = block('.sw-root .sw-wbot .sw-legend-sub .sw-credit');
    expect(v, 'a rule for the credit in the bar').not.toBeNull();
    expect(v).toMatch(/white-space:\s*normal/);
    // one block: it moves past the count whole, not "63,418 connections · Cross-" / "reference data ..."
    expect(v).toMatch(/display:\s*inline-block/);
  });
});
