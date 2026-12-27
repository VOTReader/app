// H-double: tab B, held by A's restore, has an entry open that is being written; A lands (its start takes B's draft into the library); the reader changes a word in B, in the same paragraph, and then loads B again as its banner asks. Is each paragraph there once?
// usage: t4.cjs <add|replace> <new|own> <reload|done|key> ; env V E ; EDIT=mid|append|cut ; UNDO=1 A undoes before B is written on
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, entry, txt, settled, undoNow, done, slow } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', E = process.env.E, [mode, which, leave] = process.argv.slice(2), EDIT = process.env.EDIT || 'mid';
(async () => {
  const dir = E === 'webkit' ? b.emptyDir('t4') : profile('t4', V); const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s);
  if (E === 'webkit') { await L.make(a, 'ben'); await a.reload(); await k.up(a); await k.sleep(600); }
  const T = Date.now() - 5 * 864e5; await a.evaluate(async (e) => { window.JournalStore.add(e); await window.JournalStore.whenSaved(); }, mk.entry('j_own', 'My own', ['A paragraph of mine from last week.'], T));
  const file = mk.backup(['t4', V, mode, which, leave, EDIT, E || ''].join('-') + '.json', { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words of the backup.'], T)] }, 'vot-bookmarks': [], 'vot-notes': {}, 'vot-links': [], 'vot-annotations': {} });
  const p2 = await s.ctx.newPage(); await k.go(s, '', p2); await a.bringToFront(); await settled(a); await b.data(a); await pick(a, file); await slow(a, +(process.env.SLOW || 3500), 'idb'); const t0 = Date.now(); await choose(a, mode); await k.sleep(400);
  await p2.bringToFront(); if (which === 'new') { await b.toJournal(p2); await k.press(p2, /^New entry/, { quiet: true }); await k.sleep(300); } else await b.edit(p2, 'My own');
  await A.end(p2, 0); await p2.keyboard.type(which === 'new' ? 'The first words written here.' : ' And the first words written here.', { delay: 12 }); await k.sleep(900);
  k.log(V, E || 'chromium', mode, which, leave, EDIT, '| B wrote at', Date.now() - t0, '| A still at it:', !/Backup (added|restored)/.test(await k.text(a)), '| B says', (await say(p2)).slice(0, 60));
  await result(a).catch(async (e) => { k.log('   A no result at', Date.now() - t0, '| A says', await say(a), '| A shows', (await k.text(a)).replace(/\s+/g, ' ').slice(0, 200), '| records', JSON.stringify(await b.records(a)), '| B says', await say(p2)); throw e; }); await k.sleep(1500); let l = await L.all(a); const find = (l) => (l['vot-journal'].list || []).filter((e) => /written h|best|indeed/.test(JSON.stringify(e))); k.log('   A landed at', Date.now() - t0, br(l), '| in the library now:', find(l).map(txt).join(' ;; ') || 'no words of B');
  if (process.env.UNDO) { await a.bringToFront(); await undoNow(a); l = await L.all(a); k.log('   A undone:', br(l), '|', find(l).map(txt).join(' ;; ') || 'no words of B'); }
  await p2.bringToFront(); await k.sleep(400); const area = A.area(p2, 0); await area.focus();
  if (EDIT === 'mid') { await area.evaluate((t) => { const i = t.value.indexOf('first'); t.setSelectionRange(i, i + 5); }); await p2.keyboard.type('very best', { delay: 12 }); }
  else if (EDIT === 'cut') { await area.evaluate((t) => { const i = t.value.indexOf(' written here'); t.setSelectionRange(i, t.value.length); }); await p2.keyboard.press('Backspace'); await p2.keyboard.type(' indeed'); }
  else { await A.end(p2, 0); await p2.keyboard.type(' More of it.', { delay: 12 }); }
  await k.sleep(900); k.log('   B now reads', JSON.stringify(await A.vals(p2)));
  if (leave === 'done') { await k.press(p2, 'Done', { exact: true, quiet: true }); await k.sleep(700); }
  if (leave === 'key') { const nav = p2.waitForNavigation({ timeout: 15000 }); await k.press(p2, /^Reload/, { quiet: true, after: 0 }); await nav; } else await p2.reload();
  await k.up(p2); await k.sleep(2500); l = await L.all(p2);
  k.log('   B loaded again:', br(l), '|', (l['vot-journal'].list || []).filter((e) => /written h|very best|indeed/.test(JSON.stringify(e))).map(txt).join(' ;; ') || 'NO WORDS OF B');
  if (process.env.SHOT) { await b.shot(p2, ['t4', V, mode, which, leave, EDIT].join('-')); }
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
