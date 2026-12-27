// a second tab that STARTS while the first one restores (or undoes). usage: b9.cjs <add|replace> <restore|undo> <ms after the tap> ; env V, SLOW (ms per write), WRITE=1: tab B writes an entry at once
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs');
const [mode, during, ms] = process.argv.slice(2); const V = process.env.V || 'new';
const missing = (lib) => { let m = 0; for (const e of ((lib['vot-journal'] || {}).list || [])) for (const b of e.blocks) if ((b.type === 'image' || b.type === 'audio') && !lib.__media[b.mediaId]) m++; return m; };
const br = (l) => { const b = JSON.parse(L.brief(l)); return `journal ${b.journal.length} (ben ${b.journal.filter((x) => /ben/.test(x)).length}, dora ${b.journal.filter((x) => /dora/.test(x)).length}, others ${b.journal.filter((x) => !/ben|dora/.test(x)).length}) notes ${b.notes.length} hl ${b.hl} bkm ${b.bkm.length} media ${b.media} without photo ${missing(l)}`; };
const sheet = async (p) => (await k.text(p, '#merge-result-sheet') || await k.text(p, '.merge-result') || '(no sheet)').replace(/\n+/g, ' / ').slice(0, 900);
const say = async (p) => p.evaluate(() => [...document.querySelectorAll('.vot-toast, .sh-banner, [role=alert], [role=status]')].map((e) => e.innerText.trim()).filter(Boolean).join(' || ').slice(0, 300));
const slow = (p) => p.evaluate((ms) => { const w = (o, f) => { const was = o[f]; if (typeof was === 'function') o[f] = async function (...a) { await new Promise((r) => setTimeout(r, ms)); return was.apply(this, a); }; }; w(window.JournalMediaStore, 'delete'); w(window.JournalMediaStore, 'stageImportRecord'); w(window.JournalMediaStore, 'commitImportReplace'); w(window.JournalMediaStore, 'commitImportMerge'); w(window.IDBAdapter, 'put'); w(window.IDBAdapter, 'delete'); }, +(process.env.SLOW || 60));
async function choose(p, m) { if (m === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); } }
(async () => {
  const E = process.env.E, dir = k.tmp('b9'); if (E !== 'webkit') fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s); await k.sleep(600);
  if (E === 'webkit') { await L.make(a, 'ben'); await a.reload(); await k.up(a); await k.sleep(600); }
  const before = await L.all(a); k.log('BEFORE', br(before));
  await A.yourData(a); await pick(a, path.resolve('../files/old-dora.votbak'));
  let t0;
  if (during === 'restore') { await slow(a); t0 = Date.now(); await choose(a, mode); await k.sleep(+ms); }
  else { await choose(a, mode); await result(a); k.log('restored:', br(await L.all(a))); await slow(a); t0 = Date.now(); await k.press(a, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms); }
  const b = await s.ctx.newPage(); const errs = []; b.on('pageerror', (e) => errs.push(e.message)); await k.go(s, '', b); k.log('B is up', Date.now() - t0, 'ms after the tap; disk', br(await L.all(b)));
  k.log('  B says:', await say(b), '| sheet:', await sheet(b), '| names', (await k.names(b)).slice(0, 5).join(' | '));
  if (process.env.WRITE) { await k.press(b, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(b, /^Journal/, { optional: true, ms: 1500, quiet: true }); await k.press(b, /^New entry/, { quiet: true }); await k.sleep(300); await A.area(b, 0).focus(); await b.keyboard.type('WORDS FROM TAB B', { delay: 15 }); k.log('  B typed at', Date.now() - t0, 'ms', '| B says:', await say(b)); }
  if (during === 'restore') { await result(a).catch((e) => k.log('A no result', e.message.slice(0, 80))); k.log('A done after', Date.now() - t0, 'ms:', br(await L.all(a)), '| sheet', await sheet(a)); }
  else { await a.waitForFunction(() => /Undone|Undo didn/.test(document.body.innerText), null, { timeout: 40000 }).catch(() => k.log('A never said Undone')); k.log('A undone after', Date.now() - t0, 'ms:', br(await L.all(a)), '| said', await say(a)); }
  await k.sleep(2500); k.log('  B says now:', await say(b), '| sheet:', await sheet(b)); await k.shot(b, 'b9-' + [mode, during, ms, V].join('-') + '-b');
  if (process.env.WRITE) k.log('  B shows', JSON.stringify(await A.vals(b)));
  await b.reload(); await k.up(b); await k.sleep(2500); const l = await L.all(b); k.log('B loaded again:', br(l), '| words of B there:', JSON.stringify(l['vot-journal']).split('WORDS FROM TAB B').length - 1, '| sheet:', await sheet(b), '| says', await say(b));
  if (during === 'undo') k.log('  differs from before in:', L.diff(before, l).join(', ') || 'nothing');
  else if (/Undo/.test(await sheet(a))) { const nav = a.waitForNavigation({ timeout: 40000 }).catch(() => k.log('no reload')); await k.press(a, 'Undo', { exact: true }); await nav; await k.up(a); await k.sleep(1500); const u = await L.all(a); k.log('A UNDONE', br(u), '| differs from before in:', L.diff(before, u).join(', ') || 'nothing', '| words of B there:', JSON.stringify(u['vot-journal']).split('WORDS FROM TAB B').length - 1); }
  const er = [...new Set(s.errors.concat(errs))].slice(0, 4); if (er.length) k.log('errors', er);
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
