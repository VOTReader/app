// does the page move when a cite's sheet opens and closes?
import { reader, check, note, done, sleep, open, settle } from './kit.mjs';
const [engine, build, w, scale, T, n = '0', ...rest] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale }); await open(r, T, 1, 2500); await settle(r);
await r.page.evaluate(() => { window.__t = []; const o = Element.prototype.scrollTo; const t0 = performance.now(); let last = null; const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); Element.prototype.scrollTo = function () { window.__t.push(['scrollTo', Math.round(performance.now() - t0), JSON.stringify([...arguments]), new Error().stack.split('\n').slice(2, 6).map((s) => s.trim().slice(0, 80)).join(' < ')]); return o.apply(this, arguments); }; const f = () => { const y = Math.round(c.scrollTop); if (y !== last) { window.__t.push([Math.round(performance.now() - t0), y]); last = y; } requestAnimationFrame(f); }; f(); });
for (const k of [+n, +n + 1, +n]) {
  const el = r.page.locator('.pager-page.is-active .ans-topic [data-ans=cite], .ans-topic [data-ans=cite]').nth(k); await el.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(900);
  const y0 = await r.top(); const b = await el.evaluate((e) => { const x = e.getClientRects()[0]; return { x: x.left + Math.min(x.width / 2, 60), y: x.top + x.height / 2, t: e.textContent }; });
  await r.page.evaluate(() => { window.__t.length = 0; }); await r.page.touchscreen.tap(b.x, b.y); await r.page.waitForFunction(() => [...document.querySelectorAll('[role=dialog]')].some((x) => x.getClientRects().length), null, { timeout: 7000 }); await sleep(900); const y1 = await r.top();
  await r.shot('answers-cite-' + k); await r.page.keyboard.press('Escape'); await sleep(1200); const y2 = await r.top(); check(Math.abs(y2 - y0) <= 2, build + ' cite ' + k + ' ' + b.t, JSON.stringify({ tapAt: Math.round(b.y), y0, open: y1, closed: y2 })); note('   ', JSON.stringify(await r.page.evaluate(() => window.__t.slice(0, 14))));
}
await done();
