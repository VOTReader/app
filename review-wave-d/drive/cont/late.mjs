// the chosen Bible's file comes late: which pages keep the NKJV's words after it has come? Search's own card for a place, a chapter, a footnote's card
import { reader, note, check, done, sleep } from '../lib.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build, settings: { translation: 'kjv' } });
let go; const gate = new Promise((k) => { go = k; });
await r.page.route(/bible-kjv/, async (x) => { await gate; await x.continue().catch(() => {}); });
await r.go('', 800); await r.press(/^Search/, { after: 700 }); await r.page.keyboard.type('John 3:16'); await sleep(6000);
const t = () => r.page.evaluate(() => [...document.querySelectorAll('.srch-card')].map((e) => e.textContent.trim().replace(/\s+/g, ' ')).filter((x) => /loved the world/.test(x)).map((x) => x.slice(0, 160)).slice(0, 3));
note(build, engine, 'before', (await r.where()), await t(), await r.page.evaluate(() => !!window.BIBLE_KJV));
go(); await r.page.waitForFunction(() => !!window.BIBLE_KJV, null, { timeout: 40000 }).catch(() => note('no kjv')); await sleep(4000);
const after = await t(); note(build, engine, 'after', after); await r.shot('late-search-' + build);
check(after.length && after.every((x) => /only begotten Son, that whosoever/.test(x)), build + ' ' + engine + ' Search turned to the KJV', '');
await done();
