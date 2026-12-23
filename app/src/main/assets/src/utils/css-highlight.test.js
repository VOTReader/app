// @vitest-environment jsdom
/* css-highlight.test.js — an engine that does not pass a highlight's colours down gets them on every element. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const root = document.documentElement;
/** @param {string} color what an element inside the root reports for ::highlight(vot-find) */
async function ask(color) {
  vi.resetModules();
  const read = vi.spyOn(window, 'getComputedStyle').mockImplementation(() => /** @type {any} */ ({ color }));
  const { canHighlight } = await import('./css-highlight.js');
  return { can: canHighlight(), again: canHighlight(), asked: read.mock.calls.length };
}

describe('canHighlight', () => {
  beforeEach(() => { vi.stubGlobal('CSS', { highlights: new Map() }); vi.stubGlobal('Highlight', class {}); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); root.classList.remove('hl-each'); });

  it('the colours are passed down (Chrome 134 on): the root alone carries them, asked once', async () => {
    expect(await ask('rgb(235, 201, 111)')).toEqual({ can: true, again: true, asked: 1 });
    expect(root.classList.contains('hl-each')).toBe(false);
  });
  it('they are not: every element gets them', async () => {
    expect((await ask('rgb(0, 0, 0)')).can).toBe(true);
    expect(root.classList.contains('hl-each')).toBe(true);
  });
  it('no highlight API: nothing is asked and nothing marked', async () => {
    vi.stubGlobal('CSS', {});
    expect(await ask('rgb(0, 0, 0)')).toEqual({ can: false, again: false, asked: 0 });
    expect(root.classList.contains('hl-each')).toBe(false);
  });
});
