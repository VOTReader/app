/* app-css.notesheet-value.test.js — the note sheet's Notebook row keeps a long notebook name on the card.
   A name with no space (a 40-letter notebook, "Commandmentsofobedience") ran off the sheet from 100 % (to x 499 on a
   360 px phone, 813 at 170 %), the word "Notebook" squeezed to nothing, and at 200-300 % the name sat in a 35-70 px
   column beside a title that took the lead column. jsdom computes no layout; notesheet/r1 is the proof on screen. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the rule whose selector list is exactly `sel` (first match), or null. */
function rule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = CSS.match(new RegExp('(^|[}\\s])' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}

/* The verse he writes about was gone after some 200 letters at large text, 520 at the usual size (412 px, the keyboard up). */
describe('the words a note is about, while it is written', () => {
  const at = CSS.indexOf('@container note-sheet (min-height:');
  const room = CSS.slice(at, CSS.indexOf('\n    }', at));
  it('stay over his own, on the sheet\'s ground, and only where the screen holds enough lines', () => {
    expect(at).toBeGreaterThan(-1);
    expect(room).toMatch(/\.rd-quote:has\(\+ \.note-sheet-grow\) \{[^}]*position: sticky;[^}]*background: var\(--sheet\)/);
    expect(CSS.match(/\.rd-quote:has\(\+ \.note-sheet-grow\)/g), 'nowhere else: at large text they go with the page').toHaveLength(1);
  });
  it('and the caret is brought up below them, not under them', () => {
    expect(room).toMatch(/\.rd-note-middle:has\(> \.note-sheet-grow\) \{ scroll-padding-top:/);
  });
  it('the place over them is one line, small enough at large text for the longest reference', () => {
    expect(rule('.rd-note-sheet > .ui-sheet-head > .ui-sheet-title')).toMatch(/font-size: min\(var\(--ts-sheet\), 8\.5vw\);.*white-space: nowrap/);
  });
});

describe('the note sheet\'s Notebook row', () => {
  it('the notebook names shrink with the row and break anywhere rather than run off the sheet', () => {
    const b = rule('.note-edit-nb-row .ui-row-value');
    expect(b).not.toBeNull();
    expect(b).toMatch(/margin-left:\s*auto/);
    // .ui-row-value is flex: none, so without a shrink the min-width and the wrap never come into play below large text
    expect(b).toMatch(/flex-shrink:\s*1/);
    expect(b).toMatch(/min-width:\s*0/);
    expect(b).toMatch(/overflow-wrap:\s*anywhere/);
  });
  it('the word "Notebook" keeps its letters beside them', () => {
    expect(rule('.note-edit-nb-row > .ui-row-title')).toMatch(/flex:\s*none/);
  });
  it('at large text the title takes the text row, so the names get the row\'s width under it, not a sliver', () => {
    expect(rule('.vot-large-text .note-edit-nb-row > .ui-row-title')).toMatch(/grid-area:\s*text/);
  });
  it('at large text the names start where the title starts, not pushed right by the row\'s margin-left: auto', () => {
    // the large-text grid sets justify-self: start; the row's own margin-left: auto (0,2,0) would beat it and right-align a short
    // value ("Not in one") under nothing
    expect(rule('.vot-large-text .note-edit-nb-row .ui-row-value')).toMatch(/margin-left:\s*0\b/);
  });
});
