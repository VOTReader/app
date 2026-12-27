// My Web: its picture's rails and its list, several times in each copy
import { both, sleep, clean } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const copies = (process.argv[2] || 'wt-base,' + (process.env.LANE || 'wt-now')).split(',');
await both('my web ' + copies, async (ctx, say) => {
  const k = kit(ctx, say);
  await openWith(ctx);
  await k.tab('Read'); await ctx.press(/^Scripture Web/); await sleep(3000);
  await ctx.press(/^My Web$/); await sleep(4000);
  const rails = await k.ev(() => document.querySelector('.sw-root').dataset.rails || '');
  say('rails', rails);
  say('root', await k.ev(() => JSON.stringify({ ...document.querySelector('.sw-root').dataset, rails: 0 })));
  await ctx.press(/^List$/); await sleep(2500);
  say('list', await k.ev(() => [...document.querySelectorAll('.sw-choice-list .sw-choice-row, .sw-panel button')].map((x) => x.innerText.replace(/\s+/g, ' ')).join('\n')));
  await ctx.snap('list');
}, { copies: copies, max: 12 });
