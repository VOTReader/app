/* The registry's order is the reading order (2026-12-22). COLLECTIONS lists the collections as thevolumesoftruth.com leads a
   reader from one to the next (each index page ends in "Proceed to ..."), and everything that goes through them in turn
   reads it: Next, what plays after a collection's last recording, the Listen lists, Scripture Web's rail. It used to list
   Timothy and the Little Flock before The Lord's Rebuke, so a listener was taken from Volume Seven to Letters from Timothy
   and a reader to The Lord's Rebuke. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { loadGlobals } from '../../../../../../tools/gen-reading-index.mjs';
import { COLLECTIONS, NOT_IN_READING_ORDER, READING_CHAIN, findEntryContext } from './scripture-resolution.js';

const NAMES = COLLECTIONS.flatMap((c) => [c.globalName, c.prefaceGlobal]).filter(Boolean);
/** @type {Record<string, any>} */
let corpus = {};
beforeAll(() => { corpus = loadGlobals(NAMES); Object.assign(globalThis, corpus); });
afterAll(() => { for (const k of Object.keys(corpus)) delete (/** @type {any} */ (globalThis))[k]; });

describe('the registry', () => {
  it('lists the collections as the site leads from one to the next', () => {
    expect(READING_CHAIN).toEqual(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'rebuke', 'wtlb1', 'wtlb2', 'blessed', 'flock', 'timothy', 'holydays']);
  });

  it('has no collection outside the order but Answers, which the order puts last, and the ones named with a reason', () => {
    const rest = COLLECTIONS.map((c) => c.volKey).filter((k) => !READING_CHAIN.includes(k));
    expect(rest.filter((k) => !(k in NOT_IN_READING_ORDER))).toEqual(['answers']);
  });

  it('finds an id two collections share in the one that always had it', () => {
    /** @type {Map<string, any[]>} */
    const held = new Map();
    for (const c of COLLECTIONS) {
      const pre = c.prefaceGlobal && corpus[c.prefaceGlobal];
      for (const e of [...(pre ? [pre] : []), ...(corpus[c.globalName] || [])]) held.set(e.id, [...(held.get(e.id) || []), c]);
    }
    const shared = [...held].filter(([, cols]) => cols.length > 1);
    // two letter collections never share an id: their order in the registry decides nothing
    for (const [id, cols] of shared) expect(cols.filter((c) => c.kind === 'letter').length, id).toBeLessThan(2);
    const found = Object.fromEntries(shared.map(([id]) => [id, /** @type {any} */ (findEntryContext(id, undefined)).screen]));
    expect(found).toMatchObject({ 'devotion': 'vot-flock-letter', 'the-fear-of-the-lord': 'vot-flock-letter', 'ears-to-hear': 'vot-flock-letter' });
    for (const [id, cols] of shared) {
      const first = cols.find((c) => c.kind === 'letter') || cols[0];
      expect(found[id], id).toBe(first.letterScreen);
    }
  });
});
