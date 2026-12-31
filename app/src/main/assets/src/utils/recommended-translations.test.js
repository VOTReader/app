// @ts-nocheck: the list is a stub
/* The set a new reader begins with, and the sheet's "Recommended": index.html's list says which (tools/translation-lines.js
   reads the real one). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { recommendedTranslations } from './recommended-translations.js';
import { translationLines } from '../../../../../../tools/translation-lines.js';

const speaks = (...languages) => vi.stubGlobal('navigator', { languages });
afterEach(() => vi.unstubAllGlobals());

describe('recommendedTranslations', () => {
  it('is what the list recommends, in its order, and one in another language only where the phone speaks it', () => {
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'nkjv', recommended: true }, { id: 'web' }, { id: 'rvr', lang: 'es', recommended: true }, { id: 'kjv', recommended: true }]);
    speaks('en-US', 'en');
    expect(recommendedTranslations()).toEqual(['nkjv', 'kjv']);
    speaks('en-US', 'es-419');
    expect(recommendedTranslations()).toEqual(['nkjv', 'rvr', 'kjv']);
    speaks('est');
    expect(recommendedTranslations(), 'another language that begins alike').toEqual(['nkjv', 'kjv']);
  });

  it('the app’s own: the NKJV, which a new reader reads, and none he cannot read', () => {
    const lines = translationLines();
    vi.stubGlobal('TRANSLATION_OPTIONS', lines);
    speaks('en-US');
    const set = recommendedTranslations();
    expect(set[0]).toBe('nkjv');
    expect(set.filter((id) => lines.find((o) => o.id === id).lang)).toEqual([]);
  });

  it('a page without the list recommends nothing', () => {
    expect(recommendedTranslations()).toEqual([]);
  });
});
