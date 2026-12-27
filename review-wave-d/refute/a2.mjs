// A2: the next page had been opened and left on its last line; the one before it is finished; Continue opens the next one where?
import { reader, check, note, done, sleep, at } from './kit.mjs';
import { mark } from './letters/kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build, settings: { showReadingDot: true } });
const home = async () => { await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 900, quiet: true }); };
await r.go('?p=letter:the-seventh-day:1', 1800); await r.scroll(1e6); await sleep(1500); const l = await at(r); await home();
await r.go('?p=letter:the-wide-path:1', 1800); await r.scroll(1e6); await sleep(700); await mark(r); await sleep(500); await home();
const card = await r.page.evaluate(() => (document.querySelector('.home-half.home-now') || {}).textContent);
note(build, engine, 'left', l.title, l.top + ' of ' + l.max, '| Home says', card);
await r.tapEl('.home-half.home-now', { after: 1800 }); const o = await at(r); check(o.top < 200, build + ' ' + engine + ' Continue opens the next one at its top', JSON.stringify(o));
await done();
