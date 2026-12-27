// recent searches at large text: what a tap on one does; args engine build w scale times
import { reader, check, note, done, sleep, toAnswers } from './kit.mjs';
const [engine, build, w = '360', scale = '1.8', times = '6', wait = '400'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale }); await r.ctx.addInitScript(() => { try { if (!localStorage.getItem('vot-answers-recent')) localStorage.setItem('vot-answers-recent', JSON.stringify(['hell', 'the sabbath', 'pride'])); } catch (_e) { /* none */ } });
await r.go('', 1500); await toAnswers(r); await sleep(400);
await r.page.evaluate(() => { window.__e = []; for (const t of ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'mouseup', 'click', 'focusin', 'focusout']) document.addEventListener(t, (e) => { window.__e.push(t + ':' + ((e.target && (e.target.className || e.target.tagName)) + '').slice(0, 30)); }, true); });
for (let i = 0; i < +times; i++) {
  const box = r.page.locator('#ans-q'); await box.waitFor({ timeout: 8000 }); let b = await box.boundingBox(); await r.page.touchscreen.tap(b.x + 60, b.y + b.height / 2); await sleep(+wait);
  const row = r.page.locator('.ans-recent .ans-row').nth(1); await row.waitFor({ timeout: 6000 }).catch(() => {}); const n = await row.count(); if (!n) { note('no recent row', await r.where()); await r.shot('answers-q27-none'); break; }
  await row.evaluate((e) => { const c = e.closest('.screen-scroll'); const q = e.getBoundingClientRect(); if (q.bottom > 690) c.scrollTop += q.bottom - 600; }); await sleep(300); b = await row.boundingBox(); const y = b.y + b.height / 2; if (i === 0) await r.shot('answers-q27-rows'); await r.page.evaluate(() => { window.__e.length = 0; });
  const under = await r.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.className || e.tagName) + ' ' + e.textContent.slice(0, 20); }, [b.x + 100, y]);
  await r.page.touchscreen.tap(b.x + 100, y); await sleep(1300);
  const s = await r.page.evaluate(() => { const i = document.querySelector('#ans-q'); return { v: i && i.value, focus: !!i && document.activeElement === i, res: document.querySelectorAll('.ans-res').length }; });
  check(s.v === 'the sabbath' && s.res > 0, build + ' ' + engine + ' recent row ' + i, JSON.stringify([Math.round(b.y), Math.round(b.height), under, s, await r.where()])); note('   ', JSON.stringify(await r.page.evaluate(() => window.__e.slice(0, 14))));
  if (s.v == null) { await r.shot('answers-q27-left'); await r.page.goBack(); await sleep(1200); }
  else { await r.page.evaluate(() => document.activeElement.blur()); await r.press('Clear search', { soft: true, after: 400 }); await r.page.evaluate(() => document.activeElement.blur()); await sleep(300); }
}
await done();
