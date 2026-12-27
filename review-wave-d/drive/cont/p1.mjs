// A plan's page left on its last screen, before its last line: where does it open again from Home's plan box, and from the plan's own page?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build, plan = 'john:21'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const title = async () => (await r.where()).title.replace(/ — VOTReader$/, '');
await r.go('?plan=' + plan, 1500); note('start page', await title(), (await r.names()).slice(-8));
await r.press(/^(Start|Start this plan|Begin|Start the plan|Start reading)/, { after: 1200, soft: true });
note('then', await title(), (await r.names()).slice(0, 14));
await r.press(/^Read John 1$/, { after: 1800 });
note('page', await title(), await r.top());
// the last screen that is not the end of the words
const y = await r.page.evaluate(() => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const v = [...c.querySelectorAll('[data-hl-key]')].pop().getBoundingClientRect(); return Math.round(c.scrollTop + v.bottom - c.getBoundingClientRect().top - c.clientHeight + 90); });
await r.scroll(y - 200); await sleep(400); await r.scroll(y); await sleep(900);
const at = await r.top(); note('left at', at, 'wanted', y);
await r.press(/^Leave the plan$/, { after: 900 }); note('left the plan', await title(), (await r.names()).slice(0, 12));
const go = (await r.names()).filter((n) => /John 1$|Continue|Go on/.test(n)); note('the plan offers', go);
await r.press(/^(Read|Continue|Go on|Continue with) John 1$/, { after: 1800 }); const again = await r.top(); note('opens', await title(), again);
check(Math.abs(again - at) <= 40, `${r.name}: the plan's own button opens the page where he left it`, { at, again });
await r.press(/^Leave the plan$/, { after: 900 });
await r.press(/^John 1$/, { after: 1800, soft: true }); const row = await r.top(); note('its row opens', await title(), row);
await r.shot('p1');
await done();
