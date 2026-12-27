// the studies' file does not come: every page that asks for it, then it comes, and Try again
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const RE = /src\/data\/bible-studies/;
const text = (ctx) => ctx.page.evaluate(() => { const s = [...document.querySelectorAll('.screen-layout, main, #root > div')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).pop(); return (s ? s.innerText : document.body.innerText).replace(/\s+/g, ' ').slice(0, 700); });
const VISITS = {
  studies: async (k, ctx) => { await k.tab('Read'); await ctx.press(/Studies/, { sel: 'button,a,[role=button]' }); },
  listen: async (k, ctx) => { await k.tab('Listen'); await ctx.press(/Studies/, { sel: 'button,a,[role=button]' }); },
  links: async (k, ctx) => { await k.tab('Yours'); await ctx.press(/^Links/); },
  progress: async (k, ctx) => { await k.tab('Yours'); await ctx.press(/Progress/); },
};
const want = (process.argv[2] || Object.keys(VISITS).join(',')).split(',');
for (const v of want) await both('studies do not come: ' + v, async (ctx, say) => {
  const k = kit(ctx, say);
  let asked = 0; ctx.page.on('request', (r) => { if (RE.test(r.url())) asked++; });
  await openWith(ctx, 'library', (lib) => {   // a link and a visit that point into a study
    const st = lib.idb.votreader.stores; const L = st['vot-links'].rows[0][1]; const list = Array.isArray(L) ? L : L.list || L; if (Array.isArray(list)) list.push({ id: 'lnk_9', created: 1797700000000, source: { type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16, label: 'John 3:16' }, target: { type: 'study-letter', key: 'study:x', studyId: 'x', letterId: 'x', label: 'A place in a study' } });
  });
  await VISITS[v](k, ctx); await sleep(1800); say('asked', asked > 0); say(await text(ctx)); await ctx.snap('failed'); say('focus', await ctx.focus());
  const retry = await ctx.controls().then((c) => c.filter((x) => /try again|retry/i.test(x))); say('retry', retry);
  if (retry.length) { const was = asked; await ctx.press(/try again|retry/i); await sleep(1700); say('asked again', asked > was); await ctx.snap('failed again'); say(await text(ctx)); say('focus', await ctx.focus()); }
  ctx.block.re = null; await sleep(1600);
  if (retry.length) { await ctx.press(/try again|retry/i); await sleep(1800); say('came by the button', await k.ev(() => typeof BIBLE_STUDIES)); say(await text(ctx)); await ctx.snap('came'); say('focus', await ctx.focus()); }
  else { await k.tab('Read'); await sleep(300); await VISITS[v](k, ctx); await sleep(1800); say('came by coming back', await k.ev(() => typeof BIBLE_STUDIES)); say(await text(ctx)); await ctx.snap('came'); }
}, { start: { block: RE } });
