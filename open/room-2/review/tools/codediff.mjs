/* code-only diffs (comments and formatting gone) of the source files that changed: node codediff.mjs <regex of paths> */
import { createRequire } from 'node:module';
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/', A = '/app/src/main/assets/';
const esbuild = createRequire(S + 'wt-lane/package.json')('esbuild');
const files = execSync('git -C /home/user/app diff --name-only 3a6efe942..a51dab369 -- app/src/main/assets/src').toString().trim().split('\n').filter((f) => /\.jsx?$/.test(f) && !/\.test\./.test(f)).map((f) => f.replace('app/src/main/assets/', ''));
const re = new RegExp(process.argv[2] || '.');
const code = (c, f) => { const p = S + c + A + f; if (!existsSync(p)) return ''; return esbuild.transformSync(readFileSync(p, 'utf8'), { loader: 'jsx', jsx: 'preserve', legalComments: 'none' }).code.replace(/^import .*$/gm, (m) => m); };
mkdirSync(S + 'review/tools/tmp', { recursive: true });
let n = 0, same = 0;
for (const f of files) {
  if (!re.test(f)) continue; n++;
  const a = code('wt-base', f), b = code('wt-lane', f);
  if (a === b) { same++; continue; }
  writeFileSync(S + 'review/tools/tmp/a', a); writeFileSync(S + 'review/tools/tmp/b', b);
  const d = spawnSync('diff', ['-U' + (process.argv[3] || 1), S + 'review/tools/tmp/a', S + 'review/tools/tmp/b']).stdout.toString().split('\n').slice(2).join('\n');
  console.log('=== ' + f + '\n' + d);
}
console.log('files', n, 'same code', same);
