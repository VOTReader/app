// prep: a big backup made by the old version (40 photos), and a phone profile with a library of its own (new version)
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs');
const what = process.argv[2], ver = process.argv[3];
(async () => {
  const big = what === 'big'; const dir = '../files/prof-' + (big ? 'dora' : 'ben') + (ver ? '-' + ver : ''); fs.rmSync(dir, { recursive: true, force: true });
  const full = require('path').resolve(dir);
  const s = await k.open({ version: ver || (big ? 'old' : 'new'), dir: full }); const p = s.page; await k.go(s);
  await L.make(p, big ? 'dora' : 'ben');
  await p.evaluate(async ({ n, who }) => {
    const W = window, H = W.JournalHelpers, ids = [];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('canvas'); c.width = 900; c.height = 700; const x = c.getContext('2d'); const d = x.createImageData(900, 700);
      for (let j = 0; j < d.data.length; j += 4) { const r = Math.random() * 255; d.data[j] = r; d.data[j + 1] = (r * 7 + i * 13) % 255; d.data[j + 2] = (j / 4000 + i * 9) % 255; d.data[j + 3] = 255; }
      x.putImageData(d, 0, 0); x.fillStyle = '#fff'; x.font = '90px serif'; x.fillText(who + ' ' + i, 60, 200);
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95)); ids.push(await W.JournalMediaStore.put({ type: 'image', blob: b, width: 900, height: 700 }));
    }
    const t = Date.now() - 9e7;
    for (let i = 0; i < n; i++) W.JournalStore.add({ id: 'j_' + who + '_p' + i, title: who + ' day ' + i, created: t - i * 864e5, updated: t - i * 864e5, blocks: [H.newBlock('p', { text: who + ' words of day ' + i + ' ' + 'and more '.repeat(200) }), H.newBlock('image', { mediaId: ids[i], caption: who + ' ' + i })] });
    await W.JournalStore.whenSaved(); await W.JournalStore.linkMediaWhenSaved(ids);
  }, { n: big ? 40 : 3, who: big ? 'dora' : 'ben' });
  await k.sleep(800); const lib = await L.all(p); k.log(L.brief(lib).slice(0, 300)); fs.writeFileSync('../files/lib-' + (big ? 'dora' : 'ben') + '.json', JSON.stringify(lib));
  if (big) {
    await A.yourData(p); await p.evaluate(() => { window.showSaveFilePicker = undefined; });
    const dl = p.waitForEvent('download', { timeout: 40000 }); await k.press(p, 'Back up now'); const d = await dl; await d.saveAs('../files/old-dora.votbak'); k.log(fs.statSync('../files/old-dora.votbak').size);
  }
  await k.sleep(1500); await s.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
