// Next / Previous topic at a topic's foot, then Back; with sections folded or not
import { reader, check, note, done, sleep, open, settle, setFold, folds } from './kit.mjs';
const [engine, build, fold = '1', T = 'regarding-the-holidays-of-men', w = '390', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale }); if (+fold) await setFold(r, T, [0, 3]); await open(r, T, 1, 1500); await settle(r);
const T0 = await folds(r, T); note(JSON.stringify(T0));
const foot = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); return [...c.querySelectorAll('button,a')].filter((e) => !e.closest('[hidden]') && /topic|next|previous|related/i.test((e.getAttribute('aria-label') || '') + e.textContent) && e.getClientRects().length).map((e) => ((e.getAttribute('aria-label') || '') + ' | ' + e.textContent).replace(/\s+/g, ' ').slice(0, 90)); }); note(foot.slice(-12));
for (const [n, sel] of [['next', /^Next/], ['previous', /^Previous/]]) {
  const el = r.page.locator('.pager-page.is-active .screen-scroll').locator('button,a').filter({ hasText: n === 'next' ? /Next/ : /Previous/ }).last();
  if (!(await el.count())) { note('no', n); continue; }
  await el.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(700); const y0 = await r.top(); const f0 = await folds(r, T); const b = await el.boundingBox();
  await r.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await sleep(2500); const w1 = await r.where(); const y1 = await r.top(); await r.shot('answers-next-' + n);
  await r.page.goBack().catch(() => {}); await sleep(2500); const w2 = await r.where(), y2 = await r.top(); note(n, '->', JSON.stringify([w1.h[0], y1]), 'Back ->', JSON.stringify([w2.h[0], y2]), 'was', y0, JSON.stringify([f0.open, (await folds(r, T)).open]));
  await open(r, T, 1, 1500); await settle(r);
}
note([...new Set(r.errors)].filter((e) => !/404/.test(e))); await done();
