import { readFileSync } from 'node:fs';
const A = '/home/user/app/app/src/main/assets/src/data/';
const S = new Function(readFileSync(A + 'bible-studies.js', 'utf8') + ';return BIBLE_STUDIES')();
for (const s of S) console.log(s.id, 'singlePage', s.singlePage, 'moved', JSON.stringify(s.moved).slice(0, 120));
const c = S[0].chapters.find((x) => x.id === 'more-than-a-man-ch2');
console.log(JSON.stringify(c, null, 1).slice(0, 5000));
const kinds = {}; for (const s of S) for (const ch of s.chapters) for (const b of [...(ch.sectionIntro || []), ...ch.blocks]) { const k = s.id + ' ' + (b.type || b.kind || Object.keys(b).join('+')); kinds[k] = (kinds[k] || 0) + 1; }
console.log(kinds);
