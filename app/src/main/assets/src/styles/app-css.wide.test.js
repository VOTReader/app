/* app-css.wide.test.js — VOTReader in a big window (ov-wide, 2026-12-22), a mouse in hand.
   #1 The box that scrolls runs the whole window; only the words stand in a column. The wheel, a finger and Space were dead
      beside the column (40 % of a 1440 window) and the scroll bar stood in the middle of it.
   jsdom computes no layout: this reads app.css. Seen in Chrome at 1440, 1920, 960 and on both ways of an iPad. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const RAW = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
/** The body of the at-rule that starts at `head`. */
function block(head) {
  const i = RAW.indexOf(head);
  if (i < 0) return '';
  let n = 0;
  for (let j = RAW.indexOf('{', i); j < RAW.length; j++) { if (RAW[j] === '{') n++; if (RAW[j] === '}' && !--n) return RAW.slice(i, j); }
  return '';
}
const WIDE = block('@media (min-width: 768px) {\n        :root { --col-max');
const RAIL = block('@media (min-width: 1024px) {\n      body.tabbar-on');

describe('#1 the whole window scrolls', () => {
  it('nothing caps or shifts the shell: neither the column nor the rail', () => {
    expect(WIDE).not.toBe('');
    expect(RAIL).not.toBe('');
    expect(WIDE + RAIL).not.toMatch(/\.screen-layout \{/);
  });
  it('the bar and the scroller keep the column free on both sides, clear of the rail', () => {
    expect(WIDE).toMatch(/--side: max\(var\(--tabbar-rail, 0px\), calc\(\(100% - var\(--col-max\)\) \/ 2\)\)/);
    expect(WIDE).toMatch(/\.screen-layout > \.top-nav \{ margin-left: var\(--side\); margin-right: /);
    expect(WIDE).toMatch(/\.screen-scroll \{ padding-left: var\(--side\); padding-right: /);
  });
  it('a mouse: the scroll bar takes as much room at the left as at the right, so the column stays under its bar', () => {
    const both = '@media (min-width: 768px) and (hover: hover) { .screen-scroll, .pager-viewport .screen-scroll { scrollbar-gutter: stable both-edges; } }';
    expect(RAW.indexOf(both)).toBeGreaterThan(RAW.indexOf('.pager-viewport .screen-scroll { scrollbar-gutter: stable; }'));
  });
  it('a phone on its side stays as it was: the shell itself is the column', () => {
    expect(RAW).toContain('@media (min-width: 768px) and (max-width: 1023.98px) and (max-height: 499.98px) { .screen-layout { max-width: var(--col-max); margin: 0 auto; } }');
  });
});

describe('#2 a list page grows with its words', () => {
  it('Volumes, the Bible and their books are as wide as Home from 1100 px up, in rem', () => {
    expect(RAW).toMatch(/\.root-screen \{ width: 100%; max-width: 36rem;/);
    expect(RAW).toMatch(/@media \(min-width: 1100px\) \{ \.sty \{ max-width: 36rem; \} \}/);
  });
});

describe('#3 a mouse can turn the page', () => {
  it('the two arrows stand in the margins when the reader has not put them elsewhere, for a mouse and beside a full column only', () => {
    const at = RAW.indexOf('@media (min-width: 900px) and (hover: hover) and (pointer: fine) {');
    expect(at).toBeGreaterThan(RAW.indexOf('body.arrows-off .chapter-nav-sticky { display: none; }'));
    const css = RAW.slice(at, RAW.indexOf('\n      }', at));
    expect(css).toMatch(/body\.arrows-off \.chapter-nav-sticky \{ display: flex;[^}]*max-width: calc\(var\(--col-max\) \+ 128px\)/);
    expect(css).toMatch(/body\.arrows-off \.chapter-nav-sticky-arrow:disabled \{ visibility: hidden; \}/);
    for (const rule of css.split('\n').slice(1).filter((l) => l.includes('{'))) expect(rule).toContain('body.arrows-off');   // his own choice of a place stands
  });
});

describe('#7 what can be clicked answers the mouse', () => {
  const MOUSE = block('@media (hover: hover) and (pointer: fine) {\n      :where(*)');
  it('a box that scrolls wears the page\'s scroll bar, not the browser\'s white one', () => {
    expect(MOUSE).toMatch(/body \{ [^}]*scrollbar-color: var\(--gold-border\) transparent; \}/);
  });
  it('a mark shows the hand, a row its ground, a small control its line, a link in a sentence its underline', () => {
    expect(MOUSE).toContain('mark.hl-mark { cursor: pointer; }');
    expect(MOUSE).toMatch(/\.book-cell[\s\S]*:hover:not\([\s\S]*\{ background-color: var\(--hover\); \}/);
    expect(MOUSE).toMatch(/\.ui-link[^{]*:hover[^{]*\{ border-color: var\(--btn-line\)/);
    expect(MOUSE).toMatch(/\.srch-more-link[^{]*:hover[^{]*\{ text-decoration: underline/);
  });
  it('the ground a pointer brings is one a reader can see in both themes', () => {   // 2026-12-23: --surface-2 had become the page's own black, so in dark no list answered
    expect(MOUSE).toContain('body { --hover: var(--pressed);');
    const token = (name) => [...RAW.matchAll(new RegExp('^ {8}--' + name + ': +(#[0-9a-f]{6});', 'gm'))].map((m) => m[1]);
    const [pressed, ground] = [token('pressed'), token('surface-1')];
    expect(pressed.length).toBeGreaterThanOrEqual(2);
    pressed.forEach((p, i) => expect(p).not.toBe(ground[i]));
  });
  it('a sheet\'s rows answer a finger and a pointer: the rule for that comes after their resting ground', () => {   // 2026-12-23: the ground won, and "Delete link" lay still under both
    const at = (text) => { const i = RAW.indexOf(text); expect(i, text).toBeGreaterThan(-1); return i; };
    const ground = at('.ui-sheet-actions > *, .rd-menu-group > *) { border: 1px solid var(--line);');
    for (const state of [':active', ':hover']) expect(at(':is(.select-sheet-option, .ui-sheet-actions > button, .rd-menu-group > button)' + state)).toBeGreaterThan(ground);
  });
  it('what is chosen already keeps its look', () => {
    for (const on of ['.is-on', '.selected', '[aria-checked="true"]', '[aria-selected="true"]']) expect(MOUSE).toContain(on);
  });
});

describe('#9 the journal is written on a page, not across a window', () => {
  it('from 768 px, where the page is a column, the bar\'s buttons stand under it: a tablet and a phone on its side too', () => {
    expect(block('@media (min-width: 768px) { body .jrn-ebar')).toContain('body .jrn-ebar { padding-inline: calc((100% - var(--col-max)) / 2 + 22px); }');
  });
});

describe('#4 a root\'s bar stands over its cards', () => {
  it('Home, Listen and Library: the bar is as wide as their column, on a window with room only', () => {
    expect(RAW).toContain('@media (min-width: 768px) and (min-height: 500px) { .screen-layout > .top-nav-root { --col-max: var(--root-col); } }');
    expect(RAW).toContain('--root-col: min(36rem, var(--col-max));');   // at text size 1.8, 36rem is wider than the column of cards
  });
});

/* "CompareScripture Web": four names in a row need 19.5rem, and a card beside the page has them from about 1920 px up (seen at 1420
   to 1728 in both engines, 2026-12-27). */
describe('#4 a note beside the page', () => {
  it('its four actions stand one to a line until there is room for them in a row', () => {
    expect(block('@container note-foot (max-width: 12.9rem)')).toMatch(/\.note-acts:has\(> :nth-child\(3\)\) \{ flex-direction:column;/);
    const four = block('@container note-foot (max-width: 19.5rem)');
    expect(four).toMatch(/\.note-acts:has\(> :nth-child\(4\)\) \{ flex-direction:column;/);
    expect(four).toMatch(/\.note-acts:has\(> :nth-child\(4\)\) \.note-act \{ flex:none; flex-direction:row;/);
  });
});
