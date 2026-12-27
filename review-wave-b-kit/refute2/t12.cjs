// the browser killed <ms> after a restore landed: is the sheet with its Undo there at the next start, and does that Undo give the library back whole?
// usage: t12.cjs <add|replace> <ms ...> ; env V
const b = require('./base2.cjs'), { k, L, A, pick, fs, br, sheet, choose, profile, settled, undoNow, done, flat, cmp, records, ls } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', [mode, ...times] = process.argv.slice(2);
(async () => { for (const ms of times) {
  const dir = profile('t12', V); let s = await k.open({ version: V, dir }), a = s.page; await k.go(s); const T = Date.now() - 5 * 864e5; const before = flat(await L.all(a));
  const file = mk.backup('t12-' + [V, mode, ms].join('-') + '.json', { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words of the backup.'], T)] }, ...(mode === 'replace' ? { 'vot-bookmarks': [], 'vot-notes': {}, 'vot-links': [], 'vot-annotations': {} } : {}) });
  await settled(a); await b.data(a); await pick(a, file); await choose(a, mode);
  const t0 = Date.now(); let seen = ''; while (Date.now() - t0 < 15000) { seen = (await a.evaluate(async () => (await indexedDB.databases()).some((d) => d.name === 'vot-merge-undo')).catch(() => false)) ? JSON.stringify(await records(a).catch(() => [])) : ''; if (/"landed"/.test(seen)) break; const l = await a.evaluate(() => window.IDBAdapter.get('vot-journal', 'v')).catch(() => null); if (l && JSON.stringify(l).includes('j_other') && V !== 'walk' && Date.now() - t0 > 4000) break; await k.sleep(30); }
  const took = Date.now() - t0; await k.sleep(+ms); k.kill(dir); k.log('   landed seen after', took, 'ms', seen.slice(0, 120)); await k.sleep(600); await s.close().catch(() => {});
  s = await k.open({ version: V, dir }); a = s.page; await k.go(s); await k.sleep(3000); const sh = await sheet(a); k.log(V, mode, 'killed', ms, 'ms after it landed | library', br(await L.all(a)), '| sheet:', sh.slice(0, 70), '| Undo offered', / Undo/.test(sh), '| copies', (await records(a)).length);
  if (/ Undo/.test(sh)) { await undoNow(a); k.log('   UNDONE:', cmp(before, flat(await L.all(a))).s); }
  await done(s, dir); fs.rmSync(file, { force: true });
} })().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
