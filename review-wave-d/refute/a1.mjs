// A1-A4: a page left on its last screen; from the Bible page's own Continue, from Home's, from the bar's button; and Back from the page the button opened
import { reader, check, note, done, sleep, at, back } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build, settings: { showReadingDot: true } });
const home = async () => { await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 700, quiet: true }); };
const btn = () => r.page.evaluate(() => [...document.querySelectorAll('.reading-dot-nav')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).map((x) => x.getAttribute('aria-label'))[0] || null);
const cards = () => r.page.evaluate(() => [...document.querySelectorAll('.home-half, .sty-next')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).map((x) => x.textContent.trim().replace(/\s+/g, ' ').slice(0, 70)));
await r.go('?p=bible:genesis:3:1', 1800); await r.scroll(1e6); await sleep(400); await r.scroll((await r.top()) - 30); await sleep(1800);
const left = await at(r); note('left', JSON.stringify(left));
await home(); note('Home says', await cards(), '| button', await btn());
await r.press(/^Holy Scripture/, { after: 900 }); note('the Bible page says', await cards(), '| button', await btn());
await r.tapEl('.sty-next', { soft: true, after: 1500 }); let a = await at(r); check(Math.abs(a.top - left.top) < 60, `${build} ${engine} the Bible page's card opens where he left`, JSON.stringify(a));
await home(); await r.press(/^Holy Scripture/, { after: 900 }); const n = await btn();
await r.tapEl('.reading-dot-nav', { soft: true, after: 1500 }); a = await at(r); check(Math.abs(a.top - left.top) < 60, `${build} ${engine} the bar's button opens where he left`, n, JSON.stringify(a));
const b = await back(r, 1200); note('Back from it', b, '→', JSON.stringify(await at(r)), await r.names().then((x) => x.slice(0, 5)));
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
