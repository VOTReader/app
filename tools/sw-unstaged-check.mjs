/**
 * The service worker's unstaged changes, beyond what the build writes (audit 2026-12-07 E2).
 *
 * The pre-commit hook refuses a commit whose bundle sources differ between the index and the disk (Step 0b): every gate
 * and the rebuild read the disk, and Step 5 re-stages what it builds. service-worker.js was exempt because the build
 * (tools/sync-sw-version.js) rewrites its version, fingerprint and hash tables and Step 5 re-stages it whole; but that
 * also committed any hand edit to the worker that was never staged. Here the two copies are compared with exactly the
 * build-written parts masked: the CACHE_VERSION and WORKER_FINGERPRINT values and the bodies of the two GENERATED
 * blocks (ASSET_INTEGRITY, ASSET_REVISIONS). Anything else that differs is a hand edit.
 *
 * Usage (the hook): node tools/sw-unstaged-check.mjs  -> prints each hand-edited disk line, exit 1; nothing, exit 0.
 * The index copy is read with `git show :<path>`, so GIT_INDEX_FILE is honoured.
 */

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const SW_PATH = 'app/src/main/assets/service-worker.js';
const BLOCKS = ['ASSET_INTEGRITY', 'ASSET_REVISIONS'];

/** The worker with every build-written part replaced by a fixed mark, one entry per line. @param {string} text */
function masked(text) {
  let t = String(text).replace(/\r\n/g, '\n');
  t = t.replace(/^const CACHE_VERSION = '[^'\n]*';$/m, "const CACHE_VERSION = '<build>';");
  t = t.replace(/^const WORKER_FINGERPRINT = '[^'\n]*';$/m, "const WORKER_FINGERPRINT = '<build>';");
  for (const name of BLOCKS) {
    const begin = `// ── BEGIN GENERATED: ${name} (tools/sync-sw-version.js) ──`;
    const end = `// ── END GENERATED: ${name} ──`;
    const b = t.indexOf(begin);
    const e = t.indexOf(end, b + 1);
    if (b >= 0 && e > b) t = t.slice(0, b + begin.length) + '\n<build>\n' + t.slice(e);
  }
  return t.split('\n');
}

/**
 * The disk lines that differ from the index beyond what the build writes, as "<line number on disk>: <text>"; a line the
 * disk lacks is named by the index copy's text.
 * @param {string} indexText @param {string} diskText
 * @returns {string[]}
 */
export function handEdits(indexText, diskText) {
  const a = masked(indexText);
  const b = masked(diskText);
  if (a.length === b.length && a.every((l, i) => l === b[i])) return [];
  // A plain longest-common-subsequence walk: the worker is a few thousand lines, so this stays well under a second.
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { i++; j++; }
    else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { out.push(`${j + 1}: ${b[j]}`); j++; }
    else { out.push(`gone from disk: ${a[i]}`); i++; }
  }
  return out;
}

function main() {
  let indexText;
  try { indexText = execFileSync('git', ['show', ':' + SW_PATH], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); } catch (e) {
    console.log('    (the index has no copy of ' + SW_PATH + ': ' + ((e && e.message) || e).split('\n')[0] + ')');
    process.exit(1);
  }
  const edits = handEdits(indexText, readFileSync(SW_PATH, 'utf8'));
  for (const l of edits.slice(0, 12)) console.log('    ' + l.slice(0, 160));
  if (edits.length > 12) console.log(`    ... and ${edits.length - 12} more`);
  process.exit(edits.length ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
