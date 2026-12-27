// the browser's Back and then its Forward, in the web
import { reader, check, note, done, sleep, card, line, cardUp, fromHome, goTo } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r);
for (const q of ['John 3:16', 'Romans 5:8', 'Isaiah 53:5']) { await goTo(r, q); await cardUp(r, 400); }
const h = () => r.page.evaluate(() => history.length + ' ' + JSON.stringify(history.state));
const go = async (n) => { await r.page.evaluate((n) => history.go(n), n); await sleep(1800); note(build, engine, n < 0 ? 'browser Back' : 'browser Forward', '→', line(await card(r)), '|', await h()); };
note('at', line(await card(r)), '|', await h());
await go(-1); await go(1); await go(-1); await go(1); await go(1); await go(-1); await go(-1); await go(-1);
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
