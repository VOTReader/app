/* app-css.text-300.test.js — lw-ui-13: two cuts lw-check-3 found at 300 % (lanes/lw-check/out/lw-check-3-sheet.png).
   1. Settings > Text size: at 320 px / 300 % "300%" and "RESET" do not fit on one line and Reset ran 20 px past its card
      (it does not shrink). Its row now wraps at large text and Reset keeps the right edge on its own line.
   2. Scriptures > All books: a book name wider than its row (Deuteronomy at 360 px / 300 %, 102 px over at 320) was cut to
      "Deute…"; at large text a row title already wraps between words, and now a word longer than the line breaks inside
      itself instead of being cut. Same rule fixes Revelation in Groups and History's long letter titles ("Protec…").
   jsdom computes no layout: this reads app.css's text. The proof on screen (before/after at 320 and 360 px, 300 %, three
   faces, dark and light) is D:/Swarm/lanes/lw-ui/out/l13. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const RAW = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function rule(sel, src = RAW) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = src.match(new RegExp('(^|[{}])\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}
describe('300 % leftovers (lw-ui-13)', () => {
  it('Text size: the value and Reset row wraps at large text, Reset keeping the right edge', () => {
    const foot = rule('.vot-large-text .ws1-txtsize-foot');
    expect(foot).toMatch(/flex-wrap:\s*wrap/);
    expect(rule('.vot-large-text .ws1-txtsize-foot .txtsize-reset')).toMatch(/margin-left:\s*auto/);
  });

  it('a row title at large text breaks a word longer than its line instead of cutting it', () => {
    const r = rule('.vot-large-text .ui-row-title, .vot-large-text .ui-row-meta');
    expect(r).toMatch(/white-space:\s*normal/);
    expect(r).toMatch(/overflow-wrap:\s*break-word/);
  });

  it('a row\'s title breaks inside a word only where the word is wider than the row: never `anywhere`, which would let the value beside it squeeze the words', () => {
    expect(rule('.ui-row-title')).not.toMatch(/anywhere|word-break/);
  });

  /* access (12-23): walked at 360 px and 412 px, 200 % and 300 %, dark and light. */
  it('a button, a section\'s own control and a field keep their words inside the page', () => {
    expect(rule('.vot-large-text .ui-btn')).toMatch(/max-width:\s*100%[\s\S]*white-space:\s*normal/);
    expect(rule('.vot-large-text .ui-label-row')).toMatch(/flex-wrap:\s*wrap/);
    expect(rule('.vot-large-text .ui-label-row .ui-label')).toMatch(/flex:\s*1 1 min-content/);
    expect(rule('.vot-large-text .ui-field')).toMatch(/height:\s*auto;\s*min-height:\s*var\(--field-h\)/);
    expect(rule('.tab-switcher-new')).toMatch(/min-width:\s*min\(11rem,\s*100%\)/);
  });
  it('a title that is one long word stays whole on a phone', () => {
    for (const sel of ['.vot-large-text .note-card-num, .vot-large-text .note-card-title', '.vot-large-text .settings-group-head .settings-section-label', '.vot-large-text .jrn-grow-title']) expect(rule(sel), sel).toMatch(/font-size:\s*min\(var\(--ts-[a-z]+\),\s*\d+vw\)/);
  });
  /* 2026-12-27, both engines: "Addendum" over the second part of "Christmas" ran 40 px off a 360 px screen, and "HAMASHIACH"
     in a letter quoted beside Matthew 1 lost its last letter at the card's edge. Neither can be scrolled to. */
  it('a heading inside a letter, and a letter quoted in a study\'s notes, lose nothing at the edge', () => {
    expect(rule('.vot-large-text .letter-heading')).toMatch(/font-size:\s*min\(var\(--fs-24\),\s*16\.5vw\)/);
    expect(rule('.vot-note-excerpt')).toMatch(/overflow-wrap:\s*break-word/);
  });
  it('on a phone on its side a sheet keeps room for its words, and the Garden title keeps to two lines', () => {
    expect(RAW).toMatch(/@media \(orientation: landscape\) and \(max-height: 500px\) and \(min-width: 600px\) \{\s*\.vot-large-text \.ui-sheet-foot:not\(\.is-stacked\) \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\); \}\s*\.vot-large-text \.ui-sheet-foot > \.ui-btn \{ font-size: min\(var\(--ts-[a-z]+\), 7vh\); \}/);
    expect(rule('.garden-title')).toMatch(/font-size:\s*min\(var\(--ts-headline\),\s*7\.5vw\)/);
  });
  it('a name in Up next is never cut at large text', () => {
    expect(rule('.vot-large-text .audio-manager-queue-main strong')).toMatch(/-webkit-line-clamp:\s*unset/);
  });
});
