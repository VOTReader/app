// 1280 wide with a mouse: Matthew 16 in each layout, a mark on the note at the verse and at the end, the chip beside the copy clicked
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', theme = 'light'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 1280, h: 800, theme }); const p = r.page;
await r.go('?p=study:matthew-16:18', 2000);
await r.shot('studies-41-end');
// open the verse's own notes too, so two copies stand on the page
await p.evaluate(() => { const v = document.querySelector('.pager-page.is-active [data-hl-key="study:matthew-16:18"]'); v.scrollIntoView({ block: 'center' }); }); await sleep(400);
const sign = await p.evaluate(() => { const y = document.querySelector('.pager-page.is-active [data-hl-key="study:matthew-16:18"]').getBoundingClientRect(); const all = [...document.querySelectorAll('.pager-page.is-active .verse-notes-mark')].map((e) => [e, e.getBoundingClientRect()]); const m = all.find(([, b]) => b.top >= y.top - 4 && b.top <= y.bottom + 4); return m ? [m[1].left + m[1].width / 2, m[1].top + m[1].height / 2, m[0].getAttribute('aria-label') || m[0].textContent] : null; }); note('sign', sign); await p.mouse.click(sign[0], sign[1]); await sleep(900);
const copies = () => p.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-hl-key^="study:matthew-16:"]')].filter((e) => /panel-s0|18-s0/.test(e.dataset.hlKey) && e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return [e.dataset.hlKey, e.dataset.hlAlso || '', Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }));
note('copies', await copies());
await r.shot('studies-41-both');
// choose words of the copy at the verse with the mouse, a yellow mark
const pick = async (key) => { const at = await p.evaluate((key) => { const e = [...document.querySelectorAll('.pager-page.is-active [data-hl-key="' + key + '"]')].find((x) => x.getClientRects().length); e.scrollIntoView({ block: 'center' }); const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let t; while ((t = tw.nextNode()) && t.data.trim().length < 20); const g = document.createRange(); g.setStart(t, 0); g.setEnd(t, 14); const b = g.getBoundingClientRect(); return [b.left + 1, b.top + b.height / 2, b.right - 1]; }, key); await sleep(400); return at; };
const a = await pick('study:matthew-16:18-s0');
await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move((a[0] + a[2]) / 2, a[1], { steps: 5 }); await p.mouse.move(a[2], a[1], { steps: 5 }); await p.mouse.up(); await sleep(900);
await r.shot('studies-41-bar'); note('toolbar', (await r.names()).filter((n) => /highlight|Note|Copy|Share|Link/.test(n)).slice(0, 12));
await r.press(/yellow highlight/i, { after: 900 });
const marks = () => p.evaluate(() => [...document.querySelectorAll('.pager-page.is-active mark[data-group-id]')].map((m) => { const b = m.getBoundingClientRect(); return [m.closest('[data-hl-key]').dataset.hlKey, m.textContent.slice(0, 20), Math.round(b.left), Math.round(b.top)]; }));
note('marks', await marks());
for (const key of ['study:matthew-16:18-s0', 'study:matthew-16:panel-s0']) {
  const m = await p.evaluate((key) => { const m = [...document.querySelectorAll('.pager-page.is-active mark[data-group-id]')].find((m) => m.closest('[data-hl-key]').dataset.hlKey === key); if (!m) return null; m.scrollIntoView({ block: 'center' }); const b = m.getClientRects()[0]; return [b.left + 8, b.top + b.height / 2]; }, key); if (!m) { note('no mark on', key); continue; }
  await sleep(500); const m2 = await p.evaluate((key) => { const m = [...document.querySelectorAll('.pager-page.is-active mark[data-group-id]')].find((m) => m.closest('[data-hl-key]').dataset.hlKey === key); const b = m.getClientRects()[0]; return [b.left + 8, b.top + b.height / 2]; }, key);
  await p.mouse.click(m2[0], m2[1]); await sleep(700);
  const chip = await p.evaluate(() => { const c = document.querySelector('.ann-chip'); if (!c) return null; const b = c.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; });
  note(key, 'clicked at', m2.map(Math.round), 'chip', chip); check(chip && Math.abs(chip[1] + chip[3] / 2 - m2[1]) < 140, 'the chip stands beside the copy clicked');
  await r.shot('studies-41-chip-' + key.split(':').pop()); await p.keyboard.press('Escape'); await sleep(500);
}
await r.go('?p=study:matthew-16:18', 1200); await r.layout(/In the text/); await sleep(800); await r.shot('studies-41-text');
note('errors', r.errors.filter((x) => !/404/.test(x)));
await done();
