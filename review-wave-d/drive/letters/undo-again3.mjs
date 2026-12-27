// the page read through, Mark as read tapped by hand, Undo: does the page mark itself read again a moment later? And the percentage after Undo.
import { reader, check, note, done, sleep, st, readDown, readCount, mark, undo, goHome, contents } from './kit.mjs';
const [engine = 'chromium', build = 'd', times = '2'] = process.argv.slice(2);
const K = 'v1:volume-two:three-aspects';
const one = async (id, key) => { const r = await reader({ engine, build }); const o = [];
  await r.go('', 1500); await contents(r, /^Volume Two/, 'As God Is Three Aspects'); await r.press(/As God Is Three Aspects/); await sleep(1300);
  await readDown(r, { ms: +(process.argv[5] || 1500) }); if (await readCount(r, key)) { o.push('marked itself too early'); await r.close(); return o; }
  await mark(r); o.push('marked by hand ' + await readCount(r, key)); await undo(r); const t = Date.now(); o.push('after Undo ' + await readCount(r, key) + ' row "' + await r.text('.pager-page.is-active .mark-read-row') + '"');
  let again = null; for (let i = 0; i < 60; i++) { await sleep(500); if (await readCount(r, key)) { again = Date.now() - t; break; } }
  o.push(again == null ? 'STAYS NOT READ for 30 s' : 'READ AGAIN by itself after ' + again + ' ms, row "' + await r.text('.pager-page.is-active .mark-read-row') + '"'); o.push('home: ' + await goHome(r)); await r.close(); return o; };
const outs = await Promise.all([one('three-aspects', K), one('three-aspects', K)]);
note('=====', engine, build); for (const o of outs) note(o.join(' | '));
await done();
