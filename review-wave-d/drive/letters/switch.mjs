// half-way down a chapter: another translation, larger text, light, the listen row's voice; the same line stays at the top
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const at = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const top = c.getBoundingClientRect().top; const e = [...c.querySelectorAll('[data-hl-key]')].find((x) => x.getBoundingClientRect().bottom > top + 40 && x.getClientRects().length); const b = e.getBoundingClientRect(); return { v: e.getAttribute('data-hl-key').split(':').slice(-2).join(':'), share: +((top + 40 - b.top) / b.height).toFixed(2), off: Math.round(b.top - top), top: Math.round(c.scrollTop), first: e.textContent.trim().slice(0, 40) }; });
const more = async (what) => { await r.press(/^More$/); await sleep(500); const n = await r.press(what); await sleep(1500); return n; };
const shut = async () => { if (await r.page.evaluate(() => [...document.querySelectorAll('[role=dialog],[role=menu]')].some((d) => d.getClientRects().length))) await r.page.keyboard.press('Escape'); };
await r.go('?p=bible:john:3:1', 1800); await r.scroll(2600); await sleep(900); const a = await at(); note('John 3', a);
note('pressed', await more(/^Bible translation/)); note((await r.names()).slice(-30).join(' | ')); await r.shot('letters-sw-trans');
note('pressed', await r.press(/^King James|^KJV/)); await sleep(1800); if (await r.page.evaluate(() => !!document.querySelector('[role=dialog]'))) { await shut(); await sleep(600); }
const b = await at(); check(b.v === a.v, 'another translation: the same verse', { a, b }); await r.shot('letters-sw-kjv');
for (let i = 0; i < 2; i++) { await r.press(/^More$/); await sleep(500); await r.press(/^Larger text/); await sleep(500); await r.press(/^Larger text/); await sleep(600); await shut(); await sleep(900); }
const c = await at(); check(c.v === b.v, 'larger text four times: the same verse', { b, c });
await more(/^Light$/); await shut(); await sleep(700); const d = await at(); check(d.v === c.v && Math.abs(d.top - c.top) < 3, 'light: stays', d);
await r.go('', 2500); const e = await at(); check(e.v === d.v, 'the app opened again: the same verse', e);
note('errors', r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
await done();
