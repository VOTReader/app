// when does localStorage reach the disk? usage: ls1.cjs <version> <prof|fresh> [seconds]
const k = require('./kit.cjs'), fs = require('fs'), path = require('path'); const [V, how, secs] = process.argv.slice(2);
(async () => {
  const dir = k.tmp('ls1'); if (how === 'prof') fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  const L0 = path.join(dir, 'Default/Local Storage/leveldb'); const ls = () => fs.existsSync(L0) ? fs.readdirSync(L0).map((f) => f + ':' + fs.statSync(path.join(L0, f)).size).join(' ') : 'none';
  const txt = () => fs.existsSync(L0) ? fs.readdirSync(L0).filter((f) => /\.(log|ldb)$/.test(f)).map((f) => fs.readFileSync(path.join(L0, f)).toString('latin1')).join('') : '';
  k.log('ls1', V, how, 'at first:', ls());
  const s = await k.open({ version: V, dir }), p = s.page; 
  await p.addInitScript(() => { window.__n = {}; const w = Storage.prototype.setItem; Storage.prototype.setItem = function (a, b) { if (this === localStorage) window.__n[a] = (window.__n[a] || 0) + 1; return w.call(this, a, b); }; });
  await k.go(s); await k.sleep(1500);
  const t0 = Date.now(); let last = ''; const seen = {};
  for (let i = 0; Date.now() - t0 < 1000 * (secs || 25); i++) {
    if (i % 4 === 0) await p.evaluate((i) => localStorage.setItem('probe-' + i, 'x'), i);
    await k.sleep(250); const T = txt(); for (let j = 0; j <= i; j += 4) if (!seen[j] && T.includes('probe-' + j)) { seen[j] = 1; k.log('   probe', j, 'written at', (j / 4 * 1000 / 1000).toFixed(1), 's, on the disk at', ((Date.now() - t0) / 1000).toFixed(1), 's'); }
  }
  k.log('   writes by key:', JSON.stringify(await p.evaluate(() => window.__n)).slice(0, 600)); k.log('   at last:', ls());
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 700)); process.exit(1); });
