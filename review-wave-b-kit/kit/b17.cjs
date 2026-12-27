// claim 8: a restore landed in tab A (its sheet offers Undo); in tab B something is written; Undo in A: is it still there, once?
// usage: b17.cjs <add|replace> <when: done|typing|before> ; env V E. done: an entry written and closed with Done; typing: words typed just before the Undo, the editor still open; before: B was open in an entry of his own before the restore and types on after it
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick } = require('./b2.cjs'); const V = process.env.V || 'fix', E = process.env.E;
const [mode, when] = process.argv.slice(2); const tag = ['b17', mode, when, V, E || 'chromium'].join('-');
const count = (lib, w) => JSON.stringify(lib['vot-journal'] || {}).split(w).length - 1;
const ids = (lib) => ((lib['vot-journal'] || {}).list || []).map((e) => e.id).sort();
(async () => {
  const s = await k.open({ version: V, engine: E }); const p = s.page; await k.go(s); await L.make(p, 'ben'); await p.reload(); await k.up(p); await k.sleep(600);
  const before = await L.all(p);
  const q = await s.ctx.newPage(); q.on('dialog', (d) => d.accept().catch(() => {}));
  if (when === 'before') { await q.goto(s.base); await k.up(q); await A.toEditor(q, 'ben second'); await A.end(q, 0); await q.keyboard.type(' Early words.'); await k.sleep(700); }
  await p.bringToFront(); await A.yourData(p); await pick(p, path.resolve('../files/old-anna.votbak'));
  const nav = p.waitForNavigation({ timeout: 25000 }).catch(() => k.log('A did not reload'));
  if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
  await nav; await k.up(p); await p.waitForFunction(() => /Backup (added|restored)/.test(document.body.innerText), null, { timeout: 25000 }); await k.sleep(600);
  await q.bringToFront(); if (when !== 'before') { await q.goto(s.base); } await k.up(q); await k.sleep(1500);
  k.log(tag, '| B shows:', (await k.text(q, 'body')).replace(/\n+/g, ' / ').slice(0, 160));
  if (when === 'before') { const open = await q.evaluate(() => !!document.querySelector('textarea.jrn-block-textarea')); k.log('B still in its entry:', open); if (!open) await A.toEditor(q, 'ben second').catch((e) => k.log('not to be opened:', e.message.slice(0, 80))); if (await q.evaluate(() => !!document.querySelector('textarea.jrn-block-textarea'))) { await A.end(q, 0); await q.keyboard.type(' Later words.'); } }
  else {
    await k.press(q, /^(Done|Keep)/, { optional: true, ms: 400, quiet: true });   // B may show the sheet too
    await k.press(q, 'Yours', { optional: true, ms: 2500 }); await k.press(q, /^Journal/); await k.press(q, /^New entry/); await k.sleep(500);
    await A.area(q, 0).focus(); await q.keyboard.type('Written in the other tab.');
    if (when === 'done') { await k.sleep(400); await k.press(q, 'Done', { exact: true }); await k.sleep(1500); }
  }
  if (when !== 'done') await k.sleep(+process.env.GAP || 60);
  await p.bringToFront(); k.log('A:', (await k.text(p, '#merge-result-sheet') || '(no sheet)').replace(/\n+/g, ' / ').slice(0, 160));
  const nav2 = p.waitForNavigation({ timeout: 25000 }).catch(() => k.log('A did not reload after Undo')); await k.press(p, 'Undo', { exact: true, after: 0 }); await nav2; await k.up(p); await k.sleep(2500);
  await q.bringToFront(); await k.sleep(2500); await k.up(q).catch(() => {}); k.log('B after the Undo:', (await k.text(q, 'body')).replace(/\n+/g, ' / ').slice(0, 200));
  if (when !== 'done') { await k.press(q, 'Done', { exact: true, optional: true, ms: 1500 }); await k.sleep(1500); }
  await p.reload(); await k.up(p); await k.sleep(2500); await q.reload(); await k.up(q); await k.sleep(2000);
  const lib = await L.all(p); const extra = ids(lib).filter((x) => !ids(before).includes(x)), lost = ids(before).filter((x) => !ids(lib).includes(x));
  k.log('at the end: entries', ids(lib).length, '(before', ids(before).length + ') | lost', JSON.stringify(lost), '| new', JSON.stringify(extra), '| "Written in the other tab." stands', count(lib, 'Written in the other tab.'), 'times | "Early words." ', count(lib, 'Early words.'), '| "Later words."', count(lib, 'Later words.'), '| words of anna', count(lib, 'anna'));
  k.log('every other part as before:', L.diff(before, lib, ['vot-journal', 'vot-state', 'vot-journal-stats', 'vot-journal-index', 'vot-recent-nav', 'vot-history']).join(', ') || 'yes');
  if (s.errors.length) k.log('errors', [...new Set(s.errors)].slice(0, 3).map((x) => x.slice(0, 160))); await s.close();
})().catch((e) => { console.error('FAILED', tag, e.message.slice(0, 500)); process.exit(1); });
