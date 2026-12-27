// a phone on its side: the chart whole; from the topic and from Charts and videos; each picture
import { reader, check, note, done, sleep, open, settle, toAnswers } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '844', h = '390', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: +h, scale: +scale, touch: true });
const st = () => r.page.evaluate(() => { const s = document.querySelector('.ans-zoom'); if (!s) return null; const i = s.querySelector('img'); const a = s.getBoundingClientRect(), b = i.getBoundingClientRect(); const o = (x) => [Math.round(x.left), Math.round(x.top), Math.round(x.right), Math.round(x.bottom)]; return { stage: o(a), img: o(b), title: s.closest('[role=dialog]').getAttribute('aria-label') }; });
const whole = (s) => s && s.img[0] >= s.stage[0] - 1 && s.img[1] >= s.stage[1] - 1 && s.img[2] <= s.stage[2] + 1 && s.img[3] <= s.stage[3] + 1 && s.img[3] - s.img[1] > 60;
for (const [T, n] of [['regarding-the-holy-days-of-god', 198], ['regarding-the-holy-days-of-god', 199], ['regarding-the-holidays-of-men', 148], ['answers-main-page', 0]]) {
  await open(r, T, n, 1200); await settle(r); const c = await r.page.evaluate(() => document.querySelectorAll('.ans-topic .ans-fig[data-ans=fig]').length); if (!c) { note(T, n, 'no figure to open', await r.page.evaluate(() => [...document.querySelectorAll('.ans-topic figure, .ans-topic img')].map((e) => e.className + e.tagName))); continue; }
  for (let k = 0; k < c; k++) { await r.tapEl('.ans-topic .ans-fig[data-ans=fig]', { nth: k, into: 'center', after: 900 }); const s = await st(); check(whole(s), T + ' picture ' + k + ' whole on the stage', JSON.stringify(s)); await r.shot('answers-q20-' + n + '-' + k); await r.page.keyboard.press('Escape'); await sleep(500); }
}
await toAnswers(r, /^Charts and videos/); await sleep(500); const t = await r.page.evaluate(() => document.querySelectorAll('.ans-thumb').length); await r.shot('answers-q20-shelf');
for (let k = 0; k < t; k++) { await r.tapEl('.ans-thumb', { nth: k, into: 'center', after: 900 }); const s = await st(); check(whole(s), 'Charts and videos ' + k, JSON.stringify(s)); await r.page.goBack(); await sleep(600); note('Back', await r.page.evaluate(() => [document.activeElement.className, !!document.querySelector('.ans-zoom')])); }
note(r.errors.filter((e) => !/404/.test(e))); await done();
