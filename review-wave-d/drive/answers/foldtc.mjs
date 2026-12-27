// Fold switched on with the Trumpet Call's heading just under the head: where does the page stand? args engine build w scale
import { reader, check, note, done, sleep, settle, lineAt } from './kit.mjs';
const [engine = 'chromium', build = 'next', w = '390', scale = '1', T = 'regarding-what-is-an-abomination-to-the-lord'] = process.argv.slice(2);
for (const under of [70, 30, 150]) {
  const r = await reader({ engine, build, w: +w, h: +w > 1000 ? 800 : 780, scale: +scale }); await r.go('?p=wtlb:' + T + ':0', 1800);
  const heads = await r.page.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-ans-sec]')].map((h) => h.textContent.trim().slice(0, 40)));
  const put = await r.page.evaluate((under) => { const hs = [...document.querySelectorAll('.pager-page.is-active [data-ans-sec]')], h = hs[hs.length - 1], c = h.closest('.screen-scroll'); c.scrollTop += h.getBoundingClientRect().top - c.getBoundingClientRect().top - under; return [h.textContent.trim().slice(0, 40), Math.round(c.scrollTop), !!h.closest('.ans-fold')]; }, under); await sleep(700);
  const at = await lineAt(r, 300);
  await r.press(/^Contents/, { soft: true, wait: 1500, after: 700 }) || await r.press(/^(The )?parts|Contents/i, { soft: true, wait: 1500, after: 700 });
  const sw = await r.press(/^Fold/, { soft: true, wait: 2500, after: 500 });
  await r.page.keyboard.press('Escape'); await sleep(900); await settle(r);
  const now = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const hs = [...document.querySelectorAll('.pager-page.is-active [data-ans-sec]')], h = hs[hs.length - 1]; return [Math.round(c.scrollTop), 'its heading at', Math.round(h.getBoundingClientRect().top - c.getBoundingClientRect().top), 'page', c.scrollHeight, 'folds', document.querySelectorAll('.pager-page.is-active .ans-fold').length]; });
  note(engine, build, w, scale, 'heading', under, 'px under the bar:', JSON.stringify(put), 'line', at && [at.key.split(':').pop(), at.y], '| switch', sw, '| now', JSON.stringify(now), heads.length + ' heads'); await r.shot('answers-foldtc-' + under); await r.close();
}
await done();
