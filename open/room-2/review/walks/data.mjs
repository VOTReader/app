// Settings > Your Data: what it says of the reader's things, their sizes, the storage; every button's question and its way back
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const at = (tab) => (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, ...tab }]; st.activeTabIdx = 0; };
const words = (k) => k.ev(() => [...document.querySelectorAll('.screen-scroll')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).pop()?.innerText.replace(/\s+/g, ' ').slice(0, 3000));
for (const wide of [false, true]) await both('your data' + (wide ? ' wide' : ''), async (ctx, say) => {
  const k = kit(ctx, say); await openWith(ctx, 'library', at({ screen: 'settings' })); await sleep(1200); say(await words(k)); await ctx.press(/^Your Data/i); await sleep(2500); say(await words(k)); say(await ctx.controls()); say('focus', await ctx.focus()); await ctx.snap('your data');
  for (const n of ['Delete all', 'Delete everything', 'Clear', 'Reset', 'Remove', 'Restore', 'Import', 'Merge', 'Automatic', 'What', 'Free up', 'Storage', 'Show', 'More']) { for (let i = 0; i < 3; i++) { const p = await ctx.press(new RegExp('^' + n), { wait: 400, nth: i }).catch(() => null); if (!p) break; await sleep(700); say('pressed', p.slice(0, 60), await ctx.focus()); await ctx.snap('pressed ' + p.slice(0, 40)); await k.esc(); await sleep(300); say('focus back', await ctx.focus()); await ctx.press(/^(Cancel|Keep|No)/, { wait: 300 }).catch(() => {}); if (!/your data|settings/i.test(await k.screen())) say('now on', await k.screen()); } }
}, { max: 12, start: wide ? { view: { width: 1280, height: 860, deviceScaleFactor: 1 } } : {} });
process.exit(0);
