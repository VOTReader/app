// @ts-nocheck
import { describe, it, expect } from 'vitest';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import oneTempFolder from './temp-folder.setup.js';

describe('one Temp folder for a test run', () => {
  it('this run has it, and so has a program a test starts', () => {
    expect(basename(tmpdir())).toMatch(/^vot-tests-/);
    expect(execFileSync(process.execPath, ['-p', 'require("os").tmpdir()'], { encoding: 'utf8' }).trim()).toBe(tmpdir());
  });
  it('goes with everything in it, and TEMP is as it was', () => {
    const before = tmpdir(), done = oneTempFolder(), dir = tmpdir();
    expect(dirname(dir)).toBe(before);
    writeFileSync(join(mkdtempSync(join(dir, 'left-')), 'a.txt'), 'a');
    done();
    expect([existsSync(dir), tmpdir()]).toEqual([false, before]);
  });
});
