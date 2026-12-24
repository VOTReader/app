/* app-css.history-headers-wrap.test.js — History's headings at large text.
   History had four kinds of heading (year, month, week, day), each with its own size and indent, and at 360 px / 300 %
   their counts and arrows ran past the edge or stood four lines deep (12-01). It has one now (12-24), drawn as the other
   lists' months are: the name with its arrow beside it, and a bare number at the right, which fits at every size.
   jsdom computes no layout, so this reads app.css's text and the markup. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const JSX = readFileSync(resolve(here, '..', 'ui', 'screens', 'HistoryScreen.jsx'), 'utf8');

describe('History headings: one kind, at every text size', () => {
  it('a day and a month are the same button: its name, the arrow, how many', () => {
    expect(JSX.match(/className="history-head"/g)).toHaveLength(1);
    expect(JSX).toMatch(/<span className="ui-label">\{label\}<\/span>\s*<UiIcon name="chev"[^>]*history-chevron[^>]*\/>\s*<span className="ui-label-aside">\{count\}<\/span>/);
  });

  it('a long name gives way to the arrow and the number, which stay on its line', () => {
    expect(CSS).toMatch(/\.history-head\s*\{[^}]*display:\s*flex/);
    expect(CSS).toMatch(/\.history-head \.ui-label\s*\{[^}]*min-width:\s*0/);
    expect(CSS).toMatch(/\.history-head \.ui-label-aside\s*\{[^}]*margin-left:\s*auto/);
    expect(CSS).toMatch(/\.history-chevron\s*\{[^}]*flex-shrink:\s*0/);
  });

  it('no name is broken inside the word', () => {
    expect(CSS).not.toMatch(/\.history-head[^{}]*\{[^}]*(overflow-wrap|word-break)/);
  });
});
