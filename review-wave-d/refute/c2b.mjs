import { reader, note, done, sleep } from './kit.mjs';
const [, , build = 'fix'] = process.argv;
const NUM = '.scripture-ref-tag, .inline-note-tag, .vot-note-ref, .inline-vot-ref';
const r = await reader({ build, w: 1280, h: 900, touch: false });
await r.go('?p=study:matthew-5:1', 1200);
note(await r.press(/^In the text/, { soft: true, wait: 1500, after: 900 }));
let blocks = 0, odd = [], lay = {}, long = 0;
for (let c = 1; c <= 28; c++) {
  await r.go(`?p=study:matthew-${c}:1`, 500);
  const s = await r.page.evaluate((NUM) => { const out = []; for (const b of document.querySelectorAll('.pager-page.is-active [data-hl-key]')) { const ns = [...b.querySelectorAll(NUM)]; if (!ns.length) continue; const rg = document.createRange(); rg.setStart(b, 0); rg.setEndBefore(ns[0]); out.push([b.getAttribute('data-hl-key'), ns.length, rg.toString().length, b.className, ns[0].textContent, b.textContent.slice(0, 60)]); } return out; }, NUM);
  for (const x of s) { blocks++; const k = x[3].split(' ')[0]; lay[k] = (lay[k] || 0) + 1; if (x[2] > 0 || x[1] > 1) odd.push(x); }
}
note('In the text: blocks', blocks, JSON.stringify(lay), 'odd', odd.length, JSON.stringify(odd.slice(0, 4)));
await done();
