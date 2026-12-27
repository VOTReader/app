import { both } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
await both('library opens', async (ctx, say) => {
  const k = kit(ctx, say);
  await openWith(ctx);
  say(await k.screen());
  await ctx.snap('first');
  say(await k.stores('AnnotationStore', 'NoteStore', 'NotebookStore', 'BookmarkStore', 'LinkStore', 'JournalStore', 'JournalNotebookStore', 'HistoryStore'));
  await k.tab('Yours'); await ctx.snap('yours');
});
