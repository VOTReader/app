// A folded topic with one section open, read in it; the app opened again (details in time, or late): the same words at the same place? args engine build scale waits open-section
import { reader, check, note, done, sleep, setFold, settle, holdMeta, metaIn, lineAt } from './kit.mjs';
const [engine = 'chromium', build = 'next', scale = '1', waits = '0,1500', k = '4', into = '200'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const words = (r, y) => lineAt(r, y).then((l) => l && l.key.split(':').pop() + '+' + l.at + '@' + l.y);
const kept = (r) => r.page.evaluate((T) => { const out = []; for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) { const n = s.key(i), v = s.getItem(n); if (/anchorKey/.test(v)) { const m = v.match(new RegExp('\\{[^{}]*"anchorKey":"[^"]*' + T + '[^"]*"[^{}]*\\}', 'g')); out.push(n + ' ' + (m ? m.join(' ') : '-')); } } return out.join(' || '); }, T);
for (const wait of waits.split(',').map(Number)) {
  const r = await reader({ engine, build, scale: +scale }); await setFold(r, T, [+k]); await r.go('?p=wtlb:' + T + ':0', 1500);
  await r.page.evaluate(({ k, into }) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const f = document.querySelectorAll('.pager-page.is-active .ans-fold')[k]; c.scrollTop += f.getBoundingClientRect().top + into; }, { k: +k, into: +into }); await sleep(1200);
  const was = await lineAt(r, 300), w0 = [await words(r, 120), await words(r, 300), await words(r, 600)]; note('kept:', (await kept(r)).slice(0, 700));
  const h = wait ? await holdMeta(r) : null; await r.go('', wait || 2200); await settle(r); const w1 = [await words(r, 120), await words(r, 300), await words(r, 600)];
  if (h) { h.let('ok'); await metaIn(r).catch(() => note('no details')); await sleep(1800); await settle(r); }
  const now = await lineAt(r, 300), w2 = [await words(r, 120), await words(r, 300), await words(r, 600)];
  check(now && was && now.key === was.key && Math.abs(now.at - was.at) < 60, [engine, build, scale, 'opened again, details +' + wait].join(' '), ['left at', w0.join(' '), '| plain', w1.join(' '), '| at last', w2.join(' ')].join(' ')); await r.shot('answers-reopen-' + build + '-' + wait); await r.close();
}
await done();
