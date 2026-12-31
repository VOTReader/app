/* journal-styles.test.js — the journal's injected stylesheet.
   ─────────────────────────────────────────────────────────────────────
   journal-styles.js is a self-contained CSS injection: a global-scope
   IIFE, loaded via <script src> (and imported in stores/_entry-b.js),
   that builds 291 rules with R() and injects them as one
   <style id="jrn-styles"> into document.head.

   Two things are pinned here, and neither is string containment:
   1. The injection itself, run for real under the suite's jsdom env:
      one element, in the head, the guard making a second load a
      no-op, re-injection after removal.
   2. The injected sheet's contract, parsed into selector -> declaration
      maps (the app-css.test.js precedent: jsdom doesn't compute styles,
      so the text is what the UI depends on). Property-level assertions
      per feature area, plus the cascade-order and dead-keyframes
      findings the parse turned up (see LOG.md).

   The .jrn-fab rule is already pinned in app-css.test.js, so this file
   does not re-pin it. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const SRC = './journal-styles.js';

/* Split the injected sheet into top-level `selector { body }` rules.
   Brace-depth scan, so @keyframes (nested braces) stays one rule. */
function parseRules(css) {
  const rules = [];
  let depth = 0;
  let start = 0;
  let selector = '';
  let open = -1;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '{') {
      if (depth === 0) {
        selector = css.slice(start, i).trim();
        open = i;
      }
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        rules.push({ selector, body: css.slice(open + 1, i) });
        start = i + 1;
      }
    }
  }
  return rules;
}

/* Every rule with exactly this selector, in sheet order. */
function rulesFor(rules, selector) {
  return rules.filter((r) => r.selector === selector);
}

/* The value of `prop` in a rule body, or null. Splits on `;` first so
   `padding` never matches `padding-left`, `color` never matches
   `background-color`, and a `transition: opacity ...` value never
   matches `opacity`. */
function decl(body, prop) {
  for (const part of body.split(';')) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    if (part.slice(0, colon).trim() === prop) return part.slice(colon + 1).trim();
  }
  return null;
}

/* Load the script fresh (removing any previous injection first) and
   return the injected element. The vi.resetModules + dynamic import
   pattern is in-repo (label-engine.test.js). */
async function injectFresh() {
  document.getElementById('jrn-styles')?.remove();
  vi.resetModules();
  await import(SRC);
  return document.getElementById('jrn-styles');
}

let el;
let css;
let rules;

beforeEach(async () => {
  el = await injectFresh();
  css = el.textContent;
  rules = parseRules(css);
});

describe('journal-styles — injection', () => {
  it('injects exactly one <style id="jrn-styles"> into document.head', () => {
    expect(document.querySelectorAll('#jrn-styles')).toHaveLength(1);
    expect(el.tagName).toBe('STYLE');
    expect(el.parentElement).toBe(document.head);
  });

  it('the sheet is one rule per line, with no blank lines', () => {
    const lines = css.split('\n');
    expect(lines.length).toBeGreaterThan(150);
    expect(lines.every((l) => l.length > 0)).toBe(true);
  });

  it('a second load is a no-op: the guard keeps one element with the same text', async () => {
    const first = el;
    const text = first.textContent;
    vi.resetModules();
    await import(SRC);
    expect(document.querySelectorAll('#jrn-styles')).toHaveLength(1);
    expect(document.getElementById('jrn-styles')).toBe(first);
    expect(first.textContent).toBe(text);
  });

  it('removing the element and loading again re-injects it identically', async () => {
    const text = el.textContent;
    el.remove();
    expect(document.getElementById('jrn-styles')).toBeNull();
    vi.resetModules();
    await import(SRC);
    const again = document.getElementById('jrn-styles');
    expect(again).not.toBeNull();
    expect(again.textContent).toBe(text);
  });
});

