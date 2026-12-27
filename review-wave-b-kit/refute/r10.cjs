// what is written in a HELD tab and closed with Done: is it there after the reload? B is opened before (EARLY=1) or in the middle of A's restore.
// usage: r10.cjs <mode> <ms when B opens> ; env V SLOW EARLY END=done|back|none
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, has, records } = require('./base.cjs');
const [mode, ms] = process.argv.slice(2); const V = process.env.V || 'walk', W = 'WORDS FROM TAB B', END = process.env.END || 'done';
const drafts = (p) => p.evaluate(() => { const d = localStorage.getItem('vot-journal-draft'); if (!d) return 'none'; const j = JSON.parse(d); return JSON.stringify(Object.entries(j.drafts || {}).map(([id, x]) => [id, (x.blocks || []).map((b) => b.text || '').join('/').slice(0, 30), 'durable ' + !!x.durable])); });
(async () => {
  const dir = profile('r10', V);
  const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600);
  let b; if (process.env.EARLY) { b = await s.ctx.newPage(); await k.go(s, '', b); await a.bringToFront(); }
  await A.yourData(a); await pick(a, DORA); await slow(a, +(process.env.SLOW || 250)); const t0 = Date.now(); await choose(a, mode); await k.sleep(+ms);
  if (!b) { b = await s.ctx.newPage(); await k.go(s, '', b); } else await b.bringToFront();
  k.log(V, mode, process.env.EARLY ? 'B open before' : 'B opened in the middle', '| at', Date.now() - t0, 'B says:', (await say(b)).slice(0, 44));
  await k.press(b, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(b, /^Journal/, { optional: true, ms: 1500, quiet: true }); await k.press(b, /^New entry/, { quiet: true }); await k.sleep(300);
  await A.area(b, 0).focus(); await b.keyboard.type(W, { delay: 15 }); await k.sleep(2300); k.log('   typed; on disk', has(await L.all(b), W), 'draft', await drafts(b));
  if (END !== 'none') { await k.press(b, END === 'done' ? 'Done' : /^Back/, { quiet: true }); await k.sleep(900); }
  k.log('   after', END, 'draft', await drafts(b), '| B says:', (await say(b)).slice(0, 200).replace(/\n/g, ' '), '| A still at it:', !/Backup (added|restored)/.test(await k.text(a)));
  k.log('   A shows', (await say(a)).slice(0,200), '|', (await k.text(a)).replace(/\s+/g,' ').slice(0,160)); await result(a).catch((e) => k.log('A no result', e.message.slice(0, 80))); k.log('   A done at', Date.now() - t0, br(await L.all(a)));
  await k.sleep(1000); await b.bringToFront(); k.log('   before the reload: draft', await drafts(b)); await b.reload(); await k.up(b); k.log('   just after it: draft', await drafts(b)); await k.sleep(2500); const l = await L.all(b);
  k.log('   B loaded again:', br(l), '| WORDS OF B THERE:', has(l, W), '| draft', await drafts(b));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
