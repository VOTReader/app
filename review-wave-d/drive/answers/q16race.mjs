// when the landing measures, is the running head there, and where does it hang?
import { reader, check, note, done, sleep, para, open, settle } from './kit.mjs';
const [engine = 'webkit', build = 'd', ns = '229,212,13,66', w = '390', scale = '1'] = process.argv.slice(2);
const T = process.env.T || 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, w: +w, scale: +scale });
await r.ctx.addInitScript(() => {
  window.__log = []; const t0 = performance.now();
  const say = (what, el, a) => { const h = document.querySelector('.ans-runhead'); window.__log.push([Math.round(performance.now() - t0), what, a && a.top != null ? Math.round(a.top) : '', el && Math.round(el.scrollTop), h ? h.className.replace('ans-runhead', 'rh') + ' ' + h.offsetHeight : 'NO HEAD', !!window.ANSWERS_META, [...document.querySelectorAll('.ans-topic')].length]); };
  const o = Element.prototype.scrollTo; Element.prototype.scrollTo = function (a, b) { if (this.classList.contains('screen-scroll')) say('scrollTo', this, a); return o.apply(this, arguments); };
  const v = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (a) { say('scrollIntoView', this.closest('.screen-scroll'), null); return v.apply(this, arguments); };
});
await r.ctx.addInitScript(() => { const t1 = performance.now(); const mo = new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.classList.contains('ans-runhead') || (n.querySelector && n.querySelector('.ans-runhead'))) window.__log.push([Math.round(performance.now() - t1), 'HEAD IN']); if (n.querySelector && (n.matches('.ans-reading,[data-hl-key]') || n.querySelector('.ans-reading [data-hl-key]')) && !window.__p) { window.__p = 1; window.__log.push([Math.round(performance.now() - t1), 'TEXT IN', !!n.closest('[inert]')]); } } }); mo.observe(document, { childList: true, subtree: true }); });
for (const n of ns.split(',').map(Number)) {
  await open(r, T, n, 1500); await settle(r);
  const p = await para(r, T, n); note(engine, build, n, 'top', p.top, 'head', p.headBottom, JSON.stringify(await r.page.evaluate(() => window.__log)));
}
await done();
