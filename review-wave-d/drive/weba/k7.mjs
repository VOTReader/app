/* real taps only: does the web stay on the glass as cards open? WebKit (and Chromium) */
import { reader, check, note, done, sleep, jclick, settled } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));   // engine:build:w:h
const init = () => {
  window.__log = []; const t0 = performance.now();
  const say = (s) => window.__log.push(Math.round(performance.now() - t0) + ' ' + s);
  const f = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (o) { const r = document.querySelector('.sw-root'); f.call(this, o); say('focus ' + (this.className || this.tagName).toString().slice(0, 40) + (o && o.preventScroll ? ' PS' : ' plain') + ' tf ' + (this.style ? this.style.transform : '')); };
  const s = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (o) { s.call(this, o); say('sIV ' + (this.className || this.tagName).toString().slice(0, 30)); };
  document.addEventListener('scroll', (e) => { const t = e.target; if (t.classList && t.classList.contains('sw-root')) say('ROOT SCROLLED ' + t.scrollLeft + ',' + t.scrollTop); }, true);
};
for (const [engine, build, w, h] of runs) {
  const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true }, init });
  await r.go('', 700); await r.press(/^(The )?Scripture Web/, { after: 200, wait: 15000 });
  await r.page.waitForFunction(() => document.querySelector('.sw-wfilters') && !document.querySelector('.sw-loading'), null, { timeout: 60000 }); await sleep(700);
  const take = () => r.page.evaluate(() => { const l = window.__log; window.__log = []; return l; });
  const at = () => r.page.evaluate(() => { const e = document.querySelector('.sw-root'); return e.scrollLeft; });
  const go = async (q, enter) => { await r.press(/^Go to a book/, { after: 300, quiet: true }); await r.page.keyboard.type(q); await sleep(300); await take(); if (enter) await r.page.keyboard.press('Enter'); else await r.tapEl('.sw-goto-row', { nth: 0, after: 0 }); await sleep(900); await settled(r); };
  await take();
  const out = {};
  await go('John 3:16', false); out.goTap = [await at(), await take()];
  await r.press(/^Close$/, { after: 600, within: '.sw-panel', quiet: true });
  await go('Romans 5:8', true); out.goEnter = [await at(), await take()];
  await r.press(/^Close$/, { after: 600, within: '.sw-panel', quiet: true }); await take();
  await r.press(/^Your path/, { after: 900, quiet: true }); await settled(r); out.path = [await at(), await take()];
  await r.press(/^Close$/, { after: 600, within: '.sw-panel', quiet: true, soft: true, wait: 1500 }) ; await take();
  await r.press(/^Filters/, { after: 900, quiet: true }); out.filters = [await at(), await take()];
  await r.press(/^Close the filters/, { after: 600, quiet: true }); await take();
  await r.press(/^List$/, { after: 900, quiet: true }); out.list = [await at(), await take()];
  for (const k of Object.keys(out)) note(tag, k, out[k][0], out[k][1].slice(0, 9));
  await r.close();
}
await done();
