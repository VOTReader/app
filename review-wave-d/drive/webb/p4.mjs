// two passages that begin with one verse: Micah 5:2 → Matthew 2:1-6 → Psalm 72:1-15 → its row back "Matthew 2:1-2": which stop is that?
import { reader, check, note, done, sleep, card, line, rows, openRow, rowAct, cardUp, fromHome, goTo } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r); await goTo(r, 'Micah 5:2'); await cardUp(r, 400);
const along = async (re) => { const all = await rows(r); const i = all.findIndex((x) => re.test(x)); if (i < 0) { note('no row', re, all.slice(0, 40)); await done(); process.exit(1); } await openRow(r, i); await rowAct(r); note(build, all[i], '→', line(await card(r))); };
const path = async () => { await r.tapEl('.sw-pbar-path', { after: 800 }); const s = await r.page.evaluate(() => [...document.querySelectorAll('.sw-stops .sw-vr')].map((e) => e.querySelector('.sw-vr-ref').textContent.trim() + (e.querySelector('.sw-vr-note') ? '*' : ''))); await r.press(/^Back/, { within: '.sw-pbar', soft: true, wait: 700, after: 600 }); return s; };
await along(/^Matthew 2:1.*prophecy/); await along(/^Psalm 72:1.*prophecy/); note('path', await path()); note('its rows of Matthew 2', (await rows(r)).filter((x) => /^Matthew 2/.test(x)));
await along(/^Matthew 2:1/); note('path', await path());
await r.press('Back', { within: '.sw-topbar', after: 1500 }); note('Back', line(await card(r)));
await done();
