/* the pages of every collection: is a preface ever named like one of its letters? do both copies' readers of a collection answer the same for every id? */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { two } from './load.mjs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/wt-lane/app/src/main/assets/';
globalThis.window = globalThis;
for (const f of ['dist/bundle-a-vot.js', 'dist/bundle-a-bible.js', 'src/data/bible-studies.js', 'src/data/answers.js']) vm.runInThisContext(readFileSync(S + f, 'utf8'));
const [B, L] = await two('data/scripture-resolution.js');
const [NB, NL] = await two('utils/nav-index.js'); const [TB, TL] = await two('utils/tabs.js'); const [CB, CL] = await two('utils/audio-player/catalog.js'); const [, CP] = await two('utils/collection-pages.js').catch(async () => { const { createRequire } = await import('node:module'); return [null, null]; });
let both = 0, pages = 0;
for (const c of L.COLLECTIONS) { const pre = L.colPreface(c), ls = L.colLetterArr(c) || []; pages += ls.length + (pre ? 1 : 0); if (pre && ls.some((l) => l && l.id === pre.id)) { both++; console.log('preface and letter share an id:', c.volKey, pre.id); } const seen = new Set(); for (const l of ls) { if (seen.has(l.id)) console.log('twice in', c.volKey, l.id); seen.add(l.id); } }
console.log('collections', L.COLLECTIONS.length, 'pages', pages, 'prefaces named as a letter', both);
const say = (f) => { try { return JSON.stringify(f()); } catch (e) { return 'E ' + e.message; } };
let n = 0, bad = 0; const same = (name, a, b) => { n++; const x = say(a), y = say(b); if (x !== y) { bad++; if (bad < 8) console.log(name, (x || '').slice(0, 200), '|', (y || '').slice(0, 200)); } };
for (const M of [B, L]) void M;
const set = (M) => { for (const k of ['COLLECTIONS', 'COL_BY_KEY', 'COL_BY_LETTER_SC', 'COL_BY_INDEX_SC', 'colPreface', 'colLetterArr']) globalThis[k] = M[k]; };
for (const c of L.COLLECTIONS) for (const p of [L.colPreface(c), ...(L.colLetterArr(c) || []), { id: 'nothing-like-it' }].filter(Boolean)) {
  const run = (M, f) => () => { set(M); return f(); };
  same('describeTab', run(B, () => TB.describeTab({ screen: c.letterScreen, letterId: p.id })), run(L, () => TL.describeTab({ screen: c.letterScreen, letterId: p.id })));
  for (const fn of Object.keys(NB)) if (typeof NB[fn] === 'function' && NB[fn].length <= 2 && /find|entry|letter|context/i.test(fn)) same(fn, run(B, () => NB[fn](p.id, 'letter')), run(L, () => NL[fn](p.id, 'letter')));
  if (CB._collectionItems) same('_collectionItems', run(B, () => (CB._collectionItems(c.volKey, p.id) || []).map((x) => x.id)), run(L, () => (CL._collectionItems(c.volKey, p.id) || []).map((x) => x.id)));
}
console.log('asked', n, 'different', bad, 'nav-index', Object.keys(NB).join(' '), '| tabs', Object.keys(TB).join(' '), '| catalog', Object.keys(CB).join(' ').slice(0, 300));
