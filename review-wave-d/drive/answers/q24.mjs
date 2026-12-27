// the Answers box: first tap on a result, x, recent searches, Clear, with the keyboard's focus in the box
// args: engine build w scale mouse(0/1)
import { reader, check, note, done, sleep, toAnswers } from './kit.mjs';
const [engine, build, w = '390', scale = '1', mouse = '0'] = process.argv.slice(2); const M = mouse === '1';
const r = await reader({ engine, build, w: +w, h: M ? 800 : 780, scale: +scale, ...(M ? { touch: false } : {}) });
await r.go('', 1500); await toAnswers(r); await sleep(400);
const hit = async (loc) => { await loc.waitFor({ timeout: 8000 }); const b = await loc.boundingBox(); const x = b.x + Math.min(b.width / 2, 120), y = b.y + Math.min(b.height / 2, 24); if (M) await r.page.mouse.click(x, y); else await r.page.touchscreen.tap(x, y); };
const st = () => r.page.evaluate(() => { const i = document.querySelector('#ans-q'); const pg = document.querySelector('.pager-page.is-active') || document; return { v: i && i.value, focus: !!i && document.activeElement === i, ph: i && i.placeholder, topic: !!document.querySelector('.ans-topic'), h1: ((document.querySelector('.ans-topic') || document).querySelector('h1') || {}).innerText, rows: [...document.querySelectorAll('.ans-res .ans-row-title')].slice(0, 5).map((e) => e.textContent.slice(0, 26)), recent: [...document.querySelectorAll('.ans-recent .ans-row-title')].map((e) => e.textContent), count: (document.querySelector('.ans-results .ans-count') || {}).textContent }; });
const box = r.page.locator('#ans-q'); const type = async (t) => { for (const ch of t) { await r.page.keyboard.type(ch); await sleep(45); } };
// 1. first tap on a result, soon after the last letter and after a pause
for (const [words, pause] of [['pride', 900], ['the sabbath', 2500], ['hell', 250]]) {
  await hit(box); await sleep(150); await type(words); await sleep(pause); const s0 = await st(); const first = s0.rows[0];
  await hit(r.page.locator('.ans-res').first()); await r.page.waitForSelector('.ans-topic', { timeout: 6000 }).catch(() => {}); await sleep(900); const s1 = await st();
  check(s1.topic, `first tap on a result opens (${words}, ${pause} ms)`, JSON.stringify([first, '->', s1.h1, 'shown', s0.count, s0.focus]));
  if (s1.topic) { await r.page.goBack(); await sleep(1300); } const s2 = await st(); check(s2.v === words, 'Back holds the words', JSON.stringify([s2.v, s2.rows.slice(0, 3), s2.count]));
  if (words === 'hell') await r.shot('answers-q24-results');
  // x
  await hit(box); await sleep(250); await hit(r.page.locator('.ans-search-btn[aria-label="Clear search"]')); await sleep(500); const s3 = await st(); check(s3.v === '' && s3.focus, 'x empties the box and the keyboard stays', JSON.stringify([s3.v, s3.focus, s3.recent]));
  await r.page.evaluate(() => document.activeElement.blur()); await sleep(200);
}
await hit(box); await sleep(400); const s4 = await st(); check(s4.recent.length === 3, 'three recent searches', JSON.stringify(s4)); await r.shot('answers-q24-recent');
await hit(r.page.locator('.ans-recent .ans-row').nth(1)); await sleep(1200); const s5 = await st(); check(s5.v === s4.recent[1] && s5.rows.length > 0, 'a recent search answers the first tap', JSON.stringify([s4.recent[1], s5.v, s5.focus, s5.rows.slice(0, 2)]));
await hit(r.page.locator('.ans-search-btn[aria-label="Clear search"]')); await sleep(500); await hit(r.page.locator('.ans-recent .ans-textbtn')); await sleep(500); const s6 = await st(); check(!s6.recent.length && await r.page.evaluate(() => localStorage.getItem('vot-answers-recent') === null), 'Clear empties the recent searches', JSON.stringify([s6.recent, s6.focus, await r.page.evaluate(() => localStorage.getItem('vot-answers-recent'))]));
await r.shot('answers-q24-cleared'); note([...new Set(r.errors)].filter((e) => !/404/.test(e))); await done();
