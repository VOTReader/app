// M1: the browser dies right after a restore landed. usage: b18.cjs <version> <add|replace> <ms after the landing toast> <Undo|Done> ; env AFTER=<ms>: killed again that long after the Undo's (or Done's) end
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick } = require('./b2.cjs');
const [V, mode, ms, close] = process.argv.slice(2); const tag = ['b18', V, mode, ms, close, process.env.AFTER || ''].join('-');
const sheet = async (p) => (await k.text(p, '#merge-result-sheet') || '(no sheet)').replace(/\n+/g, ' / ').slice(0, 900);
const notes = (p) => p.evaluate(() => ['vot-merge-result', 'vot-restore-inflight', 'vot-merge-undone'].map((n) => n.slice(4) + '=' + (localStorage.getItem(n) || '').slice(0, 60)).join(' | '));
(async () => {
  const dir = k.tmp('b18'); const open = () => k.open({ version: V, dir });
  fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  let s = await open(), p = s.page; await k.go(s); await k.sleep(600);
  const before = await L.all(p);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak'));
  if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
  await p.waitForFunction(() => /Reloading/.test(document.body.innerText), null, { timeout: 25000 }); await k.sleep(+ms);
  k.kill(dir); await k.sleep(500); await s.close().catch(() => {});
  s = await open(); p = s.page; await k.go(s); await k.sleep(2500);
  const landed = await L.all(p);
  k.log(tag, '| landed whole:', L.diff(before, landed).length > 3, '|', await notes(p)); k.log('  next start:', await sheet(p));
  await k.shot(p, tag);
  if (/Undo/.test(await sheet(p)) && close === 'Undo') {
    const nav = p.waitForNavigation({ timeout: 25000 }).catch(() => k.log('no reload')); await k.press(p, 'Undo', { exact: true }); await nav;
    if (process.env.AFTER) { await k.sleep(+process.env.AFTER); k.kill(dir); await k.sleep(500); await s.close().catch(() => {}); s = await open(); p = s.page; await k.go(s); await k.sleep(2500); k.log('  killed', process.env.AFTER, 'ms after the Undo, next start:', await notes(p), '|', await sheet(p)); }
    else { await k.up(p); await k.sleep(1800); }
    k.log('  after Undo, not as before:', L.diff(before, await L.all(p)).join(' ') || 'nothing', '|', await sheet(p));
  } else if (/Done/.test(await sheet(p))) {
    const recs = () => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('vot-merge-undo'); r.onsuccess = () => { const db = r.result; const q = db.transaction(db.objectStoreNames[0]).objectStore(db.objectStoreNames[0]).getAllKeys(); q.onsuccess = () => { db.close(); ok(q.result.length); }; }; r.onerror = () => ok(-1); }));
    const n0 = await recs(); await k.press(p, 'Done', { exact: true, after: 0 }); const t0 = Date.now(); const seen = []; for (let i = 0; i < 12; i++) { seen.push([Date.now() - t0, await recs()]); await k.sleep(60); }
    k.log('  keys of the copy:', n0, JSON.stringify(seen), '| sheet:', (await sheet(p)).slice(0, 30));
    if (process.env.AFTER) { await k.sleep(+process.env.AFTER); k.kill(dir); await k.sleep(500); await s.close().catch(() => {}); s = await open(); p = s.page; await k.go(s); await k.sleep(2500); k.log('  killed', process.env.AFTER, 'ms after Done, next start:', await sheet(p)); }
  }
  for (const i of [1, 2]) { await p.reload(); await k.up(p); await k.sleep(1800); k.log('  start', i, 'after that:', await sheet(p)); }
  if (s.errors.length) k.log('errors', [...new Set(s.errors)].slice(0, 4));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', tag, e.message.slice(0, 700)); process.exit(1); });
