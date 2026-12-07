// @ts-nocheck
/**
 * check-s22-frame-time: the Scripture Web's frame-time budget as a gate.
 * The check reads tools/perf/s22-frame-time.json and fails on a stale
 * source hash or a scene over budget; these cases build a throwaway repo
 * root so the real measurement is never touched.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { check, sourceHash, staleNotice, BUDGET, SCENES, JSON_PATH } from './check-s22-frame-time.js';

const SRC = 'app/src/main/assets/src/utils/scripture-web';
let root;
const write = (rel, text) => { mkdirSync(join(root, rel, '..'), { recursive: true }); writeFileSync(join(root, rel), text); };
const scene = (median, p90) => ({ frames: 170, median, p90, max: 40, fps: 57 });
const good = () => Object.fromEntries(SCENES.map((k) => [k, scene(16.7, 16.8)]));
const measurement = (hash, scenes = good()) => ({
  measured: '2026-09-22T08:00:00Z', sha: 'abcd1234', sourceHash: hash,
  device: { renderer: 'ANGLE (Qualcomm, Adreno (TM) 730, OpenGL ES 3.2)' }, scenes,
});

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 's22-budget-'));
  write(`${SRC}/geometry.js`, 'export const A = 1;\n');
  write(`${SRC}/geometry.test.js`, 'test\n');
  write('app/src/main/assets/src/ui/screens/ScriptureWebScreen.jsx', 'screen\n');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the source hash', () => {
  it('covers the Scripture Web source and ignores its tests', () => {
    const h = sourceHash(root);
    write(`${SRC}/geometry.test.js`, 'a different test\n');
    expect(sourceHash(root)).toBe(h);
    write(`${SRC}/geometry.js`, 'export const A = 2;\n');
    expect(sourceHash(root)).not.toBe(h);
  });

  it('moves when the screen moves', () => {
    const h = sourceHash(root);
    write('app/src/main/assets/src/ui/screens/ScriptureWebScreen.jsx', 'a new screen\n');
    expect(sourceHash(root)).not.toBe(h);
  });
});

describe('the gate', () => {
  it('fails with no measurement, naming the command', () => {
    const r = check(root);
    expect(r.ok).toBe(false);
    expect(r.lines.join('\n')).toMatch(/measure:s22/);
  });

  it('passes a fresh, in-budget measurement', () => {
    write(JSON_PATH, JSON.stringify(measurement(sourceHash(root))));
    const r = check(root);
    expect(r.ok, r.lines.join('\n')).toBe(true);
    expect(r.lines.filter((l) => l.startsWith('ok ')).length).toBe(SCENES.length);
  });

  it('WARNS on a STALE measurement once the source moves, and does not fail (the S22 must never block)', () => {
    // Corbin 2026-09-24 (hub ANSWER 10:32): the phone is often off adb, and since the deploy waits
    // for a green CI, a stale hash failing CI froze every deploy until someone plugged it in.
    write(JSON_PATH, JSON.stringify(measurement(sourceHash(root))));
    write(`${SRC}/geometry.js`, 'export const A = 3;\n');
    const r = check(root);
    expect(r.ok, r.lines.join('\n')).toBe(true);
    expect(r.stale).toBe(true);
    expect(r.lines.join('\n')).toMatch(/STALE/);
  });

  it('a fresh measurement is not stale', () => {
    write(JSON_PATH, JSON.stringify(measurement(sourceHash(root))));
    expect(check(root).stale).toBe(false);
  });

  it('STALE does not soften the budget: stale AND over budget still fails', () => {
    const scenes = good();
    scenes.fit = scene(BUDGET.median + 8, BUDGET.p90 + 12);
    write(JSON_PATH, JSON.stringify(measurement('0000000000000000', scenes)));
    const r = check(root);
    expect(r.stale).toBe(true);
    expect(r.ok).toBe(false);
    expect(r.lines.join('\n')).toMatch(/OVER BUDGET fit/);
  });

  it('in CI a stale measurement becomes a warning annotation and a job-summary note', () => {
    write(JSON_PATH, JSON.stringify(measurement(sourceHash(root))));
    write(`${SRC}/geometry.js`, 'export const A = 4;\n');
    const n = staleNotice(check(root, Date.parse('2026-10-01T08:00:00Z')));   // 9 days after the measurement
    expect(n.annotation).toMatch(/^::warning file=tools\/perf\/s22-frame-time\.json,title=[^:]+::/);
    expect(n.annotation).toMatch(/measure:s22/);
    expect(n.annotation, 'one line: a newline would end the workflow command').not.toMatch(/\n/);
    expect(n.summary).toMatch(/STALE/);
    expect(n.summary).toMatch(/does not fail/);
  });

  it('no notice when the measurement is fresh', () => {
    write(JSON_PATH, JSON.stringify(measurement(sourceHash(root))));
    expect(staleNotice(check(root))).toBe(null);
  });

  /* audit 2026-12-07 (E5): STALE could stand forever (measured 10-30, 35 commits to the web since, no failure and one
     warning line among many). A stale measurement older than 30 days is OVERDUE: an error-level annotation and a loud
     summary. Not a failure: the check runs in CI's gates job, which the deploy waits on, and the S22 must never block
     (Corbin 09-24). */
  describe('OVERDUE: stale and older than 30 days', () => {
    const DAY = 86_400_000;
    const at = Date.parse('2026-09-22T08:00:00Z');
    const stale = () => { write(JSON_PATH, JSON.stringify(measurement(sourceHash(root)))); write(`${SRC}/geometry.js`, 'export const A = 5;\n'); };
    it('a stale measurement 31 days old is overdue, says its age, and still does not fail', () => {
      stale();
      const r = check(root, at + 31 * DAY);
      expect(r.ok, r.lines.join('\n')).toBe(true);
      expect(r.overdue).toBe(true);
      expect(r.lines.join('\n')).toMatch(/OVERDUE: measured 31 days ago/);
    });
    it('in CI it is an error annotation and a summary that leads with OVERDUE', () => {
      stale();
      const n = staleNotice(check(root, at + 31 * DAY));
      expect(n.annotation).toMatch(/^::error file=tools\/perf\/s22-frame-time\.json,title=S22 frame-time measurement is OVERDUE::/);
      expect(n.annotation).not.toMatch(/\n/);
      expect(n.summary.split('\n')[0]).toMatch(/^## S22 frame-time: OVERDUE/);
      expect(n.summary).toMatch(/31 days/);
    });
    it('30 days stale is a warning still; a fresh measurement of any age is not overdue', () => {
      stale();
      const r = check(root, at + 30 * DAY);
      expect(r.overdue).toBe(false);
      expect(staleNotice(r).annotation).toMatch(/^::warning/);
      write(JSON_PATH, JSON.stringify(measurement(sourceHash(root))));
      const fresh = check(root, at + 400 * DAY);
      expect(fresh.overdue).toBe(false);
      expect(staleNotice(fresh)).toBe(null);
    });
    it('a measurement with no readable date counts as overdue once stale', () => {
      write(JSON_PATH, JSON.stringify({ ...measurement(sourceHash(root)), measured: 'unknown' }));
      write(`${SRC}/geometry.js`, 'export const A = 6;\n');
      expect(check(root, at).overdue).toBe(true);
    });
  });

  it('fails a scene over budget and names it', () => {
    const scenes = good();
    scenes.ceilingUp = scene(16.7, BUDGET.p90 + 13.4);
    write(JSON_PATH, JSON.stringify(measurement(sourceHash(root), scenes)));
    const r = check(root);
    expect(r.ok).toBe(false);
    expect(r.lines.join('\n')).toMatch(/OVER BUDGET ceilingUp: p90 33.4/);
  });

  it('fails a missing scene', () => {
    const scenes = good();
    delete scenes.mid;
    write(JSON_PATH, JSON.stringify(measurement(sourceHash(root), scenes)));
    expect(check(root).ok).toBe(false);
  });
});
