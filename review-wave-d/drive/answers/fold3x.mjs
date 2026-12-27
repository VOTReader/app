// Fold sections switched off and on while reading deep in an open section
import { reader, check, note, done, sleep, open, folds, setFold, settle, lineAt, lineNow } from './kit.mjs';
const [engine, build, w = '390', scale = '1'] = process.argv.slice(2); const T = process.argv[6] || 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, w: +w, scale: +scale }); await setFold(r, T, []); await open(r, T, 1, 1800); await settle(r);
await r.press(/^Show \d+ passage/, { nth: +(process.argv[7] || 5), after: 900 }); const y = await r.top(); for (let i = 0; i < 10; i++) { await r.scroll(y + 150 * (i + 1)); await sleep(60); } for (let i = 0; i < 9; i++) { await r.scroll(y + 1500 - 70 * (i + 1)); await sleep(80); } await sleep(500);
const head = () => r.page.evaluate(() => { const h = document.querySelector('.ans-runhead'); return h && { cls: h.className, text: h.textContent.slice(0, 80), b: Math.round(h.getBoundingClientRect().bottom) }; }); note(JSON.stringify(await head()), (await folds(r, T)).open);
for (const what of ['off', 'on']) {
  const L = await lineAt(r, 200); await r.press(/^Contents/, { soft: true, wait: 2000, after: 900 }); const has = (await r.names()).some((x) => /Fold sections/.test(x)); if (!has) { note('no sheet'); break; } await r.press(/[Ff]old/, { within: '[role=dialog]', after: 1200 }); await r.page.keyboard.press('Escape'); await sleep(900);
  const f = await folds(r, T); const n = await lineNow(r, L); const p = await r.page.evaluate((k) => { const e = document.querySelector('.pager-page.is-active [data-hl-key="' + k + '"]') || document.querySelector('[data-hl-key="' + k + '"]'); return !!e.closest('[hidden]'); }, L.key);
  note(build, engine, 'fold', what, 'folds', f.folds, 'open', JSON.stringify(f.open), 'line', L.key.split(':').pop(), L.y, '->', n && n.y, 'folded away', p, 'top', await r.top(), JSON.stringify(await head())); await r.shot('answers-fold3-' + what); for (let i = 0; i < 9; i++) { await r.scroll((await r.top()) - 70); await sleep(80); } await sleep(400);
}
await done();
