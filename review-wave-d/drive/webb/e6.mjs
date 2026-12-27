// "Strongest" chosen, its pill put away with the x: what is the web left showing, now and at the next visit?
import { reader, check, note, done, sleep, fromHome, webUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', pick = 'Strongest', also = ''] = process.argv;
const r = await reader({ engine, build });
const look = async (what) => {
  await r.press(/^Filters/, { within: '.sw-wbot, .sw-topbar, .sw-root', after: 700 });
  const o = await r.page.evaluate(() => ({ count: (document.querySelector('.sw-filter-count') || {}).textContent, on: [...document.querySelectorAll('.sw-filter-sheet [role=radio][aria-checked=true]')].map((e) => e.textContent.trim()).join(' · '), clear: (() => { const b = document.querySelector('.sw-filter-clear'); return b ? !b.disabled : null; })() }));
  note(what + ':', o); return o;
};
const shut = () => r.press('Close the filters', { after: 700 });
await fromHome(r);
const a = await look(build + ' ' + engine + ' at first'); 
await r.press(new RegExp('^' + pick + '$'), { within: '.sw-filter-sheet', after: 500 });
if (also) await r.press(new RegExp('^' + also + '$'), { within: '.sw-filter-sheet', after: 500 });
const b = await r.page.evaluate(() => document.querySelector('.sw-filter-count').textContent); note('chosen', pick, also, b);
await shut();
const pill = await r.page.evaluate(() => (document.querySelector('.sw-filter-pill') || {}).textContent || null);
if (pill) { await r.press('Clear the filters', { after: 200 }); note('pill', pill, '| said after the x:', await r.page.evaluate(() => (document.querySelector('.sw-live') || {}).textContent), '| line:', await r.page.evaluate(() => (document.querySelector('.sw-hint, .sw-density-hint') || {}).textContent || null)); await sleep(500); } else note('no pill');
const c = await look('after the x'); await shut();
await r.shot('webb-e6-' + build);
await r.go('', 500); await fromHome(r); const d = await look('the next visit');
check(c.count === a.count && c.on === a.on && d.count === a.count, build + ' ' + engine + ' ' + pick + ' ' + also + ': the x gives the whole web back', { a, c, d });
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
