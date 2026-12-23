/* app-css.history-headers-wrap.test.js — History's day, week and month headers at large text wrap only when they do
   not fit (history-headers, 12-01; it replaces b988f29a3, which put every count under its label from 180 %).
   At 360 px / 300 % a header kept label, count and arrow on one line: the day count stood four lines deep beside its label
   ("1 place / · 2 / visits"), the week label went a word a line ("WEEK / OF / OCT / 18"), the month and year arrows ran
   past the screen's edge. Now the count and its arrow are one flex item (.history-head-end) that wraps under the label
   only when the three do not fit, and where the screen holds fewer than 8.5 rem the tree's indents keep their 100 % size.
   12-02, on main's look-4 (the arrow is the kit's 18 px icon and may sit in the header's padding): a month or week group
   may use that padding too before it drops, so no header main fits on one row splits here; a month name never breaks.
   jsdom computes no layout, so this reads app.css's text and HistoryScreen's markup; the proof on screen (box scans and
   PNG pairs at 360 and 412 px) is reports/claude-1126/c1201/history-headers. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const JSX = readFileSync(resolve(here, '..', 'ui', 'screens', 'HistoryScreen.jsx'), 'utf8');

/** The declarations of the first rule whose selector list is exactly `sel` (in `src`), or null. */
function rule(sel, src = CSS) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = src.match(new RegExp('(^|[{}])\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}
const HEADS = '.vot-large-text :is(.history-day-header, .history-week-header, .history-month-header)';

describe('History headers at large text: wrap only when they do not fit', () => {
  it('each day, week and month header holds its count and arrow in one .history-head-end', () => {
    for (const kind of ['day', 'week', 'month']) {
      // the arrow is the kit's chevron icon (look-4 on main), the last thing in the group
      const re = new RegExp(`<span className="history-head-end">\\s*<span className="[^"]*history-${kind}-count">[^\\n]*</span>\\s*(?:\\{/\\*[^]*?\\*/\\}\\s*)?<UiIcon name="chev"[^>]*history-chevron[^>]*/>\\s*</span>`);
      expect(JSX, kind).toMatch(re);
    }
  });

  it('below large text the group has no box, so the header is the same one-line row as before', () => {
    expect(rule('.history-head-end')).toMatch(/display:\s*contents/);
    expect(rule('.history-day-header .history-day-count')).toMatch(/margin-left:\s*auto/);
    expect(CSS).toMatch(/\.history-day-header\s*\{[^}]*display:\s*flex/);
    expect(CSS).not.toMatch(/(^|[{}])\s*:is\(\.history-day-header[^{]*\{[^}]*flex-wrap/);
  });

  it('at large text the header wraps, and the count and arrow drop together, at the right, only when needed', () => {
    const h = rule(HEADS);
    expect(h).toMatch(/flex-wrap:\s*wrap/);
    expect(h).not.toMatch(/display:\s*grid/);   // b988f29a3's grid put the count on a second row even when it fitted
    const end = rule('.vot-large-text .history-head-end');
    expect(end).toMatch(/display:\s*flex/);
    expect(end).toMatch(/margin-left:\s*auto/);
    expect(end).toMatch(/min-width:\s*0/);
    expect(rule('.vot-large-text .history-day-label, .vot-large-text .history-week-label')).toMatch(/min-width:\s*0/);
    expect(rule('.vot-large-text .history-day-header > .history-head-end')).toMatch(/column-gap:\s*var\(--sp-3\)/);
  });

  it('a month name never breaks inside the word: no rule lets a month label shrink below it or break it', () => {
    expect(CSS).not.toMatch(/history-month-label[^{}]*\{[^}]*(overflow-wrap|word-break|min-width:\s*0)/);
  });

  it('a month or week header\'s count and arrow may use its end padding, as main\'s arrow does, before they drop', () => {
    const MW = '.vot-large-text :is(.history-month-header, .history-week-header) > .history-head-end';
    const g = rule(MW);
    expect(g).toMatch(/flex:\s*1 1 0/);                     // breaks the line only past its content minimum
    expect(g).toMatch(/min-width:\s*auto/);
    expect(g).toMatch(/margin-right:\s*calc\(-1 \* var\(--hh-pad-end\)\)/);
    expect(g).toMatch(/justify-content:\s*flex-end/);
    expect(g).toMatch(/column-gap:\s*0/);                    // only the icon's own margin between count and arrow
    expect(rule(MW + '::after')).toMatch(/flex:\s*0 1 var\(--hh-pad-end\)/);   // keeps the arrow where main draws it while there is room
    // the end padding each header really has (month 1rem, week 1.1rem)
    expect(rule('.vot-large-text .history-month-header > .history-head-end')).toMatch(/--hh-pad-end:\s*1rem/);
    expect(rule('.vot-large-text .history-week-header > .history-head-end')).toMatch(/--hh-pad-end:\s*1\.1rem/);
    expect(CSS).toMatch(/\.history-month-header\s*\{[^}]*padding:\s*0\.9rem 1rem 0\.7rem/);
    expect(CSS).toMatch(/\.history-week-header\s*\{[^}]*padding:\s*0\.7rem 1\.1rem 0\.5rem 1\.4rem/);
  });

  it('only where the screen holds fewer than 8.5 rem do the indents and gaps keep their 100 % size', () => {
    expect(rule('.history-screen')).toMatch(/container:\s*vot-history\s*\/\s*inline-size/);
    const m = CSS.match(/@container\s+vot-history\s*\(max-width:\s*8\.5rem\)\s*\{([\s\S]*?\})\s*\}/);
    expect(m).not.toBeNull();
    for (const sel of ['.vot-large-text .history-month-header', '.vot-large-text .history-week-header', '.vot-large-text .history-month-section',
      '.vot-large-text .history-week-section', '.vot-large-text .history-year-header']) {
      expect(rule(sel, m[1]), sel).toMatch(/\/ var\(--font-scale, 1\)/);
      expect(rule(sel, CSS.replace(m[0], '')), sel + ' outside the query').toBeNull();
    }
    // where the paddings go back to their 100 % size, the room the count and arrow may borrow follows them
    expect(rule('.vot-large-text .history-month-header > .history-head-end', m[1])).toMatch(/--hh-pad-end:\s*calc\(1rem \/ var\(--font-scale, 1\)\)/);
    expect(rule('.vot-large-text .history-week-header > .history-head-end', m[1])).toMatch(/--hh-pad-end:\s*calc\(1\.1rem \/ var\(--font-scale, 1\)\)/);
  });
});
