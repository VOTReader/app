import { readFileSync } from 'node:fs';
const A = '/home/user/app/app/src/main/assets/src/data/';
const S = new Function(readFileSync(A + 'bible-studies.js', 'utf8') + ';return BIBLE_STUDIES')();
for (const s of S) {
  console.log('\n' + s.id, '|', s.title, '|', Object.keys(s).join(','));
  for (const c of s.chapters || []) console.log('   ', c.id, '|', c.title, '|', Object.keys(c).filter((k) => !['id', 'title'].includes(k)).map((k) => Array.isArray(c[k]) ? k + '[' + c[k].length + ']' : typeof c[k] === 'object' && c[k] ? k + '{' + Object.keys(c[k]).length + '}' : k).join(' '));
}
