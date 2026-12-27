import { readFileSync } from 'node:fs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*import .*$/gm, '').replace(/\/\/.*$/gm, '');
const lists = {};
for (const c of ['wt-base', 'wt-lane']) {
  const iv = strip(readFileSync(S + c + '/app/src/main/assets/src/utils/import-validators.js', 'utf8')).replace(/export /g, '');
  const parts = new Function(iv + '; return Object.keys(STORE_SHAPES).concat(FLAG_PARTS);')();
  const ud = readFileSync(S + c + '/app/src/main/assets/src/utils/user-data-size.js', 'utf8');
  const m = ud.match(/USER_DATA_STORES = \[([\s\S]*?)\];/);
  lists[c] = { parts, own: m ? [...m[1].replace(/\/\/.*$/gm, '').matchAll(/'([^']+)'/g)].map((x) => x[1]) : parts };
}
const [B, L] = [lists['wt-base'], lists['wt-lane']];
console.log('base list', B.own.length, 'lane list', L.own.length);
console.log('only base:', B.own.filter((x) => !L.own.includes(x)), 'only lane:', L.own.filter((x) => !B.own.includes(x)));
console.log('base parts vs lane parts same:', JSON.stringify(B.parts) === JSON.stringify(L.parts));
console.log('dup lane:', L.own.filter((x, i) => L.own.indexOf(x) !== i));
