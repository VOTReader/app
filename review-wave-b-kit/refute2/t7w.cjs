// an Undo of a Replace the phone dies in, and the app opened again only a day (or an hour) later. What is there, what is said?
// usage: t7.cjs <hours later> ; env V MODE CLOSE=scrim|back (how the "didn't finish" sheet is closed) MARK=1 (the marker reached the disk)
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, settled, slow, done, flat, cmp, records } = b, mk = require('./mk.cjs');
const V = process.env.V || 'walk', MODE = process.env.MODE || 'replace', H = +(process.argv[2] || 25);
(async () => {
  const dir = profile('t7', V); let s = await k.open({ version: V, dir }), a = s.page; await k.go(s); await settled(a); const before = flat(await L.all(a)); const T = Date.now() - 5 * 864e5;
  const file = mk.backup('t7-' + [V, MODE, H, process.env.CLOSE || ''].join('-') + '.json', { 'vot-journal': { list: [mk.entry('j_other', 'From the backup', ['Words of the backup.'], T)] }, 'vot-bookmarks': [{ id: 'bk_o', hlKey: 'bible:psalms:24', label: 'Psalm 24', thought: '', created: T, updated: T }], 'vot-notes': {}, 'vot-links': [], 'vot-annotations': {}, 'vot-notebooks': { list: [] }, 'vot-journal-notebooks': { list: [] } });
  await b.data(a); await pick(a, file); await choose(a, MODE); await result(a); await k.sleep(300); await slow(a, 250, 'idb'); await k.press(a, 'Undo', { exact: true, after: 0 }); await k.sleep(300); let mark = await a.evaluate(() => localStorage.getItem('vot-restore-inflight')); await k.sleep(+(process.env.CUT || 900)); k.kill(dir); await k.sleep(600); await s.close().catch(() => {});
  if (process.env.MARK) { const t = await k.open({ version: V, dir }); await t.page.goto(t.base + 'manifest.json'); await t.page.evaluate((m) => localStorage.setItem('vot-restore-inflight', m), mark); await k.sleep(300); await t.close(); }
  s = await k.open({ version: V, dir }); a = s.page; await s.ctx.addInitScript((off) => { const D = Date; class E extends D { constructor(...x) { if (x.length) super(...x); else super(D.now() + off); } static now() { return D.now() + off; } } window.Date = E; }, H * 3600e3);
  const heard = []; await k.go(s); for (let i = 0; i < 12; i++) { const t = await say(a); if (t && !heard.includes(t)) heard.push(t); await k.sleep(250); }
  let l = await L.all(a); const c = cmp(before, flat(l)); k.log(V, MODE, 'Undo cut, opened', H, 'h later |', br(l), '| against the library before:', c.ok ? 'the same' : `${c.lost.length} records of his are not there, ${c.extra.length} of the backup are`, '| sheet', await sheet(a), '| says', JSON.stringify(heard), '| copies', JSON.stringify(await records(a)));
  await b.shot(a, 't7-' + V + '-' + H);
  if (process.env.CLOSE === 'scrim') { await a.mouse.click(195, 60); await k.sleep(900); k.log('   touched beside the sheet:', (await sheet(a)).slice(0, 40), '| copies', JSON.stringify(await records(a))); }
  if (process.env.CLOSE === 'back') { await a.goBack().catch(() => {}); await k.sleep(900); k.log('   Back:', (await sheet(a)).slice(0, 40), '| copies', JSON.stringify(await records(a))); }
  if (process.env.CLOSE) { await a.reload(); await k.up(a); await k.sleep(11000); l = await L.all(a); k.log('   home says', (await say(a)).slice(0, 120), '| loaded again:', br(l), '| sheet', (await sheet(a)).slice(0, 60)); await b.data(a); k.log('   Your data says:', (await k.text(a)).replace(/\s+/g, ' ').slice(0, 900)); }
  await done(s, dir); fs.rmSync(file, { force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
