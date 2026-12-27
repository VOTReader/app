import { ANSWERS, META } from './data.mjs';
const [id, a = '0', b = '20', cut = '110'] = process.argv.slice(2);
const e = ANSWERS.find((x) => x.id === id);
e.paragraphs.slice(+a, +b).forEach((p, i) => console.log(+a + i, p.id ?? '', p.align || '', JSON.stringify(p.text).slice(0, +cut), p.text.length));
console.log(JSON.stringify((META[id].sections || []).map((s) => [s.at, s.level, s.title, s.synthetic ? 'syn' : ''])));
