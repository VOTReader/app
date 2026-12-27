// the start's own check ("Some of your data looks missing", an empty library coming back by itself) when its mark never reached the disk.
// usage: b24.cjs <version> <empty|smaller> <ms after the reload began>
// empty: restore on an empty phone, a start, Undo, killed; smaller: a big library replaced by a small backup, killed
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path'); const { pick, result } = require('./b2.cjs');
const [V, what, ms] = process.argv.slice(2), tag = ['b24', V, what, ms].join('-');
const counts = async (p) => { const l = await L.all(p); return ((l['vot-journal'] || {}).list || []).length + ' entries, ' + Object.keys(l['vot-notes'] || {}).length + ' notes, ' + (Array.isArray(l['vot-bookmarks']) ? l['vot-bookmarks'].length : 0) + ' bookmarks'; };
const says = (p) => p.evaluate(() => { const t = document.body.innerText; const i = t.search(/looks missing|came back|brought back|were restored|was restored|put back from/i); return i < 0 ? 'nothing about missing data' : t.slice(Math.max(0, i - 40), i + 220).replace(/\n+/g, ' / '); });
(async () => {
  const dir = k.tmp('b24'); const open = () => k.open({ version: V, dir }); if (what === 'smaller' && V === 'old') fs.cpSync(path.resolve('../files/prof-dora'), dir, { recursive: true });
  let s = await open(), p = s.page; await k.go(s); await k.sleep(4000); k.log(tag, '| at first:', await counts(p));
  if (what === 'smaller' && V !== 'old') { await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak')); const n0 = p.waitForNavigation({ timeout: 40000 }); await k.press(p, /^Restore$/, { after: 0, quiet: true, within: '[role=dialog]' }).catch(() => k.press(p, /^Restore$/, { after: 0, quiet: true })); await n0; await k.up(p); await result(p); await k.press(p, 'Done', { exact: true, quiet: true }); await k.sleep(5000); k.log('  big library in place:', await counts(p)); }
  await A.yourData(p); await pick(p, path.resolve('../files/old-anna.votbak')); let nav = p.waitForNavigation({ timeout: 40000 });
  if (what === 'empty') await k.press(p, /^(Restore|Replace|Add)/, { after: 0, quiet: true, within: '[role=dialog]' }).catch(() => k.press(p, /^Restore$/, { after: 0, quiet: true }));
  else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
  await nav;
  if (what === 'empty') { await k.up(p); await result(p); await k.sleep(6000); k.log('  after the restore:', await counts(p)); nav = p.waitForNavigation({ timeout: 25000 }); await k.press(p, 'Undo', { exact: true }); await nav; }
  await k.sleep(+ms); k.kill(dir); await k.sleep(500); await s.close().catch(() => {});
  for (const n of [1, 2]) {
    s = await open(); p = s.page; await k.go(s); await k.sleep(5000); k.log('  start', n, 'after the kill:', await counts(p), '|', await says(p), '| sheet:', (await k.text(p, '#merge-result-sheet') || 'none').replace(/\n+/g, ' / ').slice(0, 90)); if (n === 1) await k.shot(p, tag);
    await s.close();
  }
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', tag, e.message.slice(0, 600)); process.exit(1); });
