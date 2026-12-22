/* The Answers score bench, box side only (score.mjs --only box): the engine side needs the meaning
   model and stays a bench (npm run bench:answers, floor.json) — cases.test.js says the same. The box
   runs in seconds and its grades are deterministic. The per-shape shares below are what it scored on
   2026-11-19 (floor.json's _comment); it may not fall more than SLACK under them. Shares, not counts:
   a topic the site adds puts new cases in the set and moves a count or two without the box being worse. */
import { describe, it, expect } from 'vitest';
import { execFileSync } from '../test-spawn.js'; // file stdio: no pipe another worker's child can hold
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Box [top-1, top-3, cases] per shape, floor.json _comment, re-measured 2026-11-19. */
const SLACK = 0.02;
const BOX = {
  'title/words': [118, 120, 121],
  'title/question': [61, 65, 121],
  'title/short': [115, 119, 119],
  'section/words': [94, 145, 287],
  'section/question': [40, 68, 287],
  'section/short': [49, 81, 213],
  'hunt/sw-answers': [13, 17, 43],
  'ALL set': [477, 598, 1148],
};

describe('answers score, box', () => {
  it('scores the whole set with the box matcher and writes the graded json', () => {
    const set = JSON.parse(readFileSync(resolve(HERE, 'cases.json'), 'utf8')).cases;
    const hunt = JSON.parse(readFileSync(resolve(HERE, '../search-bench/hunt/cases.json'), 'utf8')).cases
      .filter((c) => c.family === 'sw-answers' && !c.held);
    const dir = mkdtempSync(join(tmpdir(), 'answers-score-'));
    const out = join(dir, 'score.json');
    const stdout = execFileSync(process.execPath, [resolve(HERE, 'score.mjs'), '--only', 'box', '--json', out], { encoding: 'utf8' });
    expect(stdout).toContain(`${set.length} set cases + ${hunt.length} sw-answers rows; engine meaning off`);
    const d = JSON.parse(readFileSync(out, 'utf8'));
    expect(d.meaning).toBe('off');
    expect(d.rows).toHaveLength(set.length + hunt.length);
    expect(d.summary['ALL set'].n).toBe(set.length);
    for (const [shape, [top1, top3, of]] of Object.entries(BOX)) {
      const { n, box } = d.summary[shape];
      expect(box.top1 / n, shape + ' top-1').toBeGreaterThanOrEqual(top1 / of - SLACK);
      expect(box.top3 / n, shape + ' top-3').toBeGreaterThanOrEqual(top3 / of - SLACK);
    }
    for (const r of d.rows) {
      expect(r.box === null || (Number.isInteger(r.box) && r.box >= 1)).toBe(true);
      if (r.box !== null) expect(r.boxTop).toMatch(/@\d+$/);
    }
  }, 60000);
});
