// one source door by the finger: args engine build w scale  topic|paragraph|words ...
import { reader, check, note, done, sleep, open, settle } from './kit.mjs';
const [engine, build, w, scale, ...list] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale });
const find = (words) => r.page.evaluate((words) => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const tw = document.createTreeWalker(c, 4); let flat = '', map = []; for (let n; (n = tw.nextNode());) { if (n.parentElement.closest('.fn-ref')) continue; for (let i = 0; i < n.data.length; i++) { flat += n.data[i]; map.push([n, i]); } } const i = flat.indexOf(words); const m = c.querySelector('.mini-title'); const mb = m && m.getBoundingClientRect(); const cr = c.getBoundingClientRect(); if (i < 0) return { y: null, title: (c.querySelector('h1') || {}).innerText, top: Math.round(c.scrollTop) }; const R = document.createRange(); R.setStart(map[i][0], map[i][1]); R.setEnd(map[i][0], map[i][1] + 1); return { y: Math.round(R.getBoundingClientRect().top), band: Math.round(mb ? mb.bottom : cr.top), bottom: Math.round(cr.bottom), top: Math.round(c.scrollTop), title: (c.querySelector('h1') || {}).innerText, led: document.querySelectorAll('[data-led-to]').length }; }, words);
for (const x of list) {
  const [T, n, words] = x.split('|'); await open(r, T, +n, 900); await settle(r); const y0 = await r.top();
  await r.tapEl('.ans-topic [data-hl-key="wtlb:' + T + ':' + n + '"][data-ans=src], .ans-topic [data-hl-key="wtlb:' + T + ':' + n + '"] [data-ans=src]', { into: 'center', after: 300 }); const y1 = await r.top();
  await r.page.waitForFunction(() => !document.querySelector('.pager-page.is-active .ans-topic') && document.querySelector('.letter-body p'), null, { timeout: 8000 }).catch(() => note('no letter')); await sleep(1500);
  const f = await find(words); check(f.y != null && f.y >= f.band - 2 && f.y < f.bottom - 40, build + ' ' + T + ' ' + n, JSON.stringify(f)); await r.shot('answers-door-' + T.slice(0, 18) + '-' + n);
  await r.press(/^Back to/); await sleep(1200); const y2 = await r.top(); note('   Back: page at', y2, 'was', y0, y1);
}
note(r.errors.filter((e) => !/404/.test(e))); await done();
