import { open, sleep } from './kit.mjs';
const a = await open(process.argv[2]);
await a.ev(() => { const cols = ['yellow', 'green', 'pink', 'red', 'orange', 'blue']; cols.forEach((color, i) => AnnotationStore.add('letter:the-seventh-day:0', { id: 'z' + i, groupId: 'z' + i, kind: 'highlight', color, start: 10 * i, end: 10 * i + 5, text: color + ' words', colId: 'two' })); });
await a.tab('Yours'); await a.tap('^highlights');
const out = [];
for (let n = 0; n < 12; n++) {
  await a.ev(() => { const b = document.querySelector('.screen-scroll .ui-row-menu, .screen-scroll [aria-label^="More" i], .screen-scroll [aria-label*="option" i]'); b.click(); });
  const line = [];
  for (const t of [60, 120, 250, 500, 900]) { await sleep(t); line.push(await a.ev(() => { const s = [...document.querySelectorAll('[role="dialog"], .ui-sheet, .ann-sheet')].pop(); if (!s) return 'none'; const r = s.getBoundingClientRect(), c = getComputedStyle(s); return `${s.className.split(' ')[0]} top ${Math.round(r.top)} h ${Math.round(r.height)} op ${c.opacity} an ${s.getAnimations({ subtree: true }).filter((x) => x.playState === 'running').length}`; })); }
  out.push(line.join('  |  '));
  await a.page.keyboard.press('Escape'); await sleep(500);
}
console.log([...new Set(out)].join('\n')); console.log('errors', a.errors.length, a.errors.slice(0, 3));
await a.page.screenshot({ path: process.argv[3] }); await a.close();
