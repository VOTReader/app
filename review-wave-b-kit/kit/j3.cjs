// two tabs on one entry. mode: turns, both (at the same time, other paragraphs), same (same paragraph at the same time)
const k = require('./kit.cjs'), sd = require('./seed.cjs');
const version = process.argv[2] || 'new', mode = process.argv[3] || 'turns', engine = process.argv[4] || 'chromium';
const area = (p, i) => p.locator('textarea.jrn-block-textarea').nth(i);
const vals = (p) => p.evaluate(() => [...document.querySelectorAll('textarea.jrn-block-textarea')].map((t) => t.value));
async function toEditor(p) { if ((await k.names(p)).includes('Done')) return; await k.press(p, 'Yours', { optional: true, ms: 1500 }); await k.press(p, /^Journal/, { optional: true, ms: 1500 }); await k.press(p, /^Entry options/); await k.press(p, 'Edit', { exact: true }); await k.sleep(600); }
(async () => {
  const s = await k.open({ version, engine }); const a = s.page; await k.go(s);
  await sd.put(a, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one.', 'Beta two.', 'Gamma three.'])] } });
  await a.reload(); await k.up(a); await toEditor(a);
  const b = await s.ctx.newPage(); await k.go(s, '', b); await toEditor(b);
  k.log('a', JSON.stringify(await vals(a)), 'b', JSON.stringify(await vals(b)));
  const end = async (p, i) => { await area(p, i).focus(); await area(p, i).evaluate((t) => t.setSelectionRange(t.value.length, t.value.length)); };
  if (mode === 'turns') {
    await end(a, 0); await a.keyboard.type(' A1', { delay: 40 }); await k.sleep(1800);
    await end(b, 1); await b.keyboard.type(' B1', { delay: 40 }); await k.sleep(1800);
    await end(a, 2); await a.keyboard.type(' A2', { delay: 40 }); await k.sleep(1800);
    await end(b, 0); await b.keyboard.type(' B2', { delay: 40 }); await k.sleep(1800);
  } else {
    const ia = 0, ib = mode === 'both' ? 2 : 0;
    await end(a, ia); await end(b, ib);
    await Promise.all([
      (async () => { for (let i = 1; i <= 24; i++) { await a.keyboard.type(' a' + i, { delay: 45 }); } })(),
      (async () => { for (let i = 1; i <= 24; i++) { await b.keyboard.type(' b' + i, { delay: 45 }); } })(),
    ]);
    await k.sleep(2500);
  }
  k.log('a now ', JSON.stringify(await vals(a))); k.log('b now ', JSON.stringify(await vals(b)));
  k.log('disk 1', JSON.stringify((await k.disk(a, 'vot-journal')).list.map((e) => e.blocks.map((x) => x.text))));
  await k.press(a, 'Done'); await k.sleep(500); await k.press(b, 'Done'); await k.sleep(1000);
  const list = (await k.disk(a, 'vot-journal')).list;
  k.log('disk 2', JSON.stringify(list.map((e) => e.blocks.map((x) => x.text))), 'entries', list.length);
  if (mode !== 'turns') {
    const all = list.map((e) => e.blocks.map((x) => x.text).join(' ')).join(' ').split(/\s+/);
    const miss = [], dbl = [];
    for (const c of ['a', 'b']) for (let i = 1; i <= 24; i++) { const n = all.filter((w) => w === c + i).length; if (!n) miss.push(c + i); if (n > 1) dbl.push(c + i + 'x' + n); }
    k.log('RESULT', version, engine, mode, 'missing', miss.join(',') || 'none', '| doubled', dbl.join(',') || 'none');
  }
  if (s.errors.length) k.log(s.errors);
  await s.close();
})().catch((e) => { console.error('FAILED', version, mode, e); process.exit(1); });
