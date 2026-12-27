// after an Undo the browser died in: what stands on the screen in the first 9 seconds, and after the sheet is answered. usage: b26.cjs <replace|add> <Undo|Keep> ; env V T W S E
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs'); const V = process.env.V || 'fix'; const [mode, then] = process.argv.slice(2);
const T = process.env.T || 'dark', W = +(process.env.W || 360), S = process.env.S; const tag = ['b26', mode, then, V, T, W, S || ''].join('-');
const said = (p) => p.evaluate(() => [...document.querySelectorAll('.vot-toast, .sh-banner')].map((e) => e.innerText.replace(/\n+/g, ' / ').trim()).filter(Boolean).join(' || '));
(async () => {
  const base = path.resolve('../files/prof-ben' + (V === 'new' ? '' : '-' + V)), dir = fs.mkdtempSync(path.resolve('../files/run-b26-')); fs.cpSync(base, dir, { recursive: true });
  let s = await k.open({ version: V, dir, theme: T, width: W, scale: S && +S }); let p = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak'));
  const nav = p.waitForNavigation({ timeout: 30000 }).catch(() => {});
  if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
  await nav; await k.up(p); await p.waitForFunction(() => /Backup (added|restored)/.test(document.body.innerText), null, { timeout: 25000 }); await k.sleep(8000);   // so that localStorage is on the disk
  await p.evaluate(() => { const I = window.IDBAdapter, J = window.JournalMediaStore; for (const [o, f] of [[I, 'put'], [J, 'delete']]) { const w = o[f]; o[f] = async function (...a) { await new Promise((r) => setTimeout(r, 40)); return w.apply(this, a); }; } });
  await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(900); await p.close().catch(() => {}); await s.close();   // the tab is closed in the middle
  s = await k.open({ version: V, dir, theme: T, width: W, scale: S && +S }); p = s.page; await k.go(s);
  for (const t of [1500, 3500, 4500]) { await k.sleep(t); k.log(tag, 'after', t, '| sheet:', (await k.text(p, '#merge-result-sheet') || '(none)').replace(/\n+/g, ' / ').slice(0, 200), '| said:', await said(p)); }
  await k.shot(p, tag + '-sheet');
  if (process.env.BESIDE) { await p.mouse.click(180, 60); await k.sleep(900); k.log('tapped beside | sheet:', await k.text(p, '#merge-result-sheet') || '(none)'); await p.reload(); await k.up(p); await k.sleep(2500); k.log('loaded again | sheet:', (await k.text(p, '#merge-result-sheet') || '(none)').replace(/\n+/g, ' / ').slice(0, 120)); }
  if (then === 'Undo') { const n = p.waitForNavigation({ timeout: 25000 }).catch(() => k.log('no reload')); await k.press(p, 'Undo', { exact: true, after: 0 }); if (process.env.SHOT) { await k.sleep(250); await k.shot(p, tag + '-busy'); } await n; await k.up(p); } else await k.press(p, 'Keep it as it is', { exact: true });
  await k.sleep(1500); k.log('after', then, '| sheet:', (await k.text(p, '#merge-result-sheet') || '(none)').replace(/\n+/g, ' / ').slice(0, 200), '| said:', await said(p)); await k.shot(p, tag + '-then');
  await k.sleep(6500); k.log('later | said:', await said(p));
  k.log('the library:', JSON.stringify(await p.evaluate(async () => { const j = await window.IDBAdapter.get('vot-journal', 'v'); const m = await window.JournalMediaStore.allIds(); return { journal: (j.list || []).length, media: m.length }; })));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', tag, e.message.slice(0, 500)); process.exit(1); });
