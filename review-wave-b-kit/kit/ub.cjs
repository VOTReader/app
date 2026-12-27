// ub.cjs <beside|done> : a Replace landed; Undo pressed on a full phone (every write refused after 3 s); while it says "Undoing…" he taps beside the sheet, or Done.
// Is there still a way back after that? env V
const b = require('../refute2/base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, settled, records, done } = b, mk = require('../refute2/mk.cjs');
const V = process.env.V || 'fix', how = process.argv[2] || 'beside';
(async () => {
  const dir = profile('ub', V); const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); const T = Date.now() - 5 * 864e5;
  const file = mk.backup('ub-' + V + how + '.json', { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words.'], T)] }, 'vot-bookmarks': [], 'vot-notes': {}, 'vot-links': [], 'vot-annotations': {} });
  await settled(a); const before = br(await L.all(a)); await b.data(a); await pick(a, file); await choose(a, 'replace'); await k.sleep(2500); await result(a).catch(() => result(a));
  await a.evaluate(() => { const no = () => new Promise((_, r) => setTimeout(() => r(new DOMException('full', 'QuotaExceededError')), 3000)); window.__p = window.IDBAdapter.put; window.IDBAdapter.put = no; window.IDBAdapter.delete = no; });
  await k.press(a, 'Undo', { exact: true, after: 0 }); await k.sleep(900); if (process.env.SHOT) await k.shot(a, 'ub-busy'); k.log(V, how, '| sheet', (await sheet(a)).slice(-60));
  if (how === 'done') await k.press(a, 'Done', { exact: true, quiet: true }); else await a.mouse.click(180, 60);
  await k.sleep(1500); k.log('   closed it:', (await sheet(a)).slice(0, 50)); await k.sleep(19000); k.log('   the page said', (await say(a)).slice(0, 100) || '(gone by)', '| sheet', (await sheet(a)).slice(0, 60), '| copies', JSON.stringify(await records(a)).slice(0, 160));
  await a.reload(); await k.up(a); await k.sleep(2500); k.log('   next start:', (await sheet(a)).slice(0, 120), '| before the restore', before, '| now', br(await L.all(a)));
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
