/* app-css.answers-wide-words.test.js — nothing runs off the right edge of a topic at large text (corpus 90, Answers).
   A cite and the mark after it stay together, and a False Doctrines row keeps its longest word whole. At 200% on 360 px the
   mark beside a cite as wide as the line stood off the screen, and so did the end of "TheVolumesofTruth.com" from 140%.
   jsdom computes no styles, so this reads app.css text; the pages were measured in Chrome and Safari's engine. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const CSS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The declarations of the rule with exactly this selector, spaces aside. */
const body = (/** @type {string} */ sel) => {
  const line = CSS.split('\n').map((l) => l.trim()).find((l) => l.startsWith(sel + ' {') || l.startsWith(sel + '{'));
  return line ? line.slice(line.indexOf('{') + 1, line.indexOf('}')).replace(/\s+/g, '') : '';
};

describe('a cite and the mark held to it at large text', () => {
  it('are one box no wider than the line, and the break falls inside the cite', () => {
    expect(body('.cite-hold')).toBe('white-space:nowrap;');
    expect(body('.vot-large-text .cite-hold')).toBe('display:inline-block;max-width:100%;');
    expect(body('.vot-large-text .cite-hold .wtlb-cite')).toBe('display:inline;');
    expect(body('.vot-large-text .cite-hold.has-word')).toBe('white-space:normal;');
  });
  it('a link sign has its width kept free, so it never stands alone on the next line', () => {
    expect(body('.vot-large-text .cite-hold:has(> .wtlb-cite + .ans-bare:last-child)')).toBe('padding-right:0.8em;');
    expect(body('.vot-large-text .cite-hold > .wtlb-cite + .ans-bare:last-child')).toBe('margin-right:-0.8em;');
    expect(body('.ans-bare')).toContain('width:.8em');
  });
});

describe('a topic in a wide window', () => {
  it('keeps its text in the text column when no contents stand beside it', () => {
    expect(body('.ans-topic')).toContain('grid-template-columns:min(17rem,306px)minmax(0,70ch)');
    expect(body('.ans-topic-main')).toBe('grid-column:2');
  });
});

describe('Saved answers with bookmarked topics and marks', () => {
  it('the count of the marks stands clear of the topics above it: it speaks of the list below', () => {
    expect(body('section+.ans-saved-note')).toBe('margin-top:24px');
  });
  it("a mark's card has all four of its lines, the last one of a topic too: the box draws them, the row takes none away", () => {
    expect(body('.ans-box>:where(:not(.ui-link))')).toContain('border:1pxsolidvar(--line)');
    expect(body('.ans-saved-row')).not.toContain('border');
    expect(body('.ans-saved-row:last-child')).toBe('');
  });
});

describe('"Fold sections" over the contents of a topic', () => {
  it('has no line of its own: it lay on the upper edge of the first section\'s card', () => {
    expect(body('.ans-row')).toContain('border-bottom:1pxsolidvar(--border)');
    expect(body('label.ans-row')).toBe('border-bottom:0');
  });
});

describe('"Show all" under the Related Topics of a topic', () => {
  it('stands off the card above it as far as the cards stand off each other', () => {
    expect(body('.ans-box+.ans-textbtn')).toBe('margin-top:var(--apart)');
  });
});

describe('the floating arrows, for a reader who has them, over the running head of a topic on a phone', () => {
  it('stand on it, as on the band of a letter, and its words keep clear of them', () => {
    const z = (/** @type {string} */ sel) => Number((/(?:^|;)z-index:(\d+)/.exec(body(sel)) || [])[1]);
    const head = z('.ans-runhead:not(.is-hidden)');
    expect(head).toBeGreaterThan(100);   // over the bar
    expect(z('.screen-layout:has(> .ans-runhead.is-under:not(.is-hidden)) .chapter-nav-sticky')).toBeGreaterThan(head);
    // the arrows' own margin (0.95rem), 44 px of arrow, and 0.55rem and 44 more where both stand on one side; 4 px between
    expect(body('body:not(.arrows-off, .arrows-nav) .ans-runhead.is-under')).toBe('padding-inline:calc(0.95rem+48px)');
    expect(body('body.arrows-right .ans-runhead.is-under')).toBe('padding-inline:16pxcalc(1.5rem+92px)');
    expect(body('body.arrows-left .ans-runhead.is-under')).toBe('padding-inline:calc(1.5rem+92px)16px');
  });
});

describe('an "Also see:" row of several names', () => {
  it('puts the names under its lead before one of them pushes the page sideways', () => {
    expect(body('.ans-reading .ans-alsosee.is-multi')).toBe('flex-wrap:wrap');
    expect(body('.ans-alsosee.is-multi > span:not(.ans-lead)')).toBe('flex:10min-content;max-width:calc(100%+20px);overflow-wrap:break-word');
  });
});

describe('a "The Truth:" row of the False Doctrines index', () => {
  it('goes under its lead before a word breaks, and is never wider than the row', () => {
    const d = body('.ans-fd-truth > strong:not(.ans-lead)');
    expect(d).toContain('flex:11min-content;min-width:0;max-width:100%;');
    expect(d).toContain('overflow-wrap:break-word');
  });
  it('its sign takes no room of its own: the 8 px gap and its width are taken back', () => {
    expect(body('.ans-fd-truth')).toContain('gap:08px');
    expect(body('.ans-chev')).toContain('width:18px');
    expect(body('.ans-fd-truth .ans-chev')).toContain('margin-left:-26px');
    expect(body('.ans-ico')).toContain('width:20px');
    expect(body('.ans-fd-truth .ans-ico')).toContain('margin-left:-28px');
  });
});

/* The lines the website sets in ("I am The Lord Your Righteousness.") kept their 96 px at 180 % on a 360 px phone: 216 px for the words, and "Righteousne-ss." */
describe('lines set in from the edge', () => {
  it('give their room to the words at large text', () => {
    expect(body('.ans-reading .is-in')).toBe('padding-left:calc(var(--in)*24px)');
    expect(body('.vot-large-text .ans-reading .is-in')).toBe('padding-left:calc(var(--in)*5px)');
  });
});

/* "Show fewer" and the date line of the passage under it touched. A folded section keeps its own height of nothing. */
describe('a section opened in a folded topic', () => {
  it('its words stand clear of the button over them', () => {
    expect(body('.ans-fold:not([hidden])')).toBe('margin-top:var(--sp-4)');
  });
});

/* A link pasted into a note ran off the right edge of Saved answers at any size: 278 px of it at 390 px. */
describe('a row of Saved answers', () => {
  it('breaks a word longer than the row: an address in his note, or in the words he marked', () => {
    expect(body('.ans-saved-row .ans-hit')).toContain('overflow-wrap:break-word');
  });
  it('is a card, its line the card\'s own on every side: the last of a topic had none at its foot', () => {
    expect(body('.ans-box>:where(:not(.ui-link))')).toContain('border:1pxsolidvar(--line)');
    expect(body('.ans-saved-row')).not.toContain('border');
    expect(body('.ans-saved-row:last-child')).toBe('');
  });
});
