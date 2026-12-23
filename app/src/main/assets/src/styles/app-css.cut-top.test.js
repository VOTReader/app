/* app-css.cut-top.test.js — the top bar is never cut (2026-12-22). Behavior: use-keyboard-inset, page-top. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const CSS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const body = (/** @type {string} */ sel) => { const i = CSS.indexOf('\n      ' + sel + ' {'); return i < 0 ? '' : CSS.slice(i, CSS.indexOf('}', i)); };

describe('the top bar stays on the screen', () => {
  it('nothing can scroll the box that holds it', () => {
    expect(body('.screen-layout')).toMatch(/overflow: hidden; overflow: clip;/);
  });
  it('the page ends at the keyboard while it is written in', () => {
    expect(body('html.kb-up .screen-layout')).toContain('height: calc(100dvh - var(--kb-page, 0px))');
  });
  it('a browser’s own inset counts where the APK writes none', () => {
    expect(CSS).toContain('--inset-top: env(safe-area-inset-top, 0px);');
  });
});
