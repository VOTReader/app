/* how long after the app is opened on the search page the page stands, is ready to search, and answers a word: each copy in turn, a new profile first, then again */
import { start, sleep } from '../h.mjs';
import { openWith } from '../fx/load.mjs';
const rounds = Number(process.argv[2] || 3), T = {};
for (let i = 0; i < rounds; i++) for (const copy of i % 2 ? ['wt-lane', 'wt-base'] : ['wt-base', 'wt-lane']) {
  const ctx = await start(copy, {});
  for (const round of ['new', 'again', 'again2']) { let t0 = 0; const go = ctx.go; ctx.go = async (u) => { t0 = Date.now(); return go(u); };
    if (round === 'new') await openWith(ctx, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, screen: 'search', scrollPositions: {} }]; st.activeTabIdx = 0; }); else await ctx.go(); ctx.go = go;
    const till = async (f, most = 60000) => { const u = Date.now() + most; for (;;) { if (await ctx.page.evaluate(f).catch(() => false)) return Date.now() - t0; if (Date.now() > u) return NaN; await sleep(50); } };
    const stands = await till(() => !!document.querySelector('.search-screen input, input[type=search], .search-screen')), ready = await till(() => !!document.querySelector('.search-screen') && !document.querySelector('.srch-progress') && !!window.VotSearchMini);
    await ctx.page.evaluate(() => { const e = [...document.querySelectorAll('input')].filter((x) => x.getClientRects().length).pop(); e && e.focus(); }); const t1 = Date.now(); await ctx.page.keyboard.type('mercy'); const found = await till(() => document.querySelectorAll('.srch-card, [class*=srch-hit], .srch-list li').length > 3) - (t1 - t0);
    for (const [k, v] of Object.entries({ stands, ready, found })) ((T[copy + ' ' + round + ' ' + k] ||= [])).push(v); console.log(copy, i, round, 'stands', stands, 'ready', ready, 'a word answered after', found);
    if (round !== 'again2') { await ctx.page.evaluate(() => { const e = [...document.querySelectorAll('input')].filter((x) => x.getClientRects().length).pop(); if (e) { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(e, ''); e.dispatchEvent(new Event('input', { bubbles: true })); } }); await sleep(1500); } }
  await ctx.close();
}
const med = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
for (const k of Object.keys(T).filter((x) => x.startsWith('wt-base'))) console.log(k.slice(8).padEnd(16), 'BASE', med(T[k]), 'LANE', med(T[k.replace('wt-base', 'wt-lane')]));
process.exit(0);
