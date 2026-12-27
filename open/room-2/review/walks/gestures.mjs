/* the finger itself: a sheet pulled by its handle (a little, far enough, a tap on it), a page swiped, two taps for the full screen, auto-scroll and what stops it,
   a queue put in another order, a tab thrown away, a home card held and carried, two fingers on the web, a long press on words */
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const at = (t) => (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, ...t }]; st.activeTabIdx = 0; };
const LETTER = at({ screen: 'vot-letter', letterId: 'the-wide-path' }), MARKED = at({ screen: 'vot-letter', letterId: 'the-seventh-day' });
async function hand(ctx) {
  const c = await ctx.page.createCDPSession(); const send = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id, radiusX: 8, radiusY: 8, force: 1 })) });
  const h = { down: (...p) => send('touchStart', p), move: (...p) => send('touchMove', p), up: () => send('touchEnd', []),
    drag: async (a, b, { steps = 12, ms = 480, hold = 0 } = {}) => { await h.down(a); if (hold) await sleep(hold); for (let i = 1; i <= steps; i++) { await h.move([a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps]); await sleep(ms / steps); } await sleep(60); await h.up(); await sleep(700); },
    tap: async (x, y) => { await h.down([x, y]); await sleep(40); await h.up(); } };
  return h;
}
const top = (k) => k.ev(() => { const s = [...document.querySelectorAll('.screen-scroll')].find((x) => x.getClientRects().length && !x.closest('[inert]')); return s ? Math.round(s.scrollTop) : -1; });
const sheets = (k) => k.ev(() => { const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'; return JSON.stringify([...document.querySelectorAll('[role=dialog],[aria-modal=true],[role=menu],.rd-sheet,.sel-toolbar,.ann-chip')].filter(vis).map((e) => (e.getAttribute('aria-label') || e.className.toString().slice(0, 40)) + (e.style.transform ? ' MOVED ' + e.style.transform : ''))); });
const grip = (k, sel = '.sheet-grab,.sheet-handle-grab') => k.ev((sel) => { const g = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').pop(); if (!g) return null; const r = g.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; }, sel);
/** one sheet: pulled a little, pulled far, tapped on its bar */
async function pull(k, ctx, say, h, name, open, sel) {
  await open(); await sleep(700); let g = await grip(k, sel); if (!g) { say(name, 'no handle here', await sheets(k)); return; }
  await h.drag(g, [g[0], g[1] + 36]); say(name, 'pulled a little:', await sheets(k)); g = await grip(k, sel); if (!g) { say(name, 'went'); await open(); await sleep(700); g = await grip(k, sel); if (!g) return; }
  await h.drag(g, [g[0], Math.min(905, g[1] + 170)]); say(name, 'pulled far:', await sheets(k), 'focus', await ctx.focus(), 'toast', await k.toasts());
  await open(); await sleep(700); g = await grip(k, sel); if (!g) { say(name, 'not open again', await sheets(k)); return; } await h.tap(...g); await sleep(700); say(name, 'its bar tapped:', await sheets(k), 'focus', await ctx.focus());
  if ((await sheets(k)) !== '[]') await k.esc(1);
}
let turn = 0; const pick = (k) => k.select(3 + (turn % 4), 0, 28 + (turn++ % 9));
const words = (k) => k.ev(() => getSelection().removeAllRanges());
const W = {
  sheets: async (k, ctx, say, h) => {
    turn = 0; await openWith(ctx, 'library', MARKED); await sleep(1500); const m = 'mark[data-group-id]';
    await pull(k, ctx, say, h, 'more', () => ctx.press(/^More/)); await pull(k, ctx, say, h, 'a mark', () => k.tap(m, 0));
    await pull(k, ctx, say, h, 'the bar', async () => { await words(k); await sleep(400); await pick(k); await sleep(900); }); await words(k); await sleep(500);
    await pull(k, ctx, say, h, 'a note', async () => { await words(k); await sleep(400); await pick(k); await sleep(900); await ctx.press(/^Note$/); }); await words(k); await sleep(500);
    await pull(k, ctx, say, h, 'a link', async () => { await words(k); await sleep(400); await pick(k); await sleep(900); await ctx.press(/^Link/); }); await words(k); await sleep(500);
    await k.tab('Read').catch(() => {}); await pull(k, ctx, say, h, 'the gear', () => ctx.press(/^Quick settings/)); await ctx.snap('after them', 'body', 2500);
  },
  sheets2: async (k, ctx, say, h) => {
    await openWith(ctx, 'library', at({ screen: 'answers-entry', letterId: 'there-is-no-other' })); await sleep(1500); const c = await ctx.controls(); say(c.slice(0, 30));
    for (const n of c.filter((x) => /share|theme|part|more|jump|contents|go to/i.test(x)).slice(0, 5)) await pull(k, ctx, say, h, n, () => ctx.press(new RegExp('^' + n.slice(0, 30).replace(/[^\w ]/g, '.')), { wait: 1500 }).catch(() => {}));
    await openWith(ctx, 'library', at({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 })); await sleep(1500); const d = await ctx.controls(); say(d.slice(0, 30));
    for (const n of d.filter((x) => /translation|more|go to|bookmark/i.test(x)).slice(0, 5)) await pull(k, ctx, say, h, n, () => ctx.press(new RegExp('^' + n.slice(0, 30).replace(/[^\w ]/g, '.')), { wait: 1500 }).catch(() => {}));
    await openWith(ctx, 'library', LETTER); await sleep(1500); await pull(k, ctx, say, h, 'a verse', () => k.touch('button.fn-num, .fn-num, sup button, .fn-ref', 0)); await pull(k, ctx, say, h, 'bookmarks', () => ctx.press(/bookmark/i, { wait: 1500 }).catch(() => {}));
  },
  swipe: async (k, ctx, say, h) => {
    for (const [name, t] of [['letter', { screen: 'vot-letter', letterId: 'the-wide-path' }], ['chapter', { screen: 'bible-ch', bookId: 'john', chapterNum: 3 }], ['answers', { screen: 'answers-entry', letterId: 'there-is-no-other' }]]) {
      await openWith(ctx, 'library', at(t)); await sleep(1500); say(name, await k.screen()); await h.drag([330, 520], [250, 520], { ms: 500 }); await sleep(500); say('a little', await k.screen()); await h.drag([350, 520], [40, 520], { ms: 260 }); await sleep(1200); say('to the left', await k.screen(), 'top', await top(k), 'focus', await ctx.focus()); await ctx.snap(name + ' next', 'body', 2500);
      await h.drag([60, 520], [380, 520], { ms: 260 }); await sleep(1200); say('to the right', await k.screen(), 'top', await top(k)); await h.drag([60, 520], [380, 520], { ms: 260 }); await sleep(1200); say('again', await k.screen()); await h.drag([200, 700], [200, 300], { ms: 300 }); await sleep(900); say('up the page', (await top(k)) > 100); await h.drag([200, 600], [90, 300], { ms: 300 }); await sleep(900); say('slanting', await k.screen()); await k.back(); await sleep(700); say('back', await k.screen());
    }
  },
  full: async (k, ctx, say, h) => {
    await openWith(ctx, 'library', LETTER); await sleep(1500); const full = () => k.ev(() => !!document.fullscreenElement + ' ' + document.documentElement.className);
    const free = () => k.ev(() => { const s = [...document.querySelectorAll('.screen-scroll')].find((x) => x.getClientRects().length && !x.closest('[inert]')); const r = s.getBoundingClientRect(); for (let y = r.top + 60; y < r.bottom - 60; y += 9) for (const x of [6, 10, 402, 406]) { const e = document.elementFromPoint(x, y); if (e && s.contains(e) && !e.closest('button,a,mark,[role=button],input')) return [x, Math.round(y)]; } return null; });
    const p = await free(); say('a free place', p); await h.tap(...p); await sleep(110); await h.tap(...p); await sleep(900); say('two taps', await full(), 'toast', await k.toasts()); await ctx.snap('full', 'body', 2500); await h.tap(...p); await sleep(110); await h.tap(...p); await sleep(900); say('two more', await full(), 'toast', await k.toasts());
    await h.tap(...p); await sleep(700); await h.tap(...p); await sleep(600); say('two slow ones', await full()); await ctx.press(/^More/); await ctx.press(/^Full screen/); await sleep(900); say('the row', await full(), 'focus', await ctx.focus()); await ctx.press(/^More/).catch(() => {}); say((await ctx.controls()).filter((x) => /full/i.test(x))); await k.esc(1); await ctx.press(/^More/).catch(() => {}); await ctx.press(/full screen/i).catch(() => {}); await sleep(900); say('the row again', await full());
  },
  auto: async (k, ctx, say, h) => {
    await openWith(ctx, 'library', LETTER); await sleep(1500); const box = async () => (await k.ev(() => document.body.className)) + ' [' + (await ctx.controls()).filter((x) => /scroll|faster|slower|speed|pace|pause/i.test(x)).join(' | ') + ']';
    const goes = async (ms = 1600) => { const a = await top(k); await sleep(ms); return (await top(k)) > a + 3; };
    await ctx.press(/^More/); await ctx.press(/^Auto-scroll/); await sleep(1200); say('on', await box(), 'goes', await goes(), 'focus', await ctx.focus()); await ctx.snap('on', 'body', 2500); const c = await ctx.controls(); const names = c.filter((x) => /scroll|faster|slower|speed|pace|stop|pause/i.test(x)); say(names);
    const play = names.find((x) => /start|play|begin|resume/i.test(x)); if (play) { await ctx.press(new RegExp('^' + play.slice(0, 30).replace(/[^\w ]/g, '.'))); await sleep(1500); say('begun', await box(), 'goes', await goes()); }
    await h.down([200, 500]); await sleep(500); say('a finger on it', 'goes', await goes()); await h.up(); await sleep(1500); say('lifted', await box(), 'goes', await goes(2500)); await h.drag([200, 600], [200, 420], { ms: 300 }); await sleep(2500); say('moved by hand', await box(), 'goes', await goes(2500));
    for (const n of (await ctx.controls()).filter((x) => /faster|slower/i.test(x))) { await ctx.press(new RegExp('^' + n.slice(0, 30).replace(/[^\w ]/g, '.'))); await sleep(500); say(n, await box()); } await ctx.page.mouse.move(200, 500); await ctx.page.mouse.wheel({ deltaY: 200 }); await sleep(2500); say('the wheel', await box(), 'goes', await goes(2500)); await ctx.page.keyboard.press('ArrowDown'); await sleep(1800); say('a key', await box(), 'goes', await goes(2500));
    await ctx.press(/^More/); await sleep(700); say('menu over it', await box(), 'goes', await goes()); await k.esc(1); await sleep(1500); say('menu gone', await box(), 'goes', await goes(2500)); await k.select(5, 0, 30); await sleep(1200); say('words chosen', await box(), 'goes', await goes()); await words(k); await sleep(2500); say('let go', await box(), 'goes', await goes(2500));
    await sleep(4500); say('left alone', await box(), await k.ev(() => { const e = [...document.querySelectorAll('[class*=autoscroll],[class*=auto-scroll],[class*=asc-]')].filter((x) => x !== document.body && x.getClientRects().length && x.querySelector('button'))[0]; return e ? e.className : 'none'; })); await ctx.press(/^More/); await ctx.press(/^Auto-scroll/).catch(() => {}); await sleep(900); say('off', await box(), 'goes', await goes());
  },
  tabs: async (k, ctx, say, h) => {
    await openWith(ctx); await sleep(1200); await ctx.press(/^Open tabs/); await sleep(900); await ctx.snap('tabs', 'body', 2500); const card = () => k.ev(() => { const c = [...document.querySelectorAll('.tab-switcher [class*=card], .tab-card, [class*=tab-sw] li')].filter((x) => x.getClientRects().length); const r = c.length ? c[c.length - 1].getBoundingClientRect() : null; return r ? [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2), c.length] : null; });
    let c = await card(); say('cards', c && c[2]); if (!c) { say(await ctx.controls()); return; } await h.drag([c[0], c[1]], [c[0] - 30, c[1]]); say('a little', (await card())?.[2]); await h.drag([c[0], c[1]], [Math.max(4, c[0] - 230), c[1]], { ms: 240 }); await sleep(700); say('thrown', (await card())?.[2], await k.toasts(), await ctx.focus()); say('undo', await k.undo(), (await card())?.[2]); await ctx.snap('after', 'body', 2500);
  },
  home: async (k, ctx, say, h) => {
    await openWith(ctx, 'library', at({ screen: 'home' })); await sleep(1500); const cards = () => k.ev(() => { const l = [...document.querySelectorAll('.home-card, .home-tile, [data-home-id], [data-card-id]')].filter((x) => x.getClientRects().length && !x.closest('[inert]')); return l.map((x) => [x.textContent.trim().slice(0, 24), Math.round(x.getBoundingClientRect().x + x.getBoundingClientRect().width / 2), Math.round(x.getBoundingClientRect().y + 20)]); });
    const c = await cards(); say(c.map((x) => x[0])); if (c.length < 3) { say((await ctx.controls()).slice(0, 30)); return; } await h.drag([c[1][1], c[1][2]], [c[2][1], c[2][2] + 40], { hold: 700, steps: 20, ms: 700 }); await sleep(900); say('carried', (await cards()).map((x) => x[0])); say('toast', await k.toasts()); await ctx.snap('home', 'body', 2500);
  },
  hold: async (k, ctx, say, h) => {
    await openWith(ctx, 'library', LETTER); await sleep(1500); const p = await k.ev(() => { const q = [...document.querySelectorAll('[data-hl-key]')].filter((x) => x.getClientRects().length && !x.closest('[inert]') && x.textContent.trim().length > 60)[1]; q.scrollIntoView({ block: 'center' }); const w = document.createTreeWalker(q, NodeFilter.SHOW_TEXT); let t = w.nextNode(); while (t && t.textContent.trim().length < 30) t = w.nextNode(); const r = document.createRange(); r.setStart(t, 12); r.setEnd(t, 14); const b = r.getBoundingClientRect(); return [Math.round(b.x + 4), Math.round(b.y + b.height / 2)]; });
    await sleep(1400); await h.down(p); await sleep(900); say('held', await k.ev(() => String(getSelection())), await k.bar()); await h.up(); await sleep(1200); say('lifted', await k.ev(() => String(getSelection())), await k.bar()); await ctx.snap('held', 'body', 2500); await h.tap(200, 200); await sleep(900); say('a tap beside', await k.ev(() => String(getSelection())), await k.bar());
  },
  pinch: async (k, ctx, say, h) => {
    await openWith(ctx, 'library', at({ screen: 'scripture-web' })); await sleep(4000); const pic = async (l) => { const b = await ctx.page.screenshot({ encoding: 'base64' }); const { createHash } = await import('node:crypto'); say(l, 'picture', createHash('sha1').update(b).digest('hex').slice(0, 10), (await ctx.controls()).length); };
    await pic('first'); const two = async (a, b, a2, b2, n = 12) => { await h.down(a, b); for (let i = 1; i <= n; i++) { const m = (p, q) => [p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n]; await h.move(m(a, a2), m(b, b2)); await sleep(30); } await sleep(60); await h.up(); await sleep(1600); };
    await two([200, 400], [220, 480], [170, 250], [240, 650]); await pic('two fingers apart'); await two([170, 250], [240, 650], [200, 400], [220, 480]); await pic('together'); await two([180, 400], [230, 480], [150, 200], [250, 700]); await h.drag([200, 600], [200, 350], { ms: 400 }); await sleep(1600); await pic('drawn'); await ctx.snap('web', 'body', 2500);
  },
  queue: async (k, ctx, say, h) => {
    await openWith(ctx); const q = () => k.ev(() => window.AudioPlayer.getState().queue.map((t) => t.title).join(' > ')); await k.tab('Listen'); await ctx.press(/The Volumes of Truth|Volumes/); await sleep(900); await ctx.press(/^Volume Two/); await sleep(900); say((await ctx.controls()).slice(0, 14));
    await k.ev(() => { const P = window.AudioPlayer; const l = window.VOT_VOLUME_TWO && (Array.isArray(window.VOT_VOLUME_TWO) ? window.VOT_VOLUME_TWO : window.VOT_VOLUME_TWO.letters) || []; void l; void P; }); await ctx.press(/^(Listen|Play)/, { wait: 1500 }).catch((e) => say(e.message.slice(0, 120))); await sleep(1500); say(await q()); await ctx.press(/open the player|now playing|full player/i).catch((e) => say(e.message.slice(0, 120))); await sleep(1200); await ctx.press(/up next|queue/i).catch((e) => say(e.message.slice(0, 120))); await sleep(900); await ctx.snap('up next', 'body', 2500);
    const rows = () => k.ev(() => [...document.querySelectorAll('.pq-row, [class*=queue-row], [class*=upnext] li')].filter((x) => x.getClientRects().length).map((x) => { const r = x.getBoundingClientRect(); const g = x.querySelector('[class*=grip], [aria-label^=Move]'); const b = g && g.getBoundingClientRect(); return [x.textContent.trim().slice(0, 30), Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2), b ? Math.round(b.x + b.width / 2) : 0]; }));
    const r = await rows(); say(r.map((x) => x[0]).slice(0, 8)); if (r.length < 4) return; const a = r[2], b = r[3]; if (a[3]) { await h.drag([a[3], a[2]], [a[3], b[2] + 30], { ms: 700, steps: 20 }); say('carried', (await rows()).map((x) => x[0]).slice(0, 8), await k.toasts()); }
    const c = (await rows())[2]; await h.drag([c[1] + 60, c[2]], [c[1] - 30, c[2]], { ms: 500 }); say('a little aside', (await rows()).length); await h.drag([c[1] + 120, c[2]], [Math.max(6, c[1] - 170), c[2]], { ms: 260 }); await sleep(600); say('thrown', (await rows()).map((x) => x[0]).slice(0, 8), await k.toasts(), await ctx.focus()); say('undo', await k.undo(), (await rows()).map((x) => x[0]).slice(0, 8)); await ctx.snap('after', 'body', 2500);
  },
};
for (const w of (process.argv[2] || Object.keys(W).join(',')).split(',')) await both('gestures: ' + w, async (ctx, say) => { const k = kit(ctx, say); await ctx.go(); await W[w](k, ctx, say, await hand(ctx)); }, { max: 10, lines: 10, start: { sound: 40 } });
process.exit(0);
