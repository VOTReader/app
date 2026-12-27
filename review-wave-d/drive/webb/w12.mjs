// Back while the path's list, the List or Filters is open; a new path started: what is marked, what does Back give; an earlier path opened again
import { reader, check, note, done, sleep, card, line, rows, openRow, rowAct, cardUp, fromHome, goTo } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', how = 'arrow'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r);
const say = async (x) => note(build, x.padEnd(44), '→', line(await card(r)));
const back = async () => { const was = line(await card(r)); if (how === 'phone') await r.page.evaluate(() => window.handleAndroidBack()); else if (how === 'browser') await r.page.evaluate(() => history.back()); else await r.press('Back', { within: '.sw-topbar', after: 0 }); const t = Date.now(); while (Date.now() - t < 3500 && line(await card(r)) === was) await sleep(60); await sleep(700); };
const along = async (re) => { const all = await rows(r); const i = all.findIndex((x) => re.test(x)); if (i < 0) throw new Error('no row ' + re + ' in ' + all.slice(0, 20).join(', ')); await openRow(r, i); await rowAct(r); return all[i]; };
await goTo(r, 'John 3:16'); await cardUp(r, 400); await say('row ' + await along(/^Romans 5:8/)); await say('row ' + await along(/^1 John 4:9|^John 15:13/));
await r.tapEl('.sw-pbar-path', { after: 800 }); await say('the path opened'); await back(); await say(how + ' Back with the path open');
await r.press(/^Filters/, { within: '.sw-wbot', after: 700 }); await back(); await say(how + ' Back with Filters open');
await r.press('Close', { within: '.sw-panel', soft: true, wait: 500, after: 700 }); await r.press(/^List/, { within: '.sw-wbot', after: 1000 }); note('   list up:', (await card(r)).list, (await r.names()).includes('Close the list')); await back(); await say(how + ' Back with the List open');
await r.press(/^(Your path|Back to)/, { soft: true, wait: 800, after: 1200 }); await say('the pill pressed');
if (!/OPEN/.test((await card(r)).path || '')) await r.tapEl('.sw-pbar-path', { after: 800 }).catch(() => {});
await r.press('Start a new path', { within: '.sw-panel', soft: true, wait: 900, after: 1000 }); await say('Start a new path');
await r.shot('webb-w12-new');
{ const all = await rows(r); note('   notes on its rows', all.filter((x) => /path|came/.test(x))); }
await goTo(r, 'Romans 5:8'); await cardUp(r, 500); await say('Go to Romans 5:8'); { const all = await rows(r); note('   notes on its rows', all.filter((x) => /path|came/.test(x))); }
await r.tapEl('.sw-pbar-path', { after: 800 }).catch(() => note('no path button')); note('   path card', await r.page.evaluate(() => (document.querySelector('.sw-panel') || { innerText: '' }).innerText.replace(/\s+/g, ' ').slice(0, 400))); await r.shot('webb-w12-earlier');
await back(); await say('Back'); await back(); await say('Back'); await back(); await say('Back');
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
