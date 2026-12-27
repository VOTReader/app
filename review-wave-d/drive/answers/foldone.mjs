import { reader, note, done, sleep, settle } from './kit.mjs';
const [engine = 'chromium', build = 'fix', w = '390', k = '16', under = '30', T = 'regarding-what-is-an-abomination-to-the-lord'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: +w > 1000 ? 800 : 780 }); await r.go('?p=wtlb:' + T + ':0', 1800);
const st = (what) => r.page.evaluate(({ k, what }) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return [what, 'no column', document.title]; const h = document.querySelector('.pager-page.is-active [data-ans-sec="' + k + '"]'); return [what, 'top', Math.round(c.scrollTop), 'max', c.scrollHeight - c.clientHeight, 'name', h && Math.round(h.getBoundingClientRect().top - c.getBoundingClientRect().top), 'folds', document.querySelectorAll('.pager-page.is-active .ans-fold').length, 'open', [...document.querySelectorAll('.pager-page.is-active .ans-fold')].filter((f) => !f.hasAttribute('hidden')).length, 'head', (document.querySelector('.ans-runhead') || {}).textContent, 'sheet', !!document.querySelector('.ans-sheet, [role=dialog]')]; }, { k, what });
await r.page.evaluate(({ k, under }) => { const h = document.querySelector('.pager-page.is-active [data-ans-sec="' + k + '"]'), c = h.closest('.screen-scroll'); c.scrollTop += h.getBoundingClientRect().top - c.getBoundingClientRect().top - under; }, { k: +k, under: +under }); await sleep(700); note(...await st('reading'));
if (+w > 1000) { await r.page.locator('.ans-rail [role=switch], .ans-rail input[role=switch]').first().click({ force: true }); }
else { note(await r.tapEl('.ans-runhead button, button.ans-runhead', { into: false, soft: true, after: 800 })); note(...await st('contents open')); note(await r.press(/^Fold/, { soft: true, wait: 2500, after: 100 })); }
for (const ms of [0, 300, 900]) { await sleep(ms); note(...await st('+' + ms)); }
await r.shot('answers-foldone-' + k + '_' + under);
if (+w < 1000) { note(await r.press(/^(Close|Done)/, { soft: true, wait: 800, after: 800 })); note(...await st('sheet closed')); await settle(r); await r.shot('answers-foldone-closed-' + k + '_' + under); }
await done();
