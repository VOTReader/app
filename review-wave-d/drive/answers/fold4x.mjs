// 1280 with a mouse: the rail's own Fold switch while reading in section 6: off -> on, on -> off. args engine build
import { reader, check, note, done, sleep, open, settle, folds, lineAt, lineNow } from './kit.mjs';
const [engine, build] = process.argv.slice(2); const T = process.argv[4] || 'regarding-what-is-an-abomination-to-the-lord'; const r = await reader({ engine, build, w: 1280, h: 800 });
const nearest = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const h = [...c.querySelectorAll('[data-ans-sec]')].filter((e) => !e.closest('[hidden]')).map((e) => [+e.getAttribute('data-ans-sec') + 1, Math.round(e.getBoundingClientRect().top)]).filter((x) => x[1] > -4000 && x[1] < 800); return JSON.stringify(h); });
const hidden = (L) => r.page.evaluate((k) => { const e = document.querySelector('.pager-page.is-active [data-hl-key="' + k + '"]') || document.querySelector('[data-hl-key="' + k + '"]'); return !!e.closest('[hidden]'); }, L.key);
await open(r, T, 1, 1500); await settle(r); await r.page.locator('.ans-rail a').nth(+(process.argv[5] || 5)).click(); await sleep(2500); const y0 = await r.top(); await r.scroll(y0 + 700); await sleep(500);
let L = await lineAt(r, 300); note('reading', JSON.stringify(L), 'top', await r.top(), await nearest());
const sw = r.page.locator('.ans-rail input[role=switch], .ans-rail [role=switch]').first(); await sw.click({ force: true }); await sleep(1200);
note(`${build} ${engine} Fold on: his passage folded away`, await hidden(L), 'top', await r.top(), 'headings on show', await nearest(), JSON.stringify((await folds(r, T)).open));
await r.shot('answers-fold4-on');
// open section 6 by its button, read on in it, then the switch off
await r.page.locator('.ans-rail a').nth(+(process.argv[5] || 5)).click(); await sleep(2200); const y1 = await r.top(); await r.scroll(y1 + 700); await sleep(600); L = await lineAt(r, 300); note('reading again', JSON.stringify(L), await r.top(), await nearest());
await sw.click({ force: true }); await sleep(1200); const n = await lineNow(r, L); check(n && Math.abs(n.y - L.y) < 40, `${build} ${engine} Fold off keeps his line`, JSON.stringify([L.y, n && n.y]), await nearest()); await r.shot('answers-fold4-off'); await done();
