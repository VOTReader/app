/* pipeline-8: the floor shim removes what Chrome shipped after the build's floor, and smoke-ci folds the leg in. */
import { describe, it, expect, afterEach } from 'vitest';
import { FLOOR_CHROME, NEWER_THAN_FLOOR, applyFloorShim } from './floor-shim.js';
import { foldFloor, smokeFixes } from './smoke-ci.js';

describe('floor-shim', () => {
  const saved = { toSorted: Array.prototype.toSorted, groupBy: Object.groupBy };
  afterEach(() => {
    if (saved.toSorted) Array.prototype.toSorted = saved.toSorted;
    if (saved.groupBy) Object.groupBy = saved.groupBy;
    delete globalThis.__floorGone;
  });

  it('lists only what shipped after the floor', () => {
    for (const [path, v] of NEWER_THAN_FLOOR) expect(v, path).toBeGreaterThan(FLOOR_CHROME);
  });

  it('removes a built-in newer than the floor, so a call to it throws, and records what it removed', () => {
    applyFloorShim(['Array.prototype.toSorted', 'Object.groupBy', 'Nope.prototype.missing']);
    expect(typeof [3, 1].toSorted).toBe('undefined');
    expect(() => [3, 1].toSorted()).toThrow(TypeError);
    expect(globalThis.__floorGone).toEqual(['Array.prototype.toSorted', 'Object.groupBy']);
  });
});

describe('smoke-ci foldFloor', () => {
  const base = () => ({ ok: true, summary: 'PASS' });
  it('a clean floor leg passes and says how much it removed', () => {
    const r = foldFloor(base(), { ok: true, removed: 12, pageErrors: [], consoleErrors: [], crashed: [] });
    expect(r.ok).toBe(true);
    expect(r.summary).toContain('floor chrome108 ok (12');
  });
  it('a page error at the floor fails the run and names a fix', () => {
    const r = foldFloor(base(), { ok: false, removed: 12, pageErrors: ['TypeError: x.toSorted is not a function'], consoleErrors: [], crashed: [] });
    expect(r.ok).toBe(false);
    expect(r.summary).toContain('FLOOR chrome108 FAIL: TypeError: x.toSorted is not a function');
    expect(smokeFixes(r).join('\n')).toMatch(/floor-shim\.js/);
  });
  it('a shim that removed nothing fails: the leg would prove nothing', () => {
    const r = foldFloor(base(), { ok: false, removed: 0, pageErrors: [], consoleErrors: [], crashed: [] });
    expect(r.ok).toBe(false);
    expect(r.summary).toContain('removed nothing');
  });
});
