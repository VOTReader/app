// The whole text of a copy: a selection's, a new mark's, an older mark's (number and all), with one copy of the note on the page and with two
import { reader, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'fix'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
await r.ctx.addInitScript(() => {
  window.__copied = [];
  const c = { writeText: (t) => { window.__copied.push(['text', t]); return Promise.resolve(); }, write: async (items) => { for (const it of items) for (const t of it.types) window.__copied.push([t, await (await it.getType(t)).text()]); }, readText: () => Promise.resolve('') };
  try { Object.defineProperty(navigator, 'clipboard', { value: c, configurable: true }); } catch (_e) { /* */ }
});
const got = async (w) => { await sleep(300); const c = await p.evaluate(() => window.__copied.splice(0)); note(w, c.filter((x) => x[0] === 'text' || x[0] === 'text/plain').map((x) => (x[1].length > 420 ? x[1].slice(0, 200) + ' [...] ' + x[1].slice(-200) : x[1]))); };
const tapMark = async (sel) => { const at = await p.evaluate((s) => { const e = document.querySelector('.pager-page.is-active ' + s + ' :is(.scripture-ref-text, .inline-note-cite) mark'); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getClientRects()[0]; return [b.x + b.width / 2, b.y + b.height / 2]; }, sel); if (!at) return note('no mark in ' + sel); await sleep(300); await p.touchscreen.tap(at[0], at[1]); await sleep(700); };
const END = 'study:matthew-16:panel-s0', AT = 'study:matthew-16:18-s0';
await r.go('?p=study:matthew-16:1', 1500);
await r.choose(END, 'The word "church" is a translation'); await r.press(/^Copy$/, { within: '[aria-label$="Text selection actions"]', soft: true }); await got('A selection of its first words');
await r.choose(END, ''); await r.press(/^Copy$/, { within: '[aria-label$="Text selection actions"]', soft: true }); await got('B selection of the whole note');
await r.choose(END, 'The word "church" is a translation'); await r.press(/^green highlight/, { within: '[aria-label$="Text selection actions"]' });
await tapMark('[data-hl-key="' + END + '"]'); await r.press(/^Copy$/, { within: '.ann-chip', soft: true }); await got('C a new mark, one copy of the note');
await r.tapEl('.pager-page.is-active #v-18 .verse-notes-mark', { into: 'center' }); await sleep(500);
await tapMark('[data-hl-key="' + END + '"]'); await r.press(/^Copy$/, { within: '.ann-chip', soft: true }); await got('D a new mark, two copies, from the end');
await tapMark('[data-hl-key="' + AT + '"]'); await r.press(/^Copy$/, { within: '.ann-chip', soft: true }); await got('E a new mark, two copies, from the verse');
note('older mark put in', await p.evaluate(([END, AT]) => {
  for (const g of Object.values(AnnotationStore.getAll ? AnnotationStore.getAll() : {})) void g;
  const el = document.querySelector('.pager-page.is-active [data-hl-key="' + END + '"]'), all = el.textContent, end = all.indexOf('translation') + 'translation'.length;
  AnnotationStore.clearKey ? AnnotationStore.clearKey(END) : 0;
  for (const k of [END]) AnnotationStore.add(k, { id: 'old-' + k, groupId: 'old1', kind: 'highlight', start: 0, end, color: 'blue', text: all.slice(0, end), created: Date.now() });
  return all.slice(0, end);
}, [END, AT]));
await sleep(700);
await tapMark('[data-hl-key="' + END + '"]'); await r.press(/^Copy$/, { within: '.ann-chip', soft: true }); await got('F an older mark, two copies, from the end');
note('errors', r.errors);
await done();
