// what is taken off in every way, with its Undo; how long it stands; what is stored after
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const S = ['AnnotationStore', 'NoteStore', 'NotebookStore', 'BookmarkStore', 'LinkStore', 'HistoryStore'];
const shown = () => [...document.querySelectorAll('.vot-undo-btn')].some((b) => { const t = b.closest('.vot-toast'); return t && t.classList.contains('show'); });
const stands = async (ctx) => { const t0 = Date.now(); await ctx.wait((f) => !eval('(' + f + ')')(), shown.toString()); return Math.round((Date.now() - t0) / 500) / 2; };
const M = 'mark[data-group-id]';
const hash = (t) => { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0; return t.length + '#' + h; };
const rows = (k) => k.ev(() => [...document.querySelectorAll('.screen-scroll button, .screen-scroll a')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).map((x) => (x.getAttribute('aria-label') || x.textContent).trim().replace(/\s+/g, ' ').slice(0, 90)));
const W = {
  card: async (k, ctx, say) => {
    await k.letter(/^Volume Two/, /The Seventh Day/);
    const n = await k.ev((s) => [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length).length, M); say('marks', n);
    for (const i of [0, 7, 14, n - 1]) {
      say('tap', await k.tap(M, i)); await sleep(500); await ctx.snap('card ' + i); say('focus', await ctx.focus());
      const c = (await ctx.controls()).filter((x) => /remove|delete|note|share|copy|link|color/i.test(x)); say(c);
      const r = c.find((x) => /^(remove|delete)/i.test(x)); if (!r) { await k.esc(2); continue; }
      await ctx.press(/^(remove|delete)/i); await sleep(300); say('toast', await k.toasts()); say('focus', await ctx.focus()); await ctx.snap('removed ' + i); say(hash(await k.stores(...S)));
      say('undo', await k.undo()); say('toast', await k.toasts()); say('focus', await ctx.focus()); say(await k.stores('AnnotationStore', 'NoteStore')); await ctx.snap('back ' + i); await k.esc(1);
    }
    await k.letter(/^Volume Two/, /The Seventh Day/); say('tap', await k.tap(M, 0)); await ctx.press(/^(remove|delete)/i); say('stands', await stands(ctx)); say(await k.stores(...S)); await ctx.snap('gone');
  },
  bar: async (k, ctx, say) => {
    await k.letter(/^Volume Two/, /The Seventh Day/);
    // words chosen over a mark: the bar's own removal, and a color over an old mark, and Undo of each
    for (const [i, t, len, lead] of [[0, 0, 60, 0], [1, 0, 40, 5], [2, 0, 200, 0]]) {
      say('words', await k.select(i, t, len, lead)); await sleep(700); say(await k.bar()); await ctx.snap('bar ' + i);
      const c = (await ctx.controls()).filter((x) => /remove|erase|clear/i.test(x)); say(c);
      if (c.length) { await ctx.press(new RegExp('^' + c[0].replace(/[^\w ]/g, '.') )); await sleep(400); say('toast', await k.toasts()); say(await k.stores('AnnotationStore', 'NoteStore')); await ctx.snap('off ' + i); say('undo', await k.undo()); say(await k.stores('AnnotationStore', 'NoteStore')); }
      await k.esc(2);
      say('words', await k.select(i, t, len, lead)); await sleep(600); await ctx.press(/^green/i).catch((e) => say(e.message.slice(0, 200))); await sleep(400); say('toast', await k.toasts()); say(await k.stores('AnnotationStore')); say('undo', await k.undo()); say(await k.stores('AnnotationStore')); await k.esc(2); await ctx.snap('after ' + i);
    }
  },
  lists: async (k, ctx, say) => {
    for (const list of [/^Highlights/, /^Notes/, /^Bookmarks/, /^Links/]) {
      const open = async () => { await k.tab('Yours'); await ctx.press(list); await sleep(900); };
      await open(); await ctx.snap('list ' + list); const r = await rows(k); say(r.slice(0, 60));
      const more = r.filter((x) => /options|^more|^remove|^delete/i.test(x)); say('ways', more.slice(0, 8));
      for (const m of [more[0], more[1], more[more.length - 1]].filter((x, i, a) => x && a.indexOf(x) === i)) {
        await open(); await ctx.press(new RegExp('^' + m.replace(/[^\w ]/g, '.'))); await sleep(600); await ctx.snap('row menu ' + m); say('focus', await ctx.focus());
        const c = (await ctx.controls()).filter((x) => /^(remove|delete)/i.test(x)); say(m, c);
        if (!c.length) continue;
        await ctx.press(/^(remove|delete)/i); await sleep(500); await ctx.snap('asked ' + m); say('focus', await ctx.focus());
        if (!/Undo/.test(await k.toasts())) { const again = (await ctx.controls()).filter((x) => /^(remove|delete|yes)/i.test(x)); say('again', again); if (again.length) { await ctx.press(new RegExp('^' + again[0].replace(/[^\w ]/g, '.'))); await sleep(500); } }
        say('toast', await k.toasts()); say(await k.stores(...S)); await ctx.snap('off ' + m); say('focus', await ctx.focus()); say('undo', await k.undo()); await sleep(300); say(await k.stores(...S)); await ctx.snap('back ' + m);
      }
    }
  },
  saved: async (k, ctx, say) => {
    await k.tab('Read'); await ctx.press(/Answers Only God/); await sleep(1500); await ctx.press(/saved/i); await sleep(1200); await ctx.snap('saved'); const r = await rows(k); say(r);
    const m = r.filter((x) => /remove|delete/i.test(x)); say(m);
    if (m.length) { await ctx.press(new RegExp('^' + m[0].replace(/[^\w ]/g, '.'))); await sleep(500); await ctx.snap('asked'); say('toast', await k.toasts()); }
  },
};
const want = (process.argv[2] || Object.keys(W).join(',')).split(',');
for (const w of want) await both('undo: ' + w, async (ctx, say) => { const k = kit(ctx, say); await openWith(ctx); await W[w](k, ctx, say); }, { max: 14 });
