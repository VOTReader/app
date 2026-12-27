/* the first opening on a slow machine: what is seen, for how long; d against main */
import { reader, note, done, sleep } from './w.mjs';
const init = () => {
  window.__t = {}; const mark = (k) => { if (!(k in window.__t)) window.__t[k] = Math.round(performance.now()); };
  const look = () => { const q = (s) => document.querySelector(s); if (q('.sw-root')) mark('root'); if (q('.sw-loading')) mark('loading'); else if (window.__t.loading) mark('loaded'); if (q('.sw-goto-btn')) mark('goto button'); if (q('.sw-turn-line')) mark('turn line'); if (q('.sw-first-line')) mark('first line'); if (q('.sw-left-off')) mark('left off'); };
  new MutationObserver(look).observe(document, { childList: true, subtree: true });
  const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { const c = g.call(this, k, o); if (c && /webgl/.test(k) && !c.__n) { c.__n = 1; mark('webgl'); for (const f of ['drawArrays', 'drawArraysInstanced', 'drawElements', 'drawElementsInstanced']) { const was = c[f]; if (was) c[f] = function () { mark('first draw'); window.__t['last draw'] = Math.round(performance.now()); window.__t.draws = (window.__t.draws || 0) + 1; return was.apply(this, arguments); }; } } return c; };
  window.__long = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (_e) { /* none */ }
};
const rate = +(process.argv[2] || 4);
for (const build of process.argv.slice(3)) {
  const r = await reader({ build, w: 390, h: 780, settings: { swGuideSeen: true, swTurnSeen: true }, init }); await r.go('', 1500);
  const cdp = await r.ctx.newCDPSession(r.page); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await r.page.evaluate(() => { window.__long = []; const b = [...document.querySelectorAll('button,a,[role=button]')].find((x) => /^(The )?Scripture Web/.test((x.getAttribute('aria-label') || x.textContent).trim())); b.scrollIntoView({ block: 'center' }); });
  await sleep(700); await r.page.evaluate(() => { window.addEventListener('click', () => { if (!('tap' in window.__t)) window.__t.tap = Math.round(performance.now()); }, true); });
  await r.press(/^(The )?Scripture Web/, { after: 0, quiet: true }); await r.page.waitForFunction(() => window.__t['first draw'] && window.__t['goto button'], null, { timeout: 90000 }); await sleep(4500);
  const t = await r.page.evaluate(() => ({ t: window.__t, l: window.__long })); const z = t.t.tap; const o = {}; for (const k of Object.keys(t.t)) o[k] = k === 'draws' ? t.t[k] : t.t[k] - z; note(build, 'x' + rate, 'ms after the tap:', o); note('   long tasks over 200 ms:', t.l.filter((x) => x[1] > 200).map(([a, d]) => (a - z) + '+' + d).join(' ')); await r.close();
}
await done();
