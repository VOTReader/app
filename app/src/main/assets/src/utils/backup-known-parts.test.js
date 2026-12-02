// @ts-nocheck
/* Pins read from source. data-4: every part this build's backup writes is one its restore knows (isKnownBackupPart),
   so a backup this build made never reads as "made by a newer version". data-8: the v2 writer ships in no bundle. */
import { it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isKnownBackupPart } from './import-validators.js';
it('isKnownBackupPart knows every store and flag the backup writes', () => {
  const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'backup-flow.js'), 'utf8');
  const body = src.slice(src.indexOf('const _exportableStores'), src.indexOf('const _flagStores') + 1200);
  const names = [...new Set([...body.matchAll(/'(vot-[a-z-]+)'\s*:|stores\['(vot-[a-z-]+)'\]/g)].map((m) => m[1] || m[2]))];
  expect(names.length).toBeGreaterThanOrEqual(27);
  expect(names.filter((n) => !isKnownBackupPart(n))).toEqual([]);
  expect(isKnownBackupPart('vot-from-later')).toBe(false);
});

/* data-8: the v2 writer (buildExportPayload) is a test fixture now; no app source imports or calls it, so no
   bundle ships it. A v2 FILE still restores (applyImportPayload), which the tests prove with the fixture. */
it('no app source imports the v2 writer or calls buildExportPayload', () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const hits = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'vendor' && e.name !== 'node_modules') walk(p); continue; }
      if (!/\.(js|jsx|mjs)$/.test(e.name) || /\.test\.(js|jsx)$/.test(e.name) || /\.fixture\.js$/.test(e.name)) continue;
      const code = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');   // comments may name them
      if (/backup-v2\.fixture|\bbuildExportPayload\b/.test(code)) hits.push(p.slice(root.length + 1));
    }
  };
  walk(root);
  expect(hits).toEqual([]);
});
