// who moves the page when the app is opened again in a folded topic and its details come late? args engine build scale wait
import { reader, note, done, sleep, setFold, settle, holdMeta, metaIn, lineAt } from './kit.mjs';
const [engine = 'chromium', build = 'next', scale = '1', wait = '1500'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, scale: +scale }); await setFold(r, T, [4]); await r.go('?p=wtlb:' + T + ':0', 1500);
await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const f = document.querySelectorAll('.pager-page.is-active .ans-fold')[4]; c.scrollTop += f.getBoundingClientRect().top + 200; }); await sleep(1200);
note('left', JSON.stringify(await lineAt(r, 300)), await r.top());
await r.ctx.addInitScript(() => {
  const log = (window.__log = []); const t0 = performance.now();
  const secs = () => [...document.querySelectorAll('.pager-page.is-active .ans-fold')].map((f) => f.hasAttribute('hidden') ? '-' : 'O').join('');
  const say = (w) => log.push([Math.round(performance.now() - t0), w, secs().replace(/-+/g, (m) => m.length + '-'), !!window.ANSWERS_META, (new Error().stack || '').split('\n').slice(2, 9).map((l) => (l.match(/at (\S+)/) || l.match(/^(\S*)@/) || [])[1]).join('<')]);
  const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  Object.defineProperty(Element.prototype, 'scrollTop', { ...d, set(v) { const was = d.get.call(this); d.set.call(this, v); if (this.matches('.screen-scroll')) say('scrollTop ' + Math.round(was) + ' > ' + Math.round(d.get.call(this)) + ' (asked ' + Math.round(v) + ')'); } });
  for (const f of ['scrollTo', 'scrollBy']) { const o = Element.prototype[f]; Element.prototype[f] = function (...a) { const was = d.get.call(this); const x = o.apply(this, a); if (this.matches('.screen-scroll')) say(f + ' ' + JSON.stringify(a[0]) + ' ' + Math.round(was) + ' > ' + Math.round(d.get.call(this))); return x; }; }
  const s = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (...a) { say('before scrollIntoView ' + this.className); const x = s.apply(this, a); say('after scrollIntoView'); return x; };
});
const h = await holdMeta(r); await r.go('', 0); await sleep(+wait); note('plain', JSON.stringify(await lineAt(r, 300)), await r.top()); h.let('ok'); await metaIn(r); await sleep(1500); await settle(r);
let last = ''; for (const l of await r.page.evaluate(() => window.__log)) { const s = l.slice(1).join(' '); if (s !== last) note(...l); last = s; } note('end', JSON.stringify(await lineAt(r, 300)), await r.top()); await done();
