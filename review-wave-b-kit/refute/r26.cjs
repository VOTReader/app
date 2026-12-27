// restore -> Undo cut (tab closed) -> the sheet closed ("Keep it as it is" / Done) -> an own entry DELETED -> the same (or another) file restored -> Undo. Is the deleted entry back?
// usage: r26.cjs <mode> <ms after Undo> <same|other> ; env V SLOW
const { k, L, A, pick, result, fs, DORA, ANNA, br, sheet, say, slow, choose, profile, undoNow } = require('./base.cjs');
const [mode, ms, file] = process.argv.slice(2); const V = process.env.V || 'walk';
(async () => {
  const dir = profile('r26', V);
  const s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(p); await pick(p, DORA); await choose(p, mode); await result(p); await slow(p, +(process.env.SLOW || 40)); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms);
  const q = await s.ctx.newPage(); await p.close(); p = q; await k.go(s, '', p); await k.sleep(2500);
  k.log(V, mode, file, 'tab closed', ms, 'ms into Undo; opened again:', br(await L.all(p)), '| sheet', (await sheet(p)).slice(0, 60));
  await p.locator('.merge-result button', { hasText: /^(Done|Keep it as it is)$/ }).last().click({ timeout: 2500 }).catch(() => {}); await k.sleep(600);
  const there = (l, t) => (l['vot-journal'].list || []).filter((e) => (e.title || '') === t).length; const T = 'ben day 0';
  if (!there(await L.all(p), T)) { k.log('   (own entries are not back, nothing of his to delete)'); }
  else {
    await k.press(p, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(p, /^Journal/, { optional: true, ms: 1500, quiet: true }); await k.sleep(500);
    const row = p.getByRole('button', { name: 'Entry options: ' + T, exact: true }).first(); await row.scrollIntoViewIfNeeded({ timeout: 5000 }); await row.click();
    await k.press(p, 'Delete entry', { quiet: true }); await k.press(p, 'Continue', { quiet: true }); await k.press(p, 'Continue', { quiet: true }); await k.press(p, 'Delete entry', { quiet: true }); await k.sleep(2500);
    k.log('   deleted "' + T + '":', br(await L.all(p)), 'there', there(await L.all(p), T));
    await p.goto(s.base); await k.up(p); await A.yourData(p); await pick(p, file === 'other' ? ANNA : DORA); await choose(p, mode); await result(p);
    await undoNow(p); let l = await L.all(p); k.log('   restored again and UNDONE:', br(l), '| THE DELETED ENTRY THERE', there(l, T), '| said', (await say(p)).slice(0, 60), '| sheet', (await sheet(p)).slice(0, 60));
    if (/ Undo /.test(await sheet(p))) { await undoNow(p); l = await L.all(p); k.log('   after the Undo that sheet offers:', br(l), '| THE DELETED ENTRY THERE', there(l, T)); }
  }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
