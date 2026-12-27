/* who asks for a lazy file, and when: node fn/who.mjs '<page of the list>' '<file re>' [times] */
import { start, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { P } from '../walks/pages.mjs';
const [name, re, times = '3'] = process.argv.slice(2); const p = P.find(([n]) => n === name);
const inject = (re) => { window.__asks = []; const R = new RegExp(re); for (const m of ['appendChild', 'insertBefore', 'append']) { const o = (m === 'append' ? Element : Node).prototype[m]; (m === 'append' ? Element : Node).prototype[m] = function (n, ...a) { if (n && n.tagName === 'SCRIPT' && n.src && R.test(n.src)) window.__asks.push([Math.round(performance.now()), n.src.replace(/^.*\//, ''), (new Error().stack || '').split('\n').slice(2, 9).map((l) => l.trim().replace(/https?:\/\/127\.0\.0\.1:\d+\//, '').replace(/^at /, '')).join(' < ')]); return o.call(this, n, ...a); }; } };
for (let i = 0; i < Number(times); i++) for (const copy of (process.env.PAIR || 'wt-base,wt-lane').split(',')) {
  const c = await start(copy, { before: [[inject, re]] }); c.k = kit(c, () => {}); await openWith(c, 'library', null); await sleep(2500); const [n, tab, act] = p;
  await openWith(c, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, ...tab, scrollPositions: {}, title: n, subtitle: '' }]; st.activeTabIdx = 0; });
  const t0 = await c.page.evaluate(() => Math.round(performance.now())); await sleep(700); if (act) await act(c, c.k); const t1 = await c.page.evaluate(() => Math.round(performance.now())); await sleep(6000);
  const l = await c.page.evaluate(() => window.__asks); console.log(copy, i, 'stood at', t0, 'acted by', t1, l.map(([t, f, s]) => '\n   ' + t + ' ' + f + (i ? '' : ' by ' + s)).join('') || 'not asked'); await c.close();
}
process.exit(0);
