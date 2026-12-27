// H-photo 2: an Add of a backup that brings nothing for the journal (a new bookmark and a highlight) is cut in the middle; "Keep it as it is"; the reader writes an entry with a photo; adds the same file again; Undo. Is the photo there?
// usage: t3.cjs ; env V ; J=1 the backup brings a journal entry too (then the entry is in the copy) ; ONEGO=1 no cut: the entry is written in a second tab opened before, loaded again
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, entry, txt, settled, undoNow, done, missing, FILES } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', W = 'WRITTEN SINCE';
(async () => {
  const dir = profile('t3', V); const open = () => k.open({ version: V, dir }); let s = await open(), a = s.page; await k.go(s);
  const lib = await L.all(a); const T = Date.now() - 5 * 864e5; const file = mk.backup('t3-' + V + (process.env.J || '') + '.json', { ...(process.env.J ? { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words.'], T)] } } : { 'vot-journal': lib['vot-journal'] }),
    'vot-bookmarks': [{ id: 'bk_o', hlKey: 'bible:psalms:24', label: 'Psalm 24', thought: '', created: T, updated: T }], 'vot-annotations': { 'bible:genesis:1:3': [{ id: 'h_o', groupId: 'h_o', kind: 'highlight', color: 'yellow', start: 0, end: 5, text: 'And G', created: T, updated: T }] } });
  await settled(a); await b.data(a); await pick(a, file);
  await a.evaluate(() => { const I = window.IDBAdapter, was = I.put; I.put = function (n, ...r) { return n === 'vot-bookmarks' ? new Promise(() => {}) : was.call(this, n, ...r); }; });
  await choose(a, 'add'); await k.sleep(2500); k.kill(dir); await k.sleep(500); await s.close().catch(() => {});
  s = await open(); a = s.page; await k.go(s); await k.sleep(2500); k.log(V, 'cut:', br(await L.all(a)), '|', (await sheet(a)).slice(0, 80), JSON.stringify(await b.records(a)));
  await k.press(a, /^Keep it as it is/, { quiet: true, optional: true, ms: 2500 }); await k.sleep(600);
  await b.toJournal(a); await k.press(a, /^New entry/, { quiet: true }); await k.sleep(300); await A.area(a, 0).focus(); await a.keyboard.type(W); await k.sleep(150);
  const fc = a.waitForEvent('filechooser', { timeout: 8000 }); await k.press(a, 'Photo', { exact: true, quiet: true }); await (await fc).setFiles(FILES + 'pic0.png'); await a.waitForFunction(() => !!document.querySelector('[aria-label="Photo caption"]'), null, { timeout: 8000 }); await k.sleep(800); await k.press(a, 'Done', { exact: true, quiet: true }); await k.sleep(1500);
  let l = await L.all(a); k.log('   wrote:', br(l), txt(l['vot-journal'].list.find((e) => JSON.stringify(e).includes(W))));
  await a.goto(s.base); await k.up(a); await settled(a); await b.data(a); await pick(a, file); await choose(a, 'add'); await result(a); k.log('   added again:', br(await L.all(a)), (await sheet(a)).slice(0, 90));
  await undoNow(a); l = await L.all(a); k.log('   UNDONE:', br(l), txt(l['vot-journal'].list.find((e) => JSON.stringify(e).includes(W))), '| entries without their photo', JSON.stringify(missing(l)), '| says', (await say(a)).slice(0, 60));
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
