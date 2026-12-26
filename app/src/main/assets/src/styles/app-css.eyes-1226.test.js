/* app-css.eyes-1226.test.js — what could be SEEN to be wrong, walked page by page on 12-26 (wave two, "eyes"): a phone, a
   tablet, a computer, a phone on its side, Safari's engine, text from 100 % to 220 %.
   jsdom computes no layout, so this reads app.css; every one was seen before and after on the built app. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const CSS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app.css'), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
/** All declarations of the rules with exactly this selector, one after the other. @param {string} sel */
const rule = (sel) => {
  let out = '';
  for (let i = CSS.indexOf(sel); i >= 0; i = CSS.indexOf(sel, i + 1)) {
    const before = CSS.slice(0, i).trimEnd().slice(-1), after = CSS.slice(i + sel.length).match(/^\s*\{([^}]*)\}/);
    if (after && /^$|[{};]/.test(before)) out += after[1] + ';';
  }
  return out.replace(/\s+/g, ' ');
};

describe('a name cut in the bar over a page', () => {
  it('has room beside it for its "…", which hangs past a centred line: the last dot was cut on six pages', () => {
    const d = rule('.mini-title-name');
    for (const part of ['max-width: calc(100% + 1em)', 'margin-inline: -0.5em', 'padding-inline: 0.5em']) expect(d).toContain(part);
  });
});

describe('Downloads with large text', () => {
  it('a row lets its count go to the next line before its name breaks inside a word ("Gen / esis")', () => {
    expect(rule('.dl-level-2 > .dl-row .dl-row-copy')).toContain('flex-flow:row wrap');
    expect(rule('.dl-unit .dl-row-main')).toContain('flex-wrap:wrap');
    expect(rule('.dl-shelf-play')).toContain('flex-wrap:wrap');
    for (const s of ['.dl-unit-title', '.dl-shelf-title']) { expect(rule(s), s).toContain('flex:1 1 min-content'); expect(rule(s), s).toContain('overflow-wrap:break-word'); }
  });
});

describe('a line that breaks', () => {
  it('evenly, so no button ends on "1" or "MB" alone, and a study\'s length stays in one piece', () => {
    expect(rule('.ui-btn')).toContain('text-wrap-style: balance');
    expect(rule('.songs-outline-action')).toContain('text-wrap: balance');
    expect(rule('.sh-modal-text')).toContain('text-wrap: pretty');
  });
  it('the day a plan ends never runs on under Start', () => {
    expect(rule('.pl-foot-when > .ui-nowrap')).toMatch(/display: inline-block; max-width: 100%; white-space: normal/);
  });
  it('"Version" keeps its room: the button beside it goes under it first', () => {
    expect(rule('.ui-row.ws3-version')).toContain('flex-wrap:wrap');
    expect(rule('.ws3-version .ui-row-text')).toContain('flex:1 1 7rem');
  });
  it('two charts stand side by side only while the longest word of a title fits', () => {
    expect(rule('.ans-media-page .ans-gallery')).toContain('minmax(min(100%,max(8.5rem,34%)),1fr)');
  });
});

describe('the line over a page\'s title', () => {
  it('says the whole name of the collection at every size: no "Words To Live By: Part…"', () => {
    expect(CSS).not.toMatch(/\.hero-eyebrow[\w-]*[^{}]*\{[^}]*text-overflow/);
    expect(rule('.hero-eyebrow.has-col')).toContain('text-wrap: balance');
    expect(rule('.hero-eyebrow-pos')).toContain('white-space: pre');
  });
  it('a song\'s name in a row grows only as far as its longest word has room', () => {
    expect(rule('.sg-row-title')).toContain('font-size: min(var(--ts-headline), 6vw)');
  });
});

describe('things that stood too close, or out of line', () => {
  it('the card that asks before all songs go keeps off the buttons over it', () => {
    expect(CSS).toMatch(/\.song-keep-remove-all, \.songs-screen > \.ui-confirm \{ margin-top: 10px; \}/);
  });
  it('a second note in "Move to a new phone" keeps its line off the words over it', () => {
    expect(rule('.move-note + .move-note')).toContain('margin-top:var(--sp-3)');
  });
  it('a sheet\'s headings and its last line stand over the edge of its cards, as on a page', () => {
    expect(rule('.select-sheet-group')).toContain('padding: 14px 2px 4px');
    expect(rule('.ws2-sheet-foot')).toContain('padding:var(--sp-3) 4px var(--sp-5)');
  });
  it('the tour\'s ring is round, so what is lit inside it is round too: its corners wear the page\'s own shade', () => {
    expect(rule('.tour-dim')).toContain('background: var(--tour-shade)');
    const d = rule('.tour-ring::before');
    expect(d.match(/radial-gradient/g)).toHaveLength(4);
    expect(d).toContain('var(--tour-shade) 16.5px');
    expect(rule('.tour-ring')).toContain('border-radius: 16px');
  });
  it('no mark stands beside nothing: a study\'s part has a header whose lines are all empty', () => {
    const sel = '.letter-meta:not(:has(> :not(:empty)))';
    expect(rule(sel + '::before')).toContain('content: none');
    const page = document.createElement('div');
    page.innerHTML = '<div class="letter-meta"><div class="meta-date"></div><div class="meta-from"></div></div><div class="letter-meta"><div class="meta-date">2/24/05</div><div class="meta-from"></div></div>';
    expect([...page.children].map((e) => e.matches(sel))).toEqual([true, false]);
  });
  it('a slider keeps its − and + beside it at large text', () => {
    expect(rule('.txtsize-controls')).toMatch(/display: flex/);
    expect(CSS).not.toMatch(/\.txtsize-controls[^{}]*\{[^}]*flex-wrap: wrap/);
  });
  it('Home\'s two lines break evenly at large text, no "Truth" alone', () => {
    expect(rule('.home-head > p')).toContain('text-wrap: balance');
  });
  it('the Hebrew and Greek sheet opens at its title: a word asks for no more room than the card takes', () => {
    const card = Number(/max-height:(\d+)vh/.exec(rule('.vot-large-text .ow-card'))?.[1]), word = Number(/scroll-margin-bottom:(\d+)vh/.exec(rule('.vot-large-text .ow-word'))?.[1]);
    expect(card).toBe(45);
    expect(word - card).toBe(1);
  });
});

describe('Answers while its topics load', () => {
  it('keeps the room of "Start here", as high as the row that comes, so nothing below it moves down', () => {
    const d = rule('.ans-landing .ans-browse:not(:has(.ans-start-row))::before');
    // the row: 10 px over and under, its 1 px lines, 2 px between the name and the line under it
    expect(d).toContain('height:calc(24px + 1.35*min(var(--fs-18),7vw) + var(--ts-meta)*var(--lh-meta))');
    expect(d).toContain('box-sizing:border-box');
    expect(CSS).toMatch(/\.ans-row-title,[^{}]*\{font-size:min\(var\(--fs-18\),7vw\);line-height:1\.35\}/);
    expect(rule('.ans-landing .ans-row-sub')).toContain('font-size:var(--ts-meta);line-height:var(--lh-meta)');
  });
});

describe('a row under the mouse', () => {
  it('is shaded whole, not from its box to the middle of its count', () => {
    for (const s of ['.dl-row:has(> .dl-row-main:hover)', '.pl-box-row:has(> .pl-box-main:hover)']) expect(CSS).toContain(s);
    expect(CSS).not.toMatch(/\.pl-pick, \.pl-box-main, \.pl-chapter,/);
    expect(CSS).not.toMatch(/, \.dl-row-main:hover,/);
  });
});
