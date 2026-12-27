// as on the live site: a friend's link, its first words at once, the app coming up under them; read to its end: is it marked read?
import { reader, note, done, sleep, st, readDown, readCount, goHome, contents, together } from './kit.mjs';
import { firstWords, serveFirst } from './first.mjs';
const [engine = 'chromium', build = 'd', which = 'still,moves', ms = '2600', cpu = '1', KEY = 'letter:three-aspects:0', K = 'v1:volume-two:three-aspects'] = process.argv.slice(2);
const T = 'As God Is Three Aspects', V = /^Volume Two/;
const F = await firstWords(engine, build, KEY);
const seen = () => { window.__found = []; const q = Element.prototype.querySelectorAll; Element.prototype.querySelectorAll = function (s) { const o = q.call(this, s); if (s === '[data-hl-key],[data-read-seg]' && window.__found.length < 40) window.__found.push('inert:' + !!this.closest('[inert]') + ' blocks:' + [...o].filter((e) => !e.closest('[inert]')).length); return o; }; };
const one = (how) => async () => { const o = ['# ' + engine + ' ' + build + ' ' + how]; const r = await reader({ engine, build }); await r.ctx.addInitScript(seen); await serveFirst(r, F);
  if (+cpu > 1 && engine === 'chromium') { const c = await r.ctx.newCDPSession(r.page); await c.send('Emulation.setCPUThrottlingRate', { rate: +cpu }); }
  const t0 = Date.now(); await r.page.goto('/index.html?p=' + KEY, { waitUntil: 'commit' });
  await r.page.waitForFunction(() => window.__votOpening && window.__votOpening.words, null, { timeout: 20000 }); o.push('first words after ' + (Date.now() - t0) + ' ms');
  if (how === 'moves') { const t1 = Date.now(); let n = 0; while (Date.now() - t1 < 12000) { const up = await r.page.evaluate(() => { const o = window.__votOpening; if (!o || !o.el) return false; o.words.dispatchEvent(new Event('touchstart')); o.words.scrollTop += 6; o.words.dispatchEvent(new Event('touchend')); return !!document.querySelector('#root .pager-page.is-active .screen-scroll'); }); if (up) n++; if (n > 8) break; await sleep(180); } o.push('moved a little for 1.6 s after the app stood behind'); }
  await r.page.waitForFunction(() => window.__votOpening && !window.__votOpening.el && document.querySelector('.pager-page.is-active .screen-scroll'), null, { timeout: 30000 }); o.push('the app took over after ' + (Date.now() - t0) + ' ms'); await sleep(2600);
  await readDown(r, { ms: +ms }); const t = Date.now(); let n = 0; while (Date.now() - t < 25000) { if ((n = await readCount(r, K))) break; await sleep(500); }
  o.push(n ? 'marked itself READ after ' + (Date.now() - t) + ' ms at the end' : 'NOT READ after 25 s at the end'); o.push('the tracker looked: ' + (await r.page.evaluate(() => window.__found)).join(' | ')); o.push(JSON.stringify(await st(r, K)) + ' row "' + await r.text('.pager-page.is-active .mark-read-row') + '"');
  await r.shot('letters-linkread-' + how); o.push('home: ' + await goHome(r)); if (KEY.startsWith('letter:three')) o.push('contents: ' + JSON.stringify((await contents(r, V, T)).row)); await r.close(); return o; };
await together(which.split(',').map(one));
await done();
