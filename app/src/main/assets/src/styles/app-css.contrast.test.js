/* app-css.contrast.test.js — WCAG contrast for text-role semantic tokens (a11y-ux-1).
   ─────────────────────────────────────────────────────────────────────
   Scope, stated honestly: this pins contrast for the tokens words and icons
   are drawn in (the look's inks, --danger, the golds), not a general palette
   auditor -- most of app.css's tokens are decorative (washes, borders,
   highlight swatches) with no WCAG obligation and are out of scope here.

   Why --danger has its own case: it is declared in :root, tuned for the DARK
   theme (#ef9a9a), and for months body.light did not redeclare it, so any
   light-theme site using var(--danger) silently inherited the dark value --
   CSS custom properties fall through to :root when a more specific rule
   doesn't redeclare them, so the missing override isn't a no-op, it's an
   ACTIVE wrong color. Measured 1.6-1.9:1 against light --bg/--bg2/--bg3.
   jsdom doesn't compute styles, so reading the CSS text and modeling the
   same fallthrough is the only way a test catches this. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8');

/* Block of the FIRST rule whose selector list contains EXACTLY `selector`
   (comment-stripped). A plain substring search would fail here: app.css has
   over a dozen `body.light <descendant>` rules (e.g. `body.light .vot-toast`)
   ABOVE the real bare `body.light { ... }` token-declaration block, and the
   first would win instead. */
function exactRuleBlock(css, selector) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(bare))) {
    const parts = m[1].trim().split(',').map((s) => s.trim());
    if (parts.includes(selector)) return m[2];
  }
  return null;
}

/** `--name: value;` pairs declared directly in a block. */
function customProps(block) {
  const out = {};
  const re = /--([\w-]+):\s*([^;]+);/g;
  let m;
  while ((m = re.exec(block))) out[m[1]] = m[2].trim();
  return out;
}

const ROOT = customProps(exactRuleBlock(CSS, ':root'));
const LIGHT = customProps(exactRuleBlock(CSS, 'body.light'));

/* A token body.light doesn't redeclare inherits :root's value at runtime --
   the exact mechanism the bug exploits, so the fallback must be modeled,
   not treated as "missing". */
function themed(block, name) {
  return resolveVar(block[name] !== undefined ? block[name] : ROOT[name]);
}

/* A token may be an ALIAS of another (`--gold-dim: var(--ink-gold-dim)` since w-sw-ink-tokens,
   2026-09-12: the dark ink is named once in :root and the theme set reads it), and this reader
   used to hand the alias text to parseInt — NaN, and every comparison false, so two cases named
   "untouched" went red while no colour moved. Follow the chain through :root, bounded at 8 hops
   (a cycle must throw, not spin); the value at the end is the hex the browser paints. */
function resolveVar(value, hops = 0) {
  const m = typeof value === 'string' ? value.match(/^var\(--([\w-]+)\)$/) : null;
  if (!m) return value;
  if (hops >= 8) throw new Error('var() chain deeper than 8 hops at --' + m[1]);
  const next = ROOT[m[1]];
  if (next === undefined) throw new Error('var(--' + m[1] + ') names no :root token');
  return resolveVar(next, hops + 1);
}

