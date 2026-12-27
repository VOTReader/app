// is a group on the search page mounted once more in one copy than in the other? React's own ids count the mounts
import { start, sleep } from '../h.mjs';
import { openWith } from '../fx/load.mjs';
const rounds = Number(process.argv[2]) || 2;
for (let r = 0; r < rounds; r++) for (const copy of r % 2 ? ['wt-lane', 'wt-base'] : ['wt-base', 'wt-lane']) {
  const ctx = await start(copy, { before: [() => { window.__m = []; addEventListener('DOMContentLoaded', () => new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) for (const e of [n, ...n.querySelectorAll('[id^=":r"]')]) if (/^:r/.test(e.id || '')) window.__m.push(e.id + ' ' + e.className + ' "' + e.textContent.slice(0, 30) + '" ' + ((document.querySelector('.search-input') || {}).value || '')); }).observe(document.body, { subtree: true, childList: true })); }] });
  await openWith(ctx, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, screen: 'search', searchQuery: '' }]; st.activeTabIdx = 0; });
  await ctx.page.waitForFunction(() => { const i = document.querySelector('.search-input'); return i && i.getClientRects().length && !document.querySelector('.srch-progress'); }, { timeout: 40000 }); await sleep(900);
  for (const q of ['zzxqv', 'gensis', 'wrold', 'psalm 200']) { await ctx.page.evaluate(() => { const i = document.querySelector('.search-input'); i.focus(); i.select(); }); await ctx.page.keyboard.press('Backspace'); await ctx.page.keyboard.type(q, { delay: 15 }); await ctx.page.keyboard.press('Enter'); await sleep(2500); }
  console.log(copy, 'mounts:\n   ' + (await ctx.page.evaluate(() => window.__m.splice(0))).join('\n   ')); await ctx.close();
}
process.exit(0);
