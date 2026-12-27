// at which moments after a start is a restore refused because the app tidies up? usage: c25.cjs <EARLY 0|1> <ms after A's start> ...
const { k, L, A, pick, DORA, br, say, choose, profile, fs, slow } = require('./base.cjs');
const [early, ...at] = process.argv.slice(2); const V = process.env.V || 'fix';
(async () => {
  for (const t of at) {
    const dir = profile('c25', V); const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(300);
    if (early === '1') { const b = await s.ctx.newPage(); await k.go(s, '', b); await a.bringToFront(); }
    await A.yourData(a); await pick(a, DORA);
    await a.evaluate(() => { window.__log = { push: (x) => sessionStorage.setItem('c25', (sessionStorage.getItem('c25') || '') + ' | ' + x), includes: (x) => (sessionStorage.getItem('c25') || '').includes(x) }; const q = navigator.locks.request.bind(navigator.locks); navigator.locks.request = function (n, o, f) { const w = Math.round(performance.now()); const cb = typeof o === 'function' ? o : f; const opts = typeof o === 'function' ? {} : o; if (n !== 'votreader-backup-import') return typeof o === 'function' ? q(n, o) : q(n, o, f); return q(n, opts, async (l) => { window.__log.push(w + (l ? ' had' : ' REFUSED')); return cb(l); }); };
      new MutationObserver(() => { for (const x of document.querySelectorAll('[class*=toast]')) { const w = (x.innerText || '').trim(); if (w && !window.__log.includes('SAYS ' + w)) window.__log.push('SAYS ' + w); } }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
    if (process.env.SLOW) await slow(a, +process.env.SLOW);
    await a.evaluate((t) => new Promise((r) => { const go = () => (performance.now() >= t ? r() : setTimeout(go, 5)); go(); }), +t);
    const now = await a.evaluate(() => Math.round(performance.now())); await choose(a, 'add'); await k.sleep(2500);
    k.log('EARLY', early, 'pressed at', now, '|', (await a.evaluate(() => sessionStorage.getItem('c25') || 'nothing')).slice(0, 400).replace(/\n/g, ' '));
    await s.close(); fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error('FAILED', e.message.slice(0, 400)); process.exit(1); });
