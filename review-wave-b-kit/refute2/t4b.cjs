// the doubled words, nothing slowed: tab B open, tab A adds a backup and lands; B says "Your data was changed in another tab"; the reader writes in B all the same; tab A is loaded again (or the app is opened in a third tab); he corrects a word in B and taps B's own "Reload".
// usage: t4b.cjs <new|own> ; env V E THIRD=1 (a third tab instead of A loaded again) FIX=word|para (corrects a word, or takes a paragraph out)
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, entry, txt, settled, done } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', E = process.env.E, which = process.argv[2] || 'new', FIX = process.env.FIX || 'word';
(async () => {
  const dir = E === 'webkit' ? b.emptyDir('t4b') : profile('t4b', V); const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s); const T = Date.now() - 5 * 864e5;
  if (E === 'webkit') { await L.make(a, 'ben'); await a.reload(); await k.up(a); await k.sleep(600); }
  await a.evaluate(async (e) => { window.JournalStore.add(e); await window.JournalStore.whenSaved(); }, mk.entry('j_own', 'My own', ['A paragraph of mine from last week.'], T));
  const file = mk.backup('t4b-' + [V, E || '', which, FIX].join('') + '.json', { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words of the backup.'], T)] } });
  const p2 = await s.ctx.newPage(); await k.go(s, '', p2); await k.sleep(6500); await a.bringToFront(); await settled(a); await b.data(a); await pick(a, file); await choose(a, 'add'); await k.sleep(2500); await result(a).catch(() => result(a));
  await p2.bringToFront(); k.log(V, E || 'chromium', which, FIX, '| B says', (await say(p2)).slice(0, 130));
  if (which === 'new') { await b.toJournal(p2); await k.press(p2, /^New entry/, { quiet: true }); await k.sleep(400); await A.area(p2, 0).focus(); } else { await b.edit(p2, 'My own'); await A.end(p2, 0); await p2.keyboard.type(' '); }
  await p2.keyboard.type('Today we went to the river and prayed.', { delay: 15 }); await k.sleep(1000);
  if (process.env.THIRD) { const c = await s.ctx.newPage(); await k.go(s, '', c); await k.sleep(1500); } else { await a.bringToFront(); await a.reload(); await k.up(a); await k.sleep(1500); }
  await p2.bringToFront(); const area = A.area(p2, 0); await area.focus(); if (FIX === 'cutend') { await area.evaluate((t) => { const i = t.value.indexOf(' and prayed.'); t.setSelectionRange(i, t.value.length); }); await p2.keyboard.press('Backspace'); } else { await area.evaluate((t) => { const i = t.value.indexOf('river'); t.setSelectionRange(i, i + 5); }); await p2.keyboard.type('sea', { delay: 15 }); } await k.sleep(900); k.log('   B reads', JSON.stringify(await A.vals(p2)));
  const nav = p2.waitForNavigation({ timeout: 15000 }); await k.press(p2, /^Reload/, { quiet: true, after: 0 }); await nav; await k.up(p2); await k.sleep(2500); const l = await L.all(p2);
  k.log('   B loaded again:', (l['vot-journal'].list || []).filter((e) => /Today we/.test(JSON.stringify(e))).map(txt).join(' ;; ') || 'NOTHING OF IT');
  if (process.env.SHOT) { await b.shot(p2, 't4b-' + V + which); }
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
