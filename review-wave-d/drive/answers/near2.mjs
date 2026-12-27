import fs from 'node:fs';
import vm from 'node:vm';
const root = process.argv[2] + '/app/src/main/assets/src/';
const S = await import(root + 'utils/answers-sections.js'); const U = await import(root + 'utils/answers-links.js');
const load = (f) => { const c = { window: {} }; vm.createContext(c); vm.runInContext(fs.readFileSync(root + 'data/' + f, 'utf8').replace(/^(const|let) /gm, 'var '), c); return c; };
const all = { ...load('answers.js'), ...load('answers-meta.js') };
const A = Object.values(all).find((x) => Array.isArray(x) && x[0] && x[0].paragraphs), M = all.ANSWERS_META, by = new Map(A.map((e) => [e.id, e]));
const out = new Map();
for (const f of fs.readdirSync(root + 'data').filter((x) => /\.js$/.test(x) && !/^answers/.test(x))) {
  const t = fs.readFileSync(root + 'data/' + f, 'utf8');
  for (const m of t.matchAll(/https?:\/\/(?:www\.)?answersonlygodcangive\.com\/[^"\s)\\]*#[^"\s)\\]+/g)) { const got = U.answersIdForUrl(m[0]); if (!got || !got.anchor) continue; const at = S.answersAnchorPara(by.get(got.id), got.anchor, M[got.id]); const k = got.id + '#' + got.anchor; const ch = by.get(got.id).paragraphs.slice(0, at).map((p) => p.text.length).reduce((a, b) => a + b, 0); if (!out.has(k)) out.set(k, [k, at, ch, new Set()]); out.get(k)[3].add(f); }
}
for (const o of [...out.values()].sort((a, b) => a[2] - b[2]).slice(0, 14)) console.log(o[0], 'para', o[1], 'chars before', o[2], [...o[3]].join(' '));
