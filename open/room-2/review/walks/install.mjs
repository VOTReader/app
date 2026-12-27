// the offer to put the app on the home screen: the browser's own prompt kept from the first moment; Settings' row; an iPhone's steps; refused, taken, and gone afterwards
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { iphone } from '../fx/shell.mjs';
const early = (when, outcome) => { const fire = () => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.platforms = ['web']; e.prompt = () => { (window.__asked = window.__asked || []).push('prompt ' + document.activeElement.tagName); return Promise.resolve({ outcome, platform: 'web' }); }; e.userChoice = new Promise((ok) => setTimeout(() => ok({ outcome, platform: 'web' }), 300)); window.dispatchEvent(e); window.__prevented = e.defaultPrevented; }; if (when === 'dom') addEventListener('DOMContentLoaded', fire); else if (when === 'load') addEventListener('load', fire); else setTimeout(fire, when); };
const words = (ctx) => ctx.page.evaluate(() => [...document.querySelectorAll('[role=dialog],[role=alertdialog],[class*=install]')].filter((x) => x.getClientRects().length).map((x) => x.innerText.replace(/\s+/g, ' ')).join(' // ').slice(0, 1500));
const KINDS = {
  dom: { before: [[early, 'dom', 'accepted']] }, load: { before: [[early, 'load', 'dismissed']] }, late: { before: [[early, 5000, 'accepted']] }, none: {}, iphone: { before: [iphone] }, android: { before: [] , ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' }, firefox: { ua: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0' },
};
for (const n of (process.argv[2] || Object.keys(KINDS).join(',')).split(',')) await both('install: ' + n, async (ctx, say) => {
  const k = kit(ctx, say), o = KINDS[n]; if (o.ua) await ctx.page.setUserAgent(o.ua);
  await openWith(ctx); await sleep(1500); say('prevented', await k.ev(() => window.__prevented)); say('on screen', await words(ctx)); await ctx.snap('home');
  for (let day = 0; day < 4; day++) { await k.ev(() => window.__skip(86400000 * 2)); await ctx.go(); await sleep(2500); await k.letter(/^Volume Two/, /The Seventh Day/).catch((e) => say(e.message.slice(0, 100))); await k.tab('Read'); await sleep(900); say('day ' + day, await words(ctx)); await ctx.snap('day ' + day); }
  await ctx.press(/^Quick settings/); await ctx.press(/^Settings/); await sleep(900); const c = await ctx.controls(); const row = c.find((x) => /install|home screen/i.test(x)); say('row', row || 'none'); await ctx.snap('settings');
  if (row) { await ctx.press(new RegExp(row.slice(0, 25).replace(/[^\w ]/g, '.'))); await sleep(900); say('asked', await k.ev(() => window.__asked || 'no')); say(await words(ctx)); say('focus', await ctx.focus()); await ctx.snap('after the row'); say('toast', await k.toasts()); const go = (await ctx.controls()).filter((x) => /^(install|add|done|not now|close)/i.test(x)); say(go); if (go.length) { await ctx.press(new RegExp('^' + go[0].replace(/[^\w ]/g, '.'))); await sleep(900); say('asked', await k.ev(() => window.__asked || 'no')); await ctx.snap('after ' + go[0]); } }
  await k.ev(() => window.dispatchEvent(new Event('appinstalled'))); await sleep(700); await ctx.snap('installed'); say(await ctx.controls().then((c) => c.filter((x) => /install|home screen/i.test(x))));
}, { max: 10, lines: 10, start: { before: KINDS[n].before || [] } });
