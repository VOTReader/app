// the notes' layout turned in the middle of a chapter from the More menu: does the line he reads stay
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', ch = '24', at = '3900', w = '390'] = process.argv.slice(2);
const r = await reader({ engine, build, w: Number(w), h: 780 });
const p = r.page;
const line = () => p.evaluate(() => { const pg = document.querySelector('.pager-page.is-active'), c = pg && pg.querySelector('.screen-scroll'); if (!c) return { doc: document.title }; const y0 = c.getBoundingClientRect().top + 110; const e = [...pg.querySelectorAll('[data-hl-key]')].filter((e) => e.getClientRects().length && /:\d+$/.test(e.dataset.hlKey)).find((e) => e.getBoundingClientRect().bottom > y0); return { doc: document.title.replace(' — VOTReader', '').slice(0, 40), top: Math.round(c.scrollTop), at: e && e.dataset.hlKey, y: e && Math.round(e.getBoundingClientRect().top) }; });
await r.go('?p=study:matthew-' + ch + ':1', 1500);
if (engine === 'chromium') { for (let i = 0; i < 7; i++) { await r.drag(195, 620, 195, 220, { ms: 160 }); await sleep(120); } await sleep(900); } else { await r.scroll(Number(at)); await sleep(1200); }
note('read to', await line());
for (const L of [/^In the text/, /^Off/, /^In the text/, /^At the end/]) {
  const a = await line(); await r.press(/^More/, { after: 700 }); await r.press(/Study notes/, { after: 700, soft: true });
  const g = await r.press(L, { after: 900, soft: true, within: '.sheet, [role=dialog], .more-menu, .vot-menu' }) || await r.press(L, { after: 900, soft: true });
  if (!g) note('no choice', String(L), (await r.names()).slice(-14));
  await r.shot('studies-37-' + String(L).replace(/\W/g, ''));
  for (let i = 0; i < 3 && await p.evaluate(() => !!document.querySelector('.sheet, [role=dialog]:not([inert])') && !document.querySelector('.pager-page.is-active .screen-scroll')?.closest('[inert]') === false); i++) { await p.keyboard.press('Escape'); await sleep(500); }
  const b = await line(); check(b.at === a.at && Math.abs(b.y - a.y) < 40, 'the line stays when notes go to ' + L, [a, b]);
}
await r.shot('studies-37-z');
await done();
