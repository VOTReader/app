// what is open when the phone is turned, and turned back: menus, sheets, the word bar, the web, the player
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const at = (tab) => (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, ...tab }]; st.activeTabIdx = 0; };
const P = { width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, Q = { ...P, width: 915, height: 412, isLandscape: true };
const boxes = (ctx) => ctx.page.evaluate(() => [...document.querySelectorAll('[role=dialog],[role=menu],.sel-toolbar,.root-gear-panel,[class*=gear-menu],[class*=more-menu],.sw-goto-box,.aplayer,[class*=player-bar]')].filter((x) => x.getClientRects().length).map((x) => { const r = x.getBoundingClientRect(), c = getComputedStyle(x); return (x.className + '').slice(0, 40) + ' ' + [r.x, r.y, r.width, r.height].map(Math.round).join(',') + ' ' + c.visibility + ' ' + c.opacity; }));
const letter = { screen: 'vot-letter', letterId: 'the-wide-path' };
const W = {
  gear: [at({ screen: 'home' }), async (k, ctx) => { await ctx.press(/^Quick settings/); }], menu: [at(letter), async (k, ctx) => { await ctx.press(/^More/); }], tabs: [at(letter), async (k, ctx) => { await ctx.press(/open tabs/i); }],
  bar: [at(letter), async (k, ctx) => { await k.select(1, 0, 40); }], note: [at(letter), async (k, ctx) => { await k.select(1, 0, 40); await sleep(700); await ctx.press(/^Note/); await sleep(400); await ctx.page.keyboard.type('half a no'); }], verse: [at({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 }), async (k, ctx) => { await k.touch('[data-hl-key="bible:john:3:17"]'); await ctx.press(/Greek/); }],
  web: [at({ screen: 'scripture-web' }), async (k, ctx) => { await sleep(3500); await ctx.press(/^More controls/); }], player: [at(letter), async (k, ctx) => { await ctx.press(/^Listen/); await sleep(1500); }], place: [at(letter), async (k, ctx) => { await k.ev(() => { const s = [...document.querySelectorAll('.screen-scroll')].find((x) => x.getClientRects().length && !x.closest('[inert]')); s.scrollTop = 900; }); }],
};
for (const w of (process.argv[2] || Object.keys(W).join(',')).split(',')) await both('turned: ' + w, async (ctx, say) => {
  const k = kit(ctx, say); await openWith(ctx, 'library', W[w][0]); await sleep(900); await W[w][1](k, ctx); await sleep(1200); say(await boxes(ctx)); await ctx.snap('stands');
  for (const [n, v] of [['turned', Q], ['back', P]]) { await ctx.page.setViewport(v); await sleep(1500); say(n, await boxes(ctx)); say('focus', await ctx.focus()); say('scrolled to', await k.ev(() => { const s = [...document.querySelectorAll('.screen-scroll')].find((x) => x.getClientRects().length && !x.closest('[inert]')); return s ? Math.round(s.scrollTop / 10) * 10 : null; })); await ctx.snap(n); }
  await k.esc(1); say('focus', await ctx.focus()); await ctx.snap('closed');
}, { max: 10, lines: 10, start: { sound: 60 } });
