// one tab only: write in the editor, Done, and at once: replace | add | wipe ; twice (the same backup added twice) ; empty (restore on an empty phone, Undo, starts). env V E
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), sd = require('./seed.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs'); const V = process.env.V || 'new', E = process.env.E || 'chromium';
const j = (l) => ((l['vot-journal'] || {}).list || []); const mine = (l) => j(l).filter((e) => /written/.test(e.title || '') || e.blocks.some((b) => /written/.test(b.text || ''))).map((e) => e.title + ': ' + e.blocks.map((b) => (b.text || b.type).slice(0, 90)).join(' / '));
const line = (l) => { const b = JSON.parse(L.brief(l)); return `journal ${b.journal.length} notes ${b.notes} hl ${b.hl} bkm ${b.bkm} links ${b.links} nb ${b.nb} jnb ${b.jnb} plans ${b.plans} media ${b.media} | mine: ${JSON.stringify(mine(l))}`; };
const undo = async (p) => { const nav = p.waitForNavigation({ timeout: 25000 }).catch(() => k.log('no reload')); await k.press(p, 'Undo', { exact: true }); await nav; await k.up(p); await k.sleep(1500); };
(async () => { for (const what of process.argv.slice(2)) {
  const dir = k.tmp('b14'); const s = await k.open({ engine: E, version: V, dir }); const p = s.page; const tag = [what, V, E].join(' '); await k.go(s);
  if (what === 'empty') {
    await A.yourData(p); await pick(p, path.resolve('../files/old-anna.votbak')); await k.press(p, /^(Restore|Add what is missing)$/, { quiet: true }); await result(p); k.log(tag, 'RESTORED', line(await L.all(p))); await undo(p); k.log(tag, 'UNDONE  ', line(await L.all(p)));
    for (let i = 0; i < 3; i++) { await p.goto('about:blank'); await k.sleep(300); await p.goto(s.base); await k.up(p); await k.sleep(2500); k.log(tag, 'start ' + (i + 1) + ' ', line(await L.all(p))); }
    k.log(tag, 'page says:', (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, ' / ').slice(0, 200)); await s.close(); fs.rmSync(dir, { recursive: true, force: true }); continue;
  }
  if (what === 'twice') {
    await L.make(p, 'ben'); await p.reload(); await k.up(p); let was = null;
    for (let i = 1; i <= 3; i++) { await A.yourData(p); await pick(p, path.resolve('../files/old-anna.votbak')); await k.press(p, /^Add what is missing/, { quiet: true, optional: true, ms: 4000 }); await k.sleep(400); const ok = await result(p).then(() => true).catch(() => false); const l = await L.all(p); k.log(tag, 'added ' + i, line(l)); k.log('   says:', ((await k.text(p, '#merge-result-sheet')) || (await p.evaluate(() => [...document.querySelectorAll('[role=dialog], .vot-toast')].map((e) => e.innerText).join(' || ')))).replace(/\n+/g, ' / ').slice(0, 260)); if (was) k.log('   differs from the last time in:', L.diff(was, l).join(', ') || 'nothing'); was = l; if (ok) { await k.press(p, 'Done', { exact: true, quiet: true, optional: true, ms: 2000 }); await k.sleep(500); } else { await k.press(p, /^(Close|Cancel|Done|OK)/, { quiet: true, optional: true, ms: 2000 }); } await p.reload(); await k.up(p); await k.sleep(700); }
    const l = await L.all(p); const cards = j(l).filter((e) => /anna|ben/.test(e.id)).map((e) => e.id + ': ' + e.blocks.filter((b) => /bookmark|note-card/.test(b.type)).map((b) => (b.bookmarkId || b.noteGroupId)).join(',')); k.log('   cards point at', cards.join(' | ')); await s.close(); fs.rmSync(dir, { recursive: true, force: true }); continue;
  }
  await L.make(p, 'ben'); await p.reload(); await k.up(p); await k.press(p, 'Yours', { quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.press(p, /^New entry/, { quiet: true }); await k.sleep(700);
  await p.locator('[aria-label="Entry title"]').first().fill('written title'); await A.area(p, 0).focus(); await p.keyboard.type('written ' + Array.from({ length: 30 }, (_, i) => 'w' + i).join(' '), { delay: 25 });
  await k.press(p, 'Done', { exact: true, quiet: true, after: 0 }); 
  await k.press(p, /^Back to Journal/, { quiet: true, optional: true, ms: 3000 }); 
  if (what === 'wipe') { await A.deleteAll(p); }
  else { await A.yourData(p); await pick(p, path.resolve('../files/old-anna.votbak')); if (what === 'add') await k.press(p, /^Add what is missing/, { quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { quiet: true }); } await result(p); }
  k.log(tag, 'AFTER   ', line(await L.all(p)), '| draft', await p.evaluate(() => (localStorage.getItem('vot-journal-draft') || '').slice(0, 120)));
  if (what !== 'wipe') { await p.reload(); await k.up(p); await k.sleep(1500); k.log(tag, 'RELOAD  ', line(await L.all(p))); await undo(p); k.log(tag, 'UNDONE  ', line(await L.all(p))); }
  for (let i = 0; i < 2; i++) { await p.reload(); await k.up(p); await k.sleep(2000); } k.log(tag, 'STARTS  ', line(await L.all(p)));
  if (s.errors.length) k.log('errors', [...new Set(s.errors)].filter((e) => !/module script/.test(e)).slice(0, 3)); await s.close(); fs.rmSync(dir, { recursive: true, force: true });
} })().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
