// look.cjs <engine> <query> <shot-name> [press1] [press2] ... : prints the names after each press
const k = require('./kit.cjs');
(async () => {
  const [engine, q, name, ...ps] = process.argv.slice(2);
  const s = await k.open({ engine, version: process.env.V || 'new', theme: process.env.T || 'dark', width: +(process.env.W || 390), scale: process.env.S || '' });
  const p = s.page; await k.go(s, q === '-' ? '' : q);
  let i = 0; await k.shot(p, name + '-0');
  for (const x of ps) { await k.press(p, x.startsWith('/') ? new RegExp(x.slice(1, -1)) : x); await k.sleep(500); await k.shot(p, name + '-' + (++i)); k.log(i, x, '=>', (await k.names(p)).join(' | ').slice(0, 2500)); }
  k.log(s.errors); await s.close();
})().catch((e) => { console.error(e); process.exit(1); });
