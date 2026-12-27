import fs from 'node:fs';
import vm from 'node:vm';
const root = process.argv[2] + '/app/src/main/assets/src/';
const S = await import(root + 'utils/answers-sections.js');
const U = await import(root + 'utils/answers-links.js');
const load = (f) => { const c = { window: {} }; vm.createContext(c); vm.runInContext(fs.readFileSync(root + 'data/' + f, 'utf8').replace(/^(const|let) /gm, 'var '), c); return c; };
const all = { ...load('answers.js'), ...load('answers-meta.js') };
const A = Object.values(all).find((x) => Array.isArray(x) && x[0] && x[0].paragraphs), M = all.ANSWERS_META;
const by = new Map(A.map((e) => [e.id, e]));
const urls = new Map();
for (const f of fs.readdirSync(root + 'data').filter((x) => /\.js$/.test(x) && !/^answers/.test(x))) { const t = fs.readFileSync(root + 'data/' + f, 'utf8'); for (const m of t.matchAll(/https?:\/\/(?:www\.)?answersonlygodcangive\.com\/[^"\s)\\]*#[^"\s)\\]+/g)) urls.set(m[0], (urls.get(m[0]) || 0) + 1); }
console.log('addresses with a section', urls.size, 'exports', Object.keys(U).join(' '));
const pick = ['answersIdForUrl', U.answersIdForUrl]; globalThis.ANSWERS = A;
let n = 0, diff = 0, none = 0, noTopic = 0; const list = [];
for (const [u, c] of urls) { const got = pick[1](u); const id = got && (got.id || got.letterId || got); const e = by.get(typeof id === 'string' ? id : ''); if (!e) { noTopic++; if (noTopic < 6) list.push(['no topic', u, JSON.stringify(got)]); continue; } n++; const anchor = u.slice(u.indexOf('#') + 1); const w = S.answersAnchorPara(e, anchor, M[e.id]), wo = S.answersAnchorPara(e, anchor, null); if (w < 0) { none++; list.push(['no such section', u, c]); } else if (w !== wo) { diff++; list.push(['differs', u, w, wo, c]); } }
console.log(pick[0], { n, diff, none, noTopic }); for (const l of list.slice(0, 30)) console.log(JSON.stringify(l));
