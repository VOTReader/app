/* app-css.ui-seg-fit.test.js — a segmented control never cuts a label (colour-seg r1, 11-27).
   The track was a grid of equal minmax(0, 1fr) columns and each item nowrap + overflow: hidden, centred. A label wider
   than its third was cut on both sides: Edit note's "Highlighter" read "ighlighte" at 360 px from 160 % (scrollWidth over
   clientWidth from 140 %), the Downloads tabs' "On this phone" from 165 %. Below large text the track now wraps like the
   large-text one: items share the row equally while every label fits, a segment never gets narrower than its longest
   word, a label wraps at its spaces, and when even that does not fit a segment moves to a second row. jsdom computes no
   layout, so this reads app.css's text; colour-seg/r1 is the proof on screen (box check and pairs). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first rule whose selector list is exactly `sel`, or null. */
function rule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // the whole selector list: after a rule's end (or a block's start), so ".ui-seg" does not match ".vot-large-text .ui-seg"
  const m = CSS.match(new RegExp('(^|[{}])\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}

describe('a segmented control keeps every label whole', () => {
  it('the track wraps: a segment that cannot fit moves to a second row instead of being squeezed under its label', () => {
    const b = rule('.ui-seg');
    expect(b).not.toBeNull();
    expect(b).toMatch(/display:\s*flex/);
    expect(b).toMatch(/flex-wrap:\s*wrap/);
    expect(b).not.toMatch(/minmax\(0,\s*1fr\)/);
  });

  it('segments share the row equally while they fit, and none gets narrower than its longest word', () => {
    const b = rule('.ui-seg-item');
    expect(b).toMatch(/flex:\s*1 1 0(px|%)?\s*;/);
    expect(b).toMatch(/min-width:\s*min-content/);
  });

  it('a label may come within 4 px of its segment\'s edge before it wraps, so one the nowrap track showed whole stays on one line', () => {
    // the old label ran into its 6 px padding before a letter was lost; at 6 px "In the text" (360 px, 145 %) would wrap
    expect(rule('.ui-seg-item')).toMatch(/padding:\s*0 4px/);
  });

  it('a label wraps at its spaces, centred, rather than running under the clip', () => {
    const b = rule('.ui-seg-item');
    expect(b).not.toMatch(/white-space:\s*nowrap/);
    expect(b).toMatch(/white-space:\s*normal/);
    expect(b).toMatch(/text-align:\s*center/);
    expect(b).toMatch(/overflow-wrap:\s*break-word/);
  });

  it('the Scriptures\' Groups / All books switch, sized to its labels, keeps its two equal halves below large text', () => {
    // flex: none, width: auto there, so a flex track would size each half to its own word; the grid gives both the wider one
    expect(rule(':where(:root:not(.vot-large-text)) .rd-bindex-tools .ui-seg')).toMatch(/display:\s*grid/);
    expect(rule(':where(:root:not(.vot-large-text)) .rd-bindex-tools .ui-seg-item')).toMatch(/padding:\s*0 6px/);
  });

  it('large text keeps its own wrap rules', () => {
    expect(rule('.vot-large-text .ui-seg')).toMatch(/flex-wrap:\s*wrap/);
    expect(rule('.vot-large-text .ui-seg-item')).toMatch(/flex:\s*1 1 auto/);
  });
});

describe('the Scriptures\' Groups / All books switch at large text (colour-seg fix, 11-30)', () => {
  it('may shrink to its row, so its own wrap moves a segment down instead of running past the screen', () => {
    // flex: none kept it one row as wide as both labels: 362 px in a 320 px column at 300 %, 360 px wide
    expect(rule('.rd-bindex-tools .ui-seg')).toMatch(/flex:\s*none/);
    const b = rule('.vot-large-text .rd-bindex-tools .ui-seg');
    expect(b).not.toBeNull();
    expect(b).toMatch(/flex:\s*0 1 auto/);
    expect(b).toMatch(/min-width:\s*0/);
    expect(b).toMatch(/max-width:\s*100%/);
  });
});