describe('journal-styles — the injected sheet parses', () => {
  it('a line begun with Enter stays a line of its own when the entry is read', () => {
    const rule = rules.find((r) => r.selector.startsWith('.jrn-viewer-blocks .jrn-p,'));
    expect(rule.selector).toContain('.jrn-block-quote-body');
    expect(rule.body).toContain('white-space: pre-line');
  });

  it('parses into as many top-level rules as the sheet has lines, each with at least one declaration', () => {
    expect(rules).toHaveLength(css.split('\n').length);
    for (const r of rules) {
      expect(r.selector.length, r.selector).toBeGreaterThan(0);
      expect(r.body, r.selector).toContain(':');
    }
    // Braces balance: the depth scan would have merged or split rules
    // otherwise, and the keyframes rule keeps its nested braces.
    expect(css.split('{').length).toBe(css.split('}').length);
  });

  it('every selector is journal-scoped: it mentions jrn', () => {
    const unscoped = rules.filter((r) => !r.selector.includes('jrn'));
    expect(unscoped).toEqual([]);
  });

  it('defines no custom properties: the tokens are inherited, not redefined', () => {
    // Header: "Inherits color/font tokens (--gold, --cream-dim, --bg,
    // --font-cinzel, etc.) from the main stylesheet — does NOT redefine them."
    const defs = rules.filter((r) => /--[a-z0-9-]+\s*:/.test(r.body));
    expect(defs).toEqual([]);
  });

  it('exactly one selector repeats, and its two rules are complementary, not conflicting', () => {
    const counts = new Map();
    for (const r of rules) counts.set(r.selector, (counts.get(r.selector) || 0) + 1);
    const dups = [...counts.entries()].filter(([, n]) => n > 1).map(([s]) => s).sort();
    expect(dups).toEqual(['.jrn-expand-toggle']);
  });
});

describe('journal-styles — the page written on is the page read', () => {
  const of = (sel, prop) => decl(rulesFor(rules, sel)[0].body, prop);
  it('the head, the gutters and the gaps are the same', () => {
    expect(of('.jrn-viewer-meta, .jrn-editor-meta', 'padding')).toBe('22px 22px 12px');
    expect(of('.jrn-blocks', 'padding')).toMatch(/^8px 22px /);
    expect(of('.jrn-viewer-blocks', 'padding')).toMatch(/^8px 22px /);
    expect(of('.jrn-blocks', 'gap')).toBe(of('.jrn-viewer-blocks', 'gap'));
  });
  it('a paragraph and a heading are set the same, and the title wraps in the same letters', () => {
    for (const p of ['font-family', 'font-size', 'line-height', 'margin']) expect(of('.jrn-grow-p', p), p).toBe(of('.jrn-viewer-blocks .jrn-p', p));
    for (const p of ['font-family', 'font-size', 'font-weight', 'letter-spacing', 'margin']) expect(of('.jrn-grow-h2', p), p).toBe(of('.jrn-viewer-blocks .jrn-h2', p));
    for (const p of ['font-family', 'font-size', 'font-weight', 'line-height']) expect(of('.jrn-grow-title', p), p).toBe(of('.jrn-viewer-title, .jrn-editor-title', p));
  });
  it('the bar stands on the keyboard, and the line being written stays clear of it', () => {
    expect(of('html.kb-up .jrn-ebar', 'bottom')).toBe('max(var(--keyboard-height, 0px), var(--inset-bottom, 0px))');
    expect(of('.screen-scroll:has(.jrn-ebar)', 'scroll-padding-bottom')).toBe('84px');
  });
  it('the bar shows no scrollbar of its own (a strip along the keyboard on a phone)', () => {
    expect(of('.jrn-ebar', 'scrollbar-width')).toBe('none');
  });
});

describe('journal-styles — New entry at large text (intuit-fix-180)', () => {
  it('is the round 56 px pen button, its words hidden (the button keeps aria-label New entry): at 180% the pill covered a card', () => {
    const b = rulesFor(rules, '.vot-large-text .jrn-fab-newentry');
    expect(b).toHaveLength(1);
    expect(decl(b[0].body, 'width')).toBe('56px');
    expect(decl(b[0].body, 'height')).toBe('56px');
    expect(decl(b[0].body, 'border-radius')).toBe('50%');
    expect(decl(rulesFor(rules, '.vot-large-text .jrn-fab-newentry-label')[0].body, 'display')).toBe('none');
  });
});

