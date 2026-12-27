/* lw-ui-8 (large-text sweep, 12-02): nothing that carries meaning is cut off at text 180 % on a 360 px phone.
   Each block pins the CSS one screen's fix rests on; the pictures are in D:/Swarm/lanes/lw-ui/out/pics/b8/. */
import { describe, it, expect } from 'vitest';
import { gardenSizes } from '../utils/garden.js';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8');

/** The declaration block of the first rule whose selector text starts with `selector` (comments stripped). */
function ruleBlock(css, selector) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const idx = bare.indexOf(selector);
  if (idx === -1) return null;
  const open = bare.indexOf('{', idx);
  const close = bare.indexOf('}', open);
  if (open === -1 || close === -1) return null;
  return bare.slice(open + 1, close);
}

describe('Chapter list: a note count never splits from its word', () => {
  // Matthew's study list at 1.8 / 360 px: 'Chapter 1 · 2 min · 4' then 'notes' alone on the next line.
  it('the kit\'s keep-together span works anywhere, not only in a sheet foot', () => {
    // a rule of its own, not the sheet foot's descendant rule (whose text also holds '.ui-nowrap {')
    expect(CSS).toMatch(/^\s*\.ui-nowrap \{ white-space: nowrap; \}/m);
  });
  it('the note chip wears it, so "4 notes" stays on one line', () => {
    const jsx = readFileSync(resolve(here, '..', 'ui', 'screens', 'ChapterIndex.jsx'), 'utf8');
    expect(jsx).toMatch(/className="idx-note-chip ui-nowrap"/);
  });
});

describe('Answers: a section head\'s note drops under the label instead of running off screen', () => {
  // Charts and videos at 1.8 / 360 px: 'CHARTS  Open here · pinch to zoom' ran 63 px past the right edge (A26's wrap
  // started only at Text Size 2, .ans-ts2).
  it('every section head wraps (nothing moves while both items fit)', () => {
    expect(ruleBlock(CSS, '.ans-sechead {')).toMatch(/flex-wrap:\s*wrap/);
  });
  it('the media page\'s note may wrap itself at the narrowest widths', () => {
    expect(ruleBlock(CSS, '.ans-media-page .ans-sechead .ans-count {')).toMatch(/white-space:\s*normal/);
  });
});

describe("Answers: the commandment sheet's step buttons show the whole name", () => {
  // 'III · His name in vain' was cut at text 1 on 360 px already; at 1.8 both were ('V · Honor par…').
  it('the label wraps instead of being clipped', () => {
    const b = ruleBlock(CSS, '.ans-cmd-step .ans-tile-btn{');
    expect(b).toMatch(/white-space:normal/);
    expect(b).not.toMatch(/nowrap|overflow:hidden/);
  });
  it('a two-line button has the corners of every button', () => {
    expect(ruleBlock(CSS, '.ans-cmd-step .ans-tile-btn{')).toMatch(/border-radius:var\(--r-pill\)/);
  });
  it('at large text the two stack, each the sheet\'s full width', () => {
    expect(ruleBlock(CSS, '.vot-large-text .ans-cmd-step{')).toMatch(/grid-template-columns:minmax\(0,\s*1fr\)/);
  });
});

describe("Garden: the bar's title is never cut", () => {
  // 'A Return to T…' at text 1.8, and with Share beside it at 360 px: the title wraps instead, at any size.
  it('wraps where one line cannot hold it', () => {
    const b = ruleBlock(CSS, '    .garden-title {');
    expect(b).toMatch(/text-wrap:\s*balance/);
    expect(b).not.toMatch(/nowrap|ellipsis/);
  });
});

describe("Scripture Web's list (no WebGL): nothing pushed off screen", () => {
  // At 1.8 / 360 px the note ran one word per line beside its buttons and 'My Web' sat 27 px off screen; the
  // '532 connections' count ran 53 px off.
  it('the note wraps its buttons under the words when they do not fit beside them', () => {
    expect(ruleBlock(CSS, '.swf-note {')).toMatch(/flex-wrap:\s*wrap/);
    expect(ruleBlock(CSS, '.swf-note > span {')).toMatch(/flex:\s*1 1 7\.5em/);
  });
  it('the count drops under the heading', () => {
    expect(ruleBlock(CSS, '.swf-count-row {')).toMatch(/flex-wrap:\s*wrap/);
  });
});

describe('Scriptures: the translation pill shows the whole name', () => {
  // At 1.8 on 360 px, 7 of the 10 names were cut ("Berean Standard Bi…"), at 2.0 all of them; on 320 px from 1.3.
  it('the name wraps instead of ending in an ellipsis', () => {
    const b = ruleBlock(CSS, '.rd-trans-name {');
    expect(b).not.toBeNull();
    expect(b).toMatch(/white-space:\s*normal/);
    expect(b).not.toMatch(/text-overflow:\s*ellipsis/);
    expect(b).not.toMatch(/nowrap/);
  });
  it('the code stays whole ("NKJV-R" never splits at its hyphen)', () => {
    expect(ruleBlock(CSS, '.rd-trans-code {')).toMatch(/white-space:\s*nowrap/);
  });
  it('a two-line pill is a rounded box: --r-pill is the cards\' 12 px corner, never a full round', () => {
    const b = ruleBlock(CSS, '.rd-trans-pill {');
    expect(b).toMatch(/border-radius:\s*var\(--r-pill\)/);
    expect(CSS).toMatch(/--r-pill:\s*12px;/);
    expect(b).toMatch(/text-align:\s*start/);
  });
});

