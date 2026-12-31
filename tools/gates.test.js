/* tools/gates.mjs and tools/walks.mjs: what they run, and in what order. */
import { describe, expect, it } from 'vitest';
import { GATES, choose, runGates } from './gates.mjs';
import { WALKS, choose as chooseWalks, split } from './walks.mjs';

const node = (code) => 'node -e "' + code + '"';

describe('the gates', () => {
  it('one waits for what it reads, and is not run on what failed', async () => {
    const said = [];
    const bad = await runGates([
      { id: 'late', after: 'slow', run: node('process.exit(0)') },
      { id: 'slow', run: node('setTimeout(()=>{},300)') },
      { id: 'red', run: node('console.log(\'why it is red\');process.exit(3)') },
      { id: 'never', after: 'red', run: node('process.exit(0)') },
    ], { jobs: 3, say: (s) => said.push(s) });
    const at = (w) => said.findIndex((s) => s.includes(w));
    expect(bad.map((g) => g.id)).toEqual(['red']);
    expect(at('slow')).toBeLessThan(at('late'));
    expect(said[at('why it is red')]).toContain('again: node');
    expect(said[at('never')]).toMatch(/not run, red failed/);
  });
  it('a name brings what it waits for, and a wrong name is an error', () => {
    expect(choose(['csp']).map((g) => g.id)).toEqual(['names', 'build', 'csp']);
    expect(() => choose(['nonsense'])).toThrow(/no gate named nonsense/);
    expect(GATES.filter((g) => g.after && !GATES.some((x) => x.id === g.after))).toEqual([]);
  });
});

describe('the walks', () => {
  it('every walk is on one machine, whatever their number, and none has much more to do than another', () => {
    for (const n of [1, 5, 8]) {
      const shards = split(WALKS, n), load = shards.map((s) => s.reduce((t, w) => t + w.secs, 0));
      expect(shards.flat().map((w) => w.id).sort()).toEqual(WALKS.map((w) => w.id).sort());
      expect(Math.max(...load) - Math.min(...load)).toBeLessThanOrEqual(Math.max(...WALKS.map((w) => w.secs)));
    }
  });
  it('the start of a name takes all it begins; a wrong name is an error, not an empty run', () => {
    expect(chooseWalks(['contrast-dark']).map((w) => w.id)).toEqual(['contrast-dark-a', 'contrast-dark-b', 'contrast-dark-c']);
    expect(chooseWalks(['tabs']).map((w) => w.id)).toEqual(['tabs']);
    expect(() => chooseWalks(['nonsense'])).toThrow(/no walk named nonsense/);
  });
});
