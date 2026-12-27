/* app-css.landscape.test.js — lw-ui-17: a phone on its side (640x360, 800x360, 915x412), measured with
   tools/e2e-textzoom.mjs --widths 640x360 --fonts-dir android (the 'unreach' finding).
   #1 The player: its head and its dock (scrubber, transport, the four tools) are pinned and only the body between them
      scrolls. At 180 % on a 360 px high screen the dock took the whole height, the body shrank to nothing, and the title,
      the reading line and a failed load's Retry were in a box too short to scroll into view. On a short screen the
      body keeps its own height and the whole player scrolls instead; where it fits, nothing moves.
   jsdom computes no layout: this reads app.css. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const RAW = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The bodies of every @media block whose query matches re, joined. */
function media(re) {
  let out = '';
  for (let i = RAW.indexOf('@media'); i >= 0; i = RAW.indexOf('@media', i + 1)) {
    const j = RAW.indexOf('{', i); if (!re.test(RAW.slice(i, j))) continue;
    let d = 0;
    for (let k = j; k < RAW.length; k++) { if (RAW[k] === '{') d++; else if (RAW[k] === '}' && --d === 0) { out += RAW.slice(j + 1, k) + '\n'; break; } }
  }
  return out;
}
function rule(sel, src) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = src.match(new RegExp('(^|[{}\\n])\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}

describe('a phone on its side (lw-ui-17)', () => {
  const short = media(/max-height:\s*500px/);
  it('#1: on a short screen the player scrolls as a whole', () => {
    expect(rule('.audio-manager-sheet.now-playing', short)).toMatch(/overflow-y:\s*auto/);
  });
  it('#1: and its body never shrinks under its own content (it grows into spare room as before)', () => {
    expect(rule('.np-body', short)).toMatch(/flex:\s*1 0 auto/);
  });
  it('#2: the selection sheet and the highlight chip (.rd-sheet) keep to the reading column from 768 px, as the other sheets do', () => {
    // 915x412 on its side: the selection sheet ran 915 px wide beside a 760 px column (.note-card and .select-sheet already keep to it)
    const wide = media(/min-width:\s*768px/);
    const r = rule('.rd-sheet', wide);
    expect(r).toMatch(/max-width:\s*var\(--col-max\)/);
    expect(r).toMatch(/margin:\s*0 auto/);
    expect(r).not.toMatch(/transform/);   // rdSheetIn animates transform: centring must not use it
  });
  it('#3: a poetry line wraps where it does not fit, on any screen (nowrap above 480 px ran 125 px past the column)', () => {
    // The Seventh Day at 180 % on 640-915 px wide screens and tablets: "A day of rest from pain and sorrow, from ..."
    // wrapped centred, as a phone under 480 px has always drawn it
    expect(rule('.poetry-line', RAW)).not.toMatch(/white-space:\s*nowrap/);
    expect(RAW).not.toMatch(/\.poetry-line\s*\{[^}]*white-space:\s*nowrap/);
  });
  it('#4: what runs the whole width keeps clear of an iPhone\'s notch and round corners (12-23: the player\'s words began behind it)', () => {
    expect(RAW).toMatch(/--inset-side:\s*max\(env\(safe-area-inset-left, 0px\), env\(safe-area-inset-right, 0px\)\)/);
    for (const sel of ['.audio-manager-sheet.now-playing', '.tab-switcher-bar', '.tab-grid', '.garden-top-bar', '.garden-unbare-btn']) expect(rule(sel, RAW), sel).toContain('var(--inset-side, 0px)');
  });
  it('#1: a phone held upright is not in that query', () => {
    // 800 px high upright phones, and the 760 px rule for short PC windows, keep the pinned dock
    expect(/max-height:\s*500px/.test('@media (max-height: 760px)')).toBe(false);
  });
  it('a chart fits its viewer: the stage is one cell of its own size, so the picture\'s 100% has a height to be a part of', () => {
    // 844x390: the stage was 189 px high and the chart 586, cut off, and at its whole size a chart does not move
    expect(rule('.ans-zoom', RAW.slice(RAW.indexOf('.ans-sheet.is-viewer{')))).toMatch(/grid-template:\s*minmax\(0,\s*1fr\)\s*\/\s*minmax\(0,\s*1fr\)/);
  });
});
