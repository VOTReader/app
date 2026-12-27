// the details come N ms after a landing from the app's own Search began
import { reader, check, note, done, sleep, holdMeta, metaIn, settle } from './kit.mjs';
const [engine = 'chromium', build = 'd', ...ms] = process.argv.slice(2);
const waits = ms.length ? ms.map(Number) : [100, 350, 500, 700, 900, 1200, 2000];
const Q = process.env.Q || 'pride goes before a fall', ROW = new RegExp(process.env.ROW || 'Regarding Pride');
const mk = () => { const h = window.CSS && CSS.highlights; const out = {}; if (h) for (const [k, v] of h) { const r = [...v][0]; if (r) { const b = r.getBoundingClientRect(); out[k] = [Math.round(b.top), Math.round(b.bottom), String(r).slice(0, 30)]; } } const led = document.querySelector('.ans-topic [data-led-to]'); const hd = document.querySelector('.ans-runhead'); const lb = led && led.getBoundingClientRect(); return { marks: out, led: led && [led.getAttribute('data-hl-key').split(':').pop(), Math.round(lb.top), Math.round(lb.bottom)], head: hd && !hd.classList.contains('is-hidden') ? Math.round(hd.getBoundingClientRect().bottom) : 0 }; };
for (const wait of waits) {
  const r = await reader({ engine, build }); const m = await holdMeta(r);
  await r.go('', 400); await r.press('Search'); await sleep(300);
  await r.page.fill('input[type=search], .search-input, input[type=text]', Q); await r.page.keyboard.press('Enter');
  for (let i = 0; i < 40; i++) { await sleep(300); if ((await r.names()).some((x) => ROW.test(x))) break; }
  await sleep(300);
  await r.page.evaluate(() => { window.__tr = []; const t0 = performance.now(); let M; Object.defineProperty(window, 'ANSWERS_META', { configurable: true, get: () => M, set: (v) => { M = v; window.__metaAt = Math.round(performance.now() - t0); } }); const tick = () => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); if (c && document.querySelector('.ans-topic')) { const y = Math.round(c.scrollTop), L = window.__tr[window.__tr.length - 1]; if (!L || L[1] !== y) window.__tr.push([Math.round(performance.now() - t0), y]); } requestAnimationFrame(tick); }; tick(); });
  await r.press(ROW, { after: 0 });
  await r.page.waitForFunction(() => !!document.querySelector('.ans-topic'), null, { timeout: 8000 });
  const t0 = Date.now(); const loadedBefore = await r.page.evaluate(() => !!window.ANSWERS_META); await sleep(wait); const topAt = await r.top(); m.let(); await metaIn(r); const by = Date.now() - t0; await sleep(300); await settle(r, 4000); await sleep(400);
  const s = await r.page.evaluate(mk); const at = await r.page.evaluate((k) => { const p = document.querySelector('.ans-topic [data-hl-key="' + k + '"]'); const b = p && p.getBoundingClientRect(); return b && [Math.round(b.top), Math.round(b.bottom)]; }, process.env.KEY || 'wtlb:regarding-pride:131'); const y = at && at[0]; const seen = await r.page.evaluate(() => window.__metaAt);
  check(y != null && y >= (s.head || 66) - 2 && y < 700, 'details ' + wait + ' ms after' + (loadedBefore ? ' (ALREADY IN)' : '') + ' in by ' + by, 'target ' + JSON.stringify(at) + ' passage ' + JSON.stringify(s.marks['vot-find-passage'] || s.marks['vot-landing'] || null) + ' head ' + s.head + ' meta at ' + seen + ' top then ' + topAt + ' now ' + await r.top());
  if (process.env.TRACE) note(JSON.stringify((await r.page.evaluate(() => window.__tr)).filter((_, i, a) => i % Math.ceil(a.length / 24) === 0 || i === a.length - 1)));
  if (process.env.SHOT) await r.shot('answers-q14c-' + wait);
  await r.close();
}
await done();
