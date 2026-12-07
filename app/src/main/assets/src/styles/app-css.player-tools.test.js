/* app-css.player-tools.test.js - the player's four tiles (Speed, Sleep, Voice, Up next) and the value under each word.
   lw-ui-19: the value was one line cut with an ellipsis, so the Voice tile read "Text-to-spe..." at 130 % on a 1024 x 768
   tablet and at 180 % on a 600 px one (e2e-textzoom tablet ledger; 128 of 142 px at 600 x 960), and "Read by Be..." for
   a reader's voice. It now breaks at its spaces and hyphens ("Text-to-" / "speech") onto at most three centred lines,
   mid-word only when one word alone is wider than the tile. At 180 % in a 360 px phone's tile "speech" alone is wider
   than the tile, so it still reads "Text-" / "to-" / "spee..." (the one Voice line left in the upright ledger). jsdom lays nothing out: the tablet ledger is the proof on screen, this keeps the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (sel) => { const m = CSS.match(new RegExp(sel.replace(/[.*+?^$()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}')); return m ? m[1] : null; };

describe("the player tile's value", () => {
  it('wraps at spaces and hyphens instead of cutting the word with an ellipsis', () => {
    const v = block('.np-tool-value');
    expect(v).not.toMatch(/white-space:\s*nowrap/);
    expect(v).not.toMatch(/text-overflow:\s*ellipsis/);
    // a word wider than the tile on its own still breaks rather than vanish past overflow:hidden
    expect(v).toMatch(/overflow-wrap:\s*break-word/);
    expect(v).toMatch(/text-align:\s*center/);
  });
  it('takes three lines at most (Up next is three at 180 % in a 360 px tile, so the row grows no taller)', () => {
    const v = block('.np-tool-value');
    expect(v).toMatch(/-webkit-line-clamp:\s*3/);
    expect(v).toMatch(/display:\s*-webkit-box/);
    expect(v).toMatch(/-webkit-box-orient:\s*vertical/);
  });
});
