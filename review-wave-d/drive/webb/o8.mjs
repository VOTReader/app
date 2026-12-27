// "Open in reader" from a letter's card, a chapter's card, the path's list, the List: Back gives the same card at the same place?
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, openRow, rowAct, cardUp, webUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', cases = 'letter,chapter,path,list'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r);
const place = () => r.page.evaluate(() => { const b = document.querySelector('.sw-panel-body'); const e = document.querySelector('.sw-panel .sw-vr.is-open'); const R = document.querySelector('.sw-rotated'); const o = { y: b ? Math.round(b.scrollTop) : null, head: ((document.querySelector('.sw-panel .sw-panel-title, .sw-panel .sw-pbar-title') || {}).textContent || '').trim().slice(0, 50), open: e ? e.querySelector('.sw-vr-ref').textContent.trim() : null }; if (e) { const p = b.getBoundingClientRect(), k = e.getBoundingClientRect(); o.at = Math.round(R ? p.right - k.right : k.top - p.top); } return o; });
const trip = async (what) => { const a = await place(); await r.press(/^Open in reader/, { within: '.sw-panel .sw-vr.is-open', after: 1800 }); const t = (await r.where()).title; await r.press(/^Back to The Scripture Web/, { after: 900 }); await webUp(r, 200); await sleep(1500); const b = await place(); check(a.head === b.head && a.open === b.open && (b.at ?? 9999) > -20 && b.at < 330, build + ' ' + engine + ' ' + what, { before: a, reader: t, after: b }); await r.shot('webb-o8-' + what); };
for (const c of cases.split(',')) {
  if (c === 'letter') { await r.press(/^Back/, { within: '.sw-topbar', soft: true, wait: 300, after: 600 }); for (let i = 0; i < 4 && (await card(r)).screen === 'web'; i++) await r.press('Back', { within: '.sw-topbar', soft: true, wait: 500, after: 900 }); await r.page.evaluate(() => window.__openScriptureWeb({ letterKey: 'two/the-wide-path' })); await webUp(r, 300).catch(() => note('no letter web')); await cardUp(r, 700).catch(() => {}); note(line(await card(r))); }
  if (c === 'chapter') { await goTo(r, 'John 3'); await cardUp(r, 600); }
  if (c === 'path') { await goTo(r, 'Romans 5:8'); await cardUp(r, 500); await goTo(r, 'Isaiah 53:5'); await cardUp(r, 500); await r.tapEl('.sw-pbar-path', { after: 800 }); await r.tapEl('.sw-stops .sw-vr .sw-vr-head', { nth: 0, after: 700 }); await trip('path'); continue; }
  if (c === 'list') { await r.press('Close', { within: '.sw-panel', soft: true, wait: 500, after: 700 }); await r.press(/^List/, { within: '.sw-wbot', after: 1200 }); }
  const n = (await rows(r)).length; note(c, n, 'rows', (await rows(r)).slice(0, 3)); if (!n) { note((await r.names()).slice(0, 30)); continue; }
  await openRow(r, Math.min(14, n - 1)); await trip(c);
}
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
