// Find in a topic, its pill open, while sections are folded by hand
import { reader, check, note, done, sleep, open, folds, setFold, settle, live } from './kit.mjs';
const [engine, build, w = '390', scale = '1', term = 'pride'] = process.argv.slice(2); const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, w: +w, scale: +scale }); await setFold(r, T, []); await open(r, T, 1, 1800); await settle(r);
const pill = () => r.page.evaluate(() => { const e = [...document.querySelectorAll('[class*=find]')].filter((x) => x.getClientRects().length); const p = e.find((x) => /\d+ of \d+/.test(x.textContent)) || e[0]; const cur = [...document.querySelectorAll('.pager-page.is-active mark.is-current, .pager-page.is-active .find-current, .pager-page.is-active [class*=current]')]; return { said: p && p.textContent.replace(/\s+/g, ' ').slice(0, 60), focus: document.activeElement && (document.activeElement.id || document.activeElement.className || document.activeElement.tagName) }; });
await r.press('More'); await sleep(400); await r.press(/Find in this/); await sleep(700); await r.page.keyboard.type(term, { delay: 70 }); await sleep(2500);
note('typed', JSON.stringify(await pill()), JSON.stringify((await folds(r, T)).open), await r.top()); await r.shot('answers-q23-0');
const names = (await r.names()).filter((x) => /next|previous|place|close|done/i.test(x)); note(names.slice(0, 10));
const next = async () => { await r.press(/^Next (match|place|result)|^Next$/, { soft: true, after: 1300, wait: 3000 }); };
await next(); const f1 = await folds(r, T); note('next', JSON.stringify(await pill()), JSON.stringify(f1.open), await r.top()); await r.shot('answers-q23-1');
// fold the section on show by its own button
const S = f1.open[f1.open.length - 1]; const btns = r.page.locator('.pager-page.is-active .ans-topic button').filter({ hasText: /Show fewer/ }); const n = await btns.count(); note('Show fewer buttons', n);
const b0 = btns.last(); await b0.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(500); const q = await b0.boundingBox(); await r.page.touchscreen.tap(q.x + q.width / 2, q.y + q.height / 2); await sleep(1800); const f2 = await folds(r, T); check(f2.open.length === f1.open.length - 1, `${build} ${engine} a section folded by hand stays folded with the pill open`, JSON.stringify([f1.open, f2.open, f2.kept, await pill()])); await r.shot('answers-q23-2');
for (let i = 0; i < 3; i++) { await next(); note('next', JSON.stringify(await pill()), JSON.stringify((await folds(r, T)).open), await r.top(), JSON.stringify((await live(r, 100, 3)))); } await r.shot('answers-q23-3');
await r.press(/^(Close|Done)( find)?/, { soft: true, after: 900, wait: 2500 }); note('closed', JSON.stringify(await pill()), JSON.stringify(await folds(r, T)));
await r.press(/Contents/, { within: '.ans-runhead', soft: true, wait: 1500 }) ; await sleep(500); await r.page.keyboard.press('Escape');
note([...new Set(r.errors)].filter((e) => !/404/.test(e))); await done();
