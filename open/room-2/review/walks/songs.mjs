// the songs: their first page, a list, one song's menu, playing with its words, Up next, keeping songs, one's own songs, the whole list, people, downloads of files, a letter that is sung, reading with music; without the catalogue
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { songs, giveSongs } from '../fx/songs.mjs';
const cat = await songs();
const at = (tab, more = {}) => (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, ...tab }]; st.activeTabIdx = 0; Object.assign(st.settings, more); };
const SONGS = at({ screen: 'audio-library-songs' });
const st = (k) => k.ev(() => { const s = window.AudioPlayer && window.AudioPlayer.getState(); if (!s) return 'none'; const t = s.track || {}; return JSON.stringify({ title: t.title, key: t.key, status: s.status, playing: s.playing, q: (s.queue || []).length }); });
const step = async (k, ctx, say, label, page = true) => { say(label, 'focus', await ctx.focus(), 'toast', await k.toasts()); if (page) await ctx.snap(label, 'body', 3000); };
const some = async (ctx, re) => (await ctx.controls()).filter((x) => re.test(x)).slice(0, 12);
const W = {
  list: [SONGS, async (k, ctx, say) => {
    await step(k, ctx, say, 'songs'); await ctx.press(/^♪?Volume One/); await sleep(700); await step(k, ctx, say, 'volume one'); const c = await ctx.controls(); say(c);
    for (const n of ['Sort', 'Order', 'Filter', 'Sound']) { const p = await ctx.press(new RegExp('^' + n), { wait: 600 }).catch(() => null); if (p) { await step(k, ctx, say, 'open ' + n); const o = await some(ctx, /^(Title|Newest|Maker|A to Z|Longest|Name)/); say(o); if (o[0]) { await ctx.press(o[0].slice(0, 12)); await sleep(400); await step(k, ctx, say, 'by ' + o[0].slice(0, 12)); } else await k.esc(); } }
    await ctx.press(/^(More|Options)/, { nth: 1, wait: 1500 }).catch((e) => say(e.message.slice(0, 60))); await sleep(500); await step(k, ctx, say, 'one song'); say(await some(ctx, /./)); for (const n of ['Play next', 'Add to Up next', 'Save', 'Keep', 'Add to']) { const p = await ctx.press(new RegExp('^' + n), { wait: 700 }).catch(() => null); if (p) { await sleep(700); await step(k, ctx, say, n); await k.esc(); await ctx.press(/^(More|Options)/, { nth: 1, wait: 1500 }).catch(() => {}); await sleep(400); } }
    await k.esc(2); await step(k, ctx, say, 'closed');
  }],
  play: [SONGS, async (k, ctx, say) => {
    await ctx.press(/^♪?Volume One/); await sleep(700); await ctx.press(/^Play /, { nth: 0 }); await sleep(1800); say(await st(k)); await step(k, ctx, say, 'playing'); await ctx.press(/open the player|now playing|full player/i, { wait: 2000 }).catch((e) => say(e.message.slice(0, 200))); await sleep(900); await step(k, ctx, say, 'player'); say(await ctx.controls());
    for (const n of ['Lyrics', 'Words', 'Up next', 'Shuffle', 'Repeat', 'More', 'Speed', 'Sleep', 'Love', 'Keep', 'Skip', 'Next', 'Previous']) { const p = await ctx.press(new RegExp('^' + n, 'i'), { wait: 500 }).catch(() => null); if (p) { await sleep(700); say(n, p, await st(k)); await step(k, ctx, say, 'pressed ' + n); if (/^(Lyrics|Words|Up next|More|Speed|Sleep|Keep)/.test(n)) await k.esc(); await sleep(300); if (!(await some(ctx, /pause|play/i)).length) await ctx.press(/open the player|now playing|full player/i, { wait: 900 }).catch(() => {}); } }
    await k.esc(2); await step(k, ctx, say, 'closed');
  }],
  yours: [SONGS, async (k, ctx, say) => {
    await ctx.press(/^Your songs/); await sleep(700); await step(k, ctx, say, 'your songs, none'); say(await ctx.controls()); await k.back(); await sleep(500); await ctx.press(/All songs/); await sleep(900); await step(k, ctx, say, 'all songs'); await ctx.press(/^(Heart|Love|Save|Keep) /, { nth: 0, wait: 1500 }).catch((e) => say(e.message.slice(0, 60))); await sleep(900); await step(k, ctx, say, 'one kept'); await ctx.press(/^(Heart|Love|Save|Keep) /, { nth: 2, wait: 900 }).catch(() => {}); await sleep(900);
    await k.back(); await sleep(500); await ctx.press(/^Your songs/); await sleep(900); await step(k, ctx, say, 'your songs'); say(await ctx.controls()); await ctx.press(/^(New playlist|New list|Make a playlist|Create)/, { wait: 900 }).catch((e) => say(e.message.slice(0, 60))); await sleep(500); await step(k, ctx, say, 'a new list?');
    await k.esc(); await ctx.press(/^(Remove|Take|Unsave|Unlove|Loved|Kept|Saved)/, { wait: 900 }).catch(() => {}); await sleep(500); await step(k, ctx, say, 'taken away?'); say(await k.undo()); await step(k, ctx, say, 'after undo');
  }],
  people: [SONGS, async (k, ctx, say) => {
    await ctx.press(/^People/); await sleep(700); await step(k, ctx, say, 'people'); await k.back(); await sleep(400); await ctx.press(/hmarie777/); await sleep(700); await step(k, ctx, say, 'one maker'); await k.back(); await sleep(400); for (const n of ['About a Letter', 'Scripture', 'Prayers', 'Spanish', 'New', 'Calm']) { await ctx.press(new RegExp('^♪?' + n)); await sleep(700); await step(k, ctx, say, n); await k.back(); await sleep(400); }
    await ctx.press(/^Download everything/); await sleep(900); await step(k, ctx, say, 'downloads'); say(await ctx.controls()); await ctx.press(/^(Download|Get|Zip)/, { nth: 0, wait: 900 }).catch(() => {}); await sleep(700); await step(k, ctx, say, 'asked');
  }],
  search: [SONGS, async (k, ctx, say) => {
    await ctx.press(/^Song, letter or person/, { sel: 'button,input,[role=searchbox]', wait: 1500 }).catch(() => {}); await sleep(500); await step(k, ctx, say, 'search'); await ctx.page.keyboard.type('chris', { delay: 20 }); await sleep(900); await step(k, ctx, say, 'chris'); await ctx.page.keyboard.type('zzz', { delay: 20 }); await sleep(700); await step(k, ctx, say, 'nothing'); await k.esc(); await step(k, ctx, say, 'closed');
  }],
  letter: [at({ screen: 'vot-one-letter', letterId: 'christmas' }), async (k, ctx, say) => {
    await sleep(1500); await step(k, ctx, say, 'a letter sung'); say(await some(ctx, /sung|music|song|listen/i)); await ctx.press(/sung/i, { wait: 2500 }).catch((e) => say(e.message.slice(0, 200))); await sleep(1500); say(await st(k)); await step(k, ctx, say, 'sung'); say(await some(ctx, /./));
    await k.esc(2); await ctx.press(/^More/, { wait: 1500 }).catch(() => {}); await sleep(500); await step(k, ctx, say, 'menu'); say(await some(ctx, /music|song|listen/i)); await k.esc();
  }],
  music: [SONGS, async (k, ctx, say) => {
    await ctx.press(/Spoken/, { wait: 2500 }).catch((e) => say(e.message.slice(0, 900))); await sleep(700); await step(k, ctx, say, 'spoken'); await ctx.press(/^Letters read with music/, { wait: 2500 }).catch((e) => say(e.message.slice(0, 900))); await sleep(900); await step(k, ctx, say, 'read with music'); say(await ctx.controls());
    await ctx.press(/^Play /, { wait: 2500 }).catch((e) => say(e.message.slice(0, 300))); await sleep(1500); say(await st(k)); await step(k, ctx, say, 'one plays'); await ctx.press(/^Read /, { wait: 2500 }).catch((e) => say(e.message.slice(0, 300))); await sleep(1500); await step(k, ctx, say, 'read along'); say(await k.screen());
  }],
};
for (const w of (process.argv[2] || Object.keys(W).join(',')).split(',')) await both('songs: ' + w, async (ctx, say) => { const k = kit(ctx, say); await openWith(ctx, 'library', W[w][0]); await sleep(1500); await W[w][1](k, ctx, say); }, { max: 14, lines: 12, start: { sw: true, sound: 20, give: giveSongs(cat), even: (d) => d.replace(/style="width: [\d.]+%;"/g, 'style="width: TIME"').replace(/\d+:\d\d of 0:20/g, 'TIME of 0:20'), before: [() => { let n = 0; Math.random = () => 0.37 + (n++ % 100000) * 1e-7; }] } });
process.exit(0);
