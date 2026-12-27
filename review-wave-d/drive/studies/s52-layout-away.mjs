// read Matthew 24 to a verse in one layout; change the layout in another chapter; come back: which verse stands on the line
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', way = 'previous'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
const line = () => p.evaluate(() => { const pg = document.querySelector('.pager-page.is-active'), c = pg && pg.querySelector('.screen-scroll'); if (!c) return { doc: document.title }; const y0 = c.getBoundingClientRect().top + 110; const e = [...pg.querySelectorAll('[data-hl-key]')].filter((e) => e.getClientRects().length && /:\d+$/.test(e.dataset.hlKey)).find((e) => e.getBoundingClientRect().bottom > y0); return { doc: document.title.replace(' — VOTReader', ''), top: Math.round(c.scrollTop), of: c.scrollHeight, at: e && e.dataset.hlKey.split(':').pop(), y: e && Math.round(e.getBoundingClientRect().top) }; });
await r.go('?p=study:matthew-24:1', 1500); await r.layout(/In the text/); await sleep(700);
await r.scroll(28000); await sleep(200); if (engine === 'chromium') await r.drag(195, 500, 195, 400, { ms: 300, hold: 150 }); await sleep(1200);
const a = await line(); note('reading', a);
if (way === 'swipe') {   // the next chapter by a swipe, its layout changed there, back by a swipe
  await r.drag(340, 300, 40, 305, { ms: 180 }); await sleep(1600); note('turned', await line());
  await r.layout(/At the end/); await sleep(900); await r.drag(40, 300, 340, 305, { ms: 180 }); await sleep(1800);
} else {                 // Home, another chapter by address in the same tab, the layout changed there, back by Home > Continue is that chapter; so by Contents
  await r.press(/^Home$/, { after: 900 }); await p.evaluate(() => 0); await r.press(/^Continue reading/, { after: 1500 }); note('continue, same layout', await line());
  await r.press(/^More/, { after: 700 }); await r.press(/Study notes/, { after: 700 }); await r.press(/^At the end/, { after: 900, within: '.select-sheet, .select-sheet-backdrop, [role=dialog]' }); await sleep(600);
}
note('back', way, await line()); await r.shot('studies-52-' + way);
await p.reload(); await r.up(); await sleep(1600); note('reload', await line());
await done();
