import { pathToFileURL } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const m = {};
for (const c of ['wt-base', 'wt-lane']) { process.chdir(S + c); m[c] = await import(pathToFileURL(S + c + '/tools/esbuild-lent.mjs').href); }
const sets = {};
for (const c of ['wt-base', 'wt-lane']) { process.chdir(S + c); sets[c] = { b: m[c].handedOver(), d: m[c].ownNames() }; }
const L = sets['wt-lane'], B = sets['wt-base'];
console.log('b names', B.b.length, '->', L.b.length, ' d names', B.d.length, '->', L.d.length);
console.log('b lost:', B.b.filter((n) => !L.b.includes(n)).join(' '));
console.log('b new :', L.b.filter((n) => !B.b.includes(n)).join(' '));
console.log('d lost:', B.d.filter((n) => !L.d.includes(n)).join(' '));
console.log('d new :', L.d.filter((n) => !B.d.includes(n)).join(' '));
console.log('both b and d (lane):', L.b.filter((n) => L.d.includes(n)).join(' ') || 'none');
console.log('both b and d (base):', B.b.filter((n) => B.d.includes(n)).join(' ') || 'none');
// who assigns window.X for a handed over name
const names = new Set([...L.b]);
const A = S + 'wt-lane/app/src/main/assets/';
const files = readdirSync(A + 'src', { recursive: true }).map(String).filter((f) => /\.jsx?$/.test(f) && !/\.test\.|vendor|^data\/(books|matthew|bible-)/.test(f)).map((f) => 'src/' + f).concat('index.html', 'service-worker.js');
for (const f of files) {
  const t = readFileSync(A + f, 'utf8');
  for (const mm of t.matchAll(/(?:window|globalThis|self|\bg|\bw)\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) if (names.has(mm[1])) console.log('assigned:', f, mm[0]);
  for (const mm of t.matchAll(/delete\s+(?:window|globalThis|g|w)\.([A-Za-z_$][\w$]*)/g)) if (names.has(mm[1])) console.log('deleted:', f, mm[0]);
}
import { writeFileSync } from 'node:fs';
writeFileSync(S + 'review/names.json', JSON.stringify(sets, null, 1));
