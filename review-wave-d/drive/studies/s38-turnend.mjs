// the layout turned where the verses end and the notes begin, and among the notes at the end
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', ch = '24', tops = '6600,7081,7600,9000'] = process.argv.slice(2);
const line = (p) => p.evaluate(() => { const pg = document.querySelector('.pager-page.is-active'), c = pg && pg.querySelector('.screen-scroll'); if (!c) return { doc: document.title }; const y0 = c.getBoundingClientRect().top + 60; const all = [...pg.querySelectorAll('[data-hl-key], .fold-row, .ui-row, h2, h3')].filter((e) => e.getClientRects().length && !e.closest('[aria-hidden=true]')); const e = all.find((e) => e.getBoundingClientRect().bottom > y0); return { top: Math.round(c.scrollTop), of: c.scrollHeight, at: e && (e.dataset.hlKey || (e.className + ':' + e.textContent.trim().slice(0, 30))), y: e && Math.round(e.getBoundingClientRect().top) }; });
for (const t of tops.split(',').map(Number)) {
  const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
  await r.go('?p=study:matthew-' + ch + ':1', 1500);
  await r.scroll(t - 60); await sleep(200); if (engine === 'chromium') await r.drag(195, 500, 195, 440, { ms: 300, hold: 150 }); await sleep(900);
  const a = await line(p); await r.shot('studies-38-a-' + t);
  await r.press(/^More/, { after: 700 }); await r.press(/Study notes/, { after: 700 }); await r.press(/^In the text/, { after: 900, within: '.select-sheet, .select-sheet-backdrop, [role=dialog]' });
  for (let k = 0; k < 2; k++) if (await p.evaluate(() => [...document.querySelectorAll('[role=dialog], .select-sheet-backdrop.open')].some((e) => e.getClientRects().length && !e.closest('[inert]')))) { await p.keyboard.press('Escape'); await sleep(500); }
  const b = await line(p); await r.shot('studies-38-b-' + t); note(t, a, '->', b);
  await r.close();
}
await done();