describe('journal-styles — hub and cards', () => {
  it('the hub leaves room for the bottom bar', () => {
    expect(decl(rulesFor(rules, '.jrn-hub')[0].body, 'padding-bottom')).toBe('96px');
  });

  it('the list is a column flex with the standard gap', () => {
    const body = rulesFor(rules, '.jrn-list')[0].body;
    expect(decl(body, 'display')).toBe('flex');
    expect(decl(body, 'flex-direction')).toBe('column');
    expect(decl(body, 'gap')).toBe('var(--sp-2)');
  });

  /* 12-27: past half the screen the list squeezed its rows to their 52px before it scrolled, and a row of three lines ran over its card's edges. */
  it('a row of Insert’s lists keeps its height, and the list scrolls', () => {
    expect(decl(rulesFor(rules, '.jrn-picker-results')[0].body, 'flex-direction')).toBe('column');
    expect(decl(rulesFor(rules, '.jrn-picker-item')[0].body, 'flex')).toBe('none');
  });

  it('a card is positioned and reads as clickable', () => {
    const body = rulesFor(rules, '.jrn-card')[0].body;
    expect(decl(body, 'position')).toBe('relative');
    expect(decl(body, 'cursor')).toBe('pointer');
  });
});

describe('journal-styles — delete and drag', () => {
  it('the delete button is a subtle 26px circle with a 44px tap target', () => {
    const body = rulesFor(rules, '.jrn-block-del-btn')[0].body;
    expect(decl(body, 'width')).toBe('26px');
    expect(decl(body, 'height')).toBe('26px');
    expect(decl(body, 'opacity')).toBe('0.62');
    // WL4: the ::after hit area extends the 26px visual to the 44px floor.
    const after = rulesFor(rules, '.jrn-block-del-btn::after')[0].body;
    expect(decl(after, 'inset')).toBe('-9px');
  });

  it('a quote carries its gold left border, written or read, and so does a passage', () => {
    const lined = rulesFor(rules, '.jrn-passage, .jrn-block-quote');
    expect(decl(lined[0].body, 'border-left')).toBe('2px solid var(--gold)');
    expect(rulesFor(rules, '.jrn-block-edit .jrn-block-quote')).toHaveLength(0);
  });

  it('while arranging, the grip lives in a left gutter, opposite the delete', () => {
    const grip = rulesFor(rules, '.jrn-block-drag-btn')[0].body;
    expect(decl(grip, 'left')).toBe('-38px');
    expect(decl(grip, 'touch-action')).toBe('none');
    expect(decl(grip, 'cursor')).toBe('grab');
    expect(decl(rulesFor(rules, '.jrn-block-drag-btn:active')[0].body, 'cursor')).toBe('grabbing');
    expect(decl(rulesFor(rules, '.jrn-blocks.is-arranging')[0].body, 'padding-left')).toBe('52px');
    expect(decl(rulesFor(rules, '.jrn-blocks.is-arranging')[0].body, 'padding-right')).toBe('46px');
  });

  it('a dragged block dims in place and flies as a framed card', () => {
    expect(decl(rulesFor(rules, '.jrn-block.dragging')[0].body, 'opacity')).toBe('0.25');
    const flying = rulesFor(rules, '.jrn-block.drag-flying')[0].body;
    expect(decl(flying, 'position')).toBe('fixed');
    expect(decl(flying, 'z-index')).toBe('9999');
    expect(decl(flying, 'pointer-events')).toBe('none');
  });
});

describe('journal-styles — confirm and triple-delete', () => {
  it('the block confirm flips to the top, a card with a red line (no red ground: on black it is brown)', () => {
    const body = rulesFor(rules, '.jrn-block-confirm')[0].body;
    expect(decl(body, 'order')).toBe('-1');
    expect(decl(body, 'background')).toBe('var(--surface-1)');
    expect(decl(body, 'border')).toBe('1px solid rgba(199, 92, 74, 0.45)');
    expect(decl(rulesFor(rules, '.jrn-block-confirm .ui-confirm-q')[0].body, 'color')).toBe('var(--tone-danger)');
  });
});

