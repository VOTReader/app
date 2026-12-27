// the same dwell in Genesis 1, then Home's Continue row and History
import { both, boot, sleep } from '../h.mjs';
const themes = (process.argv[2] || 'dark,light').split(','), dwells = (process.argv[3] || '4000,9000').split(',').map(Number);
for (const theme of themes) for (const dwell of dwells) await both('progress ' + theme + ' ' + dwell, async (ctx, say) => {
  await boot(ctx);
  if (theme === 'light') { await ctx.press(/^Quick settings/); await ctx.press(/light/i); await ctx.page.keyboard.press('Escape'); await sleep(600); }
  say('light', await ctx.page.evaluate(() => document.body.className));
  await ctx.press(/^Read$/, { sel: '.tabbar-tab,[role=tab],button' });
  await ctx.press(/The Bible/, { sel: 'button,a,[role=button]' });
  await ctx.press(/^Genesis/, { sel: 'button,a,[role=button]' });
  await sleep(700);
  await ctx.press(/^Chapter 1The/, { sel: 'button,a,[role=button]' });
  await sleep(dwell);
  say('kept', await ctx.page.evaluate(() => JSON.stringify(window.ReadingStatsStore.getProgress('v1:genesis:1'))));
  await ctx.press(/^Home$/, { sel: 'button' });
  await sleep(700);
  say('home', await ctx.controls().then((c) => c.filter((x) => /Continue/.test(x))));
  say('kept', await ctx.page.evaluate(() => JSON.stringify(window.ReadingStatsStore.getProgress('v1:genesis:1'))));
  await ctx.snap('home');
  await ctx.press(/^Yours$/, { sel: '.tabbar-tab,[role=tab],button' });
  await ctx.press(/See all/);
  await ctx.snap('history');
  say('history', (await ctx.text('#root') || '').slice(0, 300));
});
