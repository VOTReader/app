// A6: a cold start with the studies' file held back: the bar's Continue button on the Volumes page and what a tap does; with a study read last
import { reader, check, note, done, sleep, at } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', hist = '1'] = process.argv;
const r = await reader({ engine, build, settings: { showReadingDot: true, historyEnabled: !!+hist } });
await r.go('?p=letter:purity-ch1:3', 2500); await sleep(3500); await r.scroll(900); await sleep(2500); const l = await at(r); await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 1500, quiet: true });
let let_go; const gate = new Promise((k) => { let_go = k; }); const seen = [];
await r.page.route(/stud|purity|grace|bundle-a-/i, async (x) => { seen.push(x.request().url().split('/').pop().slice(0, 40)); await gate; await x.continue().catch(() => {}); });
const btn = () => r.page.evaluate(() => [...document.querySelectorAll('.reading-dot-nav')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).map((x) => x.getAttribute('aria-label'))[0] || null);
await r.go('', 1500); const home = await r.page.evaluate(() => (document.querySelector('.home-half.home-now') || {}).textContent); await r.press(/^Prophetic Letters/, { after: 1200, wait: 9000 });
const b0 = await btn(); note(build, engine, 'read', l.title, l.top, '| held', [...new Set(seen)].join(), '| Home', home, '| button', b0);
await r.tapEl('.reading-dot-nav', { soft: true, after: 1500 }); const t0 = await at(r); note('   a tap while held →', t0.title, t0.top); const_go(); function const_go() { let_go(); }
await sleep(3500); const t1 = await at(r); check(/Purity/.test(b0 || '') && /Purity/.test(t1.title || ''), build + ' ' + engine + ' the button has a name and its tap opens the study', JSON.stringify([b0, t1, 'button now', await btn()])); await r.shot('a6');
await done();
