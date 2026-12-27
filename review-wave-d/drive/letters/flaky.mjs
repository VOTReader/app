// does one tap on a study's reference always open its card in WebKit?
import { reader, check, note, done, sleep, st } from './kit.mjs';
const [engine = 'webkit', build = 'd', times = '6', path = '?p=letter:purity-ch1:0', w = '360', h = '740'] = process.argv.slice(2);
const OPEN = '.fn-ref, .inline-scrip-ref, .wtlb-cite, .scripture-ref, .inline-note-scripture';
for (let i = 0; i < +times; i++) {
  const r = await reader({ engine, build, w: +w, h: +h });
  await r.go(path, 1700);
  const at = await r.page.evaluate((OPEN) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const all = [...c.querySelectorAll(OPEN)]; const e = all[all.length - 1]; window.__e = e; window.__log = []; for (const t of ['click', 'touchstart', 'pointercancel', 'touchend']) document.addEventListener(t, (ev) => window.__log.push(Math.round(performance.now()) + ' ' + t + ' ' + (ev.target.className || ev.target.tagName) + ' ' + ev.isTrusted), true); new MutationObserver(() => { const k = document.querySelector('.note-card.open'); const s = k ? 'open' : 'shut'; if (window.__last !== s) { window.__last = s; window.__log.push(Math.round(performance.now()) + ' card ' + s); } }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    c.scrollTop += e.getClientRects()[0].bottom - (innerHeight - 24); const b = e.getClientRects()[0]; return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, OPEN);
  await sleep(500);
  const at2 = await r.page.evaluate(() => { const b = window.__e.getClientRects()[0]; return { x: b.left + b.width / 2, y: b.top + b.height / 2, top: Math.round(document.querySelector('.pager-page.is-active .screen-scroll').scrollTop) }; });
  await r.page.touchscreen.tap(at.x, at.y); await sleep(5000);
  const m = await r.page.evaluate(() => ({ open: !!document.querySelector('.note-card.open'), log: window.__log }));
  check(m.open, 'card open', { at: Math.round(at.y), at2: Math.round(at2.y), log: m.log });
  await r.close();
}
await done();
