import fs from 'node:fs';
import vm from 'node:vm';
const root = process.argv[2] + '/app/src/main/assets/src/';
const S = await import(root + 'utils/answers-sections.js');
const load = (f) => { const c = { window: {} }; vm.createContext(c); vm.runInContext(fs.readFileSync(root + 'data/' + f, 'utf8').replace(/^(const|let) /gm, 'var '), c); return c; };
const all = { ...load('answers.js'), ...load('answers-meta.js') };
const A = Object.values(all).find((x) => Array.isArray(x) && x[0] && x[0].paragraphs), M = all.ANSWERS_META;
const by = new Map(A.map((e) => [e.id, e]));
const seen = new Map();
const add = (id, anchor, from) => { const k = id + '#' + anchor; if (!seen.has(k)) seen.set(k, []); seen.get(k).push(from); };
for (const e of A) { const m = M[e.id] || {}; for (const [pi, ls] of Object.entries(m.links || {})) for (const l of ls) if (l.kind === 'topic' && l.anchor) add(l.id, l.anchor, 'topic ' + e.id + ':' + pi); }
// the letters and other collections that link to the site
for (const f of fs.readdirSync(root + 'data').filter((x) => /\.js$/.test(x) && !/^answers/.test(x))) { const t = fs.readFileSync(root + 'data/' + f, 'utf8'); for (const m of t.matchAll(/answersonlygodcangive\.com\/([^"'\s)#\\]*)#([^"'\s)\\]+)/g)) add('url:' + m[1], m[2], f); }
let n = 0, bad = 0, none = 0; const list = [];
for (const [k, from] of seen) { const [id, anchor] = [k.slice(0, k.indexOf('#')), k.slice(k.indexOf('#') + 1)]; if (id.startsWith('url:')) { list.push(['from outside', k, from.length]); continue; } const e = by.get(id); if (!e) { list.push(['no topic', k]); continue; } n++; const w = S.answersAnchorPara(e, anchor, M[id]), wo = S.answersAnchorPara(e, anchor, null); if (w < 0) none++; else if (w !== wo) { bad++; list.push([k, 'with', w, 'without', wo, 'links', from.length]); } }
console.log({ n, bad, none }); for (const l of list.slice(0, 40)) console.log(JSON.stringify(l));
