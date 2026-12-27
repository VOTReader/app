// names after each press; args like look.cjs but no pictures: <address|-> <press>...
const k = require('./kit.cjs'), d = require('./d1.cjs');
(async () => { const s = await k.open({ engine: process.env.E, version: process.env.V || 'new', width: +(process.env.W || 390), scale: process.env.SC || '' }); const p = s.page; const [q, ...ps] = process.argv.slice(2); await k.go(s); if (process.env.LIB) { await d.lib(p); await p.reload(); await k.up(p); } if (q !== '-') await k.go(s, q); await k.sleep(700);
  const say = async (x) => k.log(x, '=>', await d.where(p), '\n     ', [...new Set(await k.names(p))].join(' | ').slice(0, +(process.env.N || 1500))); await say('start');
  for (const x of ps) { const out = []; await d.step(s, x.startsWith('/') ? new RegExp(x.slice(1, -1)) : x, out); await say(out[0]); }
  if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 4)); await s.close(); })().catch((e) => { console.error('FAILED', e.message.slice(0, 900)); process.exit(1); });
