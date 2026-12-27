// a double tap on Next (the row under the last line, the card at the foot): where does the second tap go?
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', kind = 'row', W = '390'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: 780 });
const path = kind === 'bible' ? '?p=bible:john:3:1' : '?p=letter:three-aspects:0'; const css = kind === 'row' ? '.pager-page.is-active .read-on-btn' : '.pager-page.is-active .bottom-nav-card.next';
const hear = () => r.page.evaluate(() => { if (window.__h) return; window.__h = 1; window.__clicks = []; document.addEventListener('click', (e) => { const t = e.target, b = t.closest('button,a,[role=button]'); window.__clicks.push(b ? '[' + (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 34) + ']' : 'words'); }, true); });
for (const gap of [120, 250, 400]) for (const y of [330, 450, 570, 690]) {
  await r.go(path, 1300); const home = await r.page.title(); await hear();
  const at = await r.page.evaluate(({ css, y }) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = document.querySelector(css); if (!e) return null; c.scrollTop = 1e6; c.scrollTop += e.getBoundingClientRect().top - y; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, { css, y }); await sleep(500);
  if (!at) { note('no such button'); break; }
  const t0 = Date.now(); await r.page.touchscreen.tap(at.x, at.y); await sleep(Math.max(0, gap - (Date.now() - t0))); await r.page.touchscreen.tap(at.x, at.y); await sleep(1600);
  const s = await r.page.evaluate(() => ({ t: document.title.replace(' — VOTReader', ''), clicks: window.__clicks, playing: typeof AudioPlayer !== 'undefined' && AudioPlayer.getState ? (AudioPlayer.getState() || {}).status : null, dialogs: [...document.querySelectorAll('[role=dialog]')].filter((d) => d.getClientRects().length).map((d) => d.getAttribute('aria-label')) , top: Math.round((document.querySelector('.pager-page.is-active .screen-scroll') || { scrollTop: -1 }).scrollTop) }));
  note(`${kind} gap ${gap} y ${Math.round(at.y)}`, s.t.slice(0, 50), '|', s.clicks.join(' -> '), '| dialogs', s.dialogs, '| playing', s.playing, '| top', s.top);
}
await done();
