// Undo on a phone the restore has filled: restore, close, start again with the disk full (quota = what is used + ROOM bytes), Undo.
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs'); const V = process.env.V || 'new', mode = process.argv[2] || 'replace', room = +(process.env.ROOM || 0);
const br = (l) => { const b = JSON.parse(L.brief(l)); return `journal ${b.journal.length} notes ${b.notes} media ${b.media}`; };
(async () => {
  const dir = k.tmp('b5'); fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(500); const before = await L.all(p);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak'));
  if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
  await result(p); const used = await p.evaluate(() => navigator.storage.estimate().then((e) => e.usage)); k.log(V, mode, 'restored', br(await L.all(p)), 'used', used); await k.sleep(800); await s.close();
  s = await k.open({ version: V, dir }); p = s.page; await k.go(s); await k.sleep(2500); const c0 = await s.ctx.newCDPSession(p); const u2 = (await c0.send('Storage.getUsageAndQuota', { origin: s.base.replace(/\/$/, '') })).usage; k.log('used after a new start', u2); await s.close();
  s = await k.open({ version: V, dir }); p = s.page;
  const cdp = await s.ctx.newCDPSession(p); await cdp.send('Storage.overrideQuotaForOrigin', { origin: s.base.replace(/\/$/, ''), quotaSize: Math.max(1, u2 - 1e6 + room) });
  await k.go(s); await result(p); const q = await cdp.send('Storage.getUsageAndQuota', { origin: s.base.replace(/\/$/, '') }); k.log('quota', q.quota, 'usage', q.usage);
  // is the disk really full?
  k.log('a write of 300 KB:', await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('zz-full'); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onerror = () => ok('refused at open'); r.onsuccess = () => { const t = r.result.transaction('a', 'readwrite'); t.objectStore('a').put(new Uint8Array(300000), 'x'); t.oncomplete = () => ok('let in'); t.onabort = () => ok('refused ' + (t.error && t.error.name)); }; })));
  const usage = async () => (await cdp.send('Storage.getUsageAndQuota', { origin: s.base.replace(/\/$/, '') })).usage;
  for (let i = 1; i <= +(process.env.TRIES || 3); i++) {
    const nav = p.waitForNavigation({ timeout: 9000 }).then(() => 'reloaded').catch(() => 'no reload'); const t0 = Date.now(); await k.press(p, 'Undo', { exact: true, after: 0 });
    const said = p.waitForFunction(() => { const e = [...document.querySelectorAll('.vot-toast')].map((x) => x.innerText).join(' || '); return e; }, null, { timeout: 8000 }).then((h) => h.jsonValue()).catch(() => '');
    k.log('Undo', i + ':', await nav, Date.now() - t0 + ' ms', '| said:', await said); await k.up(p); await k.sleep(i === 1 ? 1500 : 1000);
    const l = await L.all(p); const sh = (await k.text(p, '#merge-result-sheet') || '(none)').replace(/\n+/g, ' / ').slice(0, 60);
    k.log('  now', br(l), '| usage', await usage(), '| differs from before in:', L.diff(before, l).length, 'parts', '| sheet:', sh, '| toast:', await p.evaluate(() => [...document.querySelectorAll('.vot-toast')].map((e) => e.innerText).join(' || ')));
    if (sh === '(none)') break;
  }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', V, mode, e.message.slice(0, 600)); process.exit(1); });
