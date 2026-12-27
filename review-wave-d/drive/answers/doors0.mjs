import { ANSWERS } from './data.mjs';
import { passageTextBefore } from '/home/user/app/app/src/main/assets/src/utils/answers-contents.js';
const doors = [], letters = new Map();
for (const e of ANSWERS) e.paragraphs.forEach((p, i) => { const m = /^~ \[From ["“”](.+?)["“”]\s*~\s*(.+?)\]$/.exec(String(p.text || '').trim()); if (m) { const ex = passageTextBefore(e.paragraphs, i); doors.push({ topic: e.id, pi: i, title: m[1], col: m[2], excerpt: ex }); const k = m[2] + '|' + m[1]; letters.set(k, (letters.get(k) || 0) + 1); } });
console.log(doors.length, 'doors', letters.size, 'letters'); const cols = {}; for (const k of letters.keys()) cols[k.split('|')[0]] = (cols[k.split('|')[0]] || 0) + 1; console.log(cols);
import fs from 'node:fs'; fs.writeFileSync('/tmp/claude-0/s/119878012434/scratchpad/drive/answers/doors.json', JSON.stringify(doors));
console.log(doors.filter((d) => d.excerpt.split(/\s+/).length < 6).map((d) => [d.topic, d.pi, d.title, d.excerpt]).slice(0, 20));
