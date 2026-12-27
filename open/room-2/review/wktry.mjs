import { both, sleep } from './h.mjs';
import { kit } from './kit.mjs';
import { openWith } from './fx/load.mjs';
await both('webkit try', async (ctx, say) => { const k = kit(ctx, say); await openWith(ctx, 'library', null); say(await k.screen()); say(await ctx.controls()); say(await k.ev(() => [navigator.userAgent, innerWidth, innerHeight, CSS.supports('animation-timeline: scroll()'), typeof ManagedMediaSource, document.fonts.size].join(' | '))); await ctx.snap('home', 'body', 3000);
  await k.tab('Yours'); await ctx.snap('yours', 'body', 3000); await k.tab('Listen'); await ctx.snap('listen', 'body', 3000); await k.tab('Read'); await ctx.press(/The Volumes of Truth/); await ctx.press(/^Volume Two/); await sleep(700); await ctx.snap('volume two', 'body', 3000); await ctx.press(/The Seventh Day/); await sleep(1500); await ctx.snap('letter', 'body', 5000); say(await k.screen());
  say('selected', await k.select(2, 0, 30)); await sleep(1200); say(await k.bar()); await ctx.snap('bar', 'body', 3000); await ctx.page.screenshot({ path: './logs/wk-' + ctx.copy + '.png' }).catch((e) => say(e.message)); }, { max: 20, lines: 12, start: {} });
process.exit(0);
