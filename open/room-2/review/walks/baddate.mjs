/* an entry of the journal whose day is no day (a text, a number written as text): what the journal's pages show in both */
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
for (const [name, bad] of [['a number written as text', '1798380000000'], ['a word', 'yesterday'], ['a text that is a day', '2026-05-14T10:00:00Z']]) await both('entry dated by ' + name, async (ctx, say) => {
  const k = kit(ctx, say);
  await openWith(ctx, 'library', (lib) => {
    const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], screen: 'journal-home', bookId: null, chapterNum: null, letterId: null, title: 'Journal', subtitle: '', scrollPositions: {} }]; st.activeTabIdx = 0;
    const J = lib.idb.votreader.stores['vot-journal'].rows.map((r) => r[1]).find((v) => v && (v.list || Array.isArray(v))); const l = J.list || J; l[0].created = bad; say('entries', l.length, 'the first one', JSON.stringify(l[0].title));
  });
  await sleep(2500);
  say('the page', await ctx.page.evaluate(() => { const s = [...document.querySelectorAll('.screen-layout')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).pop(); return (s || document.body).innerText.replace(/\s+/g, ' ').slice(0, 900); }));
  void k;
}, { max: 6 });
