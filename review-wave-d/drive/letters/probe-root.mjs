// is the page ever counted as one block of its own before its blocks stand there? (use-read-tracker.js candidates: '__root')
import { reader, note, done, sleep, st, readDown, readCount, goHome } from './kit.mjs';
const [engine = 'webkit', build = 'd', path = '?p=letter:three-aspects:0', K = 'v1:volume-two:three-aspects', ms = '2600', wait = '24000'] = process.argv.slice(2);
const r = await reader({ engine, build });
await r.ctx.addInitScript(() => { window.__seen = []; const t0 = performance.now(); let last = ''; const look = () => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]')); const s = c ? [...c.querySelectorAll('[data-hl-key],[data-read-seg]')].filter((e) => !e.closest('[inert]')).length + ' blocks, ' + c.textContent.trim().split(/\s+/).filter(Boolean).length + ' words, bridge ' + !!window.__onReadingComplete + ' key ' + ((window.__readTrackerMeta || {}).key || null) + ' restoring ' + document.body.classList.contains('scroll-restoring') : 'no page'; if (s !== last) { last = s; window.__seen.push(Math.round(performance.now() - t0) + ' ' + s); } requestAnimationFrame(look); }; requestAnimationFrame(look); 
  // every sweep of the tracker is a setInterval of 500 ms: mark when it runs
  const si = window.setInterval; window.setInterval = (f, m, ...a) => si(m === 500 ? (...x) => { const before = last; const o = f(...x); if (window.__seen.length < 200 && window.__sweeps !== 20) { window.__sweeps = (window.__sweeps || 0) + 1; window.__seen.push('   sweep at ' + Math.round(performance.now() - t0) + ' sees ' + before); } return o; } : f, m, ...a); });
await r.go(path, 1500); note(await r.page.evaluate(() => window.__seen));
await readDown(r, { ms: +ms }); const t = Date.now(); let read = 0; while (Date.now() - t < +wait) { if ((read = await readCount(r, K))) break; await sleep(500); }
note((await r.page.evaluate(() => window.__seen)).slice(0, 60));
note('====', engine, build, 'read count', read, 'after', Date.now() - t, 'ms at the end', await st(r, K));
await done();
