// the details come while a finger drags the page, and in the fling after it
import { reader, check, note, done, sleep, holdMeta, metaIn, lineAt, lineNow, live } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const T = 'regarding-pride';
for (const when of ['drag', 'fling']) {
  const r = await reader({ engine, build }); const m = await holdMeta(r);
  await r.go('?p=wtlb:' + T + ':1', 1800); await r.scroll(9000); await sleep(600);
  await r.page.evaluate(() => { window.__tr = []; const t0 = performance.now(); let M; Object.defineProperty(window, 'ANSWERS_META', { configurable: true, get: () => M, set: (v) => { M = v; window.__metaAt = Math.round(performance.now() - t0); } });
    const el = () => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const p = document.elementFromPoint(200, 420); const k = p && p.closest('[data-hl-key]'); return [Math.round(performance.now() - t0), Math.round(c.scrollTop), k ? k.getAttribute('data-hl-key').split(':').pop() + '@' + Math.round(k.getBoundingClientRect().top) : null]; };
    const tick = () => { const e = el(), L = window.__tr[window.__tr.length - 1]; if (!L || L[1] !== e[1]) window.__tr.push(e); requestAnimationFrame(tick); }; tick(); });
  if (when === 'drag') { const d = r.drag(200, 650, 200, 250, { steps: 60, ms: 1500, hold: 300 }); await sleep(700); m.let(); await d; } else { await r.drag(200, 650, 200, 250, { steps: 8, ms: 90 }); m.let(); }
  await metaIn(r); await sleep(1800);
  const tr = await r.page.evaluate(() => window.__tr), at = await r.page.evaluate(() => window.__metaAt); const i = tr.findIndex((x) => x[0] > at);
  note(engine, build, when, 'meta at', at, JSON.stringify(tr.slice(Math.max(0, i - 4), i + 8)), 'last', JSON.stringify(tr[tr.length - 1]), r.errors.filter((e) => !/404/.test(e)));
  await r.close();
}
await done();
