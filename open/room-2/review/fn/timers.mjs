/* who sets the timers of <ms,ms> after Back from one page of the list: node fn/timers.mjs 'letter link' 0,100 [times] */
import { start, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { P } from '../walks/pages.mjs';
const [name, ms = '0,100', times = '3'] = process.argv.slice(2); const p = P.find(([n]) => n === name); const want = ms.split(',').map(Number);
const inject = (want) => { window.__set = []; const st = window.setTimeout; window.setTimeout = function (f, t, ...a) { if (want.includes(Math.round(Number(t) || 0))) window.__set.push([Math.round(performance.now()), Math.round(Number(t) || 0), (new Error().stack || '').split('\n').slice(2, 6).map((l) => l.trim().replace(/https?:\/\/127\.0\.0\.1:\d+\//, '')).join(' < ')]); return st.call(window, f, t, ...a); }; };
for (let i = 0; i < Number(times); i++) for (const copy of (process.env.PAIR || 'wt-base,wt-lane').split(',')) {
  const c = await start(copy, { before: [[inject, want]] }); c.k = kit(c, () => {}); await openWith(c, 'library', null); await sleep(2500); const [n, tab, act] = p;
  await openWith(c, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, ...tab, scrollPositions: {}, title: n, subtitle: '' }]; st.activeTabIdx = 0; });
  await sleep(700); if (act) await act(c, c.k); await c.settled('body', 9000); await sleep(900); await c.page.evaluate(() => { window.__set = []; window.__t0 = performance.now(); }); await c.page.evaluate(() => history.back()); await sleep(1500); await c.settled('body', 6000);
  const l = await c.page.evaluate(() => window.__set.map(([t, ms, s]) => Math.round(t - window.__t0) + ' ms after Back: ' + ms + ' by ' + s)); console.log(copy, i, await c.k.screen(), l.length ? '\n   ' + l.join('\n   ') : 'none'); await c.close();
}
process.exit(0);
