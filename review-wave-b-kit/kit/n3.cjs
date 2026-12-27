// like n1 but prints only the names that are new after each press
const k = require('./kit.cjs'), d = require('./d1.cjs');
(async () => { const s = await k.open({ engine: process.env.E, version: process.env.V || 'new', width: +(process.env.W || 390), scale: process.env.SC || '' }); const p = s.page; const [q, ...ps] = process.argv.slice(2); await k.go(s, q === '-' ? '' : q); if (process.env.LIB) { await d.lib(p); await p.reload(); await k.up(p); } await k.sleep(700);
  let had = new Set(await k.names(p));
  for (const x of ps) { const out = []; await d.step(s, x.startsWith('/') ? new RegExp(x.slice(1, -1)) : x, out); const now = await k.names(p); k.log(out[0], '\n      new:', now.filter((n) => !had.has(n)).join(' | ').slice(0, 900)); had = new Set(now); }
  await s.close(); })().catch((e) => { console.error('FAILED', e.message.slice(0, 300)); process.exit(1); });
