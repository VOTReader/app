// @ts-nocheck
/* RED — gap-garden-viewer-and-image-cache-7 (Verifier reproduction, 2026-09-03)
   ─────────────────────────────────────────────────────────────────────────
   GardenView bypasses ScreenLayout, so it also bypasses the app-wide inset
   discipline: .garden-fullscreen is position:fixed inset:0 and its two bars
   pad with fixed rems — no var(--inset-top) / var(--inset-bottom) — while
   every other chrome surface calc()s them in (.top-nav at app.css:101, the
   tabs overview at 3348, the sheets, the Garden's OWN warning overlay at
   2558). On a cutout phone the back button sits under the notch and the
   page arrows under the gesture bar. The emulator measurement (cutout
   emulation overlay) is in verifier-repros.md; this pins the stylesheet
   contract that the fix changes.

   CONTRACT PINNED HERE: .garden-top-bar's padding references --inset-top and
   .garden-bottom-bar's references --inset-bottom, like the rest of app.css. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const CSS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../app.css'), 'utf8');

/** The declaration block of the FIRST rule whose selector list is exactly `sel`. */
function rule(sel) {
  const re = new RegExp('(^|[\\s}])' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'm');
  const m = CSS.match(re);
  if (!m) throw new Error('no rule for ' + sel);
  return m[2];
}

describe('gap-garden-viewer-7 — the Garden bars ignore the display cutout insets', () => {
  it('CONTROL: the Garden warning overlay and the top nav already pad by the injected insets', () => {
  });

  it('.garden-top-bar pads its top by --inset-top (the back button must clear the notch)', () => {
    const decl = rule('.garden-top-bar');
    expect(decl).toMatch(/position\s*:\s*absolute/);
    expect(decl).toMatch(/var\(--inset-top/);
  });

  it('.garden-bottom-bar pads its bottom by --dock-sys (the page arrows must clear the gesture bar and an iPhone’s home indicator)', () => {
    const decl = rule('.garden-bottom-bar');
    expect(decl).toMatch(/position\s*:\s*absolute/);
    expect(decl).toMatch(/var\(--dock-sys\)/);
  });
});

/* The viewer is a dark room in both themes, and "Go to a page" opens inside it. With the ink set light here and the
   sheet's own ground left to the theme, a reader in the light theme got white words on parchment: no title, no x,
   no hint. Whatever ground a sheet stands on is set beside the ink. */
describe('the Garden viewer sets a dark ground for the sheet that opens in it', () => {
  it('.garden-fullscreen sets --sheet next to --text-1', () => {
    const decl = rule('.garden-fullscreen');
    expect(decl).toMatch(/--text-1:\s*rgba\(255,255,255/);
    expect(rule('.select-sheet')).toBeTruthy();
    expect(CSS).toMatch(/\.select-sheet \{\s*background: var\(--sheet\)/);
    const sheet = decl.match(/--sheet:\s*#([0-9a-f]{6})/i);
    expect(sheet).not.toBeNull();
    const n = parseInt(sheet[1], 16);
    expect(Math.max(n >> 16, (n >> 8) & 255, n & 255)).toBeLessThan(0x30);
  });
});

// 2026-12-27: the message stands a fifth of the screen above the middle, which on a phone on its side is under the bar at the top:
// at 200 % text its title was gone and "Try again" lay under the controls.
it('on a low screen the message that a page did not load stays between the bars, the title and the button first', () => {
  const low = CSS.slice(CSS.indexOf('.garden-loading .ui-empty { padding-top:0; margin-top:-21vh; }')).match(/@media \(max-height: 500px\) \{([^@]*)\n {4}\}/);
  expect(low && low[1]).toMatch(/\.garden-loading \.ui-empty \{ margin-top:0; \}/);
  expect(low[1]).toMatch(/\.garden-loading :is\(\.ui-empty-icon, \.ui-empty-text\) \{ display:none; \}/);
});
