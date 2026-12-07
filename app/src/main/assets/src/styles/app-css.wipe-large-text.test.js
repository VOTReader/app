/* app-css.wipe-large-text.test.js - "Delete all your data?" at large text. held4 stacked Cancel and "Delete everything"
   from 1.8 (the large-text class), but on a 360 px phone the pair stops fitting at 1.3: the red button ran past the
   dialog's padding at 1.3 and off the dialog at 1.5-1.7 ("Delete every", hub 11-28). The pair now sits side by side
   while both labels fit and stacks, each full width, as soon as they do not, at any scale. It is the only ws3 dialog.
   jsdom computes no layout; the 100-200% shots are the proof on screen, this keeps the rule. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (sel) => { const m = CSS.match(new RegExp(sel.replace(/[.*+?^$()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}')); return m ? m[1] : null; };

describe('the delete-all dialog\'s Cancel and Delete everything', () => {
  it('wrap onto their own lines when they do not fit side by side', () => {
    expect(block('.ws3-dialog .ui-btn-row')).toMatch(/display:\s*flex/);
    expect(block('.ws3-dialog .ui-btn-row')).toMatch(/flex-wrap:\s*wrap/);
    // each grows to fill its line and keeps its whole label (basis = its label), so a pair that cannot fit stacks
    expect(block('.ws3-dialog .ui-btn-row > .ui-btn')).toMatch(/flex:\s*1 1 auto/);
    // and a stacked label wider than its line (200%) keeps to the line instead of pushing the button past it
    expect(block('.ws3-dialog .ui-btn-row > .ui-btn')).toMatch(/min-width:\s*0/);
  });
  it('no longer waits for the large-text class to stack', () => {
    expect(block('.vot-large-text .ws3-dialog .ui-btn-row')).toBeNull();
  });
  it('leaves the kit\'s other button rows as two side by side', () => {
    expect(CSS).toMatch(/\.ui-btn-row \{ display: grid; grid-template-columns: 1fr 1fr;/);
  });
});

/* lw-ui-19: at 180 % on 360 x 800 the result lines after Back up first pushed the DELETE field and Cancel under the
   dialog's fold (lw-data-22). The dialog is a column: the words scroll in .ws3-dialog-body, the foot never shrinks. */
describe('the delete-all dialog keeps Cancel on screen', () => {
  it('is a column whose body scrolls and whose foot keeps its height', () => {
    expect(block('.note-sheet.ws3-dialog')).toMatch(/display:\s*flex/);
    expect(block('.note-sheet.ws3-dialog')).toMatch(/flex-direction:\s*column/);
    expect(block('.note-sheet.ws3-dialog')).toMatch(/overflow:\s*hidden/);
    const body = block('.ws3-dialog-body');
    expect(body).toMatch(/overflow-y:\s*auto/);
    expect(body).toMatch(/min-height:\s*0/);
    expect(block('.ws3-dialog-foot')).toMatch(/flex:\s*none/);
  });
});
