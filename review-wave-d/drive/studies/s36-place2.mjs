// the reading place, read by a finger: reload, Home > Continue; then Next at the very end and Previous back; layouts turned at the place from the More menu
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = 'c'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const line = () => p.evaluate(() => { const pg = document.querySelector('.pager-page.is-active'), c = pg && pg.querySelector('.screen-scroll'); if (!c) return { doc: document.title }; const y0 = c.getBoundingClientRect().top + 110; const e = [...pg.querySelectorAll('[data-hl-key]')].filter((e) => e.getClientRects().length).find((e) => e.getBoundingClientRect().bottom > y0); return { doc: document.title.replace(' — VOTReader', '').slice(0, 40), top: Math.round(c.scrollTop), at: e && e.dataset.hlKey, y: e && Math.round(e.getBoundingClientRect().top) }; });
const swipe = async (n) => { for (let i = 0; i < n; i++) { await r.drag(195, 620, 195, 220, { ms: 160 }); await sleep(120); } await sleep(900); };
const url = { m: '?p=study:matthew-24:1', c: '?p=letter:more-than-a-man-ch3:0', p: '?p=letter:purity-ch2:0' }[which];
const name = { m: /Matthew 24/, c: /Lineage/, p: /Avoiding Sin/ }[which];
await r.go(url, 1500); await swipe(7); const c = await line(); note('read to', c);
await p.reload(); await r.up(); await sleep(1600); const d = await line(); check(d.at === c.at && Math.abs(d.y - c.y) < 40, 'a reload keeps the place', [c, d]);
await r.press(/^Home$/, { after: 1200 }); const got = await r.press(name, { soft: true, after: 1700 }); const e = await line(); check(got && e.at === c.at && Math.abs(e.y - c.y) < 40, 'Continue opens at the place', [got, e]);
if (which === 'm') for (const L of [/^In the text/, /^Off/, /^At the end/]) {
  const a = await line(); await r.press(/^More/, { after: 600 }); await r.press(/Study notes/, { after: 600 }); await r.press(L, { after: 800, within: '[role=dialog], .sheet' , soft: true }) || note('no choice', String(L), (await r.names()).slice(-12));
  await p.keyboard.press('Escape'); await sleep(400); await p.keyboard.press('Escape'); await sleep(700); const b = await line(); check(b.at === a.at && Math.abs(b.y - a.y) < 40, 'the line stays when notes go to ' + L, [a, b]);
}
// to the very end by the finger's hand, Next, and back
await p.evaluate(async () => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); for (let i = 0; i < 8; i++) { c.scrollTop = 1e7; await new Promise((q) => setTimeout(q, 80)); } }); await sleep(800);
await r.press(/^Next/, { within: '.pager-page.is-active', after: 1500 }); const n = await line(); check(n.top === 0, 'Next opens at its top', n);
await r.press(/^Back/, { after: 1200, soft: true }); note('Back', await line());
note('errors', r.errors.filter((x) => !/404/.test(x)));
await done();
