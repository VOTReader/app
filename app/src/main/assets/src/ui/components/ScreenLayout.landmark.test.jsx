// @ts-nocheck — free-var globals stubbed per test (bundle-d component contract)
/* ScreenLayout — the app has ONE <main>, and it is the scroll container.
   ═══════════════════════════════════════════════════════════════════════
   THE DEFECT (Lighthouse on the live site, 2026-09-22, a11y 85):
   "Document does not have a main landmark" — on the FIRST PAINT of a fresh
   install, which use-tabs.js opens on the About screen. A screen reader user
   arriving at votreader.github.io had no "skip to the content" target at all:
   every screen was <div> all the way down, and the two reading screens that
   did carry a <main> (LetterView, WtlbEntryView) were the exception, not the
   law — ChapterView and BibleChapterView wrapped the same reading text in a
   plain div.chapter-body.

   THE LAW. ScreenLayout wraps EVERY screen's content, so its live
   `.screen-scroll` is the one place the landmark belongs: one <main> per
   document, on every screen, with no screen having to remember. The two inner
   <main className="letter-body"> become divs — nested mains are the same axe
   failure wearing the other face (landmark-no-duplicate-main).

   A PAGE BESIDE MUST NOT COUNT. The reader's strip holds the pages before and after the one being read, whole
   (ui/pager/ReaderPager.jsx). They are aria-hidden and inert, and the landmark moves with the turn: a role on the
   column, since the element itself stays the same.
*/

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScreenLayout } from './ScreenLayout.jsx';
import { OnStrip } from '../pager/test-utils.jsx';

const SL = /** @type {any} */ (ScreenLayout);
const HERE = dirname(fileURLToPath(import.meta.url));
const UI = resolve(HERE, '..');

// `__scrollEl` is a lexical global declared in index.html (ScreenLayout's ref
// assigns it by bare name); jsdom needs it to exist before the ref fires.
beforeEach(() => { /** @type {any} */ (globalThis).__scrollEl = null; });
afterEach(() => cleanup());

/** Every product .jsx under src/ui (tests excluded), as [relative path, source]. */
function uiSources(dir = UI, rel = '') {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + entry.name : entry.name;
    if (entry.isDirectory()) { out.push(...uiSources(join(dir, entry.name), r)); continue; }
    if (!entry.name.endsWith('.jsx')) continue;
    if (entry.name.includes('.test.')) continue;
    out.push([r, readFileSync(join(dir, entry.name), 'utf-8')]);
  }
  return out;
}

describe('ScreenLayout — the one main landmark', () => {
  it('renders exactly one <main>, and it is the live scroll container', () => {
    const { container } = render(<SL hideTabsBtn navChildren={null}>body</SL>);
    const mains = container.querySelectorAll('main');
    expect(mains.length).toBe(1);
    expect(mains[0].classList.contains('screen-scroll')).toBe(true);
  });

  it('on a reading page the page being read is the one main landmark, and a page beside it is none', () => {
    const at = (active) => <OnStrip active={active}><SL>body</SL></OnStrip>;
    const { container, rerender } = render(at(false));
    expect(container.querySelectorAll('main, [role="main"]').length).toBe(0);
    rerender(at(true));
    expect(container.querySelector('.screen-scroll').getAttribute('role')).toBe('main');
  });

  it('is the ONLY product component in src/ui that writes a <main> element', () => {
    const offenders = uiSources()
      .filter(([, src]) => /<main[\s>]/.test(src))
      .map(([rel]) => rel);
    expect(offenders).toEqual(['components/ScreenLayout.jsx']);
  });
});
