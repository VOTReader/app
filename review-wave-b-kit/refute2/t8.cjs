// H-add-words without any crash: tab B is open; tab A ADDS a backup whose copy of the entry "Shared" is the newer one; in B (held) the reader writes a line on in "Shared"; A lands (its start takes B's line in); A: Undo. Are the words the phone's own copy had before the Add still anywhere?
// usage: t8.cjs ; env V E LEAVE=done|stay NOLINE=1 (nothing written in B)
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, entry, txt, settled, undoNow, done, slow } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', E = process.env.E, LEAVE = process.env.LEAVE || 'done';
(async () => {
  const dir = E === 'webkit' ? b.emptyDir('t8') : profile('t8', V); const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s); const T = Date.now() - 5 * 864e5;
  if (E === 'webkit') { await L.make(a, 'ben'); await a.reload(); await k.up(a); await k.sleep(600); }
  const mine = mk.entry('j_shared', 'Shared', ['The words both have.', mk.P('p1', 'WRITTEN ON THE PHONE two days ago.')], T, { updated: Date.now() - 2 * 864e5 });
  const theirs = mk.entry('j_shared', 'Shared', ['The words both have.', mk.P('x1', 'WRITTEN ON THE OTHER DEVICE yesterday.')], T, { updated: Date.now() - 1 * 864e5 });
  await a.evaluate(async (e) => { window.JournalStore.add(e); await window.JournalStore.whenSaved(); }, mine);
  const file = mk.backup('t8-' + V + (E || '') + LEAVE + '.json', { 'vot-journal': { list: [theirs] } });
  const p2 = await s.ctx.newPage(); await k.go(s, '', p2); await k.sleep(500); await a.bringToFront(); await settled(a); await b.data(a); await pick(a, file); await slow(a, 2500, 'idb'); const t0 = Date.now(); await choose(a, 'add'); await k.sleep(400);
  await p2.bringToFront(); if (!process.env.NOLINE) { await b.toJournal(p2); { const row = p2.getByRole('button', { name: 'Entry options: Shared', exact: true }).first(); await row.scrollIntoViewIfNeeded({ timeout: 9000 }); await row.click(); await k.sleep(700); await k.press(p2, 'Edit', { exact: true, quiet: true }); await k.sleep(600); } await A.end(p2, 0); await p2.keyboard.type(' And a line.', { delay: 10 }); await k.sleep(700); if (LEAVE === 'done') await k.press(p2, 'Done', { exact: true, quiet: true }); }
  await result(a); await k.sleep(1500); k.log(V, E || 'chromium', LEAVE, 'A landed at', Date.now() - t0, '| in the library:', txt(entry(await L.all(a), 'j_shared')), '| sheet:', (await sheet(a)).slice(0, 210));
  await a.bringToFront(); await undoNow(a); let l = await L.all(a); k.log('   UNDONE:', txt(entry(l, 'j_shared')), '| says', (await say(a)).slice(0, 60));
  await p2.bringToFront(); await p2.reload(); await k.up(p2); await k.sleep(2500); l = await L.all(p2); k.log('   B loaded again:', txt(entry(l, 'j_shared')), '| the phone\'s own words anywhere:', JSON.stringify(l['vot-journal']).includes('WRITTEN ON THE PHONE'));
  if (process.env.SHOT) await b.shot(p2, 't8-' + V);
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
