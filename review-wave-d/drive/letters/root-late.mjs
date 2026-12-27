// On a slow line a page's text comes late: does the tracker take the page for one block meanwhile?
import { reader, note, done, sleep } from '../lib.mjs';
const [build = 'fix'] = process.argv.slice(2);
const seen = () => { window.__found = []; const q = Element.prototype.querySelectorAll; Element.prototype.querySelectorAll = function (s) { const o = q.call(this, s); if (s === '[data-hl-key],[data-read-seg]' && window.__found.length < 200) window.__found.push([!!this.closest('[inert]'), [...o].filter((e) => !e.closest('[inert]')).length, o.length, this.textContent.trim().split(/\s+/).filter(Boolean).length].join(' ')); return o; }; };
const PAGES = ['letter:three-aspects:0', 'bible:psalms:117:1', 'study:matthew-5:3', 'letter:purity-ch1:0', 'wtlb:who-do-you-serve:0', 'answers:prayer'];
await Promise.all(PAGES.map(async (p) => {
  const r = await reader({ engine: 'chromium', build }); await r.ctx.addInitScript(seen);
  await r.go('', 2500);   // the app is here; now its big files come slowly
  const c = await r.ctx.newCDPSession(r.page); await c.send('Network.enable'); await c.send('Network.setCacheDisabled', { cacheDisabled: true }); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 1800 * 1024, uploadThroughput: 100 * 1024 });
  await r.page.goto('/index.html?p=' + p, { waitUntil: 'commit', timeout: 60000 }).catch((e) => note(p, e.message.slice(0, 80))); await sleep(20000);
  const a = await r.page.evaluate(() => (window.__found || []).splice(0));
  note(build, p, 'inert/count/all/words:', a.filter((x, i) => x !== a[i - 1]).join(' | '), '|', await r.page.title()); await r.close();
}));
await done();
