// cites.mjs ROOT : opens a few chapters at a verse and says after how long the row "... that quote ..." stands at the chapter's end, and whether its sheet opens
import { open, sleep } from './kit.mjs';
const a = await open(process.argv[2]);
for (const ed of ['a','b','c']) for (const [p, verse] of [['bible:1corinthians:14:1', 1], ['bible:1corinthians:14:20', 20], ['bible:1corinthians:13:4', 4]]) {
  await a.ev((ed) => { const s = window.StateStore && StateStore.get ? StateStore.get() : null; if (s && s.settings) { s.settings.translation = ed; } }, ed).catch(() => {});
  await a.page.goto(a.url + '?p=' + encodeURIComponent(p), { waitUntil: 'load' });
  const t0 = Date.now(); let came = null, info = null;
  while (Date.now() - t0 < 12000) {
    info = await a.ev(() => { const live = document.querySelector('.pager-page.is-active') || document; const box = live.querySelector('.chapter-letters'); const sc = live.querySelector('.screen-scroll');
      return { box: !!box, row: box && box.innerText.replace(/\s+/g, ' '), title: (document.querySelector('.pager-page.is-active h1, .mini-title') || {}).innerText, away: box && sc ? Math.round((box.getBoundingClientRect().top - sc.getBoundingClientRect().bottom) / sc.clientHeight * 100) + '%' : null, cites: !!window.VERSE_CITES }; });
    if (info.row) { came = Date.now() - t0; break; } await sleep(100);
  }
  if (!came) { await a.ev(() => { const live = document.querySelector('.pager-page.is-active') || document; const sc = live.querySelector('.screen-scroll'); if (sc) sc.scrollTop = sc.scrollHeight; }); await sleep(2500);
    info.afterEnd = await a.ev(() => { const live = document.querySelector('.pager-page.is-active') || document; const b = live.querySelector('.chapter-letters'); return b && b.innerText.replace(/\s+/g, ' '); }); }
  console.log(ed, p, 'came after', came, JSON.stringify(info));
}
console.log('errors', JSON.stringify(a.errors)); await a.close(); process.exit(0);
