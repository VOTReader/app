/* lw-ui-8 (large-text sweep, 12-02): 'Mobile · about 110' then 'MB' alone, at text 180 % on a 360 px phone. */
import { describe, it, expect } from 'vitest';
import { gardenSizes } from './garden.js';

describe('Image quality (Garden): a size never splits from its unit', () => {
  it('the label joins the number and MB, and the dot to the name, with no-break spaces', () => {
    const labels = gardenSizes().map((s) => s.label);
    expect(labels.length).toBeGreaterThan(1);
    for (const l of labels) expect(l).toMatch(/^\S+\u00a0· about [\d.,]+\u00a0[MG]B$/);
  });
});
