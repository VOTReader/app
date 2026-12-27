import { reader, note, done, sleep, para, setFold, settle, holdMeta, metaIn } from './kit.mjs';
const [engine = 'chromium', build = 'next', scale = '1', n = '100'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, scale: +scale }); await setFold(r, T, []);
await r.ctx.addInitScript(({ key }) => {
  const log = (window.__log = []); const t0 = performance.now();
  const where = () => { const p = document.querySelector('.pager-page.is-active [data-hl-key="' + key + '"]'); if (!p) return 'no passage'; const b = p.getBoundingClientRect(); return Math.round(b.top) + (p.closest('[hidden]') ? ' hidden' : '') + ' h' + Math.round(b.height); };
  const secs = () => [...document.querySelectorAll('.pager-page.is-active .ans-fold')].map((f) => f.hasAttribute('hidden') ? '-' : 'O').join('');
  const say = (w) => log.push([Math.round(performance.now() - t0), w, where(), secs().replace(/-+/g, (m) => m.length + '-'), !!window.ANSWERS_META, (new Error().stack || '').split('\n').slice(2, 9).map((l) => (l.match(/at (\S+)/) || l.match(/^(\S*)@/) || [])[1]).join('<')]);
  const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  Object.defineProperty(Element.prototype, 'scrollTop', { ...d, set(v) { const was = d.get.call(this); d.set.call(this, v); if (this.matches('.screen-scroll')) say('scrollTop ' + Math.round(was) + ' > ' + Math.round(d.get.call(this))); } });
  for (const f of ['scrollTo', 'scrollBy']) { const o = Element.prototype[f]; Element.prototype[f] = function (...a) { const was = d.get.call(this); const x = o.apply(this, a); if (this.matches('.screen-scroll')) say(f + ' ' + JSON.stringify(a[0]) + ' ' + Math.round(was) + ' > ' + Math.round(d.get.call(this))); return x; }; }
  const s = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (...a) { say('before scrollIntoView ' + this.className); const x = s.apply(this, a); say('after scrollIntoView'); return x; };
}, { key: 'wtlb:' + T + ':' + n });
const h = await holdMeta(r); await r.go('?p=wtlb:' + T + ':' + n, 0); await sleep(1500); h.let('ok'); await metaIn(r); await sleep(1500); await settle(r);
for (const l of await r.page.evaluate(() => window.__log)) note(...l); note('end', JSON.stringify(await para(r, T, n))); await done();
