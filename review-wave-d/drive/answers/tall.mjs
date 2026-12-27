import { ANSWERS } from './data.mjs';
const all = []; for (const e of ANSWERS) e.paragraphs.forEach((p, i) => all.push([p.text.length, e.id, i])); all.sort((a, b) => b[0] - a[0]); console.log(all.slice(0, 12).map((x) => x.join(' ')).join('\n')); console.log(all.filter((x) => x[1] === 'the-messiah').slice(0, 5).join(' ; '));
