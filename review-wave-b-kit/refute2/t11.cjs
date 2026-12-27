// three tabs: A restores (slowed), B and C are held, each gets an entry of its own (B: Done; C: left open in the editor); A lands, undoes (or not); B and C are loaded again (or closed). Is each one's entry there once, and the rest as it was?
// usage: t11.cjs <add|replace> <undo|keep> <reload|close> ; env V E
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, entry, txt, settled, undoNow, done, slow, flat, cmp, has } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', E = process.env.E, [mode, then, leave] = process.argv.slice(2);
(async () => {
  const dir = E === 'webkit' ? b.emptyDir('t11') : profile('t11', V); const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s); const T = Date.now() - 5 * 864e5;
  if (E === 'webkit') { await L.make(a, 'ben'); await a.reload(); await k.up(a); await k.sleep(600); }
  const before = flat(await L.all(a)); const file = mk.backup('t11-' + [V, E || '', mode, then, leave].join('') + '.json', { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words of the backup.'], T)] }, 'vot-bookmarks': [], 'vot-notes': {}, 'vot-links': [], 'vot-annotations': {} });
  const p = await s.ctx.newPage(), c = await s.ctx.newPage(); await k.go(s, '', p); await k.go(s, '', c); await k.sleep(6500); await a.bringToFront(); await b.data(a); await pick(a, file); await slow(a, 4500, 'idb'); const t0 = Date.now(); await choose(a, mode); await k.sleep(300);
  await p.bringToFront(); await b.toJournal(p); await k.press(p, /^New entry/, { quiet: true }); await k.sleep(300); await A.area(p, 0).focus(); await p.keyboard.type('WORDS OF TAB B'); await k.sleep(500); await k.press(p, 'Done', { exact: true, quiet: true }); await k.sleep(300);
  await c.bringToFront(); await b.toJournal(c); await k.press(c, /^New entry/, { quiet: true }); await k.sleep(300); await A.area(c, 0).focus(); await c.keyboard.type('WORDS OF TAB C'); await k.sleep(500);
  const at = Date.now() - t0; await a.bringToFront(); await k.sleep(1500); await result(a).catch(() => result(a)); await k.sleep(800); let l = await L.all(a); k.log(V, E || 'chromium', mode, then, leave, '| written by', at, '| A landed by', Date.now() - t0, br(l), 'B', has(l, 'WORDS OF TAB B'), 'C', has(l, 'WORDS OF TAB C'));
  if (then === 'undo') { await undoNow(a); l = await L.all(a); k.log('   A undone:', br(l), 'B', has(l, 'WORDS OF TAB B'), 'C', has(l, 'WORDS OF TAB C')); }
  if (leave === 'reload') { await p.bringToFront(); await p.reload(); await k.up(p); await c.bringToFront(); await c.reload(); await k.up(c); await k.sleep(2500); l = await L.all(c); }
  else { await p.close({ runBeforeUnload: true }); await c.close({ runBeforeUnload: true }); await k.sleep(800); await a.bringToFront(); await a.reload(); await k.up(a); await k.sleep(2500); l = await L.all(a); }
  const f = flat(l); const r = cmp(before, f); k.log('   in the end:', br(l), 'B', has(l, 'WORDS OF TAB B'), 'C', has(l, 'WORDS OF TAB C'), then === 'undo' ? '| his library: lost ' + JSON.stringify(r.lost) + ' changed ' + JSON.stringify(r.changed) + ' too many ' + JSON.stringify(r.extra.length) : '');
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
