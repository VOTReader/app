const k = require('./kit.cjs'), d = require('./d1.cjs');
(async () => { const s = await k.open({ version: process.env.V || 'new', theme: process.env.TH || 'dark' }); const p = s.page; await k.go(s); await d.lib(p); await p.reload(); await k.up(p);
  const out = []; for (const x of [/^Search/, 'type zebrafinch', /Morning by the river/, 'Entry options', 'Delete entry']) await d.step(s, x, out); await k.sleep(400); await k.shot(p, 'n2-a'); await k.press(p, 'Continue'); await k.sleep(700); await k.shot(p, 'n2-b'); k.log((await k.names(p)).join(' | ').slice(0, 600)); await s.close(); })();
