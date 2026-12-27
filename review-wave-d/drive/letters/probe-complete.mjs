// why a letter read whole does or does not complete after Undo: the tracker's own calls, seen from outside
import { reader, note, done, sleep, st, readDown, readCount, mark, undo, goHome } from './kit.mjs';
const [engine = 'webkit', build = 'd', ms = '2600', act = 'undo'] = process.argv.slice(2);
const K = 'v1:volume-two:three-aspects';
const r = await reader({ engine, build });
await r.go('?p=letter:three-aspects:0', 1500);
await r.page.evaluate(() => { window.__log = []; const t0 = performance.now(); const say = (...a) => window.__log.push(Math.round(performance.now() - t0) + ' ' + a.join(' '));
  const S = ReadingStatsStore; for (const k of ['recordProgress', 'recordRead', 'recordCompletion', 'clearProgress', 'recordPaceSample']) if (typeof S[k] === 'function') { const f = S[k].bind(S); S[k] = (...a) => { say(k, JSON.stringify(a).slice(0, 120)); return f(...a); }; }
  let cur = window.__onReadingComplete; const wrap = (f) => f && ((x) => { say('COMPLETE', JSON.stringify(x)); return f(x); }); let w = wrap(cur);
  Object.defineProperty(window, '__onReadingComplete', { configurable: true, get: () => w, set: (f) => { cur = f; w = wrap(f); say('bind', !!f); } }); });
await readDown(r, { ms: +ms }); note('before', await st(r, K));
if (act === 'undo') { await mark(r); await undo(r); note('after undo', await st(r, K)); }
for (let i = 0; i < 8; i++) { await sleep(3000); note(i, await st(r, K)); }
note(await r.page.evaluate(() => window.__log)); note(await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); return [...c.querySelectorAll('[data-hl-key],[data-read-seg]')].map((e) => (e.getAttribute('data-hl-key') || 'seg:' + e.getAttribute('data-read-seg')) + ' ' + e.textContent.trim().split(/\s+/).length + 'w ' + Math.round(e.getBoundingClientRect().top)); }));
note('home', await goHome(r));
await done();
