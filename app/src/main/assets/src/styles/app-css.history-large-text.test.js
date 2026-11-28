/* app-css.history-large-text.test.js — History's visit rows give the title the line at large text (history-lt r1, 11-28).
   A visit row has a remove ×, so ListRow wraps its title and time in a .ui-row-main button. The large-text grid that drops
   a trailing value under the words matches only a value that is a direct child of the row
   (:has(> .ui-row-value)), so History never got it: at 360 px and 300 % "Chosen by God" kept 17–68 px beside a
   160–237 px time and was cut to an ellipsis, its meta line too. At large text the button is now a one-column grid: the
   words take the whole line and the time sits under them, left, as the shared grid lays out other value rows. Below
   large text nothing changes. jsdom computes no layout, so this reads app.css's text; history-lt/r1 is the proof on
   screen (box check and pairs). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first rule whose selector list is exactly `sel`, or null. */
function rule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = CSS.match(new RegExp('(^|[{}])\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}

describe('History at large text: the title gets the line, the time sits under it', () => {
  it('the visit row\'s button is a one-column grid at large text, so the words take the whole line', () => {
    const b = rule('.vot-large-text .history-entry-card > .ui-row-main');
    expect(b).not.toBeNull();
    expect(b).toMatch(/display:\s*grid/);
    expect(b).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(b).toMatch(/row-gap:\s*2px/);   // the shared large-text grid's gap between the words and the value
  });

  it('the time drops under the words, left-aligned and free to wrap at its spaces, never cut', () => {
    const b = rule('.vot-large-text .history-entry-card > .ui-row-main > .ui-row-value');
    expect(b).not.toBeNull();
    expect(b).toMatch(/justify-self:\s*start/);
    expect(b).toMatch(/text-align:\s*left/);
    expect(b).toMatch(/white-space:\s*normal/);
    expect(b).toMatch(/min-width:\s*0/);
  });

  it('only at large text: no History rule below it touches the row\'s button', () => {
    expect(CSS).not.toMatch(/(^|[{}])\s*\.history-entry-card\s*>\s*\.ui-row-main\s*\{/);
  });
});
