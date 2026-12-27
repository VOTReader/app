// tab A closed in the middle of its restore, tab B (opened meanwhile) goes on being used: is what is made there kept?
// usage: r7.cjs <mode> <ms after the tap when B opens> <ms after which A is closed> ; env V SLOW
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, has, records } = require('./base.cjs');
const [mode, ms, ms2] = process.argv.slice(2); const V = process.env.V || 'walk';
(async () => {
  const dir = profile('r7', V);
  const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(a); await pick(a, DORA); await slow(a, +(process.env.SLOW || 150)); const t0 = Date.now(); await choose(a, mode); await k.sleep(+ms);
  const b = await s.ctx.newPage(); await k.go(s, '', b); k.log(V, mode, 'B is up at', Date.now() - t0, '| B says:', (await say(b)).slice(0, 120));
  await k.sleep(Math.max(0, +ms2 - (Date.now() - t0))); await a.close(); k.log('   A closed at', Date.now() - t0);
  await k.sleep(1500); k.log('   B says', (await say(b)).slice(0, 160), JSON.stringify(await records(b)));
  await k.sleep(+(process.env.WAIT || 0)); k.log('   B says', process.env.WAIT, 'ms later:', (await say(b)).slice(0, 90).replace(/\n/g, ' '));
  // B: a bookmark and a highlight through the app's own stores (what a tap does), a minute of use, then it is loaded again
  await b.evaluate(() => { const now = Date.now(); BookmarkStore.add({ id: 'b-from-b', hlKey: 'bible:psalms:24', label: 'Psalm 24', thought: '', created: now, updated: now }); AnnotationStore.add('bible:genesis:1:2', { id: 'h-from-b', groupId: 'h-from-b', kind: 'highlight', color: 'yellow', start: 0, end: 9, text: 'The earth', created: now, updated: now }); });
  await k.sleep(3000); const l0 = await L.all(b); k.log('   on the disk after 3 s: bookmark', JSON.stringify(l0['vot-bookmarks'] || '').includes('b-from-b'), 'highlight', JSON.stringify(l0['vot-annotations'] || '').includes('h-from-b'));
  await b.reload(); await k.up(b); await k.sleep(2500); const l = await L.all(b); k.log('   B loaded again:', br(l), 'bookmark', JSON.stringify(l['vot-bookmarks'] || '').includes('b-from-b'), 'highlight', JSON.stringify(l['vot-annotations'] || '').includes('h-from-b'), '| sheet', (await sheet(b)).slice(0, 80), '| says', (await say(b)).slice(0, 80));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
