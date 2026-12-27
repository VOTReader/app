/* a lazy file that does not land: the page that needs it, its own way to try again (still refused, then let through), and the signal's return by itself.
   node walks/missing.mjs [vot,bible,...] [--wide] */
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const T = (screen, more = {}) => ({ screen, ...more });
const W = {
  vot: [/bundle-a-vot/, [T('home'), T('volumes-home'), T('vot-index'), T('vot-letter', { letterId: 'the-wide-path' }), T('wtlb-one-entry', { letterId: 'the-king-eternal' }), T('audio-library'), T('audio-library-collection', { audioColKey: 'two' }), T('my-progress'), T('highlights'), T('notes'), T('links'), T('bookmarks')]],
  bible: [/bundle-a-bible/, [T('scriptures-home'), T('bible-idx', { bookId: 'john' }), T('bible-ch', { bookId: 'john', chapterNum: 3 }), T('audio-library-bible'), T('links')]],
  matthew: [/bundle-a-matthew/, [T('matthew-idx'), T('matthew-ch', { chapterNum: 5 })]],
  answers: [/data\/answers\.js/, [T('answers-home'), T('answers-entry', { letterId: 'there-is-no-other' }), T('links')]],
  meta: [/answers-meta/, [T('answers-home'), T('answers-entry', { letterId: 'there-is-no-other' })]],
  studies: [/bible-studies/, [T('studies-home'), T('bible-study-index', { studyId: 'more-than-a-man' }), T('bible-study-chapter', { studyId: 'more-than-a-man', studyChapterId: 'more-than-a-man-ch1' }), T('audio-library-studies'), T('audio-library-collection', { audioColKey: 'study:more-than-a-man' }), T('journal-home'), T('my-progress')]],
  web: [/scripture-web-data/, [T('scripture-web')]],
  cites: [/verse-(cites|related)/, [T('bible-ch', { bookId: 'john', chapterNum: 3 })], async (c, k) => { await k.touch('[data-hl-key="bible:john:3:16"]', 0); await sleep(900); }],
  sync: [/audio-(sync|lengths)|bible-sync/, [T('vot-letter', { letterId: 'the-wide-path' }), T('audio-library-collection', { audioColKey: 'two' })], async (c) => { await c.press(/^(Listen|Play)/, { wait: 1500 }).catch(() => {}); await sleep(1500); }],
};
const wide = process.argv.includes('--wide'), view = wide ? { width: 1280, height: 860, deviceScaleFactor: 1 } : undefined;
const words = (k) => k.ev(() => { const p = [...document.querySelectorAll('.screen-layout, #root')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).pop(); return p.innerText.replace(/\s+/g, ' ').slice(0, 420); });
const retry = (l) => l.find((x) => /try again|retry|load again/i.test(x));
const pick = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : Object.keys(W).join(',')).split(',');
for (const w of pick) for (const t of W[w][1]) await both('missing ' + w + ': ' + t.screen + (t.audioColKey ? ' ' + t.audioColKey : ''), async (ctx, say) => {
  const k = kit(ctx, say), [re, , act] = W[w]; ctx.block.re = re;
  await openWith(ctx, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, title: '', subtitle: '', ...t }]; st.activeTabIdx = 0; });
  await sleep(2600); if (act) await act(ctx, k); say('refused', await words(k)); let c = await ctx.controls(); say(c); await ctx.snap('refused', 'body', 2500); say('focus', await ctx.focus(), 'toast', await k.toasts());
  let r = retry(c); if (r) { await ctx.press(new RegExp('^' + r.slice(0, 40).replace(/[^\w ]/g, '.'))); await sleep(2200); say('tried again, refused', await words(k)); await ctx.snap('tried again', 'body', 2500); say('focus', await ctx.focus()); }
  ctx.block.re = null; await k.ev(() => { window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); }); await sleep(2600); say('the signal is back', await words(k)); await ctx.snap('signal', 'body', 2500);
  c = await ctx.controls(); r = retry(c); if (r) { await ctx.press(new RegExp('^' + r.slice(0, 40).replace(/[^\w ]/g, '.'))); await sleep(3000); say('tried again', await words(k)); await ctx.snap('landed', 'body', 2500); say('focus', await ctx.focus()); } else say('nothing to press', c.length);
  await k.back(); await sleep(900); say('Back', await k.screen()); if (!r) { await ctx.go(); await sleep(2500); say('opened again', (await words(k)).slice(0, 200)); }
}, { max: 8, lines: 8, start: { view, sound: 20 } });
process.exit(0);
