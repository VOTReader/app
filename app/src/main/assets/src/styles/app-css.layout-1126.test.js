/* app-css.layout-1126.test.js — the layout and large-text findings of the 11-23 audit (layout lane, 11-26).
   ─────────────────────────────────────────────────────────────────────────────
   Each block pins one finding's rule in app.css TEXT (jsdom computes no styles; the parser is the
   search-large-text test's). The live proof is the before/after shots at 412x915, Text size 100% and 300%,
   in $REPORTS/claude-1126/layout/. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8');

/* Every style rule in the sheet: its selectors, its declarations, and the at-rule preludes it is nested in. */
function parseRules(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const stack = [];
  let buf = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '{') {
      const head = buf.trim();
      buf = '';
      if (head.startsWith('@')) { stack.push(head); continue; }
      const close = src.indexOf('}', i);
      rules.push({ selectors: head.split(',').map((s) => s.trim().replace(/\s+/g, ' ')), body: src.slice(i + 1, close), at: stack.join(' ') });
      i = close;
    } else if (c === '}') {
      stack.pop();
      buf = '';
    } else if (c === ';') {
      buf = '';
    } else buf += c;
  }
  return rules;
}
const RULES = parseRules(CSS);

/** The declarations of every rule naming exactly `selector`, inside an at-rule matching `at` (later rules win). */
function decls(selector, at = '') {
  const out = {};
  for (const r of RULES) {
    if (!r.selectors.includes(selector)) continue;
    if (at ? !r.at.includes(at) : r.at !== '') continue;
    for (const d of r.body.split(';')) {
      const k = d.indexOf(':');
      if (k > 0) out[d.slice(0, k).trim()] = d.slice(k + 1).trim();
    }
  }
  return out;
}

/* visual2-7: in a reader's More sheet a value sat on its name's line whatever its length: the site under "Copy website
   link" ran off the card from 170% (246-637 px on a 412 px phone at 300%), and the hint's "Got it" broke at every size. */
describe('visual2-7: the More sheet values stay on the card', () => {
  it('a long value wraps under its name and may break anywhere rather than overflow', () => {
    expect(decls('.rd-menu-sheet .more-menu-item:not(.more-menu-hint) .more-menu-item-text')['flex-wrap']).toBe('wrap');
    expect(decls('.rd-menu-sheet .more-menu-item-sub')).toMatchObject({ 'max-width': '100%', 'overflow-wrap': 'anywhere' });
  });
  it('the hint keeps "Got it" whole', () => {
    expect(decls('.rd-menu-sheet .more-menu-hint .more-menu-item-sub')).toMatchObject({ flex: 'none', 'white-space': 'nowrap' });
  });
});

/* look-6: an Up next title had one line (26 of Volume Seven's 67 cut; two lines still cut 15). */
describe('look-6: Up next titles take three lines', () => {
  it('the queue title clamps at three lines and no longer ellipsises one', () => {
    const d = decls('.audio-manager-queue-main strong');
    expect(d['-webkit-line-clamp']).toBe('3');
    expect(d.display).toBe('-webkit-box');
    expect(d['white-space']).toBeUndefined();
    expect(d['text-overflow']).toBeUndefined();
  });
});

/* look-5: "Where it appears" carried the label's own gutter inside .srch-groups' gutter (40 px in on a phone, every
   other label 20). */
describe('look-5: the Where it appears label has one gutter', () => {
  it('a label directly in the groups drops its own side margins', () => {
    expect(decls('.srch-groups > .srch-section-label')).toMatchObject({ 'margin-left': '0', 'margin-right': '0' });
    expect(decls('.srch-groups').margin).toBe('0 var(--gutter) 10px');
  });
});

/* look-7: a collection's own Listen list cut 16 letter titles at four lines. */
describe('look-7: a collection list never cuts a recording\'s name', () => {
  it('the collection list drops the clamp; other Listen lists keep two lines', () => {
    expect(decls('.listen-coll .listen-rec .ui-row-title')).toMatchObject({ display: 'block', '-webkit-line-clamp': 'unset' });
    expect(decls('.listen-rec .ui-row-title')['-webkit-line-clamp']).toBe('2');
  });
});

