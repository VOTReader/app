/* each name bundle-d reads once at its start: every place in the shipped code (the app's files, index.html, data files, the lazy files) that sets it again on the window */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const A = '/tmp/claude-0/s/624242455109/scratchpad/wt-lane/app/src/main/assets/';
const code = readFileSync(A + 'dist/bundle-d.js', 'utf8');
const m = [...code.matchAll(/[;,{} ]([\w$]+)=window;/g)].map((x) => x[1]);
const page = m.map((v) => ({ v, n: [...code.matchAll(new RegExp('(?:var |,)([\\w$]+)=' + v.replace('$', '\\$') + '\\.([A-Za-z_$][\\w$]*)(?=[;,])', 'g'))].map((x) => x[2]) })).sort((a, b) => b.n.length - a.n.length)[0];
const names = [...new Set(page.n)]; console.log(names.length, 'names read once');
const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (!/node_modules|data$/.test(p)) walk(p); } else if (/\.(jsx?|html)$/.test(f) && !/\.test\.|fixture|harness/.test(f)) files.push(p); } }; walk(A + 'src'); files.push(A + 'index.html');
for (const f of readdirSync(A + 'src/data')) if (/\.js$/.test(f) && statSync(A + 'src/data/' + f).size < 400000) files.push(A + 'src/data/' + f);
const text = files.map((f) => [f.replace(A, ''), readFileSync(f, 'utf8').split('\n')]);
for (const n of names) {
  const re = new RegExp('(?:window|globalThis|self|w|g|win|_w|root|top)(?:\\)|)\\s*(?:\\.' + n + '|\\[[\'"]' + n + '[\'"]\\])\\s*(?:\\|\\|)?=(?![=>])|(?:^|[;{(\\s])' + n + '\\s*=(?![=>])|delete [\\w.]*\\.' + n + '\\b|defineProperty\\([\\w. ()/*{}@]*,\\s*[\'"]' + n + '[\'"]');
  const hit = []; for (const [f, ls] of text) ls.forEach((l, i) => { if (re.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l) && !/\b(const|let|var) /.test(l.slice(0, l.indexOf(n)))) hit.push(f + ':' + (i + 1) + ' ' + l.trim().slice(0, 110)); });
  if (hit.length > 0) console.log(n + '\n   ' + hit.slice(0, 6).join('\n   '));
}
