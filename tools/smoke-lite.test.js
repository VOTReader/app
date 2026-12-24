/* smoke-lite's quick checks, with the tests every push runs. CI's gates job was the only place that asked them, so an import
   cycle passed the push hook and turned main red (c6e49d080, 2026-12-24). The mirror of the globals takes a minute and
   stays with CI. */

import { describe, it, expect } from 'vitest';
import { checkCollectionsLinkage, checkModuleCycles } from './smoke-lite.js';

describe('smoke-lite, the quick checks', () => {
  it('no module imports itself round a corner', () => {
    expect(checkModuleCycles()).toEqual([]);
  });

  it('every collection has its data file', () => {
    expect(checkCollectionsLinkage()).toEqual([]);
  });
});
