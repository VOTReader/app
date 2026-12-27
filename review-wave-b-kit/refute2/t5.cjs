// H-two-tabs-boot: the browser is killed in the middle of a restore with two tabs open; it starts again and both tabs load at once. Does either say "Your data was changed in another tab" (and save nothing) though nobody changed anything since?
// usage: t5.cjs <times> ; env V MODE GAP (ms between the two starts) CUT=undo (the Undo is what was cut)
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, settled, slow, done, ls } = b;
const V = process.env.V || 'walk', MODE = process.env.MODE || 'replace', N = +process.argv[2], GAP = +(process.env.GAP || 0);
(async () => {
  const dir = profile('t5', V); let s = await k.open({ version: V, dir }), a = s.page; await k.go(s); await settled(a); await b.data(a); await pick(a, b.DORA);
  if (process.env.CUT === 'undo') { await choose(a, MODE); await result(a); await slow(a, 2500, 'idb'); await k.press(a, 'Undo', { exact: true, after: 0 }); if (process.env.MARK) { await k.sleep(1500); global.MK = await a.evaluate(() => localStorage.getItem('vot-restore-inflight')); } await k.sleep(+(process.env.WAIT || 9000)); }
  else { await slow(a, 400); await choose(a, MODE); if (process.env.MARK) { await k.sleep(1500); global.MK = await a.evaluate(() => localStorage.getItem('vot-restore-inflight')); } await k.sleep(+(process.env.WAIT || 9000)); }
  k.kill(dir); await k.sleep(700); await s.close().catch(() => {});
  // MARK=1: the marker as it was in the page, put on the disk (Chrome writes localStorage late; a longer restore has it there)
  if (process.env.MARK) { k.log('   marker of the page that died:', global.MK); const t = await k.open({ version: V, dir }); await t.page.goto(t.base + 'manifest.json'); await t.page.evaluate((m) => localStorage.setItem('vot-restore-inflight', m), global.MK); await k.sleep(300); await t.close(); }
  let held = 0; const out = [];
  for (let i = 0; i < N; i++) {
    const d2 = fs.mkdtempSync(b.HERE + 'prof-t5c-'); fs.cpSync(dir, d2, { recursive: true });
    s = await k.open({ version: V, dir: d2 }); const p1 = s.page, p2 = await s.ctx.newPage(); let mark = null;
    await s.ctx.addInitScript(() => { try { window.__mark = localStorage.getItem('vot-restore-inflight'); } catch (_e) { /* */ } });
    const g1 = k.go(s, '', p1), g2 = (async () => { await k.sleep(GAP); await k.go(s, '', p2); })(); await Promise.all([g1, g2]); mark = await p1.evaluate(() => window.__mark); const mark2 = await p2.evaluate(() => window.__mark);
    const heard = [[], []]; const until = Date.now() + 9000; while (Date.now() < until) { for (const [j, p] of [p1, p2].entries()) { const t = (await say(p).catch(() => '')).slice(0, 70); if (t && heard[j][heard[j].length - 1] !== t) heard[j].push(t); } await k.sleep(200); }
    const h = [p1, p2].map(async (p) => /changed in another tab/.test(await say(p))); const [h1, h2] = await Promise.all(h); if (h1 || h2) held++;
    out.push([h1, h2, 'marker at start', !!mark, !!mark2, 'sheets', (await sheet(p1)).slice(0, 26), '|', (await sheet(p2)).slice(0, 26), 'heard', JSON.stringify(heard)].join(' ')); k.log(V, i + 1, out[out.length - 1]);
    await s.close(); fs.rmSync(d2, { recursive: true, force: true });
  }
  k.log(V, MODE, process.env.CUT || 'restore', 'cut; both tabs started again', GAP, 'ms apart: a tab held in', held, 'of', N); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
