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

/* Corbin 12-23, a picture of Answers on his phone: "sections (ie section one) is hard to see, looks weird, like an invisible rectangle".
   With the bookmark button switched off a leftover rule hung the section's name one bar lower, a black box over the words. */
describe('the section name of an Answers page stands in the bar', () => {
  it('no setting moves it out of the bar, and as a button it wears an outline', () => {
    expect(CSS).not.toMatch(/no-bookmark-nav \.ans-runhead/);
    const tops = [...CSS.matchAll(/^[^\n{]*\.ans-runhead[^\n{]*\{([^}]*)\}/gm)].map((m) => m[1].match(/(?:^|;)top:([^;]+)/)).filter(Boolean).map((m) => m[1]);
    expect(tops).toEqual(['calc(var(--dock-nav-bottom) - var(--bar-h) + var(--offline-strip-h,0px) + 8px)', 'calc(var(--dock-nav-bottom) + var(--offline-strip-h,0px))']);
    expect(CSS, 'under the bar (no room in it) it goes across the page, never a box over some of the words').toMatch(/\.ans-runhead\.is-under\{top:[^}]*left:0;right:0;width:auto;max-width:none;margin:0;border:0;border-radius:0;[^}]*border-bottom:1px solid/);
    expect(CSS).toMatch(/\n\.ans-runhead\{top:[^}]*border:1px solid var\(--btn-line\);border-radius:var\(--r-pill\)/);
  });
  it('the auto-scroll button on the page takes nothing from it: it is the way into the Contents', () => {
    expect(CSS).not.toMatch(/autoscroll-\w+[^{}]*\.ans-runhead/);
  });
});

/* Corbin 12-23: "polish the look of that and similar small, hard to find/anticipate elements". Gold words are what a label looks like too. */
describe('a small control is seen to be one', () => {
  it('one shape for all of them, with a line round it; the others only say where they stand', () => {
    const rule = (/** @type {string} */ sel) => { const m = CSS.split('\n').find((l) => l.trim().startsWith(sel + ' {')); return m || ''; };
    expect(rule('.ui-link')).toMatch(/border: 1px solid var\(--line\); border-radius: var\(--r-pill\)/);
    expect(rule('.bar-text-action')).toMatch(/border: 1px solid var\(--btn-line\)/);
    expect(rule('.ui-btn.is-text')).toMatch(/border-color: var\(--line\)/);
    for (const own of ['.pl-other', '.pl-foot-link', '.pm-under', '.related-more', '.listen-recent-more', '.listen-chapters-all', '.prophecy-place', '.ws3-days-more']) {
      expect(rule(own), own).not.toMatch(/border|background|padding|color/);
    }
  });
});
