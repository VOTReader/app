// which blocks the read tracker finds, every time it looks for them anew
import { reader, note, done, sleep, st, readDown, readCount } from './kit.mjs';
const [engine = 'webkit', build = 'd', path = '?p=letter:three-aspects:0', K = 'v1:volume-two:three-aspects', ms = '2600', wait = '24000'] = process.argv.slice(2);
const r = await reader({ engine, build });
await r.ctx.addInitScript(() => { window.__found = []; const q = Element.prototype.querySelectorAll; Element.prototype.querySelectorAll = function (s) { const o = q.call(this, s); if (s === '[data-hl-key],[data-read-seg]' && window.__found.length < 40) window.__found.push(Math.round(performance.now()) + ' ' + (this.className || this.tagName) + ' inert:' + !!this.closest('[inert]') + ' -> ' + [...o].filter((e) => !e.closest('[inert]')).map((e) => (e.getAttribute('data-hl-key') || 'seg:' + e.getAttribute('data-read-seg')) + '=' + e.textContent.trim().split(/\s+/).filter(Boolean).length + 'w').join(', ').slice(0, 300)); return o; }; });
await r.go(path, 1500);
await readDown(r, { ms: +ms }); const t = Date.now(); let read = 0; while (Date.now() - t < +wait) { if ((read = await readCount(r, K))) break; await sleep(500); }
note(await r.page.evaluate(() => window.__found));
note('====', engine, build, 'read count', read, 'after', Date.now() - t, 'ms at the end', await st(r, K));
await done();
