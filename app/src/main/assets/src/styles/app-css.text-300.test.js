/* app-css.text-300.test.js — lw-ui-13: three cuts lw-check-3 found at 300 % (lanes/lw-check/out/lw-check-3-sheet.png).
   1. Settings > Text size: at 320 px / 300 % "300%" and "RESET" do not fit on one line and Reset ran 20 px past its card
      (it does not shrink). Its row now wraps at large text and Reset keeps the right edge on its own line.
   2. Scriptures > All books: a book name wider than its row (Deuteronomy at 360 px / 300 %, 102 px over at 320) was cut to
      "Deute…"; at large text a row title already wraps between words, and now a word longer than the line breaks inside
      itself instead of being cut. Same rule fixes Revelation in Groups and History's long letter titles ("Protec…").
   3. History: the month name never breaks (a word), but at 320 px / 300 % SEPTEMBER still ran 27 px past its header and
      7 px off the screen (its tracking is already held to 1 px at large text); where the History screen holds under 8.5 rem
      the month label's size is capped to what fits the header's content width (container units), never above its own.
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
/** The body of the @container vot-history (max-width: 8.5rem) block. */
function narrowHistory() {
  const i = RAW.search(/@container\s+vot-history\s*\(max-width:\s*8\.5rem\)\s*\{/);
  if (i < 0) return '';
  let d = 0, j = RAW.indexOf('{', i);
  for (let k = j; k < RAW.length; k++) { if (RAW[k] === '{') d++; else if (RAW[k] === '}' && --d === 0) return RAW.slice(j + 1, k); }
  return '';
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

  it('History: where the screen is narrow, the month label is capped to the header\'s width so SEPTEMBER fits whole', () => {
    const body = narrowHistory();
    expect(body).not.toBe('');
    const fs = rule('.vot-large-text .history-month-label', body);
    expect(fs).toMatch(/font-size:\s*min\(\s*var\(--fs-16\)\s*,\s*calc\([^)]*cqi/);   // never above its own size; the cap follows the screen
    // and still never breaks inside the word
    expect(RAW).not.toMatch(/history-month-label[^{}]*\{[^}]*(overflow-wrap|word-break|min-width:\s*0)/);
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
  it('on a phone on its side a sheet keeps room for its words, and the Garden title keeps to two lines', () => {
    expect(RAW).toMatch(/@media \(orientation: landscape\) and \(max-height: 500px\) and \(min-width: 600px\) \{\s*\.vot-large-text \.ui-sheet-foot:not\(\.is-stacked\) \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\); \}\s*\.vot-large-text \.ui-sheet-foot > \.ui-btn \{ font-size: min\(var\(--ts-[a-z]+\), 7vh\); \}/);
    expect(rule('.vot-large-text .garden-title')).toMatch(/font-size:\s*min\(var\(--ts-headline\),\s*10vw\)/);
  });
  it('a name in Up next is never cut at large text', () => {
    expect(rule('.vot-large-text .audio-manager-queue-main strong')).toMatch(/-webkit-line-clamp:\s*unset/);
  });
});
