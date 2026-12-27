// The two fold mends joined: a folded topic opened by a search result; Find's next and next; Done; what stays open?
import { reader, check, note, done, sleep } from './lib.mjs';
const [engine, build] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, w: 390, h: 780 });
const st = () => r.page.evaluate((T) => { const f = JSON.parse(localStorage.getItem('vot-answers-fold') || '{}'); const F = [...document.querySelectorAll('.ans-topic .ans-fold')]; return { kept: f[T], folds: F.length, open: F.map((e, i) => (e.hasAttribute('hidden') ? null : i)).filter((x) => x !== null) }; }, T);
const seen = () => r.page.evaluate(() => { const c = document.querySelector('.ans-topic').closest('.screen-scroll'); const q = c.getBoundingClientRect(); const m = [...document.querySelectorAll('.find-hit-now, .vot-find-now, mark.is-now, .find-now')].map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.top - q.top), e.textContent.slice(0, 20)]; }); const n = [...document.querySelectorAll('[class*=find]')].filter((e) => e.getClientRects().length).map((e) => e.className + ':' + e.textContent.trim().slice(0, 40)).slice(0, 4); return { m, n }; });
await r.go('?p=wtlb:' + T + ':1', 2500); await r.scroll(0);
await r.press(/Contents/, { within: '.ans-hero' }); await r.press(/[Ff]old/, { within: '[role=dialog]' }); await r.page.keyboard.press('Escape'); await sleep(500);
await r.press(/^Show \d+ passage|^Show section/, { nth: 1 });
const own = await st(); note('his folds', own);
await r.press('Search'); await sleep(600);
await r.page.locator('input[type=search], .search-input, input').first().fill('homosexuality abomination'); await r.page.keyboard.press('Enter'); await sleep(3500);
let hit = null; for (let i = 0; i < 8 && !hit; i++) { hit = await r.press(/^Regarding What is an Abomination/, { soft: true, wait: 2000, after: 2500 }); }
note('hit', hit, (await r.where()).title, await st());
for (let i = 0; i < 5; i++) { const n = await r.press(/^(Next match|Next place|Next result|Next)$/, { soft: true, wait: 900, after: 700 }); note('next', n, await st(), await seen()); if (!n) break; }
await r.shot('ans9-find');
const d = await r.press(/^(Done|Close find|Close|End find|×)$/, { soft: true, wait: 1200, after: 900 }); const fin = await st(); note('Done', d, fin);
check(fin.folds > 0, `${r.name}: after Done the topic is folded`, fin);
check(own.open.every((x) => fin.open.includes(x)), `${r.name}: the one he opened stands open`);
check(fin.open.length <= own.open.length + 1, `${r.name}: beside it at most the one he ended at`, [own.open, fin.open]);
await done();
