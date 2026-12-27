/* the web's own box, frame by frame, while "Your path" slides in: does anything scroll or shift? */
import { reader, note, done, sleep, openWeb, goReal, goRow, slid, settled } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build, w, h] = a.split(':');
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } });
  await openWeb(r); await goReal(r, 'John 3:16'); await goRow(r, 0); await slid(r); await settled(r);
  const rec = async (what, act) => {
    await r.page.evaluate(() => { const root = document.querySelector('.sw-root'); window.__f = []; window.__go = true; const t0 = performance.now();
      const f = () => { if (!window.__go) return; const c = document.querySelector('.sw-root canvas'); const p = document.querySelector('.sw-panel'); const cr = c.getBoundingClientRect(), pr = p && p.getBoundingClientRect(); const sc = []; for (let e = p || c; e; e = e.parentElement) if (e.scrollLeft || e.scrollTop) sc.push((e.className || e.tagName).toString().slice(0, 30) + ' ' + e.scrollLeft + ',' + e.scrollTop); window.__f.push([Math.round(performance.now() - t0), [cr.left, cr.top, cr.width, cr.height].map(Math.round).join(), pr ? [pr.left, pr.top, pr.width, pr.height].map(Math.round).join() : '-', sc.join('; ')]); requestAnimationFrame(f); };
      requestAnimationFrame(f); });
    await act(); await sleep(900);
    const f = await r.page.evaluate(() => { window.__go = false; return window.__f; });
    const out = []; let last = ''; for (const x of f) { const k = x.slice(1).join('|'); if (k !== last) out.push(x.join(' | ')); last = k; }
    note(a, what, f.length + ' frames, ' + out.length + ' different', ...out.slice(0, 14));
  };
  await rec('Your path', () => r.press(/^Your path/, { after: 0, quiet: true, soft: true }));
  await r.close();
}
await done();
