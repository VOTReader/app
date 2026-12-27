// Back pressed several times in a row, faster than the web flies; and how long one Back takes to land
import { reader, check, note, done, sleep, fromHome, goTo, card, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', gap = '300', times = '4', how = 'phone'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r);
const places = ['John 3:16', 'Isaiah 53:5', 'Genesis 1:1', 'Romans 8:28', 'Psalm 23:1', 'Revelation 22:20'];
for (const p of places) { await goTo(r, p); await cardUp(r, 300); }
const title = async () => (await card(r)).title || '(no card)';
note('stands at', await title(), (await card(r)).path);
const press = () => (how === 'phone' ? r.page.evaluate(() => window.handleAndroidBack()) : how === 'browser' ? r.page.evaluate(() => history.back()) : r.press('Back', { within: '.sw-topbar', after: 0, quiet: true }));
// one Back alone: the time until the card has changed
{ const was = await title(), t = Date.now(); await press(); while (Date.now() - t < 15000 && (await title()) === was) await sleep(40); note('one Back:', was, '→', await title(), Date.now() - t, 'ms'); }
await sleep(800);
const from = await title();
for (let i = 0; i < +times; i++) { await press(); await sleep(+gap); }
let last = '', t = Date.now(); while (Date.now() - t < 6000) { const n = await title(); if (n !== last) { note('  ', Date.now() - t, 'ms after the last press:', n); last = n; } await sleep(60); }
note(build, engine, `${times} presses ${gap} ms apart from`, from, '→', await title(), '| the way was', places.join(' > '));
note('errors', r.errors);
await done();
