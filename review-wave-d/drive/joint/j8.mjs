// A kept path on the web, then a shared web link of a passage: which card, and what is kept afterwards?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const title = async () => (await r.where()).title.replace(/ — VOTReader$/, '');
const card = () => r.page.evaluate(() => { const c = [...document.querySelectorAll('.sw-panel-title')].find((x) => x.getClientRects().length); return c ? c.textContent.trim() : null; });
const spot = () => r.page.evaluate(() => (localStorage.getItem('vot-sw-spot') || 'null').slice(0, 330));
await r.go('?p=bible:genesis:1:1&web=verse', 4500); note('first', await card());

await r.tapEl('.sw-panel-body button.sw-row, .sw-panel-body [class*=row] button, .sw-panel-body li button', { nth: 1, soft: true, after: 1600 }); note('second', await card(), await spot());
await r.press(/^(Close|Back to|Home|Leave)/, { soft: true, after: 900 }); note('left', await title(), await spot());
await r.go('?p=bible:psalms:23:1&web=verses:3', 4500); note('link', await card(), await spot());
await r.shot('j8-link');
await r.press(/^Back/, { soft: true, after: 1200 }); note('Back', await title(), await card(), await spot());
await r.go('', 700); await r.press(/^Scripture Web/, { soft: true, after: 4000 }); note('from Home', await title(), await card(), await spot());
await r.shot('j8-home');
note([...new Set(r.errors)].filter((x) => !/404|access control/.test(x)));
await done();
