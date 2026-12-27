/* app-css.storage-notice-large-text.test.js - the storage notice under the nav at large text. "Some of your data looks
   missing" on a 360 x 740 phone at 180 % was 830 px tall from y 56: Restore and "Keep it as it is" stood under the tab bar
   and past the screen's edge, and a fixed strip does not scroll. The strip is now capped, its words scroll inside the
   notice and its buttons keep to the bottom of what shows. jsdom computes no layout, so this reads app.css's text. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (/** @type {string} */ sel) => { const m = CSS.match(new RegExp('\\n\\s*' + sel.replace(/[.*+?^$()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}')); return m ? m[1] : null; };

describe('the storage notice keeps its buttons on the screen at any text size', () => {
  it('is never taller than part of the screen, and its words scroll inside it', () => {
    expect(block('.sh-banner')).toMatch(/display:\s*flex/);
    expect(block('.sh-banner')).toMatch(/max-height:\s*60vh/);
    expect(block('.sh-banner .ui-notice')).toMatch(/overflow-y:\s*auto/);
  });
  it('holds its buttons at the bottom of what shows, on the notice\'s own ground', () => {
    const acts = block('.sh-banner .ui-notice-actions');
    expect(acts).toMatch(/position:\s*sticky/);
    expect(acts).toMatch(/bottom:\s*-12px/);
    expect(acts).toMatch(/background:\s*var\(--sheet\)/);
  });
});
