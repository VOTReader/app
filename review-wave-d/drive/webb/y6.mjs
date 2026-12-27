import { reader, check, note, done, sleep, card, line, openWeb } from './kit.mjs';
const [, , engine = 'webkit', build = 'd', q = '?p=bible:john:3:16&web=verse', w = '1280', h = '800'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h });
await r.page.addInitScript(() => { window.__f = []; const t0 = performance.now(); const F = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (o) { const before = document.activeElement; F.call(this, o); const cs = getComputedStyle(this); window.__f.push([Math.round(performance.now() - t0), this.tagName + '.' + String(this.className).slice(0, 24), 'tab ' + this.getAttribute('tabindex'), 'conn ' + this.isConnected, cs.visibility, cs.display, 'inert ' + !!this.closest('[inert]'), 'hidden ' + !!this.closest('[hidden]'), 'took ' + (document.activeElement === this), 'was ' + (before && before.tagName + '.' + String(before.className).slice(0, 20)), document.documentElement.className].join(' ')); }; });
await openWeb(r, q, { ms: 1500 });
note((await r.page.evaluate(() => window.__f)).join('\n     '));
await done();
