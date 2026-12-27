// @ts-nocheck -- reads app.css through node:fs (the typecheck has no node types), as WebFallbackList.css.test.js does
/* lane marks 12-27: two boxes of the notes, pinned on the stylesheet (jsdom lays nothing out). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const CSS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../app.css'), 'utf8');
const rule = (sel) => CSS.split('\n').find((l) => l.trim().startsWith(sel + ' {'));

describe('the boxes of the notes hold their words', () => {
  it('"Write a note" keeps a button\'s own room beside its words: its border touched them', () => {
    expect(rule('.note-sheet-empty-btn')).toBeTruthy();
    expect(rule('.note-sheet-empty-btn')).not.toMatch(/padding/);
  });

  it('the tag of a notebook with a long name wraps inside its card, and its sign keeps its size', () => {
    expect(rule('.note-row-nb')).toMatch(/min-width: 0;.*overflow-wrap: anywhere;/);
    expect(rule('.note-row-nb-icon')).toMatch(/flex: none;/);
  });

  it('the line under an open note, "today, its notebook", wraps a long name too', () => {
    expect(rule('.note-sheet-date')).toMatch(/overflow-wrap: anywhere;/);
  });
});
