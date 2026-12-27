// "Scriptures it quotes": where the row stands (verse-cites.js) against what the web opens (the graph), for every page there is
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { g, pm } from './model.mjs';
const A = '/home/user/app/app/src/main/assets/src/';
globalThis.window = globalThis;
globalThis.VERSE_CITES = runInNewContext(readFileSync(A + 'data/verse-cites.js', 'utf8') + ';(typeof VERSE_CITES!=="undefined"?VERSE_CITES:window.VERSE_CITES)', { window: globalThis });
const { onTheWeb, citesGraph } = await import(A + 'utils/scripture-web/verse-cites.js');
const cg = citesGraph(globalThis.VERSE_CITES);
const keys = Object.keys(cg.rank);
const inWeb = new Set(g.votEdges.map((e) => e.key));
console.log('file has', keys.length, 'pages; web has', inWeb.size, '; mirrors', Object.keys(g.mirrors).length, Object.entries(g.mirrors).slice(0, 3));
console.log('in the file, not in the web:', keys.filter((k) => !inWeb.has(k)), ' in the web, not in the file:', [...inWeb].filter((k) => !keys.includes(k)).slice(0, 5));
const by = {}; for (const k of keys) { const c = k.split('/')[0].split(':')[0]; by[c] = (by[c] || 0) + 1; } console.log(by);
// a mirror's own key: does the row stand, and what would the web say?
for (const [m, o] of Object.entries(g.mirrors)) { const a = onTheWeb(m), b = pm.letterPassages(g, m).length, c = onTheWeb(o), d = pm.letterPassages(g, o).length; if (a !== (b > 0)) console.log('MIRROR differs', m, '→', o, 'row', a, 'web', b, '| the original: row', c, 'web', d); }
const few = keys.map((k) => [k, pm.letterPassages(g, k).length]).sort((x, y) => x[1] - y[1]); console.log('least', few.slice(0, 4), 'most', few.slice(-3));
console.log('--- the mirrors');
for (const [m, o] of Object.entries(g.mirrors)) console.log(m.padEnd(50), '→', o.padEnd(44), 'own row', onTheWeb(m), pm.letterPassages(g, m).length, '| original', onTheWeb(o), pm.letterPassages(g, o).length);
