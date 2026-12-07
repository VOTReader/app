/* audit 2026-12-07 (E2): the pre-commit hook's stage guard let service-worker.js through whole, and Step 5 re-stages it,
   so an unstaged hand edit to the worker was committed whenever a bundle source changed. Only the lines the build
   writes (CACHE_VERSION, WORKER_FINGERPRINT, the two generated hash tables) may differ between the index and the disk. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { handEdits } from './sw-unstaged-check.mjs';

const sw = readFileSync(resolve(process.cwd(), 'app/src/main/assets/service-worker.js'), 'utf8');

/** The worker as the build would rewrite it: new version, fingerprint and hash values, nothing else. */
function rebuilt(text) {
  return text
    .replace(/const CACHE_VERSION = '[^']*';/, "const CACHE_VERSION = 'v9.9.9-0123456789';")
    .replace(/const WORKER_FINGERPRINT = '[^']*';/, "const WORKER_FINGERPRINT = 'abcdefabcdef';")
    .replace(/('\.\/dist\/bundle-d\.js': ')[0-9a-f]{64}/, '$1' + 'f'.repeat(64))
    .replace(/(BEGIN GENERATED: ASSET_REVISIONS[^\n]*\n)/, '$1// a revision line the build added\n');
}

describe('handEdits: what differs between two copies of the worker beyond what the build writes', () => {
  it('the real worker is not touched by the rewrite helper by accident', () => {
    expect(rebuilt(sw)).not.toBe(sw);
    expect(sw).toContain('BEGIN GENERATED: ASSET_INTEGRITY');
    expect(sw).toContain('BEGIN GENERATED: ASSET_REVISIONS');
  });
  it('a build-only rewrite is not a hand edit, in either direction and across line endings', () => {
    expect(handEdits(sw, rebuilt(sw))).toEqual([]);
    expect(handEdits(rebuilt(sw), sw)).toEqual([]);
    expect(handEdits(sw, rebuilt(sw).replace(/\n/g, '\r\n'))).toEqual([]);
  });
  it('a hand edit anywhere else is named by its line on disk', () => {
    const disk = rebuilt(sw).replace("const CORPUS_VERSION = '", "const CORPUS_VERSION = 'x");
    const out = handEdits(sw, disk);
    expect(out.length).toBe(2);   // the disk's line, then the index's line it replaced
    expect(out[0]).toMatch(/^\d+: const CORPUS_VERSION = 'x/);
    expect(out[1]).toMatch(/^gone from disk: const CORPUS_VERSION = '/);
    expect(handEdits(sw, sw.replace('const BUILD_KEY', '// a routing tweak\nconst BUILD_KEY')).length).toBeGreaterThan(0);
  });
  it('an edit on a build-written line that is not the value itself is a hand edit', () => {
    expect(handEdits(sw, sw.replace(/const CACHE_VERSION = '([^']*)';/, "const CACHE_VERSION = '$1'; self.x = 1;"))).not.toEqual([]);
    expect(handEdits(sw, sw.replace('// ── END GENERATED: ASSET_INTEGRITY ──', ''))).not.toEqual([]);
  });
});