function srgbToLinear(c) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
function relLuminance(hex) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}
/** WCAG 2.x contrast ratio: (L1+0.05)/(L2+0.05), lighter color as L1. */
function contrastRatio(hexA, hexB) {
  const a = relLuminance(hexA), b = relLuminance(hexB);
  const lighter = Math.max(a, b), darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

const AA_NORMAL_TEXT = 4.5;

describe('app.css — --danger contrast against every light surface (a11y-ux-1)', () => {
  it.each([
    ['--bg', 'bg'],
    ['--bg2', 'bg2'],
    ['--bg3', 'bg3'],
  ])('light --danger reaches WCAG AA against light %s', (_label, bgKey) => {
    const ratio = contrastRatio(themed(LIGHT, 'danger'), themed(LIGHT, bgKey));
    expect(ratio).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
});

/* a11y-ux-2. --gold-dim colours the eyebrows, chapter labels, chevrons and
   settings values -- 99 small-text sites at 10-16 px on one walk of thirteen
   screens (node tools/contrast-sweep.mjs --theme light). The old light value
   #a8832a measured 3.17 / 2.86 / 2.64 on --bg / --bg2 / --bg3: under 4.5 at
   every site, under the 3:1 UI floor on two surfaces. On a light ground a
   colour LIGHTER than --gold cannot reach 4.5 on --bg3 (--gold is 4.67 there),
   so "dim" now recedes by saturation, not lightness. This pins the constant;
   the sweep measures what Chrome resolves. */
describe('app.css — light --gold-dim contrast against every light surface (a11y-ux-2)', () => {
  it.each([
    ['--bg', 'bg'],
    ['--bg2', 'bg2'],
    ['--bg3', 'bg3'],
  ])('light --gold-dim reaches WCAG AA against light %s', (_label, bgKey) => {
    const ratio = contrastRatio(themed(LIGHT, 'gold-dim'), themed(LIGHT, bgKey));
    expect(ratio).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
  it('dark --gold-dim still reaches WCAG AA against dark --bg3 (untouched)', () => {
    // The alias resolves to a hex (a NaN ratio compares false and reads as a failure of the colour).
    expect(themed(ROOT, 'gold-dim')).toMatch(/^#[0-9a-f]{6}$/i);
    const ratio = contrastRatio(themed(ROOT, 'gold-dim'), themed(ROOT, 'bg3'));
    expect(Number.isFinite(ratio)).toBe(true);
    expect(ratio).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
});

/* --gold-bright is the emphasis gold: footnote refs, rich footnote titles,
   the active search-corpus chip, hover and active states -- 81 colour sites.
   On the light walk (node tools/contrast-sweep.mjs --token --gold-bright
   --theme light --min 4.5) three small-text sites measured under AA: the
   active corpus chip "All" 10 px at 3.13:1 on gold-faint over --bg3, a rich
   footnote title 13 px at 3.66:1, a footnote ref 14 px at 3.84:1 on --bg. The
   old light value #9b7418 was LIGHTER than --gold, and on parchment nothing
   lighter than --gold clears 4.5 on --bg3; so on a light ground "bright" is
   emphasis by depth, darker and fuller than --gold, not paler. The chip
   ground is modelled the way Chrome resolves it: --gold-faint blended over
   --bg3 (alpha compositing in sRGB, the same as the sweep's first-opaque-
   background rule). */
function rgbaOver(hexBg, rgbaFg) {
  const m = rgbaFg.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
  const a = parseFloat(m[4]);
  const bg = [hexBg.slice(1, 3), hexBg.slice(3, 5), hexBg.slice(5, 7)].map((h) => parseInt(h, 16));
  const out = [1, 2, 3].map((i, k) => Math.round(bg[k] * (1 - a) + parseInt(m[i], 10) * a));
  return '#' + out.map((c) => c.toString(16).padStart(2, '0')).join('');
}
describe('app.css — light --gold-bright contrast at its small-text grounds (a11y, design-perf 2026-09-05)', () => {
  it.each([
    ['--bg', 'bg'],
    ['--bg2', 'bg2'],
    ['--bg3', 'bg3'],
  ])('light --gold-bright reaches WCAG AA against light %s', (_label, bgKey) => {
    expect(contrastRatio(themed(LIGHT, 'gold-bright'), themed(LIGHT, bgKey))).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
  it('light --gold-bright reaches WCAG AA on the active chip ground (--gold-faint over --bg3)', () => {
    const chip = rgbaOver(themed(LIGHT, 'bg3'), themed(LIGHT, 'gold-faint'));
    expect(contrastRatio(themed(LIGHT, 'gold-bright'), chip)).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
  it('light --gold-bright is emphasis by depth: no lighter than --gold', () => {
    expect(relLuminance(themed(LIGHT, 'gold-bright'))).toBeLessThanOrEqual(relLuminance(themed(LIGHT, 'gold')));
  });
  it('dark --gold-bright still reaches WCAG AA against dark --bg3 (untouched)', () => {
    expect(themed(ROOT, 'gold-bright')).toMatch(/^#[0-9a-f]{6}$/i);
    const ratio = contrastRatio(themed(ROOT, 'gold-bright'), themed(ROOT, 'bg3'));
    expect(Number.isFinite(ratio)).toBe(true);
    expect(ratio).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
});

/* W67 (sweep 2026-10-13): the danger buttons (Clear All My Data, the wipe dialog's Delete Everything, Import &
   Overwrite) painted 10 px uppercase text in --settings-danger #c0392b: 3.86:1 on the dark ground, 4.4:1 on light,
   under AA in both themes. They take --danger, the destructive-text token both themes already tune. */
describe('app.css — the Settings danger buttons reach AA in both themes (W67)', () => {
  const rule = exactRuleBlock(CSS, '.settings-clear-btn.danger');
  const colorToken = () => {
    const m = rule && rule.match(/(?:^|;)\s*color:\s*var\(--([\w-]+)\)/);
    return m ? m[1] : null;
  };
  it('the text colour is a token (so each theme can tune it)', () => {
    expect(rule).not.toBeNull();
    expect(colorToken()).toBe('danger');
  });
  it.each([['--bg', 'bg'], ['--bg2', 'bg2'], ['--bg3', 'bg3']])('dark, against %s', (_label, bgKey) => {
    expect(contrastRatio(themed(ROOT, colorToken()), themed(ROOT, bgKey))).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
  it.each([['--bg', 'bg'], ['--bg2', 'bg2'], ['--bg3', 'bg3']])('light, against %s', (_label, bgKey) => {
    expect(contrastRatio(themed(LIGHT, colorToken()), themed(LIGHT, bgKey))).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
});

describe('app.css — surrounding contrast stays green', () => {
  it('dark --danger still reaches WCAG AA against dark --bg3 (untouched)', () => {
    const ratio = contrastRatio(themed(ROOT, 'danger'), themed(ROOT, 'bg3'));
    expect(ratio).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
});

/* The look of 12-22 (the kept Home mockup): its inks on every ground words stand on. --text-3 is an icon and ring
   ink (3:1): words take --text-1 or --text-2. */
describe("app.css — the look's inks read on every ground, in both themes", () => {
  // app.css declares its tokens in several :root blocks, each beside the notes that explain it: the last one wins.
  const every = (selector) => {
    const out = {};
    const re = /([^{}]+)\{([^{}]*)\}/g, bare = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    let m;
    while ((m = re.exec(bare))) if (m[1].trim() === selector) Object.assign(out, customProps(m[2]));
    return out;
  };
  const root = every(':root'), light = { ...root, ...every('body.light') };
  const alias = (set, name) => { let v = set[name]; for (let i = 0; i < 8; i++) { const m = /^var\(--([\w-]+)\)$/.exec(v || ''); if (!m) break; v = set[m[1]]; } return v; };
  const THEMES = [['dark', root], ['light', light]];
  const cases = THEMES.flatMap(([t, set]) => ['bg', 'surface-1', 'surface-2', 'sheet'].flatMap((g) => [
    ['text-1', 7], ['text-2', 4.5], ['accent', 4.5], ['label', 4.5], ['danger', 4.5], ['text-3', 3],
  ].map(([ink, min]) => [t, ink, g, min, set])));
  it.each(cases)('%s: --%s on --%s is %s:1 or more', (_t, ink, g, min, set) => {
    expect(contrastRatio(alias(set, ink), alias(set, g))).toBeGreaterThanOrEqual(min);
  });
  it.each(THEMES)('%s: the one filled button reads, resting and pressed', (_t, set) => {
    expect(contrastRatio(alias(set, 'btn-ink'), alias(set, 'btn'))).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(alias(set, 'btn-ink'), alias(set, 'btn-press'))).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(alias(set, 'btn-text'), alias(set, 'bg'))).toBeGreaterThanOrEqual(4.5);
  });
});

/* lw-check-9b: the action toasts' gold link ("Open Your Data" on the storage-full toast, "Save the usual way") measured
   4.37:1 in light on the old toast's --surface-3. The toast stands on --sheet since 12-22, where the accent is 5.6:1. */
describe("app.css — the action toasts' link reads at AA in light", () => {
  it('the link is the accent, the toast is the sheet ground, and the pair is AA', () => {
    expect(CSS).toMatch(/\.vot-toast-action \.vot-escape-btn, \.vot-toast-action \.vot-toast-link \{[^}]*color:\s*var\(--accent\)/);
    expect(exactRuleBlock(CSS, '.vot-toast')).toMatch(/background:\s*var\(--sheet\)/);
    expect(contrastRatio(themed(LIGHT, 'gold'), themed(LIGHT, 'sheet'))).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });
});
