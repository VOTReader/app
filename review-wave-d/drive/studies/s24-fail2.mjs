// the studies' file does not come: opened from Search and from the Studies page; the same link again in a new tab
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const say = (p) => p.evaluate(() => { const t = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim(); const o = [...document.querySelectorAll('[class*=opening], [id*=opening]')].filter((e) => e.getClientRects().length).map(t); const s = document.querySelector('.pager-page.is-active, .screen-scroll'); const toast = [...document.querySelectorAll('.vot-toast, [id^=vot-toast]')].filter((e) => e.getClientRects().length).map(t); return { title: document.title.slice(0, 60), opening: o.slice(0, 1), toast, page: s ? t(s).slice(0, 200) : t(document.body).slice(0, 200) }; });
let fail = true;
const mk = async () => { const r = await reader({ engine, build, w: 390, h: 780 }); await r.ctx.route(/bible-studies\.js/, (route) => fail ? route.abort() : route.continue()); return r; };
{ const r = await mk(), p = r.page; await r.go('', 1000);
  await r.press(/^Studies|StudiesBible|Study Editions/i, { after: 1800 }); note('Studies page', await say(p)); await r.shot('studies-24-home');
  fail = false;
  if (await r.press(/^Try again/, { soft: true, after: 2500 })) note('Try again', await say(p));
  await r.close(); }
{ fail = true; const r = await mk(), p = r.page; await r.go('', 1000);
  await r.press(/^Search/, { after: 1000 });
  await p.locator('input[type=search], input').first().fill('Odds Chart Messianic prophecies'); await p.keyboard.press('Enter'); await sleep(5000);
  note('results', (await r.names()).slice(2, 12)); await r.shot('studies-24-results');
  const row = (await r.names()).find((n) => /Study/.test(n));
  if (row) { await r.press(new RegExp('^' + row.slice(0, 20).replace(/[^\w ]/g, '.')), { after: 2500 }); note('from Search', row, await say(p)); await r.shot('studies-24-search'); }
  await r.close(); }
{ fail = true; const r = await mk(), p = r.page; await p.goto('/index.html?p=letter:lamb-of-god-ch1:3', { waitUntil: 'load' }); await sleep(3000);
  await r.press(/^Try again/, { soft: true, after: 2000 }); await r.press(/^Open VOTReader/, { soft: true, after: 1200 }); fail = false;
  const p2 = await r.ctx.newPage(); await p2.goto('/index.html?p=letter:lamb-of-god-ch1:3', { waitUntil: 'load' }); await sleep(4000);
  note('new tab', await say(p2)); await p2.reload(); await sleep(3000); note('reloaded', await say(p2));
  await p.reload(); await sleep(3500); note('the first tab reloaded', await say(p)); }
await done();
