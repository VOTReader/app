// the studies' file does not come: from a link, from Bookmarks, from Search; then it comes
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const say = (p) => p.evaluate(() => { const t = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim(); const o = [...document.querySelectorAll('.opening, #opening, [class*=opening], [id*=opening]')].filter((e) => e.getClientRects().length).map(t); const s = document.querySelector('.pager-page.is-active, .screen-scroll'); return { title: document.title, opening: o.slice(0, 1), page: s ? t(s).slice(0, 260) : t(document.body).slice(0, 260), loc: location.pathname + location.search }; });
let fail = true, asked = 0;
const mk = async () => { const r = await reader({ engine, build, w: 390, h: 780 }); await r.page.route(/bible-studies\.js/, (route) => { asked++; return fail ? route.abort() : route.continue(); }); return r; };
{ // (a) a link
  const r = await mk(); fail = true; asked = 0;
  await r.page.goto('/index.html?p=letter:lamb-of-god-ch1:3', { waitUntil: 'load' }); await sleep(3500);
  note('LINK', await say(r.page), 'asked', asked); await r.shot('studies-23-link1');
  await r.press(/^Try again/, { soft: true, after: 2500 }); note('again', await say(r.page), 'asked', asked); await r.shot('studies-23-link2');
  await r.press(/^Open VOTReader/, { soft: true, after: 1500 }); note('opened the app', await say(r.page)); await r.shot('studies-23-link3');
  fail = false;
  await r.page.goto('/index.html?p=letter:lamb-of-god-ch1:3', { waitUntil: 'load' }); await r.up(); await sleep(2500);
  note('the link again, with a network', await say(r.page), await r.top()); note(r.errors.filter((e) => !/404|ERR_FAILED|Failed to load/.test(e)));
  await r.close();
}
{ // (b) a link, once failing, then Try again works
  const r = await mk(); fail = true; asked = 0;
  await r.page.goto('/index.html?p=letter:lamb-of-god-ch1:3', { waitUntil: 'load' }); await sleep(3000);
  fail = false; await r.press(/^Try again/, { soft: true, after: 3000 }); note('Try again, with a network', await say(r.page), await r.top(), 'asked', asked);
  await r.shot('studies-23-link4');
  await r.close();
}
{ // (c) from Bookmarks
  const r = await mk(); fail = true; asked = 0;
  await r.go('', 1200);
  await r.page.evaluate(() => BookmarkStore.add({ id: 'bkm_1', hlKey: 'letter:lamb-of-god-ch1', label: 'x', created: 1790000000000, updated: 1790000000000 }));
  await r.press(/^Yours/); await r.press(/^Bookmarks/, { after: 1500 }); note('BOOKMARKS', (await r.names()).slice(2, 6), 'asked', asked);
  await r.press(/^x|Lamb/, { after: 2500 }); note('tapped', await say(r.page), 'asked', asked); await r.shot('studies-23-bkm1');
  fail = false; if (await r.press(/^Try again/, { soft: true, after: 2500 })) note('Try again', await say(r.page), 'asked', asked);
  else { await r.press(/^x|Lamb/, { soft: true, after: 2500 }); note('tapped again', await say(r.page), 'asked', asked); }
  await r.shot('studies-23-bkm2');
  await r.close();
}
await done();
