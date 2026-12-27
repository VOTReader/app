// the very first opening: the pages before the letter, the letter and its tour offer, the tour's first steps, the tip in the menu and what takes it away, Home with nothing in it, every empty shelf, a first mark
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { sayStored } from '../stored.mjs';
const vis = (k, re) => k.ev((s) => [...document.querySelectorAll('button,[role=button],a')].some((b) => new RegExp(s).test((b.getAttribute('aria-label') || b.textContent || '').trim()) && b.getBoundingClientRect().width > 0 && !b.closest('[inert]')), re.source);
const begin = async (k, ctx, say, snap) => { await ctx.go(); await ctx.wait(() => document.querySelector('#root button')); await sleep(900); for (let i = 0; i < 12 && !(await vis(k, /^Begin Reading/)); i++) { if (snap) { say('page', i, await ctx.controls(), await ctx.focus()); await ctx.snap('page ' + i); } if (await vis(k, /^Continue/)) await ctx.press(/^Continue/); await sleep(500); } if (snap) { say('last', await ctx.controls()); await ctx.snap('last page'); } await ctx.press(/^Begin Reading/); await sleep(2000); };
const W = {
  tour: async (k, ctx, say) => {
    await begin(k, ctx, say, true); say(await k.screen(), await ctx.controls()); await ctx.snap('the letter'); say('focus', await ctx.focus()); await sleep(1500); await ctx.snap('the offer'); say(await ctx.controls());
    const p = await ctx.press(/^(Show me|Take the tour|Yes|Start|Show)/, { wait: 4000 }).catch((e) => { say(e.message.slice(0, 200)); return null; }); say('pressed', p); await sleep(1500); for (let i = 0; i < 4; i++) { say('step', i, await ctx.controls(), await ctx.focus()); await ctx.snap('tour ' + i); await ctx.press(/^(Next|Continue|Got it|Skip)/, { wait: 2500 }).catch((e) => say(e.message.slice(0, 40))); await sleep(900); }
    await k.esc(2); await sleep(500); await ctx.snap('tour left'); say('focus', await ctx.focus()); await sayStored(ctx, say, 'after the tour');
  },
  later: async (k, ctx, say) => {
    await begin(k, ctx, say, false); await sleep(1500); await ctx.press(/^(Later|Not now|No)/, { wait: 3000 }).catch((e) => say(e.message.slice(0, 200))); await sleep(600); await ctx.snap('no tour'); say('focus', await ctx.focus());
    await ctx.press(/^More/); await sleep(500); say(await ctx.controls()); await ctx.snap('menu with the tip'); await ctx.press(/Got it|Hold|Touch and hold|Press/i, { wait: 2500, sel: '.more-menu-hint' }).catch((e) => say(e.message.slice(0, 120))); await sleep(500); say('focus', await ctx.focus()); await ctx.press(/^More/); await sleep(500); await ctx.snap('menu without it'); await k.esc();
    await k.tab('Read'); await sleep(700); await ctx.snap('home'); say(await ctx.controls()); await k.tab('Listen'); await sleep(900); await ctx.snap('listen'); await k.tab('Yours'); await sleep(900); await ctx.snap('yours'); say(await ctx.controls());
    for (const n of ['Notes', 'Highlights', 'Bookmarks', 'Links', 'Journal', 'History', 'Progress', 'Reading plans']) { const p = await ctx.press(new RegExp('^(Your )?' + n), { wait: 1500 }).catch(() => null); if (!p) { say('no ' + n); continue; } await sleep(900); say(n, await ctx.controls()); await ctx.snap('empty ' + n); await k.back(); await sleep(500); }
    await sayStored(ctx, say, 'nothing yet');
  },
  verse: async (k, ctx, say) => {
    await begin(k, ctx, say, false); await sleep(1500); await ctx.press(/^(Later|Not now|No)/, { wait: 3000 }).catch(() => {}); await k.tab('Read'); await ctx.press(/The Bible/); await sleep(900); await ctx.snap('scriptures'); await ctx.press(/^Genesis/); await sleep(700); await ctx.press(/^(Chapter )?1$/).catch(async (e) => say(e.message.slice(0, 200))); await sleep(1500); await ctx.snap('genesis 1');
    await ctx.press(/^More/); await sleep(500); await ctx.snap('menu, a verse tip'); await k.esc(); await k.touch('[data-hl-key="bible:genesis:1:3"]'); await sleep(900); await ctx.snap('a verse tapped'); say(await k.bar()); const c = await k.ev(() => { const b = document.querySelector('.sel-toolbar .sel-color-btn, .sel-toolbar [data-color]'); if (!b) return null; b.click(); return b.getAttribute('data-color') || b.className; }); say('color', c); await sleep(900); say(await k.toasts()); await ctx.snap('the first mark'); await k.esc();
    await ctx.press(/^More/); await sleep(500); await ctx.snap('menu, a mark made'); await k.esc(); await sayStored(ctx, say, 'one mark');
  },
};
const wide = process.argv.includes('--wide');
for (const w of ((process.argv[2] || '').startsWith('--') || !process.argv[2] ? Object.keys(W).join(',') : process.argv[2]).split(',')) await both('first run' + (wide ? ' wide' : '') + ': ' + w, async (ctx, say) => { await W[w](kit(ctx, say), ctx, say); }, { max: 14, lines: 12, start: { sound: 10, ...(wide ? { view: { width: 1280, height: 860, deviceScaleFactor: 1 } } : {}) } });
process.exit(0);
