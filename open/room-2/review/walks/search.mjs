// search as a reader uses it: recent searches and taking them away, the Bible in another edition, both orders, nothing found, his own things, a result and back, a file that does not come
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const at = (tab, more = {}) => (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, ...tab }]; st.activeTabIdx = 0; Object.assign(st.settings, more); };
const S = (more, set) => at({ screen: 'search', searchQuery: '', ...more }, set);
const ready = (ctx) => ctx.page.waitForFunction(() => { const i = document.querySelector('.search-input'); return i && i.getClientRects().length && !document.querySelector('.srch-progress') && (!i.value || !document.querySelector('.srch-busy')); }, { timeout: 40000 }).then(() => sleep(900));
const type = async (ctx, q, enter = true) => { await ctx.page.evaluate(() => { const i = document.querySelector('.search-input'); i.focus(); i.select(); }); await ctx.page.keyboard.press('Backspace'); if (q) await ctx.page.keyboard.type(q, { delay: 15 }); if (enter) await ctx.page.keyboard.press('Enter'); await sleep(500); await ready(ctx); };
/** what stands on the page, in words: the count, the lines, the first cards, what is said */
const page = (ctx) => ctx.page.evaluate(() => { const t = (s) => [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length).map((x) => x.innerText.replace(/\s+/g, ' ').trim()); return JSON.stringify({ said: (document.querySelector('.search-screen [role=status]') || {}).textContent, tabs: t('.srch-corpus-btn'), lines: t('.srch-line'), heads: t('.ui-sec, .srch-count, .srch-group-header'), cards: t('.srch-card').slice(0, 6).map((x) => x.slice(0, 220)), n: t('.srch-card').length, rows: t('.srch-recent-row, .srch-row, .ui-row').slice(0, 14).map((x) => x.slice(0, 120)) }); });
const seen = async (ctx, say, label) => { say(label, await page(ctx)); await ctx.snap(label); say('focus', await ctx.focus()); };
const W = {
  recents: [S(), async (ctx, say, k) => {
    await ready(ctx); await seen(ctx, say, 'start'); for (const q of ['faith', 'Hope', 'john 3:16', 'the wheat and the tares', 'hope']) { await type(ctx, q); say(q, await page(ctx)); } await type(ctx, '', false); await seen(ctx, say, 'recent');
    await ctx.press(/^Remove recent search john/); await seen(ctx, say, 'asked'); await ctx.press(/^Cancel/); say('focus', await ctx.focus()); await ctx.press(/^Remove recent search john/); await ctx.press(/^Yes, remove/); await seen(ctx, say, 'one less');
    await ctx.press(/^the wheat and the tares/); await ready(ctx); await seen(ctx, say, 'picked'); await ctx.press(/^Clear search/); await seen(ctx, say, 'cleared box'); await ctx.press(/^Clear all recent/); await ctx.snap('asked all'); await ctx.press(/^Yes, clear/); await seen(ctx, say, 'none left');
    say('kept', await k.ev(() => JSON.stringify(Object.entries(localStorage).filter(([n]) => /recent|search/.test(n)))));
  }],
  editions: [S(), async (ctx, say, k) => {
    for (const [ed, qs] of [['kjv', ['charity suffereth long', 'thou shalt not steal']], ['rvr', ['porque de tal manera amó Dios', 'el amor es sufrido']], ['web', ['yahweh is my shepherd']], ['rnkjv', ['YahuShua']], ['orig', ['ἀγάπη', 'love']]]) {
      await openWith(ctx, 'library', S({}, { translation: ed })); await ready(ctx); for (const q of qs) { await type(ctx, q); await seen(ctx, say, ed + ': ' + q); }
      await ctx.press(/^Bible/); await ready(ctx); await seen(ctx, say, ed + ' Bible tab'); const c = await k.ev(() => { const b = [...document.querySelectorAll('.srch-card button, button.srch-card, .srch-card a, .srch-card')].find((x) => x.getClientRects().length); if (!b) return null; b.click(); return b.innerText.replace(/\s+/g, ' ').slice(0, 80); });
      say('opened', c); await sleep(2200); await ctx.snap(ed + ' the verse'); say(await k.screen()); await k.back(); await sleep(1200); await seen(ctx, say, ed + ' back');
    }
  }],
  orders: [S(), async (ctx, say, k) => {
    await ready(ctx); await type(ctx, 'mercy'); await seen(ctx, say, 'all'); await ctx.press(/^Volumes/); await ready(ctx); await seen(ctx, say, 'volumes'); for (const chip of await k.ev(() => [...document.querySelectorAll('.srch-kinds button')].map((b) => b.textContent))) { await ctx.press(chip.replace(/[\d,]+$/, '').trim()); await seen(ctx, say, 'kind ' + chip); await ctx.press(chip.replace(/[\d,]+$/, '').trim()); }
    await ctx.press(/^Order/); await ctx.snap('order'); await ctx.press(/^Book order/); await ready(ctx); await seen(ctx, say, 'book order'); await k.ev(() => { const h = document.querySelectorAll('.srch-group-header'); if (h[1]) h[1].click(); }); await seen(ctx, say, 'second closed'); await ctx.press(/^Show \d+ more/, { wait: 2500 }).catch((e) => say(e.message.slice(0, 60))); await seen(ctx, say, 'more');
    await ctx.press(/^Order/); await ctx.press(/^Relevance/); await ready(ctx); await seen(ctx, say, 'relevance again'); await ctx.press(/^Order/); await ctx.press(/^Book order/); await ready(ctx); await seen(ctx, say, 'book order again');
    await ctx.press(/^Bible/); await ready(ctx); await seen(ctx, say, 'bible'); await type(ctx, 'I am The Lord and I do not change'); await seen(ctx, say, 'a passage'); await ctx.press(/^Show [\d,]+ partial/, { wait: 2500 }).catch((e) => say(e.message.slice(0, 60))); await seen(ctx, say, 'the partial ones');
  }],
  none: [S(), async (ctx, say, k) => {
    await ready(ctx); for (const q of ['zzxqv', 'gensis', 'wrold', 'the and of', '…', '🕊', 'pork', '"no such words in a row here"', 'faihtful servant', 'a', 'psalm 200', 'john 3:99', 'letter of 1 january 2005', '/random2', 'what does The Lord say about marriage']) { await type(ctx, q); await seen(ctx, say, q); }
  }],
  suggest: [S(), async (ctx, say, k) => {
    await ready(ctx); for (const q of ['exo', 'the wi', 'jo', '1 co', '/', 'garden']) { await type(ctx, q, false); await seen(ctx, say, 'typing ' + q); await ctx.page.keyboard.press('ArrowDown'); await ctx.page.keyboard.press('ArrowDown'); say('option', await k.ev(() => { const i = document.querySelector('.search-input'); const o = document.getElementById(i.getAttribute('aria-activedescendant')); return i.getAttribute('aria-expanded') + ' ' + (o ? o.innerText.replace(/\s+/g, ' ') : null); })); await ctx.page.keyboard.press('ArrowUp'); await ctx.page.keyboard.press('ArrowUp'); await ctx.page.keyboard.press('ArrowUp'); await ctx.snap('option ' + q); await ctx.page.keyboard.press('Escape'); await seen(ctx, say, 'closed ' + q); await ctx.page.keyboard.press('Escape'); await seen(ctx, say, 'emptied ' + q); }
    await type(ctx, 'exo', false); await ctx.page.keyboard.press('ArrowDown'); await ctx.page.keyboard.press('Enter'); await sleep(2000); say(await k.screen()); await ctx.snap('gone to'); await k.back(); await sleep(1000); await seen(ctx, say, 'back');
  }],
  yours: [at({ screen: 'vot-letter', letterId: 'the-wide-path' }), async (ctx, say, k) => {
    await sleep(1500); await ctx.press(/^Search/); await ready(ctx); await seen(ctx, say, 'from a letter'); const words = await k.ev(() => { const n = window.NoteStore.list()[0], b = window.BookmarkStore.all()[0], j = window.JournalStore.all()[0]; return [n && n.body, b && (b.label || b.title), j && (j.title || '')].map((x) => String(x || '').split(/\s+/).slice(0, 2).join(' ')); });
    for (const q of [...words.filter(Boolean), 'path', 'the wide']) { await type(ctx, q); await seen(ctx, say, 'mine: ' + q); } await ctx.press(/^Find “/, { wait: 2500 }).catch((e) => say(e.message.slice(0, 60))); await sleep(1500); say(await k.screen()); await ctx.snap('found in the letter'); say('focus', await ctx.focus()); await k.back(); await sleep(900); await seen(ctx, say, 'back');
  }],
  open: [S(), async (ctx, say, k) => {
    await ready(ctx); await type(ctx, 'living water'); for (const i of [0, 3, 6]) { const n = await k.ev((i) => { const c = [...document.querySelectorAll('.srch-card')].filter((x) => x.getClientRects().length)[i]; if (!c) return null; const b = c.matches('button') ? c : c.querySelector('button') || c; b.scrollIntoView({ block: 'center' }); b.click(); return c.innerText.replace(/\s+/g, ' ').slice(0, 90); }, i); say(i, n); await sleep(2300); say(await k.screen()); await ctx.snap('result ' + i); say('focus', await ctx.focus()); await k.back(); await sleep(1100); await seen(ctx, say, 'back ' + i); }
  }],
  place: [S(), async (ctx, say, k) => {
    await ready(ctx); await type(ctx, 'jn 3:16'); await seen(ctx, say, 'a place'); await ctx.press(/^Volumes/); await sleep(1500); await seen(ctx, say, 'the letters that cite it'); await type(ctx, 'psalm 23'); await seen(ctx, say, 'a psalm'); await ctx.press(/^All/); await ready(ctx); await seen(ctx, say, 'a psalm, all');
  }],
  fails: [at({ screen: 'home' }), async (ctx, say, k) => {
    ctx.block.re = /bundle-w|search-(meaning|index|pack)|embeddings/; await sleep(500); await ctx.press(/^Search/); await sleep(9000); await seen(ctx, say, 'no worker'); await type(ctx, 'faith').catch((e) => say('typing: ' + e.message.slice(0, 80))); await seen(ctx, say, 'searched without it'); ctx.block.re = null; await k.back(); await sleep(600);
  }],
};
for (const w of (process.argv[2] || Object.keys(W).join(',')).split(',')) await both('search: ' + w, async (ctx, say) => { const k = kit(ctx, say); await openWith(ctx, 'library', W[w][0]); await sleep(900); await W[w][1](ctx, say, k); say('errors', [...new Set(ctx.errors)].filter((e) => !/404|ERR_FAILED/.test(e)).slice(0, 4)); }, { max: 10, lines: 10, start: { at: Date.UTC(2026, 11, 20, 17) } });
process.exit(0);
