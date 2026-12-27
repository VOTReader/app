import { readFileSync } from 'node:fs';
const A = '/home/user/app/app/src/main/assets/src/data/';
const S = new Function(readFileSync(A + 'bible-studies.js', 'utf8') + ';return BIBLE_STUDIES')();
const c = S[0].chapters.find((x) => x.id === (process.argv[2] || 'more-than-a-man-ch3'));
const t = (b) => (b.segments || []).map((s) => s.v || s.label || '').join('').slice(0, 160);
c.blocks.forEach((g, i) => { if (g.type !== 'prophecy-group') return console.log(i, g.type, t(g)); console.log(i, 'GROUP', g.label, '| intro', (g.intro || []).length, '| ot', g.ot && g.ot.label, '| nt', g.nt && g.nt.label, '| vot', g.vot && g.vot.label); for (const k of ['ot', 'nt', 'vot']) (g[k] && g[k].blocks || []).forEach((b, j) => console.log('     ', k, j, t(b))); });
