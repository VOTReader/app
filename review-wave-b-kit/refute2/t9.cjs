// an Undo the full phone refuses (nothing is written); a tab opened while it tried: is that tab held for good, though nothing changed?
// usage: t9.cjs ; env V
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, settled, done } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk';
(async () => {
  const dir = profile('t9', V); const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); const T = Date.now() - 5 * 864e5; const file = mk.backup('t9-' + V + '.json', { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words.'], T)] }, 'vot-bookmarks': [], 'vot-notes': {}, 'vot-links': [], 'vot-annotations': {} });
  await settled(a); await b.data(a); await pick(a, file); await choose(a, 'replace'); await k.sleep(2500); await result(a).catch(() => result(a));
  await a.evaluate(() => { const no = () => new Promise((_, r) => setTimeout(() => r(new DOMException('full', 'QuotaExceededError')), 4000)); window.IDBAdapter.put = no; window.IDBAdapter.delete = no; });
  await k.press(a, 'Undo', { exact: true, after: 0 }); await k.sleep(500); const p = await s.ctx.newPage(); await k.go(s, '', p); k.log(V, 'B opened while the Undo tried | B says', (await say(p)).slice(0, 80));
  await k.sleep(4500); k.log('   A says', (await say(a)).slice(0, 120)); await k.sleep(7000); const says = (await say(p)).slice(0, 130);
  const saved = await p.evaluate(async () => { const now = Date.now(); window.BookmarkStore.add({ id: 'b-x', hlKey: 'bible:psalms:24', label: 'Psalm 24', thought: '', created: now, updated: now }); await new Promise((r) => setTimeout(r, 1500)); const v = await window.IDBAdapter.get('vot-bookmarks', 'v'); return JSON.stringify(v || '').includes('b-x'); });
  k.log('   7 s later B says', says || '(nothing)', '| a bookmark made in B is saved:', saved, '| marker', await p.evaluate(() => localStorage.getItem('vot-restore-inflight')));
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
