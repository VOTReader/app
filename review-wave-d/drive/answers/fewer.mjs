// the gap between a section's "Show fewer" pill and the line after it, on both builds
import { reader, note, done, sleep, open, settle, setFold } from './kit.mjs';
const T = 'regarding-what-is-an-abomination-to-the-lord';
for (const build of ['d', 'main']) {
  const r = await reader({ engine: 'chromium', build }); await setFold(r, T, []); await open(r, T, 1, 1500); await settle(r);
  for (const k of [0, 1, 2]) { const b = r.page.locator('.pager-page.is-active .ans-topic button[aria-expanded=false], .ans-topic button[aria-expanded=false]').filter({ hasText: /^Show/ }).first(); await b.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(200); await b.click(); await sleep(500); }
  note(build, JSON.stringify(await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active') || document; return [...c.querySelectorAll('button[aria-expanded=true]')].filter((b) => /fewer/.test(b.textContent)).map((b) => { const q = b.getBoundingClientRect(); const tw = document.createTreeWalker(c, 4); let next = null, seen = false, prev = null; for (let n; (n = tw.nextNode());) { if (!n.data.trim()) continue; const R = document.createRange(); R.selectNodeContents(n); const x = R.getClientRects()[0]; if (!x || !x.width) continue; if (b.contains(n)) { seen = true; continue; } if (!seen) { prev = [n.data.trim().slice(0, 30), Math.round(q.top - R.getBoundingClientRect().bottom)]; } else { next = [n.data.trim().slice(0, 30), Math.round(x.top - q.bottom)]; break; } } const kin = b.closest('.ans-fold-row, p, div'); const nx = b.parentElement.nextElementSibling; return { pill: b.textContent, h: Math.round(q.height), prev, next, box: nx && [nx.className, Math.round(nx.getBoundingClientRect().top - q.bottom)] }; }); })));
  await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active') || document; const b = [...c.querySelectorAll('button[aria-expanded=true]')].find((b) => /fewer/.test(b.textContent)); b.scrollIntoView({ block: 'center' }); }); await sleep(400); await r.shot('answers-fewer');
  await r.close();
}
await done();
