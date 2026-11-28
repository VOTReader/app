/* app-css.close-rule.test.js — intuit #11, one close rule for sheets (fix-ui-a, 2026-11-28; hub 02:39 took it).
   A sheet you look at or pick from shows its × at the top right, muted, level with its title; a sheet that asks or
   holds unsaved input keeps Cancel | action at its foot and no ×. jsdom computes no layout: the lane's sheets are the
   proof on screen; these keep the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Every rule whose selector list names `.sheet-handle-back` and hides it (display:none or the visually-hidden clip). */
function hidingSelectors() {
  const out = [];
  for (const m of CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const sel = m[1].trim(), body = m[2];
    if (!/sheet-handle-back/.test(sel)) continue;
    if (/display:\s*none/.test(body) || /clip-path:\s*inset\(50%\)/.test(body)) out.push(sel);
  }
  return out.join(' , ');
}
function rule(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = CSS.match(new RegExp('(^|[}\\s])' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[2] : null;
}

describe('#11 a sheet you look at or pick from shows its ×', () => {
  it('the plan sheets (Manage plan, Catch up, Day N) no longer hide it', () => {
    expect(hidingSelectors()).not.toMatch(/\.plan-sheet/);
  });
  it('Scripture Reference (fn-sheet) no longer hides it', () => {
    expect(hidingSelectors()).not.toMatch(/(^|[ ,])\.fn-sheet\s+\.sheet-handle-back/);
  });
  it('a row menu (ui-row-sheet) shows it, not only to a screen reader', () => {
    expect(hidingSelectors()).not.toMatch(/\.ui-row-sheet/);
  });
  it('a sheet that asks (Cancel | action at its foot), Journal insert and the footnote sheet (its own x) keep it hidden', () => {
    const h = hidingSelectors();
    expect(h).toMatch(/\.fn-sheet:has\(\.fn-sheet-x\) \.sheet-handle-back/);
    expect(h).toMatch(/\.ui-sheet:has\(> \.ui-sheet-foot\) \.sheet-handle-back/);
    expect(h).toMatch(/\.jrn-insert-sheet \.sheet-handle-back/);
  });
  it('the title after the grabber leaves the × its room on the plan, Scripture Reference and row sheets', () => {
    const m = CSS.match(/\.sheet-handle-row \+ :not\(:is\((.*)\) \*\)\s*\{\s*padding-right:\s*34px/);
    expect(m).not.toBeNull();
    // the footnote sheet stays out (its own x sits in its number row); every other fn-sheet takes the room
    expect(m[1].replace('.fn-sheet:has(.fn-sheet-x)', '')).not.toMatch(/\.plan-sheet|\.fn-sheet|\.ui-row-sheet/);
  });
});

describe('#11 on Answers the × sits at the right, after the count', () => {
  it('it is ordered last in the head row, muted, at the top of a wrapped head', () => {
    const b = rule('.select-sheet.ans-sheet .sheet-handle-back');
    expect(b).toMatch(/order:\s*1/);
    expect(b).toMatch(/align-self:\s*flex-start/);
    expect(b).toMatch(/color:\s*var\(--text-2\)/);
  });
  it('the kicker, count and title centre their first line on the x (24 px), so a wrapped kicker keeps line one level', () => {
    expect(rule('.ans-sheet .ans-sheet-head>.ans-sh-k')).toMatch(/align-self:flex-start;margin-top:max\(0px,calc\(24px - var\(--ts-label\) \* var\(--lh-label\) \/ 2\)\)/);
    expect(rule('.ans-sheet .ans-sheet-head>.ans-sh-m')).toMatch(/margin-top:max\(0px,calc\(24px - var\(--ts-meta\) \* var\(--lh-meta\) \/ 2\)\)/);
    expect(rule('.ans-sheet .ans-sheet-head>.ans-sh-t')).toMatch(/align-self:flex-start/);
  });
  it('the left-hand placing is gone (the full player keeps its ⌄ at the left)', () => {
    expect(rule('.ans-sheet .sheet-handle-back')).not.toMatch(/justify-self:\s*start|grid-column:\s*1/);
    expect(rule('.audio-manager-sheet .sheet-handle-back')).toMatch(/justify-self:\s*start/);
    expect(rule('.ans-sh-m')).toMatch(/padding-right:\s*0/);
  });
});
