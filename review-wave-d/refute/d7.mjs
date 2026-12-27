// he reads Psalm 119 far down; a friend's link into Psalm 119:11 opened in the same app; Back; Home's Continue
import { reader, check, note, done, sleep, at } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix'] = process.argv;
const r = await reader({ engine, build }); await r.go('?p=bible:psalms:119:1', 2000); await r.scroll(9000); await sleep(1500); const l = await at(r); await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 1200, quiet: true });
await r.go('?p=bible:psalms:119:11', 2500); const o = await at(r); const names = (await r.names()).filter((n) => /^Back/.test(n)); note(build, engine, 'left at', l.top, l.key, '| the link opens at', o.top, o.key, '| ways back', JSON.stringify(names));
await r.press(/^Back to/, { soft: true, wait: 1500, after: 1500, quiet: true }); const b = await at(r); note('   the way back →', b.title, b.top, b.key); await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 1200, quiet: true });
const h = await r.page.evaluate(() => (document.querySelector('.home-half.home-now') || {}).textContent); await r.tapEl('.home-half.home-now', { soft: true, after: 1800 }); const c = await at(r); check(Math.abs(c.top - l.top) < 60, build + ' ' + engine + ' Continue (' + h + ') opens where he was', JSON.stringify({ was: l.top, now: c.top, key: c.key })); await done();
