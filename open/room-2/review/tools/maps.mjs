/* the lane's bundles b, c, d built once more with a source map, into review/cover; the code must be byte for byte the shipped one */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const S = '/tmp/claude-0/s/624242455109/scratchpad/', L = S + 'wt-lane/', OUT = S + 'review/cover/';
process.chdir(L);
const { optionsOf } = await import(L + 'tools/esbuild-lent.mjs');
const esbuild = createRequire(L + 'package.json')('esbuild');
const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts;
for (const b of ['b', 'c', 'd']) {
  const args = scripts['build:' + b].split(' ').slice(b === 'c' ? 1 : 2);
  const o = b === 'c' ? { entryPoints: [args[0]], bundle: true, format: 'iife', target: ['chrome108'], charset: 'utf8', minify: true } : optionsOf(args);
  const r = await esbuild.build({ ...o, outfile: OUT + 'bundle-' + b + '.js', sourcemap: 'external', write: false, logLevel: 'error', metafile: false });
  const js = r.outputFiles.find((f) => f.path.endsWith('.js')), map = r.outputFiles.find((f) => f.path.endsWith('.map'));
  console.log(b, js.contents.length, 'the shipped code:', Buffer.compare(Buffer.from(js.contents), readFileSync('app/src/main/assets/dist/bundle-' + b + '.js')) === 0);
  writeFileSync(OUT + 'bundle-' + b + '.js', js.contents); writeFileSync(OUT + 'bundle-' + b + '.js.map', map.contents);
}
