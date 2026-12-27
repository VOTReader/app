// H-add-words, the path of one tab: an Add cut in the middle (browser killed after the journal is written), "Keep it as it is", a line written on in the entry whose newer copy came with the backup, the same file added again, Undo.
// usage: t1b.cjs ; env V E MODE(add|replace) WRITE=0 (nothing written between)
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, entry, txt, settled, undoNow, done } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', MODE = process.env.MODE || 'add';
(async () => {
  const dir = profile('t1b', V); const open = () => k.open({ version: V, dir }); let s = await open(), a = s.page; await k.go(s);
  const T = Date.now() - 5 * 864e5;
  const mine = mk.entry('j_shared', 'Shared', ['The words both have.', 'WRITTEN ON THE PHONE two days ago.'], T, { updated: Date.now() - 2 * 864e5 });
  const theirs = mk.entry('j_shared', 'Shared', ['The words both have.', mk.P('x1', 'WRITTEN ON THE OTHER DEVICE yesterday.')], T, { updated: Date.now() - 1 * 864e5 });
  await a.evaluate(async (e) => { window.JournalStore.add(e); await window.JournalStore.whenSaved(); }, mine); k.log(V, MODE, 'on the phone:', txt(entry(await L.all(a), 'j_shared')));
  const file = mk.backup('t1b-' + V + '-' + MODE + '.json', { 'vot-journal': { list: [theirs] } });
  await settled(a); await b.data(a); await pick(a, file);
  await a.evaluate(() => { const I = window.IDBAdapter, was = I.put; I.put = function (n, ...r) { return n === 'vot-journal-stats' || n === 'vot-journal-index' ? new Promise(() => {}) : was.call(this, n, ...r); }; });
  await choose(a, MODE); await k.sleep(2500); k.kill(dir); await k.sleep(500); await s.close().catch(() => {});
  s = await open(); a = s.page; await k.go(s); await k.sleep(2500);
  k.log('  killed in the middle:', txt(entry(await L.all(a), 'j_shared')), '|', (await sheet(a)).slice(0, 200), JSON.stringify(await b.records(a)));
  await k.press(a, /^Keep it as it is/, { quiet: true, optional: true, ms: 2500 }); await k.sleep(600);
  if (process.env.WRITE !== '0') { await b.edit(a, 'Shared'); const n = (await A.vals(a)).length; await A.end(a, n - 1); await a.keyboard.type(' AND A LINE TYPED SINCE.'); await k.sleep(400); await k.press(a, 'Done', { exact: true, quiet: true }); await k.sleep(1500); k.log('  written on:', txt(entry(await L.all(a), 'j_shared'))); }
  await a.goto(s.base); await k.up(a); await settled(a); await b.data(a); await pick(a, file); await choose(a, MODE); await result(a);
  k.log('  again:', txt(entry(await L.all(a), 'j_shared')), '|', (await sheet(a)).slice(0, 260));
  await undoNow(a); const l = await L.all(a); k.log('  UNDONE:', txt(entry(l, 'j_shared')), '| says', await say(a), '| journal', l['vot-journal'].list.length);
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
