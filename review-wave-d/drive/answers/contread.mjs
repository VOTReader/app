// fold on: a section opened by hand (or by a section link), read on in it, Home, Continue reading. args engine build how(hand|link) w scale
import { reader, check, note, done, sleep, open, folds, setFold, settle, lineAt, lineNow } from './kit.mjs';
const [engine, build, w = '390', scale = '1'] = process.argv.slice(2); const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, w: +w, scale: +scale }); await setFold(r, T, []); await open(r, T, 1, 1500); await settle(r);
const b = r.page.locator('.ans-topic button[aria-expanded=false]').filter({ hasText: /^Show/ }).nth(6); await b.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(300); await b.click(); await sleep(700);
let y = await r.top(); for (let i = 1; i <= 12; i++) { await r.scroll(y + 150 * i); await sleep(60); } await sleep(900); for (let i = 1; i <= 3; i++) { await r.scroll(y + 1800 - 60 * i); await sleep(80); } await sleep(1500);
const L = await lineAt(r, 300), f0 = await folds(r, T), y0 = await r.top(); await r.press('Home', { after: 1200 }); await r.press(/What is an Abomination/, { after: 3500 }); const n = await lineNow(r, L).catch(() => null), f1 = await folds(r, T);
check(n && Math.abs(n.y - L.y) < 60 && JSON.stringify(f0.open) === JSON.stringify(f1.open), `${build} ${engine} ${w}/${scale} Continue reading in a folded topic`, JSON.stringify([L.y, n && n.y, y0, await r.top(), f0.open, f1.open])); await done();
