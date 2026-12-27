// the way back's words at 360 wide with text at 180 %: cut or whole
import { reader, check, note, done, sleep, fromHome, goTo, cardUp } from './webb/kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '360', scale = '1.8'] = process.argv;
const r = await reader({ engine, build, w: +w, scale: +scale }); await fromHome(r); await goTo(r, 'John 3:16'); await cardUp(r, 500);
await r.press(/^Open in reader/, { within: '.sw-panel', after: 2500 });
const g = () => r.page.evaluate(() => [...document.querySelectorAll('.back-hint, .back-hint-row button, .back-hint-row *')].filter((e) => e.getClientRects().length && e.children.length === 0 && e.textContent.trim()).map((e) => ({ t: e.textContent.trim(), cut: e.scrollWidth > e.clientWidth + 1, w: e.clientWidth, of: e.scrollWidth, cls: e.className, x: Math.round(e.getBoundingClientRect().left), r: Math.round(e.getBoundingClientRect().right) })));
note(build, engine, w, scale, JSON.stringify(await g())); await r.shot('e21-top'); await r.scroll((await r.top()) + 500); await sleep(900); note('  scrolled', JSON.stringify(await g())); await r.shot('e21-scrolled'); await done();
