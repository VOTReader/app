import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
for (const c of ['wt-base', 'wt-lane']) { process.chdir(S + c); const e = createRequire(S + c + '/package.json')('esbuild'); const r = await e.build({ entryPoints: ['app/src/main/assets/src/renderer/_entry.js'], bundle: true, format: 'iife', target: 'chrome108', charset: 'utf8', write: false, minify: false, logLevel: 'error', legalComments: 'none' }); writeFileSync(S + 'review/plain-' + c + '-c.js', r.outputFiles[0].text); }
