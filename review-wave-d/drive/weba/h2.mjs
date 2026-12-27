/* Filters opened by the pill (tap, and by the keyboard), closed by x / Escape: who has the keyboard after, and do the web's keys answer? */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
const F = (r) => r.page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'BODY' : a.classList.contains('sw-root') ? 'root' : (a.getAttribute('aria-label') || a.textContent.trim()).slice(0, 34) + ' .' + a.className.toString().split(' ').slice(-1); });
const init = () => { window.__f = []; document.addEventListener('focusin', (e) => window.__f.push('in:' + (e.target.className || e.target.tagName).toString().slice(0, 28)), true); document.addEventListener('focusout', (e) => window.__f.push('out:' + (e.target.className || e.target.tagName).toString().slice(0, 28)), true); };
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true }, init }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  await openWeb(r); await r.tapEl('.sw-wfilters', { after: 500 }); await slid(r); await r.press(/^Far$/, { within: '.sw-filter-sheet', after: 300, quiet: true }); await r.tapEl('.sw-filter-close', { after: 600 }); await slid(r);
  for (const [by, close] of [['tap', 'x'], ['key', 'x'], ['key', 'Escape'], ['key', 'x by key']]) {
    await r.page.evaluate(() => { window.__f = []; });
    if (by === 'tap') await r.tapEl('.sw-filter-pill-body', { after: 600 }); else { await r.page.evaluate(() => document.querySelector('.sw-filter-pill-body').focus()); await r.page.keyboard.press('Enter'); await sleep(600); }
    await slid(r); const inn = await F(r);
    if (close === 'x') await r.tapEl('.sw-filter-close', { after: 600 }); else if (close === 'Escape') { await r.page.keyboard.press('Escape'); await sleep(600); } else { await r.page.evaluate(() => document.querySelector('.sw-filter-close').focus()); await r.page.keyboard.press('Enter'); await sleep(600); }
    await slid(r); const after = await F(r); const c0 = await cam(r); await r.page.keyboard.press('+'); await sleep(500); const c1 = await cam(r); await r.page.keyboard.press('-'); await sleep(500);
    note(tag, `pill by ${by}, closed by ${close}: open → ${inn}; after → ${after}; "+" ${c1.ppv > c0.ppv * 1.2 ? 'zooms' : 'DOES NOTHING'}`, await r.page.evaluate(() => window.__f.slice(0, 14)));
  }
  await r.close();
}
await done();
