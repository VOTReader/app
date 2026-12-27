// h3.cjs <new|own> <correct|delete|more|none> [add|replace] : tab B, held by A's restore, has an entry open and is written in; A lands (its start takes B's draft in);
// then the reader corrects a word of it in A (or deletes the entry there, or writes a sentence on), Done; then B is loaded again, nothing more written there.
// env V E ; STAY=1 : B's editor stays open (default) ; CLOSE=1 : Done in B first ; SHOT=1
const b = require('../refute2/base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, entry, txt, settled, undoNow, done, slow } = b, mk = require('../refute2/mk.cjs');
const V = process.env.V || 'fix', E = process.env.E, [which = 'new', what = 'correct', mode = 'add'] = process.argv.slice(2);
(async () => {
  const dir = E === 'webkit' ? b.emptyDir('h3') : profile('h3', V); const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s);
  if (E === 'webkit') { await L.make(a, 'ben'); await a.reload(); await k.up(a); await k.sleep(600); }
  const T = Date.now() - 5 * 864e5; await a.evaluate(async (e) => { window.JournalStore.add(e); await window.JournalStore.whenSaved(); }, mk.entry('j_own', 'My own', ['A paragraph of mine from last week.'], T));
  const file = mk.backup(['h3', V, which, what, mode, E || ''].join('-') + '.json', { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words of the backup.'], T)] }, 'vot-bookmarks': [], 'vot-notes': {}, 'vot-links': [], 'vot-annotations': {} });
  const p2 = await s.ctx.newPage(); await k.go(s, '', p2); await a.bringToFront(); await settled(a); await b.data(a); await pick(a, file); await slow(a, +(process.env.SLOW || 3500), 'idb'); const t0 = Date.now(); await choose(a, mode); await k.sleep(400);
  await p2.bringToFront(); if (which === 'new') { await b.toJournal(p2); await k.press(p2, /^New entry/, { quiet: true }); await k.sleep(300); } else { await b.toJournal(p2); const row = p2.getByRole('button', { name: 'Entry options: My own', exact: true }).first(); await row.scrollIntoViewIfNeeded({ timeout: 9000 }); await row.click(); await k.sleep(+(process.env.WAIT || 700)); await k.press(p2, 'Edit', { exact: true, quiet: true }); await k.sleep(600); }
  if (process.env.LOOK) { await k.sleep(1200); await b.shot(p2, 'h3-look' + process.env.LOOK); k.log('   textareas', await p2.locator('textarea.jrn-block-textarea').count(), '| B shows', (await k.text(p2)).replace(/\s+/g, ' ').slice(0, 400), '| names', (await k.names(p2)).slice(0, 14).join(' | ').slice(0, 300)); if (process.env.LOOKONLY) { await done(s, dir); return; } }
  await A.end(p2, 0); await p2.keyboard.type((which === 'new' ? '' : ' ') + 'Today we went to the river and prayed.', { delay: 12 }); await k.sleep(900);
  k.log(V, E || 'chromium', which, what, mode, '| B wrote by', Date.now() - t0, '| A still at it:', !/Backup (added|restored)/.test(await k.text(a)));
  if (process.env.CLOSE) { await k.press(p2, 'Done', { exact: true, quiet: true }); await k.sleep(500); }
  await result(a); await k.sleep(2500); const find = (l) => (l['vot-journal'].list || []).filter((e) => /river|lake|prayed/.test(JSON.stringify(e))).map(txt).join(' ;; ') || 'NOTHING OF IT';
  let l = await L.all(a); for (let i = 0; i < 20 && find(l) === 'NOTHING OF IT'; i++) { await k.sleep(400); l = await L.all(a).catch(() => l); } k.log('   A landed at', Date.now() - t0, find(l));
  await a.bringToFront(); await k.press(a, 'Done', { exact: true, quiet: true, optional: true }); await k.sleep(400);
  const title = which === 'new' ? await a.evaluate(() => { const e = window.JournalStore.all().find((x) => /river/.test(JSON.stringify(x))); return e ? e.title || '' : ''; }) : 'My own';
  if (what === 'delete') await b.delEntry(a, title || 'Today we went to the river and prayed.').catch(async () => { await a.evaluate(async () => { const e = window.JournalStore.all().find((x) => /river/.test(JSON.stringify(x))); window.JournalStore.remove(e.id); await window.JournalStore.whenSaved(); }); k.log('   (deleted by the store)'); });
  else if (what !== 'none') await a.evaluate(async (what) => { const e = window.JournalStore.all().find((x) => /river/.test(JSON.stringify(x))); const blocks = e.blocks.map((x) => /river/.test(x.text || '') ? { ...x, text: what === 'correct' ? x.text.replace('river', 'lake') : x.text + ' And we sang.' } : x); window.JournalStore.update(e.id, { blocks }); await window.JournalStore.whenSaved(); }, what);
  await k.sleep(800); l = await L.all(a); k.log('   after that in A:', find(l));
  await p2.bringToFront(); await k.sleep(300); const nav = p2.waitForNavigation({ timeout: 15000 }); await k.press(p2, /^Reload/, { quiet: true, after: 0 }); await nav; await k.up(p2); await k.sleep(2500); l = await L.all(p2);
  k.log('   B loaded again:', find(l)); if (process.env.SHOT) await b.shot(p2, 'h3-' + [V, which, what].join('-'));
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 700)); process.exit(1); });
