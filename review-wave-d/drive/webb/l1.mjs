// a shared web address: what stands in the address bar, what a reload and Back do with it
import { reader, check, note, done, sleep, openWeb, card, line, webUp, cardUp, row } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', q = '?p=bible:john:3:16&web=verses:3'] = process.argv;
const r = await reader({ engine, build });
const st = () => r.page.evaluate(() => ({ url: location.pathname + location.search, state: JSON.stringify(history.state), len: history.length, title: document.title }));
await openWeb(r, q);
note('opened ', line(await card(r)), await st());
await r.page.reload({ waitUntil: 'load' }); await r.up(); await sleep(2500);
note('reload ', line(await card(r)), await st()); await r.shot('webb-l1-reload');
await r.page.reload({ waitUntil: 'load' }); await r.up(); await sleep(2500);
note('again  ', line(await card(r)), await st());
// leave the web by its own Back arrow(s)
for (let i = 0; i < 3; i++) { await r.press('Back', { within: '.sw-topbar', soft: true, after: 900, wait: 900 }); const c = await card(r); note('Back', i + 1, line(c), await st()); if (c.screen !== 'web') break; }
await r.shot('webb-l1-left');
// open the link in the same tab a second time, as a chat's link does when the tab is reused
await openWeb(r, '?p=bible:romans:8:28&web=verse', { card: false, ms: 2500 }); note('another link', line(await card(r)), await st());
await r.page.goBack({ timeout: 4000 }).catch((e) => note('goBack', e.message.slice(0, 60))); await sleep(2500);
note('browser Back', line(await card(r)), await st()); await r.shot('webb-l1-back');
await r.page.goForward({ timeout: 4000 }).catch((e) => note('goForward', e.message.slice(0, 60))); await sleep(2500);
note('Forward', line(await card(r)), await st());
note('errors', r.errors);
await done();
