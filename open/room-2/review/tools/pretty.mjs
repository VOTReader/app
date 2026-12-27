import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const e = createRequire(S + 'wt-lane/package.json')('esbuild');
for (const c of ['wt-base', 'wt-lane']) for (const f of ['bundle-c']) writeFileSync(S + 'review/pretty-' + c + '-' + f + '.js', (await e.transform(readFileSync(S + c + '/app/src/main/assets/dist/' + f + '.js', 'utf8'), { minify: false, charset: 'utf8' })).code);
