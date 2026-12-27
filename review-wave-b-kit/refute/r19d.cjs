// tab B is opened in the middle of A's restore and an own entry is only opened in its editor, nothing changed. A lands, the reader closes the sheet with Done and DELETES that entry in A. Then B is loaded again (its banner asks for it). Is the deleted entry back?
// usage: r19.cjs <add|replace> <ms after the tap when B opens> ; env V SLOW READ=1 (only opened to read) HIDE=1 (B is not reloaded but closed; the app is opened again)
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, has } = require('./base.cjs');
const [mode, ms] = process.argv.slice(2); const V = process.env.V || 'walk';
(async () => {
  const dir = profile('r19', V);
  const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600);
  let b; if (process.env.EARLY) { b = await s.ctx.newPage(); await k.go(s, '', b); await a.bringToFront(); }
  await A.yourData(a); await pick(a, DORA); await slow(a, +(process.env.SLOW || 150)); const t0 = Date.now(); await choose(a, mode); await k.sleep(+ms);
  if (!b) { b = await s.ctx.newPage(); await k.go(s, '', b); } else await b.bringToFront(); k.log(V, mode, process.env.EARLY ? '(B open before)' : '', 'B is up at', Date.now() - t0, '| B says:', (await say(b)).slice(0, 60).replace(/\n/g, ' '));
  await k.press(b, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(b, /^Journal/, { optional: true, ms: 1500, quiet: true });
  const opt = (await k.names(b)).find((x) => /^Entry options/.test(x)); const title = opt.replace(/^Entry options:?\s*/, '');
  if (process.env.READ) await b.getByRole('button', { name: title }).first().click(); else { await k.press(b, opt, { exact: true, quiet: true }); await k.press(b, 'Edit', { exact: true, quiet: true }); }
  await k.sleep(700); k.log('   B at', Date.now() - t0, 'has open:', title, '|', JSON.stringify(await A.vals(b)).slice(0, 80));
  if (process.env.BDONE === '1') { await k.press(b, 'Done', { exact: true, quiet: true }); await k.sleep(600); k.log('   B pressed Done, nothing written; draft:', (await b.evaluate(() => localStorage.getItem('vot-journal-draft') || 'none')).slice(0, 60)); }
  await result(a).catch((e) => k.log('A no result', e.message.slice(0, 80))); k.log('   A done at', Date.now() - t0, br(await L.all(a))); await a.bringToFront();
  await a.locator('.merge-result button', { hasText: /^Done$/ }).last().click({ timeout: 8000 }); await k.sleep(1500);
  const opts = async () => (await k.names(a)).filter((x) => /^Entry options/.test(x)).length;
  if (await opts() < 5) { await k.press(a, 'Done', { exact: true, optional: true, ms: 1200, quiet: true }); await k.sleep(500); }
  if (await opts() < 5) { await k.press(a, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.sleep(500); }
  if (await opts() < 5) { await k.press(a, /^Journal/, { optional: true, ms: 1500, quiet: true }); await k.sleep(700); }
  if (await opts() < 5) { await k.press(a, /^Back/, { optional: true, ms: 1500, quiet: true }); await k.sleep(700); }
  k.log('   A shows', (await k.text(a)).replace(/\s+/g, ' ').slice(0, 120), '| rows', (await k.names(a)).filter((x) => /^Entry options/.test(x)).length, '| sheet', await sheet(a));
  const row = a.getByRole('button', { name: 'Entry options: ' + title, exact: true }).first(); await row.scrollIntoViewIfNeeded({ timeout: 5000 }); await row.click();
  await k.press(a, 'Delete entry', { quiet: true }); await k.press(a, 'Continue', { quiet: true }); await k.press(a, 'Continue', { quiet: true }); await k.press(a, 'Delete entry', { quiet: true }); await k.sleep(2500);
  const mid = await L.all(a); const there = (l) => (l['vot-journal'].list || []).filter((e) => (e.title || '') === title || JSON.stringify(e).includes(title)).length;
  k.log('   A deleted it:', br(mid), '| that entry on disk:', there(mid));
  if (process.env.BDONE === '2') { await b.bringToFront(); await k.press(b, 'Done', { exact: true, quiet: true }); await k.sleep(600); k.log('   B pressed Done after it, nothing written; draft:', (await b.evaluate(() => localStorage.getItem('vot-journal-draft') || 'none')).slice(0, 60)); }
  await b.bringToFront(); k.log('   B says:', (await say(b)).slice(0, 160).replace(/\n/g, ' ')); 
  if (process.env.HIDE) { await b.close({ runBeforeUnload: true }); await k.sleep(800); await a.reload(); await k.up(a); await k.sleep(3000); const l = await L.all(a); k.log('   B closed, A loaded again:', br(l), '| THAT ENTRY ON DISK:', there(l)); }
  else { await b.reload(); await k.up(b); await k.sleep(3000); const l = await L.all(b); k.log('   B loaded again:', br(l), '| THAT ENTRY ON DISK:', there(l), '| B shows', (await k.text(b)).replace(/\s+/g, ' ').slice(0, 160)); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
