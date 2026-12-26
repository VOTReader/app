/* One folder in the machine's Temp for a whole test run, gone when the run ends (12-25). Some forty test files here make a
   folder of their own with mkdtemp(tmpdir()) and few take it away again: 8,000 a week lay in Temp. Vitest calls this once,
   before it starts its workers, and they and what they start take TEMP from here. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAMES = ['TEMP', 'TMP', 'TMPDIR'];

export default function oneTempFolder() {
  const was = NAMES.map((n) => process.env[n]), dir = mkdtempSync(join(tmpdir(), 'vot-tests-'));
  for (const n of NAMES) process.env[n] = dir;
  return () => {
    NAMES.forEach((n, i) => { if (was[i] === undefined) delete process.env[n]; else process.env[n] = was[i]; });
    // A program a test started may still hold a file: what cannot go now is the daily clean-up's.
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the run is green all the same */ }
  };
}
