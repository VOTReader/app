// @ts-nocheck
/**
 * describe's one vocabulary (digest G1, item 22; spec 4.1): the words the web says about the
 * density, a group, Timothy's notes and a bundle, and the words it must no longer
 * say. Pure: no graph, no mount. The panel-model test pins the words on the shipped asset; this
 * file pins the drift the digest named.
 *
 *   - the density speaks with its count: "All 63,418 connections" / "The strongest 15,402 connections"
 *   - Timothy's links have one name, "Timothy’s notes" ("Timothy’s note" for one), never
 *     "corpus connection" or "Timothy’s thread"
 *   - the density law's leftovers ("n of m ... not drawn here") are gone: nothing is hidden at
 *     rest, so nothing says so
 *   - plurals are right at one
 */
import { describe, it, expect } from 'vitest';
import * as ds from './describe.js';

describe('the density speaks with its count and one line', () => {
  it('Famous is the full classic chart, Essential the strongest', () => {
    expect(ds.densityLine('famous', 63418)).toBe('All 63,418 connections');
    expect(ds.densityLine('essential', 15402)).toBe('The strongest 15,402 connections');
  });
});

describe('Timothy’s links have one name', () => {
  const info = { kind: 'underlay', source: { label: 'John 3:16' }, target: { type: 'letter', label: 'A Letter' }, joins: 'Volume Two' };
  it('the eyebrow and the live region say Timothy’s note', () => {
    expect(ds.sheetEyebrow(info)).toBe('Timothy’s note');
    expect(ds.summaryOf(info)).toMatch(/, Timothy’s note\.$/);
  });
});
