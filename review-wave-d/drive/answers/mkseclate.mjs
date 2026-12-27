import fs from 'node:fs'; import vm from 'node:vm';
const root = process.argv[2] + '/app/src/main/assets/src/';
const S = await import(root + 'utils/answers-sections.js'); const U = await import(root + 'utils/answers-links.js');
const load = (f) => { const c = { window: {} }; vm.createContext(c); vm.runInContext(fs.readFileSync(root + 'data/' + f, 'utf8').replace(/^(const|let) /gm, 'var '), c); return c; };
const all = { ...load('answers.js'), ...load('answers-meta.js') }; const A = Object.values(all).find((x) => Array.isArray(x) && x[0] && x[0].paragraphs), M = all.ANSWERS_META; globalThis.ANSWERS = A; const by = new Map(A.map((e) => [e.id, e]));
const out = [], seen = new Set();
for (const f of ['volume-one.js', 'volume-two.js', 'volume-three.js', 'volume-four.js', 'volume-five.js', 'volume-seven.js']) { const L = Object.values(load(f)).find((x) => Array.isArray(x) && x[0] && x[0].id); if (!L) continue; for (const l of L) for (const t of l.relatedTopics || []) { if (!/#/.test(t.url || '')) continue; const got = U.answersIdForUrl(t.url); const id = got && (got.id || got.letterId || got); const e = by.get(id); if (!e) continue; const at = S.answersAnchorPara(e, t.url.slice(t.url.indexOf('#') + 1), M[id]); if (at < 0 || seen.has(id + at)) continue; seen.add(id + at); out.push({ letter: l.id, label: t.label, topic: id, at, of: e.paragraphs.length }); } }
const { wtlbHlKey, paraKey } = await import(root + 'utils/hl-keys.js').catch(() => ({}));
for (const o of out) { const p = by.get(o.topic).paragraphs[o.at]; o.key = 'wtlb:' + o.topic + ':' + (p && p.id != null ? p.id : o.at); }
console.log(out.length, 'sections'); out.sort((a, b) => a.at - b.at); console.log(out.map((o) => o.letter + ' > ' + o.topic + ':' + o.at + '/' + o.of + ' ' + o.key).join('\n'));
fs.writeFileSync(process.argv[3], JSON.stringify(process.argv[4] ? process.argv[4].split(',').map((i) => out[+i]) : out));