describe('Journal: the voice-note sheet keeps its buttons and timer on screen', () => {
  // Record a voice note at 1.8 / 360 px: 'ancel | Resume | Finis' cut at both edges; Review: the 1.45-scaled
  // '0:00 / 0:03' was 464 px wide, the sheet scrolled sideways and 'Review voice note' lost its first letter.
  const JRN = readFileSync(resolve(here, 'journal-styles.js'), 'utf8');
  it('the action row wraps (nothing moves while the three fit)', () => {
    expect(JRN).toMatch(/R\('\.jrn-rec-actions \{ display: flex; flex-wrap: wrap;/);
  });
  it('the total time drops under the running time as one piece', () => {
    expect(JRN).toMatch(/R\('\.jrn-rec-time-total \{ display: inline-block;/);
  });
  it('the space before the slash sits outside the inline-block, so it still shows ("0:00 / 0:03", not "0:00/")', () => {
    const jsx = readFileSync(resolve(here, '..', 'ui', 'sheets', 'JournalRecordingSheet.jsx'), 'utf8');
    expect(jsx).toMatch(/\{' '\}.*\r?\n\s*<span className="jrn-rec-time-total">\{'\/ ' \+/);
  });
  it('at large text the timer is not scaled on top of the text size', () => {
    expect(JRN).toMatch(/R\('\.vot-large-text \.jrn-rec-time \{ font-size: var\(--ts-display\);/);
  });
});

describe('Top bars: a title takes a second line at large text instead of an ellipsis', () => {
  // Scriptures at 1.8 / 320 px read 'The Scriptures of T…'.
  it('wraps to two lines under the large-text root class', () => {
    expect(ruleBlock(CSS, '.vot-large-text :where(.top-nav > .bar-title:not(.is-hero)) {')).toMatch(/white-space:\s*normal[\s\S]*-webkit-line-clamp:\s*2/);
  });
  it('a name standing in the page keeps the bar at 56: one line, or two smaller ones when it is too wide', () => {
    // The clamp grew the bar to 68.8 px at 1.8 for a title nobody had scrolled to yet.
    expect(ruleBlock(CSS, '.bar-title.is-hero.is-long {')).toMatch(/font-size:\s*var\(--fsc-18\);\s*line-height:\s*1\.1;/);
  });
  it('stays at one class, so a screen\'s own bar-title rule still wins', () => {
    expect(CSS).not.toMatch(/\.vot-large-text \.top-nav > \.bar-title \{/);
  });
});

describe('Pickers with a code column (Bible translation): the code stays whole', () => {
  // 1.8 / 320 px: 'NKJV-' then 'R' under it, touching 'Name', in the 54 px code column.
  it('at large text the code sits over the name, full width', () => {
    expect(ruleBlock(CSS, '.vot-large-text .select-sheet-option.has-code {')).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(ruleBlock(CSS, '.vot-large-text .select-sheet-option.has-code > * {')).toMatch(/grid-column:\s*1/);
  });
  it('and never splits at its hyphen', () => {
    expect(ruleBlock(CSS, '.vot-large-text .select-sheet-option-code {')).toMatch(/white-space:\s*nowrap/);
  });
});

describe('About: a link row shows its whole address', () => {
  // 1.8 / 360 px: 'thevolumesof…' (an address has no spaces, so the shared row title's ellipsis took it).
  it('the title wraps, breaking inside the address when it must', () => {
    expect(ruleBlock(CSS, '.ws3-link-row .ui-row-title {')).toMatch(/white-space:\s*normal;\s*overflow-wrap:\s*anywhere/);
  });
});

describe('Image quality (Garden): a size never splits from its unit', () => {
  // 1.8 / 360 px: 'Mobile · about 110' then 'MB' alone.
  it('the label joins the number and MB, and the dot to the name, with no-break spaces', () => {
    const labels = gardenSizes().map((s) => s.label);
    expect(labels.length).toBeGreaterThan(1);
    for (const l of labels) expect(l).toMatch(/^\S+\u00a0· about [\d.,]+\u00a0[MG]B$/);
  });
});

describe('Install steps: "Watch how on YouTube" stays on one line', () => {
  // at 1.8 / 360 px the arrow every outside link ends with stood alone on a second line (12-27)
  it('the line stops growing where it still fits a small phone', () => {
    expect(ruleBlock(CSS, '.install-steps-watch {')).toMatch(/font-size:\s*min\(var\(--fs-16\), 24px\)/);
  });
});

describe('A plan\'s day: a reading keeps the row\'s width', () => {
  // 1.8 / 360 px: "God Is The Fostere-r and Protect-or" in 126 px, a row 642 high, beside "you are here"; Psalm 15 the same beside "Count it"
  it('"you are here" and "Count it" stand under it', () => {
    expect(ruleBlock(CSS, '.vot-large-text .pl-read:has(> .pl-count) > .pl-read-open {')).toMatch(/flex-basis:\s*calc\(100% - 44px\)/);
    expect(ruleBlock(CSS, '.vot-large-text .pl-read-open:has(> .pl-here) {')).toMatch(/flex-wrap:\s*wrap/);
    expect(ruleBlock(CSS, '.vot-large-text .pl-read-text:has(+ .pl-here) {')).toMatch(/flex-basis:\s*100%/);
  });
});
