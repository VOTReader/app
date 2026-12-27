// how long after "Done" is the copy gone? usage: b19.cjs <version> [ms waited before Done]
const k = require('./kit.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick } = require('./b2.cjs'); const [V, wait] = process.argv.slice(2);
(async () => {
  const dir = k.tmp('b19'); const open = () => k.open({ version: V, dir });
  fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  const s = await open(), p = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak'));
  await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400);
  const nav = p.waitForNavigation({ timeout: 40000 }); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); await nav; await k.up(p);
  await p.waitForSelector('#merge-result-sheet', { timeout: 15000 }); await k.sleep(+(wait || 0));
  const out = await p.evaluate(async () => {
    const heads = () => new Promise((ok) => { const r = indexedDB.open('vot-merge-undo'); r.onsuccess = () => { const db = r.result; const q = db.transaction('records' in {} ? 'records' : db.objectStoreNames[0]).objectStore(db.objectStoreNames[0]).getAllKeys(); q.onsuccess = () => { db.close(); ok(q.result.length); }; }; r.onerror = () => ok(-1); });
    const lk = async () => { const q = await navigator.locks.query(); return q.held.map((x) => x.name).filter((x) => /backup|import|media/.test(x)).join('+') + (q.pending.length ? ' waiting ' + q.pending.map((x) => x.name).join('+') : ''); };
    const t = performance.now(), log = [['before', await heads(), await lk()]];
    [...document.querySelectorAll('#merge-result-sheet button')].find((b) => b.textContent.trim() === 'Done').click();
    const t0 = performance.now(); let last = '';
    while (performance.now() - t0 < 12000) { const n = await heads(), l = await lk(); const x = n + ' ' + l; if (x !== last) { log.push([Math.round(performance.now() - t0), n, l]); last = x; } if (n === 0) break; await new Promise((r) => setTimeout(r, 5)); }
    return { boot: Math.round(t), log };
  });
  k.log('b19', V, wait || 0, JSON.stringify(out)); await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 700)); process.exit(1); });
