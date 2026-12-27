// one of the added photos will not be deleted (its record fails): what does Undo do, once, twice? env V
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, records } = require('./base.cjs');
const V = process.env.V || 'walk';
(async () => {
  const dir = profile('r12', V);
  const s = await k.open({ version: V, dir }); const p = s.page;
  await s.ctx.addInitScript(() => { const d = IDBObjectStore.prototype.delete; IDBObjectStore.prototype.delete = function (key) { if (this.name === 'media' && key === localStorage.getItem('__stuck')) throw new DOMException('stuck', 'UnknownError'); return d.call(this, key); }; });
  await k.go(s); await k.sleep(500); const before = await L.all(p);
  await A.yourData(p); await pick(p, DORA); await choose(p, 'replace'); await result(p); const l0 = await L.all(p);
  const added = Object.keys(l0.__media).filter((x) => !before.__media[x]); await p.evaluate((x) => localStorage.setItem('__stuck', x), added[Math.floor(added.length / 2)]); k.log(V, 'restored', br(l0), 'stuck photo', added[Math.floor(added.length / 2)]);
  for (let i = 1; i <= 2; i++) {
    const said = p.waitForFunction(() => [...document.querySelectorAll('.vot-toast')].map((x) => x.innerText).filter((x) => /Und|undo/.test(x)).join(' || '), null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => '');
    const nav = p.waitForNavigation({ timeout: 20000 }).then(() => 'reloaded').catch(() => 'no reload'); await k.press(p, 'Undo', { exact: true, after: 0, quiet: true });
    k.log('   Undo', i, 'said:', await said, '|', await nav); await k.up(p); await k.sleep(2500); const l = await L.all(p);
    k.log('   now', br(l), '| differs from before in', L.diff(before, l).join(', '), '| sheet', (await sheet(p)).slice(0, 130), JSON.stringify(await records(p)));
    if (!/Undo/.test(await sheet(p))) break;
  }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