/* visual2-7 follow-up: at large text the hint's "Got it" beside the tip squeezed the tip to 896 px tall at 300%. */
describe('visual2-7: at large text the hint\'s Got it drops under the tip, still whole', () => {
  it('the tip takes the row and Got it wraps under it, never breaking', () => {
    expect(decls('.vot-large-text .rd-menu-sheet .more-menu-hint .more-menu-item-text')['flex-wrap']).toBe('wrap');
    expect(decls('.vot-large-text .rd-menu-sheet .more-menu-hint .more-menu-item-text > :first-child').flex).toBe('1 1 100%');
    expect(decls('.rd-menu-sheet .more-menu-hint .more-menu-item-sub')['white-space']).toBe('nowrap');
  });
  it('at normal size the hint row does not wrap', () => {
    expect((decls('.rd-menu-sheet .more-menu-hint .more-menu-item-text') || {})['flex-wrap']).toBeUndefined();
  });
});

/* visual2-2 (px half): the install popup's rem sides pushed its title off screen at the largest text. */
describe('visual2-2: the install popup keeps px sides and a capped icon', () => {
  it('the sheet and its sticky button bar use px sides', () => {
    expect(decls('.install-steps').padding).toMatch(/^1\.25rem 16px /);
    expect(decls('.vot-large-text .install-ask-actions')).toMatchObject({ margin: '0 -16px', 'padding-left': '16px', 'padding-right': '16px' });
  });
  it('the app icon stops at 72px', () => {
    expect(decls('.install-ask-icon')).toMatchObject({ width: 'min(3.5rem, 72px)', height: 'min(3.5rem, 72px)' });
  });
});

/* look-3 + large-text-n2: the Listen screens, the Answers landing and the Bible book index kept their own side
   padding below 180% (rem on Listen and the Bible landing, 16 px on Answers) while every other page takes the page
   gutter. One token, var(--gutter), at every size. (From 06d9cb8ac on layout-1126-rebased, redone on today's main.) */
describe('look-3: the Listen, Answers and Bible index pages use the page gutter', () => {
  it('the Listen screens (and Downloads) pad by the gutter, on a phone too', () => {
    expect(decls('.audio-library-screen').padding).toBe('1.4rem var(--gutter) 3rem');
    expect(decls('.audio-library-screen', 'max-width:560px')).toMatchObject({ 'padding-left': 'var(--gutter)', 'padding-right': 'var(--gutter)' });
  });
  it('the Answers landing pads by the gutter and its sticky tabs and A-Z strip bleed by the same', () => {
    expect(decls('.ans-landing').padding).toBe('0 var(--gutter) 48px');
    expect(decls('.ans-landing .ans-tabs').margin).toBe('18px calc(-1 * var(--gutter)) 0');
    expect(decls('.ans-landing .ans-az-strip').margin).toBe('0 calc(-1 * var(--gutter))');
  });
  it('the Bible landing and its genre pages pad by the gutter', () => {
    expect(decls('.rd-bindex')).toMatchObject({ 'padding-left': 'var(--gutter)', 'padding-right': 'var(--gutter)' });
  });
});

/* look-9: the Settings root's group heads padded 16 px a side with a 12 px gap while the kit row beside them
   (.ui-row: 14 px left, 12 px right, 14 px gap) put the same text column at the same x, so only the icon (2 px)
   and the chevron (4 px) stood out of line (measured: LOOK9 in lanes/lw-ui/out/shots2.log). The heads take the
   kit row's sides and gap, so icon, text and chevron sit on the rows' lines. */
describe("look-9: Settings group heads sit on the kit row's lines", () => {
  it('the head pads and spaces like .ui-row', () => {
    // lw-ui-14b: both are 12 / 14 px and 14 px wherever the screen holds 12.6 rem (--tight 8 px), and tighten together below
    expect(decls('.settings-group-head.ui-row')).toMatchObject({ padding: 'var(--sp-3) calc(4px + var(--tight)) var(--sp-3) calc(6px + var(--tight))', gap: 'calc(6px + var(--tight))' });
    expect(decls('.ui-row')).toMatchObject({ padding: '10px calc(4px + var(--tight)) 10px calc(6px + var(--tight))', gap: 'calc(6px + var(--tight))' });
  });
});

/* visual2-2 (button half): Install and Got it were the last Cinzel caps controls on the main screens. */
describe('visual2-2: the install popup buttons wear the kit button face', () => {
  it('Install and Got it use the app font in sentence case on a pill', () => {
    for (const sel of ['.install-ask-go', '.install-steps-done']) {
      const d = decls(sel);
      expect(d['font-family']).toBe('var(--font-ui)');
      expect(d['text-transform']).toBe('none');
      expect(d['letter-spacing']).toBe('0');
      expect(d['border-radius']).toBe('var(--r-pill)');
    }
  });
});
