const k = require('./kit.cjs'), A = require('./acts.cjs');
(async () => { const s = await k.open({}); const p = s.page; await k.go(s); await A.yourData(p); p.on('filechooser', () => k.log('chooser!'));
  await k.press(p, /^Restore from a backup/); await k.sleep(1500); await k.shot(p, 't3'); k.log((await k.names(p)).join(' | '));
  k.log(await p.evaluate(() => [...document.querySelectorAll('input[type=file]')].map((i) => i.outerHTML.slice(0, 200)))); await s.close(); })();
