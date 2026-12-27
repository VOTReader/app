// late.cjs <restore|undo> [hours] : a Replace (or its Undo) is killed in the middle; the app is opened again <hours> later (default 25). What is said, and is there a way back? env V E
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick } = require('./b2.cjs'); const V = process.env.V || 'fix'; const what = process.argv[2] || 'undo', H = +(process.argv[3] || 25);
const said = (p) => p.evaluate(() => [...document.querySelectorAll('.vot-toast, .sh-banner')].map((e) => e.innerText.replace(/\n+/g, ' / ').trim()).filter(Boolean).join(' || '));
const lib = (p) => p.evaluate(async () => { const g = (n) => window.IDBAdapter.get(n, 'v'); const j = await g('vot-journal'), n = await g('vot-notes'), b = await g('vot-bookmarks'), h = await g('vot-annotations'); return 'journal ' + ((j && j.list) || []).length + ' notes ' + Object.keys(n || {}).length + ' bookmarks ' + (b || []).length + ' hl ' + JSON.stringify(h || {}).length + ' media ' + (await window.JournalMediaStore.allIds()).length; });
const slow = (p, ms) => p.evaluate((ms) => { const I = window.IDBAdapter, J = window.JournalMediaStore; for (const [o, f] of [[I, 'put'], [J, 'delete'], [J, 'put']]) { const w = o[f]; if (w) o[f] = async function (...a) { await new Promise((r) => setTimeout(r, ms)); return w.apply(this, a); }; } }, ms);
(async () => {
  const base = path.resolve('../files/prof-ben' + (V === 'new' ? '' : '-' + V)), dir = fs.mkdtempSync(path.resolve('../files/run-late-')); fs.cpSync(base, dir, { recursive: true });
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(600); const before = await lib(p);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak'));
  if (what === 'restore') await slow(p, 60);
  const nav = p.waitForNavigation({ timeout: 30000 }).catch(() => {});
  await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true });
  if (what === 'restore') { await k.sleep(2300); await p.close().catch(() => {}); await s.close(); }
  else { await nav; await k.up(p); await p.waitForFunction(() => /Backup restored/.test(document.body.innerText), null, { timeout: 25000 }); await k.sleep(8000); k.log('   landed:', await lib(p), '| marker', await p.evaluate(() => localStorage.getItem('vot-restore-inflight')), '| sheet', (await k.text(p, '#merge-result-sheet') || '(none)').slice(0, 20)); await slow(p, 40); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+(process.env.CUT || 900)); k.log('   cut at:', await lib(p).catch((e) => e.message.slice(0, 60)), '| marker', await p.evaluate(() => localStorage.getItem('vot-restore-inflight')).catch(() => '?')); await p.close().catch(() => {}); await s.close(); }
  s = await k.open({ version: V, dir }); await s.ctx.addInitScript((ms) => { const N = Date.now.bind(Date), D = Date; window.Date = new Proxy(D, { construct: (t, a) => (a.length ? new t(...a) : new t(N() + ms)), get: (t, q) => (q === 'now' ? () => N() + ms : typeof t[q] === 'function' ? t[q].bind(t) : t[q]) }); }, H * 3600e3);
  p = s.page; await k.go(s); await k.sleep(6500);
  k.log(V, what, H + ' h later | sheet:', (await k.text(p, '#merge-result-sheet') || '(none)').replace(/\n+/g, ' / ').slice(0, 170), '| said:', (await said(p)).slice(0, 170) || '(nothing)'); k.log('   before the restore:', before, '| now:', await lib(p));
  if (await p.getByRole('button', { name: 'Undo', exact: true }).count()) { const n = p.waitForNavigation({ timeout: 25000 }).catch(() => k.log('no reload')); await k.press(p, 'Undo', { exact: true, after: 0 }); await n; await k.up(p); await k.sleep(1500); k.log('   after Undo:', await lib(p), '| said:', (await said(p)).slice(0, 80)); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
