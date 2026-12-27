// far down a list of results, a topic, Back: does the list stand where it was left?
import { reader, check, note, done, sleep, toAnswers } from './kit.mjs';
const [engine, build, words = 'pride', w = '390', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale }); await r.go('', 1500); await toAnswers(r); await sleep(400);
const box = r.page.locator('#ans-q'); let b = await box.boundingBox(); await (+w > 900 ? r.page.mouse.click.bind(r.page.mouse) : r.page.touchscreen.tap.bind(r.page.touchscreen))(b.x + 60, b.y + b.height / 2); await sleep(200); for (const ch of words) { await r.page.keyboard.type(ch); await sleep(60); }
await r.page.waitForFunction(() => { const c = document.querySelector('.ans-results .ans-count'); return c && /topics/.test(c.textContent); }, null, { timeout: 15000 }); await sleep(3500);
const rows = () => r.page.evaluate(() => { const v = [...document.querySelectorAll('.ans-res')].map((e) => [Math.round(e.getBoundingClientRect().top), e.querySelector('.ans-row-title').textContent.slice(0, 30)]); return { n: v.length, count: (document.querySelector('.ans-results .ans-count') || {}).textContent, on: v.filter((x) => x[0] > 60 && x[0] < 700).slice(0, 4) }; });
await r.press(/^Show .* more topic/, { soft: true, after: 500 }); note(JSON.stringify(await rows()));
for (const down of [900, 3000]) {
  await r.scroll(down); await sleep(500); const s0 = await rows(), y0 = await r.top(); const el = r.page.locator('.ans-res').filter({ hasText: s0.on[1][1].slice(0, 22) }).first(); b = await el.boundingBox();
  await (+w > 900 ? r.page.mouse.click.bind(r.page.mouse) : r.page.touchscreen.tap.bind(r.page.touchscreen))(b.x + 80, b.y + 20); await r.page.waitForSelector('.pager-page.is-active .ans-topic', { timeout: 8000 }).catch(() => {}); await sleep(1500); const T = await r.where(); await r.page.goBack();
  await r.page.waitForSelector('.ans-res', { timeout: 8000 }); const seen = []; const t0 = Date.now(); let last = ''; while (Date.now() - t0 < 4500) { const s = JSON.stringify([await r.top(), (await rows()).n, (await rows()).count]); if (s !== last) { seen.push([Date.now() - t0, s]); last = s; } await sleep(60); }
  const s1 = await rows(), y1 = await r.top(); check(Math.abs(y1 - y0) < 4 && JSON.stringify(s1.on) === JSON.stringify(s0.on), `${build} ${engine} Back to the list at ${y0}`, JSON.stringify([y1, s0.on, s1.on])); note('    ', T.title, JSON.stringify(seen));
}
await done();
