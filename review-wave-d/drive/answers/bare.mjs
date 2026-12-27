import { reader, note, done, sleep, open } from './kit.mjs';
const [engine, build] = process.argv.slice(2); const T = 'regarding-spiritual-gifts'; const r = await reader({ engine, build }); await open(r, T, 1, 1500);
const el = r.page.locator('.ans-topic [data-ans=bare]').first(); await el.waitFor(); await el.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(300); await r.shot('answers-bare-0'); await el.tap({ force: true }).catch((e) => note(String(e).slice(0, 200))); await sleep(2500); note(await r.where(), await r.top()); await r.shot('answers-bare-1'); await done();
