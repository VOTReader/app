// @ts-nocheck — reads app.jsx source (node fs), like use-nav.app-wiring.test.js.
/* heart-3 review (2026-12-02): useScrollMemory tells a tab switch from an in-tab nav by tab object identity and
   files a switch's unsaved place into the tab being LEFT through setTabs. Both come from App(); a call that drops
   either falls back to the index compare (the Undo-into-the-same-index loss) or commits nothing on a switch. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

describe('App() useScrollMemory wiring (heart-3)', () => {
  it('hands the hook setTabs and tabs', () => {
    const app = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app.jsx'), 'utf8');
    const at = app.indexOf('useScrollMemory({');
    expect(at).toBeGreaterThan(-1);
    const call = app.slice(at, app.indexOf('});', at));
    expect(call).toMatch(/setTabs:\s*tabState\.setTabs/);
    expect(call).toMatch(/\btabs\b(?!\w)/);
  });
});
