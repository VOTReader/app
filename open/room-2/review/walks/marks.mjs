import { both, boot, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
await both('marks 1', async (ctx, say) => {
  const k = kit(ctx, say);
  await boot(ctx);
  await k.letter(/^Volume Two/, /The Seventh Day/);
  await ctx.snap('letter');
  say('selected', await k.select(0, 0, 34)); await sleep(1300);
  say('bar', await k.bar()); await ctx.snap('bar');
  await ctx.press(/^yellow highlight/i); await sleep(700);
  say(await k.stores('AnnotationStore')); await ctx.snap('after highlight');
  say('toast', await k.toasts());
  say('selected', await k.select(0, 1, 72)); await sleep(1300);
  say('bar', await k.bar());
  await ctx.press(/^note$/i); await sleep(700); await ctx.snap('note editor'); say('focus', await ctx.focus());
  await k.type('textarea', 'Be steadfast. See John 3:16.'); await ctx.snap('note written');
  await ctx.press(/^save$/i); await sleep(700); say(await k.stores('AnnotationStore', 'NoteStore')); await ctx.snap('note saved');
});
