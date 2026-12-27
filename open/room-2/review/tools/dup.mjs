// Which source modules stand in both bundle-b and bundle-d of each copy, with module-level state? (esbuild metafile)
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const res = {};
for (const c of ['wt-base', 'wt-lane']) {
  process.chdir(S + c);
  const m = await import(pathToFileURL(S + c + '/tools/esbuild-lent.mjs').href);
  const require = createRequire(S + c + '/package.json');
  const esbuild = require('esbuild');
  res[c] = { LENT: m.LENT };
  console.log(c, Object.keys(m));
}
console.log('lent gone:', res['wt-base'].LENT.filter((x) => !res['wt-lane'].LENT.includes(x)));
console.log('lent new :', res['wt-lane'].LENT.filter((x) => !res['wt-base'].LENT.includes(x)));
