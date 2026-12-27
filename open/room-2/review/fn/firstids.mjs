import { readFileSync } from 'node:fs'; import vm from 'node:vm'; import { two } from './load.mjs';
const A = '/tmp/claude-0/s/624242455109/scratchpad/wt-lane/app/src/main/assets/'; globalThis.window = globalThis;
for (const f of ['dist/bundle-a-vot.js', 'dist/bundle-a-bible.js', 'src/data/bible-studies.js', 'src/data/answers.js']) vm.runInThisContext(readFileSync(A + f, 'utf8'));
const [, L] = await two('data/scripture-resolution.js');
for (const c of L.COLLECTIONS) { const l = L.colLetterArr(c); console.log(c.volKey, c.letterScreen, c.indexScreen, 'preface', (L.colPreface(c) || {}).id, 'first', l.slice(0, 2).map((x) => x.id).join(' ')); }
console.log('studies', (Array.isArray(BIBLE_STUDIES) ? BIBLE_STUDIES : Object.values(BIBLE_STUDIES)).slice(0, 4).map((s) => (s.id || s.slug) + ':' + (s.chapters || []).slice(0, 2).map((x) => x.id)).join(' | '));
