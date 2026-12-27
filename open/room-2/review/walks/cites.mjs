// the row "Letters and studies that quote ..." at a chapter's end: when it comes, in both copies, and that it comes at all
import { start, sleep } from '../h.mjs';
import { openWith } from '../fx/load.mjs';
const rounds = Number(process.argv[2]) || 3;
const PAGES = [['rvr', { screen: 'bible-ch', bookId: '1corinthians', chapterNum: 14 }], ['nkjv', { screen: 'bible-ch', bookId: 'john', chapterNum: 3 }], ['nkjv', { screen: 'matthew-ch', chapterNum: 5 }], ['kjv', { screen: 'bible-ch', bookId: 'psalms', chapterNum: 23 }]];
for (let r = 0; r < rounds; r++) for (const copy of r % 2 ? ['wt-lane', 'wt-base'] : ['wt-base', 'wt-lane']) {
  const ctx = await start(copy, {}); const out = [];
  for (const [ed, tab] of PAGES) {
    await openWith(ctx, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, ...tab, scrollPositions: {} }]; st.activeTabIdx = 0; st.settings.translation = ed; });
    const t0 = Date.now(); let scrolled = false; let got = null;
    while (Date.now() - t0 < 14000) { const s = await ctx.page.evaluate(() => { const e = [...document.querySelectorAll('.chapter-letters')].find((x) => x.getClientRects().length && !x.closest('[inert]')); return e ? e.innerText.replace(/\s+/g, ' ').trim() : 'no end'; }); if (s && s !== 'no end') { got = [Date.now() - t0, scrolled, s]; break; } if (Date.now() - t0 > 4000 && !scrolled) { scrolled = true; await ctx.page.evaluate(() => { const s = [...document.querySelectorAll('.screen-scroll')].find((x) => x.getClientRects().length && !x.closest('[inert]')); s.scrollTop = s.scrollHeight; }); } await sleep(150); }
    out.push(ed + ' ' + (tab.bookId || 'matthew') + ' ' + tab.chapterNum + ': ' + JSON.stringify(got));
  }
  console.log(copy, out.join('\n   ')); await ctx.close();
}
process.exit(0);
