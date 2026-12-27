// a page opened by a friend's link and read to its end: is it ever marked read? And the same page opened from the app.
// how: 'still' nobody touches the first words; 'moves' the reader scrolls the first words with a finger while the app comes up
import { reader, check, note, done, sleep, st, readDown, readCount, goHome, contents, together } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = 'still,moves,again', ms = '2600'] = process.argv.slice(2);
const K = 'v1:volume-two:three-aspects', T = 'As God Is Three Aspects', V = /^Volume Two/;
const seen = () => { window.__found = []; const q = Element.prototype.querySelectorAll; Element.prototype.querySelectorAll = function (s) { const o = q.call(this, s); if (s === '[data-hl-key],[data-read-seg]' && window.__found.length < 40) window.__found.push('inert:' + !!this.closest('[inert]') + ' blocks:' + [...o].filter((e) => !e.closest('[inert]')).length); return o; }; };
const one = (how) => async () => { const o = ['# ' + engine + ' ' + build + ' ' + how]; const r = await reader({ engine, build }); await r.ctx.addInitScript(seen);
  if (how === 'moves') {
    const go = r.page.goto('/index.html?p=letter:three-aspects:0', { waitUntil: 'commit' }); await go;
    await r.page.waitForFunction(() => window.__votOpening && window.__votOpening.words, null, { timeout: 20000 });
    // a finger that scrolls the first words a little, ten times, 200 ms apart
    for (let i = 0; i < 12; i++) { await r.page.evaluate(() => { const o = window.__votOpening; if (o && o.words) { o.words.dispatchEvent(new Event('touchstart')); o.words.scrollTop += 25; o.words.dispatchEvent(new Event('touchend')); } }); await sleep(180); }
    await r.page.waitForFunction(() => !window.__votOpening.el && document.querySelector('.pager-page.is-active .screen-scroll'), null, { timeout: 20000 }); await sleep(600);
  } else await r.go('?p=letter:three-aspects:0', 1500);
  const read = async () => { await readDown(r, { ms: +ms }); const t = Date.now(); let n = 0; while (Date.now() - t < 25000) { if ((n = await readCount(r, K))) break; await sleep(500); } return n ? 'marked itself READ after ' + (Date.now() - t) + ' ms at the end' : 'NOT READ after 25 s at the end'; };
  o.push(await read()); o.push('the tracker looked: ' + (await r.page.evaluate(() => window.__found)).join(' | ')); o.push(JSON.stringify(await st(r, K)) + ' row "' + await r.text('.pager-page.is-active .mark-read-row') + '"');
  o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify((await contents(r, V, T)).row));
  if (how === 'again') { await r.go('', 2500); await r.press(/^Home$/, { soft: true, quiet: true }); }
  await r.shot('letters-linkread-' + how); await r.close(); return o; };
await together(which.split(',').map(one));
await done();
