// nothing held: a cold start, Answers opened, the question typed at a thumb's pace, the processor slowed as a phone's; what stands there 1, 5, 15 s later
import { reader, check, note, done, sleep } from './lib.mjs';
const [, , build = 'fix', cpu = '4', words = 'what happens when we die', pace = '90', net = ''] = process.argv;
const r = await reader({ engine: 'chromium', build }); const cdp = await r.ctx.newCDPSession(r.page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
if (net) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: +net * 125000, uploadThroughput: 90000 }); }
await r.go('', 300); const ready = () => r.page.evaluate(() => { try { return !!(window.VotSearchMini && VotSearchMini.isCurrent()); } catch (_e) { return false; } });
const say = () => r.page.evaluate(() => { const box = document.querySelector('.ans-results') || document.querySelector('.ans-page'); return { n: document.querySelectorAll('.ans-res').length, said: box ? box.innerText.replace(/\s+/g, ' ').slice(0, 80) : document.title }; });
const t0 = Date.now(); await r.press(/Answers Only God Can Give/, { after: 300, wait: 20000, soft: true }); await r.page.waitForSelector('#ans-q', { timeout: 40000 }); const t1 = Date.now();
const b = await r.page.locator('#ans-q').boundingBox(); await r.page.touchscreen.tap(b.x + 60, b.y + b.height / 2); await sleep(500); for (const ch of words) { await r.page.keyboard.type(ch); await sleep(+pace); }
const t2 = Date.now(); await sleep(1000); note(build, 'cpu', cpu, 'net', net || '-', 'Answers after', t1 - t0, 'typed by', t2 - t0, 'engine', await ready(), JSON.stringify(await say()));
for (const w of [4000, 10000, 10000]) { await sleep(w); note('  ', Date.now() - t2, 'ms: engine', await ready(), JSON.stringify(await say())); }
await r.page.evaluate(() => document.activeElement.blur()); await sleep(2500); note('   keyboard away', JSON.stringify(await say())); await done();
