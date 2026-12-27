/* does the whole web shift while a panel slides in? the root's own scroll, read in every frame, by each door that opens a panel */
import { reader, check, note, done, sleep, openWeb, goReal, goRow, slid, settled } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build, w, h] = a.split(':');
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true }, init: () => {
    window.__sc = []; const f = () => { let m = ''; const p = document.querySelector('.sw-panel, .sw-filter-sheet, .sw-list') || document.querySelector('.sw-root'); for (let e = p; e; e = e.parentElement) if (!e.matches('.sw-pbody, .sw-panel, .sw-list') && (e.scrollLeft || (e.scrollTop && e.closest && e.closest('.sw-root')))) m += (e.className || e.tagName).toString().slice(0, 24) + ' ' + Math.round(e.scrollLeft) + ',' + Math.round(e.scrollTop) + ' '; if (m) window.__sc.push(m); requestAnimationFrame(f); }; requestAnimationFrame(f); } });
  const got = async (what) => { const s = await r.page.evaluate(() => { const x = window.__sc; window.__sc = []; return x; }); check(!s.length, a + ' ' + what, s.length ? s.length + ' frames: ' + [...new Set(s)].slice(0, 3).join(' / ') : ''); };
  await openWeb(r); await got('the web opened');
  await goReal(r, 'John 3:16'); await slid(r); await got('Go to and Enter');
  await goRow(r, 0); await slid(r); await got('a row');
  await r.press(/^Close$/, { after: 900, within: '.sw-panel', quiet: true }); await settled(r); await got('closed');
  await r.press(/^Your path/, { after: 1200, quiet: true }); await slid(r); await got('Your path from the pill');
  await r.press(/^Close$/, { after: 900, within: '.sw-panel', quiet: true }); await settled(r); await got('closed');
  await r.press(/^Filters/, { after: 1200, quiet: true }); await got('Filters'); await r.press('Close the filters', { after: 900, quiet: true, soft: true }); await got('Filters closed');
  await r.press(/^List$/, { after: 1200, quiet: true, soft: true }); await got('List'); await r.press(/^Close/, { after: 900, within: '.sw-list, .sw-panel', quiet: true, soft: true }); await got('List closed');
  // a verse's card with a row open far down, to the reader and back
  await goReal(r, 'John 3:16'); await slid(r); await got('Go to again');
  await r.page.evaluate(() => { const b = [...document.querySelectorAll('.sw-panel .sw-vr button')]; if (b[7]) b[7].click(); }); await sleep(700);
  await r.press(/^Open in reader/, { within: '.sw-panel .sw-vr.is-open', soft: true, after: 1800, quiet: true }); await r.page.evaluate(() => { window.__sc = []; });
  await r.press(/^Back to The Scripture Web/, { after: 2500, soft: true, quiet: true }); await got('back from the reader');
  note(a, 'open row', await r.page.evaluate(() => (document.querySelector('.sw-panel .sw-vr.is-open') || {}).innerText?.slice(0, 40)));
  await r.close();
}
await done();
