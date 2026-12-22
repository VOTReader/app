/* app-css.row-play-playing.test.js — the row that is playing keeps its gold Play/Pause and names itself by a gold
   title (walk #39, hand-checked 11-27: "the playing row's pause is dim grey while every other row is gold", so it read
   as off). jsdom computes no cascade; the before/after shots are the proof on screen, this keeps the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the rule whose selector is exactly `sel` (first match). */
function rule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = CSS.match(new RegExp('(^|[{}\\s])' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}

describe('the playing row', () => {
  it('its Play/Pause is gold whether it plays or not: no rule gives the gold only while not pressed', () => {
    expect(CSS).not.toMatch(/\.ui-row-lead\.is-play:not\(\[aria-pressed=true\]\)/);
    const r = rule('.ui-row-lead.is-play');
    // 12-22: a gold line icon in a ring (one filled button per screen, so a list of plays is never a column of them)
    expect(r).toMatch(/background:\s*none/);
    expect(r).toMatch(/color:\s*var\(--accent\)/);
  });
  it('its title is gold in Listen\'s lists', () => {
    expect(rule('.listen-screen .ui-row-main[aria-current="true"] .ui-row-title')).toMatch(/color:\s*var\(--accent\)/);
  });
});
