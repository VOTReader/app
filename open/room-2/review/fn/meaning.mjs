/* how long after the app is opened each copy asks for the files of the search by meaning, and for anything else it takes on its own */
import { start, sleep } from '../h.mjs';
import { openWith } from '../fx/load.mjs';
const rounds = Number(process.argv[2] || 3), secs = Number(process.argv[3] || 30), screen = process.argv[4] || 'volumes-home';
for (let i = 0; i < rounds; i++) for (const copy of i % 2 ? ['wt-lane', 'wt-base'] : ['wt-base', 'wt-lane']) {
  const ctx = await start(copy, {}); const at = []; let t0 = 0; ctx.page.on('request', (r) => { const u = r.url(); if (!/^(data|blob):/.test(u) && t0) at.push([Date.now() - t0, u.replace(/^http:\/\/127\.0\.0\.1:\d+/, '').replace(/[?#].*$/, '')]); });
  for (const round of ['first', 'second']) { t0 = 0; at.length = 0; const go = ctx.go; ctx.go = async (u) => { t0 = Date.now(); return go(u); };
    await openWith(ctx, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, screen, scrollPositions: {} }]; st.activeTabIdx = 0; }); ctx.go = go;
    const until = Date.now() + secs * 1000; while (Date.now() < until && !at.some(([, u]) => /semantic\/meaning/.test(u))) await sleep(200);
    const sem = at.filter(([, u]) => /semantic/.test(u)); console.log(copy, i, round, 'asked for the meaning files at', sem.length ? sem.map(([t, u]) => t + ' ' + u.split('/').pop()).join(', ') : 'not in ' + secs + ' s', '| files in all', at.length, '| last other', JSON.stringify(at.filter(([, u]) => !/semantic/.test(u)).pop())); }
  await ctx.close();
}
process.exit(0);
