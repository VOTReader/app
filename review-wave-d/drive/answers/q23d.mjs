// opened from a search hit: does "Fold sections" in Contents fold the topic?  args engine build kept(0/1: he keeps it folded)
import { reader, check, note, done, sleep, folds, toAnswers, open, settle } from './kit.mjs';
const [engine, build, kept = '0', w = '390', scale = '1'] = process.argv.slice(2); const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, w: +w, scale: +scale }); if (+kept) await r.ctx.addInitScript((T) => { try { if (!sessionStorage.getItem('fold-set')) { sessionStorage.setItem('fold-set', '1'); localStorage.setItem('vot-answers-fold', JSON.stringify({ [T]: [] })); } } catch (_e) { /* none */ } }, T);
await r.go('', 1500); await toAnswers(r); await sleep(500); const b = r.page.locator('#ans-q'); await b.waitFor({ timeout: 8000 }); await b.fill('strong delusions'); await sleep(1800);
const el = r.page.locator('.ans-res').filter({ hasText: /Abomination/ }).first(); await el.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(300); const x = await el.boundingBox(); await r.page.touchscreen.tap(x.x + 80, x.y + 20); await r.page.waitForSelector('.pager-page.is-active .ans-topic', { timeout: 8000 }); await sleep(4500);
await r.press(/^Done/, { after: 900 }); await r.scroll(0); await sleep(600);
const sw = () => r.page.evaluate(() => { const e = [...document.querySelectorAll('[role=dialog] [role=switch], [role=dialog] input[type=checkbox], [role=dialog] button')].find((x) => /Fold sections/.test((x.getAttribute('aria-label') || '') + x.textContent + (x.closest('label,li,div') || x).textContent.slice(0, 80))); return e && { tag: e.tagName, on: e.getAttribute('aria-checked') || e.getAttribute('aria-pressed') || e.checked, t: (e.textContent || '').slice(0, 30) }; });
for (let i = 0; i < 3; i++) {
  await r.press(/Contents/, { within: '.ans-hero', after: 900 }); const s0 = await sw(); await r.press(/Fold sections/, { within: '[role=dialog]', after: 900 }); const s1 = await sw(); if (i === 0 || i === 1) await r.shot('answers-q23d-sheet' + i); await r.page.keyboard.press('Escape'); await sleep(800);
  const f = await folds(r, T); note(build, engine, 'tap', i + 1, 'switch', JSON.stringify([s0, s1]), 'kept', JSON.stringify(f.kept), 'sections folded on the page', f.folds);
}
await r.shot('answers-q23d-page'); await r.page.reload({ waitUntil: 'load' }); await r.page.waitForSelector('.ans-topic [data-hl-key]', { state: 'attached', timeout: 20000 }); await sleep(3000); note('after a reload', JSON.stringify(await folds(r, T))); await done();
