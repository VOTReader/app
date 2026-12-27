import { createRequire } from 'node:module';
import fs from 'node:fs';
import vm from 'node:vm';
const root = process.argv[2] + '/app/src/main/assets/src/';
const T = await import(root + 'utils/answers-topic.js');
const load = (f) => { const c = { window: {} }; vm.createContext(c); vm.runInContext(fs.readFileSync(root + 'data/' + f, 'utf8').replace(/^(const|let) /gm, 'var '), c); return c; };
const files = fs.readdirSync(root + 'data').filter((f) => /answers/.test(f)); console.log(files.join(' '));
const all = {}; for (const f of files) Object.assign(all, load(f));
const A = all.ANSWERS || Object.values(all).find((x) => Array.isArray(x) && x[0] && x[0].paragraphs), M = all.ANSWERS_META;
let fold = 0, withSyn = 0, secs = 0, syn = 0;
for (const e of A) { const m = M[e.id]; if (!T.answersFoldable(m)) continue; fold++; const rows = T.answersTocRows(e, m); const s = (m.sections || []).filter((x) => x.synthetic).length; secs += rows.length; syn += s; if (s) { withSyn++; console.log(e.id.slice(0, 60), rows.length, s); } }
console.log({ fold, withSyn, secs, syn });
