// links that name words of a letter: do the words stand on show?
import { reader, check, note, done, sleep, open, settle } from './kit.mjs';
const [engine, build, w, scale] = process.argv.slice(2);
const L = [['regarding-sacred-names', 30, 'Yet understand this'], ['false-doctrines-within-the-churches-of-men-regarding', 40, 'For the whole'], ['false-doctrines-within-the-churches-of-men-regarding', 61, 'For The Son of Man did indeed sleep'], ['false-doctrines-within-the-churches-of-men-regarding', 124, 'Demand nothing of'], ['false-doctrines-within-the-churches-of-men-regarding', 124, 'A gift demanded']];
const r = await reader({ engine, build, w: +w, scale: +scale });
let was = '';
for (const [T, p, words] of L) {
  if (was !== T) { await open(r, T, 1, 900); was = T; }
  const n = words.startsWith('A gift') ? 1 : 0;
  const el = r.page.locator('.ans-topic [data-ans=link][data-p="' + p + '"]').nth(p === 40 || p === 61 ? 0 : n); const cnt = await r.page.locator('.ans-topic [data-ans=link][data-p="' + p + '"]').count();
  await el.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(300); const y0 = await r.top(); const b = await el.evaluate((e) => { const x = e.getClientRects()[0]; return { x: x.left + Math.min(x.width / 2, 60), y: x.top + x.height / 2, t: e.textContent }; }); await r.page.touchscreen.tap(b.x, b.y);
  await r.page.waitForFunction(() => !document.querySelector('.pager-page.is-active .ans-topic') && document.querySelector('.letter-body p'), null, { timeout: 8000 }).catch(() => {}); await sleep(1500);
  const f = await r.page.evaluate((words) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const tw = document.createTreeWalker(c, 4); let flat = '', map = []; for (let n; (n = tw.nextNode());) { if (n.parentElement.closest('.fn-ref')) continue; for (let i = 0; i < n.data.length; i++) { flat += n.data[i]; map.push([n, i]); } } const ys = []; for (let i = flat.indexOf(words); i >= 0; i = flat.indexOf(words, i + 1)) { const R = document.createRange(); R.setStart(map[i][0], map[i][1]); R.setEnd(map[i][0], map[i][1] + 1); ys.push(Math.round(R.getBoundingClientRect().top)); } const m = c.querySelector('.mini-title'); return { ys, band: m ? Math.round(m.getBoundingClientRect().bottom) : 0, top: Math.round(c.scrollTop), title: (c.querySelector('h1') || {}).innerText }; }, words);
  check(f.ys.some((y) => y > f.band && y < 740), build, JSON.stringify([p, cnt, b.t, words, f])); await r.page.goBack(); await sleep(1300); note('  back', (await r.top()) - y0);
}
await done();
