// every topic: is it wider than the phone? args engine build w scale from to
import { reader, check, note, done, sleep, open } from './kit.mjs';
import { ANSWERS } from './data.mjs';
const [engine, build, w = '320', scale = '1', from = '0', to = '62'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: 700, scale: +scale }); await open(r, 'regarding-prayer', 1, 1500); let bad = 0; const t0 = Date.now();
await r.page.evaluate(() => { const t = document.createElement('style'); t.textContent = '*{scroll-behavior:auto!important}'; document.head.append(t); });
for (const e of ANSWERS.filter((e) => /^(regarding-prayer|regarding-the-first-and-second-harvest|regarding-what-is-an-abomination-to-the-lord|false-doctrines-within-the-churches-of-men-regarding|regarding-the-holidays-of-men)$/.test(e.id))) {
  await r.page.evaluate((k) => window.__votOpenSharedPassage(k), 'wtlb:' + e.id + ':0'); const ok = await r.page.waitForFunction((id) => { const p = document.querySelector('.pager-page.is-active'); return p && p.querySelector('.ans-topic [data-hl-key^="wtlb:' + id + ':"]'); }, e.id, { timeout: 9000 }).then(() => 1, () => 0); if (!ok) { note('did not open', e.id); continue; } await sleep(180);
  const m = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const W = innerWidth, out = []; for (const e of c.querySelectorAll('*')) { const b = e.getBoundingClientRect(); if (!(b.width > 0) || (b.right <= W + 1.5 && b.left >= -1.5)) continue; if (e.closest('svg,.sr-only')) continue; let p = e.parentElement, cut = false; while (p && p !== c) { if (/hidden|auto|scroll|clip/.test(getComputedStyle(p).overflowX)) { cut = true; break; } p = p.parentElement; } if (!cut) out.push([(e.className || e.tagName) + '', Math.round(b.left), Math.round(b.right), (e.textContent || '').slice(0, 40)]); } return { over: c.scrollWidth - c.clientWidth, out: out.slice(0, 3) }; });
  if (m.over > 1 || m.out.length) { bad++; note('WIDE', e.id, JSON.stringify(m)); }
}
note(build, engine, w, scale, +to - +from, 'topics', bad, 'wide', Math.round((Date.now() - t0) / 1000) + ' s', [...new Set(r.errors)].filter((e) => !/404/.test(e))); await done();
