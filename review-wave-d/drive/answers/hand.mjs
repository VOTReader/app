// Fold is on; he scrolls and reads the plain text; the details come in: what stands on his screen? args engine build scale down
import { reader, note, done, sleep, setFold, settle, holdMeta, metaIn, lineAt } from './kit.mjs';
const [engine = 'chromium', build = 'next', scale = '1', down = '4200'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, scale: +scale }); await setFold(r, T, []); const h = await holdMeta(r); await r.go('?p=wtlb:' + T + ':0', 1300);
const steps = Math.round(+down / 350); for (let i = 0; i < steps; i++) { await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); c.dispatchEvent(new Event('pointerdown', { bubbles: true })); c.scrollTop += 350; }); await sleep(60); }
await sleep(500); const was = await lineAt(r, 300); await r.shot('answers-hand-a-' + build + '-' + down); h.let('ok'); await metaIn(r); await sleep(1500); await settle(r); await r.shot('answers-hand-b-' + build + '-' + down);
const heads = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const rh = document.querySelector('.ans-runhead'); return { heads: [...c.querySelectorAll('[data-ans-sec]')].map((x) => [x.getAttribute('data-ans-sec'), Math.round(x.getBoundingClientRect().top)]).filter(([, y]) => y > -40 && y < innerHeight).map((x) => x.join('@')).join(' '), run: rh && [rh.className, Math.round(rh.getBoundingClientRect().bottom)].join(' '), top: Math.round(c.scrollTop) }; });
const sec = await r.page.evaluate((k) => { const rows = [...document.querySelectorAll('.pager-page.is-active .ans-fold')]; const p = document.querySelector('.pager-page.is-active [data-hl-key="' + k + '"]'); return rows.indexOf(p.closest('.ans-fold')); }, was.key);
note(engine, build, scale, 'he read', was.key.split(':').pop(), 'in section', sec, '@' + was.y, '| now', JSON.stringify(heads)); await done();
