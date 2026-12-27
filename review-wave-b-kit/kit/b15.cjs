// write, Done, at once add a backup (which reloads the page), then delete the written entry, start again: does it come back? env V E ; arg: pauseMs after Done
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs'); const V = process.env.V || 'new', E = process.env.E || 'chromium';
const mine = (l) => ((l['vot-journal'] || {}).list || []).filter((e) => /written/.test(e.title || '')).map((e) => e.id + ' ' + e.title + ': ' + e.blocks.map((b) => (b.text || b.type).slice(0, 40)).join(' / '));
const draft = (p) => p.evaluate(() => { const d = JSON.parse(localStorage.getItem('vot-journal-draft') || 'null'); return d ? Object.entries(d.drafts || {}).map(([id, x]) => id + ' durable=' + x.durable + ' was=' + (x.was == null ? x.was : 'yes') + ' text=' + JSON.stringify((x.blocks || []).map((b) => (b.text || '').length))).join(' ; ') || '{}' : 'none'; });
(async () => {
  const dir = k.tmp('b15'); const s = await k.open({ engine: E, version: V, dir }); const p = s.page; const tag = [V, E].join(' '); await k.go(s);
  await L.make(p, 'ben'); await p.reload(); await k.up(p); await k.press(p, 'Yours', { quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.press(p, /^New entry/, { quiet: true }); await k.sleep(700);
  await p.locator('[aria-label="Entry title"]').first().fill('written title'); await A.area(p, 0).focus(); await p.keyboard.type('written ' + Array.from({ length: 30 }, (_, i) => 'w' + i).join(' '), { delay: 25 });
  await k.press(p, 'Done', { exact: true, quiet: true, after: 0 }); await k.press(p, /^Back to Journal/, { quiet: true, optional: true, ms: 3000 }); await k.sleep(+(process.argv[2] || 0)); k.log(tag, 'after Done   draft:', await draft(p));
  await A.yourData(p); k.log(tag, 'Your data    draft:', await draft(p)); await pick(p, path.resolve('../files/old-anna.votbak')); await k.press(p, /^Add what is missing/, { quiet: true }); await result(p); k.log(tag, 'added        draft:', await draft(p), '|', mine(await L.all(p)));
  await k.press(p, 'Done', { exact: true, quiet: true }); await k.sleep(400); await k.press(p, 'Back to Settings', { quiet: true, optional: true, ms: 1500 }); 
  for (let i = 0; i < 4 && !(await k.names(p)).includes('Yours'); i++) await k.press(p, /^(Back|‹)/, { quiet: true, optional: true, ms: 1500 });
  await k.press(p, 'Yours', { quiet: true }); await k.press(p, /^Journal/, { quiet: true, optional: true, ms: 1500 }); await k.sleep(500); k.log(tag, 'in the list  draft:', await draft(p));
  await k.press(p, /^Entry options: written/, { quiet: true }); for (const b of [/^Delete entry/, 'Continue', 'Continue', 'Delete entry']) { await k.press(p, b, { quiet: true, ...(typeof b === 'string' ? { exact: true } : {}), optional: true, ms: 2500 }); await k.sleep(350); }
  await k.sleep(1500); k.log(tag, 'deleted      draft:', await draft(p), '|', mine(await L.all(p)));
  for (let i = 0; i < 2; i++) { await p.reload(); await k.up(p); await k.sleep(2000); k.log(tag, 'start ' + (i + 1) + '      draft:', await draft(p), '|', mine(await L.all(p))); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
