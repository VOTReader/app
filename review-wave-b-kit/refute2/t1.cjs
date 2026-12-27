// H-add-words: a backup is ADDED whose copy of one of the phone's own entries is the newer one (written on another device); the reader writes a line on in that entry (second tab), then Undo in the first. Are the words the phone's own copy had before the Add there?
// usage: t1.cjs ; env V E
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, entry, txt, settled, undoNow, done } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', E = process.env.E, KIND = process.env.KIND || 'journal';
(async () => {
  const dir = E === 'webkit' ? b.emptyDir('t1') : profile('t1', V); const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s);
  const T = Date.now() - 5 * 864e5;
  // the phone's own entry: its words of five days ago and a line written on this phone two days ago; the backup's copy got another line on the other device yesterday
  const mine = mk.entry('j_shared', 'Shared', ['The words both have.', 'WRITTEN ON THE PHONE two days ago.'], T, { updated: Date.now() - 2 * 864e5 });
  const theirs = mk.entry('j_shared', 'Shared', ['The words both have.', mk.P('x1', 'WRITTEN ON THE OTHER DEVICE yesterday.')], T, { updated: Date.now() - 1 * 864e5 });
  await a.evaluate(async (e) => { window.JournalStore.add(e); await window.JournalStore.whenSaved(); const e2 = window.JournalStore.get(e.id); window.__chk = JSON.stringify([e2.updated, e2.blocks.length]); }, mine);
  const chk = await a.evaluate(() => window.__chk); const now = entry(await L.all(a), 'j_shared'); k.log(V, E || 'chromium', 'on the phone:', txt(now), chk, now.updated === mine.updated);
  const file = mk.backup('t1-' + V + '.json', { 'vot-journal': { list: [theirs] } });
  await settled(a); await b.data(a); await pick(a, file); await choose(a, 'add'); await result(a);
  k.log('  added:', txt(entry(await L.all(a), 'j_shared')), '|', (await sheet(a)).slice(0, 260));
  const p2 = await s.ctx.newPage(); await k.go(s, '', p2); await k.sleep(1500); k.log('  second tab: sheet', (await sheet(p2)).slice(0, 60), '| says', await say(p2));
  if (process.env.SHOT) await b.shot(p2, 't1-b');
  await b.edit(p2, 'Shared'); const n = (await A.vals(p2)).length; await A.end(p2, n - 1); await p2.keyboard.type(' AND A LINE TYPED SINCE.'); await k.sleep(400); await k.press(p2, 'Done', { exact: true, quiet: true }); await k.sleep(1500);
  k.log('  written on:', txt(entry(await L.all(p2), 'j_shared')));
  await a.bringToFront(); await undoNow(a); const l = await L.all(a);
  k.log('  UNDONE:', txt(entry(l, 'j_shared')), '| says', await say(a));
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
