// a cold opening of a passage's link, over and over, in a fresh browser each time: where the page is as time goes on. args engine build w scale topic n times
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'webkit', build = 'fix', w = '360', scale = '1.8', T = 'regarding-pride', n = '50', times = '3'] = process.argv.slice(2);
for (let k = 0; k < +times; k++) {
  const r = await reader({ engine, build, w: +w, scale: +scale });
  await r.page.addInitScript(() => { window.__tr = []; const t0 = performance.now(); const tick = () => { const c = document.querySelector('.ans-topic') && document.querySelector('.ans-topic').closest('.screen-scroll'); const y = c ? Math.round(c.scrollTop) : -1, L = window.__tr[window.__tr.length - 1]; const s = [y, !!document.querySelector('.ans-topic [data-hl-key]'), !!window.ANSWERS_META, !!document.querySelector('.ans-runhead'), !!document.getElementById('vot-opening') || !!window.__votOpening]; if (!L || JSON.stringify(L[1]) !== JSON.stringify(s)) window.__tr.push([Math.round(performance.now() - t0), s]); if (performance.now() - t0 < 12000) requestAnimationFrame(tick); }; tick(); });
  await r.go('?p=wtlb:' + T + ':' + n, 6000);
  const at = await r.page.evaluate(({ T, n }) => { const b = document.querySelector('.ans-topic [data-hl-key="wtlb:' + T + ':' + n + '"]').getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; }, { T, n });
  check(at[0] > 100 && at[0] < 640, engine + ' ' + build + ' cold ' + k, at + '; ' + (await r.page.evaluate(() => window.__tr)).map((x) => x[0] + ':' + x[1].map((v) => v === true ? 1 : v === false ? 0 : v).join('/')).slice(0, 14).join('  '));
  await r.close();
}
await done();
