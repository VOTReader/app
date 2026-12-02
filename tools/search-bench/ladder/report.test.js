/**
 * tools/search-bench/ladder/report.test.js — the ladder bench's report and floor (report.mjs), on made-up rows.
 * The runner (tools/search-bench.mjs --set ladder) needs the whole corpus and engine, so it is not run here.
 */

import { describe, it, expect } from 'vitest';
import { sum, landed, ladderReport, ladderScore, floorDrops, formatReport, publicRow } from './report.mjs';

const row = (o) => ({ held: false, split: 'train', tier: 'd01', style: 'exact', level: 'verse', pass: false, strict: false, top5: false, found: false, landing: null, ...o });
const rows = [
  row({ id: 'd01-001', pass: true, strict: true, top5: true, found: true }),
  row({ id: 'd01-002', split: 'dev', level: 'sentence', landing: 'on', pass: true, top5: true, found: true }),
  row({ id: 'd02-001', tier: 'd02', style: 'typos', level: 'sentence', landing: 'off', top5: true, found: true }),
  row({ id: 'd02-002', tier: 'd02', style: 'typos', level: 'unit', found: true }),
  row({ id: 'd10-001', tier: 'd10', level: 'sentence', held: true, split: 'sealed', pass: true, q: 'secret words' }),
  row({ id: 'd10-002', tier: 'd10', level: 'sentence', held: true, split: 'sealed', landing: 'off' }),
];

describe('sum', () => {
  it('counts pass, strict, top5 and found', () => {
    expect(sum(rows.slice(0, 4))).toEqual({ n: 4, pass: 2, strict: 1, top5: 3, found: 4 });
  });
});

describe('sum with a reference card', () => {
  it('a pass with no engine rank (a card led) counts in top5 and found', () => {
    expect(sum([row({ pass: true, strict: true })])).toEqual({ n: 1, pass: 1, strict: 1, top5: 1, found: 1 });
  });
});

describe('landed', () => {
  it('counts only sentence targets, on and off the sentence', () => {
    expect(landed(rows.slice(0, 4))).toEqual({ n: 2, on: 1, off: 1 });
  });
});

describe('ladderReport', () => {
  const rep = ladderReport(rows);
  it('keeps held rows out of every table but the overall and held lines', () => {
    expect(rep.overall).toMatchObject({ n: 6, pass: 3 });
    expect(rep.open).toMatchObject({ n: 4, pass: 2 });
    expect(rep.held).toMatchObject({ n: 2, pass: 1 });
    expect(Object.keys(rep.level)).toEqual(['d01', 'd02']);
    expect(rep.landed).toEqual({ n: 2, on: 1, off: 1 });
  });
  it('splits open rows into train and dev, levels in order, kinds and forms', () => {
    expect(rep.split.train).toMatchObject({ n: 3, pass: 1 });
    expect(rep.split.dev).toMatchObject({ n: 1, pass: 1 });
    expect(rep.level.d02).toMatchObject({ n: 2, pass: 0, top5: 1, found: 2 });
    expect(Object.keys(rep.kind)).toEqual(['verse', 'sentence', 'unit']);
    expect(rep.form.typos).toMatchObject({ n: 2, pass: 0 });
  });
});

describe('ladderScore and floorDrops', () => {
  const score = ladderScore(ladderReport(rows));
  it('the floor keeps open totals, the held count and each level and split', () => {
    expect(score).toMatchObject({ open: 2, n: 4, held: 1, heldN: 2, landed: 1, level: { d01: 2, d02: 0 }, split: { train: 1, dev: 1 } });
  });
  it('nothing drops against its own floor', () => {
    expect(floorDrops(score, score)).toEqual([]);
  });
  it('fails on lower open, lower held, or any level losing ground even when open holds', () => {
    expect(floorDrops({ ...score, open: 1 }, score)).toEqual(['open 1 < floor 2']);
    expect(floorDrops({ ...score, held: 0 }, score)).toEqual(['held 0 < floor 1']);
    expect(floorDrops({ ...score, level: { d01: 1, d02: 1 } }, score)).toEqual(['level d01 1 < 2']);
    expect(floorDrops({ ...score, level: { d02: 0 } }, score)).toEqual(['level d01 0 < 2']);
  });
});

describe('formatReport', () => {
  it('prints held as counts only and never a sealed id or query', () => {
    const failures = rows.filter((o) => !o.pass && !o.held);
    const text = formatReport(ladderReport(rows), { failures }).join('\n');
    expect(text).toContain('held 1/2 (sealed: counts only)');
    expect(text).toContain('d02-001');
    expect(text).not.toContain('d10-');
    expect(text).not.toContain('secret words');
  });
});

describe('publicRow', () => {
  it('drops a sealed row\'s query and keeps an open one\'s', () => {
    expect(publicRow(rows[4])).not.toHaveProperty('q');
    expect(publicRow({ ...rows[0], q: 'open words' }).q).toBe('open words');
  });
});
