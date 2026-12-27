import fs from 'node:fs';
import vm from 'node:vm';
const root = process.argv[2] + '/app/src/main/assets/src/';
const S = await import(root + 'utils/answers-sections.js'); const U = await import(root + 'utils/answers-links.js');
const load = (f) => { const c = { window: {} }; vm.createContext(c); vm.runInContext(fs.readFileSync(root + 'data/' + f, 'utf8').replace(/^(const|let) /gm, 'var '), c); return c; };
const all = { ...load('answers.js'), ...load('answers-meta.js') };
const A = Object.values(all).find((x) => Array.isArray(x) && x[0] && x[0].paragraphs), M = all.ANSWERS_META, by = new Map(A.map((e) => [e.id, e]));
const out = [];
for (const f of ['volume-one.js', 'volume-two.js', 'volume-five.js', 'volume-seven.js', 'letters-timothy.js', 'letters-flock.js', 'lords-rebuke.js']) {
  const d = load(f); for (const v of Object.values(d)) if (Array.isArray(v)) for (const L of v) { if (!L || !L.id) continue; const fns = L.footnotes || {}; for (const [n, fn] of Object.entries(fns)) { const s = JSON.stringify(fn); const m = /answersonlygodcangive\.com\/[^"\\]*#[^"\\]+/.exec(s); if (!m) continue; const got = U.answersIdForUrl('https://' + m[0]); if (!got || !got.anchor) continue; const at = S.answersAnchorPara(by.get(got.id), got.anchor, M[got.id]); out.push([f, L.id, n, got.id, got.anchor, at, by.get(got.id).paragraphs.slice(0, at).map((p) => p.text.length).reduce((a, b) => a + b, 0)]); } }
}
out.sort((a, b) => a[6] - b[6]); for (const o of out.slice(0, 12)) console.log(JSON.stringify(o)); console.log(out.length);
