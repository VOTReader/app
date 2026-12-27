const k = require('./kit.cjs');
(async () => {
  for (const when of ['before', 'after']) {
    const dir = k.tmp('t4'); let s = await k.open({ dir }); const p = s.page; const o = 'http://127.0.0.1:8101';
    const cdp = await s.ctx.newCDPSession(p);
    if (when === 'before') k.log(JSON.stringify(await cdp.send('Storage.overrideQuotaForOrigin', { origin: o, quotaSize: 5e6 })));
    await k.go(s); if (when === 'after') await cdp.send('Storage.overrideQuotaForOrigin', { origin: o, quotaSize: 5e6 });
    k.log(when, JSON.stringify(await p.evaluate(() => navigator.storage.estimate())), JSON.stringify(await cdp.send('Storage.getUsageAndQuota', { origin: o })).slice(0, 200), await s.browser?.version?.());
    k.log('300 KB x 30:', await p.evaluate(async () => { let n = 0; const db = await new Promise((ok) => { const r = indexedDB.open('zz'); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onsuccess = () => ok(r.result); }); for (let i = 0; i < 30; i++) { const e = await new Promise((ok) => { const t = db.transaction('a', 'readwrite'); t.objectStore('a').put(crypto.getRandomValues(new Uint8Array(60000)).slice().buffer, i); t.oncomplete = () => ok(''); t.onabort = () => ok(String(t.error && t.error.name)); }); if (e) return n + ' in, then ' + e; n++; } return n + ' in'; }));
    await s.close(); require('fs').rmSync(dir, { recursive: true, force: true });
  }
})();
