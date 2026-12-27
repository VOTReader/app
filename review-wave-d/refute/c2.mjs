// every keyed block of Matthew's study chapters that holds a note's number: does the number stand at its very beginning?
import { reader, note, done, sleep } from './kit.mjs';
const [, , build = 'fix', from = '1', to = '28'] = process.argv;
const NUM = '.scripture-ref-tag, .inline-note-tag, .vot-note-ref, .inline-vot-ref';
for (const extra of [{}, { studyNotesInText: true, inlineNotes: true, notesInline: true, studyNotes: 'text' }]) {
  const r = await reader({ build, settings: extra });
  let blocks = 0, odd = [], many = 0, layouts = {};
  for (let c = +from; c <= +to; c++) {
    await r.go(`?p=study:matthew-${c}:1`, 700);
    const s = await r.page.evaluate((NUM) => { const out = []; const lay = {}; for (const b of document.querySelectorAll('.pager-page.is-active [data-hl-key]')) { const ns = [...b.querySelectorAll(NUM)]; if (!ns.length) continue; const n = ns[0]; const rg = document.createRange(); rg.setStart(b, 0); rg.setEndBefore(n); const before = rg.toString(); lay[b.className.split(' ')[0]] = (lay[b.className.split(' ')[0]] || 0) + 1; out.push([b.getAttribute('data-hl-key'), ns.length, before.length, n.className, n.textContent, b.textContent.slice(0, 60)]); } return { out, lay }; }, NUM);
    for (const x of s.out) { blocks++; if (x[2] > 0) odd.push(x); if (x[1] > 1) many++; }
    for (const [k, v] of Object.entries(s.lay)) layouts[k] = (layouts[k] || 0) + v;
  }
  note(JSON.stringify(extra), 'blocks with a number', blocks, 'number not at the beginning', odd.length, 'more than one number', many, JSON.stringify(layouts)); for (const o of odd.slice(0, 5)) note(JSON.stringify(o));
  await r.close();
}
await done();
