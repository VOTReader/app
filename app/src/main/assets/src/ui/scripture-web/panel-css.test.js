// @ts-nocheck
/* The docked panel's CSS against its law (w3 panel stream).
   ─────────────────────────────────────────────────────────────────────
   app.css cannot import utils/scripture-web/sw-ink.js, so the panel's ink is
   written there twice: the TABLE (the spec 4.6 numbers) and the --sw-* tokens
   on .sw-root. sw-ink.js's header promises "a test holds the two together":
   this is it. Plus the layout the spec fixes in CSS (spec section 3): the
   panel's full height and slide, the sheet, the collapse, and what moves while
   the panel is open. jsdom computes no styles, so these read the text. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { INK } from '../../utils/scripture-web/sw-ink.js';
import { WEB_FONT_FAMILY } from '../../utils/scripture-web/label-engine.js';
import { DISTANCE_RAMP, DISTANCE_RAMP_AT } from '../../utils/scripture-web/palette.js';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', '..', 'app.css'), 'utf8');
const BARE = CSS.replace(/\/\*[\s\S]*?\*\//g, '');

/** The body of the first rule whose selector list is exactly `selector` (not one it only ends). */
function rule(selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp('(?:^|[{}\\n])\\s*' + esc + '\\s*\\{([^}]*)\\}').exec(BARE);
  return m ? m[1] : null;
}

/** The .sw-root rule that declares the panel's tokens. */
function tokenRule() {
  const re = /\.sw-root\s*\{([^}]*--sw-panel:[^}]*)\}/;
  const m = re.exec(BARE);
  return m ? m[1] : null;
}

/** 'rgba(28, 37, 39, 0.88)' or '#1C2527' -> { hex, alpha } */
function parse(value) {
  const v = value.trim();
  const rgba = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/i.exec(v);
  if (rgba) {
    const hex = '#' + [1, 2, 3].map((i) => Number(rgba[i]).toString(16).padStart(2, '0')).join('').toUpperCase();
    return { hex, alpha: Number(rgba[4]) };
  }
  if (/^#[0-9a-f]{6}$/i.test(v)) return { hex: v.toUpperCase(), alpha: 1 };
  return null;
}

// token -> TABLE row (spec 4.6; sw-ink.js "chrome (§4.1), go-to (§4.5), the panel (§4.6)")
const ROWS = {
  '--sw-gold': 'gold', '--sw-title': 'title', '--sw-text': 'text', '--sw-text-body': 'textBody',
  '--sw-text-meta': 'textMeta', '--sw-text-muted': 'textMuted', '--sw-overline': 'overline',
  '--sw-control-fill': 'controlFill', '--sw-control-border': 'controlBorder',
  '--sw-control-border-hover': 'controlBorderHover', '--sw-active-fill': 'activeFill',
  '--sw-active-border': 'activeBorder', '--sw-panel': 'panel', '--sw-panel-edge': 'panelEdge',
  '--sw-hairline': 'hairline', '--sw-cite-rule': 'citeRule',
  // the canvas's black, which the root, the loader and the load error paint (Q4, w3 panel step 2)
  '--sw-canvas': 'canvas',
  // the legend's cited tick and prophecy thread, the marks the canvas paints (w3 panel step 2);
  // the thread is keyed in the canvas's gold at legend weight (w4 INK item 5: at the canvas's .35
  // a 1.5 px arc did not read)
  '--sw-cited': 'cited', '--sw-prophecy': 'prophecyKey',
};

describe('the panel\'s ink: app.css --sw-* tokens are sw-ink.js TABLE rows', () => {
  const body = tokenRule();

  it.each(Object.entries(ROWS))('%s is INK.%s', (token, row) => {
    const m = new RegExp(token.replace(/-/g, '\\-') + ':\\s*([^;]+);').exec(body || '');
    expect(m, token + ' declared').toBeTruthy();
    const got = parse(m[1]);
    expect(got, token + ' parses').toBeTruthy();
    expect(got.hex).toBe(INK[row].hex.toUpperCase());
    expect(got.alpha).toBeCloseTo(INK[row].alpha, 3);
  });

  it('the legend\'s prophecy arc is the canvas\'s prophecy gold, at a weight its 1.5 px stroke reads by', () => {
    expect(INK.prophecyKey.hex).toBe(INK.prophecy.hex);
    expect(INK.prophecyKey.alpha).toBeGreaterThanOrEqual(0.85);
    // a finger's room round a 14 px cue: over the credit line under it, no nearer to the book names above
    expect(rule('.sw-chip::after')).toMatch(/left: -6px; right: -6px; top: -6px; bottom: -16px;/);
    expect(rule('.sw-key-arc')).toMatch(/border:\s*1\.5px solid var\(--sw-prophecy\)/);
  });

  it('the legend\'s ramp is the shader\'s distance ramp, stop for stop, each at its own t (palette DISTANCE_RAMP, DISTANCE_RAMP_AT)', () => {
    const m = /linear-gradient\(to right,\s*([^)]*)\)/.exec(rule('.sw-key-gradient') || '');
    expect(m).not.toBeNull();
    const stops = m[1].split(',').map((x) => x.trim().toUpperCase());
    const want = DISTANCE_RAMP.map((c, i) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
      + ' ' + +(DISTANCE_RAMP_AT[i] * 100).toFixed(3) + '%');
    expect(stops).toEqual(want);
  });

  /* The web spoke two faces: its title, cards and labels in Garamond, its buttons in the interface's
     Source Serif. One now, the interface's, on the page and on the canvas. */
  it('the face is the interface\'s: the DOM reads --font-ui, and the canvas asks for the same list', () => {
    const m = /--sw-font:\s*([^;]+);/.exec(body || '');
    expect(m && m[1].trim()).toBe('var(--font-ui)');
    const ui = /--font-ui:\s*([^;]+);/.exec(CSS);
    expect(ui && ui[1].trim()).toBe(WEB_FONT_FAMILY);
  });
});
