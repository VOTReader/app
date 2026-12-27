// opens one copy on my library at a page and prints what is there after each act: node peek.mjs <copy> '<tab json>' 'press:/re/' 'tap:<sel>' 'sel:1,0,40' 'esc' 'wait:900' ...
import { start, sleep } from './h.mjs';
import { kit } from './kit.mjs';
import { openWith } from './fx/load.mjs';
import { songs, giveSongs } from './fx/songs.mjs';
const [copy, tab, ...acts] = process.argv.slice(2); const ctx = await start(copy, { give: process.env.SONGS ? giveSongs(await songs()) : null, sw: !!process.env.SW, sound: Number(process.env.SOUND) || 0, hold: process.env.HOLD ? new RegExp(process.env.HOLD) : null, args: process.env.ARGS ? process.env.ARGS.split(' ') : [] }); const k = kit(ctx, console.log);
await openWith(ctx, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; if (tab !== '-') { st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, ...JSON.parse(tab), scrollPositions: {} }]; st.activeTabIdx = 0; } });
await sleep(1200); const show = async (t) => console.log('--- ' + t + '\n' + (await ctx.controls()).join(' | ').slice(0, 1800) + '\nfocus ' + (await ctx.focus()) + '\ntoasts ' + (await k.toasts()));
await show('opened');
for (const a of acts) { const i = a.indexOf(':'), w = i < 0 ? a : a.slice(0, i), v = i < 0 ? '' : a.slice(i + 1); try { if (w === 'press') await ctx.press(new RegExp(v.replace(/^\/|\/i?$/g, ''), 'i')); else if (w === 'tap') await k.tap(v); else if (w === 'touch') await k.touch(v); else if (w === 'sel') await k.select(...v.split(',').map(Number)); else if (w === 'esc') await k.esc(1); else if (w === 'wait') await sleep(Number(v)); else if (w === 'type') await ctx.page.keyboard.type(v); else if (w === 'tab') await k.tab(v); else if (w === 'eval') console.log(await k.ev(v)); } catch (e) { console.log('E ' + e.message.slice(0, 300)); } await sleep(700); if (w !== 'wait') await show(a); }
console.log('errors', ctx.errors.slice(0, 5)); await ctx.close(); process.exit(0);
