// nothing held: a slow phone or a slow line, Continue tapped as soon as it shows; does the letter open where he left it?
import { reader, check, note, done, sleep, at } from './kit.mjs';
const [, , build = 'fix', cpu = '6', mbit = '0', sw = 'block', q = '?p=letter:the-wide-path:1'] = process.argv;
const r = await reader({ engine: 'chromium', build, sw }); await r.go(q, 2500); await sleep(sw === 'allow' ? 12000 : 2500); await r.scroll(900); await sleep(2500); const l = await at(r); await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 1500, quiet: true });
const cdp = await r.ctx.newCDPSession(r.page); await cdp.send('Network.enable'); if (sw !== 'allow') await cdp.send('Network.clearBrowserCache'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
if (+mbit) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 100, downloadThroughput: +mbit * 125000, uploadThroughput: 90000 });
const t0 = Date.now(); await r.page.goto('/index.html', { waitUntil: 'commit', timeout: 60000 }); await r.page.waitForSelector('.home-half.home-now', { timeout: 60000 }); await sleep(250);
const b = await r.page.locator('.home-half.home-now').boundingBox(); const t1 = Date.now(); await r.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
let words = 0; for (let i = 0; i < 300 && !words; i++) { words = await r.page.evaluate(() => (/Home|VOTReader$/.test(document.title) && !document.querySelector('.letter-body p')) ? 0 : document.querySelector('.pager-page.is-active .letter-body p, .letter-body p') ? 1 : 0).catch(() => 0); if (!words) await sleep(100); }
const t2 = Date.now(); await sleep(5000); const t = await at(r); const inb = await r.page.evaluate(() => { const e = performance.getEntriesByType('resource').find((x) => /bundle-a-vot/.test(x.name)); return e && [Math.round(e.startTime), Math.round(e.responseEnd), Math.round((e.decodedBodySize || 0) / 1024) + ' KB']; });
check(Math.abs(t.top - l.top) < 40, `${build} cpu ${cpu} line ${mbit || 'full'} sw ${sw}`, JSON.stringify({ left: l.top, 'card shown after': t1 - t0, 'words after the tap': t2 - t1, 'opened at': [t.title, t.top], 'letters file': inb })); await done();