describe('journal-styles — the bar at the bottom', () => {
  // Done stands at the end of the bar for moving parts, which has nothing more to scroll to: faded, it read as cut off.
  it('at large text the far edge fades only on the bars that scroll on, the toolbars', () => {
    const faded = rules.filter((r) => r.selector.includes('.jrn-ebar') && decl(r.body, 'mask-image'));
    expect(faded.map((r) => r.selector)).toEqual(['.vot-large-text .jrn-ebar[role="toolbar"]']);
  });
});

describe('journal-styles — recording', () => {
  it('the waveform is a 64px flex row of 3px bars', () => {
    const wave = rulesFor(rules, '.jrn-rec-waveform')[0].body;
    expect(decl(wave, 'display')).toBe('flex');
    expect(decl(wave, 'height')).toBe('64px');
    const bar = rulesFor(rules, '.jrn-rec-waveform .bar')[0].body;
    expect(decl(bar, 'width')).toBe('3px');
    expect(decl(bar, 'min-height')).toBe('6px');
  });

  // The two golds are one to the eye (1.25:1 on black, 1.08:1 on parchment): a wave half played looked like one not begun.
  it('once a voice note plays, the bars still to come stand back, in the entry and in the review', () => {
    const rest = rulesFor(rules, ':is(.jrn-aud-waveform, .jrn-rec-waveform) .bar.is-played ~ .bar:not(.is-played)')[0].body;
    expect(Number(decl(rest, 'opacity'))).toBeLessThanOrEqual(0.5);
  });

  it('the status and the error read in the danger tone', () => {
    expect(decl(rulesFor(rules, '.jrn-rec-status')[0].body, 'color')).toBe('var(--tone-danger)');
    expect(decl(rulesFor(rules, '.jrn-rec-error')[0].body, 'color')).toBe('var(--tone-danger)');
  });

  it('the pulse keyframes exist but nothing applies them', () => {
    const kf = rulesFor(rules, '@keyframes jrnPulseRec');
    expect(kf).toHaveLength(1);
    expect(kf[0].body).toMatch(/0%,100%\s*\{\s*opacity:\s*1/);
    expect(kf[0].body).toMatch(/50%\s*\{\s*opacity:\s*0\.4/);
    // No rule in the sheet sets an animation to jrnPulseRec; the only
    // `animation:` declarations are the two `none` overrides, and there
    // is no base .jrn-rec-status::before rule at all — the recording
    // dot has no base styling and never pulses (see LOG.md).
    const animated = rules.filter((r) => /animation\s*:[^;]*jrnPulseRec/.test(r.body));
    expect(animated).toEqual([]);
    const animations = rules.flatMap((r) => {
      const m = /animation\s*:\s*([^;]+)/.exec(r.body);
      return m ? [m[1].trim()] : [];
    });
    expect(animations).toEqual(['none', 'none']);
    expect(rulesFor(rules, '.jrn-rec-status::before')).toEqual([]);
  });
});

describe('journal-styles — a photo is shown whole', () => {
  it('no photo is cut to a height: a tall one is made smaller, up to four fifths of the screen', () => {
    const body = rulesFor(rules, '.jrn-embed-image img')[0].body;
    expect(decl(body, 'object-fit')).toBe('contain');
    expect(body).toMatch(/max-height: 80vh;\s*max-height: 80dvh/);
  });
});

describe('journal-styles — FAB, expand toggle, light overrides', () => {
  it('the new-entry pill is a wide pill, not a round FAB', () => {
    const body = rulesFor(rules, '.jrn-fab-newentry')[0].body;
    expect(decl(body, 'min-width')).toBe('56px');
    expect(decl(body, 'border-radius')).toBe('var(--r-pill)');
  });

  it('the expand toggle keeps a 44px hit area without moving the text', () => {
    // n183: the ::after hit area, positioned by the second rule.
    const toggles = rulesFor(rules, '.jrn-expand-toggle');
    expect(toggles).toHaveLength(2);
    expect(decl(toggles[0].body, 'color')).toBe('var(--label)');
    expect(decl(toggles[1].body, 'position')).toBe('relative');
    const after = rulesFor(rules, '.jrn-expand-toggle::after')[0].body;
    expect(decl(after, 'height')).toBe('44px');
  });
});
