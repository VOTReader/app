// a backup that carries `gone` (one entry deleted before it was made): the live version, wave-b and the mended build take it in, both ways, and Undo it
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs');
const FILE = path.resolve('../files/fix-gone.votbak');
(async () => {
  if (process.argv[2] === 'make') {
    const s = await k.open({ version: 'fix' }), p = s.page; await k.go(s); await L.make(p, 'gus');
    await p.evaluate(async () => { const e = window.JournalStore.add({ title: 'to be deleted', blocks: window.JournalHelpers.defaultBlocks() }); window.JournalStore.remove(e.id); window.showSaveFilePicker = undefined; await window.JournalStore.whenSaved(); });
    const j = await k.disk(p, 'vot-journal'); k.log('on the disk:', j.list.length, 'entries, gone', JSON.stringify(j.gone));
    await A.yourData(p); const dl = p.waitForEvent('download', { timeout: 30000 }); await k.press(p, 'Back up now'); await (await dl).saveAs(FILE); k.log('file', fs.statSync(FILE).size, 'bytes, names gone:', fs.readFileSync(FILE).toString('latin1').includes('"gone":{"j_'));
    fs.writeFileSync('../files/lib-gus.json', JSON.stringify(await L.all(p))); await s.close(); return;
  }
  const [V, mode, E] = process.argv.slice(2); const want = JSON.parse(fs.readFileSync('../files/lib-gus.json'));
  const dir = k.tmp('b22'); const s = await k.open({ version: V, engine: E, dir }), p = s.page; await k.go(s); await L.make(p, 'ida'); await p.reload(); await k.up(p); const before = await L.all(p);
  await A.yourData(p); await pick(p, FILE); const nav = p.waitForNavigation({ timeout: 40000 });
  if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true, optional: true, ms: 1500 }) || await k.press(p, /^(Restore|Add)/, { after: 0, quiet: true });
  else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
  await nav; await k.up(p); await result(p); const now = await L.all(p);
  const ids = (l) => ((l['vot-journal'] || {}).list || []).map((e) => e.id).sort().join(' ');
  k.log('b22', V, mode, E || 'chromium', '|', (await k.text(p, '#merge-result-sheet') || '').replace(/\n+/g, ' / ').slice(0, 700)); k.log('   entries:', ids(now), '| as in the file:', mode === 'add' ? ids(want).split(' ').every((x) => ids(now).includes(x)) : ids(now) === ids(want), '| parts unlike the file:', mode === 'add' ? '-' : L.diff(want, now).join(' ') || 'none', '| gone now:', JSON.stringify((now['vot-journal'] || {}).gone || null));
  k.log('   photos and recordings:', JSON.stringify(want.__media), '->', JSON.stringify(now.__media));
  const nav2 = p.waitForNavigation({ timeout: 25000 }); await k.press(p, 'Undo', { exact: true }); await nav2; await k.up(p); await k.sleep(1500); k.log('   after Undo, unlike before:', L.diff(before, await L.all(p)).join(' ') || 'nothing');
  if (s.errors.length) k.log('   errors', [...new Set(s.errors)].slice(0, 3)); await s.close();
})().catch((e) => { console.error('FAILED', process.argv.slice(2).join(' '), e.message.slice(0, 500)); process.exit(1); });
