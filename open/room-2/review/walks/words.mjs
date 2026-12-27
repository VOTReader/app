// a verse tapped: its related verses, studies, other translations, and its Hebrew or Greek word by word; the file that does not come; a Bible in Hebrew and Greek
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const at = (tab, more = {}) => (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, ...tab }]; st.activeTabIdx = 0; Object.assign(st.settings, more); };
const ch = (bookId, chapterNum) => ({ screen: 'bible-ch', bookId, chapterNum });
const name = (ctx) => ctx.page.evaluate(() => [...document.querySelectorAll('[role=dialog]')].filter((x) => x.getClientRects().length).map((x) => x.innerText.replace(/\s+/g, ' ').slice(0, 700)).join(' // '));
const W = {
  greek: [at(ch('john', 3)), '[data-hl-key="bible:john:3:17"]'], hebrew: [at(ch('genesis', 1)), '[data-hl-key="bible:genesis:1:3"]'], aramaic: [at(ch('daniel', 2)), '[data-hl-key="bible:daniel:2:5"]'], title: [at(ch('psalms', 3)), '[data-hl-key="bible:psalms:3:1"]'],
  matthew: [at({ screen: 'matthew-ch', chapterNum: 5 }), '[data-hl-key*="5:3"]'],
};
const inSheet = (ctx) => ctx.page.evaluate(() => { const d = [...document.querySelectorAll('[role=dialog]')].filter((x) => x.getClientRects().length).pop(); return d ? [...d.querySelectorAll('button,a,[role=tab]')].filter((b) => b.getClientRects().length).map((b) => (b.getAttribute('aria-label') || b.textContent).trim().replace(/\s+/g, ' ').slice(0, 60)) : []; });
const lang = /Greek|Hebrew|Aramaic/;
const run = {
  ...Object.fromEntries(Object.entries(W).map(([n, [change, sel]]) => [n, [change, async (k, ctx, say) => {
    say('verse', await k.touch(sel)); await ctx.snap('bar'); say(await k.bar()); await ctx.press(lang); await sleep(2200); say(await name(ctx)); say('focus', await ctx.focus()); await ctx.snap('words'); const b = await inSheet(ctx); say(b);
    for (let i = 0; i < 3; i++) { await ctx.press(/^next word/i, { wait: 1500 }).catch((e) => say(e.message.slice(0, 80))); await sleep(400); say(await name(ctx)); say('focus', await ctx.focus()); } await ctx.snap('three on');
    const links = await k.ev(() => [...document.querySelectorAll('[role=dialog] .note-card-link')].filter((x) => x.getClientRects().length).map((x) => x.textContent)); say('links', links);
    if (links.length) { await k.ev(() => [...document.querySelectorAll('[role=dialog] .note-card-link')].find((x) => x.getClientRects().length).click()); await sleep(900); say(await name(ctx)); await ctx.snap('its root'); say('focus', await ctx.focus()); await ctx.press(/^Back to/, { wait: 1500 }).catch((e) => say(e.message.slice(0, 80))); await sleep(500); await ctx.snap('back from the root'); }
    for (const t of (await inSheet(ctx)).filter((x) => /related|stud|compare|translation|letters|words/i.test(x)).slice(0, 5)) { await ctx.press(new RegExp('^' + t.slice(0, 24).replace(/[^\w ]/g, '.')), { wait: 2000 }).catch(() => say('gone ' + t)); await sleep(1300); say(t, await name(ctx)); await ctx.snap('door ' + t); say('focus', await ctx.focus()); }
    await k.esc(1); say('focus', await ctx.focus()); await ctx.snap('closed'); await k.esc(1);
  }]])),
  fails: [W.greek[0], async (k, ctx, say) => {
    await sleep(2500); await ctx.page.evaluate(() => { delete window.ORIGINAL_WORDS; delete window.STRONGS; }); ctx.block.re = /words-|strongs-/; await k.touch(W.greek[1]); await ctx.press(lang); await sleep(2500); say(await name(ctx)); say('focus', await ctx.focus()); await ctx.snap('failed'); const b = await inSheet(ctx); say(b);
    const again = b.find((x) => /again|retry/i.test(x)); if (again) { await ctx.press(new RegExp('^' + again)); await sleep(1500); say(await name(ctx)); await ctx.snap('failed again'); say('focus', await ctx.focus()); ctx.block.re = null; await ctx.press(new RegExp('^' + again)); await sleep(2000); say(await name(ctx)); await ctx.snap('came'); say('focus', await ctx.focus()); }
  }],
  page: [at(ch('john', 1), { translation: 'orig' }), async (k, ctx, say) => { await sleep(2500); await ctx.snap('the page'); say(await ctx.controls()); say(await k.touch('[data-hl-key*="john:1:1"]')); await sleep(900); say(await name(ctx)); await ctx.snap('a word'); await k.esc(1); }],
  compare: [W.greek[0], async (k, ctx, say) => { await k.touch(W.greek[1]); await ctx.press(/^Compare/); await sleep(3000); say(await name(ctx)); await ctx.snap('compare'); say(await inSheet(ctx)); await k.esc(1); await sleep(400); say('focus', await ctx.focus()); await k.touch(W.greek[1]); await ctx.press(/^Related/); await sleep(1800); say(await name(ctx)); await ctx.snap('related'); }],
};
for (const w of (process.argv[2] || Object.keys(run).join(',')).split(',')) await both('words: ' + w, async (ctx, say) => { const k = kit(ctx, say); await openWith(ctx, 'library', run[w][0]); await sleep(1500); await run[w][1](k, ctx, say); }, { max: 10, lines: 10 });
