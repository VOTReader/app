import { reader, note, done, sleep } from '../lib.mjs';
const [engine, build, path = '?p=bible:revelation:22:1'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true } });
await r.go(path, 1500); await r.page.waitForFunction(() => !document.getElementById('opening'), null, { timeout: 30000 }).catch(() => {}); await sleep(600);
for (let i = 0; i < 4; i++) {
  await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); c.scrollTop = c.scrollHeight; });
  await sleep(500);
  note(i, await r.page.evaluate(() => [...document.querySelectorAll('.reading-end, .mark-read-btn')].map((e) => [e.className.slice(0, 40), e.textContent.trim().slice(0, 60), 'inert', !!e.closest('[inert]'), 'active', !!e.closest('.pager-page.is-active'), Math.round(e.getBoundingClientRect().top)])), await r.top());
}
await r.shot('c22'); await done();
