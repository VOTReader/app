// Scripture Web: what a tap picks, the card and its buttons, the go-to box, filters, the list, zoom, drag, My Web, presses beside; a picture of the glass after each
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
const wide = process.argv.includes('--wide'), light = process.argv.includes('--light');
const at = (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; st.tabs = [{ ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, scrollPositions: {}, screen: 'scripture-web', title: 'Scripture Web' }]; st.activeTabIdx = 0; if (light) { st.theme = 'light'; lib.ls['vot-state'] = JSON.stringify({ theme: 'light', settings: {} }); } };
const dir = '/tmp/claude-0/s/624242455109/scratchpad/review/shots/web/'; mkdirSync(dir, { recursive: true });
const W = {
  taps: async (k, ctx, say, pic) => {
    await pic('stands'); const pts = wide ? [[300, 300], [640, 430], [900, 250], [200, 600], [1000, 640], [640, 120], [500, 700]] : [[120, 300], [206, 450], [300, 600], [60, 500], [350, 250], [206, 700], [150, 800]];
    for (const [x, y] of pts) { await (wide ? ctx.page.mouse.click(x, y) : ctx.page.touchscreen.tap(x, y)); await sleep(1100); say('at ' + x + ',' + y, (await ctx.controls()).slice(0, 40)); say('focus', await ctx.focus()); await ctx.snap('tap ' + x + ',' + y); await pic('tap ' + x + ',' + y); }
    await k.esc(1); await sleep(500); await pic('Escape'); await ctx.snap('Escape'); say('focus', await ctx.focus());
  },
  goto: async (k, ctx, say, pic) => {
    for (const q of ['John 3:16', 'gen 1', 'psalm 119:105', 'zzz', 'Seventh Day', 'revelation']) { await ctx.press(/^Go to a book/, { sel: 'button,input' }).catch((e) => say(e.message.slice(0, 80))); await sleep(400); await ctx.page.keyboard.type(q); await sleep(900); await ctx.snap('typed ' + q); say(q, await ctx.controls()); await ctx.page.keyboard.press('ArrowDown'); await sleep(200); say('down', await ctx.focus()); await ctx.page.keyboard.press('Enter'); await sleep(1500); await ctx.snap('went ' + q); await pic('went ' + q); say('focus', await ctx.focus()); await ctx.press(/^Clear$/, { wait: 800 }).catch(() => {}); await sleep(300); await k.esc(1); if (!(await ctx.controls()).some((x) => /^Filters/.test(x))) { say('left the web'); return; } }
  },
  sheets: async (k, ctx, say, pic) => {
    for (const n of [/^More controls/, /^Filters/, /^List/, /^Show only nearby/, /^Show only far/, /^Show only verses cited/, /^Show only prophecy/, /^Zoom in/, /^Zoom in/, /^Zoom out/]) { await ctx.press(n, { wait: 2500 }).catch((e) => say(e.message.slice(0, 100))); await sleep(1100); say(String(n), await ctx.controls()); say('focus', await ctx.focus()); await ctx.snap('open ' + n + Math.random()); await pic('open ' + n);
      if (/More|Filters|List/.test(String(n))) { await (wide ? ctx.page.mouse.click(700, 420) : ctx.page.touchscreen.tap(200, 130)); await sleep(700); say('a press beside', await ctx.focus()); await ctx.snap('beside ' + n); await pic('beside ' + n); if ((await k.ev(() => [...document.querySelectorAll('[role=dialog],.sw-panel')].some((x) => x.getClientRects().length)))) await k.esc(1); } else if (/Show/.test(String(n))) { await ctx.press(n, { wait: 1500 }).catch(() => {}); await sleep(600); } }
  },
  drag: async (k, ctx, say, pic) => {
    const drag = async (a, b) => { if (wide) { await ctx.page.mouse.move(...a); await ctx.page.mouse.down(); await ctx.page.mouse.move(...b, { steps: 8 }); await ctx.page.mouse.up(); } else { const t = await ctx.page.touchscreen.touchStart(...a); for (let i = 1; i <= 8; i++) { await t.move(a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8); await sleep(16); } await t.end(); } await sleep(1500); };
    await drag([200, 600], [200, 300]); await pic('dragged up'); await drag([200, 300], [330, 640]); await pic('dragged'); await ctx.page.mouse.move(300, 400); await ctx.page.mouse.wheel({ deltaY: -400 }); await sleep(1300); await pic('wheel'); for (const q of ['+', '+', '-', 'ArrowLeft', 'ArrowUp', 'Home', '0', 'Enter']) { await ctx.page.keyboard.press(q).catch(() => {}); await sleep(700); say(q, await ctx.focus()); } await pic('keys'); await ctx.snap('keys');
    if (!wide) { await ctx.page.touchscreen.tap(206, 420); await sleep(90); await ctx.page.touchscreen.tap(206, 420); await sleep(1300); await pic('double tap'); await ctx.snap('double tap'); }
  },
  mine: async (k, ctx, say, pic) => {
    await ctx.press(/^My Web/); await sleep(3500); await ctx.snap('my web'); await pic('my web'); say(await ctx.controls()); for (const [x, y] of wide ? [[640, 430], [300, 300], [900, 500]] : [[206, 450], [120, 300], [300, 600]]) { await (wide ? ctx.page.mouse.click(x, y) : ctx.page.touchscreen.tap(x, y)); await sleep(1000); await ctx.snap('tap ' + x); await pic('mine tap ' + x); say(await ctx.controls()); say('focus', await ctx.focus()); }
    await ctx.press(/^List/, { wait: 1500 }).catch(() => {}); await sleep(900); await ctx.snap('its list'); await pic('its list');
  },
};
const only = (process.argv.find((a) => /^--only=/.test(a)) || '--only=' + Object.keys(W).join(',')).slice(7).split(','), copies = (process.env.PAIR || 'wt-base,' + (process.env.LANE || 'wt-now')).split(',');
for (const w of only) { const seen = {}; await both('web ' + w + (wide ? ' wide' : '') + (light ? ' light' : ''), async (ctx, say) => {
  const k = kit(ctx, say); let n = 0; const which = ctx.copy; void seen;
  const pic = async (name) => { const png = Buffer.from(await ctx.page.screenshot({ type: 'png' })); const h = createHash('sha256').update(png).digest('hex').slice(0, 12); writeFileSync(dir + w + (wide ? '-wide' : '') + (light ? '-light' : '') + '-' + String(++n).padStart(2, '0') + '-' + name.replace(/[^a-z0-9]+/gi, '_').slice(0, 40) + '-' + which + '.png', png); say('picture ' + name, h); };
  await openWith(ctx, 'library', at); await ctx.wait(() => document.querySelectorAll('.sw-canvas').length > 1); await sleep(4500); await ctx.press(/^Close this hint/, { wait: 1500 }).catch(() => {}); await sleep(500); await W[w](k, ctx, say, pic);
}, { copies, max: 14, lines: 14, start: wide ? { view: { width: 1280, height: 860, deviceScaleFactor: 1 } } : {} }); }
