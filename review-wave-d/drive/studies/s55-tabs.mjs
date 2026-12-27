// a lent card and the app's own tabs: Find on it, another tab, back; Find in another chapter there
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
const cards = () => p.evaluate(() => document.title.slice(0, 24) + ' ' + [...document.querySelectorAll('.pager-page.is-active .prophecy-card-header')].map((e) => e.getAttribute('aria-expanded') === 'true' ? 'O' : '-').join('') + ' pill ' + (document.querySelector('.find-pill') || { innerText: 'none' }).innerText.replace(/\s+/g, ' '));
const find = async (q) => { await r.press(/^More/, { after: 500 }); await r.press(/^Find in this/, { after: 700 }); await p.locator('.find-pill-input').fill(q); await sleep(900); };
await r.go('?p=letter:more-than-a-man-ch3:0', 1500); await r.press(/^Collapse all/, { after: 700 }); await find('Shiloh'); note('found', await cards());
await r.press(/^Open tabs/, { after: 900 }); const n = await r.press(/New tab/i, { after: 1200, soft: true }); note('new tab', n, await cards());
if (n) {
  await r.press(/^Studies|Study Editions/, { after: 1000, soft: true }); await r.press(/More Than a Man/, { after: 900, soft: true }); await r.press(/Section Four|The Birth of/, { after: 1500, soft: true }) || (await r.press(/The Fulfillment/, { after: 900, soft: true }), await r.press(/The Birth of/, { after: 1500, soft: true })); note('other tab', await cards());
  await r.press(/^Collapse all/, { soft: true, after: 700 }); await find('Egypt'); note('Egypt', await cards()); await r.press(/^Next place/, { soft: true, after: 700 }); note('next', await cards());
  await r.press(/^Open tabs/, { after: 900 }); await r.press(/Section Three|The Lineage/, { after: 1600, soft: true }); note('first tab again', await cards());
  await find('Obed'); note('Obed', await cards()); await r.press(/^Done$/, { within: '.find-pill', after: 500 }); note('done', await cards());
}
note('errors', r.errors.filter((x) => !/404/.test(x)));
await done();
