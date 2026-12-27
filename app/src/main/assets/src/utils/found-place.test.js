/* found-place: the words of a text a tapped result opens at, for the reader and for the link sheet alike. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { foundPlace } from './found-place.js';

const text = 'The wide path is broad. ' + 'x'.repeat(60) + ' Turn from the wide path, says The Lord, and walk.';
const doc = { text };
/** @type {any} */ const w = window;
afterEach(() => { delete w.VotSearchMini; });

describe('foundPlace', () => {
  it('a tapped passage is the text where it starts; the very start names the title', () => {
    expect(foundPlace(doc, ['wide'], { placeStart: 85 })).toEqual({ text: text.slice(85, 133) });
    expect(foundPlace(doc, ['wide'], { placeStart: 0 })).toEqual({ text: text.slice(0, 48), top: true });
  });
  it('the typed words cut it, with the forms the engine found; only words none of which stand in it fall back on those', () => {
    const cut = w.VotSearchMini = { matchExcerpt: vi.fn((_t, terms) => (terms.includes('wide') ? 'the wide path' : '')) };
    expect(foundPlace(doc, ['wide'], { terms: ['wide', 'wider'] })).toEqual({ text: 'the wide path' });
    expect(cut.matchExcerpt.mock.calls[0].slice(1)).toEqual([['wide'], undefined, ['wider']]);
    expect(foundPlace(doc, ['wyde'], { terms: ['wide'] }), 'a slip the engine put right').toEqual({ text: 'the wide path' });
    expect(foundPlace(doc, ['none'], { terms: [] })).toBeNull();
  });
});
