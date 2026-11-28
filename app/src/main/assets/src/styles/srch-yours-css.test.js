// @ts-nocheck — reads app.css with node fs
/* feat-audit 5: the Yours card's label lines up with "22 MATCHES" over it (the page gutter, not the screen's edge),
   and "All N of yours" reads as the way on (accent, ui face), not as a row's title. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app.css'), 'utf8');
const rule = (sel) => { const i = css.indexOf(sel + ' {'); expect(i, sel).toBeGreaterThan(-1); return css.slice(i, css.indexOf('}', i)); };

describe('the Yours card CSS', () => {
  it('its label sits on the page gutter', () => {
    expect(rule('    .srch-yours .ui-label')).toMatch(/margin-left: calc\(var\(--gutter\) \+ 2px\)/);
  });
  it('keeps the gap the result cards keep under it', () => {
    expect(rule('    .srch-yours')).toMatch(/margin-bottom: 12px/);
  });
  it('All N of yours is an accent link in the ui face', () => {
    const r = rule('    .srch-yours-all .ui-row-title');
    expect(r).toMatch(/color: var\(--accent\)/);
    expect(r).toMatch(/font-family: var\(--font-ui\)/);
  });
});
