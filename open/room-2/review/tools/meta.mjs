// Build b and d of a copy in memory (nothing written there) with esbuild's metafile; write review/meta-<copy>.json and unminified text for reading.
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/', c = process.argv[2];
process.chdir(S + c);
const m = await import(pathToFileURL(S + c + '/tools/esbuild-lent.mjs').href);
const esbuild = createRequire(S + c + '/package.json')('esbuild');
const A = 'app/src/main/assets/';
const out = {};
for (const [k, entry] of [['b', 'src/stores/_entry-b.js'], ['d', 'src/ui/_entry-d.js']]) {
  for (const min of [true, false]) {
    const o = m.optionsOf([A + entry, '--bundle', '--format=iife', '--target=chrome108', '--charset=utf8', ...(min ? ['--minify'] : []), '--jsx-factory=__jsx', '--jsx-fragment=__jsxFrag', '--inject:' + A + 'src/ui/jsx-inject.js', '--outfile=' + S + 'review/never-' + k + '.js']);
    const r = await esbuild.build({ ...o, write: false, metafile: true, logLevel: 'error' });
    const text = r.outputFiles[0].text;
    if (min) { out[k] = Object.fromEntries(Object.entries(Object.values(r.metafile.outputs)[0].inputs).map(([f, v]) => [f.replace(A, ''), v.bytesInOutput])); out[k + 'len'] = Buffer.byteLength(text); }
    else writeFileSync(S + 'review/plain-' + c + '-' + k + '.js', text);
  }
}
writeFileSync(S + 'review/meta-' + c + '.json', JSON.stringify(out, null, 1));
console.log(c, out.blen, out.dlen);
