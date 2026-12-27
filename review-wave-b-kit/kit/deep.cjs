// what each record became: phone, file, after (json files of lib.all)
const fs = require('fs'); const [P, F, A] = process.argv.slice(2, 5).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((x) => JSON.stringify(x) + ':' + canon(v[x])).join(',') + '}' : JSON.stringify(v);
const lists = { 'vot-journal': (x) => x.list, 'vot-bookmarks': (x) => x, 'vot-links': (x) => x, 'vot-notebooks': (x) => x.list, 'vot-journal-notebooks': (x) => x.list, 'vot-reading-plans': (x) => x };
for (const [s, get] of Object.entries(lists)) {
  const p = get(P[s] || { list: [] }) || [], f = get(F[s] || { list: [] }) || [], a = get(A[s] || { list: [] }) || [];
  const arr = (x) => Array.isArray(x) ? x : [];
  const by = new Map(arr(a).map((r) => [r.id, r]));
  for (const [side, l] of [['phone', arr(p)], ['file', arr(f)]]) for (const r of l) { const m = by.get(r.id); if (!m) console.log(s, side, r.id, 'NOT THERE', r.label || r.title || ''); else if (canon(m) !== canon(r)) { const d = Object.keys({ ...m, ...r }).filter((k) => canon(m[k]) !== canon(r[k])); console.log(s, side, r.id, 'differs in', d.join(','), d.includes('blocks') ? r.blocks.map((b, i) => canon(b) !== canon((m.blocks || [])[i]) ? b.type + ':' + JSON.stringify(b).slice(0, 110) + ' => ' + JSON.stringify((m.blocks || [])[i]).slice(0, 110) : '').filter(Boolean).join(' ; ') : ''); } }
  if (new Set(arr(a).map((r) => r.id)).size !== arr(a).length) console.log(s, 'DOUBLED ids');
}
for (const s of ['vot-notes', 'vot-annotations']) for (const [side, x] of [['phone', P[s] || {}], ['file', F[s] || {}]]) for (const k of Object.keys(x)) if (canon((A[s] || {})[k]) !== canon(x[k])) console.log(s, side, k, JSON.stringify(x[k]).slice(0, 160), '=>', JSON.stringify((A[s] || {})[k] || null).slice(0, 260));
for (const [side, x] of [['phone', P.__media], ['file', F.__media]]) for (const k of Object.keys(x)) if (A.__media[k] !== x[k]) console.log('media', side, k, x[k], '=>', A.__media[k]);
