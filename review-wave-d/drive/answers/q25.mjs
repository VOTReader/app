// is any Answers screen wider than the phone? args engine build w scale theme
import { reader, check, note, done, sleep, open, toAnswers, settle } from './kit.mjs';
const [engine, build, w = '320', scale = '1', theme = 'dark', part = 'all'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: 700, scale: +scale, theme });
const wide = (what) => r.page.evaluate((what) => {
  const c = [...document.querySelectorAll('.pager-page.is-active .screen-scroll, .screen-scroll')].filter((x) => !x.closest('[inert]') && x.getClientRects().length); const W = innerWidth; const out = [];
  const roots = [...document.querySelectorAll('[role=dialog]')].filter((x) => x.getClientRects().length); const scs = [...c, ...roots, ...roots.flatMap((x) => [...x.querySelectorAll('*')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)))];
  let over = document.documentElement.scrollWidth - W; for (const s of scs) over = Math.max(over, s.scrollWidth - s.clientWidth);
  for (const root of [...c, ...roots]) for (const e of root.querySelectorAll('*')) { const b = e.getBoundingClientRect(); if (!(b.width > 0) || b.right <= W + 1.5 && b.left >= -1.5) continue; if (e.closest('[hidden],svg,.sr-only,.visually-hidden')) continue; let p = e.parentElement, cut = false; while (p && p !== root) { const o = getComputedStyle(p); if (/hidden|auto|scroll|clip/.test(o.overflowX)) { cut = true; break; } p = p.parentElement; } if (!cut) out.push([(e.className || e.tagName) + '', Math.round(b.left), Math.round(b.right), (e.textContent || '').slice(0, 30)]); }
  // words cut inside their own box
  const cutw = []; for (const root of [...c, ...roots]) for (const e of root.querySelectorAll('button,a,h1,h2,h3,span,p')) { if (e.closest('[hidden]') || !e.childNodes.length || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue; const cs = getComputedStyle(e); if (/hidden|clip/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) cutw.push([(e.className || e.tagName) + '', e.scrollWidth, e.clientWidth, (e.textContent || '').slice(0, 30)]); }
  return { what, over, out: out.slice(0, 4), cut: cutw.slice(0, 3) };
}, what);
const say = async (what, shot) => { const m = await wide(what); check(m.over <= 1 && !m.out.length, `${build} ${engine} ${w}/${scale} ${what}`, m.over > 1 || m.out.length ? JSON.stringify([m.over, m.out]) : ''); if (m.cut.length) note('    cut:', JSON.stringify(m.cut)); if (shot) await r.shot('answers-q25-' + shot); };
if (part === 'all' || part === 'home') {
  await r.go('', 1500); await toAnswers(r); await sleep(700); await say('Answers home', 'home');
  for (const g of [/^The churches/, /^Scripture & doctrine/, /^Signs of this generation/]) { await r.press(g, { soft: true, after: 500 }); await say('group opened ' + g); } await r.shot('answers-q25-group-open');
  await r.scroll(0); await r.press(/^More questions/, { after: 700 }); await say('More questions', 'more'); await r.page.keyboard.press('Escape'); await sleep(600);
  await r.press(/^3\. You Shall Not Take|^III|Name of The Lord Your God in Vain/, { soft: true, after: 900 }); await say('a commandment', 'cmd'); await r.page.keyboard.press('Escape'); await sleep(600);
  await r.press(/^A–Z/, { after: 900 }); await say('A–Z', 'az'); await r.press(/^By group/, { soft: true, after: 700 });
  for (const q of ['pride', 'jesus christ of latter day saints', 'zzqx', 'sabath']) { await r.scroll(0); const b = r.page.locator('#ans-q'); await b.fill(q); await sleep(1500); await say('results for ' + q, 'res-' + q.slice(0, 6)); await b.fill(''); await sleep(500); }
  await r.page.evaluate(() => document.activeElement.blur()); await sleep(200); await r.page.evaluate(() => localStorage.setItem('vot-answers-recent', JSON.stringify(['the church of jesus christ of latter day saints and their prophets', 'antidisestablishmentarianismandthensome', 'hell']))); await r.page.locator('#ans-q').focus(); await sleep(500); await say('recent searches', 'recent'); await r.page.evaluate(() => document.activeElement.blur()); await sleep(300);
  await r.press(/^Charts and videos/, { after: 1200 }); await say('Charts and videos', 'media'); await r.press(/^Back/, { after: 900 });
}
await done();
