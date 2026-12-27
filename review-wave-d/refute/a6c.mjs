// A6 further: does the button (or Home's Continue) open the study where he left it, with the file held, and with nothing held
import { reader, check, note, done, sleep, at } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix', hold = '1', from = 'bar', q = '?p=letter:purity-ch1:3'] = process.argv;
const r = await reader({ engine, build, settings: { showReadingDot: true } });
await r.go(q, 2500); await sleep(3500); await r.scroll(900); await sleep(2500); const l = await at(r); await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 1500, quiet: true });
let let_go; const gate = new Promise((k) => { let_go = k; });
if (+hold) await r.page.route(/stud|purity|grace|bundle-a-/i, async (x) => { console.log('   held', x.request().url().split('/').pop()); await gate; await x.continue().catch(() => {}); });
await r.go('', 1500); if (from === 'bar') { await r.press(/^Prophetic Letters/, { after: 1200, wait: 9000 }); await r.tapEl('.reading-dot-nav', { soft: true, after: 1500 }); } else await r.tapEl('.home-half.home-now', { after: 1500 });
const t0 = await at(r); let_go(); await sleep(4000); const t1 = await at(r);
check(Math.abs(t1.top - l.top) < 40, `${build} ${engine} hold ${hold} ${from}: opens where he left it`, JSON.stringify({ left: [l.title, l.top], held: [t0.title, t0.top], opened: [t1.title, t1.top] })); await done();
