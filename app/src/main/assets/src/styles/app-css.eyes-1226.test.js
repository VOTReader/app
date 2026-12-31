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

describe('things that stood too close, or out of line', () => {
  it('no mark stands beside nothing: a study\'s part has a header whose lines are all empty', () => {
    const sel = '.letter-meta:not(:has(> :not(:empty)))';
    expect(rule(sel + '::before')).toContain('content: none');
    const page = document.createElement('div');
    page.innerHTML = '<div class="letter-meta"><div class="meta-date"></div><div class="meta-from"></div></div><div class="letter-meta"><div class="meta-date">2/24/05</div><div class="meta-from"></div></div>';
    expect([...page.children].map((e) => e.matches(sel))).toEqual([true, false]);
  });
});
