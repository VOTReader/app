// H-photo: a second tab B (opened in the middle of A's restore: it saves nothing, says so) gets a new entry with words and a PHOTO; A's restore lands, A presses Undo; then B is loaded again as it asks. Are the entry and its photo there?
// usage: t2.cjs <add|replace> <undo|keep> ; env V E ; LEAVE=done|stay ; EARLY=1 B open before ; BFIRST=1 B is loaded again before A's Undo
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, entry, txt, settled, undoNow, done, slow, missing, FILES } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', E = process.env.E, [mode, then] = process.argv.slice(2), W = 'WORDS FROM TAB B', LEAVE = process.env.LEAVE || 'done';
(async () => {
  const dir = E === 'webkit' ? b.emptyDir('t2') : profile('t2', V); const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s);
  if (E === 'webkit') { await L.make(a, 'ben'); await a.reload(); await k.up(a); await k.sleep(600); }
  const T = Date.now() - 5 * 864e5; const file = mk.backup('t2-' + V + '-' + mode + (E || '') + '.json', { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words of the backup.'], T)] }, 'vot-bookmarks': [{ id: 'bk_o', hlKey: 'bible:psalms:24', label: 'Psalm 24', thought: '', created: T, updated: T }], 'vot-notes': {}, 'vot-links': [], 'vot-annotations': {} });
  const p2 = await s.ctx.newPage(); if (process.env.EARLY) await k.go(s, '', p2);
  await a.bringToFront(); await settled(a); await b.data(a); await pick(a, file); await slow(a, +(process.env.SLOW || 1100), 'idb'); const t0 = Date.now(); await choose(a, mode); await k.sleep(500);
  await p2.bringToFront(); if (!process.env.EARLY) await k.go(s, '', p2);
  k.log(V, E || 'chromium', mode, then, '| B up at', Date.now() - t0, 'says', (await say(p2)).slice(0, 70));
  await b.toJournal(p2); await k.press(p2, /^New entry/, { quiet: true }); await k.sleep(300); await A.area(p2, 0).focus(); await p2.keyboard.type(W); await k.sleep(150);
  const fc = p2.waitForEvent('filechooser', { timeout: 8000 }); await k.press(p2, 'Photo', { exact: true, quiet: true }); await (await fc).setFiles(FILES + 'pic0.png'); await p2.waitForFunction(() => !!document.querySelector('[aria-label="Photo caption"]'), null, { timeout: 8000 }); await k.sleep(300);
  if (process.env.MORE) { const n = (await A.vals(p2)).length; await A.area(p2, n - 1).focus(); await p2.keyboard.type(' and more under it'); await k.sleep(900); } const md = (await k.media(p2)).map((m) => m.id); k.log('   B wrote with a photo at', Date.now() - t0, '| A still at it:', !/Backup (added|restored)/.test(await k.text(a)), '| photos on disk', md.length);
  if (LEAVE === 'done') await k.press(p2, 'Done', { exact: true, quiet: true }); await k.sleep(700);
  { const d = await p2.evaluate(() => localStorage.getItem('vot-journal-draft')); k.log('   draft:', String(d).slice(0, 500)); } await result(a); k.log('   A landed at', Date.now() - t0, br(await L.all(a)), '| B says', (await say(p2)).slice(0, 90));
  const reB = async () => { await p2.bringToFront(); await p2.reload(); await k.up(p2); await k.sleep(2500); const l = await L.all(p2); k.log('   B loaded again:', br(l), '| entry', txt((l['vot-journal'].list || []).find((e) => JSON.stringify(e).includes(W))), '| entries without their photo', JSON.stringify(missing(l))); };
  if (process.env.BFIRST) await reB();
  if (then === 'undo') { await a.bringToFront(); await undoNow(a); const l = await L.all(a); k.log('   A undone:', br(l), '| words of B', b.has(l, W), '| says', (await say(a)).slice(0, 80)); }
  if (!process.env.BFIRST) await reB();
  if (process.env.SHOT) { await b.toJournal(p2); await k.press(p2, new RegExp(W), { quiet: true, optional: true, ms: 2000 }); await k.sleep(900); await b.shot(p2, 't2-' + V + '-' + mode); k.log('   B shows', (await k.text(p2)).replace(/\s+/g, ' ').slice(0, 260)); }
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
