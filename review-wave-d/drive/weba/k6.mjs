/* what scrolls .sw-root in WebKit as a panel opens? */
import { reader, check, note, done, sleep, P, goTo, jclick } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));   // engine:build:w:h
const init = () => {
  window.__log = []; const t0 = performance.now();
  const say = (s) => window.__log.push(Math.round(performance.now() - t0) + ' ' + s);
  const f = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (o) { const r = document.querySelector('.sw-root'); const b = r ? r.scrollLeft : -1; f.call(this, o); say('focus ' + (this.className || this.tagName).toString().slice(0, 40) + ' ' + JSON.stringify(o || null) + ' root ' + b + '->' + (r ? r.scrollLeft : -1) + ' tf ' + (this.style ? this.style.transform : '')); };
  const s = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (o) { const r = document.querySelector('.sw-root'); const b = r ? r.scrollLeft : -1; s.call(this, o); say('scrollIntoView ' + (this.className || this.tagName).toString().slice(0, 40) + ' ' + JSON.stringify(o || null) + ' root ' + b + '->' + (r ? r.scrollLeft : -1)); };
  document.addEventListener('scroll', (e) => { const t = e.target; say('scroll ev ' + (t.className || t.nodeName) + ' ' + t.scrollLeft + ',' + t.scrollTop); }, true);
};
for (const [engine, build, w, h] of runs) {
  const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true }, init });
  const A = P(r.page, 'A'); await A.web();
  const take = () => r.page.evaluate(() => { const l = window.__log; window.__log = []; return l; });
  const at = () => r.page.evaluate(() => document.querySelector('.sw-root').scrollLeft);
  await take();
  for (let i = 0; i < 3; i++) {
    await r.page.evaluate(() => document.querySelector('.sw-wfilters').click()); await sleep(700); note(tag, 'filters', i, await at(), (await take()).slice(0, 12)); await jclick(r, '.sw-filter-close'); await sleep(500); await take();
    await r.page.evaluate(() => document.querySelector('.sw-wlist').click()); await sleep(700); note(tag, 'list', i, await at(), (await take()).slice(0, 12)); await jclick(r, '.sw-sheet-close'); await sleep(500); await take();
  }
  await r.close();
}
await done();
