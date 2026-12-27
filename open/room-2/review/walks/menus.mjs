// every menu that opens from a bar: with keys, with a finger, with a mouse; closed by Escape, Back, a press beside it, its own button; the focus after each
import { both, boot, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
const wide = process.argv.includes('--wide');
const PLACES = {
  home: async (k, ctx) => { await k.tab('Read'); },
  chapter: async (k, ctx) => { await k.tab('Read'); await ctx.press(/The Bible/); await ctx.press(/^New Testament/); await sleep(400); await ctx.press(/^John/); await sleep(500); await ctx.press(/^Chapter 3/); await sleep(1200); },
  letter: async (k, ctx) => { await k.letter(/^Volume Two/, /The Seventh Day/); },
  answers: async (k, ctx) => { await k.tab('Read'); await ctx.press(/Answers Only God/); await sleep(1500); },
  journal: async (k, ctx) => { await k.tab('Yours'); await ctx.press(/^Journal/); await sleep(700); await ctx.press(/Morning reading/); await sleep(900); },
};
const want = (process.argv.find((a) => /^--only=/.test(a)) || '--only=' + Object.keys(PLACES).join(',')).slice(7).split(',');
for (const place of want) await both('menus ' + place + (wide ? ' wide' : ''), async (ctx, say) => {
  const k = kit(ctx, say), { page } = ctx;
  await openWith(ctx);
  await PLACES[place](k, ctx);
  await ctx.snap('page');
  const openers = await page.evaluate(() => [...document.querySelectorAll('button[aria-haspopup],button[aria-expanded]')].filter((b) => b.getClientRects().length && !b.closest('[inert]')).map((b) => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 60)));
  say('openers', openers);
  const find = (n) => page.evaluateHandle((n) => [...document.querySelectorAll('button[aria-haspopup],button[aria-expanded]')].filter((b) => b.getClientRects().length && !b.closest('[inert]')).find((b) => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 60) === n) || null, n);
  for (const n of openers.slice(0, 5)) {
    const st = async (t) => { await sleep(420); say(n + ' | ' + t, await ctx.focus(), await page.evaluate((n) => { const b = [...document.querySelectorAll('button[aria-haspopup],button[aria-expanded]')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 60) === n); return (b ? 'expanded=' + b.getAttribute('aria-expanded') : 'no button') + ' menus=' + document.querySelectorAll('[role=menu],[role=dialog]').length + ' len=' + history.length; }, n)); };
    const focusIt = async () => { const h = await find(n); if (!(await h.evaluate((b) => { if (!b) return false; b.focus(); return true; }))) { say(n + ' is gone'); return false; } return true; };
    if (!(await focusIt())) continue;
    await page.keyboard.press('Enter'); await st('Enter'); await ctx.snap(place + ' ' + n + ' open');
    await page.keyboard.press('ArrowDown'); await st('down'); await page.keyboard.press('ArrowDown'); await st('down 2'); await page.keyboard.press('ArrowUp'); await st('up'); await page.keyboard.press('End'); await st('End'); await page.keyboard.press('Home'); await st('Home');
    await page.keyboard.press('Tab'); await st('Tab'); await page.keyboard.down('Shift'); await page.keyboard.press('Tab'); await page.keyboard.up('Shift'); await st('shift Tab');
    await page.keyboard.press('Escape'); await st('Escape'); await ctx.snap(place + ' ' + n + ' closed by Escape');
    if (!(await focusIt())) { await PLACES[place](k, ctx); continue; }
    await page.keyboard.press(' '); await st('Space'); await k.back(); await st('Back'); await ctx.snap(place + ' ' + n + ' closed by Back');
    const h = await find(n); const box = await h.evaluate((b) => { if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    if (!box) { say(n + ' is gone after Back'); await PLACES[place](k, ctx); continue; }
    const hit = (x, y) => (wide ? page.mouse.click(x, y) : page.touchscreen.tap(x, y));
    await hit(box.x, box.y); await st('press'); await hit(box.x, box.y); await st('press again'); await k.esc(1); await st('esc');
    await hit(box.x, box.y); await st('press'); await hit(8, wide ? 700 : 600); await st('press beside'); await ctx.snap(place + ' ' + n + ' closed by a press beside');
    await k.esc(1); await st('esc');
    if (!(await page.evaluate((n) => [...document.querySelectorAll('button')].some((b) => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 60) === n && b.getClientRects().length), n))) await PLACES[place](k, ctx);
  }
}, { start: wide ? { view: { width: 1280, height: 860, deviceScaleFactor: 1 } } : {} });
