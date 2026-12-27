// how soon does Chrome let a write in again after blobs are deleted on a full disk?
const k = require('./kit.cjs'), fs = require('fs'), http = require('http');
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<p>x'); }).listen(0, '127.0.0.1'); await new Promise((r) => srv.once('listening', r)); const base = 'http://127.0.0.1:' + srv.address().port;
  for (const [n, kb] of [JSON.parse(process.argv[2])]) { const T = Date.now(); const say = (x) => k.log(Date.now() - T, x);
    const dir = k.tmp('t5'); let s = await k.open({ dir, seed: false }); await s.page.goto(base);
    await s.page.evaluate(async ({ n, kb }) => { const db = await new Promise((ok) => { const r = indexedDB.open('m'); r.onupgradeneeded = () => { r.result.createObjectStore('b'); }; r.onsuccess = () => ok(r.result); }); const db2 = await new Promise((ok) => { const r = indexedDB.open('v'); r.onupgradeneeded = () => { r.result.createObjectStore('a'); }; r.onsuccess = () => ok(r.result); }); db2.close();
      for (let i = 0; i < n; i++) { const u = new Uint8Array(kb * 1024); for (let j = 0; j < u.length; j += 65536) crypto.getRandomValues(u.subarray(j, j + 65536)); await new Promise((ok) => { const t = db.transaction('b', 'readwrite'); t.objectStore('b').put({ blob: new Blob([u]) }, i); t.oncomplete = ok; }); } }, { n, kb });
    say('made'); await k.sleep(1500); await s.close(); say('closed');
    s = await k.open({ dir, seed: false }); let c = await s.ctx.newCDPSession(s.page); await s.page.goto(base); await k.sleep(800); const u = (await c.send('Storage.getUsageAndQuota', { origin: base })).usage; await s.close();
    s = await k.open({ dir, seed: false }); c = await s.ctx.newCDPSession(s.page); await c.send('Storage.overrideQuotaForOrigin', { origin: base, quotaSize: u - 1e6 }); await s.page.goto(base); say('open again, used ' + u);
    k.log(n + ' blobs of ' + kb + ' KB, used', u, await s.page.evaluate(async (n) => {
      const open = (d) => new Promise((ok) => { const r = indexedDB.open(d); r.onsuccess = () => ok(r.result); r.onerror = () => ok('open refused ' + r.error); }); const db = await open('m'), v = await open('v');
      const put = () => new Promise((ok) => { const t = v.transaction('a', 'readwrite'); const q = t.objectStore('a').put('x'.repeat(100000), 'k'); t.oncomplete = () => ok('in'); t.onabort = () => ok(String((t.error || q.error || {}).name)); });
      const first = await put(); const t0 = performance.now();
      for (let i = 0; i < n; i++) await new Promise((ok) => { const t = db.transaction('b', 'readwrite'); t.objectStore('b').delete(i); t.oncomplete = ok; if (t.commit) t.commit(); });
      const t1 = performance.now(); const seen = []; for (let i = 0; i < 200; i++) { const r = await put(); if (r === 'in') { seen.push('let in after ' + Math.round(performance.now() - t1) + ' ms, try ' + (i + 1)); break; } await new Promise((r2) => setTimeout(r2, 50)); }
      return JSON.stringify({ before: first, deleting: Math.round(t1 - t0) + ' ms', then: seen });
    }, n));
    await s.close(); fs.rmSync(dir, { recursive: true, force: true });
  }
  srv.close();
})();
